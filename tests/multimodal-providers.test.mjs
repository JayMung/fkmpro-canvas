// Multimodal video requests against stubbed providers (fetch replaced in-process: no network, no credit).
// Checked: Guagu official upload + free pre-check + idempotent creation with roles; nothing created when the
// pre-check refuses; GoodAPI references as signed links from the private bucket (deleted afterwards);
// no storage = nothing sent; after a dropped connection the token usage tells whether a task was billed.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'fkm-mm-test-'));
process.env.FKM_DATA = DATA;
process.env.FKM_GOODAPI_VIDEO_KEY = 'sk-test0000000000000000000000';
process.env.FKM_GUAGU_KEY = `sk-guagu-${'0'.repeat(48)}`;
process.env.FKM_S3_ACCESS_KEY_ID = 'AKIATESTTESTTEST';
process.env.FKM_S3_SECRET_ACCESS_KEY = 'secretsecretsecretsecretsecret00';
process.env.FKM_AMBIGUOUS_WAIT_MS = '20';
process.env.FKM_AMBIGUOUS_WATCH_MS = '60';
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
  providers: { goodapi: { baseUrl: 'https://goodapi.mock' }, guagu: { baseUrl: 'https://guagu.mock' } },
  storage: { enabled: true, endpoint: 'https://s3.mock', bucket: 'bucket', region: 'auto', pathStyle: true, prefix: 'fkm-refs/', expiresMinutes: 60, deleteAfter: true },
}));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64)]);
const TASK = `task_${'b2'.repeat(16)}`;

let store; let transport; let guagu; let goodapi; let refcaps; let mm;
let calls; let handler;
const realFetch = globalThis.fetch;
before(async () => {
  store = await import('../server/store.mjs');
  transport = await import('../server/transport.mjs');
  guagu = await import('../server/providers/guagu.mjs');
  goodapi = await import('../server/providers/goodapi.mjs');
  refcaps = await import('../server/refcaps.mjs');
  mm = await import('../src/shared/multimodal.js');
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const h = init.headers || {};
    const call = { method: init.method || 'GET', host: u.host, path: u.pathname, search: u.search, idem: h['Idempotency-Key'], auth: h.authorization || h.Authorization, range: h.Range, body: init.body };
    calls.push(call);
    return handler(call, init);
  };
});
after(() => { globalThis.fetch = realFetch; fs.rmSync(DATA, { recursive: true, force: true }); });
beforeEach(() => { calls = []; });

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const assets = () => ({ img: store.addAsset(PNG, { name: 'rayane.png' }), vid: store.addAsset(MP4, { name: 'scene.mp4' }), aud: store.addAsset(MP3, { name: 'voix.mp3' }) });
// Like jobs.mjs: ctx.update writes into the job (the provider reads remoteId / remoteApi back from it).
function ctxFor(model, items, job) {
  const ordered = mm.orderItems(items);
  const updates = [];
  const jobId = job.id;
  const ctx = {
    signal: AbortSignal.timeout(20000), model, items: ordered, refs: [],
    update(p) { Object.assign(job, p); updates.push(p); },
    imageBuffer: (it) => { const a = store.getAsset(it.assetId); return { buf: fs.readFileSync(store.assetPath(a)), mime: a.mime }; },
    guaguAssets: (upload) => transport.toGuaguAssets(ordered, { upload, signal: ctx.signal }),
    signedUrls: () => transport.toSignedUrls(ordered, { jobId, signal: ctx.signal }),
  };
  return { ctx, updates };
}
const guaguTier = () => {
  const m = JSON.parse(fs.readFileSync(new URL('./fixtures/guagu-video-models-2026-12-18.json', import.meta.url), 'utf8')).data.find((x) => x.model === 'seedance406');
  return { label: 'Seedance 406', caps: refcaps.guaguTierCaps(m) };
};

test('Guagu: official upload, free pre-check, ONE idempotent order with roles, cached uploads', async () => {
  const a = assets(); let n = 0; let created = null;
  handler = (c, init) => {
    if (c.host === 'guagu.mock' && c.path === '/openapi/v1/video-generations/references') { n++; return json(200, { code: 0, data: { id: n, url: `asset://${n}` } }); }
    if (c.host === 'guagu.mock' && c.path === '/openapi/v1/video-generations/estimate') return json(200, { code: 0, data: { estimated_cost: 5.5 } });
    if (c.host === 'guagu.mock' && c.method === 'POST' && c.path === '/openapi/v1/video-generations') { created = JSON.parse(init.body); return json(202, { code: 0, data: { id: TASK, status: 'queued' } }); }
    if (c.host === 'guagu.mock' && c.path === `/openapi/v1/video-generations/${TASK}`) return json(200, { code: 0, data: { id: TASK, status: 'succeeded', result: { video_url: 'https://cdn.mock/out.mp4' }, final_cost: 5.5 } });
    if (c.host === 'cdn.mock') return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } });
    throw new Error(`unexpected ${c.method} ${c.host}${c.path}`);
  };
  const items = [mm.normalizeItems([{ assetId: a.aud.id, kind: 'audio', role: 'voice' }])[0], { assetId: a.vid.id, kind: 'video', role: 'previous' }, { assetId: a.img.id, kind: 'image', role: 'identity', alias: 'Rayane' }];
  const job = { id: 'job_g1', model: 'seedance406', prompt: 'x', finalPrompt: 'Rayane @Image1 suit @Video1, voix @Audio1', params: { ratio: '9:16', seconds: 10 }, idem: 'idem-g1' };
  const { ctx, updates } = ctxFor(guaguTier(), items, job);
  const out = await guagu.video(job, ctx);
  assert.equal(out[0].length, MP4.length);
  assert.equal(calls.filter((c) => c.path.endsWith('/references')).length, 3);
  const orders = calls.filter((c) => c.method === 'POST' && c.path === '/openapi/v1/video-generations');
  assert.equal(orders.length, 1); assert.equal(orders[0].idem, 'idem-g1');
  assert.deepEqual(created.content.map((x) => `${x.type}:${x.role}`), ['text:undefined', 'image_url:reference_image', 'video_url:reference_video', 'audio_url:reference_audio']);
  assert.equal(created.content[1].image_url.url.startsWith('asset://'), true);
  assert.equal(created.duration, 10); assert.equal(created.ratio, '9:16');
  assert.ok(updates.some((u) => u.remoteApi === 'native' && u.remoteId === TASK));
  assert.ok(updates.some((u) => u.finalCost === 5.5));
  // same files again: no re-upload (cached handles)
  calls = [];
  const job2 = { ...job, id: 'job_g2', idem: 'idem-g2', remoteId: null, remoteApi: undefined };
  const { ctx: ctx2 } = ctxFor(guaguTier(), items, job2);
  await guagu.video(job2, ctx2);
  assert.equal(calls.filter((c) => c.path.endsWith('/references')).length, 0);
});

test('Guagu: a refusal of the free pre-check creates no order (nothing billed)', async () => {
  const a = assets();
  handler = (c) => {
    if (c.path.endsWith('/references')) return json(200, { code: 0, data: { id: 9, url: 'asset://9' } });
    if (c.path.endsWith('/estimate')) return json(400, { code: 400, message: '本挡位不支持参考视频，请移除视频或换一个挡位' });
    throw new Error(`unexpected ${c.method} ${c.host}${c.path}`);
  };
  const items = [{ assetId: a.img.id, kind: 'image' }, { assetId: a.vid.id, kind: 'video' }];
  const job = { id: 'job_g3', model: 'seedance406', prompt: 'x', params: { seconds: 5 }, idem: 'idem-g3' };
  const { ctx } = ctxFor(guaguTier(), items, job);
  await assert.rejects(guagu.video(job, ctx), /avant tout débit : ce palier n’accepte pas de vidéo de référence/);
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/openapi/v1/video-generations').length, 0);
});

test('Guagu: a single start image keeps the path used since Dec 13 (OpenAI-compatible, input_reference)', async () => {
  const a = assets(); let body = null;
  handler = (c, init) => {
    if (c.method === 'POST' && c.path === '/openapi/openai/v1/videos') { body = JSON.parse(init.body); return json(200, { id: 'video_task_x', status: 'queued' }); }
    if (c.path === '/openapi/openai/v1/videos/video_task_x') return json(200, { status: 'completed' });
    if (c.path === '/openapi/openai/v1/videos/video_task_x/content') return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } });
    throw new Error(`unexpected ${c.method} ${c.host}${c.path}`);
  };
  const job = { id: 'job_g4', model: 'seedance406', prompt: 'x', params: { ratio: '16:9', seconds: 5 }, idem: 'idem-g4' };
  const { ctx } = ctxFor(guaguTier(), [{ assetId: a.img.id, kind: 'image', role: 'auto' }], job);
  await guagu.video(job, ctx);
  assert.match(body.input_reference.image_url, /^data:image\/png;base64,/);
  assert.equal(calls.filter((c) => c.path.endsWith('/references')).length, 0);
});

test('GoodAPI: references go as signed links from the private bucket, checked, then deleted', async () => {
  const a = assets(); let body = null;
  handler = (c, init) => {
    if (c.host === 'goodapi.mock' && c.path === '/api/usage/token/') return json(200, { data: { total_used: 1000 } });
    if (c.host === 's3.mock' && c.method === 'PUT') { assert.match(c.auth, /^AWS4-HMAC-SHA256 Credential=AKIATESTTESTTEST\//); return new Response('', { status: 200 }); }
    if (c.host === 's3.mock' && c.method === 'GET') { assert.match(c.search, /X-Amz-Signature=[0-9a-f]{64}/); assert.equal(c.range, 'bytes=0-0'); return new Response('x', { status: 206 }); }
    if (c.host === 's3.mock' && c.method === 'DELETE') return new Response(null, { status: 204 });
    if (c.host === 'goodapi.mock' && c.method === 'POST' && c.path === '/v1/videos') { body = JSON.parse(init.body); return json(200, { id: 'vid_1', status: 'queued' }); }
    if (c.path === '/v1/videos/vid_1') return json(200, { status: 'completed' });
    if (c.path === '/v1/videos/vid_1/content') return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } });
    throw new Error(`unexpected ${c.method} ${c.host}${c.path}`);
  };
  const caps = { ...refcaps.goodapiVideoRefCaps('happywan-720', ''), family: 'seedance', ratios: ['16:9'], resolutions: ['720p'], seconds: { min: 5, max: 45, def: 5 } };
  const items = [{ assetId: a.img.id, kind: 'image' }, { assetId: a.vid.id, kind: 'video' }, { assetId: a.aud.id, kind: 'audio' }];
  const job = { id: 'job_ga1', model: 'happywan-720', prompt: 'x', finalPrompt: 'y', params: { ratio: '16:9', seconds: 12 } };
  const { ctx } = ctxFor({ label: 'HappyWan', keyRole: 'video', caps }, items, job);
  await goodapi.video(job, ctx);
  for (const k of ['images', 'reference_videos', 'reference_audios']) { assert.equal(body[k].length, 1); assert.match(body[k][0], /^https:\/\/s3\.mock\/bucket\/fkm-refs\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.\w+\?X-Amz-/); }
  assert.equal(body.prompt, 'y'); assert.equal(body.seconds, '12');
  for (const k of ['videos', 'audios', 'input_reference', 'first_frame']) assert.equal(k in body, false);
  assert.equal(calls.filter((c) => c.host === 's3.mock' && c.method === 'PUT').length, 3);
  assert.equal(await transport.cleanupJob('job_ga1'), 3);
  assert.equal(calls.filter((c) => c.host === 's3.mock' && c.method === 'DELETE').length, 3);
});

test('GoodAPI: without private storage nothing is sent (no task, no debit)', async () => {
  const { patchSettings } = await import('../server/settings.mjs');
  patchSettings({ storage: { enabled: false } });
  try {
    const a = assets();
    handler = (c) => { if (c.path === '/api/usage/token/') return json(200, { data: { total_used: 1 } }); throw new Error(`unexpected ${c.method} ${c.host}${c.path}`); };
    const caps = { ...refcaps.goodapiVideoRefCaps('seedance-2.5-720p', ''), family: 'seedance', ratios: ['16:9'], resolutions: ['720p'], seconds: { min: 5, max: 30, def: 5 } };
    const job = { id: 'job_ga2', model: 'seedance-2.5-720p', prompt: 'x', params: { seconds: 5 } };
    const { ctx } = ctxFor({ label: 'Seedance', keyRole: 'video', caps }, [{ assetId: a.img.id, kind: 'image' }], job);
    await assert.rejects(goodapi.video(job, ctx), /Stockage privé non configuré/);
    assert.equal(calls.filter((c) => c.path === '/v1/videos').length, 0);
  } finally { patchSettings({ storage: { enabled: true } }); }
});

test('GoodAPI: after a lost or incomplete answer the token usage says whether the task was billed (never "safe")', async () => {
  const caps = { ...refcaps.goodapiVideoRefCaps('seedance-2.5-720p', ''), family: 'seedance', ratios: ['16:9'], resolutions: ['720p'], seconds: { min: 5, max: 30, def: 5 } };
  for (const [debit, re, reply] of [
    [3000000, /a débité 6 cr pendant l’envoi.*Ne relance pas/, 'net'],
    [0, /Aucun débit constaté.*probablement pas été créée.*regarde ton historique/, 'net'],
    [0, /Réponse incomplète de GoodAPI.*504.*Aucun débit constaté/, 504],
    [3000000, /sans identifiant de tâche.*a débité 6 cr/, 'noid'],
  ]) {
    let used = 1000;
    handler = (c) => {
      if (c.path === '/api/status') return json(200, { data: { quota_per_unit: 500000 } });
      if (c.path === '/api/usage/token/') return json(200, { data: { total_used: used } });
      if (c.method === 'POST' && c.path === '/v1/videos') { used += debit; if (reply === 504) return json(504, { error: { message: 'Gateway Timeout' } }); if (reply === 'noid') return json(200, { status: 'ok' }); throw new TypeError('fetch failed'); }
      throw new Error(`unexpected ${c.method} ${c.host}${c.path}`);
    };
    const job = { id: 'job_ga3', model: 'seedance-2.5-720p', prompt: 'x', params: { seconds: 5 } };
    const { ctx } = ctxFor({ label: 'Seedance', keyRole: 'video', caps }, [], job);
    calls = [];
    await assert.rejects(goodapi.video(job, ctx), re);
    assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/v1/videos').length, 1); // never re-sent
    assert.equal(job.keepRefs, true); // a task may exist: its reference copies are kept
  }
});

test('Guagu: an expired asset:// handle is sent again once (free), then ONE order', async () => {
  const a = assets(); let n = 0; let estimates = 0;
  handler = (c) => {
    if (c.path.endsWith('/references')) { n++; return json(200, { code: 0, data: { id: 100 + n, url: `asset://${100 + n}` } }); }
    if (c.path.endsWith('/estimate')) { estimates++; return estimates === 1 ? json(400, { code: 400, message: '素材不存在: asset://101' }) : json(200, { code: 0, data: { estimated_cost: 5.5 } }); }
    if (c.method === 'POST' && c.path === '/openapi/v1/video-generations') return json(202, { code: 0, data: { id: TASK, status: 'queued' } });
    if (c.path === `/openapi/v1/video-generations/${TASK}`) return json(200, { code: 0, data: { id: TASK, status: 'succeeded', result: { video_url: 'https://cdn.mock/out.mp4' } } });
    if (c.host === 'cdn.mock') return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } });
    throw new Error(`unexpected ${c.method} ${c.host}${c.path}`);
  };
  const job = { id: 'job_g5', model: 'seedance406', prompt: 'x', params: { seconds: 5 }, idem: 'idem-g5' };
  const { ctx } = ctxFor(guaguTier(), [{ assetId: a.img.id, kind: 'image', role: 'identity' }, { assetId: a.aud.id, kind: 'audio' }], job);
  await guagu.video(job, ctx);
  assert.equal(calls.filter((c) => c.path.endsWith('/references')).length, 4); // 2 files, sent twice
  assert.equal(estimates, 2);
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/openapi/v1/video-generations').length, 1);
});
