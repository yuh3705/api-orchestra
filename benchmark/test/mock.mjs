// Chạy cả 4 kiểu provider với server giả (trả đúng đáp án) để kiểm tra đường ống, không tốn tiền.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const rows = readFileSync(new URL('../data/pilot/pilot_v1.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const answers = new Map(rows.map((r) => [JSON.stringify(r.input.conversation), JSON.stringify(r.ground_truth)]));

const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const b = JSON.parse(body);
    const user = b.contents ? b.contents[0].parts[0].text : b.messages.at(-1).content;
    const text = answers.get(user.slice(user.indexOf('\n') + 1));
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/v1/messages')) res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: b.model, stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 100, output_tokens: 50 } }));
    else if (b.contents) res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } }));
    else res.end(JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
  });
});
server.listen(0, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}`;
  const env = { ...process.env, ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'mock', OPENAI_BASE_URL: url, OPENAI_API_KEY: 'mock', GEMINI_BASE_URL: url, GEMINI_API_KEY: 'mock', QWEN_BASE_URL: url, OPENROUTER_BASE_URL: url, OPENROUTER_API_KEY: 'mock', DASHSCOPE_API_KEY: 'mock', LOCAL_BASE_URL: url };
  const models = 'anthropic/claude-haiku-5.5,qwen/qwen3.5-9b,claude-haiku-5-5,claude-sonnet-5-6,gpt-6-luna,gemini-3.8-flash,qwen3.8-flash,qwen3.5:9b';
  spawn(process.execPath, ['src/run.mjs', '--models', models], { cwd: new URL('..', import.meta.url), env, stdio: 'inherit' }).on('exit', (code) => {
    server.close();
    process.exitCode = code;
  });
});
