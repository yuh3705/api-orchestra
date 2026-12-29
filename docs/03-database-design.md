# Thiết kế database cho API Orchestrator

Phiên bản thiết kế 0.2, ngày 28/12/2026. Đây là thiết kế đề xuất để nhóm thống nhất trước khi triển khai. Chưa có migration hoặc database đang chạy được kiểm chứng. Ví dụ trong tài liệu sử dụng dữ liệu giả.

## 1. Phạm vi và quy ước

- PostgreSQL là nguồn dữ liệu chuẩn cho người dùng, lịch sử hội thoại, danh mục API và kết quả suy luận.
- UUID được dùng cho khóa chính. Thời gian lưu bằng `timestamptz` theo UTC.
- `operation_key` là mã nghiệp vụ ổn định, ví dụ `ssi.trading.maxBuyQty.v2`. Giá trị này khác với UUID của bản ghi.
- `catalog_versions.id` là chuỗi, ví dụ `ssi-demo-01`. Mỗi phiên bản được xuất bản là một ảnh chụp bất biến của danh mục.
- Mỗi request ghim một `catalog_version_id`. Việc cập nhật danh mục không thay đổi schema đang dùng giữa một lần suy luận.
- Các giá trị nghiệp vụ `READY`, `NEED_MORE_INFO`, `AMBIGUOUS`, `NO_MATCH` khác với trạng thái thực thi `PROCESSING`, `COMPLETED`, `FAILED`.
- `POST /api/v1/orchestrate` không lưu nội dung context, giá trị tham số hoặc kết quả chứa dữ liệu người dùng. Endpoint này chỉ ghi metrics đã loại dữ liệu nhạy cảm.
- Luồng chat có lưu dữ liệu dùng `POST /api/v1/conversations/{conversation_id}/messages` và yêu cầu `Idempotency-Key`.
- Một hội thoại chỉ có một lượt đang xử lý. Request khác nhận lỗi xung đột để tránh suy luận trên lịch sử chưa hoàn tất.
- `GET` lịch sử chỉ trả các lượt `COMPLETED`. Lượt thất bại được theo dõi bằng metadata request và không đưa vào context AI.

## 2. Sơ đồ quan hệ

```mermaid
erDiagram
    USERS ||--o{ CONVERSATIONS : owns
    USERS ||--o{ AI_REQUESTS : submits
    CONVERSATIONS ||--o{ AI_REQUESTS : contains
    AI_REQUESTS ||--o{ MESSAGES : contains
    AI_REQUESTS ||--o{ API_RECOMMENDATIONS : produces
    CATALOG_VERSIONS ||--o{ API_ENDPOINTS : contains
    CATALOG_VERSIONS ||--o{ AI_REQUESTS : pins
    API_ENDPOINTS ||--o{ API_RECOMMENDATIONS : references

    USERS {
        uuid id PK
        text email UK
        text password_hash
        text role
        timestamptz created_at
    }
    CONVERSATIONS {
        uuid id PK
        uuid user_id FK
        text title
        bigint next_turn_no
        timestamptz created_at
        timestamptz updated_at
    }
    AI_REQUESTS {
        uuid id PK
        uuid user_id FK
        uuid conversation_id FK
        bigint turn_no
        text catalog_version_id FK
        text execution_status
        text result_status
        text model
        text prompt_version
        text key_digest
        text request_digest
        timestamptz key_expires_at
        bigint input_tokens
        bigint output_tokens
        bigint latency_ms
        numeric cost_usd
        text error_code
        timestamptz deadline_at
        timestamptz created_at
        timestamptz completed_at
    }
    MESSAGES {
        uuid id PK
        uuid request_id FK
        text role
        text content
        timestamptz created_at
    }
    CATALOG_VERSIONS {
        text id PK
        text provider
        text status
        boolean is_active
        text source_url
        text source_checksum
        timestamptz retrieved_at
        timestamptz published_at
    }
    API_ENDPOINTS {
        uuid id PK
        text catalog_version_id FK
        text operation_key
        text name
        text method
        text path
        text description
        jsonb parameter_schema
        jsonb parameter_bindings
        jsonb parameter_origins
        text risk_level
        boolean enabled
    }
    API_RECOMMENDATIONS {
        uuid id PK
        uuid request_id FK
        uuid api_endpoint_id FK
        text catalog_version_id FK
        integer position
        jsonb parameters
        jsonb missing_parameters
        jsonb parameter_sources
    }
```

`ai_requests.conversation_id` và `turn_no` cùng rỗng đối với lời gọi stateless. `messages` thuộc một lượt suy luận thay vì gắn trực tiếp vào hội thoại. Backend lấy lịch sử qua `ai_requests` để dễ lọc những lượt chưa hoàn tất.

## 3. Các bảng và ràng buộc

### 3.1. `users`

| Cột | Kiểu và ràng buộc | Ý nghĩa |
|---|---|---|
| `id` | `uuid PRIMARY KEY` | Định danh nội bộ |
| `email` | `text NOT NULL` | Chuẩn hóa trước khi lưu, unique không phân biệt chữ hoa |
| `password_hash` | `text NOT NULL` | Hash mật khẩu bằng thư viện xác thực chuẩn |
| `role` | `text NOT NULL`, CHECK trong `user`, `admin` | Phân quyền ứng dụng |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Thời gian tạo |

Nếu nhóm dùng Identity Provider, thay `password_hash` bằng cặp `issuer`, `subject` unique và bỏ chức năng quản lý mật khẩu tại ứng dụng. Chọn một cơ chế xác thực khi triển khai.

### 3.2. `conversations`

`user_id` bắt buộc và tham chiếu `users`. `title` có thể rỗng. `next_turn_no bigint NOT NULL DEFAULT 1 CHECK (next_turn_no > 0)` cấp thứ tự lượt trong transaction ngắn. Backend cập nhật `updated_at` khi lượt hoàn tất.

Số thứ tự có thể có khoảng trống khi lượt thất bại hoặc bị xóa. Không dùng `created_at` làm thứ tự duy nhất vì hai request có thể có cùng thời điểm.

### 3.3. `ai_requests`

Bảng này vừa quản lý vòng đời một lượt chat vừa lưu metadata đo hiệu năng. Request stateless có thể lưu một bản ghi metrics với `conversation_id = NULL` và không có `messages` hoặc `api_recommendations`.

| Cột | Quy tắc |
|---|---|
| `user_id` | Bắt buộc, lấy từ phiên xác thực |
| `conversation_id`, `turn_no` | Cùng có hoặc cùng rỗng |
| `catalog_version_id` | Bắt buộc, ghim trước khi gọi AI |
| `execution_status` | CHECK trong `PROCESSING`, `COMPLETED`, `FAILED` |
| `result_status` | NULL khi chưa có kết quả, hoặc `READY`, `NEED_MORE_INFO`, `AMBIGUOUS`, `NO_MATCH` |
| `model` | Tên model thực sự sử dụng, ghi thêm provider khi cần |
| `prompt_version` | Phiên bản prompt đã sinh ra kết quả, để so sánh và tái lập |
| `key_digest`, `request_digest`, `key_expires_at` | Chống gửi trùng (mục 3.8), rỗng với lời gọi stateless |
| `input_tokens`, `output_tokens`, `latency_ms` | NULL nếu không biết, giá trị đã biết phải không âm |
| `cost_usd` | `numeric(18,8)`, NULL nếu chưa tính, CHECK không âm |
| `error_code` | Mã lỗi ổn định đã loại nội dung nhạy cảm |
| `deadline_at` | Deadline tổng của request |
| `completed_at` | Có khi request ở trạng thái kết thúc |

Ràng buộc trạng thái cần thể hiện bằng CHECK.

```sql
CHECK ((conversation_id IS NULL) = (turn_no IS NULL)),
CHECK (turn_no IS NULL OR turn_no > 0),
CHECK (
  (execution_status = 'PROCESSING'
    AND result_status IS NULL AND completed_at IS NULL)
  OR
  (execution_status = 'COMPLETED'
    AND result_status IS NOT NULL
    AND result_status IN ('READY', 'NEED_MORE_INFO', 'AMBIGUOUS', 'NO_MATCH')
    AND completed_at IS NOT NULL)
  OR
  (execution_status = 'FAILED'
    AND result_status IS NULL AND completed_at IS NOT NULL)
)
```

Chi phí cần thêm `pricing_version` hoặc `pricing_snapshot jsonb` khi triển khai benchmark để kết quả có thể đối chiếu theo bảng giá dùng tại thời điểm chạy. Không mặc định NULL bằng 0 vì dễ làm báo cáo chi phí sai lệch.

### 3.4. `messages`

- `request_id uuid NOT NULL` tham chiếu `ai_requests`.
- `role text NOT NULL CHECK (role IN ('user', 'assistant'))`.
- `content text NOT NULL`, giới hạn kích thước trước khi vào database.
- `UNIQUE (request_id, role)` vì MVP chỉ lưu một tin nhắn người dùng và một phản hồi assistant cho mỗi lượt.
- Tin nhắn user được lưu lúc nhận request. Tin nhắn assistant chỉ được lưu trong transaction hoàn tất sau khi kết quả AI đã qua kiểm tra.
- Nội dung được **che bí mật (OTP, PIN, token, khóa) trước khi ghi**. Database không bao giờ nhận bản gốc.
- Các chỉ dẫn system không được lưu như message do người dùng gửi.

### 3.5. `catalog_versions`

`status` thuộc `DRAFT`, `PUBLISHED`, `RETIRED`. Chỉ bản `PUBLISHED` được đặt `is_active = true`, thể hiện bằng `CHECK (NOT is_active OR status = 'PUBLISHED')`. Dùng unique partial index để mỗi provider có tối đa một phiên bản active.

Catalog ở trạng thái `DRAFT` cho phép AI Engineer sửa parser và đối chiếu tài liệu. Khi xuất bản, schema, operation key và nội dung phải bất biến. Sửa nội dung bằng cách tạo phiên bản mới. `RETIRED` ngừng dùng cho request mới nhưng vẫn đọc được để giải thích các kết quả cũ.

Không xóa một catalog đang được tham chiếu bởi lịch sử. Trường `source_checksum` phục vụ đối chiếu phiên bản nguồn. Nó không thay cho bước kiểm tra tính đúng đắn của parser.

### 3.6. `api_endpoints`

`UNIQUE (catalog_version_id, operation_key)` ngăn định nghĩa trùng trong cùng phiên bản. Method giới hạn trong danh sách HTTP method được nhóm hỗ trợ. `path` là đường dẫn tương đối bắt đầu bằng `/`, không nhận URL tùy ý từ model.

`parameter_schema` là JSON Schema dùng để kiểm tra tập tham số. `parameter_bindings` chỉ rõ vị trí `query`, `path`, `header`, `body`. Với MVP đề xuất API, trường này vẫn cần giữ để Frontend thể hiện đúng ý nghĩa.

`parameter_origins` ghi nguồn của từng tham số:

| Nguồn | Ví dụ | Xử lý |
|---|---|---|
| `conversation` | account, instrumentID, price, buySell | Model trích xuất hoặc suy ra; thiếu thì hỏi người dùng |
| `system` | requestID, deviceId, userAgent, channelID | Ứng dụng tự điền; không hỏi người dùng |
| `auth` | consumerID, consumerSecret, code, TwoFactorType, isSave | Không đi qua model, không lưu, không hỏi trong chat |

`risk_level` đề xuất các giá trị `READ`, `TRADE`, `TRANSFER`, `AUTH`. `enabled` là chính sách lựa chọn của phiên bản catalog. Backend quyết định API có được đề xuất cho một người dùng hay không theo policy riêng.

PostgreSQL chỉ kiểm tra `jsonb_typeof(parameter_schema) = 'object'`. Kiểm tra schema hợp lệ và tính đúng đắn của dữ liệu tham số phải chạy bằng thư viện JSON Schema trong bước import và tại Backend. Không mặc định JSONB tự kiểm tra đầy đủ schema.

### 3.7. `api_recommendations`

- `parameters` là object chứa tham số đã kiểm tra và có căn cứ trong context.
- `missing_parameters` là mảng chuỗi chứa tham số còn thiếu.
- `parameter_sources` là object chỉ vị trí nguồn như message ID hoặc placeholder đã ánh xạ, không sao chép nguyên đoạn chat.
- `position` bắt đầu từ 0, `UNIQUE (request_id, position)` để bảo toàn thứ tự.
- Dùng `catalog_version_id` cùng foreign key ghép để bảo đảm recommendation, request và endpoint thuộc cùng phiên bản catalog.
- `NO_MATCH` và `AMBIGUOUS` có 0 recommendation. `READY` có ít nhất 1 recommendation và mọi `missing_parameters` đều rỗng. `NEED_MORE_INFO` có ít nhất 1 recommendation và ít nhất 1 danh sách còn thiếu.

Các quy tắc đếm bản ghi liên bảng phải được Backend kiểm tra trong transaction hoàn tất. Có thể bổ sung deferred constraint trigger khi yêu cầu đảm bảo ở tầng database tăng lên.

Để làm foreign key ghép, tạo `UNIQUE (id, catalog_version_id)` trên `ai_requests` và `api_endpoints`, sau đó dùng hai FK của `api_recommendations`.

### 3.8. Chống gửi trùng và chống xử lý song song

Hai việc này dùng chính bảng `ai_requests`, không cần bảng riêng.

**Một lượt mỗi hội thoại.** Index `ai_requests_one_processing_uq` chặn lượt thứ hai. Lượt `PROCESSING` quá `deadline_at` được chuyển thành `FAILED`. Mọi cập nhật kết quả đều kèm điều kiện `WHERE id = :id AND execution_status = 'PROCESSING'`, nên phản hồi về muộn không ghi được gì.

**Gửi trùng.** `(conversation_id, key_digest)` là unique; hội thoại đã thuộc một user. `request_digest` tính từ payload **đã che bí mật** và chuẩn hóa. Cùng key và payload thì trả kết quả hoặc lỗi đã có; đang xử lý thì 409 `REQUEST_IN_PROGRESS`; khác payload thì 409 `IDEMPOTENCY_CONFLICT`. Hết 24 giờ, tác vụ dọn đặt ba cột này về NULL và giữ lại lượt chat.

## 4. Index đề xuất

```sql
CREATE UNIQUE INDEX users_email_lower_uq
  ON users (lower(email));

CREATE INDEX conversations_owner_recent_idx
  ON conversations (user_id, updated_at DESC, id DESC);

CREATE UNIQUE INDEX ai_requests_turn_uq
  ON ai_requests (conversation_id, turn_no)
  WHERE conversation_id IS NOT NULL;

CREATE UNIQUE INDEX ai_requests_one_processing_uq
  ON ai_requests (conversation_id)
  WHERE conversation_id IS NOT NULL
    AND execution_status = 'PROCESSING';

CREATE INDEX ai_requests_completed_history_idx
  ON ai_requests (conversation_id, turn_no)
  WHERE execution_status = 'COMPLETED';

CREATE INDEX ai_requests_metrics_idx
  ON ai_requests (created_at, model, execution_status);

CREATE UNIQUE INDEX catalog_one_active_uq
  ON catalog_versions (provider)
  WHERE is_active;

CREATE UNIQUE INDEX api_endpoints_operation_uq
  ON api_endpoints (catalog_version_id, operation_key);

CREATE UNIQUE INDEX recommendations_position_uq
  ON api_recommendations (request_id, position);

CREATE INDEX recommendations_endpoint_idx
  ON api_recommendations (api_endpoint_id);

CREATE UNIQUE INDEX ai_requests_idempotency_uq
  ON ai_requests (conversation_id, key_digest)
  WHERE key_digest IS NOT NULL;

CREATE INDEX ai_requests_key_expiry_idx
  ON ai_requests (key_expires_at)
  WHERE key_digest IS NOT NULL;
```

Đây là minh họa index, không phải migration đầy đủ. Nếu đã khai báo UNIQUE tương ứng khi tạo bảng thì không tạo lại index unique trùng lặp. Bổ sung index cho các cột FK phục vụ thao tác xóa và join theo kết quả `EXPLAIN ANALYZE` trên dữ liệu thử nghiệm.

## 5. Transaction cho một lượt chat

### A. Nhận request

1. Xác thực user, kiểm tra quyền hội thoại, kích thước input và rate limit.
2. Che bí mật trong tin nhắn. Từ đây trở đi chỉ dùng bản đã che.
3. Mở transaction, khóa hàng hội thoại bằng `SELECT ... FOR UPDATE`. Luôn kiểm tra `user_id` cùng `id`.
4. Tìm `key_digest` trong hội thoại. Request trùng hợp lệ đi theo đường replay.
5. Nếu có lượt `PROCESSING` còn hạn, trả 409 `CONVERSATION_BUSY`. Lượt quá hạn thì chuyển `FAILED`.
6. Cấp `turn_no`, ghim catalog active, tạo `ai_requests` và lưu user message trong cùng transaction.
7. Commit, đọc lịch sử các lượt hoàn tất, rồi gọi AI ngoài transaction.

Deadline tổng đề xuất là 15 giây.

### B. Hoàn tất request

1. Kiểm tra JSON, operation key, phiên bản catalog, policy, kiểu dữ liệu và nguồn tham số.
2. Mở transaction ngắn, khóa hàng hội thoại và request theo cùng thứ tự như bước nhận.
3. Kiểm tra request còn `PROCESSING` và chưa quá deadline.
4. Lưu recommendations, assistant message, metrics và `result_status`.
5. Chuyển request thành `COMPLETED`, đặt `key_expires_at`, cập nhật hội thoại rồi commit.

### C. Thất bại hoặc tiến trình bị dừng

Lỗi model, timeout hoặc output không hợp lệ chuyển request thành `FAILED`. Giữ user message nội bộ để đối chiếu trong thời hạn lưu dữ liệu, nhưng loại lượt đó khỏi lịch sử trả cho client và context AI.

Nếu tiến trình chết trước cleanup, tác vụ đối chiếu định kỳ hoặc lần nhận request kế tiếp kiểm tra `deadline_at`. Nó đánh dấu request đã hết hạn thành `FAILED`. Không retry suy luận tự động vô hạn. Response đến sau chỉ được chấp nhận khi vẫn giữ quyền hoàn tất.

Nếu client mất kết nối sau commit hoàn tất, gửi lại cùng idempotency key để nhận kết quả đã lưu. Client không được tự động tạo key mới cho cùng một lần gửi khi chưa biết kết quả.

## 6. Truy vấn lịch sử và phân trang

Luôn lọc quyền trước hoặc trong truy vấn. Sắp xếp bằng `turn_no ASC`, và role user trước assistant trong cùng lượt. Dùng cursor dựa trên `turn_no` để tránh lỗi phân trang khi thêm tin nhắn.

```sql
SELECT r.turn_no, m.id, m.role, m.content, m.created_at
FROM conversations c
JOIN ai_requests r ON r.conversation_id = c.id
JOIN messages m ON m.request_id = r.id
WHERE c.id = :conversation_id
  AND c.user_id = :authenticated_user_id
  AND r.execution_status = 'COMPLETED'
  AND r.turn_no > :after_turn_no
ORDER BY r.turn_no ASC,
         CASE m.role WHEN 'user' THEN 0 ELSE 1 END ASC;
```

Triển khai thực tế phân trang theo lượt ở subquery hoặc CTE trước khi join messages, để `LIMIT` không cắt đôi một lượt. Khi xóa hội thoại, kiểm tra quyền và xử lý lượt đang chạy theo cùng quy tắc khóa. Kết quả về muộn sau khi xóa phải bị loại.

## 7. Xóa, lưu trữ và phân quyền

| Quan hệ | Hành vi đề xuất |
|---|---|
| users → conversations | `ON DELETE CASCADE` |
| users → ai_requests | `ON DELETE CASCADE`, gồm metrics stateless gắn user |
| conversations → ai_requests | `ON DELETE CASCADE` |
| ai_requests → messages, recommendations | `ON DELETE CASCADE` |
| catalog_versions → api_endpoints | `ON DELETE RESTRICT` |
| catalog_versions → ai_requests | `ON DELETE RESTRICT` |
| api_endpoints → recommendations | `ON DELETE RESTRICT` |

Thời hạn đề xuất cần nhóm xác nhận gồm lịch sử chat 30 ngày, metrics gắn người dùng 30 ngày và idempotency 24 giờ. Xóa hội thoại phải xóa nội dung liên quan ở database, cache và kết quả tạm. Snapshot backup có chu kỳ hết hạn riêng, cần mô tả trong vận hành trước khi cam kết thời điểm xóa hoàn toàn.

Ứng dụng dùng tài khoản database không có quyền DDL. Pipeline migration có tài khoản riêng. AI Service chỉ có quyền đọc catalog đã xuất bản nếu truy cập database trực tiếp. Import worker chỉ được ghi catalog nháp, việc publish thuộc backend hoặc tác vụ quản trị đã kiểm tra. Các tài khoản không được chia sẻ mật khẩu.

Quyền truy cập hội thoại được kiểm tra bằng user ID đã xác thực tại Backend. Nếu thêm Row Level Security, phải thiết lập và reset tenant/user context theo transaction để connection pool không mang nhầm context sang request khác. RLS là lớp bổ sung cần kiểm thử, không phải giả định đã được triển khai.

Đừng ghi raw context, token đăng nhập, OTP, private key hoặc bí mật provider vào log và metrics. Nội dung chat được mã hóa đường truyền và bảo vệ lưu trữ theo hạ tầng triển khai. Placeholder dùng với AI phải được ánh xạ trong phạm vi một request, có thời hạn và không chia sẻ giữa người dùng.

## 8. Ví dụ catalog SSI

Nguồn đối chiếu là [Danh sách các API FastConnect Trading](https://guide.ssi.com.vn/ssi-products/tieng-viet/fastconnect-trading/danh-sach-cac-api). Ví dụ dưới đây dựa trên endpoint `GET Trading/maxBuyQty` có ba tham số bắt buộc `account`, `instrumentID`, `price`. `operation_key`, phiên bản catalog và bindings là quy ước nội bộ của dự án.

```json
{
  "catalog_version_id": "ssi-demo-01",
  "operation_key": "ssi.trading.maxBuyQty.v2",
  "name": "maxBuyQty",
  "method": "GET",
  "path": "/api/v2/Trading/maxBuyQty",
  "description": "Truy vấn số lượng mua tối đa cho tài khoản cơ sở hoặc phái sinh",
  "parameter_schema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "account": {"type": "string", "minLength": 1},
      "instrumentID": {"type": "string", "minLength": 1},
      "price": {"type": "number"}
    },
    "required": ["account", "instrumentID", "price"],
    "additionalProperties": false
  },
  "parameter_bindings": {
    "account": "query",
    "instrumentID": "query",
    "price": "query"
  },
  "risk_level": "READ",
  "enabled": true
}
```

Giữ account dưới dạng chuỗi để bảo toàn số 0 đầu. Không tự thêm đơn vị giá, bước giá, cận trên hoặc quy tắc thị trường khi chưa đối chiếu tài liệu. Hệ thống chỉ đề xuất API nên không cần lưu thông tin xác thực SSI.

Với `NEED_MORE_INFO`, validate phần tham số đã có theo schema đã bỏ ràng buộc required tạm thời, sau đó tự tính `missing_parameters` từ required gốc. Với `READY`, validate đầy đủ schema gốc. Không tin danh sách missing do model tự khai báo.

## 9. Tìm kiếm ngữ nghĩa tùy chọn

MVP có thể truy xuất danh mục nhỏ bằng PostgreSQL và lọc metadata. Nếu AI Engineer dùng embedding, thêm bảng `api_embeddings` với `api_endpoint_id`, `embedding_model`, `embedding_version`, `dimension`, `embedding`, `created_at`.

Mỗi cấu hình embedding có unique `(api_endpoint_id, embedding_model, embedding_version)`. Dimension phải phù hợp với model và loại cột vector. Khi đổi model hoặc dimension, xây dữ liệu mới, đánh giá rồi chuyển cấu hình retrieval. Luôn lọc `catalog_version_id` của request trước khi lấy candidates.

Chỉ tạo index HNSW hoặc IVFFlat sau khi xác định dimension, metric tương đồng và kiểm tra kế hoạch truy vấn. Không đặt một dimension tùy ý thành yêu cầu của toàn hệ thống.

## 10. Checklist kiểm thử database khi triển khai

- Hai request cùng idempotency key và payload chỉ tạo một lượt, một lần gọi AI.
- Cùng key khác payload nhận 409.
- Hai lượt khác nhau cùng hội thoại không đồng thời đi vào suy luận.
- Lượt quá deadline được dọn an toàn và output về muộn không ghi đè được kết quả.
- OTP gõ trong chat không xuất hiện ở bất kỳ cột nào.
- Lượt `AMBIGUOUS` không có recommendation.
- Không giữ transaction trong lúc chờ model.
- GET history không lộ lượt `PROCESSING` hoặc `FAILED`, không cắt đôi lượt khi phân trang.
- Người dùng A không đọc hoặc xóa hội thoại của B bằng cách thay UUID.
- Xuất bản catalog mới không thay schema của request đang xử lý.
- Recommendation không tham chiếu endpoint khác catalog version.
- Request stateless không tạo messages, recommendations hoặc raw context trong log.
- Xóa hội thoại dọn dữ liệu theo cascade và response đến muộn không phục hồi dữ liệu đã xóa.
- `account` có số 0 đầu vẫn nguyên vẹn sau lưu và đọc.
- Metrics không biết token hoặc chi phí giữ NULL và được báo tỷ lệ dữ liệu thiếu.

Các mục trên là điều kiện nghiệm thu cần thực thi bằng migration và integration test sau khi có source code. Việc hoàn thành tài liệu này chưa chứng minh các điều kiện đã chạy thành công.
