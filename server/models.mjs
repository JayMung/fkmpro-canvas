// Model capabilities (ratios, resolutions, durations...) and size tables shared by the providers.

export const IMAGE_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'];
export const VIDEO_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];

// Pixel sizes per ratio and resolution tier (multiples of 16).
const SIZES = {
  '1K': { '1:1': [1024, 1024], '16:9': [1536, 864], '9:16': [864, 1536], '4:3': [1344, 1008], '3:4': [1008, 1344], '3:2': [1536, 1024], '2:3': [1024, 1536], '21:9': [1680, 720] },
  '2K': { '1:1': [2048, 2048], '16:9': [1920, 1088], '9:16': [1088, 1920], '4:3': [2048, 1536], '3:4': [1536, 2048], '3:2': [2048, 1360], '2:3': [1360, 2048], '21:9': [2520, 1080] },
  // Seedream recommended 2K sizes
  S2K: { '1:1': [2048, 2048], '16:9': [2560, 1440], '9:16': [1440, 2560], '4:3': [2304, 1728], '3:4': [1728, 2304], '3:2': [2496, 1664], '2:3': [1664, 2496], '21:9': [3024, 1296] },
  '4K': { '1:1': [4096, 4096], '16:9': [4096, 2304], '9:16': [2304, 4096], '4:3': [4096, 3072], '3:4': [3072, 4096], '3:2': [4096, 2720], '2:3': [2720, 4096], '21:9': [4096, 1760] },
};
export function sizeFor(ratio, tier = '1K') {
  const t = SIZES[tier] || SIZES['1K'];
  const s = t[ratio] || t['1:1'];
  return `${s[0]}x${s[1]}`;
}
// Closest classic OpenAI size, used when a gateway refuses a custom size.
export function classicSize(ratio) {
  const [w, h] = ratio.split(':').map(Number);
  if (!w || !h || Math.abs(w - h) < 0.01) return '1024x1024';
  return w > h ? '1536x1024' : '1024x1536';
}
const VIDEO_SIZES = {
  '480p': { '16:9': [854, 480], '9:16': [480, 854], '1:1': [640, 640], '4:3': [640, 480], '3:4': [480, 640], '21:9': [1120, 480] },
  '720p': { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [960, 960], '4:3': [960, 720], '3:4': [720, 960], '21:9': [1680, 720] },
  '1080p': { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1440, 1440], '4:3': [1440, 1080], '3:4': [1080, 1440], '21:9': [2520, 1080] },
};
export function videoSize(ratio, res = '720p') {
  const t = VIDEO_SIZES[res] || VIDEO_SIZES['720p'];
  const s = t[ratio] || t['16:9'];
  return `${s[0]}x${s[1]}`;
}

// Friendly labels: "gpt-image-2.6-flare" -> "GPT Image 2.6 Flare".
export function prettyModel(id) {
  const special = {
    'gemini-nano-banana-2.1': 'Nano Banana 2.1', 'gemini-nano-banana-3': 'Nano Banana 3', 'gemini-3.1-flash-image': 'Gemini 3.1 Flash Image',
    'gemini-3.0-pro-image': 'Gemini 3 Pro Image', 'seedream-5.5': 'Seedream 5.5', 'seedream-5.5-b': 'Seedream 5.5 B', 'seedream-5.0-pro': 'Seedream 5 Pro',
    'NovelAI-V5': 'NovelAI V5 (anime)', 'NovelAI-V4.5': 'NovelAI V4.5 (anime)', 'seedance-2.5-720p': 'Seedance 2.5 · 720p', 'seedance-2.5-720p-稳定': 'Seedance 2.5 · 720p stable',
    'veo-3.1': 'Veo 3.1', 'veo-3.1-1080p': 'Veo 3.1 · 1080p', 'veo-3.1-fast': 'Veo 3.1 Fast', 'veo-3.1-fast-1080p': 'Veo 3.1 Fast · 1080p', 'veo-3.1-lite': 'Veo 3.1 Lite',
    'omni-flash': 'Omni Flash (8 s)', 'happywan-720': 'HappyWan · 720p',
  };
  if (special[id]) return special[id];
  const gpt = /^gpt-(\d[\d.]*)-?(.*)$/i.exec(id);
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ' ' + gpt[2].split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : ''}`;
  // "claude-haiku-5-5" -> "Claude Haiku 5.5"
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-|$)/i.exec(id);
  if (claude) return `Claude ${claude[1].charAt(0).toUpperCase()}${claude[1].slice(1)} ${claude[2]}${claude[3] ? '.' + claude[3] : ''}`;
  return id.replace(/^gpt-image/i, 'GPT Image').replace(/^gpt-/i, 'GPT-').replace(/^muse-spark/i, 'Muse Spark')
    .split('-').map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ').replace(/GPT Image (\S+)/, 'GPT Image $1');
}

// ---- capability rules for GoodAPI models (ids from /v1/models)
export function goodapiImageCaps(id) {
  if (/^gpt-image/i.test(id)) return { family: 'gpt-image', ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'], resolutions: ['1K', '2K'], counts: [1, 2, 4], maxRefs: 8, nPerCall: true };
  if (/nano-banana-3/i.test(id)) return { family: 'gemini', ratios: IMAGE_RATIOS, resolutions: ['1K', '2K', '4K', '8K'], counts: [1, 2, 4], maxRefs: 8, nPerCall: false };
  if (/^gemini/i.test(id)) return { family: 'gemini', ratios: IMAGE_RATIOS, resolutions: ['1K', '2K', '4K'], counts: [1, 2, 4], maxRefs: 8, nPerCall: false };
  if (/^seedream/i.test(id)) return { family: 'seedream', ratios: IMAGE_RATIOS, resolutions: ['2K', '4K'], counts: [1, 2, 4], maxRefs: 8, nPerCall: false };
  if (/^novelai/i.test(id)) return { family: 'novelai', ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'], resolutions: ['Auto'], counts: [1, 2, 4], maxRefs: 0, nPerCall: false };
  return { family: 'other', ratios: ['1:1', '16:9', '9:16'], resolutions: ['1K'], counts: [1, 2], maxRefs: 4, nPerCall: false };
}
export function goodapiVideoCaps(id) {
  if (/^seedance/i.test(id)) return { family: 'seedance', ratios: VIDEO_RATIOS, resolutions: ['720p'], seconds: { min: 5, max: 30, step: 1, def: 5 }, maxRefs: 30 };
  if (/^happywan/i.test(id)) return { family: 'seedance', ratios: VIDEO_RATIOS, resolutions: ['720p'], seconds: { min: 5, max: 45, step: 1, def: 5, exclude: [10, 43] }, maxRefs: 29 };
  if (/^omni-flash/i.test(id)) return { family: 'openai', ratios: ['16:9', '9:16'], resolutions: ['720p'], seconds: { options: [8], def: 8 }, maxRefs: 1 };
  if (/^veo/i.test(id)) return { family: 'openai', ratios: ['16:9', '9:16'], resolutions: [/1080p/.test(id) ? '1080p' : '720p'], seconds: { options: [4, 6, 8], def: 8 }, maxRefs: 1 };
  return { family: 'openai', ratios: ['16:9', '9:16'], resolutions: ['720p'], seconds: { options: [5, 8], def: 5 }, maxRefs: 1 };
}

// ---- GoodAPI public pricing (billing_expr) -> { amount, per, tiers }
export function parseGoodapiPrice(m) {
  const expr = m.billing_expr || m.billing_plugin_variants?.[0]?.billing_expr || '';
  const tiers = {};
  for (const t of expr.matchAll(/param\("image_size"\)\s*==\s*"(\w+)"\s*\?\s*tier\("\w+",\s*fixed\(([\d.]+)\)\)/g)) tiers[t[1]] = Number(t[2]);
  const def = expr.match(/:\s*tier\("(\w+)",\s*fixed\(([\d.]+)\)\)\s*$/);
  if (Object.keys(tiers).length) { if (def) tiers[def[1]] = Number(def[2]); return { amount: def ? Number(def[2]) : Object.values(tiers)[0], per: 'call', tiers }; }
  let f = expr.match(/fixed\(([\d.]+)\)/);
  if (f) return { amount: Number(f[1]), per: 'call' };
  f = expr.match(/tier\("base",\s*([\d.]+)/);
  if (f) return { amount: Number(f[1]), per: 'call' };
  if (m.quota_type === 1 && m.model_price > 0) return { amount: Number(m.model_price), per: 'call' };
  if (m.quota_type === 0) return { amount: null, per: 'tokens', ratio: Number(m.model_ratio) || null, completion: Number(m.completion_ratio) || null }; // relative price per token (GoodAPI grid)
  return null;
}

// ---- Guagu models: credit_cost is per call or per second depending on the channel description
export function guaguVideoCaps(m) {
  const text = `${m.name || ''} ${m.description || ''}`;
  const range = text.match(/(\d+)\s*[-–~]\s*(\d+)\s*(秒|s)/i);
  const min = range ? Number(range[1]) : 4; const max = range ? Number(range[2]) : 30;
  const only916 = /支持\s*9:16\s*\/\s*16:9/.test(text);
  const refs = text.match(/(\d+)\s*(张参考图|图)/);
  return {
    family: 'guagu',
    ratios: only916 ? ['16:9', '9:16'] : VIDEO_RATIOS,
    resolutions: [m.resolution || '720p'],
    seconds: { min: Math.max(2, min), max: Math.min(45, max), step: 1, def: Math.max(min, 5) },
    maxRefs: refs ? Number(refs[1]) : 30,
    requiresImage: /必须带图/.test(text),
    perSecond: /按秒|秒计费/.test(text) || /·\s*秒$/.test(String(m.name || '').trim()),
    paused: /暂停/.test(text),
  };
}

// French descriptions (the gateways describe their models in Chinese).
export function frDescription(id) {
  const veo = () => `Google Veo 3.1${/fast/i.test(id) ? ' Fast' : ''}${/lite/i.test(id) ? ' Lite' : ''} : clips de 4, 6 ou 8 s en ${/1080p/i.test(id) ? '1080p' : '720p'}, formats 16:9 et 9:16, image de départ possible.`;
  const rules = [
    [/^gpt-image/i, 'OpenAI GPT Image : excellent suivi du prompt et du texte dans l’image, retouche avec images de référence. 1K ou 2K.'],
    [/nano-banana-3/i, 'Google Nano Banana 3 : personnages cohérents et édition par références, de 1K à 8K (prix selon la résolution).'],
    [/nano-banana/i, 'Google Nano Banana : personnages cohérents et édition par références, de 1K à 4K (prix selon la résolution).'],
    [/^gemini.*pro-image/i, 'Google Gemini 3 Pro Image : qualité maximale, édition par références, de 1K à 4K.'],
    [/^gemini.*flash-image/i, 'Google Gemini Flash Image : rapide et économique, édition par références, de 1K à 4K.'],
    [/^seedream/i, 'ByteDance Seedream : photoréalisme et finesse des détails, 2K ou 4K, références acceptées.'],
    [/^novelai/i, 'Style anime / manga. Texte → image uniquement (sans image de référence).'],
    [/^seedance.*稳定/, 'Seedance 2.5 720p, version stable : 5 à 30 s, jusqu’à 30 images de référence, son inclus. 7 cr par clip réussi, souvent 10 à 40 min.'],
    [/^seedance/i, 'ByteDance Seedance 2.5 720p : 5 à 30 s, jusqu’à 30 images de référence, son inclus. 6 cr par clip réussi, souvent 10 à 40 min.'],
    [/^happywan/i, 'HappyWan 720p : 5 à 45 s (sauf 10 et 43 s), jusqu’à 29 images de référence. 8 cr par clip.'],
    [/^veo/i, null],
    [/^omni-flash/i, 'Vidéo rapide et économique : 8 s uniquement.'],
    [/^gpt-6/i, 'OpenAI GPT‑6 : rédaction, scénarios, prompts détaillés, lecture d’images.'],
    [/^gpt-5/i, 'OpenAI GPT‑5.6 : rédaction, scénarios et prompts (Terra équilibré, Sol plus puissant).'],
    [/^muse-spark/i, 'Meta Muse Spark : modèle de raisonnement (réponses plus lentes, plus réfléchies).'],
  ];
  for (const [re, text] of rules) if (re.test(id)) return text ?? veo();
  return '';
}
export const hasChinese = (s) => /[\u4e00-\u9fff]/.test(String(s || ''));
