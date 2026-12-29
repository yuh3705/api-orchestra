# API Orchestrator · SSI FastConnect Trading

Chatbot đọc hội thoại tiếng Việt, đề xuất API SSI FastConnect Trading và trích xuất tham số. Hệ thống chỉ đề xuất, không gọi SSI.

## Nội dung

| Thư mục | Nội dung |
|---|---|
| [docs/](docs/) | Thiết kế 0.2: yêu cầu, kiến trúc, database, OpenAPI, tải và bảo mật, AI |
| [benchmark/](benchmark/) | Công cụ so sánh model, dataset, kết quả thô |
| [benchmark/reports/benchmark.md](benchmark/reports/benchmark.md) | Báo cáo chất lượng, giá và độ trễ |
| [benchmark/data/](benchmark/data/) | Golden Dataset v1: 120 mẫu chính thức, 24 mẫu pilot |

Thiết kế chưa có máy chủ chạy được.

## Chạy benchmark

```powershell
cd benchmark
npm install
Copy-Item .env.example .env
npm run bench -- --split pilot
```

Điền `OPENROUTER_API_KEY` vào `.env` trước khi chạy. Không commit file này. Tạo lại báo cáo bằng `node src/report.mjs`.

## Nguồn

- Dataset chép từ [hleanhh7/API-orchestrator](https://github.com/hleanhh7/API-orchestrator) (commit beca518). Danh mục API trong `benchmark/docs/` được bổ sung giá trị `operator` và `processStatus`.
- Bộ thiết kế phát triển từ [hyle-prime/api-orchestrator](https://github.com/hyle-prime/api-orchestrator).
