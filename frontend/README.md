# Giao diện API Orchestrator

React + Vite. Mặc định chạy bằng dữ liệu giả lập trong trình duyệt, chưa cần backend.

```powershell
npm install
npm run dev
```

Đăng nhập bằng `demo@example.com` / `demo1234` (đã điền sẵn).

| Lệnh | Việc |
|---|---|
| `npm test` | Kiểm thử bộ giả lập, che bí mật và client HTTP |
| `npm run build` | Tạo bản tĩnh trong `dist/` |
| `npm run catalog` | Sinh lại `src/api/catalog.json` từ `benchmark/docs/api_catalog.md` |

## Nối backend thật

Chép `.env.example` thành `.env`, điền `VITE_API_URL=http://localhost:8000` rồi khởi động lại Vite. Backend phải cho phép CORS từ origin của giao diện, gồm header `Authorization`, `Idempotency-Key`, và expose `Retry-After`, `X-Request-ID`.

## Cấu trúc

- `src/api/httpClient.js` gọi backend theo `docs/04-api-contract.yaml`; `mockClient.js` có cùng các hàm.
- `src/api/engine.js` là bộ giả lập phần AI, chỉ hiểu các mẫu câu demo.
- `src/labels.js` giữ tên tiếng Việt của tham số và API.
- `src/components/Slip.jsx` là phiếu đề xuất API.
