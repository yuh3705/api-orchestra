import catalog from './api/catalog.json'

const titles = new Map(catalog.map((api) => [`${api.method} ${api.path}`, api.title]))

/** API chỉ trả đường dẫn, tên tiếng Việt lấy từ danh mục đi kèm. */
export const apiTitle = ({ method, path }) => titles.get(`${method} ${path}`) ?? path.split('/').at(-1)

const FIELDS = {
  account: 'Số tài khoản',
  beneficiaryAccount: 'Tài khoản nhận',
  instrumentID: 'Mã chứng khoán',
  price: 'Giá',
  quantity: 'Khối lượng',
  amount: 'Số tiền',
  startDate: 'Từ ngày',
  fromDate: 'Từ ngày',
  endDate: 'Đến ngày',
  toDate: 'Đến ngày',
  settleDate: 'Ngày tất toán',
  market: 'Thị trường',
  marketID: 'Thị trường',
  exchangeID: 'Sàn',
  buySell: 'Chiều lệnh',
  side: 'Chiều lệnh',
  orderType: 'Loại lệnh',
  orderID: 'Mã lệnh',
  fcoid: 'Mã lệnh điều kiện',
  entitlementID: 'Mã quyền',
  type: 'Loại',
  stopOrder: 'Lệnh dừng',
  stopPrice: 'Giá dừng',
  stopType: 'Kiểu dừng',
  querySummary: 'Gộp vị thế đối ứng',
  ciaAmount: 'Số tiền muốn ứng',
  receiveAmount: 'Số tiền thực nhận',
  remark: 'Ghi chú',
  operator: 'Điều kiện so sánh',
  processStatus: 'Trạng thái',
  pageIndex: 'Trang',
  pageSize: 'Số dòng mỗi trang',
}
export const fieldLabel = (name) => FIELDS[name] ?? name

/** Đoạn mở đầu điền sẵn vào ô nhập khi bấm một trường còn thiếu. */
export const fieldPrompt = (name) =>
  ({
    account: 'Tài khoản ',
    price: 'Giá ',
    quantity: 'Khối lượng ',
    instrumentID: 'Mã ',
    startDate: 'Từ ngày ',
    fromDate: 'Từ ngày ',
    endDate: 'Đến ngày ',
    toDate: 'Đến ngày ',
  })[name] ?? `${fieldLabel(name)} `

const MEANINGS = {
  buySell: { B: 'mua', S: 'bán' },
  market: { VN: 'cơ sở', VNFE: 'phái sinh' },
  marketID: { VN: 'cơ sở', VNFE: 'phái sinh' },
  stopOrder: { False: 'không', True: 'có' },
}
const UNGROUPED = new Set(['pageIndex', 'pageSize'])

/** Chỉ định dạng khi hiển thị. Chuỗi như số tài khoản luôn giữ nguyên. */
export function formatValue(name, value) {
  if (typeof value === 'number' && !UNGROUPED.has(name)) return value.toLocaleString('vi-VN')
  if (typeof value === 'boolean') return value ? 'có' : 'không'
  return String(value)
}
export const valueMeaning = (name, value) => MEANINGS[name]?.[value]
