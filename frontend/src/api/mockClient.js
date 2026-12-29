import { analyse } from './engine.js'
import { ApiError } from './errors.js'
import { maskSecrets } from './mask.js'

export const DEMO_ACCOUNT = { email: 'demo@example.com', password: 'demo1234' }
const STORE_KEY = 'api-orchestrator-mock'
const TOKEN = 'mock-token'

export const SIMULATED_ERRORS = {
  401: { code: 'UNAUTHORIZED', message: 'Phiên đăng nhập đã hết hạn.' },
  409: { code: 'CONVERSATION_BUSY', message: 'Lượt trước của hội thoại này vẫn đang xử lý.' },
  429: { code: 'RATE_LIMITED', message: 'Bạn đã gửi quá nhiều yêu cầu.', retryAfter: 8 },
  502: { code: 'INVALID_AI_RESPONSE', message: 'Kết quả phân tích không qua được bước kiểm tra.' },
  503: { code: 'AI_BUSY', message: 'Hệ thống đang hết chỗ xử lý.' },
  504: { code: 'AI_TIMEOUT', message: 'Phân tích quá 15 giây nên đã dừng.' },
}

/** Backend giả lập, cùng giao diện với httpClient. */
export function createMockClient({ storage = globalThis.localStorage, delay = 900 } = {}) {
  let token = null
  let nextError = null
  let db = { conversations: [], messages: {}, requests: {} }
  try {
    db = JSON.parse(storage?.getItem(STORE_KEY)) ?? db
  } catch {
    // Dữ liệu cũ hỏng thì bắt đầu lại từ rỗng.
  }
  const running = new Set()

  const save = () => storage?.setItem(STORE_KEY, JSON.stringify(db))
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const fail = (status, code, message, extra) => {
    throw new ApiError({ status, code, message, requestId: crypto.randomUUID(), ...extra })
  }
  const authorize = () => token === TOKEN || fail(401, 'UNAUTHORIZED', 'Phiên đăng nhập đã hết hạn.')
  const own = (id) =>
    db.conversations.some((item) => item.id === id) || fail(404, 'NOT_FOUND', 'Không tìm thấy hội thoại.')

  return {
    isMock: true,
    setToken: (value) => (token = value),
    /** Lượt gửi kế tiếp trả lỗi này đúng một lần. */
    simulateNext: (status) => (nextError = status || null),

    async login({ email, password }) {
      await wait(delay / 3)
      if (email !== DEMO_ACCOUNT.email || password !== DEMO_ACCOUNT.password) {
        fail(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu chưa đúng.')
      }
      return { access_token: TOKEN, token_type: 'Bearer', expires_in: 3600 }
    },

    async listConversations() {
      authorize()
      return { items: [...db.conversations], next_cursor: null }
    },

    async createConversation({ title }) {
      authorize()
      const conversation = {
        id: crypto.randomUUID(),
        title: maskSecrets(title),
        created_at: new Date().toISOString(),
      }
      db.conversations.unshift(conversation)
      db.messages[conversation.id] = []
      db.requests[conversation.id] = {}
      save()
      return conversation
    },

    async deleteConversation(id) {
      authorize()
      own(id)
      db.conversations = db.conversations.filter((item) => item.id !== id)
      delete db.messages[id]
      delete db.requests[id]
      save()
    },

    async listMessages(id) {
      authorize()
      own(id)
      return { items: [...db.messages[id]], next_cursor: null }
    },

    async sendMessage(id, content, key) {
      authorize()
      own(id)
      const masked = maskSecrets(content)
      const simulated = nextError
      nextError = null

      const previous = db.requests[id][key]
      if (previous) {
        if (previous.content !== masked) fail(409, 'IDEMPOTENCY_CONFLICT', 'Khóa này đã dùng cho nội dung khác.')
        if (previous.error) throw new ApiError(previous.error)
        return previous.result
      }
      if (running.has(id)) fail(409, 'CONVERSATION_BUSY', SIMULATED_ERRORS[409].message)

      running.add(id)
      try {
        await wait(simulated === 504 ? delay * 3 : delay)
        // Các lỗi này xảy ra trước khi nhận lượt nên không gắn với khóa.
        if ([401, 409, 429, 503].includes(simulated)) {
          const { code, message, retryAfter } = SIMULATED_ERRORS[simulated]
          fail(simulated, code, message, { retryAfter })
        }
        own(id) // Hội thoại có thể vừa bị xóa trong lúc chờ.
        if (simulated) {
          const error = { status: simulated, ...SIMULATED_ERRORS[simulated], requestId: crypto.randomUUID() }
          db.requests[id][key] = { content: masked, error }
          save()
          throw new ApiError(error)
        }

        const history = db.messages[id].filter((item) => item.role === 'user').map((item) => item.content)
        const result = {
          request_id: crypto.randomUUID(),
          catalog_version: 'ssi-demo-01',
          ...analyse([...history, masked].slice(-10)),
        }
        const created_at = new Date().toISOString()
        db.messages[id].push(
          { id: crypto.randomUUID(), role: 'user', content: masked, created_at },
          { id: crypto.randomUUID(), role: 'assistant', content: result.message, created_at, result },
        )
        db.requests[id][key] = { content: masked, result }
        save()
        return result
      } finally {
        running.delete(id)
      }
    },
  }
}
