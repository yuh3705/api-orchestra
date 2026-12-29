import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadCatalog, paramTypes, systemPrompt } from '../src/prompt.mjs';
import { parsePrediction, score } from '../src/score.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
const rows = (p) => read(p).toString().trim().split('\n').map((l) => JSON.parse(l));
const catalog = loadCatalog();
const types = paramTypes(catalog);

test('dataset đúng bản đã chốt', () => {
  const sha = (p) => createHash('sha256').update(read(p)).digest('hex').slice(0, 16);
  assert.equal(sha('data/golden_v1.jsonl'), '9ef130c234bed2d4');
  assert.equal(sha('data/pilot/pilot_v1.jsonl'), '520062d652389d96');
});

test('danh mục có 39 API, mọi endpoint trong nhãn đều có', () => {
  assert.equal(Object.keys(types).length, 39);
  for (const r of [...rows('data/golden_v1.jsonl'), ...rows('data/pilot/pilot_v1.jsonl')]) {
    const a = r.ground_truth.expected_api;
    if (a) assert.ok(types[`${a.method} ${a.endpoint}`], r.metadata.sample_id);
  }
  assert.ok(!systemPrompt(catalog).includes('dễ chọn nhầm'));
});

test('đáp án đúng được điểm tuyệt đối trên cả 144 mẫu', () => {
  for (const r of [...rows('data/golden_v1.jsonl'), ...rows('data/pilot/pilot_v1.jsonl')]) {
    const truth = r.ground_truth;
    assert.ok(score(truth, parsePrediction(JSON.stringify(truth))).exact, r.metadata.sample_id);
  }
});

test('sai kiểu, thừa tham số, JSON hỏng đều bị tính sai', () => {
  const truth = { status: 'ready', expected_api: { method: 'GET', endpoint: '/x' }, parameters: { price: 100 }, missing_required: [] };
  const wrongType = score(truth, { ...truth, parameters: { price: '100' } });
  assert.equal(wrongType.params, false);
  assert.equal(wrongType.paramsLoose, true);
  assert.equal(score(truth, { ...truth, parameters: { price: 100, account: '1' } }).exact, false);
  assert.equal(parsePrediction('xin lỗi'), null);
  assert.equal(score(truth, null).exact, false);
});

test('stopOrder: false, "false", "False" được coi là một', () => {
  const truth = { status: 'ready', expected_api: null, parameters: { stopOrder: 'False' }, missing_required: [] };
  for (const v of [false, 'false', 'False']) assert.equal(score(truth, { ...truth, parameters: { stopOrder: v } }).params, true);
  assert.equal(score(truth, { ...truth, parameters: { stopOrder: true } }).params, false);
});
