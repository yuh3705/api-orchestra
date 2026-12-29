export const SECRET = '[ĐÃ CHE]'

/** Che OTP, PIN và mật khẩu trước khi hiển thị, lưu hoặc dùng làm tiêu đề. */
export function maskSecrets(text) {
  return text
    .normalize('NFC')
    .replace(/((?:otp|pin|mã xác thực)[^\d\n]{0,15})\d[\d\s-]{2,}\d/gi, `$1${SECRET}`)
    .replace(/((?:mật khẩu|password)\s*(?:là|:|=)\s*)\S+/gi, `$1${SECRET}`)
}
