// Gộp kết quả trong results/ thành reports/benchmark.md: node src/report.mjs
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { summarize } from './score.mjs';

const root = new URL('..', import.meta.url);
const config = JSON.parse(readFileSync(new URL('config/models.json', root), 'utf8'));
const SPLITS = { golden: { size: 120, repeat: 3 }, pilot: { size: 24, repeat: 1 } };

// Với mỗi model lấy lần chạy đầy đủ mới nhất
function load(split, model) {
  const dirs = readdirSync(new URL('results/', root)).filter((d) => d.endsWith(`-${split}`)).sort().reverse();
  for (const d of dirs) {
    const file = new URL(`results/${d}/${model.replace(/[^\w.-]/g, '_')}.jsonl`, root);
    if (!existsSync(file)) continue;
    const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    if (rows.length === SPLITS[split].size * SPLITS[split].repeat) return rows;
  }
  return null;
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const share = (rows, f) => (rows.length ? rows.filter(f).length / rows.length : 0);
const group = (rows, k) => Object.groupBy(rows, (r) => r[k]);
const table = (head, body) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...body.map((r) => `| ${r.join(' | ')} |`), ''].join('\n');

// Khoảng tin cậy Wilson 95%, n = số mẫu khác nhau (lặp lại không làm tăng cỡ mẫu)
function wilson(p, n, z = 1.96) {
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return `${((mid - half) * 100).toFixed(0)}–${((mid + half) * 100).toFixed(0)}%`;
}

const stats = (split) =>
  config.default.flatMap((model) => {
    const rows = load(split, model);
    if (!rows) return [];
    const s = summarize(model, rows);
    const runs = Object.values(group(rows, 'run')).map((g) => share(g, (r) => r.exact));
    const stable = share(Object.values(group(rows, 'id')), (g) => new Set(g.map((r) => r.exact)).size === 1);
    return [{ ...s, rows, min: Math.min(...runs), max: Math.max(...runs), stable, usdPerCorrect1k: s.exact ? s.usdPer1k / s.exact : Infinity }];
  }).sort((a, b) => b.exact - a.exact || a.usdPer1k - b.usdPer1k);

const notes = new URL('reports/nhan-xet.md', root);
const out = [
  '# Benchmark model cho API Orchestrator (SSI FastConnect Trading)',
  '',
  `Ngày tạo: ${new Date().toISOString().slice(0, 10)}. Dữ liệu: Golden Dataset v1. Gọi qua OpenRouter, ghim nhà cung cấp.`,
  '',
  ...(existsSync(notes) ? [readFileSync(notes, 'utf8')] : []),
];

for (const split of ['golden', 'pilot']) {
  const all = stats(split);
  if (!all.length) continue;
  const { size, repeat } = SPLITS[split];
  const missing = config.default.filter((m) => !all.some((s) => s.model === m));
  out.push(`## ${split === 'golden' ? 'Tập chính thức' : 'Tập pilot'}: ${size} mẫu × ${repeat} lần`, '');
  if (missing.length) out.push(`Chưa có kết quả đầy đủ: ${missing.join(', ')}.`, '');
  out.push('### Chất lượng', '', table(
    ['Model', 'Đúng hết', 'KTC 95%', 'Trạng thái', 'Chọn API', 'Không chọn bừa', 'Tham số', 'F1 tham số', 'Trường thiếu'],
    all.map((s) => [s.model, pct(s.exact), wilson(s.exact, size), pct(s.status), pct(s.api), pct(s.noWrongApi), pct(s.params), pct(s.paramF1), pct(s.missing)]),
  ));
  out.push('### Giá', '', table(
    ['Model', 'USD/1M vào', 'USD/1M ra', 'Token vào TB', 'Token ra TB', 'USD/1.000 request (thực chi)', 'USD/1.000 request (không cache)', 'USD/1.000 câu đúng', 'Đã chi (USD)'],
    all.map((s) => {
      const n = s.n - s.errors || 1;
      const c = config.models[s.model];
      return [s.model, c.input, c.output, Math.round(s.inputTokens / n), Math.round(s.outputTokens / n), s.usdPer1k.toFixed(3), (((s.inputTokens * c.input + s.outputTokens * c.output) / 1e6 / n) * 1000).toFixed(3), s.usdPerCorrect1k.toFixed(3), s.costUsd.toFixed(3)];
    }),
  ));
  out.push('### Độ trễ và độ ổn định', '', table(
    ['Model', 'p50 (ms)', 'p95 (ms)', 'Lỗi gọi', 'JSON hỏng', ...(repeat > 1 ? ['Đúng hết thấp–cao giữa các lần', 'Mẫu cho kết quả nhất quán'] : [])],
    all.map((s) => [s.model, s.p50ms, s.p95ms, s.errors, s.invalidJson, ...(repeat > 1 ? [`${pct(s.min)} – ${pct(s.max)}`, pct(s.stable)] : [])]),
  ));
  for (const [key, title] of [['expectedStatus', 'loại mẫu'], ['language', 'ngôn ngữ'], ['difficulty', 'độ khó']]) {
    const names = Object.keys(group(all[0].rows, key)).sort();
    out.push(`### Đúng hết theo ${title}`, '', table(
      ['Model', ...names.map((n) => `${n} (${group(all[0].rows, key)[n].length / repeat})`)],
      all.map((s) => [s.model, ...names.map((n) => pct(share(group(s.rows, key)[n], (r) => r.exact)))]),
    ));
  }
  if (split === 'golden') {
    const byId = group(all.flatMap((s) => s.rows), 'id');
    const hard = Object.entries(byId).map(([id, g]) => [id, share(g, (r) => r.exact), g[0]]).sort((a, b) => a[1] - b[1]).slice(0, 10);
    out.push('### 10 mẫu bị sai nhiều nhất (tính trên mọi model)', '', table(
      ['Mẫu', 'Loại', 'Tỷ lệ đúng', 'Đáp án: API', 'Đáp án: tham số'],
      hard.map(([id, rate, r]) => [id, r.expectedStatus, pct(rate), r.truth?.expected_api?.endpoint ?? '—', `\`${JSON.stringify(r.truth?.parameters ?? {}).replaceAll('|', '/')}\``]),
    ));
  }
}

mkdirSync(new URL('reports/', root), { recursive: true });
writeFileSync(new URL('reports/benchmark.md', root), out.join('\n'));
console.log('Đã ghi reports/benchmark.md');
