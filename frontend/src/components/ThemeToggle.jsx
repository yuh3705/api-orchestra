import { useState } from 'react'
import Icon from './Icon.jsx'

const KEY = 'api-orchestrator-theme' // index.html đọc cùng khóa này trước khi vẽ trang.

/** Mặc định tối. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'dark')
  const next = theme === 'dark' ? 'light' : 'dark'

  function toggle() {
    document.documentElement.dataset.theme = next
    localStorage.setItem(KEY, next)
    setTheme(next)
  }

  return (
    <button type="button" className="menu-item" onClick={toggle}>
      <Icon name={next === 'dark' ? 'moon' : 'sun'} />
      {next === 'dark' ? 'Chuyển sang giao diện tối' : 'Chuyển sang giao diện sáng'}
    </button>
  )
}
