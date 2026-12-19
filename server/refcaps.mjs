// Real multimodal capabilities of each video model, as EXPOSED by the provider (not the engine's theory).
// Sources: Guagu tier names/descriptions (re-read at every catalog refresh), GoodAPI public pricing
// descriptions, and the free probes of 18 Dec 2026 (see docs/AUDIT-multimodal.md):
//  - GoodAPI Seedance/HappyWan accept `images`, `reference_videos`, `reference_audios` (HTTPS links only),
//    refuse first_frame/last_frame/generate_audio/seed… fields;
//  - Guagu native: references uploaded first (asset://); first_frame only alone among images; last_frame
//    refused on every tier; duplicates refused; audio refs everywhere; video refs per tier (checked by /estimate).
import { VIDEO_RATIOS } from './models.mjs';

const num = (m, i = 1) => (m ? Number(m[i]) : null);
const minOf = (...v) => { const x = v.filter((n) => Number.isFinite(n)); return x.length ? Math.min(...x) : null; };

// Reference counts written in a Chinese description: "30图/10视频/10音频", "最多 30 张参考图、10 个视频"…
export function countsFromText(text) {
  const t = String(text || '');
  const image = num(t.match(/(\d+)\s*(?:张|个)?\s*(?:参考)?\s*图(?!生)/));
  let video = num(t.match(/(\d+)\s*(?:段|个|条)?\s*(?:参考)?\s*视频/));
  const audio = num(t.match(/(\d+)\s*(?:段|个|条)?\s*(?:参考)?\s*音频/));
  if (/不支持(?:参考)?视频/.test(t)) video = 0;
  return { image, video, audio };
}
// Tier name "2.5 · 720p · 30/10/0 · …" = images / audio / videos (order checked against 5 descriptions).
export function countsFromName(name) {
  const m = String(name || '').match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
  return m ? { image: Number(m[1]), audio: Number(m[2]), video: Number(m[3]) } : { image: null, audio: null, video: null };
}
// Output duration range, ignoring ranges that describe reference clips ("单条时长 2–45 秒").
export function outputRange(text) {
  const t = String(text || '');
  for (const m of t.matchAll(/(\d+)\s*s?\s*[-–—~]\s*(\d+)\s*(?:秒|s\b|s(?=\W|$))/gi)) {
    const before = t.slice(Math.max(0, m.index - 8), m.index);
    if (/单条|单段|单个|须为/.test(before)) continue;
    const a = Number(m[1]); const b = Number(m[2]);
    if (a >= 1 && b > a && b <= 120) return { min: a, max: b };
  }
  return null;
}
export function ratiosFromText(text) {
  const t = String(text || '');
  if (/全比例/.test(t)) return VIDEO_RATIOS;
  const found = [...new Set([...t.matchAll(/\b(\d{1,2}:\d{1,2})\b/g)].map((m) => m[1]))];
  const ok = VIDEO_RATIOS.filter((r) => found.includes(r));
  return ok.length >= 2 ? ok : null;
}

// Guagu tier -> capabilities.
export function guaguTierCaps(m) {
  const name = String(m.name || ''); const desc = String(m.description || ''); const text = `${name} ${desc}`;
  const fromName = countsFromName(name); const fromDesc = countsFromText(desc);
  const counts = {};
  for (const k of ['image', 'video', 'audio']) counts[k] = minOf(fromName[k], fromDesc[k]) ?? 0; // conservative: the smaller figure wins
  if (/不支持(?:参考)?视频/.test(desc)) counts.video = 0;
  const family = /wan/i.test(name) ? 'wan' : /2\.0/.test(name) ? 'seedance-2.0' : /flash/i.test(name) ? 'seedance-flash' : 'seedance';
  const range = outputRange(desc) || (family === 'wan' ? { min: 2, max: 45 } : family === 'seedance-2.0' ? { min: 4, max: 15 } : { min: 4, max: 30 });
  const price = Number(m.credit_cost) || null;
  const perSecond = /按秒/.test(text) || /·\s*秒\s*$/.test(name.trim());
  const perCall = /按次/.test(text);
  const billingInferred = !perSecond && !perCall;
  const per = perSecond ? 'second' : perCall ? 'call' : price !== null && price < 1.5 ? 'second' : 'call';
  // Reference clips
  const video = { max: counts.video };
  const audio = { max: counts.audio, formats: /WAV\s*\/\s*MP3/i.test(desc) ? ['wav', 'mp3'] : null };
  let r;
  if ((r = desc.match(/参考视频\s*[≤<]=?\s*(\d+)\s*秒/))) video.maxSec = Number(r[1]);
  if ((r = desc.match(/参考视频[，,]?\s*单条时长\s*(\d+)\s*[-–—~]\s*(\d+)\s*秒/))) { video.minSec = Number(r[1]); video.maxSec = minOf(video.maxSec, Number(r[2])); }
  if ((r = desc.match(/参考音频[，,]?\s*单段时长\s*(\d+)\s*[-–—~]\s*(\d+)\s*秒/))) { audio.minSec = Number(r[1]); audio.maxSec = Number(r[2]); }
  if ((r = desc.match(/单个须为\s*(\d+)\s*[-–—~]\s*(\d+)\s*秒/))) {
    video.minSec = Math.max(video.minSec || 0, Number(r[1])); video.maxSec = minOf(video.maxSec, Number(r[2]));
    audio.minSec = Math.max(audio.minSec || 0, Number(r[1])); audio.maxSec = minOf(audio.maxSec, Number(r[2]));
  }
  if ((r = desc.match(/参考音频综合\s*[<≤]=?\s*(\d+)\s*s/i))) audio.totalSec = Number(r[1]);
  if (/参考视频必须携带参考图/.test(desc)) video.needsImage = true;
  if (/参考视频时长不超过输出时长/.test(desc)) video.notLongerThanOutput = true;
  const mediaTotal = num(desc.match(/(?:合计不得超过|总时长上限为)\s*(\d+)\s*秒/));
  const total = num(desc.match(/三类合计最多\s*(\d+)\s*个/)) ?? num(desc.match(/最多\s*(\d+)\s*个参考素材/));
  const promptMax = num(desc.match(/(?:提示词上限|限字)\s*(\d{3,6})/)) ?? num(desc.match(/(\d{4,6})\s*字/));
  for (const o of [video, audio]) for (const k of Object.keys(o)) if (o[k] === null || o[k] === undefined) delete o[k];
  return {
    family: 'guagu', engine: family,
    ratios: ratiosFromText(desc) || VIDEO_RATIOS,
    resolutions: [m.resolution || '720p'],
    seconds: { min: Math.max(1, range.min), max: range.max, step: 1, def: Math.min(range.max, Math.max(range.min, 5)) },
    maxRefs: counts.image, // legacy field (images only), still read by older screens
    requiresImage: /必须带图/.test(desc),
    perSecond: per === 'second',
    paused: /暂停/.test(text),
    refs: {
      image: { max: counts.image, mode: 'reference' },
      video, audio,
      total: total ?? null,
      mediaTotalSec: mediaTotal ?? null,
      minImages: /图生视频|必须带图/.test(desc) ? 1 : 0,
      firstFrame: 'api', firstFrameExclusive: true, // checked on 5 tiers with /estimate: alone OK, with other images refused
      lastFrame: 'none', // refused by /estimate on all 19 tiers (18 Dec 2026)
      transport: 'guagu-asset', noDuplicates: true,
    },
    audioOut: 'native',
    promptMax: promptMax ?? null,
    billing: { per, inferred: billingInferred, refVideoExtra: /输入视频计费|参考视频额外计费/.test(desc) || undefined },
    verified: {
      videoRefs: 'Accepté/refusé par l’estimation gratuite de Guagu (18 déc. 2026, 19 paliers).',
      audioOut: 'Bande son AAC audible mesurée sur des vidéos réelles (paliers 387, 321, 403).',
      firstFrame: 'Estimation gratuite : seule, ou avec audio/vidéo ; refusée avec d’autres images.',
      lastFrame: 'Refusée par l’estimation sur tous les paliers.',
    },
  };
}

// GoodAPI video models (gateway new-api, plugin "seedance-video" for Seedance and HappyWan).
export function goodapiVideoRefCaps(id, desc = '') {
  const c = countsFromText(desc);
  if (/^(seedance|happywan)/i.test(id)) {
    const happy = /^happywan/i.test(id);
    return {
      engine: happy ? 'wan' : 'seedance',
      refs: {
        image: { max: c.image ?? (happy ? 29 : 30), mode: 'reference' },
        video: { max: c.video ?? 10 },
        audio: { max: c.audio ?? 10 },
        total: null, mediaTotalSec: null, minImages: 0,
        firstFrame: 'prompt', firstFrameExclusive: false, lastFrame: 'prompt', // no such field (refused: "Unsupported field")
        transport: 'https-url', noDuplicates: true,
      },
      audioOut: happy ? 'unknown' : 'native',
      promptMax: null,
      billing: { per: 'call', inferred: false, ...(happy ? { refVideoPerSecond: 0.3 } : {}) },
      fields: { images: 'images', videos: 'reference_videos', audios: 'reference_audios' },
      verified: {
        fields: 'Champs acceptés par la passerelle (sonde gratuite du 18 déc. 2026) ; data URL refusées (7 échecs réels).',
        audioOut: happy ? 'Non vérifié.' : 'Piste AAC mesurée sur une vidéo réelle (9 déc. 2026).',
      },
    };
  }
  // Veo / Omni Flash: OpenAI Videos style, one start image (input_reference). Image format accepted not verified.
  return {
    engine: /^veo/i.test(id) ? 'veo' : /^omni/i.test(id) ? 'omni' : 'other',
    refs: {
      image: { max: 1, mode: 'start' }, video: { max: 0 }, audio: { max: 0 },
      total: null, mediaTotalSec: null, minImages: 0,
      firstFrame: 'api', firstFrameExclusive: true, lastFrame: 'none', transport: 'data-url', noDuplicates: true,
    },
    audioOut: 'unknown', promptMax: null,
    billing: { per: 'call', inferred: false },
    verified: { fields: 'Image de départ (input_reference) : format accepté non vérifié — aucune génération Veo/Omni testée.' },
    untested: /^veo/i.test(id) ? 'Aucune génération testée ici ; Google a fermé Veo sur l’API Gemini le 22 oct. 2026 (Vertex seulement) : disponibilité réelle chez GoodAPI inconnue.' : 'Aucune génération testée ici.',
  };
}
