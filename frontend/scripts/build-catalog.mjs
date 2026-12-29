// Sinh src/api/catalog.json từ danh mục 39 API trong benchmark/docs/api_catalog.md.
import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../../benchmark/docs/api_catalog.md', import.meta.url)
const target = new URL('../src/api/catalog.json', import.meta.url)

const originOf = (text) =>
  text.includes('Xác thực') ? 'auth' : text.includes('Hệ thống') ? 'system' : 'conversation'

const catalog = readFileSync(source, 'utf8')
  .split(/^### (?=\d\d\. )/m)
  .slice(1)
  .map((section) => {
    const title = section.match(/^\d\d\. (.+)/)[1].trim()
    const [, method, path] = section.match(/`(GET|POST) (\/api\/v2\/[^`]+)`/)
    const [group, name] = path.split('/').slice(-2)
    const parameters = [...section.matchAll(/^\| `(\w+)` \| `(\w+)` \| ([^|]+) \| ([^|]+) \|/gm)].map(
      ([, param, type, required, origin]) => ({
        name: param,
        type,
        required: required.trim() === 'Có',
        origin: originOf(origin),
      }),
    )
    // Tài liệu chỉ định mẫu ssi.trading.<tên>.v2. Các nhóm khác giữ tên nhóm để không trùng khóa.
    return { operation_key: `ssi.${group.toLowerCase()}.${name}.v2`, method, path, title, parameters }
  })

if (catalog.length !== 39) throw new Error(`Cần 39 API, đọc được ${catalog.length}`)
if (new Set(catalog.map((api) => api.operation_key)).size !== 39) throw new Error('Trùng operation_key')

writeFileSync(target, `${JSON.stringify(catalog, null, 1)}\n`)
console.log(`Đã ghi ${catalog.length} API`)
