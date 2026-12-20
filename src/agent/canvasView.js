// Pure helpers of the agent's canvas tools (no React, no browser): they are unit-tested with node:test.
//  - resolveNodeRef : the agent names a node by id, @alias, alias or exact title.
//  - resolveModelRef: ...a model by id, by the label the screen shows, or by a unique part of it.
//  - fitCanvas      : read_canvas output that always fits the tool-result limit (never cut mid-JSON).

// "Wan 4 · 720p" → "wan4720p": accents, case, spaces and punctuation do not matter.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// A node given by id, then by alias (with or without the @ of the prompts, any case), then by its exact title
// (only when no other node has the same one). Returns the node, or null.
export function resolveNodeRef(nodes, ref) {
  const raw = String(ref ?? '').trim();
  if (!raw || !Array.isArray(nodes)) return null;
  const byId = nodes.find((n) => n.id === raw);
  if (byId) return byId;
  const alias = raw.replace(/^@/, '').trim();
  if (alias) {
    const exact = nodes.find((n) => n.data?.alias === alias);
    if (exact) return exact;
    const low = alias.toLowerCase();
    const loose = nodes.filter((n) => n.data?.alias && String(n.data.alias).toLowerCase() === low);
    if (loose.length === 1) return loose[0];
  }
  const t = norm(raw);
  if (t) {
    const titled = nodes.filter((n) => n.type !== 'group' && norm(n.data?.title) === t);
    if (titled.length === 1) return titled[0];
  }
  return null;
}

export const nodeRefError = (ref, what = 'Nœud') => `${what} introuvable : « ${String(ref ?? '').slice(0, 80)} » (donne son id, son alias @mention ou son titre exact ; relis le canevas avec read_canvas).`;

// A model given by id, by "provider:id" without its provider, by its label as shown in the app
// ("Wan 4 · 720p · 50/10/10") or by a part of the label that only one model has.
// → { model } or { error } (the error lists the candidates when several match).
export function resolveModelRef(models, ref, what = '') {
  const list = Array.isArray(models) ? models : [];
  const raw = String(ref ?? '').trim();
  if (!raw) return { error: 'Modèle vide (voir list_models).' };
  const exact = list.find((m) => m.id === raw);
  if (exact) return { model: exact };
  const n = norm(raw);
  const unknown = { error: `Modèle inconnu${what ? ` pour ${what}` : ''} : « ${raw.slice(0, 80)} » (voir list_models).` };
  if (!n) return unknown;
  const many = (arr) => ({ error: `Plusieurs modèles correspondent à « ${raw.slice(0, 60)} » : ${arr.slice(0, 6).map((m) => `${m.id} (${m.label})`).join(' ; ')}. Donne l’id exact.` });
  const tail = (m) => norm(String(m.id).includes(':') ? String(m.id).split(':').slice(1).join(':') : m.id);
  const byId = list.filter((m) => norm(m.id) === n || tail(m) === n);
  if (byId.length === 1) return { model: byId[0] };
  if (byId.length > 1) return many(byId);
  const byLabel = list.filter((m) => norm(m.label) === n);
  if (byLabel.length === 1) return { model: byLabel[0] };
  if (byLabel.length > 1) return many(byLabel);
  if (n.length >= 3) {
    const part = list.filter((m) => norm(m.label).includes(n));        // "wan4 1080p" → the only 1080p
    if (part.length === 1) return { model: part[0] };
    if (part.length > 1) return many(part);
    const inside = list.filter((m) => { const l = norm(m.label); return l.length >= 5 && n.includes(l); }); // the text carries extras after the label
    if (inside.length) { const best = Math.max(...inside.map((m) => norm(m.label).length)); const top = inside.filter((m) => norm(m.label).length === best); if (top.length === 1) return { model: top[0] }; return many(top); }
  }
  return unknown;
}

// ---------------------------------------------------------------------------------------------- read_canvas
// From the richest detail to the poorest: the first level where every node fits is used.
export const DETAIL_LEVELS = [{ prompt: 300, text: 400 }, { prompt: 160, text: 200 }, { prompt: 80, text: 100 }, { prompt: 30, text: 40 }];

// A long text cut at n characters: { value, chars? } (chars = the full length, only when it was cut).
export function clipText(s, n) {
  const t = String(s ?? '');
  return t.length > n ? { value: `${t.slice(0, n)}…`, chars: t.length } : { value: t };
}

export const edgeLine = (e) => `${e.source}>${e.target}${e.role ? `:${e.role}` : ''}`;

// nodes: list of nodes; edges: [{source, target, role}]; summarize(node, level) → the object shown for a node.
// The result (nodes + edges) stays under `max` characters once serialised:
//  - every link is listed ("source>target:role", ~25 characters) unless there are thousands of them;
//  - if the nodes do not all fit, the detail of the prompts shrinks, then the list is cut and `next` says where to resume.
export function fitCanvas({ nodes, edges, summarize, offset = 0, max = 15000 }) {
  const start = Math.max(0, Math.min(nodes.length, Math.floor(Number(offset)) || 0));
  const rest = nodes.slice(start);
  const lines = (edges || []).map(edgeLine);
  const len = (v) => JSON.stringify(v).length + 1;
  const edgeCap = Math.floor(max * 0.35);
  const allEdgeChars = lines.reduce((a, l) => a + l.length + 3, 0);
  const room = max - Math.min(allEdgeChars, edgeCap) - 400;

  let chosen = null;
  for (let i = 0; i < DETAIL_LEVELS.length; i++) {
    const L = DETAIL_LEVELS[i];
    const out = []; let used = 0;
    for (const n of rest) { const s = summarize(n, L); const c = len(s); if (used + c > room && out.length) break; out.push(s); used += c; }
    chosen = { level: i, out };
    if (out.length === rest.length) break;
  }
  const shown = chosen?.out || [];
  const partial = shown.length < rest.length;

  // links: when the list is cut, the ones that touch the nodes shown come first
  let pool = lines;
  if (partial) {
    const ids = new Set(shown.map((s) => s.id));
    const touching = (edges || []).map((e, i) => ({ i, hit: ids.has(e.source) || ids.has(e.target) }));
    pool = [...touching.filter((x) => x.hit).map((x) => lines[x.i]), ...touching.filter((x) => !x.hit).map((x) => lines[x.i])];
  }
  const kept = []; let edgeChars = 0;
  for (const l of pool) { if (edgeChars + l.length + 3 > edgeCap) break; kept.push(l); edgeChars += l.length + 3; }

  return {
    nodes: shown,
    edges: kept,
    ...(kept.length < lines.length ? { linksOmitted: lines.length - kept.length } : {}),
    ...(partial ? { next: start + shown.length, remaining: rest.length - shown.length, note: 'Liste incomplète : lis la suite avec read_canvas({ offset: next }) ou un nœud en détail avec read_canvas({ nodeId }).' } : {}),
    ...(chosen && chosen.level > 0 ? { detail: 'prompts raccourcis (read_canvas({ nodeId }) donne un nœud en entier)' } : {}),
  };
}
