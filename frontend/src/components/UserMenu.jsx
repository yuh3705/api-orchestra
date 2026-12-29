import { api } from '../api/index.js'
import { SIMULATED_ERRORS } from '../api/mockClient.js'
import Icon from './Icon.jsx'
import ThemeToggle from './ThemeToggle.jsx'

/** Ô người dùng cuối thanh bên. Popover của trình duyệt tự đóng khi bấm ra ngoài hoặc nhấn Esc. */
export default function UserMenu({ email, simulated, onSimulate, onLogout }) {
  // API chỉ có email, chưa có tên hiển thị.
  const name = email.split('@')[0]
  return (
    <>
      <button className="user" popoverTarget="user-menu" aria-label={`Cài đặt tài khoản ${email}`}>
        <span className="avatar" aria-hidden="true">{name[0].toUpperCase()}</span>
        <span className="user-text">
          <strong>{name}</strong>
          <small>{email}</small>
        </span>
        <Icon name="chevron" />
      </button>
      <div id="user-menu" className="user-menu" popover="auto" role="group" aria-label="Cài đặt">
        <ThemeToggle />
        {api.isMock && (
          <label className="simulate">
            Thử lỗi ở lượt gửi kế tiếp
            <select value={simulated} onChange={(event) => onSimulate(Number(event.target.value))}>
              <option value={0}>Không, trả lời bình thường</option>
              {Object.entries(SIMULATED_ERRORS).map(([status, { message }]) => (
                <option key={status} value={status}>{status}: {message}</option>
              ))}
            </select>
          </label>
        )}
        <button className="menu-item" onClick={onLogout}>
          <Icon name="logout" /> Đăng xuất
        </button>
      </div>
    </>
  )
}
