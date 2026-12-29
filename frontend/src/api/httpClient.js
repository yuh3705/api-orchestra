import { ApiError } from './errors.js'

/** Gọi backend thật theo docs/04-api-contract.yaml. */
export function createHttpClient(baseUrl) {
  const root = baseUrl.replace(/\/$/, '')
  let token = null

  async function request(method, path, { body, headers } = {}) {
    let response
    try {
      response = await fetch(`${root}/api/v1${path}`, {
        method,
        headers: {
          ...(body && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
          ...headers,
        },
        body: body && JSON.stringify(body),
        // Nginx cắt ở 20 giây, chờ thêm một chút để nhận lỗi từ máy chủ trước.
        signal: AbortSignal.timeout(22_000),
      })
    } catch {
      throw new ApiError({ status: 0, message: 'Không nhận được phản hồi từ máy chủ.' })
    }
    if (response.status === 204) return null
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) {
      throw new ApiError({
        status: response.ok ? 0 : response.status,
        code: data?.code,
        message: data?.message ?? 'Máy chủ trả về phản hồi không đọc được.',
        requestId: data?.request_id ?? response.headers.get('X-Request-ID'),
        retryAfter: Number(response.headers.get('Retry-After')) || undefined,
      })
    }
    return data
  }

  const page = (path, cursor) => request('GET', cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path)

  return {
    isMock: false,
    setToken: (value) => (token = value),
    login: (credentials) => request('POST', '/auth/login', { body: credentials }),
    listConversations: (cursor) => page('/conversations', cursor),
    createConversation: ({ title }) => request('POST', '/conversations', { body: { title } }),
    deleteConversation: (id) => request('DELETE', `/conversations/${id}`),
    listMessages: (id, cursor) => page(`/conversations/${id}/messages`, cursor),
    sendMessage: (id, content, key) =>
      request('POST', `/conversations/${id}/messages`, { body: { content }, headers: { 'Idempotency-Key': key } }),
  }
}
