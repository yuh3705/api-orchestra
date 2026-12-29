export class ApiError extends Error {
  constructor({ status, code, message, requestId, retryAfter }) {
    super(message)
    this.name = 'ApiError'
    this.status = status // 0 khi không nhận được phản hồi
    this.code = code
    this.requestId = requestId
    this.retryAfter = retryAfter
  }
}

/**
 * Backend lưu cả lỗi theo Idempotency-Key, nên gửi lại khóa cũ sau 502/504 sẽ nhận đúng lỗi cũ.
 * Khi chưa biết kết quả (mất mạng, proxy ngắt) thì phải giữ khóa để không tạo lượt trùng.
 */
export const needsNewKey = (error) =>
  (error.status === 502 || error.status === 504) && Boolean(error.code)
