import { useCallback, useEffect, useRef, useState } from 'react'
import { needsNewKey } from './api/errors.js'
import { api, readAll } from './api/index.js'
import { maskSecrets } from './api/mask.js'
import Composer from './components/Composer.jsx'
import Icon from './components/Icon.jsx'
import Login from './components/Login.jsx'
import Sidebar from './components/Sidebar.jsx'
import Thread from './components/Thread.jsx'

const TOKEN_KEY = 'api-orchestrator-token'
const EMAIL_KEY = 'api-orchestrator-email'
const DRAFT = 'draft' // Hội thoại chưa tạo trên máy chủ, chỉ tạo khi gửi câu đầu.
const TITLE_LENGTH = 60

const savedToken = sessionStorage.getItem(TOKEN_KEY)
api.setToken(savedToken)

const makeTitle = (text) => {
  const line = text.replace(/\s+/g, ' ')
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1)}…` : line
}

export default function App() {
  const [email, setEmail] = useState(savedToken && sessionStorage.getItem(EMAIL_KEY))
  const [notice, setNotice] = useState(null)

  const leave = useCallback((message = null) => {
    api.setToken(null)
    sessionStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(EMAIL_KEY)
    setNotice(message)
    setEmail(null)
  }, [])

  if (email) return <Workspace email={email} onLeave={leave} />
  return (
    <Login
      notice={notice}
      onLogin={(token, address) => {
        api.setToken(token)
        sessionStorage.setItem(TOKEN_KEY, token)
        sessionStorage.setItem(EMAIL_KEY, address)
        setEmail(address)
      }}
    />
  )
}

function Workspace({ email, onLeave }) {
  const [conversations, setConversations] = useState([])
  const [listError, setListError] = useState(null)
  const [activeId, setActiveId] = useState(DRAFT)
  const [threads, setThreads] = useState({})
  const [text, setText] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [simulated, setSimulated] = useState(0)
  const input = useRef(null)

  const patch = useCallback(
    (id, change) => setThreads((all) => ({ ...all, [id]: { ...all[id], ...change } })),
    [],
  )
  /** Hết phiên thì về màn hình đăng nhập, lỗi khác để nơi gọi xử lý. */
  const expired = useCallback(
    (error) => {
      if (error.status !== 401) return false
      onLeave(error.message)
      return true
    },
    [onLeave],
  )

  useEffect(() => {
    readAll((cursor) => api.listConversations(cursor))
      .then(setConversations)
      .catch((error) => expired(error) || setListError(error.message))
  }, [expired])

  async function load(id) {
    patch(id, { loading: true, loadError: null })
    try {
      patch(id, { items: await readAll((cursor) => api.listMessages(id, cursor)), loading: false })
    } catch (error) {
      if (!expired(error)) patch(id, { loading: false, loadError: error.message })
    }
  }

  function open(id) {
    setActiveId(id)
    setSidebarOpen(false)
    setText('')
    if (id !== DRAFT && !threads[id]?.items) load(id)
  }

  async function send(content, key = crypto.randomUUID()) {
    let id = activeId
    const turn = { content: maskSecrets(content), created_at: new Date().toISOString() }
    setText('')
    patch(id, { pending: turn, failed: null })
    try {
      if (id === DRAFT) {
        const created = await api.createConversation({ title: makeTitle(turn.content) })
        id = created.id
        setConversations((all) => [created, ...all])
        setThreads(({ [DRAFT]: _, ...rest }) => ({ ...rest, [id]: { items: [], pending: turn } }))
        setActiveId((current) => (current === DRAFT ? id : current))
      }
      const result = await api.sendMessage(id, content, key)
      const created_at = new Date().toISOString()
      setThreads((all) => {
        if (!all[id]) return all // Đã xóa trong lúc chờ.
        const items = [
          ...all[id].items,
          { id: `${result.request_id}-user`, role: 'user', ...turn },
          { id: result.request_id, role: 'assistant', content: result.message, created_at, result },
        ]
        return { ...all, [id]: { ...all[id], items, pending: null } }
      })
    } catch (error) {
      if (expired(error)) return
      const retryKey = needsNewKey(error) ? crypto.randomUUID() : key
      const failed = { ...turn, raw: content, key: retryKey, error, attempt: crypto.randomUUID() }
      setThreads((all) => (all[id] ? { ...all, [id]: { ...all[id], pending: null, failed } } : all))
    }
  }

  async function remove(id) {
    try {
      await api.deleteConversation(id)
    } catch (error) {
      if (expired(error)) return
      if (error.status !== 404) return setListError(`Chưa xóa được. ${error.message}`)
    }
    setListError(null)
    setConversations((all) => all.filter((item) => item.id !== id))
    setThreads(({ [id]: _, ...rest }) => rest)
    setActiveId((current) => (current === id ? DRAFT : current))
  }

  function fill(prefix) {
    setText((current) => (current.trim() ? `${current.trimEnd().replace(/,$/, '')}, ${prefix.toLowerCase()}` : prefix))
    input.current.focus()
  }

  function simulate(status) {
    api.simulateNext(status)
    setSimulated(status)
  }
  const sendAndReset = (content, key) => {
    setSimulated(0)
    send(content, key)
  }

  const thread = threads[activeId] ?? {}
  const title = conversations.find((item) => item.id === activeId)?.title ?? 'Hội thoại mới'

  return (
    <div className="app">
      <Sidebar
        open={sidebarOpen}
        email={email}
        conversations={conversations}
        activeId={activeId}
        error={listError}
        simulated={simulated}
        onSimulate={simulate}
        onSelect={open}
        onNew={() => {
          open(DRAFT)
          input.current.focus()
        }}
        onDelete={remove}
        onClose={() => setSidebarOpen(false)}
        onLogout={() => onLeave()}
      />
      {sidebarOpen && <div className="scrim" onClick={() => setSidebarOpen(false)} />}
      <main className="chat">
        <header>
          <button
            className="icon-button only-narrow"
            aria-label="Mở danh sách hội thoại"
            aria-expanded={sidebarOpen}
            aria-controls="sidebar"
            onClick={() => setSidebarOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <h1>{title}</h1>
          {api.isMock && <span className="mock-note">Trả lời giả lập</span>}
        </header>
        <div className="scroller">
          <Thread
            key={activeId}
            thread={thread}
            onSend={sendAndReset}
            onFill={fill}
            onRetry={() => sendAndReset(thread.failed.raw, thread.failed.key)}
            onEdit={() => {
              setText(thread.failed.raw)
              patch(activeId, { failed: null })
              input.current.focus()
            }}
            onReload={() => load(activeId)}
          />
        </div>
        <Composer
          ref={input}
          value={text}
          onChange={setText}
          onSend={sendAndReset}
          busy={Boolean(thread.pending || thread.loading || thread.loadError)}
        />
      </main>
    </div>
  )
}
