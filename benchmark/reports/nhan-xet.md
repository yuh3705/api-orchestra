## Kết luận

Số dưới đây của 3 model này đo **sau khi** bổ sung giá trị `operator` và `processStatus` vào danh mục (xem mục cuối).

| Nhu cầu | Model | Đúng hết | USD/1.000 request | p50 |
|---|---|---|---|---|
| **Đề xuất mặc định** | claude-haiku-5.5 | 94,4% | 0,29 | 3,1 s |
| Chính xác nhất | claude-sonnet-5.6 | 98,3% | 2,93 | 2,0 s |
| Rẻ nhất trong nhóm đạt 90% | gpt-6-luna | 91,4% | 0,15 | 2,7 s |

- Haiku 5.5 cao hơn GPT-6 Luna 3 điểm, giá gấp đôi nhưng chênh chỉ khoảng 4 USD/tháng ở 30.000 request. Sonnet đắt gấp 10 lần Haiku.
- Trong lần đo 12 model, Sonnet 5.6, GPT-6.2 Sol, Gemini 3.8 Flash và Haiku có khoảng tin cậy chồng nhau. 120 mẫu chưa đủ để xếp hạng chắc chắn.
- Điểm khác biệt giữa các model nằm ở mẫu `ambiguous` và `needs_input`. Gần như mọi model xử lý đúng `no_match`.
- Qwen 3.5 9B (19%) không dùng được; Qwen4 35B (60%) và gpt-oss-20b (67%) còn thấp xa mốc.

### Chi phí theo tháng, ở 1.000 request/ngày (30.000/tháng)

| Model | Có cache như khi đo | Không cache |
|---|---|---|
| claude-haiku-5.5 | khoảng 8,6 USD | khoảng 42 USD |
| claude-sonnet-5.6 | khoảng 86 USD | khoảng 784 USD |
| gpt-6-luna | khoảng 4,6 USD | khoảng 25 USD |

Khi đo, các request dồn liên tục nên tỷ lệ trúng cache cao. Lưu lượng thưa sẽ tốn gần cột "không cache".

### Lỗi của danh mục API, không phải của model

Lúc đo 12 model, `docs/api_catalog.md` ghi `operator` và `processStatus` là `string` mà không liệt kê giá trị hợp lệ, nên 4 mẫu (SSI-0220, 0242, 0313, 0352) gần như không thể đúng. Đã bổ sung và đo lại 3 model; 9 model còn lại chưa đo lại.

Cần người gán nhãn xem lại SSI-0226 ("lệnh này đã hoạt động thế nào từ lúc bật lên"): nhãn là `ambiguous`, nhưng các model được kiểm tra đều chọn `fco/statusHistory`.

### Điều kiện đo

- Cấu hình suy luận không đồng nhất: Claude đặt effort `low`, Qwen tắt reasoning, các model còn lại để mặc định.
- Độ trễ đo qua OpenRouter từ một máy, 12 model chạy song song; không đại diện cho môi trường triển khai.
- 56 lần gọi lỗi (chủ yếu do giới hạn 20 request/phút của tài khoản OpenRouter mới, 2 lần do Google từ chối theo vị trí) đã được chạy lại. Câu trả lời sai và JSON hỏng được giữ nguyên.
- Prompt dùng khi đo là prompt riêng của công cụ benchmark, chưa phải AI Service thật. Prompt chỉ được viết trước, chưa chỉnh theo kết quả.
- Dataset chỉ có tối đa một API mỗi mẫu, nên chưa đo được trường hợp nhiều API.
- Giá thay đổi theo thời gian; `gemini-3.8-flash` dự kiến tăng giá từ 01/01/2027.
- Tổng tiền đã chi cho mọi lần chạy: khoảng 7,2 USD.

### Chạy lại sau khi bổ sung giá trị `operator` và `processStatus`

Giá trị lấy từ docs SSI. Chỉ 3 model, tập chính thức × 3 lần. Các bảng khác trong báo cáo vẫn đo bằng danh mục cũ.

| Model | Đúng hết trước | Sau | 4 mẫu liên quan: trước | Sau | USD/1.000 request | p50 (ms) | Lỗi gọi |
|---|---|---|---|---|---|---|---|
| anthropic/claude-haiku-5.5 | 91.4% | 94.4% | 0.0% | 91.7% | 0.291 | 3102 | 0 |
| anthropic/claude-sonnet-5.6 | 95.0% | 98.3% | 0.0% | 100.0% | 2.929 | 2038 | 0 |
| openai/gpt-6-luna | 87.2% | 91.4% | 0.0% | 91.7% | 0.154 | 2690 | 0 |
