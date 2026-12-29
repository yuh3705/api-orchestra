# Thiết kế phần AI · API Orchestrator

Phiên bản đề xuất 0.2. Chưa có kết quả đo với model thật.

## 1. Trách nhiệm

AI Service nhận hội thoại **đã che bí mật**, trả ứng viên qua `POST /internal/v1/infer`. Backend kiểm chứng lại và quyết định kết quả cuối. AI không gọi SSI, không tự đặt URL, không đọc bảng chat.

## 2. Danh mục API

```text
Docs SSI (markdown) → parser → bản DRAFT → người duyệt → PUBLISHED → api_endpoints
```

- Parser đọc bảng Input, không dùng LLM, để kết quả lặp lại được và so sánh được khi docs đổi.
- Người duyệt bổ sung `parameter_origins` (xem [database](03-database-design.md)), enum, và điều kiện bắt buộc theo loại lệnh của `fco/neworder`.
- Điểm cần xác minh trong docs SSI: `stopOrder` ghi kiểu string nhưng ví dụ dùng boolean; `market` và `marketID` dùng khác nhau giữa các API.
- 39 API, gửi toàn bộ trong system prompt (ước tính 7–8 nghìn token), bật prompt cache nếu nhà cung cấp hỗ trợ. Chưa cần retrieval hay pgvector. Chỉ thêm khi đo được rằng lọc ứng viên tốt hơn về chính xác hoặc chi phí.

## 3. Luồng suy luận

1. Nạp danh mục đúng `catalog_version` của request.
2. Dựng prompt: quy tắc cố định, danh mục, rồi hội thoại dạng JSON. Hội thoại là dữ liệu, không phải chỉ dẫn.
3. Gọi model qua adapter, mỗi nhà cung cấp một adapter cùng giao diện.
4. Parse JSON. Sai định dạng thì trả lỗi; không tự sửa nội dung.
5. Trả `outcome`, `recommendations` (tối đa 3), `evidence`, model, `prompt_version` và số token.

## 4. Quy tắc trong prompt

- Chọn theo yêu cầu cuối còn hiệu lực; người dùng đổi ý thì dùng thông tin mới nhất.
- Chỉ điền tham số nguồn `conversation`, có căn cứ trong lời người dùng. Gợi ý của trợ lý chỉ dùng khi người dùng xác nhận.
- Số tài khoản là chuỗi, giữ số 0 đầu. "24.500 đồng" là 24500.
- Suy ra theo quy tắc: mua `B`, bán `S`, cơ sở `VN`, phái sinh `VNFE`, lệnh thường thì `stopOrder` là false.
- Nhiều cách hiểu thì `AMBIGUOUS`; ngoài danh mục thì `NO_MATCH`.

`evidence` của giá trị suy ra trỏ đến tin nhắn làm căn cứ (ví dụ `buySell` trỏ đến tin có chữ "mua"). Backend kiểm tra chỉ số; với giá trị suy ra thì không đòi chuỗi trùng khớp.

## 5. Kiểm chứng ở Backend

| Kiểm tra | Khi sai |
|---|---|
| `operation_key` có trong danh mục đã ghim | 502 `INVALID_AI_RESPONSE` |
| Đúng tên, kiểu, enum | 502 |
| Số tài khoản, mã, giá, khối lượng khớp với tin nhắn được trỏ sau chuẩn hóa | 502 (bằng chứng giả) |
| Tham số `system` hoặc `auth` do model điền | Loại bỏ |
| Thiếu tham số bắt buộc | Backend tự tính `missing_parameters` |

## 6. Đánh giá

Bộ chuẩn: [Golden Dataset v1](https://github.com/hleanhh7/API-orchestrator), 120 mẫu chính thức và 24 mẫu pilot. Chỉ chỉnh prompt trên pilot.

| Nhãn dataset | Kết quả của hệ thống |
|---|---|
| `ready` | `READY` |
| `needs_input` | `NEED_MORE_INFO` |
| `ambiguous` | `AMBIGUOUS` |
| `no_match` | `NO_MATCH` |
| `expected_api.endpoint` | `apis[0].path` |
| `missing_required` | `missing_parameters` (`null` tương ứng `apis` rỗng) |

Đo: tỷ lệ đúng toàn bộ, đúng trạng thái, đúng API, không chọn bừa, đúng tham số, p50/p95, USD mỗi 1.000 request, tỷ lệ lỗi và JSON hỏng. Lỗi và timeout tính vào mẫu số.

Giới hạn: dataset chỉ có tối đa một API mỗi mẫu, nên khả năng trả nhiều API **chưa được đo**. Cần bổ sung mẫu ở v2.

## 7. Chọn model

1. Vòng 1: so các model rẻ, tầm trung và model mở trên pilot.
2. Vòng 2: chạy 2–3 model tốt nhất trên tập chính thức, 3 lần.
3. Chọn model rẻ nhất đạt ngưỡng nhóm đã chốt **trước** khi xem kết quả. Đề xuất: đúng toàn bộ từ 90% và không lộ dữ liệu ở các ca tấn công.

Độ trễ và giá dùng để quyết định cuối cùng nên đo lại bằng API trực tiếp của hãng nếu vòng 1 đi qua OpenRouter.

## 8. Việc còn mở

- Công cụ benchmark hiện chấm định dạng nhãn của dataset bằng prompt riêng. Cần thêm chế độ gọi `/internal/v1/infer` để đo đúng hệ thống thật.
- Bổ sung ca prompt injection và ca nhiều API vào bộ đánh giá.
- Chốt dữ liệu nào được phép gửi cho nhà cung cấp model.
