// chatStream (the agent's chat call), offline: the streamed answer is rebuilt from its fragments, and a failure that
// happens BEFORE anything reached the caller is retried — never once text or a tool call has started to arrive.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'fkm-chatstream-test-'));
process.env.FKM_DATA = DATA;
process.env.FKM_GOODAPI_TEXT_KEY = 'sk-testtext000000000000000000';
process.env.FKM_CHAT_RETRY_WAITS = '0,0,0';
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ providers: { goodapi: { baseUrl: 'https://goodapi.mock', keys: { text: { file: '', key: '' } } } } }));

let chatStream; let attempts; let queue;
const realFetch = globalThis.fetch;
before(async () => {
  ({ chatStream } = await import('../server/providers/goodapi.mjs'));
  globalThis.fetch = async () => { attempts++; const next = queue.shift(); if (!next) throw new Error('plus de réponse prévue'); return next(); };
});
after(() => { globalThis.fetch = realFetch; fs.rmSync(DATA, { recursive: true, force: true }); });
beforeEach(() => { attempts = 0; queue = []; });

const enc = new TextEncoder();
const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const delta = (d, extra = {}) => sse({ choices: [{ delta: d, ...extra }] });
// A streamed answer: the chunks are cut anywhere (even in the middle of a line); `failAfter` breaks the connection after that chunk.
function streamed(chunks, { failAfter = -1 } = {}) {
  return () => new Response(new ReadableStream({
    async start(c) {
      for (let i = 0; i < chunks.length; i++) { c.enqueue(enc.encode(chunks[i])); await new Promise((r) => setTimeout(r, 1)); if (i === failAfter) { c.error(new TypeError('terminated')); return; } }
      c.close();
    },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const failingBody = () => new Response(new ReadableStream({ start(c) { c.error(new TypeError('terminated')); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const GOOD = [delta({ content: 'Bon' }), delta({ content: 'jour' }), delta({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_canvas', arguments: '{"a"' } }] }), delta({ tool_calls: [{ index: 0, function: { arguments: ':1}' } }] }, { finish_reason: 'tool_calls' }), sse({ usage: { prompt_tokens: 5, completion_tokens: 7 } }), 'data: [DONE]\n\n'];

test('the streamed answer is rebuilt: text, tool call fragments, usage', async () => {
  const joined = GOOD.join('');
  queue = [streamed([joined.slice(0, 37), joined.slice(37, 130), joined.slice(130)])]; // cut in the middle of lines
  const got = []; const r = await chatStream({ model: 'gpt-5.6-terra', messages: [{ role: 'user', content: 'x' }], onDelta: (t) => got.push(t) });
  assert.equal(r.content, 'Bonjour'); assert.deepEqual(got, ['Bon', 'jour']);
  assert.equal(r.tool_calls.length, 1);
  assert.deepEqual(r.tool_calls[0], { id: 'c1', type: 'function', function: { name: 'read_canvas', arguments: '{"a":1}' } });
  assert.equal(r.finish, 'tool_calls'); assert.equal(r.usage.completion_tokens, 7);
  assert.equal(attempts, 1);
});

test('a connection that drops before the first byte of the answer is retried', async () => {
  queue = [failingBody, failingBody, streamed(GOOD)];
  const got = []; const retries = [];
  const r = await chatStream({ model: 'm', messages: [], onDelta: (t) => got.push(t), onRetry: (x) => retries.push(x) });
  assert.equal(r.content, 'Bonjour'); assert.deepEqual(got, ['Bon', 'jour'], 'the caller sees the answer once');
  assert.equal(attempts, 3); assert.equal(retries.length, 2); assert.deepEqual(retries.map((x) => x.attempt), [1, 2]);
});

test('a connection that drops AFTER text arrived is not replayed', async () => {
  queue = [streamed(GOOD, { failAfter: 0 }), streamed(GOOD)];
  const got = [];
  await assert.rejects(chatStream({ model: 'm', messages: [], onDelta: (t) => got.push(t) }), /terminated/);
  assert.equal(attempts, 1, 'no second request: the user already read "Bon"');
  assert.deepEqual(got, ['Bon']);
});

test('HTTP errors: 429/5xx are retried (Retry-After honoured), 400 and 401 are not; retries run out', async () => {
  const http = (status, headers = {}) => () => new Response(JSON.stringify({ error: { message: `err ${status}` } }), { status, headers: { 'content-type': 'application/json', ...headers } });
  queue = [http(429, { 'retry-after': '0' }), http(500), http(502), streamed(GOOD)];
  assert.equal((await chatStream({ model: 'm', messages: [] })).content, 'Bonjour'); assert.equal(attempts, 4);
  attempts = 0; queue = [http(401), streamed(GOOD)];
  await assert.rejects(chatStream({ model: 'm', messages: [] }), /GoodAPI 401/); assert.equal(attempts, 1);
  attempts = 0; queue = [http(404), streamed(GOOD)];
  await assert.rejects(chatStream({ model: 'm', messages: [] }), /GoodAPI 404/); assert.equal(attempts, 1);
  attempts = 0; queue = [http(503), http(503), http(503), http(503), streamed(GOOD)];
  await assert.rejects(chatStream({ model: 'm', messages: [] }), /GoodAPI 503/); assert.equal(attempts, 4, '1 try + 3 retries (FKM_CHAT_RETRY_WAITS)');
});

test('a network error on the request itself is retried; an abort by the user is not', async () => {
  queue = [() => { throw new TypeError('fetch failed'); }, streamed(GOOD)];
  assert.equal((await chatStream({ model: 'm', messages: [] })).content, 'Bonjour'); assert.equal(attempts, 2);
  attempts = 0; const ctrl = new AbortController(); ctrl.abort(new Error('stop'));
  queue = [() => { throw ctrl.signal.reason; }, streamed(GOOD)];
  await assert.rejects(chatStream({ model: 'm', messages: [], signal: ctrl.signal }), /stop/); assert.equal(attempts, 1);
});
