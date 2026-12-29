import { useState } from 'react'
import Icon from './Icon.jsx'
import UserMenu from './UserMenu.jsx'

const formatDate = (iso) =>
  new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export default function Sidebar({ open, email, conversations, activeId, error, simulated, onSimulate, onSelect, onNew, onDelete, onClose, onLogout }) {
  const [confirming, setConfirming] = useState(null)

  return (
    <aside id="sidebar" className={open ? 'sidebar open' : 'sidebar'}>
      <div className="brand">
        <strong>API Orchestrator</strong>
        <button className="icon-button only-narrow" onClick={onClose} aria-label="Đóng danh sách">
          <Icon name="close" />
        </button>
      </div>
      <button className="new-chat" onClick={onNew}>
        <Icon name="plus" /> Hội thoại mới
      </button>

      <nav aria-label="Hội thoại">
        {error && <p className="list-note" role="alert">{error}</p>}
        {!error && !conversations.length && <p className="list-note">Hội thoại bạn tạo sẽ nằm ở đây.</p>}
        <ul>
          {conversations.map((item) => (
            <li key={item.id} className={item.id === activeId ? 'active' : undefined}>
              {confirming === item.id ? (
                <div className="confirm">
                  <span>Xóa hội thoại này?</span>
                  <button
                    className="danger"
                    autoFocus
                    onClick={() => {
                      setConfirming(null)
                      onDelete(item.id)
                    }}
                  >
                    Xóa
                  </button>
                  <button onClick={() => setConfirming(null)}>Giữ lại</button>
                </div>
              ) : (
                <>
                  <button
                    className="conversation"
                    aria-current={item.id === activeId ? 'page' : undefined}
                    onClick={() => onSelect(item.id)}
                  >
                    <span>{item.title}</span>
                    <time dateTime={item.created_at}>{formatDate(item.created_at)}</time>
                  </button>
                  <button
                    className="icon-button remove"
                    aria-label={`Xóa hội thoại ${item.title}`}
                    onClick={() => setConfirming(item.id)}
                  >
                    <Icon name="trash" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </nav>

      <footer>
        <UserMenu email={email} simulated={simulated} onSimulate={onSimulate} onLogout={onLogout} />
      </footer>
    </aside>
  )
}
