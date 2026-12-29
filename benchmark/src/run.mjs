import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadCatalog, paramTypes, systemPrompt, userPrompt } from './prompt.mjs';
import { call, cost, KEY_ENV } from './providers.mjs';
import { parsePrediction, score, summarize, breakdown } from './score.mjs';

const root = new URL('..', import.meta.url);
const config = JSON.parse(readFileSync(new URL('config/models.json', root), 'utf8'));
const { values: o } = parseArgs({
  options: {
    models: { type: 'string', default: config.default.join(',') },
    split: { type: 'string', default: 'pilot' },
    limit: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    concurrency: { type: 'string', default: '2' },
    'dry-run': { type: 'boolean', default: false },
  },
});

const FILES = { pilot: 'data/pilot/pilot_v1.jsonl', golden: 'data/golden_v1.jsonl' };
if (!FILES[o.split]) throw new Error('--split phải là pilot hoặc golden');
const all = readFileSync(new URL(FILES[o.split], root), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const samples = all.slice(0, Number(o.limit || all.length));
const items = Array.from({ length: Number(o.repeat) }, (_, i) => samples.map((s) => ({ ...s, run: i + 1 }))).flat();
const catalog = loadCatalog();
const types = paramTypes(catalog);
const system = systemPrompt(catalog);

const models = o.models.split(',').map((m) => m.trim());
for (const m of models) if (!config.models[m]) throw new Error(`Model chưa có trong config/models.json: ${m}`);

if (o['dry-run']) {
  // Ước tính thô: 3 ký tự ~ 1 token, 200 token ra, không tính cache và token suy luận
  const input = Math.round(system.length / 3) + 150;
  console.log(`${o.split}: ${items.length} request/model, ~${input} token vào mỗi request`);
  console.table(models.map((m) => ({ model: m, usdUocTinh: +(cost(config.models[m], { input, cacheRead: 0, cacheWrite: 0, output: 200 }) * items.length).toFixed(2) })));
  process.exit(0);
}

const outDir = new URL(`results/${new Date().toISOString().replace(/[:.]/g, '-')}-${o.split}/`, root);
mkdirSync(outDir, { recursive: true });
const summaries = [];
const details = {};

for (const model of models) {
  const cfg = config.models[model];
  const key = KEY_ENV[cfg.provider];
  if (key && !process.env[key]) {
    console.log(`Bỏ qua ${model}: thiếu ${key}`);
    continue;
  }
  const file = new URL(`${model.replace(/[^\w.-]/g, '_')}.jsonl`, outDir);
  const rows = [];
  let next = 0;
  let failures = 0;
  const one = async (item) => {
    const truth = item.ground_truth;
    const meta = { id: item.metadata.sample_id, run: item.run, language: item.metadata.language, difficulty: item.metadata.difficulty, expectedStatus: truth.status, hasApi: truth.expected_api !== null };
    let row;
    try {
      const r = await call(model, cfg, system, userPrompt(item.input.conversation));
      const pred = parsePrediction(r.text);
      row = { ...meta, ...score(truth, pred), ms: r.ms, costUsd: r.costUsd ?? cost(cfg, r.usage), inputTokens: r.usage.input + r.usage.cacheRead + r.usage.cacheWrite, outputTokens: r.usage.output, served: r.served, pred, truth, raw: pred ? undefined : r.text };
    } catch (e) {
      failures++;
      row = { ...meta, ...score(truth, null), error: e.message };
    }
    rows.push(row);
    appendFileSync(file, JSON.stringify(row) + '\n');
  };
  const worker = async () => {
    // Dừng sớm nếu gọi lỗi liên tục (sai key, sai tên model)
    while (next < items.length && !(failures >= 3 && failures === rows.length)) await one(items[next++]);
  };
  await one(items[next++]); // gọi trước 1 request để tạo cache
  await Promise.all(Array.from({ length: Number(o.concurrency) }, worker));

  const firstError = rows.find((r) => r.error);
  if (firstError) console.log(`${model}: lỗi đầu tiên: ${firstError.error}`);
  if (rows.length < items.length) {
    console.log(`${model}: dừng sớm, không đưa vào bảng tổng hợp`);
    continue;
  }
  summaries.push(summarize(model, rows));
  details[model] = { language: breakdown(rows, 'language'), difficulty: breakdown(rows, 'difficulty'), status: breakdown(rows, 'expectedStatus') };
}

if (summaries.length) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const columns = [
    ['model', (s) => s.model], ['đúng hết', (s) => pct(s.exact)], ['status', (s) => pct(s.status)], ['chọn API', (s) => pct(s.api)],
    ['không chọn bừa', (s) => pct(s.noWrongApi)], ['tham số', (s) => pct(s.params)], ['F1', (s) => pct(s.paramF1)], ['thiếu', (s) => pct(s.missing)],
    ['p50 ms', (s) => s.p50ms], ['p95 ms', (s) => s.p95ms], ['USD/1k', (s) => s.usdPer1k.toFixed(3)], ['lỗi', (s) => s.errors], ['JSON hỏng', (s) => s.invalidJson],
  ];
  const md = [
    `# Kết quả ${o.split} (${samples.length} mẫu × ${o.repeat} lần)`,
    '',
    `| ${columns.map((c) => c[0]).join(' | ')} |`,
    `|${columns.map(() => '---').join('|')}|`,
    ...summaries.toSorted((a, b) => b.exact - a.exact).map((s) => `| ${columns.map((c) => c[1](s)).join(' | ')} |`),
    '',
  ].join('\n');
  writeFileSync(new URL('report.md', outDir), md);
  writeFileSync(new URL('summary.json', outDir), JSON.stringify({ split: o.split, samples: samples.length, repeat: Number(o.repeat), summaries, details }, null, 2));
  console.log(`\n${md}\nĐã lưu ở results/`);
} else console.log('Không có model nào chạy xong.');
