import { useEffect, useRef, useState } from 'react'
import Slip from './Slip.jsx'

const EXAMPLES = [
  ['Tôi mua tối đa bao nhiêu FPT?', 'Hỏi lại phần còn thiếu'],
  ['Tra tiền và danh mục cơ sở tài khoản 0041691', 'Hai API trong một câu'],
  ['Mua 100 FPT giá 120000, tài khoản 0041691', 'Đề xuất đặt lệnh'],
  ['Xem lịch sử chuyển giữa hai tài khoản', 'Câu có nhiều cách hiểu'],
]

const formatTime = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour12: false })

function Said({ content, created_at }) {
  return (
    <div className="turn said">
      <time dateTime={created_at}>{formatTime(created_at)}</time>
      <p>{content}</p>
    </div>
  )
}

function statusText({ status, apis }) {
  if (status === 'READY') return 'Đủ thông tin'
  if (status === 'AMBIGUOUS') return 'Cần làm rõ'
  if (status === 'NO_MATCH') return 'Ngoài danh mục'
  return `Còn thiếu ${new Set(apis.flatMap((api) => api.missing_parameters)).size} thông tin`
}

function Reply({ message, onFill }) {
  const { result } = message
  return (
    <div className="turn reply">
      <time dateTime={message.created_at}>{formatTime(message.created_at)}</time>
      <div>
        <p className={`status ${result.status.toLowerCase()}`}>{statusText(result)}</p>
        <p className="reply-text">{message.content}</p>
        {result.apis.map((api) => (
          <Slip key={`${api.method} ${api.path}`} api={api} result={result} onFill={onFill} />
        ))}
      </div>
    </div>
  )
}

function Waiting() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="waiting" role="status">
      <div className="waiting-bar" />
      <p>{seconds < 5 ? 'Đang đối chiếu với danh mục API…' : 'Vẫn đang xử lý, tối đa khoảng 15 giây.'}</p>
    </div>
  )
}

function Failure({ error, onRetry, onEdit }) {
  const [left, setLeft] = useState(error.retryAfter ?? 0)
  useEffect(() => {
    if (left <= 0) return
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])
  return (
    <div className="failure" role="alert">
      <p><strong>Chưa có kết quả.</strong> {error.message}</p>
      <div>
        <button className="primary" disabled={left > 0} onClick={onRetry}>
          {left > 0 ? `Gửi lại sau ${left} giây` : 'Gửi lại'}
        </button>
        <button className="text-button" onClick={onEdit}>Sửa câu hỏi</button>
      </div>
      {error.requestId && <small>Mã yêu cầu <code>{error.requestId}</code></small>}
    </div>
  )
}

export default function Thread({ thread, onSend, onFill, onRetry, onEdit, onReload }) {
  const { items = [], pending, failed, loading, loadError } = thread
  const end = useRef(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [items.length, pending, failed])

  if (loading) return <div className="thread"><p className="note" role="status">Đang tải hội thoại…</p></div>
  if (loadError) {
    return (
      <div className="thread">
        <p className="note" role="alert">{loadError}</p>
        <button className="primary" onClick={onReload}>Tải lại</button>
      </div>
    )
  }
  if (!items.length && !pending && !failed) {
    return (
      <div className="thread empty">
        <h2>Bạn cần tra cứu hay thao tác gì?</h2>
        <p>Viết như đang nói chuyện. Bạn sẽ nhận được API phù hợp kèm tham số, và câu hỏi nếu còn thiếu.</p>
        <ul>
          {EXAMPLES.map(([text, note]) => (
            <li key={text}>
              <button onClick={() => onSend(text)}>
                <span>{text}</span>
                <small>{note}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  const unsent = pending ?? failed
  return (
    <div className="thread">
      {items.map((message, index) =>
        message.role === 'user' ? (
          <Said key={message.id} content={message.content} created_at={message.created_at} />
        ) : (
          <Reply
            key={message.id}
            message={message}
            onFill={index === items.length - 1 && !unsent ? onFill : undefined}
          />
        ),
      )}
      {unsent && <Said content={unsent.content} created_at={unsent.created_at} />}
      {pending && <Waiting />}
      {failed && <Failure key={failed.attempt} error={failed.error} onRetry={onRetry} onEdit={onEdit} />}
      <div ref={end} className="thread-end" />
    </div>
  )
}
