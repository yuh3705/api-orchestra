import { useState } from 'react'
import { api } from '../api/index.js'
import { DEMO_ACCOUNT } from '../api/mockClient.js'
import ThemeToggle from './ThemeToggle.jsx'

const EMPTY = { email: '', password: '' }

export default function Login({ notice, onLogin }) {
  const [form, setForm] = useState(api.isMock ? DEMO_ACCOUNT : EMPTY)
  const [error, setError] = useState(notice)
  const [busy, setBusy] = useState(false)
  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value })

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onLogin((await api.login(form)).access_token, form.email)
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <form className="login-slip" onSubmit={submit}>
        <div className="login-stub">
          <h1>API Orchestrator</h1>
          <p>Mô tả việc bạn cần, nhận đúng API và tham số để gọi.</p>
        </div>
        <div className="login-body">
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required value={form.email} onChange={update} />
          </label>
          <label>
            Mật khẩu
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
              value={form.password}
              onChange={update}
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
          <p className="hint">
            {api.isMock && 'Tài khoản demo đã điền sẵn. '}
            Dùng tài khoản của ứng dụng này, không nhập tài khoản SSI.
          </p>
        </div>
      </form>
      <ThemeToggle />
    </main>
  )
}
