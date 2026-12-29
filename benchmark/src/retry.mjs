// Chạy lại các dòng lỗi gọi API trong một thư mục kết quả: node --env-file=.env src/retry.mjs results/<thư mục>
// Câu trả lời sai hoặc JSON hỏng của model được giữ nguyên, không chạy lại.
import { readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { loadCatalog, systemPrompt, userPrompt } from './prompt.mjs';
import { call, cost } from './providers.mjs';
import { parsePrediction, score } from './score.mjs';

const root = new URL('..', import.meta.url);
const dir = new URL(`${process.argv[2].replace(/\/?$/, '/')}`, root);
const split = process.argv[2].replace(/\/$/, '').split('-').at(-1);
const file = { golden: 'data/golden_v1.jsonl', pilot: 'data/pilot/pilot_v1.jsonl' }[split];
const samples = new Map(readFileSync(new URL(file, root), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((s) => [s.metadata.sample_id, s]));
const config = JSON.parse(readFileSync(new URL('config/models.json', root), 'utf8'));
const system = systemPrompt(loadCatalog());
const PAUSE = 3500; // tài khoản OpenRouter mới bị giới hạn 20 request/phút cho một số model

await Promise.all(readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map(async (name) => {
  const path = new URL(name, dir);
  const rows = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const failed = rows.filter((r) => r.error);
  if (!failed.length) return;
  const model = config.default.find((m) => `${m.replace(/[^\w.-]/g, '_')}.jsonl` === name);
  const cfg = config.models[model];
  copyFileSync(path, new URL(`${name}.loi-goc`, dir));
  let fixed = 0;
  for (const row of failed) {
    await new Promise((r) => setTimeout(r, PAUSE));
    const item = samples.get(row.id);
    try {
      const r = await call(model, cfg, system, userPrompt(item.input.conversation));
      const pred = parsePrediction(r.text);
      delete row.error;
      Object.assign(row, score(item.ground_truth, pred), { ms: r.ms, costUsd: r.costUsd ?? cost(cfg, r.usage), inputTokens: r.usage.input + r.usage.cacheRead + r.usage.cacheWrite, outputTokens: r.usage.output, served: r.served, pred, truth: item.ground_truth, raw: pred ? undefined : r.text });
      fixed++;
    } catch (e) {
      row.error = e.message;
    }
    writeFileSync(path, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  console.log(`${model}: chạy lại ${failed.length}, thành công ${fixed}`);
}));
