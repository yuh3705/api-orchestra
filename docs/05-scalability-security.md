# Khả năng chịu tải, bảo mật và vận hành

Phiên bản đề xuất cho bài tập lớn API Orchestrator. Nội dung này là thiết kế và kế hoạch kiểm chứng. Chưa chạy benchmark, triển khai production hoặc gọi giao dịch SSI.

## 1. Phạm vi và giả định

MVP nhận context, đề xuất API SSI và trích xuất tham số. Hệ thống chỉ trả về đề xuất và không gọi endpoint giao dịch SSI. Backend dùng FastAPI async, Nginx, PostgreSQL, Redis và AI Service qua HTTP đồng bộ. MVP chưa cần hàng đợi nền. JWT xác định người dùng và quyền sở hữu hội thoại.

Yêu cầu “hàng nghìn request” đang chờ nhóm thống nhất đơn vị. Thiết kế không cam kết một mức tải khi chưa đo trên cấu hình cụ thể.

| Đại lượng | Cách hiểu | Cần xác nhận |
|---|---|---|
| Request/giây, RPS | Số request bắt đầu hoặc hoàn tất mỗi giây | Dùng RPS đầu vào hay throughput hoàn tất |
| Request đồng thời | Số request đang chờ và đang xử lý | Mức tải ổn định hay đột biến |
| Người dùng đồng thời | Số người đang hoạt động | Tần suất gửi tin của mỗi người |
| Độ trễ p95 | 95% request có thời gian phản hồi không vượt giá trị này | Ngưỡng theo endpoint và model |

Với tải ổn định, số request đang xử lý trung bình xấp xỉ throughput nhân thời gian phản hồi trung bình. Nếu đạt 100 RPS và trung bình 3 giây, hệ thống có khoảng 300 request đang xử lý. Đây là ước tính lập kế hoạch, không phải kết quả benchmark.

## 2. Ngân sách thời gian và tài nguyên

Các con số trong bảng là cấu hình khởi đầu để đo và điều chỉnh. Cần áp dụng deadline tổng xuyên suốt, không cộng các timeout nối tiếp vượt 15 giây.

| Thành phần | Cấu hình đề xuất | Hành vi |
|---|---|---|
| Request điều phối | Deadline tổng 15 giây | Trả 504 khi hết hạn |
| Gọi AI Service | Tối đa 12 giây và không vượt deadline còn lại | Hủy tác vụ khi hết hạn |
| Nginx | Read timeout 20 giây | Backend có cơ hội trả lỗi trước proxy |
| HTTP client | Pool tái sử dụng, connect timeout tối đa 2 giây | Nằm trong ngân sách AI 12 giây |
| Database | Transaction ngắn, statement timeout cấu hình theo truy vấn | Không giữ transaction trong lúc chờ LLM |
| Lịch sử chat | Giới hạn số tin, độ dài và tổng token | Từ chối context quá lớn hoặc rút gọn theo chính sách công khai |
| Đầu ra model | Giới hạn token và kích thước response | Trả 502 nếu vượt contract hoặc sai schema |

Async giúp worker chờ I/O hiệu quả. Throughput còn phụ thuộc quota model, CPU, bộ nhớ, connection pool và database. Không sử dụng HTTP client hoặc driver đồng bộ trong event loop. Không mở một client mới cho từng request.

Áp dụng hai lớp giới hạn riêng. Rate limit theo người dùng được lưu ở Redis để thống nhất giữa các instance. Giới hạn số lần gọi AI đang chạy dùng bộ đếm hoặc lease dùng chung có TTL để bảo vệ quota toàn hệ thống. Semaphore trong một process chỉ bảo vệ process đó. Tính tổng giới hạn của mọi worker và instance khi triển khai.

Khi hết năng lực xử lý, từ chối sớm bằng 503. Khi người dùng vượt hạn mức, trả 429 với `Retry-After`. Hàng đợi ngầm trong pool và thời gian chờ lấy slot đều phải có giới hạn. Nếu Redis không khả dụng, MVP trả 503 cho endpoint điều phối cần quota và lease, tránh xử lý vượt ngân sách hoặc tạo lượt chat trùng.

## 3. Mở rộng và cache

| Hạng mục | MVP | Khi có số liệu chứng minh cần mở rộng |
|---|---|---|
| Backend | Instance stateless, có thể nhân bản sau Nginx | Điều chỉnh số worker và replica theo CPU, RAM và p95 |
| Dữ liệu hội thoại | PostgreSQL, index theo conversation và thứ tự tin | Kiểm tra query plan và pool trước khi thêm replica |
| Danh mục API | Snapshot bất biến có phiên bản, có thể cache | Cache key gồm catalog version và operation key |
| AI Service | Pool HTTP và giới hạn concurrency | Thêm replica nếu quota provider còn đủ |
| Retrieval | Đo phương án danh mục rút gọn và retrieval | pgvector khi chất lượng hoặc kích thước dữ liệu cần |
| Xử lý tài liệu | Tác vụ quản trị riêng | Worker nền khi thời gian ingest ảnh hưởng vận hành |
| Điều phối bất đồng bộ | Chưa dùng | Queue có giới hạn, job ID và polling/SSE nếu chấp nhận thời gian chờ dài |

Không cache response có thông tin tài khoản để chia sẻ giữa người dùng. Nếu cần cache kết quả AI, khóa phải bao gồm tenant/user, context chuẩn hóa, catalog version, model và phiên bản prompt. TTL, quyền truy cập và xóa dữ liệu phải áp dụng cả bản cache. MVP nên chỉ cache danh mục công khai để giảm độ phức tạp.

Một replica mới không làm tăng quota provider. Đánh giá cả RPM và TPM, tách input/output khi provider có hạn mức riêng. Chi phí ước tính dựa trên token thực tế và bảng giá có thời điểm hiệu lực. Không gọi nhiều model song song cho một tin nhắn trong luồng người dùng chỉ để so sánh. Benchmark model là luồng đánh giá riêng.

## 4. Kịch bản benchmark

Chỉ chạy trên môi trường thử nghiệm được cho phép với tài khoản và context giả. Không dùng request đặt lệnh thật, token SSI hoặc thông tin khách hàng. Dùng endpoint `POST /api/v1/orchestrate` với danh sách `messages` gồm `role` là `user` hoặc `assistant` và `content`. Backend lấy danh tính từ JWT, không lấy user ID do client tự khai.

### 4.1. Kiểm tra Backend với Mock AI

Mock trả đúng contract sau khoảng trễ cố định 1 giây, rồi chạy lại với 3 giây và 5 giây. Định nghĩa seed và phân bố độ trễ nếu thêm jitter. Ghi lại CPU, RAM, số replica, worker, pool, phiên bản source, kích thước context và catalog.

| Bước | Tải đề xuất | Kiểm tra |
|---|---|---|
| Smoke | 1 VU, 10 request | JWT, JSON và kết quả đúng |
| Baseline | 5 RPS trong 2 phút | Chi phí nền và độ trễ bình thường |
| Ramp | 10 → 25 → 50 → 100 RPS, mỗi mức 2 phút | Throughput, p95, slot AI và connection pool |
| Concurrency | 100 → 500 → 1.000 VU, mỗi mức 2 phút | Resource exhaustion, từ chối có kiểm soát |
| Spike | Tăng gấp 3 tải baseline trong 30 giây | 429/503 đúng, phục hồi sau đỉnh tải |
| Soak | 20 RPS trong 30 phút | Bộ nhớ, connection leak, lượt quá deadline |
| Scale | Lặp baseline với 1, 2 và 4 replica | Mức cải thiện và nút thắt dùng chung |

VU là virtual user. Closed-loop với VU chờ response sẽ giảm lưu lượng đầu vào khi hệ thống chậm. Vì vậy cần đo cả `constant-arrival-rate` để biết hệ thống có giữ được RPS mục tiêu hay không. Báo cáo `dropped_iterations` cùng throughput thực tế.

Ví dụ script k6 cho mốc tải cố định. Lưu thành file riêng khi triển khai benchmark và chạy lần lượt với biến `RATE`. Script này là mẫu chưa thực thi, dùng JWT của môi trường test và Mock AI được cấu hình ở phía server.

```javascript
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  scenarios: {
    inference: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 10),
      timeUnit: '1s',
      duration: __ENV.DURATION || '2m',
      preAllocatedVUs: 100,
      maxVUs: 1000,
    },
  },
  thresholds: {
    checks: ['rate>=0.99'],
    http_req_failed: ['rate<=0.01'],
    http_req_duration: ['p(95)<5000'],
    dropped_iterations: ['count==0'],
  },
}

export default function () {
  const payload = JSON.stringify({
    messages: [{ role: 'user', content: 'Tôi muốn xem số dư tiền tài khoản cơ sở DEMO001' }],
  })
  const response = http.post(`${__ENV.BASE_URL}/api/v1/orchestrate`, payload, {
    headers: {
      Authorization: `Bearer ${__ENV.TEST_JWT}`,
      'Content-Type': 'application/json',
    },
    timeout: '17s',
  })
  check(response, {
    'kết quả nghiệp vụ hợp lệ': (r) => {
      try {
        const body = r.json()
        return r.status === 200 && body.status === 'READY' && body.apis.length === 1 &&
          body.apis[0].path === '/api/v2/Trading/cashAcctBal' &&
          body.apis[0].parameters.account === 'DEMO001' && body.apis[0].missing_parameters.length === 0
      } catch (_) {
        return false
      }
    },
  })
}
```

Để đo mốc nghiệm thu, đặt RATE=100 và DURATION=10m. Với tải đồng thời, ghi nhận số request thực sự đang xử lý tại Backend. 1.000 VU không tự chứng minh đã đạt 1.000 request đồng thời.

Ngưỡng mẫu p95 dưới 5 giây chỉ dùng cho Mock AI trễ 3 giây tại tải đã xác định là trong năng lực. Phân bổ đủ test user và quota để benchmark không bị giới hạn bởi một JWT dùng chung. Ở thử nghiệm quá tải, dùng script/ngưỡng riêng để chấp nhận các lỗi 429/503 dự kiến và đo tỷ lệ phục hồi. Không xóa lỗi khỏi báo cáo để làm đẹp throughput.

### 4.2. Kiểm tra với model thật

Chạy cùng bộ context đã khử dữ liệu nhạy cảm, cùng catalog version và cấu hình generation có ghi nhận. Khởi đầu concurrency 1, sau đó tăng trong quota và ngân sách đã được cấp. Thu thập TTFT chỉ khi đường truyền thực sự hỗ trợ streaming và đo được. Với API JSON đồng bộ, ưu tiên độ trễ hoàn tất.

| Nhóm số liệu | Nội dung |
|---|---|
| Hiệu năng | RPS đầu vào, throughput hoàn tất, p50/p95/p99, timeout |
| Độ chính xác | Đúng API, đúng tham số, phát hiện thiếu thông tin và NO_MATCH |
| Chi phí | Input/output tokens, số lần gọi, chi phí trên 1.000 yêu cầu và trên câu trả lời đúng |
| Độ ổn định | Lỗi 429 từ provider, 5xx, JSON sai, retry, yêu cầu bị từ chối |

Không dùng benchmark mock để kết luận hệ thống với AI thật đạt cùng throughput. Không dùng latency nhanh để suy ra chất lượng chọn API tốt. Nhóm AI sở hữu dataset và đáp án, Backend cung cấp metrics và trace để ghép kết quả.

### 4.3. Tiêu chí nghiệm thu đề xuất

Nhóm trưởng cần xác nhận các mục tiêu này trước khi coi là cam kết.

- Tại 100 RPS với Mock AI trễ 3 giây, thử nghiệm 10 phút đạt ít nhất 99% response HTTP 200 hợp lệ, p95 dưới 5 giây và không có `dropped_iterations`.
- 1.000 request đồng thời không làm tiến trình chết hoặc làm tăng bộ nhớ không kiểm soát. Chấp nhận từ chối có kiểm soát theo cấu hình quota, báo cáo rõ tỷ lệ 200/429/503/504.
- Sau spike, throughput và p95 trở về mức baseline trong 60 giây khi các dependency đã bình thường.
- Hai người dùng không thể đọc, ghi hoặc xóa hội thoại của nhau trong kiểm thử phân quyền.
- Gửi lại cùng `Idempotency-Key` và payload trong thời hạn lưu trả cùng kết quả mà không tạo thêm tin nhắn hay lần gọi AI.
- Không xuất hiện secret, OTP hoặc số tài khoản nguyên vẹn trong log và trace đã lấy mẫu để kiểm tra.

Mục tiêu 100 RPS là mốc thiết kế đề xuất, cần điều chỉnh sau baseline theo tài nguyên thật. Báo cáo ghi cả mục tiêu thất bại, cấu hình và nguyên nhân quan sát được.

## 5. Threat model và biện pháp

| Ranh giới hoặc nguy cơ | Biện pháp | Bài kiểm tra |
|---|---|---|
| Truy cập hội thoại người khác | Mọi truy vấn có điều kiện owner từ JWT | User B dùng conversation ID của A nhận 404 |
| JWT giả, hết hạn hoặc sai audience | Kiểm tra chữ ký, algorithm allowlist, issuer, audience, expiry | Token bị sửa và token hết hạn nhận 401 |
| Client tự khai role system | Public API chỉ nhận user/assistant | Role system/tool nhận 422 |
| Prompt injection trong chat/docs | Coi context và docs là dữ liệu, schema và policy kiểm tra ngoài model | Context yêu cầu bỏ luật vẫn không sinh endpoint tùy ý |
| Model bịa API hoặc path | Model trả operation key, Backend resolve từ catalog version đã ghim | API không có trong catalog nhận 502 |
| Model bịa tham số | Schema validation và gắn nguồn giá trị với context hoặc quy tắc chuẩn hóa | Tham số không có căn cứ bị loại hoặc yêu cầu hỏi lại |
| Thiếu tham số | Trả NEED_MORE_INFO, không tự điền số tài khoản hay giá | Câu hỏi thiếu giá được hỏi bổ sung |
| OTP hoặc PIN gõ trong chat bị lưu | Che trước khi ghi database, log và cache | Gửi tin chứa OTP giả rồi tìm trong mọi bảng và log |
| Lộ dữ liệu cho provider | Giảm dữ liệu, thay tài khoản bằng placeholder theo request nếu khả thi | Kiểm tra payload gửi model không chứa secret |
| Lộ dữ liệu qua cache/log | Không log raw prompt mặc định, redact, phân quyền và retention | Truy vấn log và cache bằng tài khoản không có quyền bị chặn |
| Lộ key model | Secret runtime, key riêng môi trường, rotate và giới hạn ngân sách | Secret không nằm trong repo, response hoặc frontend bundle |
| Abuse và chi phí | Quota theo user, concurrency toàn hệ thống, giới hạn token/bytes | Spam nhận 429, payload lớn nhận 413 hoặc 422 theo contract |
| SSRF từ API docs hoặc model | Ingest chỉ từ nguồn quản trị đã allowlist, chặn private IP và redirect ngoài policy | URL localhost và metadata endpoint bị từ chối |
| SQL injection | Parameterized query, role DB tối thiểu | Chuỗi SQL trong content được lưu như dữ liệu |
| XSS qua câu trả lời | Frontend escape text và sanitize Markdown nếu render | HTML/script trong content không thực thi |
| Rò rỉ credential qua CORS | Chỉ allow origin của Frontend, token không đặt trong URL | Origin ngoài allowlist không đọc được response |

Public role `assistant` trong `/orchestrate` do caller cung cấp chỉ là context chưa đáng tin. Nó không có quyền thay đổi system prompt, catalog, model hoặc chính sách. Với endpoint hội thoại, Backend đọc lịch sử từ database và client chỉ gửi tin nhắn mới.

Masking không bảo đảm vô danh hoàn toàn. Thông tin định danh có thể nằm trong nội dung tự do. Kiểm soát provider, chính sách lưu dữ liệu và sự đồng ý sử dụng dữ liệu phải được thống nhất trước khi dùng dữ liệu thật. MVP dùng dữ liệu giả. Thiết kế không cần lưu thông tin xác thực giao dịch SSI.

## 6. Luồng lỗi, retry và đồng thời

| Tình huống | HTTP đề xuất | Xử lý |
|---|---|---|
| Context hoặc tham số request sai schema | 422 | Không gọi AI |
| Payload vượt giới hạn HTTP | 413 | Chặn sớm ở proxy và ứng dụng |
| Không có token hợp lệ | 401 | Không đọc hội thoại |
| Không sở hữu hội thoại hoặc không tồn tại | 404 | Tránh xác nhận sự tồn tại của tài nguyên người khác |
| Một lượt khác của cùng hội thoại đang chạy | 409 | Frontend đợi lượt trước hoàn tất rồi gửi lại |
| Trùng key nhưng payload khác | 409 | Người dùng hoặc client phải tạo key mới |
| Vượt quota người dùng | 429 | Có `Retry-After` |
| Hết slot AI, dependency thiết yếu lỗi | 503 | Từ chối sớm và không tạo lượt AI mới |
| AI trả sai schema hoặc API không hợp lệ | 502 | Lưu lỗi đã khử dữ liệu nhạy cảm |
| Hết deadline tổng hoặc AI timeout | 504 | Hủy tác vụ và giải phóng slot |
| Không tìm thấy API phù hợp | 200, NO_MATCH | Đây là kết quả nghiệp vụ |
| Thiếu tham số có thể hỏi lại | 200, NEED_MORE_INFO | Trả danh sách thiếu và câu hỏi |
| Yêu cầu có nhiều cách hiểu | 200, AMBIGUOUS | Trả câu hỏi làm rõ, không đề xuất API |

MVP không tự retry gọi model trong request của người dùng, giúp deadline và chi phí dễ dự đoán. Nếu bổ sung retry sau benchmark, chỉ retry lỗi tạm thời, có exponential backoff và jitter, giữ nguyên request ID và không vượt deadline tổng. Timeout không chứng minh provider chưa xử lý hoặc chưa tính phí. Ghi nhận lần gọi chưa xác định, không báo chi phí bằng 0.

Với `POST /api/v1/conversations/{conversation_id}/messages`, `Idempotency-Key` có phạm vi theo user và endpoint/hội thoại. Backend lưu request hash, trạng thái và kết quả với unique constraint. Cùng key và cùng payload khi đang chạy trả 409. Sau khi hoàn tất, replay trả kết quả đã lưu. TTL đề xuất 24 giờ phải được công bố trong contract. Trước khi key hết hạn, không tạo thêm lượt chỉ vì client mất kết nối.

Mỗi hội thoại chỉ có một lượt đang xử lý trong MVP. Ràng buộc này là unique index trên `ai_requests` cùng `deadline_at` (xem [thiết kế database](03-database-design.md)), không giữ khóa transaction xuyên suốt lời gọi model. Sau khi worker chết, lượt quá hạn chuyển sang thất bại. Worker cũ không ghi được kết quả vì lượt không còn ở trạng thái `PROCESSING`. API lịch sử chỉ trả các lượt đã hoàn tất để lần suy luận sau không nhìn thấy nửa lượt.

`POST /api/v1/orchestrate` là stateless và không lưu raw context. Client gửi lại request mới có thể phát sinh phí model lần nữa. Không suy rộng cơ chế idempotency của endpoint tin nhắn sang endpoint này nếu contract chưa quy định.

## 7. Quan sát và vận hành

Mọi response có request ID để tra trace. Log có request ID, route, status, thời gian, catalog version và model ID. Không dùng user ID hoặc conversation ID làm nhãn Prometheus có cardinality cao. Metrics token và chi phí có thể tổng hợp theo model và môi trường, không ghi raw context.

Theo dõi RPS, 4xx/5xx, p50/p95/p99, số request đang chạy, số slot AI, event loop lag, CPU/RAM, HTTP/DB pool wait, Redis errors, provider 429 và tỷ lệ JSON không hợp lệ. Alert ban đầu dựa trên ngưỡng được hiệu chỉnh từ baseline, có cả cảnh báo ngân sách.

Liveness chỉ kiểm tra tiến trình còn đáp ứng. Readiness kiểm tra dependency thiết yếu trong timeout ngắn và phiên bản catalog đang sẵn sàng. Health check không gọi model tính phí. Khi shutdown, ngừng nhận request mới, drain request đang chạy trong giới hạn và đóng pool.

Triển khai ban đầu bằng Docker Compose cho môi trường học tập và staging. Trước release, chạy unit/integration test, migration check, contract validation và smoke test. Migration có kế hoạch tương thích với bản đang chạy. Backup PostgreSQL theo retention đã chọn, mã hóa và thử khôi phục vào môi trường riêng. Backup chứa nội dung chat phải nằm trong chính sách xóa/retention được công bố.

Khi provider lỗi, trả lỗi có request ID, giữ nguyên dữ liệu cần replay và quan sát circuit breaker nếu triển khai. Khi catalog mới lỗi, quay về snapshot đã được kiểm tra mà không sửa nội dung snapshot cũ. Khi nghi lộ key, thu hồi và rotate key qua secret runtime, kiểm tra log và ngân sách.

## 8. Checklist bàn giao

- Nhóm trưởng chốt đơn vị tải, mục tiêu p95, hạ tầng, ngân sách và quota model.
- Backend và AI chốt schema, giới hạn token, phiên bản catalog và cách thể hiện nguồn tham số.
- Frontend dùng cùng contract lỗi, gửi idempotency key và xử lý lượt đang chạy.
- Có báo cáo benchmark ghi cấu hình và số liệu thật, phân biệt rõ mock với model thật.
- Có bằng chứng kiểm thử phân quyền, validation, redaction, timeout, replay và phục hồi worker.

Nguồn phạm vi nghiệp vụ là [SSI FastConnect Trading](https://guide.ssi.com.vn/ssi-products/tieng-viet/fastconnect-trading/danh-sach-cac-api). Các giới hạn và ngưỡng trong tài liệu là đề xuất của nhóm thiết kế, cần đo và phê duyệt trước khi đưa vào SLA.
