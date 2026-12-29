// call(model, cfg, system, user) -> { text, usage: {input, cacheRead, cacheWrite, output}, served }
// Không ép JSON schema ở hãng nào để so sánh cùng điều kiện ("parameters" có khóa tự do).
import Anthropic from '@anthropic-ai/sdk';

const TIMEOUT = 120_000;
const MAX_TOKENS = 8000;

export const KEY_ENV = { openrouter: 'OPENROUTER_API_KEY', anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', google: 'GEMINI_API_KEY', qwen: 'DASHSCOPE_API_KEY' };

const base = {
  openrouter: () => process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
  openai: () => process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
  qwen: () => process.env.QWEN_BASE_URL || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  local: () => process.env.LOCAL_BASE_URL || 'http://127.0.0.1:11434/v1',
  google: () => process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta',
};

async function post(url, headers, body) {
  for (let attempt = 0; ; attempt++) {
    const started = performance.now();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    // ms chỉ tính lần gọi thành công, không tính thời gian chờ retry
    if (res.ok) return { data: await res.json(), ms: performance.now() - started };
    if (attempt < 4 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      continue;
    }
    throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

let anthropic;
async function claude(model, cfg, system, user) {
  anthropic ??= new Anthropic({ timeout: TIMEOUT, maxRetries: 4 });
  const req = {
    model,
    max_tokens: MAX_TOKENS,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
    ...cfg.params,
  };
  const started = performance.now();
  const res = cfg.fallbacks
    ? await anthropic.beta.messages.create({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : await anthropic.messages.create(req);
  const ms = performance.now() - started;
  const u = res.usage;
  return {
    ms,
    served: res.model,
    // refusal / max_tokens: trả chuỗi rỗng để tính là câu sai, vẫn ghi chi phí
    text: res.stop_reason === 'end_turn' ? res.content.filter((b) => b.type === 'text').map((b) => b.text).join('') : '',
    usage: { input: u.input_tokens, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, output: u.output_tokens },
  };
}

async function openaiStyle(provider, model, cfg, system, user) {
  const key = process.env[KEY_ENV[provider]];
  const { data, ms } = await post(`${base[provider]()}/chat/completions`, key ? { authorization: `Bearer ${key}` } : {}, {
    model,
    messages: [
      // Claude qua OpenRouter cần đánh dấu cache_control thì mới cache prompt
      { role: 'system', content: model.startsWith('anthropic/') ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system },
      { role: 'user', content: user },
    ],
    response_format: { type: 'json_object' },
    ...cfg.params,
  });
  const u = data.usage || {};
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  return {
    ms,
    served: data.provider ? `${data.model} @ ${data.provider}` : data.model || model,
    costUsd: u.cost, // OpenRouter trả chi phí thật; hãng khác thì undefined
    text: data.choices?.[0]?.message?.content || '',
    usage: { input: (u.prompt_tokens || 0) - cached, cacheRead: cached, cacheWrite: 0, output: u.completion_tokens || 0 },
  };
}

async function gemini(model, cfg, system, user) {
  const { data, ms } = await post(`${base.google()}/models/${model}:generateContent`, { 'x-goog-api-key': process.env.GEMINI_API_KEY }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { responseMimeType: 'application/json', ...cfg.params },
  });
  const u = data.usageMetadata || {};
  const cached = u.cachedContentTokenCount || 0;
  return {
    ms,
    served: data.modelVersion || model,
    text: (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join(''),
    usage: { input: (u.promptTokenCount || 0) - cached, cacheRead: cached, cacheWrite: 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) },
  };
}

export function call(model, cfg, system, user) {
  if (cfg.provider === 'anthropic') return claude(model, cfg, system, user);
  if (cfg.provider === 'google') return gemini(model, cfg, system, user);
  if (base[cfg.provider]) return openaiStyle(cfg.provider, model, cfg, system, user);
  throw new Error(`Provider lạ: ${cfg.provider}`);
}

export const cost = (cfg, u) =>
  (u.input * cfg.input + u.cacheWrite * cfg.input * 1.25 + u.cacheRead * (cfg.cacheRead ?? cfg.input) + u.output * cfg.output) / 1e6;
