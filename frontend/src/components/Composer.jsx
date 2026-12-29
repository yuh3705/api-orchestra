import { useLayoutEffect } from 'react'
import Icon from './Icon.jsx'

const LIMIT = 4000

export default function Composer({ ref, value, onChange, onSend, busy }) {
  const tooLong = value.length > LIMIT
  const blocked = busy || tooLong || !value.trim()

  useLayoutEffect(() => {
    ref.current.style.height = 'auto'
    ref.current.style.height = `${ref.current.scrollHeight}px`
  }, [ref, value])

  function submit(event) {
    event.preventDefault()
    if (!blocked) onSend(value.trim())
  }

  return (
    <form className="composer" onSubmit={submit}>
      <div className="composer-box">
        <textarea
          ref={ref}
          rows={1}
          value={value}
          aria-label="Tin nhắn"
          aria-describedby="composer-note"
          aria-invalid={tooLong}
          placeholder="Mua 100 FPT giá 120000"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // Bộ gõ tiếng Việt dùng Enter để chốt chữ, khi đó chưa gửi.
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
          }}
        />
        <button className="send" disabled={blocked} aria-label="Gửi">
          <Icon name="send" />
        </button>
      </div>
      <p id="composer-note" className={tooLong ? 'composer-note over' : 'composer-note'}>
        {value.length > LIMIT * 0.9
          ? `${value.length.toLocaleString('vi-VN')}/4.000 ký tự`
          : 'Chỉ đề xuất, không thực hiện giao dịch. Đừng nhập OTP, PIN hay mật khẩu.'}
      </p>
    </form>
  )
}
