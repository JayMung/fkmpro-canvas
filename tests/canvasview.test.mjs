// The agent's canvas helpers: node and model names accepted the way people write them, and a read_canvas
// result that always fits (a real 34-node canvas lost its links and its last nodes to the old character cut).
import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, resolveNodeRef, nodeRefError, resolveModelRef, fitCanvas, clipText, edgeLine, DETAIL_LEVELS } from '../src/agent/canvasView.js';

const node = (id, type, title, alias) => ({ id, type, data: { title, ...(alias ? { alias } : {}) } });

test('norm : accents, casse et ponctuation ne comptent pas', () => {
  assert.equal(norm('Wan 4 · 720p · 50/10/10'), 'wan4720p501010');
  assert.equal(norm('  Éléphant  Rose '), 'elephantrose');
  assert.equal(norm(null), '');
});

test('resolveNodeRef : id, @alias, alias, titre exact', () => {
  const nodes = [
    node('img0', 'image', 'Hero', 'Hero'),
    node('ima_x1', 'image', '02 • Scène • V2 – Retouche', 'Board02V2'),
    node('vid_x2', 'video', '02 • Scène • Brouillon', 'Film02'),
    node('t1', 'text', 'Notes', null),
    node('t2', 'text', 'Notes', null),
    { id: 'g1', type: 'group', data: { title: 'Groupe' } },
  ];
  assert.equal(resolveNodeRef(nodes, 'vid_x2').id, 'vid_x2');
  assert.equal(resolveNodeRef(nodes, '@Board02V2').id, 'ima_x1', 'le @ des prompts est accepté (cas réel refusé)');
  assert.equal(resolveNodeRef(nodes, 'Board02V2').id, 'ima_x1');
  assert.equal(resolveNodeRef(nodes, '@film02').id, 'vid_x2', 'casse ignorée');
  assert.equal(resolveNodeRef(nodes, '02 • Scène • Brouillon').id, 'vid_x2', 'titre exact');
  assert.equal(resolveNodeRef(nodes, 'notes'), null, 'deux nœuds ont ce titre : ambigu, donc refusé');
  assert.equal(resolveNodeRef(nodes, 'groupe'), null, 'un groupe ne se désigne pas par son titre');
  assert.equal(resolveNodeRef(nodes, 'g1').id, 'g1', 'mais par son id oui');
  assert.equal(resolveNodeRef(nodes, ''), null);
  assert.equal(resolveNodeRef(nodes, undefined), null);
  assert.equal(resolveNodeRef(nodes, '@inconnu'), null);
  assert.match(nodeRefError('@inconnu', 'Cible'), /^Cible introuvable : « @inconnu »/);
});

const MODELS = [
  { id: 'guagu:seedance416', label: 'Wan 4 · 720p · 50/10/10 · au clip' },
  { id: 'guagu:seedance417', label: 'Wan 4 · 1080p · 50/10/10 · au clip' },
  { id: 'guagu:seedance408', label: 'Wan 4 · 720p · 50/10/0 · 20à la seconde' },
  { id: 'guagu:seedance403', label: 'Wan 4 · 720p · 50/10/10' },
  { id: 'goodapi:happywan-720', label: 'HappyWan · 720p' },
  { id: 'goodapi:gpt-image-2.6', label: 'GPT Image 2.6' },
  { id: 'goodapi:gemini-nano-banana-3', label: 'Nano Banana 3' },
];

test('resolveModelRef : id exact, id sans fournisseur, libellé affiché', () => {
  assert.equal(resolveModelRef(MODELS, 'guagu:seedance403').model.id, 'guagu:seedance403');
  assert.equal(resolveModelRef(MODELS, 'seedance403').model.id, 'guagu:seedance403', 'sans le fournisseur');
  assert.equal(resolveModelRef(MODELS, 'Wan 4 · 720p · 50/10/10').model.id, 'guagu:seedance403', 'libellé copié de l’écran (cas réel refusé)');
  assert.equal(resolveModelRef(MODELS, 'wan 4 720p 50/10/10 au clip').model.id, 'guagu:seedance416', 'libellé plus long : le bon, pas le voisin');
  assert.equal(resolveModelRef(MODELS, 'nano banana 3').model.id, 'goodapi:gemini-nano-banana-3');
  assert.equal(resolveModelRef(MODELS, 'GPT Image 2.6').model.id, 'goodapi:gpt-image-2.6');
});

test('resolveModelRef : partie unique acceptée, ambiguïté et inconnu expliqués', () => {
  assert.equal(resolveModelRef(MODELS, 'Wan 4 1080p').model.id, 'guagu:seedance417', 'seul modèle 1080p');
  const amb = resolveModelRef(MODELS, 'Wan 4');
  assert.ok(amb.error && amb.error.includes('guagu:seedance403') && /Plusieurs modèles/.test(amb.error), 'liste les candidats');
  assert.ok(resolveModelRef(MODELS, 'Midjourney 9').error.startsWith('Modèle inconnu'));
  assert.equal(resolveModelRef(MODELS, 'Midjourney 9', 'un nœud video').error, 'Modèle inconnu pour un nœud video : « Midjourney 9 » (voir list_models).');
  assert.ok(resolveModelRef(MODELS, '').error);
  assert.ok(resolveModelRef(MODELS, 'x').error, 'trop court pour une recherche partielle');
  assert.ok(resolveModelRef([], 'seedance403').error);
});

// ---- read_canvas
const longPrompt = (i) => `Prise de vue réaliste, lumière douce, cadrage large. Scène ${i}. `.repeat(12); // ~850 caractères
const mkNodes = (n) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, type: i % 3 ? 'video' : 'image', title: `Nœud ${i} • Brouillon`, alias: `A${i}`, prompt: longPrompt(i), text: i % 5 === 0 ? longPrompt(i).repeat(3) : '', status: 'idle', modelId: 'guagu:seedance403' }));
const mkEdges = (nodes, per) => nodes.flatMap((n, i) => Array.from({ length: per }, (_, k) => ({ source: nodes[(i + k + 1) % nodes.length].id, target: n.id, role: k % 2 ? 'identity' : 'set' })));
const summarize = (n, L) => {
  const p = clipText(n.prompt, L.prompt); const t = clipText(n.text, L.text);
  return { id: n.id, type: n.type, title: n.title, alias: n.alias, ...(n.prompt ? { prompt: p.value, ...(p.chars ? { promptChars: p.chars } : {}) } : {}), ...(n.text ? { text: t.value, ...(t.chars ? { textChars: t.chars } : {}) } : {}), status: n.status, modelId: n.modelId };
};

test('read_canvas : un gros canevas réel (38 nœuds, prompts longs, liens) tient en entier', () => {
  const nodes = mkNodes(38); const edges = mkEdges(nodes, 2);
  const r = fitCanvas({ nodes, edges, summarize });
  assert.ok(JSON.stringify(r).length <= 15000, `taille ${JSON.stringify(r).length}`);
  assert.equal(r.nodes.length, 38, 'aucun nœud perdu');
  assert.equal(r.edges.length, 76, 'aucun lien perdu');
  assert.equal(r.next, undefined);
  assert.ok(r.nodes.every((x) => x.prompt.length <= 301 + 0), 'prompts raccourcis au niveau choisi');
  assert.ok(r.nodes.some((x) => x.promptChars), 'la longueur complète est indiquée quand le prompt est coupé');
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r, 'JSON valide, jamais coupé en plein milieu');
  assert.equal(r.edges[0], edgeLine(edges[0]));
});

test('read_canvas : un petit canevas garde le détail le plus riche', () => {
  const nodes = mkNodes(4); const r = fitCanvas({ nodes, edges: mkEdges(nodes, 1), summarize });
  assert.equal(r.detail, undefined);
  assert.ok(r.nodes[0].prompt.length > 250);
});

test('read_canvas : un très gros canevas se lit par pages, sans rien perdre', () => {
  const nodes = mkNodes(400); const edges = mkEdges(nodes, 3);
  const seen = new Set(); let offset = 0; let pages = 0;
  for (;;) {
    const r = fitCanvas({ nodes, edges, summarize, offset });
    assert.ok(JSON.stringify(r).length <= 15000, `page ${pages} : ${JSON.stringify(r).length}`);
    r.nodes.forEach((x) => seen.add(x.id)); pages++;
    if (r.next === undefined) break;
    assert.ok(r.next > offset, 'la lecture avance toujours');
    assert.ok(r.remaining > 0 && /read_canvas/.test(r.note));
    offset = r.next;
    assert.ok(pages < 100);
  }
  assert.equal(seen.size, 400, 'toutes les pages réunies = tout le canevas');
  assert.ok(pages > 1);
});

test('read_canvas : des milliers de liens ne font pas déborder, le reste est compté', () => {
  const nodes = mkNodes(60); const edges = mkEdges(nodes, 40); // 2 400 liens
  const r = fitCanvas({ nodes, edges, summarize });
  assert.ok(JSON.stringify(r).length <= 15000, `taille ${JSON.stringify(r).length}`);
  assert.ok(r.linksOmitted > 0 && r.edges.length + r.linksOmitted === 2400);
});

test('read_canvas : décalage hors limites et canevas vide', () => {
  assert.deepEqual(fitCanvas({ nodes: [], edges: [], summarize }), { nodes: [], edges: [] });
  const nodes = mkNodes(3);
  assert.equal(fitCanvas({ nodes, edges: [], summarize, offset: 99 }).nodes.length, 0);
  assert.equal(fitCanvas({ nodes, edges: [], summarize, offset: -5 }).nodes.length, 3);
  assert.equal(fitCanvas({ nodes, edges: [], summarize, offset: 'abc' }).nodes.length, 3);
  assert.ok(DETAIL_LEVELS.length >= 3);
});
