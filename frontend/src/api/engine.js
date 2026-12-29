// Bộ giả lập phần AI. Chỉ nhận các mẫu câu trong kịch bản demo, không phải model ngôn ngữ.
import catalog from './catalog.json'
import { ApiError } from './errors.js'
import { SECRET } from './mask.js'

const byPath = new Map(catalog.map((api) => [api.path, api]))
const trading = (name) => `/api/v2/Trading/${name}`

const CASH_TRANSFERS = '/api/v2/cash/transferHistories'
const STOCK_TRANSFERS = '/api/v2/stock/transferHistories'
const NEW_ORDER = trading('NewOrder')
const AMBIGUOUS_TRANSFER = 'ambiguous-transfer'

// Lệnh thường không dùng các trường này dù bảng SSI ghi bắt buộc.
const STOP_FIELDS = new Set(['stopPrice', 'stopType', 'stopStep', 'profitStep'])
const DATE_FIELDS = { startDate: 'start', fromDate: 'start', endDate: 'end', toDate: 'end' }
const NOT_TICKERS = new Set(['OTP', 'PIN', 'API', 'VND', 'ATO', 'ATC', 'MUA', 'BAN', 'XEM', 'TRA', 'GIA'])
const KNOWN_TICKERS = /\b(fpt|hpg|vnm|vcb|ssi|mwg|vic|vhm|tcb|mbb|acb|vnd)\b/

const QUESTIONS = {
  account: 'số tài khoản',
  instrumentID: 'mã chứng khoán',
  price: 'mức giá',
  quantity: 'khối lượng',
  orderType: 'loại lệnh',
  startDate: 'ngày bắt đầu',
  fromDate: 'ngày bắt đầu',
  endDate: 'ngày kết thúc',
  toDate: 'ngày kết thúc',
}

const plain = (text) =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

const joinList = (items) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} và ${items.at(-1)}`

function detectIntents(text, pendingTransfer) {
  const s = plain(text)
  const found = new Set()
  const aboutStock = /chung khoan|co phieu/.test(s)
  const aboutCash = /\btien\b/.test(s)

  if (pendingTransfer && aboutStock !== aboutCash) {
    return [aboutStock ? STOCK_TRANSFERS : CASH_TRANSFERS]
  }
  const transfers = /lich su chuyen/.test(s)
  if (transfers) {
    found.add(aboutStock === aboutCash ? AMBIGUOUS_TRANSFER : aboutStock ? STOCK_TRANSFERS : CASH_TRANSFERS)
  }
  const askMaxBuy = /mua (duoc )?(toi da|bao nhieu)|toi da.{0,20}\bmua\b|suc mua/.test(s)
  const askMaxSell = /ban (duoc )?toi da|toi da.{0,20}\bban duoc\b/.test(s)
  if (askMaxBuy) found.add(trading('maxBuyQty'))
  if (askMaxSell) found.add(trading('maxSellQty'))
  if (/lich su (dat )?lenh/.test(s)) found.add(trading('orderHistory'))
  if (/lenh.{0,12}(hom nay|trong ngay)/.test(s)) found.add(trading('OrderBook'))
  if (!transfers && /so du|\b(tra|xem|kiem tra)\b.{0,15}\btien\b/.test(s)) found.add(trading('cashAcctBal'))
  if (/danh muc/.test(s)) found.add(trading('stockPosition'))
  if (!askMaxBuy && !askMaxSell && /\b(mua|ban) \d|\bdat (lenh )?(mua|ban)\b/.test(s)) found.add(NEW_ORDER)
  return [...found]
}

function parseAmount(raw, unit) {
  if (unit) return Math.round(Number(raw.replace(',', '.')) * 1000)
  return Number(raw.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'))
}

function parseDate(raw) {
  const [day, month, year] = raw.split('/').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const real = date.getUTCDate() === day && date.getUTCMonth() === month - 1
  return real ? date.getTime() : null
}

function extract(text, missing) {
  const s = plain(text)
  const values = {}
  const only = missing.length === 1 ? missing[0] : null
  const bare = text.trim().match(/^\d[\d.,]*$/)?.[0]

  const account =
    s.match(/(?:tai khoan|\btk\b)\D{0,20}(\d{6,10})\b/)?.[1] ??
    s.match(/(?:^|[^\d/.])(0\d{5,9})(?![\d/])/)?.[1] ??
    (only === 'account' && /^\d{6,10}$/.test(bare ?? '') ? bare : undefined)
  if (account) values.account = account

  const ticker =
    [...text.matchAll(/(?<![\p{L}\d])[A-Z][A-Z0-9]{2}(?![\p{L}\d])/gu)]
      .map(([match]) => match)
      .find((match) => !NOT_TICKERS.has(match)) ?? s.match(KNOWN_TICKERS)?.[1].toUpperCase()
  if (ticker) values.instrumentID = ticker

  const price = s.match(/\bgia\b\D{0,12}?([1-9][\d.,]*)\s*(k\b|nghin|ngan)?/)
  if (price) values.price = parseAmount(price[1].replace(/[.,]$/, ''), price[2])
  else if (only === 'price' && bare) values.price = parseAmount(bare)

  const quantity =
    s.match(/\b(?:mua|ban|khoi luong|so luong)\s+(?:la\s+)?(\d[\d.]*)/) ??
    s.match(/(\d[\d.]*)\s*(?:co phieu|cp|co)\b/)
  if (quantity) values.quantity = parseAmount(quantity[1])
  else if (only === 'quantity' && bare) values.quantity = parseAmount(bare)

  const orderType = text.match(/(?<![\p{L}\d])(LO|MP|ATO|ATC)(?![\p{L}\d])/u)?.[1]
  if (orderType) values.orderType = orderType
  if (/\bban \d|\bdat (lenh )?ban\b/.test(s)) values.buySell = 'S'
  else if (/\bmua \d|\bdat (lenh )?mua\b/.test(s)) values.buySell = 'B'

  const dates = [...s.matchAll(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g)]
  dates.forEach((match, index) => {
    const before = s.slice(Math.max(0, match.index - 24), match.index)
    let slot = index === 0 ? 'start' : 'end'
    if (dates.length === 1) {
      if (/(den|ket thuc)\D*$/.test(before)) slot = 'end'
      else if (!/(tu|bat dau)\D*$/.test(before) && DATE_FIELDS[only]) slot = DATE_FIELDS[only]
    }
    values[slot] = match[0].split('/').map((part) => part.padStart(2, '0')).join('/')
  })
  return values
}

function resolve(path, values) {
  const api = byPath.get(path)
  const known = { ...values }
  const problems = []

  for (const [slot, label] of [['start', 'bắt đầu'], ['end', 'kết thúc']]) {
    if (known[slot] && parseDate(known[slot]) === null) {
      problems.push(`Ngày ${label} ${known[slot]} không có trong lịch.`)
      delete known[slot]
    }
  }
  if (known.start && known.end && parseDate(known.start) > parseDate(known.end)) {
    problems.push('Ngày bắt đầu đang sau ngày kết thúc.')
    delete known.start
  }
  for (const [field, slot] of Object.entries(DATE_FIELDS)) known[field] = known[slot]
  if (path === NEW_ORDER) {
    known.market = 'VN'
    known.stopOrder = 'False'
    // Giá dương chỉ dùng cho lệnh LO.
    if (known.price && !known.orderType) known.orderType = 'LO'
  }

  const parameters = {}
  const missing = []
  for (const { name, required, origin } of api.parameters) {
    if (origin !== 'conversation' || (path === NEW_ORDER && STOP_FIELDS.has(name))) continue
    if (known[name] !== undefined) parameters[name] = known[name]
    else if (required) missing.push(name)
  }
  return {
    problems,
    api: {
      operation_key: api.operation_key,
      method: api.method,
      path: api.path,
      parameters,
      missing_parameters: missing,
    },
  }
}

const reply = (status, message, apis = []) => ({ status, apis, message })

/** Nhận các tin nhắn của người dùng theo thời gian, trả { status, apis, message } cho tin cuối. */
export function analyse(userMessages) {
  let paths = []
  let values = {}
  let pendingTransfer = false
  let outcome

  for (const message of userMessages) {
    const text = message.replaceAll(SECRET, ' ')
    const intents = detectIntents(text, pendingTransfer)
    if (intents.length > 3) {
      throw new ApiError({
        status: 422,
        code: 'UNSUPPORTED_SCOPE',
        message: 'Mỗi lượt chỉ hỗ trợ tối đa 3 thao tác. Hãy tách thành nhiều câu.',
      })
    }
    const missing = [...new Set(paths.flatMap((path) => resolve(path, values).api.missing_parameters))]
    const extracted = extract(text, missing)

    if (intents.includes(AMBIGUOUS_TRANSFER)) {
      pendingTransfer = true
      paths = []
      values = { ...values, ...extracted }
      outcome = reply('AMBIGUOUS', 'Bạn muốn xem lịch sử chuyển tiền hay chuyển chứng khoán?')
      continue
    }
    if (intents.length) {
      // Đổi yêu cầu thì chỉ giữ tài khoản và mã, không mang giá hay ngày của yêu cầu cũ sang.
      if (!pendingTransfer && intents.join() !== paths.join()) {
        values = Object.fromEntries(
          ['account', 'instrumentID'].filter((key) => values[key]).map((key) => [key, values[key]]),
        )
      }
      paths = intents
      pendingTransfer = false
    } else if (!paths.length || !Object.keys(extracted).length) {
      outcome = pendingTransfer
        ? reply('AMBIGUOUS', 'Bạn muốn xem lịch sử chuyển tiền hay chuyển chứng khoán?')
        : reply('NO_MATCH', 'Danh mục hiện tại chưa hỗ trợ yêu cầu này.')
      if (pendingTransfer) values = { ...values, ...extracted }
      continue
    }

    values = { ...values, ...extracted }
    const resolved = paths.map((path) => resolve(path, values))
    const apis = resolved.map(({ api }) => api)
    const labels = new Set(apis.flatMap((api) => api.missing_parameters.map((name) => QUESTIONS[name] ?? name)))
    const problems = [...new Set(resolved.flatMap((item) => item.problems))]
    outcome = labels.size
      ? reply('NEED_MORE_INFO', [...problems, `Bạn cho mình biết ${joinList([...labels])} nhé?`].join(' '), apis)
      : reply('READY', `Đã xác định API: ${joinList(paths.map((path) => byPath.get(path).title.toLowerCase()))}.`, apis)
  }
  return outcome
}
