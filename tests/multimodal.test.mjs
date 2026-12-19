// Multimodal references: real capabilities, checks, @mention translation, costs, signed links.
// Pure functions + provider catalog snapshots of 18 Dec 2026 (no network, no credit spent).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkRefs, compilePrompt, citationFormat, normalizeItems, orderItems, roleSupport, audioDirectionText, videoCost, splitFor, aliasProblem } from '../src/shared/multimodal.js';
import { guaguTierCaps, goodapiVideoRefCaps, countsFromName, countsFromText, outputRange } from '../server/refcaps.mjs';
import { presign, signRequest, redactSigned } from '../server/s3.mjs';
import { parseGoodapiPrice } from '../server/models.mjs';

const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
const tiers = Object.fromEntries(fixture('guagu-video-models-2026-12-18.json').data.map((m) => [m.model, guaguTierCaps(m)]));
const pricing = Object.fromEntries(fixture('goodapi-video-pricing-2026-12-18.json').map((m) => [m.model_name, m]));
const img = (id, extra = {}) => ({ assetId: id, kind: 'image', ...extra });
const vid = (id, duration, extra = {}) => ({ assetId: id, kind: 'video', duration, ...extra });
const aud = (id, duration, extra = {}) => ({ assetId: id, kind: 'audio', duration, ...extra });

// ------------------------------------------------------------------ capability parsing
test('Guagu tiers: reference counts follow name (images/audio/video) and description, the smaller wins', () => {
  assert.deepEqual(countsFromName('2.5 · 480p · 30/10/0 · 优先'), { image: 30, audio: 10, video: 0 });
  assert.deepEqual(countsFromText('30图/0视频/10音频'), { image: 30, video: 0, audio: 10 });
  const r = (m) => [tiers[m].refs.image.max, tiers[m].refs.video.max, tiers[m].refs.audio.max];
  assert.deepEqual(r('seedance406'), [30, 10, 10]);
  assert.deepEqual(r('seedance413'), [30, 0, 10]);
  assert.deepEqual(r('seedance405'), [30, 0, 10]); // « 不支持视频参考 »
  assert.deepEqual(r('seedance411'), [10, 5, 5]); // name 10/5/5 vs description « 10图5视频10音频 »: conservative
  assert.deepEqual(r('seedance386'), [9, 0, 3]);
  assert.deepEqual(r('seedance403'), [50, 10, 10]);
  assert.deepEqual(r('seedance408'), [50, 0, 10]);
  // the tiers whose /estimate accepted a reference video on 18 Dec 2026 are exactly those parsed with videos
  const withVideo = Object.entries(tiers).filter(([, c]) => c.refs.video.max > 0).map(([k]) => k).sort();
  assert.deepEqual(withVideo, ['seedance349', 'seedance402', 'seedance403', 'seedance406', 'seedance407', 'seedance410', 'seedance411', 'seedance412', 'seedance414']);
});
test('Guagu tiers: durations, limits, billing and constraints written in Chinese', () => {
  assert.deepEqual(outputRange('720p 2–20秒；最多60个参考素材'), { min: 2, max: 20 });
  assert.equal(outputRange('单条时长 2–45 秒'), null); // a reference clip range is not the output range
  assert.deepEqual([tiers.seedance403.seconds.min, tiers.seedance403.seconds.max], [2, 45]);
  assert.deepEqual([tiers.seedance386.seconds.min, tiers.seedance386.seconds.max], [4, 15]);
  assert.deepEqual([tiers.seedance204.seconds.min, tiers.seedance204.seconds.max], [4, 30]); // « 4s-30s »
  const c349 = tiers.seedance349.refs;
  assert.equal(c349.total, 30); assert.equal(c349.mediaTotalSec, 30); assert.equal(c349.video.maxSec, 15); assert.equal(c349.audio.minSec, 2);
  assert.equal(tiers.seedance408.refs.total, 60);
  assert.equal(tiers.seedance414.refs.video.needsImage, true);
  assert.equal(tiers.seedance407.refs.video.notLongerThanOutput, true);
  assert.equal(tiers.seedance124.refs.minImages, 1); // « 图生视频 » (estimate: « 参考图至少 1 张 »)
  assert.equal(tiers.seedance403.billing.per, 'second'); assert.equal(tiers.seedance406.billing.per, 'call');
  assert.equal(tiers.seedance171.billing.inferred, true); assert.equal(tiers.seedance171.billing.per, 'second');
  assert.equal(tiers.seedance414.promptMax, 15000); assert.equal(tiers.seedance293.promptMax, 10000); assert.equal(tiers.seedance403.promptMax, 14700);
  assert.deepEqual(tiers.seedance386.ratios, ['16:9', '9:16', '1:1', '4:3']);
  for (const c of Object.values(tiers)) { assert.equal(c.refs.lastFrame, 'none'); assert.equal(c.refs.firstFrame, 'api'); assert.equal(c.refs.transport, 'guagu-asset'); }
});
test('GoodAPI video models: fields and limits as exposed by the gateway', () => {
  const s = goodapiVideoRefCaps('seedance-2.5-720p', pricing['seedance-2.5-720p'].description);
  assert.deepEqual([s.refs.image.max, s.refs.video.max, s.refs.audio.max], [30, 10, 10]);
  assert.equal(s.refs.transport, 'https-url'); assert.equal(s.refs.firstFrame, 'prompt'); assert.equal(s.audioOut, 'native');
  assert.deepEqual(s.fields, { images: 'images', videos: 'reference_videos', audios: 'reference_audios' });
  const h = goodapiVideoRefCaps('happywan-720', pricing['happywan-720'].description);
  assert.deepEqual([h.refs.image.max, h.refs.video.max, h.refs.audio.max], [29, 10, 10]);
  assert.equal(h.billing.refVideoPerSecond, 0.3);
  const v = goodapiVideoRefCaps('veo-3.1', pricing['veo-3.1'].description);
  assert.equal(v.refs.image.mode, 'start'); assert.equal(v.refs.video.max, 0); assert.ok(v.untested);
  assert.equal(parseGoodapiPrice(pricing['seedance-2.5-720p']).amount, 6);
  assert.equal(parseGoodapiPrice(pricing['happywan-720']).amount, 8);
});

// ------------------------------------------------------------------ checks (nothing dropped, ever)
test('limits: counts, totals, durations, required image, storage', () => {
  const c406 = tiers.seedance406; const label = '406';
  assert.equal(checkRefs({ caps: c406, label, items: [img('a'), vid('v', 5), aud('s', 3)], seconds: 10 }).errors.length, 0);
  assert.match(checkRefs({ caps: tiers.seedance413, label: '413', items: [vid('v', 5, { alias: 'Scene' })], seconds: 10 }).errors[0], /n’accepte pas de vidéo de référence : détache @Scene/);
  const many = Array.from({ length: 31 }, (_, i) => img(`i${i}`));
  assert.match(checkRefs({ caps: c406, label, items: many, seconds: 10 }).errors[0], /au plus 30 images/);
  const e349 = checkRefs({ caps: tiers.seedance349, label: '349', items: [img('a'), vid('v', 16), aud('s', 20)], seconds: 10 }).errors.join('\n');
  assert.match(e349, /au plus 15 s/); assert.match(e349, /36 s au total, 30 s au plus/);
  assert.match(checkRefs({ caps: tiers.seedance414, label: '414', items: [vid('v', 5)], seconds: 10 }).errors[0], /accompagnée d’au moins une image/);
  assert.match(checkRefs({ caps: tiers.seedance407, label: '407', items: [img('a'), vid('v', 12)], seconds: 10 }).errors[0], /plus longue que la vidéo demandée/);
  assert.match(checkRefs({ caps: tiers.seedance124, label: '124', items: [aud('s', 3)], seconds: 10 }).errors[0], /exige au moins 1 image/);
  const ga = goodapiVideoRefCaps('happywan-720', '');
  assert.match(checkRefs({ caps: ga, label: 'HappyWan', items: [img('a')], seconds: 10 }).errors[0], /liens HTTPS/);
  assert.equal(checkRefs({ caps: ga, label: 'HappyWan', items: [img('a')], seconds: 10, storageReady: true }).errors.length, 0);
  assert.equal(checkRefs({ caps: ga, label: 'HappyWan', items: [], seconds: 10 }).errors.length, 0); // text-to-video needs no storage
  assert.match(checkRefs({ caps: null, label: 'X', items: [img('a')] }).errors[0], /capacités de référence inconnues/);
});
test('roles: first frame alone on Guagu, last frame impossible, start-image models', () => {
  const g = tiers.seedance406;
  assert.equal(roleSupport(g, 'image', 'first_frame').mode, 'api');
  assert.equal(roleSupport(g, 'image', 'last_frame').mode, 'none');
  assert.equal(roleSupport(g, 'image', 'identity').mode, 'prompt');
  assert.match(checkRefs({ caps: g, label: '406', items: [img('a', { role: 'first_frame' }), img('b', { role: 'identity' })] }).errors[0], /seule image envoyée/);
  assert.match(checkRefs({ caps: g, label: '406', items: [img('a', { role: 'last_frame' })] }).errors[0], /dernière image/i);
  assert.equal(checkRefs({ caps: g, label: '406', items: [img('a', { role: 'first_frame' }), aud('s', 3)] }).errors.length, 0);
  const veo = goodapiVideoRefCaps('veo-3.1', '');
  assert.match(checkRefs({ caps: veo, label: 'Veo', items: [img('a', { role: 'identity' })], storageReady: true }).errors[0], /seulement une image de départ/);
  const ga = goodapiVideoRefCaps('seedance-2.5-720p', '');
  assert.equal(roleSupport(ga, 'image', 'first_frame').mode, 'prompt');
  assert.equal(roleSupport(ga, 'video', 'camera').mode, 'prompt');
});
test('duplicates: the same file connected twice is sent once, names merged', () => {
  const list = normalizeItems([img('a', { alias: 'Salon', tag: 'Image2', role: 'set' }), img('a', { alias: 'Nana', role: 'identity' }), aud('s', 2)]);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].aliases, ['Salon', 'Nana']); assert.equal(list[0].role, 'set');
});

// ------------------------------------------------------------------ @mentions -> provider format
test('mentions: Seedance 2.5 format (@Image1), aliases, tags with or without accent, reference map', () => {
  const items = [img('r', { alias: 'Rayane', tag: 'Image1', role: 'identity' }), img('s', { alias: 'Salon', tag: 'Image2', role: 'set' }), vid('p', 6, { alias: 'ScenePrecedente', tag: 'Vidéo1', role: 'previous' }), aud('v', 3, { alias: 'VoixNana', tag: 'Audio1', role: 'voice' })];
  const c = compilePrompt('@Rayane court vers @salon. Suite de @Video1, voix @VoixNana, cadeau de @Etoile.', items, { format: citationFormat(tiers.seedance406) });
  assert.match(c.prompt, /^Rayane @Image1 court vers salon @Image2\. Suite de @Video1, voix VoixNana @Audio1, cadeau de @Etoile\./);
  assert.deepEqual(c.unknown, ['@Etoile']);
  assert.match(c.prompt, /Reference map:\n@Image1 Rayane — identity reference/);
  assert.match(c.prompt, /@Video1 ScenePrecedente — previous shot/);
  const b = compilePrompt('@Rayane et @Vidéo1', items, { format: citationFormat(tiers.seedance386) });
  assert.match(b.prompt, /^Rayane \[Image 1\] et \[Video 1\]/);
  const plain = compilePrompt('Une villa la nuit', [img('x')], { format: 'bracket' }); // old canvases: nothing added
  assert.equal(plain.prompt, 'Une villa la nuit');
  assert.equal(citationFormat(goodapiVideoRefCaps('happywan-720', '')), 'bracket');
  assert.equal(citationFormat(goodapiVideoRefCaps('seedance-2.5-720p', '')), 'at');
  assert.equal(citationFormat(goodapiVideoRefCaps('veo-3.1', '')), 'start');
});
test('mentions: one name for several images, order sent = first frame, images, videos, audio', () => {
  const o = orderItems([aud('v', 3), img('a', { alias: 'Rayane' }), img('b', { alias: 'Rayane' }), img('f', { role: 'first_frame' })]);
  assert.deepEqual(o.map((x) => `${x.kind}${x.index}`), ['image1', 'image2', 'image3', 'audio1']);
  assert.equal(o[0].assetId, 'f');
  const c = compilePrompt('@Rayane sourit', [img('a', { alias: 'Rayane' }), img('b', { alias: 'Rayane' })], { format: 'at' });
  assert.match(c.prompt, /^Rayane @Image1 @Image2 sourit/);
  assert.equal(aliasProblem('Image3'), 'Ce nom est réservé (Image1, Video1…) : choisis-en un autre.');
  assert.equal(aliasProblem('Scène Précédente') !== null, true);
  assert.equal(aliasProblem('Anaëlle'), null);
});
test('audio direction compiles into the prompt', () => {
  const t = audioDirectionText({ language: 'Français', lines: [{ speaker: '@Nana', text: 'Joyeux Noël mes enfants !', emotion: 'tendre', speed: 'lent' }, { text: '' }], music: 'orchestre de Noël', lipSync: true });
  assert.equal(t, 'Audio direction:\n- Spoken language: Français.\n- @Nana (emotion: tendre, pace: lent) says: « Joyeux Noël mes enfants ! »\n- Music: orchestre de Noël.\n- Lip-sync: mouth movements match the spoken lines exactly.');
  assert.equal(audioDirectionText(null), '');
});

// ------------------------------------------------------------------ costs and film splitting
test('costs: per clip, per second, HappyWan reference-video surcharge rounded up', () => {
  assert.equal(videoCost({ price: { amount: 5.5, per: 'call' }, caps: {} }, 10).amount, 5.5);
  assert.equal(videoCost({ price: { amount: 0.26, per: 'second' }, caps: {} }, 40).amount, 10.4);
  const happy = { price: { amount: 8, per: 'call' }, caps: { billing: { refVideoPerSecond: 0.3 } } };
  const c = videoCost(happy, 10, [vid('a', 4.2), vid('b', 3.1), img('i')]);
  assert.equal(c.refSec, 8); assert.equal(c.amount, 10.4);
  assert.equal(videoCost({ price: null }, 5), null);
});
test('film splitting: as few clips as possible, accepted lengths only', () => {
  assert.deepEqual(splitFor({ caps: { seconds: { min: 5, max: 45, exclude: [10, 43] } } }, 90), { n: 2, per: 45, produced: 90 });
  assert.deepEqual(splitFor({ caps: { seconds: { min: 5, max: 45, exclude: [10, 43] } } }, 20), { n: 1, per: 20, produced: 20 });
  assert.deepEqual(splitFor({ caps: { seconds: { min: 5, max: 45, exclude: [10, 43] } } }, 10), { n: 1, per: 11, produced: 11 }); // 10 s refused -> 11 s
  assert.deepEqual(splitFor({ caps: { seconds: { options: [4, 6, 8] } } }, 20), { n: 3, per: 8, produced: 24 });
  assert.deepEqual(splitFor({ caps: { seconds: { min: 4, max: 15 } } }, 60), { n: 4, per: 15, produced: 60 });
});

// ------------------------------------------------------------------ private bucket: AWS SigV4 official examples
test('signed links: AWS Signature V4 reproduces the five official AWS examples', () => {
  const cfg = { endpoint: 'https://s3.amazonaws.com', region: 'us-east-1', bucket: 'examplebucket', accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', pathStyle: false };
  const now = new Date(Date.UTC(2013, 4, 24));
  const E = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  assert.ok(presign(cfg, { key: 'test.txt', expires: 86400, now }).endsWith('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'));
  assert.equal(signRequest(cfg, { method: 'GET', key: 'test.txt', headers: { range: 'bytes=0-9' }, payloadHash: E, now }).signature, 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
  assert.equal(signRequest(cfg, { method: 'PUT', key: 'test$file.text', headers: { date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' }, payloadHash: '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072', now }).signature, '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd');
  assert.equal(signRequest(cfg, { method: 'GET', key: '', query: { lifecycle: '' }, payloadHash: E, now }).signature, 'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543');
  assert.equal(signRequest(cfg, { method: 'GET', key: '', query: { 'max-keys': '2', prefix: 'J' }, payloadHash: E, now }).signature, '34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7');
  // R2 style (path-style, region auto) and redaction of the signature in messages
  const url = presign({ ...cfg, endpoint: 'https://acc.r2.cloudflarestorage.com', region: 'auto', pathStyle: true }, { key: 'fkm-refs/x y.png', expires: 600, now });
  assert.ok(url.startsWith('https://acc.r2.cloudflarestorage.com/examplebucket/fkm-refs/x%20y.png?'));
  assert.equal(/X-Amz-Signature=[0-9a-f]{64}/.test(redactSigned(url)), false);
  assert.throws(() => presign({ ...cfg, endpoint: 'http://evil.example' }, { key: 'a' }), /HTTPS/);
});
