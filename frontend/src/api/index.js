import { createHttpClient } from './httpClient.js'
import { createMockClient } from './mockClient.js'

const url = import.meta.env.VITE_API_URL

export const api = url ? createHttpClient(url) : createMockClient()

/** Đọc hết các trang của một danh sách dùng cursor. */
export async function readAll(fetchPage) {
  const items = []
  let cursor
  do {
    const page = await fetchPage(cursor)
    items.push(...page.items)
    cursor = page.next_cursor
  } while (cursor)
  return items
}
