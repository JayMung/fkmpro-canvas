// Unified model catalog across providers, cached 10 minutes.
import { getSettings } from './settings.mjs';
import goodapi from './providers/goodapi.mjs';
import guagu from './providers/guagu.mjs';
import demo from './providers/demo.mjs';

export const PROVIDERS = { goodapi, guagu, demo };
const ORDER = ['goodapi', 'guagu', 'demo'];
let cache = null; let loading = null; let version = 0; // version: bumped when the settings change

const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('délai dépassé')), ms); t.unref?.(); })]).finally(() => clearTimeout(t)); };

export function invalidateCatalog() { cache = null; version++; loading = null; }
export async function getCatalog({ refresh = false } = {}) {
  if (cache && !refresh && Date.now() - cache.at < 10 * 60e3) return cache.data;
  if (loading) return loading;
  const previous = cache?.data;
  const v = version;
  const p = (async () => {
    const s = getSettings();
    const out = { image: [], video: [], text: [], providers: {}, updatedAt: Date.now() };
    const results = await Promise.all(ORDER.map(async (name) => {
      if (!s.providers[name]?.enabled) return [name, { ok: false, disabled: true, models: [] }];
      try { return [name, await withTimeout(PROVIDERS[name].catalog(), 35000)]; } catch (e) { return [name, { ok: false, error: e.message, models: [] }]; }
    }));
    for (const [name, r] of results) {
      let models = r.models || []; let stale = false;
      if (!r.ok && !r.disabled && previous) { // keep the last good list if the provider is temporarily unreachable
        const old = ['image', 'video', 'text'].flatMap((k) => previous[k].filter((m) => m.provider === name));
        if (old.length) { models = old; stale = true; }
      }
      out.providers[name] = { label: PROVIDERS[name].label, ok: !!r.ok, disabled: !!r.disabled, error: r.error || null, balance: r.balance || null, count: models.length, stale };
      for (const m of models) out[m.kind].push(m.id ? m : { ...m, id: `${name}:${m.model}`, provider: name, providerLabel: PROVIDERS[name].label });
    }
    if (v === version) cache = { at: Date.now(), data: out }; // settings changed meanwhile: not kept, the next call reloads
    return out;
  })().finally(() => { if (loading === p) loading = null; });
  loading = p;
  return p;
}
export async function findModel(id) {
  const c = await getCatalog();
  for (const k of ['image', 'video', 'text']) { const m = c[k].find((x) => x.id === id); if (m) return m; }
  return null;
}
export function cachedBalance() { return cache?.data?.providers?.guagu?.balance || null; }
