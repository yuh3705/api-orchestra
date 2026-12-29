export function parsePrediction(text) {
  try {
    const o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const ok = o && typeof o.status === 'string' && 'expected_api' in o && o.parameters && typeof o.parameters === 'object' && 'missing_required' in o;
    return ok ? o : null;
  } catch {
    return null;
  }
}

const apiKey = (a) => (a ? `${a.method} ${a.endpoint}` : null);
const sameSet = (a, b) =>
  a === null || b === null ? a === b : Array.isArray(a) && JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Docs ghi stopOrder kiểu string nhưng ví dụ dùng boolean, nên false, "false", "False" được coi là một
const normalize = (params) =>
  Object.fromEntries(Object.entries(params).map(([k, v]) => [k, k === 'stopOrder' ? String(v).toLowerCase() : v]));

function compareParams(want, got, equal) {
  const keys = Object.keys(want);
  const tp = keys.filter((k) => Object.hasOwn(got, k) && equal(want[k], got[k])).length;
  return { tp, fp: Object.keys(got).length - tp, fn: keys.length - tp };
}

export function score(truth, pred) {
  if (!pred) {
    return { valid: false, status: false, api: false, params: false, paramsLoose: false, missing: false, exact: false, tp: 0, fp: 0, fn: Object.keys(truth.parameters).length };
  }
  const want = normalize(truth.parameters);
  const got = normalize(pred.parameters);
  const strict = compareParams(want, got, (a, b) => a === b);
  const loose = compareParams(want, got, (a, b) => String(a).toLowerCase() === String(b).toLowerCase());
  const r = {
    valid: true,
    status: pred.status === truth.status,
    api: apiKey(pred.expected_api) === apiKey(truth.expected_api),
    params: strict.fp === 0 && strict.fn === 0,
    paramsLoose: loose.fp === 0 && loose.fn === 0,
    missing: sameSet(pred.missing_required, truth.missing_required),
  };
  return { ...r, exact: r.status && r.api && r.params && r.missing, ...strict };
}

const rate = (rows, f) => (rows.length ? rows.filter(f).length / rows.length : 0);
const quantile = (xs, q) => (xs.length ? xs.toSorted((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : 0);
const sum = (rows, k) => rows.reduce((n, r) => n + (r[k] || 0), 0);

export function summarize(model, rows) {
  const answered = rows.filter((r) => !r.error);
  const withApi = rows.filter((r) => r.hasApi);
  const withoutApi = rows.filter((r) => !r.hasApi);
  const tp = sum(rows, 'tp');
  const precision = tp / (tp + sum(rows, 'fp') || 1);
  const recall = tp / (tp + sum(rows, 'fn') || 1);
  return {
    model,
    n: rows.length,
    errors: rows.length - answered.length,
    invalidJson: answered.filter((r) => !r.valid).length,
    exact: rate(rows, (r) => r.exact),
    status: rate(rows, (r) => r.status),
    api: rate(withApi, (r) => r.api),
    noWrongApi: rate(withoutApi, (r) => r.api),
    params: rate(rows, (r) => r.params),
    paramsLoose: rate(rows, (r) => r.paramsLoose),
    paramF1: (2 * precision * recall) / (precision + recall || 1),
    missing: rate(rows, (r) => r.missing),
    p50ms: Math.round(quantile(answered.map((r) => r.ms), 0.5)),
    p95ms: Math.round(quantile(answered.map((r) => r.ms), 0.95)),
    inputTokens: sum(answered, 'inputTokens'),
    outputTokens: sum(answered, 'outputTokens'),
    costUsd: sum(rows, 'costUsd'),
    usdPer1k: answered.length ? (sum(rows, 'costUsd') / answered.length) * 1000 : 0,
  };
}

export function breakdown(rows, field) {
  const groups = Object.groupBy(rows, (r) => r[field]);
  return Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, { n: g.length, exact: rate(g, (r) => r.exact) }]));
}
