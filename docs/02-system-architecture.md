# Kiến trúc Backend · SSI API Orchestrator

**Quyết định đề xuất** — Một ứng dụng FastAPI chia module, một dịch vụ suy luận có thể thay model và một tiến trình nhập tài liệu chạy riêng. Backend chịu trách nhiệm về kết quả gửi cho người dùng. AI chỉ đề xuất mã thao tác, tham số và vị trí bằng chứng. Không thành phần nào cần quyền giao dịch.

## 1. Sơ đồ triển khai

```mermaid
flowchart LR
    FE["Frontend"] -->|HTTPS| N["Nginx"]
    N --> B["FastAPI · 1 đến N bản sao"]
    B --> R[("Redis · hạn mức")]
    B --> P[("PostgreSQL · chat và catalog")]
    B -->|POST /internal/v1/infer| A["AI Service"]
    A -->|Chỉ đọc catalog| P
    A -->|Context đã lọc| M["Mock hoặc model được chọn"]
    D["Tài liệu SSI"] --> I["Nhập và kiểm tra phiên bản"]
    I -->|Bản nháp| P
    B -.-> O["Prometheus và Grafana"]
    A -.-> O
```

Chỉ Nginx nhận kết nối công khai. Backend không giữ phiên chat trong bộ nhớ giữa các request. Dữ liệu dùng chung ở PostgreSQL. Redis phục vụ hạn mức phân tán. Bộ ánh xạ placeholder chỉ tồn tại trong lúc xử lý một request. Dùng Docker Compose khi phát triển, tiến trình nhập liệu chỉ chạy khi cần cập nhật.

| Module | Sở hữu | Không giao cho module |
|---|---|---|
| Auth và Conversations | Xác thực JWT ứng dụng, quyền sở hữu, thứ tự lượt, chống gửi trùng | Chọn model |
| Orchestrator | Tạo context, giới hạn thời gian, gọi AI, phân loại lỗi | Suy đoán giá trị còn thiếu |
| Catalog và Validator | Tra phiên bản, đường dẫn, schema và kiểm chứng căn cứ | Chạy lệnh giao dịch |
| AI Service | Truy xuất ứng viên, prompt, chọn model, trích xuất, đếm token | Quyền đọc bảng chat hoặc tự quyết định URL |
| Importer | Chuẩn hóa docs thành bản nháp có nguồn, đề xuất thay đổi | Ghi đè phiên bản đã phát hành |

## 2. Hai cách sử dụng cùng một lõi

**Gửi hội thoại nguyên khối.** POST `/api/v1/orchestrate` nhận 1–20 tin nhắn theo thời gian, tin cuối của user. Phù hợp để nhóm AI chạy dataset. Không lưu nội dung, tham số hay kết quả vào lịch sử. Chỉ thu số đo không chứa dữ liệu hội thoại.

**Chat có lịch sử.** Đăng nhập qua POST `/api/v1/auth/login`, tạo hội thoại qua POST `/api/v1/conversations`, sau đó chỉ gửi nội dung mới qua POST `/api/v1/conversations/{conversation_id}/messages`. Backend tự đọc các lượt đã hoàn tất của đúng chủ sở hữu. GET cùng đường dẫn trả lịch sử, mỗi tin assistant kèm result. Dùng cursor không trong suốt gắn với chủ sở hữu và tập kết quả, next_cursor bằng null khi hết.

```mermaid
sequenceDiagram
    participant F as Frontend
    participant B as Backend
    participant P as PostgreSQL
    participant A as AI Service
    F->>B: Tin mới và Idempotency-Key
    B->>B: Xác thực, kiểm tra hạn mức
    B->>B: Che thông tin nhạy cảm
    B->>P: Giao dịch ngắn kiểm tra chủ sở hữu và nhận lượt (bản đã che)
    alt Đã hoàn tất với cùng khóa và nội dung
        P-->>B: Kết quả đã lưu
        B-->>F: 200 cùng request_id
    else Lượt mới hợp lệ
        P-->>B: Lịch sử và phiên bản catalog
        B->>A: infer với request_id và catalog_version
        A->>P: Đọc ứng viên cùng phiên bản
        A-->>B: Mã thao tác, tham số và evidence
        B->>B: Kiểm chứng và tính trường còn thiếu
        B->>P: Ghi kết quả nếu vẫn sở hữu lượt
        B-->>F: 200 và Result
    end
```

Không giữ transaction, khóa hàng hay kết nối DB khi chờ model. Nếu FE mất phản hồi, gửi lại đúng khóa và body. Nếu lượt còn chạy, trả 409 và FE đợi rồi kiểm tra lịch sử. Một câu bổ sung thông tin là lượt mới, có khóa mới. Xem [quy tắc lưu trữ](03-database-design.md).

## 3. Cách xác định kết quả

1. Kiểm tra body và quyền. Giữ tối đa 20 tin gần nhất kể cả tin mới, mỗi tin tối đa 4.000 ký tự. Khi cần giảm theo giới hạn token, bỏ lượt cũ nguyên cặp, không cắt giá trị. Hỏi lại khi mất căn cứ. Với context trực tiếp vượt giới hạn, trả 422 hoặc 413 nếu vượt byte.
2. Chọn catalog đang hoạt động một lần. Gán placeholder riêng cho từng tài khoản trong request. Tránh xung đột với chuỗi placeholder do client tự gõ. Loại bí mật và không gửi thông tin định danh không cần thiết ra ngoài.
3. AI ưu tiên bài toán tra cứu hiện tại, chỉ chọn mã từ tập ứng viên đã duyệt. Với 39 API, gửi toàn bộ danh mục rút gọn. Chỉ thêm pgvector khi đã so sánh độ chính xác và chi phí. Không yêu cầu model ghi lịch sử.
4. Kiểm tra request_id, catalog_version, số lượng ứng viên, mã duy nhất, schema và evidence. Chỉ số evidence phải trỏ đến lời user có giá trị tương ứng sau chuẩn hóa. Giá trị suy ra theo quy tắc (buySell, market, stopOrder) trỏ đến tin làm căn cứ, không đòi trùng chuỗi (xem [thiết kế AI](06-ai-design.md)). Ví dụ với hai tin “Tài khoản [ACCOUNT_1]” và “Mua tối đa bao nhiêu FPT giá 120000?”, căn cứ cho account là 0, instrumentID và price là 1. Không dùng lời assistant làm bằng chứng.
5. Khôi phục tài khoản từ ánh xạ của lượt hiện tại. Giữ account dạng chuỗi. Kiểm tra ngày lịch thực, startDate không sau endDate. Nếu user sửa rõ ràng thì dùng giá trị mới nhất. Khi có hai giá trị mâu thuẫn chưa phân giải, loại trường đó và hỏi lại. Không đoán giá thị trường.
6. Backend lấy method và path từ catalog và tự tính missing_parameters, chỉ trên tham số có nguồn `conversation`. Dựng message bằng mẫu tiếng Việt. Không trả lại prompt hoặc output thô của model.

| Điều kiện | Kết quả |
|---|---|
| Không có thao tác phù hợp sau suy luận thành công | 200 NO_MATCH, apis rỗng |
| Còn nhiều cách hiểu dẫn đến các API khác nhau | 200 AMBIGUOUS, apis rỗng, message là câu hỏi làm rõ |
| Có thao tác, còn thiếu hoặc cần xác nhận trường bắt buộc | 200 NEED_MORE_INFO, giữ các giá trị hợp lệ |
| Mọi thao tác đều đủ và hợp lệ | 200 READY, từng missing_parameters rỗng |
| Model trả mã lạ, sai kiểu dữ liệu hợp đồng, bằng chứng giả hoặc sai phiên bản | 502 INVALID_AI_RESPONSE |
| Người dùng yêu cầu trên 3 thao tác hoặc chuỗi phụ thuộc ngoài phạm vi | 422 UNSUPPORTED_SCOPE, yêu cầu tách câu |
| AI không có bản catalog đã ghim | Nội bộ 409, Backend trả 503 CATALOG_UNAVAILABLE |
| Hết hạn mức, quá tải, hết thời gian | 429, 503, 504 tương ứng |

## 4. Nạp tài liệu và phát hành catalog

Importer chỉ đọc nguồn tài liệu được cho phép. Lưu URL nguồn, thời điểm, phiên bản, method, path, operation_key, mô tả, schema và ví dụ giả. Tách phần Input khỏi Output. Kiểm tra khóa trùng, kiểu dữ liệu, trường required, đường dẫn và thay đổi so với bản trước. Một người trong nhóm duyệt bản nháp trước khi chuyển phiên bản hoạt động trong một transaction. Giữ bản cũ để hoàn thành request đang chạy và có thể quay lại. Nếu có cache, khóa phải chứa phiên bản.

AI và Backend dùng cùng một bộ ví dụ làm kiểm thử hợp đồng. Một model mới chỉ cần adapter chuyển kết quả sang Inference. Backend từ chối token người dùng tại route nội bộ và Nginx không chuyển tiếp route này từ Internet.

## 5. Thử hợp đồng trước khi code

Mở [04-api-contract.yaml](04-api-contract.yaml) trong trình đọc OpenAPI 3.1 cục bộ. Chọn thao tác orchestrate và lần lượt dùng ví dụ ready, missing, unsupported. FE có thể dùng trực tiếp ba response mẫu. AI dùng cặp ví dụ infer với tài khoản đã che. Khi có server local, có thể kiểm tra bằng PowerShell với biến môi trường APP_TOKEN chứa JWT ứng dụng demo.

```powershell
$body = @{
    messages = @(
        @{ role = 'user'; content = 'Tài khoản 0041691' }
        @{ role = 'user'; content = 'Mua tối đa bao nhiêu FPT giá 120000?' }
    )
} | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Post -Uri 'http://localhost:8000/api/v1/orchestrate' `
    -Headers @{ Authorization = "Bearer $env:APP_TOKEN" } `
    -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

Mong đợi READY, GET `/api/v2/Trading/maxBuyQty`, account là chuỗi 0041691, instrumentID là FPT và price là số 120000. Cổng 8000 chỉ là quy ước phát triển. Bộ tài liệu này chưa khởi chạy máy chủ.
