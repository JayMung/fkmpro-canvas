// Settings + API credentials. Keys never leave the server: the browser only sees masked previews.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonSafe, writeJsonAtomic, registerSecret, HttpError } from './util.mjs';

export const APP_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const DATA_DIR = path.resolve(process.env.FKM_DATA || path.join(APP_DIR, 'data'));
const FILE = path.join(DATA_DIR, 'settings.json');


function defaults() {
  return {
    providers: {
      goodapi: {
        enabled: true,
        baseUrl: 'https://api.goodapi.click',
        keys: { image: { file: '', key: '' }, text: { file: '', key: '' }, video: { file: '', key: '' } }, // pasted in Paramètres, or a file / FKM_GOODAPI_*_KEY
      },
      guagu: { enabled: true, baseUrl: 'https://chen.guagu.cc', key: { file: '', key: '' } },
      demo: { enabled: true },
    },
    defaults: { image: 'goodapi:gpt-image-2.6', video: 'goodapi:seedance-2.5-720p', text: 'goodapi:gpt-5.6-terra' },
    // Private S3-compatible bucket (Cloudflare R2, AWS S3, Backblaze B2, MinIO…) used ONLY to hand reference files
    // to providers that demand HTTPS links (GoodAPI video). Off until the user configures it: never a public host.
    storage: { enabled: false, endpoint: '', region: 'auto', bucket: '', pathStyle: true, prefix: 'fkm-refs/', expiresMinutes: 360, deleteAfter: true, accessKeyId: { file: '', key: '' }, secretAccessKey: { file: '', key: '' } },
    // In-app agent: chat model (GoodAPI text token), folders of the PC it may read / import from (empty = Documents,
    // Pictures, Videos, Downloads, Desktop). mode 'auto' = carries a request through from start to finish, launching
    // its generations without asking while the request's budget (credits: generations + chat) covers them, at most
    // autoMaxSteps steps; mode 'guided' = asks before every generation (confirmGenerations), stops after maxSteps.
    // userName / about: how the agent addresses the user (optional). place: local context used by some presets.
    agent: { modelId: 'goodapi:gpt-5.6-terra', roots: [], mode: 'auto', budget: 5, autoMaxSteps: 150, confirmGenerations: true, maxSteps: 16, userName: '', about: '' },
    place: '',
    confirmAbove: 1, // ask before a generation estimated at >= this many credits
    concurrency: { image: 3, video: 2, text: 3 },
  };
}

function merge(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = base && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], v) : v;
  return out;
}

let current = null;
export function getSettings() {
  if (!current) current = merge(defaults(), readJsonSafe(FILE, {})); // a damaged file is kept aside, not overwritten
  return current;
}
export function saveSettings(next) {
  writeJsonAtomic(FILE, next); // written first: a failed write leaves the previous settings in force
  current = next;
  keyCache.clear();
}

// ---------------------------------------------------------------- credentials
export function parseCredentials(raw) {
  raw = String(raw || '').replace(/^\uFEFF/, '');
  try { const j = JSON.parse(raw); if (j && typeof j.key === 'string') return { key: j.key.trim(), url: j.url }; } catch { /* not JSON */ }
  const key = (raw.match(/(sk-guagu-[a-f0-9]{48})/i) || raw.match(/api_key\s*=\s*["']([^"']+)["']/) || raw.match(/["']?\b(sk-[A-Za-z0-9_-]{16,})/) || [])[1];
  const url = (raw.match(/base_url\s*=\s*["']([^"']+)["']/) || [])[1];
  return { key: key ? key.trim() : '', url };
}
const keyCache = new Map();
// spec = { file, key } -> { key, url } or null
export function resolveKey(spec, envName) {
  if (envName && process.env[envName]) { registerSecret(process.env[envName]); return { key: process.env[envName], url: null }; }
  if (!spec) return null;
  if (spec.key && spec.key.trim()) { registerSecret(spec.key.trim()); return { key: spec.key.trim(), url: null }; }
  if (!spec.file) return null;
  const cacheKey = spec.file;
  let mtime = 0;
  try { mtime = fs.statSync(spec.file).mtimeMs; } catch { return null; }
  const hit = keyCache.get(cacheKey);
  if (hit && hit.mtime === mtime) return hit.value;
  let value = null;
  try { const c = parseCredentials(fs.readFileSync(spec.file, 'utf8')); if (c.key) { registerSecret(c.key); value = c; } } catch { value = null; }
  keyCache.set(cacheKey, { mtime, value });
  return value;
}
// S3 credentials: plain values (an access key id is not "sk-…"), from the settings, a file or the environment.
function resolvePlain(spec, envName) {
  if (envName && process.env[envName]) { registerSecret(process.env[envName]); return process.env[envName].trim(); }
  if (spec?.key && spec.key.trim()) { registerSecret(spec.key.trim()); return spec.key.trim(); }
  if (spec?.file) { try { const v = fs.readFileSync(spec.file, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/)[0].trim(); if (v) { registerSecret(v); return v; } } catch { /* missing file */ } }
  return '';
}
// Ready-to-use storage configuration, or null when it is off or incomplete.
export function storageConfig() {
  const st = getSettings().storage || {};
  const accessKeyId = resolvePlain(st.accessKeyId, 'FKM_S3_ACCESS_KEY_ID');
  const secretAccessKey = resolvePlain(st.secretAccessKey, 'FKM_S3_SECRET_ACCESS_KEY');
  if (!st.enabled || !st.endpoint || !st.bucket || !accessKeyId || !secretAccessKey) return null;
  return { endpoint: st.endpoint, region: st.region || 'auto', bucket: st.bucket, pathStyle: st.pathStyle !== false, prefix: st.prefix || 'fkm-refs/', expiresMinutes: Math.max(15, Math.min(1440, Number(st.expiresMinutes) || 360)), deleteAfter: st.deleteAfter !== false, accessKeyId, secretAccessKey };
}
export function maskKey(k) { return k ? `${k.slice(0, k.startsWith('sk-guagu-') ? 9 : 3)}…${k.slice(-4)}` : ''; }

// Agent working mode and budget per request (credits), read leniently from older settings files.
export const agentMode = (a = {}) => (a.mode === 'guided' ? 'guided' : 'auto');
export function agentBudget(a = {}) { const b = Number(a.budget ?? 5); return Number.isFinite(b) && b >= 0 ? Math.min(1000, b) : 5; }

// What the browser is allowed to see.
export function publicSettings() {
  const s = getSettings();
  const keyInfo = (spec, env) => {
    const r = resolveKey(spec, env);
    return { file: spec?.file || '', inline: !!(spec?.key && spec.key.trim()), found: !!r, preview: r ? maskKey(r.key) : '' };
  };
  const g = s.providers.goodapi;
  return {
    providers: {
      goodapi: { enabled: !!g.enabled, baseUrl: g.baseUrl, keys: { image: keyInfo(g.keys.image, 'FKM_GOODAPI_IMAGE_KEY'), text: keyInfo(g.keys.text, 'FKM_GOODAPI_TEXT_KEY'), video: keyInfo(g.keys.video, 'FKM_GOODAPI_VIDEO_KEY') } },
      guagu: { enabled: !!s.providers.guagu.enabled, baseUrl: s.providers.guagu.baseUrl, key: keyInfo(s.providers.guagu.key, 'FKM_GUAGU_KEY') },
      demo: { enabled: !!s.providers.demo.enabled },
    },
    agent: (() => {
      const a = s.agent || {};
      const home = os.homedir();
      const roots = Array.isArray(a.roots) && a.roots.length ? a.roots : ['Documents', 'Pictures', 'Videos', 'Downloads', 'Desktop'].map((d) => path.join(home, d)).filter((p) => fs.existsSync(p));
      return { modelId: a.modelId || 'goodapi:gpt-5.6-terra', roots, customRoots: Array.isArray(a.roots) && a.roots.length > 0, mode: agentMode(a), budget: agentBudget(a), autoMaxSteps: Number(a.autoMaxSteps) || 150, confirmGenerations: a.confirmGenerations !== false, maxSteps: Number(a.maxSteps) || 16, userName: a.userName || '', about: a.about || '' };
    })(),
    storage: (() => {
      const st = s.storage || {};
      const plain = (spec, env) => { const v = resolvePlain(spec, env); return { file: spec?.file || '', inline: !!(spec?.key && spec.key.trim()), found: !!v, preview: v ? `…${v.slice(-4)}` : '' }; };
      return { enabled: !!st.enabled, endpoint: st.endpoint || '', region: st.region || 'auto', bucket: st.bucket || '', pathStyle: st.pathStyle !== false, prefix: st.prefix || 'fkm-refs/', expiresMinutes: Number(st.expiresMinutes) || 360, deleteAfter: st.deleteAfter !== false, accessKeyId: plain(st.accessKeyId, 'FKM_S3_ACCESS_KEY_ID'), secretAccessKey: plain(st.secretAccessKey, 'FKM_S3_SECRET_ACCESS_KEY'), ready: !!storageConfig() };
    })(),
    defaults: s.defaults,
    place: s.place || '',
    confirmAbove: s.confirmAbove,
    concurrency: s.concurrency,
    dataDir: DATA_DIR,
  };
}

// Apply a patch sent by the settings page (only known fields).
export function patchSettings(p) {
  const s = structuredClone(getSettings());
  const str = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
  const setKey = (target, src) => {
    if (!src || typeof src !== 'object') return;
    if (src.file !== undefined) target.file = str(src.file) || '';
    if (src.key !== undefined) target.key = str(src.key, 300) || '';
  };
  const g = p?.providers?.goodapi;
  if (g) {
    if (g.enabled !== undefined) s.providers.goodapi.enabled = !!g.enabled;
    if (str(g.baseUrl)) s.providers.goodapi.baseUrl = str(g.baseUrl).replace(/\/+$/, '');
    for (const k of ['image', 'text', 'video']) setKey(s.providers.goodapi.keys[k], g.keys?.[k]);
  }
  const gu = p?.providers?.guagu;
  if (gu) {
    if (gu.enabled !== undefined) s.providers.guagu.enabled = !!gu.enabled;
    if (str(gu.baseUrl)) s.providers.guagu.baseUrl = str(gu.baseUrl).replace(/\/+$/, '');
    setKey(s.providers.guagu.key, gu.key);
  }
  if (p?.providers?.demo?.enabled !== undefined) s.providers.demo.enabled = !!p.providers.demo.enabled;
  const ag = p?.agent;
  if (ag && typeof ag === 'object') {
    s.agent = { ...defaults().agent, ...(s.agent || {}) };
    if (typeof ag.modelId === 'string' && ag.modelId.trim()) s.agent.modelId = ag.modelId.trim().slice(0, 120);
    if (ag.mode !== undefined) s.agent.mode = ag.mode === 'guided' ? 'guided' : 'auto';
    if (ag.budget !== undefined && ag.budget !== null && ag.budget !== '' && Number.isFinite(Number(ag.budget))) s.agent.budget = Math.max(0, Math.min(1000, Math.round(Number(ag.budget) * 100) / 100));
    if (ag.autoMaxSteps !== undefined && Number.isFinite(Number(ag.autoMaxSteps))) s.agent.autoMaxSteps = Math.max(20, Math.min(400, Math.round(Number(ag.autoMaxSteps))));
    if (ag.confirmGenerations !== undefined) s.agent.confirmGenerations = !!ag.confirmGenerations;
    if (ag.maxSteps !== undefined && Number.isFinite(Number(ag.maxSteps))) s.agent.maxSteps = Math.max(4, Math.min(40, Math.round(Number(ag.maxSteps))));
    if (ag.userName !== undefined) s.agent.userName = String(ag.userName || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60);
    if (ag.about !== undefined) s.agent.about = String(ag.about || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 200);
    if (Array.isArray(ag.roots)) {
      const out = [];
      for (const r of ag.roots.slice(0, 20)) {
        const v = str(r, 400); if (!v) continue;
        const abs = path.resolve(v);
        if (/[\\/](windows|program files( \(x86\))?|programdata|appdata)([\\/]|$)/i.test(abs)) throw new HttpError(400, `Dossier système refusé pour l’agent : ${abs}`);
        if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new HttpError(400, `Dossier introuvable : ${abs}`);
        if (!out.includes(abs)) out.push(abs);
      }
      s.agent.roots = out;
    }
  }
  if (p?.place !== undefined) s.place = String(p.place || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80);
  const st = p?.storage;
  if (st && typeof st === 'object') {
    s.storage = { ...defaults().storage, ...(s.storage || {}) };
    if (st.enabled !== undefined) s.storage.enabled = !!st.enabled;
    if (st.endpoint !== undefined) {
      const e = str(st.endpoint) || '';
      if (e && !/^https:\/\/[^\s/]+(?::\d+)?\/?$/i.test(e)) throw new HttpError(400, 'Point d’accès du stockage : une adresse https://… sans chemin (ex. https://<compte>.r2.cloudflarestorage.com).');
      s.storage.endpoint = e.replace(/\/+$/, '');
    }
    if (st.region !== undefined) s.storage.region = (str(st.region, 40) || 'auto').replace(/[^a-z0-9-]/gi, '') || 'auto';
    if (st.bucket !== undefined) { const b = str(st.bucket, 63) || ''; if (b && !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(b)) throw new HttpError(400, 'Nom de compartiment (bucket) invalide : minuscules, chiffres, points et tirets.'); s.storage.bucket = b; }
    if (st.pathStyle !== undefined) s.storage.pathStyle = !!st.pathStyle;
    if (st.prefix !== undefined) s.storage.prefix = ((str(st.prefix, 60) || 'fkm-refs/').replace(/[^A-Za-z0-9/_-]/g, '').replace(/^\/+/, '') || 'fkm-refs/').replace(/\/?$/, '/');
    if (st.expiresMinutes !== undefined && Number.isFinite(Number(st.expiresMinutes))) s.storage.expiresMinutes = Math.max(15, Math.min(1440, Math.round(Number(st.expiresMinutes))));
    if (st.deleteAfter !== undefined) s.storage.deleteAfter = !!st.deleteAfter;
    setKey(s.storage.accessKeyId, st.accessKeyId); setKey(s.storage.secretAccessKey, st.secretAccessKey);
  }
  if (p?.defaults) for (const k of ['image', 'video', 'text']) if (str(p.defaults[k], 120)) s.defaults[k] = str(p.defaults[k], 120);
  if (p?.confirmAbove !== undefined && Number.isFinite(Number(p.confirmAbove))) s.confirmAbove = Math.max(0, Number(p.confirmAbove));
  if (p?.concurrency) for (const k of ['image', 'video', 'text']) { const n = Number(p.concurrency[k]); if (Number.isInteger(n) && n >= 1 && n <= 8) s.concurrency[k] = n; }
  saveSettings(s);
  return publicSettings();
}
