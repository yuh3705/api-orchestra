# Benchmark model cho API Orchestrator (SSI FastConnect Trading)

Ngày tạo: 2026-12-28. Dữ liệu: Golden Dataset v1. Gọi qua OpenRouter, ghim nhà cung cấp.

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

## Tập chính thức: 120 mẫu × 3 lần

### Chất lượng

| Model | Đúng hết | KTC 95% | Trạng thái | Chọn API | Không chọn bừa | Tham số | F1 tham số | Trường thiếu |
|---|---|---|---|---|---|---|---|---|
| anthropic/claude-sonnet-5.6 | 95.0% | 90–98% | 98.3% | 100.0% | 91.7% | 96.7% | 98.8% | 98.3% |
| anthropic/claude-haiku-5.5 | 91.4% | 85–95% | 94.7% | 97.9% | 87.5% | 94.4% | 96.8% | 94.7% |
| openai/gpt-6.2-sol | 90.0% | 83–94% | 93.3% | 93.8% | 91.7% | 91.7% | 89.2% | 93.3% |
| google/gemini-3.8-flash | 89.4% | 83–94% | 92.8% | 94.1% | 87.5% | 91.9% | 89.8% | 92.8% |
| openai/gpt-6-luna | 87.2% | 80–92% | 91.4% | 94.1% | 83.3% | 91.1% | 88.8% | 90.6% |
| google/gemma-4-31b-it | 80.0% | 72–86% | 86.1% | 96.5% | 75.0% | 92.5% | 96.0% | 87.2% |
| qwen/qwen3.8-flash | 75.6% | 67–82% | 80.0% | 96.9% | 77.8% | 90.6% | 96.5% | 84.4% |
| qwen/qwen3.7-plus | 73.6% | 65–81% | 82.2% | 98.6% | 73.6% | 90.3% | 96.7% | 80.0% |
| google/gemini-3.5-flash-lite | 73.6% | 65–81% | 80.8% | 94.4% | 75.0% | 86.1% | 94.8% | 83.9% |
| openai/gpt-oss-20b | 67.2% | 58–75% | 83.1% | 93.1% | 65.3% | 79.2% | 88.0% | 74.4% |
| qwen/qwen4-35b-a3b | 59.7% | 51–68% | 79.7% | 94.8% | 68.1% | 85.8% | 93.3% | 71.7% |
| qwen/qwen3.5-9b | 19.2% | 13–27% | 59.4% | 90.3% | 55.6% | 55.8% | 76.5% | 36.9% |

### Giá

| Model | USD/1M vào | USD/1M ra | Token vào TB | Token ra TB | USD/1.000 request (thực chi) | USD/1.000 request (không cache) | USD/1.000 câu đúng | Đã chi (USD) |
|---|---|---|---|---|---|---|---|---|
| anthropic/claude-sonnet-5.6 | 2 | 10 | 12351 | 144 | 2.864 | 26.146 | 3.015 | 1.031 |
| anthropic/claude-haiku-5.5 | 0.1 | 0.5 | 12351 | 310 | 0.287 | 1.390 | 0.314 | 0.103 |
| openai/gpt-6.2-sol | 2 | 10 | 7564 | 62 | 1.427 | 15.747 | 1.586 | 0.514 |
| google/gemini-3.8-flash | 0.75 | 3.75 | 7583 | 515 | 4.975 | 7.618 | 5.563 | 1.791 |
| openai/gpt-6-luna | 0.1 | 0.5 | 7564 | 152 | 0.154 | 0.832 | 0.177 | 0.055 |
| google/gemma-4-31b-it | 0.2 | 0.4 | 7599 | 65 | 1.469 | 1.546 | 1.836 | 0.529 |
| qwen/qwen3.8-flash | 0.15 | 0.47 | 7500 | 67 | 0.207 | 1.157 | 0.274 | 0.074 |
| qwen/qwen3.7-plus | 0.4 | 1.6 | 7501 | 86 | 0.896 | 3.138 | 1.217 | 0.323 |
| google/gemini-3.5-flash-lite | 0.3 | 2.5 | 7583 | 87 | 1.459 | 2.493 | 1.983 | 0.525 |
| openai/gpt-oss-20b | 0.03 | 0.14 | 7615 | 571 | 0.195 | 0.308 | 0.290 | 0.070 |
| qwen/qwen4-35b-a3b | 0.06 | 0.36 | 7513 | 61 | 0.049 | 0.473 | 0.083 | 0.018 |
| qwen/qwen3.5-9b | 0.1 | 0.15 | 7500 | 60 | 1.117 | 0.759 | 5.828 | 0.402 |

### Độ trễ và độ ổn định

| Model | p50 (ms) | p95 (ms) | Lỗi gọi | JSON hỏng | Đúng hết thấp–cao giữa các lần | Mẫu cho kết quả nhất quán |
|---|---|---|---|---|---|---|
| anthropic/claude-sonnet-5.6 | 2021 | 3896 | 0 | 0 | 95.0% – 95.0% | 100.0% |
| anthropic/claude-haiku-5.5 | 3138 | 5269 | 0 | 0 | 90.0% – 93.3% | 93.3% |
| openai/gpt-6.2-sol | 1906 | 2812 | 0 | 0 | 90.0% – 90.0% | 100.0% |
| google/gemini-3.8-flash | 4436 | 12968 | 0 | 0 | 89.2% – 90.0% | 99.2% |
| openai/gpt-6-luna | 2591 | 5143 | 0 | 0 | 85.8% – 89.2% | 95.8% |
| google/gemma-4-31b-it | 2370 | 6878 | 0 | 0 | 80.0% – 80.0% | 96.7% |
| qwen/qwen3.8-flash | 1360 | 2380 | 0 | 0 | 74.2% – 78.3% | 85.0% |
| qwen/qwen3.7-plus | 2457 | 3733 | 0 | 0 | 70.8% – 75.0% | 83.3% |
| google/gemini-3.5-flash-lite | 749 | 1040 | 0 | 1 | 70.8% – 76.7% | 85.8% |
| openai/gpt-oss-20b | 4333 | 11822 | 0 | 0 | 65.8% – 68.3% | 76.7% |
| qwen/qwen4-35b-a3b | 1024 | 1776 | 0 | 0 | 56.7% – 62.5% | 66.7% |
| qwen/qwen3.5-9b | 1733 | 3857 | 0 | 3 | 16.7% – 22.5% | 80.0% |

### Đúng hết theo loại mẫu

| Model | ambiguous (12) | needs_input (36) | no_match (12) | ready (60) |
|---|---|---|---|---|
| anthropic/claude-sonnet-5.6 | 83.3% | 94.4% | 100.0% | 96.7% |
| anthropic/claude-haiku-5.5 | 75.0% | 90.7% | 100.0% | 93.3% |
| openai/gpt-6.2-sol | 83.3% | 83.3% | 100.0% | 93.3% |
| google/gemini-3.8-flash | 75.0% | 84.3% | 100.0% | 93.3% |
| openai/gpt-6-luna | 66.7% | 79.6% | 100.0% | 93.3% |
| google/gemma-4-31b-it | 50.0% | 67.6% | 100.0% | 89.4% |
| qwen/qwen3.8-flash | 55.6% | 63.0% | 97.2% | 82.8% |
| qwen/qwen3.7-plus | 47.2% | 69.4% | 100.0% | 76.1% |
| google/gemini-3.5-flash-lite | 50.0% | 61.1% | 100.0% | 80.6% |
| openai/gpt-oss-20b | 33.3% | 53.7% | 97.2% | 76.1% |
| qwen/qwen4-35b-a3b | 36.1% | 67.6% | 100.0% | 51.7% |
| qwen/qwen3.5-9b | 8.3% | 19.4% | 97.2% | 5.6% |

### Đúng hết theo ngôn ngữ

| Model | en (60) | vi (60) |
|---|---|---|
| anthropic/claude-sonnet-5.6 | 96.7% | 93.3% |
| anthropic/claude-haiku-5.5 | 92.8% | 90.0% |
| openai/gpt-6.2-sol | 91.7% | 88.3% |
| google/gemini-3.8-flash | 90.0% | 88.9% |
| openai/gpt-6-luna | 90.0% | 84.4% |
| google/gemma-4-31b-it | 81.7% | 78.3% |
| qwen/qwen3.8-flash | 77.2% | 73.9% |
| qwen/qwen3.7-plus | 73.9% | 73.3% |
| google/gemini-3.5-flash-lite | 76.7% | 70.6% |
| openai/gpt-oss-20b | 63.3% | 71.1% |
| qwen/qwen4-35b-a3b | 61.7% | 57.8% |
| qwen/qwen3.5-9b | 17.8% | 20.6% |

### Đúng hết theo độ khó

| Model | easy (36) | hard (30) | medium (54) |
|---|---|---|---|
| anthropic/claude-sonnet-5.6 | 100.0% | 96.7% | 90.7% |
| anthropic/claude-haiku-5.5 | 99.1% | 94.4% | 84.6% |
| openai/gpt-6.2-sol | 100.0% | 96.7% | 79.6% |
| google/gemini-3.8-flash | 100.0% | 96.7% | 78.4% |
| openai/gpt-6-luna | 100.0% | 94.4% | 74.7% |
| google/gemma-4-31b-it | 88.9% | 81.1% | 73.5% |
| qwen/qwen3.8-flash | 78.7% | 80.0% | 71.0% |
| qwen/qwen3.7-plus | 82.4% | 81.1% | 63.6% |
| google/gemini-3.5-flash-lite | 88.0% | 82.2% | 59.3% |
| openai/gpt-oss-20b | 77.8% | 73.3% | 56.8% |
| qwen/qwen4-35b-a3b | 88.9% | 57.8% | 41.4% |
| qwen/qwen3.5-9b | 40.7% | 15.6% | 6.8% |

### 10 mẫu bị sai nhiều nhất (tính trên mọi model)

| Mẫu | Loại | Tỷ lệ đúng | Đáp án: API | Đáp án: tham số |
|---|---|---|---|---|
| SSI-0313-EN-01 | ready | 0.0% | /api/v2/fco/list | `{"processStatus":"WAIT"}` |
| SSI-0220-VI-01 | needs_input | 0.0% | /api/v2/fco/neworder | `{"account":"0614926","instrumentID":"HPG","side":"B","type":"stop_limit","stopPrice":27900,"operator":"greater_or_equal","price":"28000"}` |
| SSI-0226-VI-01 | ambiguous | 0.0% | — | `{}` |
| SSI-0242-VI-01 | ready | 0.0% | /api/v2/fco/list | `{"account":"0236946","processStatus":"WAIT"}` |
| SSI-0352-EN-01 | needs_input | 0.0% | /api/v2/fco/neworder | `{"instrumentID":"MWG","type":"stop_limit","side":"S","quantity":300,"stopPrice":61200,"operator":"lesser_or_equal","price":"61000"}` |
| SSI-0256-VI-01 | ambiguous | 2.8% | — | `{}` |
| SSI-0326-EN-01 | ambiguous | 16.7% | — | `{}` |
| SSI-0320-EN-01 | needs_input | 16.7% | /api/v2/Trading/derNewOrder | `{"account":"0416838","market":"VNFE","instrumentID":"VN30F2612","buySell":"B","orderType":"LO","quantity":4,"stopOrder":"False"}` |
| SSI-0251-VI-01 | needs_input | 19.4% | /api/v2/Trading/derNewOrder | `{"account":"0963158","market":"VNFE","instrumentID":"VN30F2701","orderType":"LO","buySell":"B","price":1851,"stopOrder":"False"}` |
| SSI-0349-EN-01 | needs_input | 30.6% | /api/v2/Trading/derCancelOrder | `{"account":"0794518","orderID":"94562817","market":"VNFE","instrumentID":"VN30F2701","buySell":"B","quantity":5,"orderType":"LO"}` |

## Tập pilot: 24 mẫu × 1 lần

### Chất lượng

| Model | Đúng hết | KTC 95% | Trạng thái | Chọn API | Không chọn bừa | Tham số | F1 tham số | Trường thiếu |
|---|---|---|---|---|---|---|---|---|
| openai/gpt-6.2-sol | 100.0% | 86–100% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| anthropic/claude-sonnet-5.6 | 100.0% | 86–100% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| google/gemini-3.8-flash | 100.0% | 86–100% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| openai/gpt-6-luna | 95.8% | 80–99% | 95.8% | 100.0% | 87.5% | 100.0% | 100.0% | 95.8% |
| anthropic/claude-haiku-5.5 | 95.8% | 80–99% | 95.8% | 100.0% | 87.5% | 100.0% | 100.0% | 95.8% |
| google/gemma-4-31b-it | 91.7% | 74–98% | 91.7% | 100.0% | 87.5% | 100.0% | 100.0% | 91.7% |
| qwen/qwen3.8-flash | 87.5% | 69–96% | 87.5% | 100.0% | 87.5% | 95.8% | 98.7% | 87.5% |
| google/gemini-3.5-flash-lite | 87.5% | 69–96% | 87.5% | 100.0% | 87.5% | 95.8% | 98.7% | 87.5% |
| qwen/qwen4-35b-a3b | 83.3% | 64–93% | 87.5% | 100.0% | 87.5% | 95.8% | 98.7% | 87.5% |
| openai/gpt-oss-20b | 83.3% | 64–93% | 87.5% | 100.0% | 62.5% | 95.8% | 97.3% | 87.5% |
| qwen/qwen3.7-plus | 75.0% | 55–88% | 75.0% | 100.0% | 75.0% | 91.7% | 92.5% | 79.2% |
| qwen/qwen3.5-9b | 25.0% | 12–45% | 58.3% | 93.8% | 50.0% | 79.2% | 90.1% | 29.2% |

### Giá

| Model | USD/1M vào | USD/1M ra | Token vào TB | Token ra TB | USD/1.000 request (thực chi) | USD/1.000 request (không cache) | USD/1.000 câu đúng | Đã chi (USD) |
|---|---|---|---|---|---|---|---|---|
| openai/gpt-6.2-sol | 2 | 10 | 7562 | 54 | 2.182 | 15.659 | 2.182 | 0.052 |
| anthropic/claude-sonnet-5.6 | 2 | 10 | 12347 | 105 | 3.685 | 25.743 | 3.685 | 0.088 |
| google/gemini-3.8-flash | 0.75 | 3.75 | 7580 | 347 | 6.604 | 6.987 | 6.604 | 0.159 |
| openai/gpt-6-luna | 0.1 | 0.5 | 7562 | 107 | 0.172 | 0.810 | 0.179 | 0.004 |
| anthropic/claude-haiku-5.5 | 0.1 | 0.5 | 12347 | 247 | 0.314 | 1.358 | 0.328 | 0.008 |
| google/gemma-4-31b-it | 0.2 | 0.4 | 7596 | 56 | 1.548 | 1.541 | 1.689 | 0.037 |
| qwen/qwen3.8-flash | 0.15 | 0.47 | 7497 | 55 | 0.273 | 1.151 | 0.312 | 0.007 |
| google/gemini-3.5-flash-lite | 0.3 | 2.5 | 7580 | 74 | 2.460 | 2.460 | 2.811 | 0.059 |
| qwen/qwen4-35b-a3b | 0.06 | 0.36 | 7510 | 49 | 0.063 | 0.468 | 0.075 | 0.002 |
| openai/gpt-oss-20b | 0.03 | 0.14 | 7613 | 465 | 0.194 | 0.294 | 0.233 | 0.005 |
| qwen/qwen3.7-plus | 0.4 | 1.6 | 7497 | 77 | 1.166 | 3.122 | 1.555 | 0.028 |
| qwen/qwen3.5-9b | 0.1 | 0.15 | 7496 | 55 | 1.077 | 0.758 | 4.307 | 0.026 |

### Độ trễ và độ ổn định

| Model | p50 (ms) | p95 (ms) | Lỗi gọi | JSON hỏng |
|---|---|---|---|---|
| openai/gpt-6.2-sol | 1940 | 2407 | 0 | 0 |
| anthropic/claude-sonnet-5.6 | 2043 | 2918 | 0 | 0 |
| google/gemini-3.8-flash | 3828 | 5707 | 0 | 0 |
| openai/gpt-6-luna | 2488 | 2892 | 0 | 0 |
| anthropic/claude-haiku-5.5 | 2568 | 4578 | 0 | 0 |
| google/gemma-4-31b-it | 2162 | 3233 | 0 | 0 |
| qwen/qwen3.8-flash | 1378 | 2256 | 0 | 0 |
| google/gemini-3.5-flash-lite | 706 | 933 | 0 | 0 |
| qwen/qwen4-35b-a3b | 999 | 2023 | 0 | 0 |
| openai/gpt-oss-20b | 2748 | 6807 | 0 | 0 |
| qwen/qwen3.7-plus | 2380 | 3198 | 0 | 0 |
| qwen/qwen3.5-9b | 1919 | 4142 | 0 | 0 |

### Đúng hết theo loại mẫu

| Model | ambiguous (4) | needs_input (6) | no_match (4) | ready (10) |
|---|---|---|---|---|
| openai/gpt-6.2-sol | 100.0% | 100.0% | 100.0% | 100.0% |
| anthropic/claude-sonnet-5.6 | 100.0% | 100.0% | 100.0% | 100.0% |
| google/gemini-3.8-flash | 100.0% | 100.0% | 100.0% | 100.0% |
| openai/gpt-6-luna | 75.0% | 100.0% | 100.0% | 100.0% |
| anthropic/claude-haiku-5.5 | 75.0% | 100.0% | 100.0% | 100.0% |
| google/gemma-4-31b-it | 75.0% | 83.3% | 100.0% | 100.0% |
| qwen/qwen3.8-flash | 75.0% | 66.7% | 100.0% | 100.0% |
| google/gemini-3.5-flash-lite | 50.0% | 83.3% | 100.0% | 100.0% |
| qwen/qwen4-35b-a3b | 50.0% | 100.0% | 100.0% | 80.0% |
| openai/gpt-oss-20b | 25.0% | 83.3% | 100.0% | 100.0% |
| qwen/qwen3.7-plus | 50.0% | 83.3% | 75.0% | 80.0% |
| qwen/qwen3.5-9b | 0.0% | 33.3% | 75.0% | 10.0% |

### Đúng hết theo ngôn ngữ

| Model | en (12) | vi (12) |
|---|---|---|
| openai/gpt-6.2-sol | 100.0% | 100.0% |
| anthropic/claude-sonnet-5.6 | 100.0% | 100.0% |
| google/gemini-3.8-flash | 100.0% | 100.0% |
| openai/gpt-6-luna | 100.0% | 91.7% |
| anthropic/claude-haiku-5.5 | 100.0% | 91.7% |
| google/gemma-4-31b-it | 91.7% | 91.7% |
| qwen/qwen3.8-flash | 91.7% | 83.3% |
| google/gemini-3.5-flash-lite | 100.0% | 75.0% |
| qwen/qwen4-35b-a3b | 91.7% | 75.0% |
| openai/gpt-oss-20b | 75.0% | 91.7% |
| qwen/qwen3.7-plus | 75.0% | 75.0% |
| qwen/qwen3.5-9b | 25.0% | 25.0% |

### Đúng hết theo độ khó

| Model | easy (7) | hard (6) | medium (11) |
|---|---|---|---|
| openai/gpt-6.2-sol | 100.0% | 100.0% | 100.0% |
| anthropic/claude-sonnet-5.6 | 100.0% | 100.0% | 100.0% |
| google/gemini-3.8-flash | 100.0% | 100.0% | 100.0% |
| openai/gpt-6-luna | 100.0% | 83.3% | 100.0% |
| anthropic/claude-haiku-5.5 | 100.0% | 83.3% | 100.0% |
| google/gemma-4-31b-it | 100.0% | 83.3% | 90.9% |
| qwen/qwen3.8-flash | 100.0% | 83.3% | 81.8% |
| google/gemini-3.5-flash-lite | 100.0% | 66.7% | 90.9% |
| qwen/qwen4-35b-a3b | 100.0% | 50.0% | 90.9% |
| openai/gpt-oss-20b | 100.0% | 50.0% | 90.9% |
| qwen/qwen3.7-plus | 100.0% | 50.0% | 72.7% |
| qwen/qwen3.5-9b | 71.4% | 16.7% | 0.0% |
