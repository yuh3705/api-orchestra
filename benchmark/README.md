# Benchmark model cho API Orchestrator (SSI FastConnect Trading)

So sánh độ chính xác, độ trễ và chi phí của các model trên cùng một dataset và cùng một prompt.

Dataset lấy nguyên từ [hleanhh7/API-orchestrator](https://github.com/hleanhh7/API-orchestrator), commit `beca518`: 120 mẫu chính thức và 24 mẫu pilot. Sửa dataset ở repo gốc rồi chép sang, không sửa tại đây.

## Cài đặt

Cần Node 22.9 trở lên.

```powershell
npm install
```

```powershell
Copy-Item .env.example .env
```

Điền `OPENROUTER_API_KEY` vào `.env`. Một key chạy được toàn bộ 12 model mặc định (8 model API và 4 model mở, không cần GPU). Model nào thiếu key sẽ được bỏ qua.

## Chạy theo thứ tự

Ước tính chi phí, không gọi model:

```powershell
npm run bench -- --split golden --repeat 3 --dry-run
```

Thử 3 mẫu để bắt lỗi key và tên model:

```powershell
npm run bench -- --limit 3
```

Chạy pilot (24 mẫu), chỉnh prompt ở đây:

```powershell
npm run bench
```

Chạy chính thức, sau khi đã chốt prompt:

```powershell
npm run bench -- --split golden --repeat 3
```

Tùy chọn: `--models a,b`, `--concurrency 2`. Kết quả nằm trong `results/<thời gian>-<split>/`: `report.md`, `summary.json` (có chia theo ngôn ngữ, độ khó, status) và một file `.jsonl` cho mỗi model để xem từng câu sai.

## Model

Khai báo trong `config/models.json`, gồm giá và tham số riêng (`params`).

- Tên dạng `hãng/tên` đi qua **OpenRouter**. Mỗi model được cố định một nhà chạy (`provider.order`, không cho chuyển sang nhà khác) để kết quả so sánh được. Cột USD/1k lấy chi phí thật do OpenRouter trả về.
- Tên không có `/` gọi **thẳng API của hãng**, cần key của hãng đó:

```powershell
npm run bench -- --models claude-sonnet-5-6,gpt-6.2-sol
```

- Model tự host qua Ollama (`qwen3.5:9b`): đặt `OLLAMA_CONTEXT_LENGTH` ít nhất 16K, nếu không prompt có thể bị cắt.

## Cách chấm

| Cột | Ý nghĩa |
|---|---|
| đúng hết | `status`, API, tham số và tham số thiếu đều đúng |
| status | trên mọi mẫu |
| chọn API | trên các mẫu có API đích (96 mẫu ở golden) |
| không chọn bừa | trên các mẫu `ambiguous` và `no_match` (24 mẫu ở golden) |
| tham số / F1 | so đúng tên, kiểu và giá trị |
| thiếu | `missing_required`, không tính thứ tự |
| p50, p95 | thời gian của lần gọi thành công, không tính chờ retry |
| USD/1k | tính từ token thực tế và giá trong config |

Câu lỗi hoặc JSON hỏng tính là sai. Riêng `stopOrder`, `false`, `"false"` và `"False"` được coi là một, vì docs SSI ghi kiểu string nhưng ví dụ dùng boolean.

## Điều kiện so sánh, cần ghi vào báo cáo

- Số đo qua OpenRouter có thêm một chặng trung gian; ghi rõ trong báo cáo. Model mở chạy trên máy chủ của bên thứ ba ở mức nén đã chọn (fp8, bf16), không phải máy của nhóm.
- Không hãng nào bị ép JSON schema. OpenAI, Gemini, Qwen, local bật chế độ JSON; Claude chỉ theo prompt.
- Chế độ suy luận khác nhau: Claude đặt effort low, Qwen tắt thinking, còn lại để mặc định.
- Claude Sonnet và Opus có bật fallback; cột `served` trong file `.jsonl` cho biết model thực sự trả lời.
- Danh mục gửi cho model là `docs/api_catalog.md` từ mục I trở đi, bỏ bảng "yêu cầu dễ chọn nhầm" để không mớm đáp án. Ghi chú theo nhóm API vẫn còn.
- Prompt có quy ước `stopOrder = false` cho lệnh thường, được rút ra sau khi xem nhãn trong tập golden. Nên đưa quy ước này vào hướng dẫn gán nhãn.

## Trạng thái

Đã qua `npm test` và `node test/mock.mjs` (server giả). **Chưa gọi API thật lần nào**, nên tên tham số riêng của từng hãng cần xác nhận bằng bước chạy 3 mẫu.
