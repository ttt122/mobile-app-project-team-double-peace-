const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { join } = require('node:path');
const test = require('node:test');
const { requestLocalAi } = require('../src/services/local-ai.ts');

const input = { op: 'question', context: { title: '英語で自己紹介をしたい', start: '2026-12-10', deadline: '', dailyMinutes: 15, answers: [] } };
const validQuestion = { topic: 'experience', question: '今は英語でどんな自己紹介ができますか？', choices: ['名前だけ', '仕事まで紹介できる'] };

async function setup(t, respond, timeout = 3000) {
  const ollama = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    respond(JSON.parse(body), res);
  });
  ollama.listen(0, '127.0.0.1');
  await once(ollama, 'listening');
  t.after(() => { ollama.closeAllConnections(); ollama.close(); });
  const child = spawn(process.execPath, [join(__dirname, '../scripts/local-ai-server.cjs')], {
    env: { ...process.env, LOCAL_AI_HOST: '127.0.0.1', LOCAL_AI_PORT: '0', LOCAL_AI_TOKEN: 'coach-test',
      OLLAMA_URL: 'http://127.0.0.1:' + ollama.address().port, LOCAL_AI_COACH_TIMEOUT_MS: String(timeout) },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  t.after(() => child.kill());
  const url = await new Promise((resolve, reject) => {
    let log = '';
    child.once('exit', code => reject(new Error('Server exited with ' + code)));
    child.stdout.on('data', chunk => {
      log += chunk;
      const match = log.match(/Simulator URL: (http:\/\/127\.0\.0\.1:\d+)\n/);
      if (match) resolve(match[1]);
    });
  });
  return {
    url,
    request: (value = input, token = 'coach-test', signal) => requestLocalAi(url, token, '/coach', value, signal),
  };
}

function reply(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
}

test('bridge authenticates, sends a schema and recovers from unsupported structured output and one invalid result', async t => {
  const requests = [];
  const bridge = await setup(t, (body, res) => {
    requests.push(body);
    if (body.format) return reply(res, 501, { error: 'structured output is unavailable' });
    return reply(res, 200, { response: requests.length === 2 ? '{"topic":"unknown"}' : JSON.stringify(validQuestion) });
  });
  await assert.rejects(bridge.request(input, 'wrong'), /接続コードが違います/);
  await assert.rejects(bridge.request({ ...input, op: 'invalid' }), /操作が不正/);
  assert.equal(requests.length, 0);
  assert.deepEqual(await bridge.request(), validQuestion);
  assert.equal(requests.length, 3);
  assert.match(requests[1].prompt, /JSON Schema/);
  assert.match(requests[2].prompt, /問題を修正/);
});

test('two malformed generations stop, with a user-facing error', async t => {
  let attempts = 0;
  const bridge = await setup(t, (_body, res) => {
    attempts += 1;
    reply(res, 200, { response: 'malformed' });
  });
  await assert.rejects(bridge.request(), /再試行/);
  assert.equal(attempts, 2);
});

test('unavailable Ollama, timeout, cancellation and unavailable bridge are distinct failures', async t => {
  let abortSeen;
  let requestSeen;
  const nextRequest = new Promise(resolve => { requestSeen = resolve; });
  const aborted = new Promise(resolve => { abortSeen = resolve; });
  const bridge = await setup(t, (_body, res) => {
    requestSeen();
    res.once('close', abortSeen);
  }, 400);
  const controller = new AbortController();
  const result = bridge.request(input, 'coach-test', controller.signal);
  await nextRequest;
  controller.abort();
  await assert.rejects(result, /中止/);
  await aborted;
  await assert.rejects(bridge.request(), /時間内/);
  const unavailable = await setup(t, (_body, res) => res.destroy());
  await assert.rejects(unavailable.request(), /Ollamaに接続できません/);
  await assert.rejects(requestLocalAi('http://127.0.0.1:1', 'coach-test', '/coach', input), /MacのAIサーバーに接続できません/);
});
