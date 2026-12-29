import { useEffect, useState } from 'react'
import { apiTitle, fieldLabel, fieldPrompt, formatValue, valueMeaning } from '../labels.js'
import Icon from './Icon.jsx'

const SIDES = {
  b: { label: 'MUA', tone: 'buy' },
  buy: { label: 'MUA', tone: 'buy' },
  s: { label: 'BÁN', tone: 'sell' },
  sell: { label: 'BÁN', tone: 'sell' },
}

/** Phiếu đề xuất cho một API. onFill có mặt khi phiếu thuộc lượt mới nhất. */
export default function Slip({ api, result, onFill }) {
  const [copied, setCopied] = useState(null)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    const { method, path, parameters } = api
    try {
      await navigator.clipboard.writeText(JSON.stringify({ method, path, parameters }, null, 2))
      setCopied('Đã sao chép')
    } catch {
      setCopied('Trình duyệt chặn sao chép')
    }
  }

  const { parameters } = api
  const known = Object.entries(parameters)
  const side = SIDES[(parameters.buySell ?? parameters.side)?.toLowerCase()]
  return (
    <article className={`slip ${side?.tone ?? api.method.toLowerCase()}`}>
      <header>
        <strong className="method">{api.method}</strong>
        <div>
          <h3>{apiTitle(api)}</h3>
          <code className="path">{api.path}</code>
        </div>
      </header>

      {(side || parameters.instrumentID) && (
        <p className="order-line">
          {side && <strong className="side">{side.label}</strong>}
          {parameters.quantity !== undefined && <span>{formatValue('quantity', parameters.quantity)}</span>}
          {parameters.instrumentID && <strong>{parameters.instrumentID}</strong>}
          {parameters.price !== undefined && (
            <span><small>giá</small> {formatValue('price', parameters.price)}</span>
          )}
        </p>
      )}

      {known.length + api.missing_parameters.length > 0 ? (
        <dl>
          {known.map(([name, value]) => (
            <div key={name}>
              <dt>{fieldLabel(name)} <code>{name}</code></dt>
              <dd>
                {formatValue(name, value)}
                {valueMeaning(name, value) && <small>{valueMeaning(name, value)}</small>}
              </dd>
            </div>
          ))}
          {api.missing_parameters.map((name) => (
            <div key={name} className="missing">
              <dt>{fieldLabel(name)} <code>{name}</code></dt>
              <dd>
                {onFill ? (
                  <button aria-label={`Điền ${fieldLabel(name)}`} onClick={() => onFill(fieldPrompt(name))}>
                    Bấm để điền
                  </button>
                ) : (
                  'Còn thiếu'
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="no-params">API này không cần tham số.</p>
      )}

      <footer>
        <details>
          <summary>Đề xuất API, chưa gửi tới SSI</summary>
          <p>Mã thao tác <code>{api.operation_key}</code></p>
          <p>Danh mục <code>{result.catalog_version}</code></p>
          <p>Mã yêu cầu <code>{result.request_id}</code></p>
        </details>
        <button className="text-button" onClick={copy} aria-live="polite">
          <Icon name={copied === 'Đã sao chép' ? 'check' : 'copy'} /> {copied ?? 'Sao chép JSON'}
        </button>
      </footer>
    </article>
  )
}
