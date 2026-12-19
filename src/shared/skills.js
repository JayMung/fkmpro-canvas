// Agent skills = reusable instruction packs ("procédures") written once by the user and tagged in the
// agent chat with /nom. Stored as Markdown files with a small front matter, compatible with Claude-style
// SKILL.md files (name + description; the body is the instructions). Shared by the server and the browser.

export const SKILL_LIMITS = { slug: 48, title: 80, description: 600, body: 60000, canvases: 50, count: 300, file: 400 * 1024 };
export const SKILL_SLUG_RE = /^(?!(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$)[a-z0-9][a-z0-9-]{0,47}$/; // not a Windows device name
const SAFE_ID = /^[a-z]{1,8}_[a-z0-9]{6,40}$/i;
// A tag is "/nom" at the start of the text or after a space / opening punctuation, and is not part of a
// path ("C:/Users", "/home/x", "/x.md" are never tags).
const TAG_RE = /(^|[\s(\[«"'“])\/([a-z0-9][a-z0-9-]{0,47})(?![a-z0-9\-/]|\.[a-z0-9])/gi;

export function slugify(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, SKILL_LIMITS.slug).replace(/-+$/, '');
}
export const prettySlug = (slug) => String(slug || '').split('-').filter(Boolean).map((w, i) => (i ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
// Rough token count (French/English text ≈ 3.6 characters per token).
export const skillTokens = (text) => Math.ceil(String(text || '').length / 3.6);

// Slugs tagged in a text, in order of appearance, among the known ones.
export function findSkillTags(text, known) {
  const set = known instanceof Set ? known : new Set(known || []);
  const out = [];
  for (const m of String(text || '').matchAll(TAG_RE)) { const s = m[2].toLowerCase(); if (set.has(s) && !out.includes(s)) out.push(s); }
  return out;
}
// Text cut into plain parts and known tags, for display: [{ text } | { text, slug }].
export function splitSkillTags(text, known) {
  const set = known instanceof Set ? known : new Set(known || []);
  const v = String(text || ''); const out = []; let last = 0;
  for (const m of v.matchAll(TAG_RE)) {
    const slug = m[2].toLowerCase(); if (!set.has(slug)) continue;
    const start = m.index + m[1].length; const end = start + 1 + m[2].length;
    if (start > last) out.push({ text: v.slice(last, start) });
    out.push({ text: v.slice(start, end), slug });
    last = end;
  }
  if (last < v.length) out.push({ text: v.slice(last) });
  return out;
}

// ---- front matter (the small YAML subset found in SKILL.md files)
function unquote(v) {
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v.replace(/\s+#.*$/, '');
}
function parseFrontMatter(text) {
  const out = {}; const lines = text.split('\n');
  const indented = (l) => l !== undefined && (/^\s+\S/.test(l) || l.trim() === '');
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue; // lines of a nested block already consumed, or junk
    const key = m[1]; let v = m[2].trim();
    if (/^[|>][+-]?\d*$/.test(v)) { // block scalar: | keeps the lines, > folds them
      const buf = [];
      while (i + 1 < lines.length && indented(lines[i + 1])) buf.push(lines[++i]);
      const ind = Math.min(...buf.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length), 1000);
      const ls = buf.map((l) => l.slice(Math.min(ind, l.match(/^\s*/)[0].length)));
      out[key] = (v[0] === '>' ? ls.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ') : ls.join('\n')).trim();
      continue;
    }
    if (v === '') { // block list or nested map
      const items = []; let nested = false;
      while (i + 1 < lines.length && (indented(lines[i + 1]) || /^-\s/.test(lines[i + 1]))) {
        const l = lines[++i]; const li = /^\s*-\s+(.*)$/.exec(l);
        if (li) items.push(unquote(li[1].trim())); else if (l.trim()) nested = true;
      }
      out[key] = items.length ? items : nested ? {} : '';
      continue;
    }
    if (v.startsWith('[') && v.endsWith(']')) { out[key] = v.slice(1, -1).split(',').map((x) => unquote(x.trim())).filter(Boolean); continue; }
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]) && !/^\s*-\s/.test(lines[i + 1])) v += ` ${lines[++i].trim()}`; // plain scalar on several lines
    out[key] = unquote(v);
  }
  return out;
}

// Markdown file -> skill draft. Accepts our own files and Claude-style SKILL.md (extra keys ignored).
export function parseSkillFile(text, fileName = '') {
  let src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let meta = {};
  const fm = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(src);
  if (fm) { meta = parseFrontMatter(fm[1]); src = src.slice(fm[0].length); }
  const body = src.replace(/^\s*\n/, '').trimEnd();
  const warnings = [];
  const heading = /^\s*#\s+(.+)$/m.exec(body.split('\n').slice(0, 6).join('\n'))?.[1]?.trim() || '';
  const base = String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.(md|markdown|txt)$/i, '');
  const str = (v) => (typeof v === 'string' ? v : '');
  const slug = slugify(str(meta.name) || (/^skill$/i.test(base) ? '' : base) || str(meta.title) || heading);
  let description = str(meta.description).replace(/\s+/g, ' ').trim();
  if (description.length > SKILL_LIMITS.description) { description = `${description.slice(0, SKILL_LIMITS.description - 1)}…`; warnings.push('Description raccourcie à 600 caractères.'); }
  if (body.length > SKILL_LIMITS.body) warnings.push(`Instructions très longues (${body.length} caractères) : seules les 60 000 premières sont gardées.`);
  const canvases = (Array.isArray(meta.canvases) ? meta.canvases : Array.isArray(meta.projets) ? meta.projets : []).filter((x) => SAFE_ID.test(x)).slice(0, SKILL_LIMITS.canvases);
  return { slug, title: (str(meta.title) || heading || prettySlug(slug)).slice(0, SKILL_LIMITS.title), description, body: body.slice(0, SKILL_LIMITS.body), canvases, warnings };
}

export function serializeSkill(s) {
  const lines = ['---', `name: ${s.slug}`, `title: ${JSON.stringify(String(s.title || ''))}`, `description: ${JSON.stringify(String(s.description || ''))}`];
  if (s.canvases?.length) lines.push(`canvases: [${s.canvases.join(', ')}]`);
  lines.push('---', '', String(s.body || '').trim(), '');
  return lines.join('\n');
}

// Validation shared by the editor (immediate feedback) and the server (authoritative).
export function checkSkill(d = {}) {
  const errors = [];
  const slug = String(d.slug || '').trim().toLowerCase();
  if (!SKILL_SLUG_RE.test(slug)) errors.push('Nom de tag invalide : lettres minuscules, chiffres et tirets, 48 caractères max (ex. pub-tiktok-30s).');
  const title = String(d.title || '').replace(/\s+/g, ' ').trim().slice(0, SKILL_LIMITS.title);
  const description = String(d.description || '').replace(/\s+/g, ' ').trim();
  if (description.length > SKILL_LIMITS.description) errors.push('Description trop longue (600 caractères max).');
  const body = String(d.body || '').replace(/\r\n?/g, '\n').trim();
  if (!body) errors.push('Écris les instructions du skill.');
  if (body.length > SKILL_LIMITS.body) errors.push('Instructions trop longues (60 000 caractères max).');
  const canvases = [...new Set((Array.isArray(d.canvases) ? d.canvases : []).filter((x) => typeof x === 'string' && SAFE_ID.test(x)))].slice(0, SKILL_LIMITS.canvases);
  return { skill: { slug, title: title || prettySlug(slug), description, body, canvases }, errors };
}

// Ready-made skills the user can add in one click (then edit). Tool names are the agent's real tools.
export const SKILL_TEMPLATES = [
  {
    slug: 'pub-tiktok-30s',
    title: 'Pub TikTok 30 s (9:16)',
    description: 'Projet de pub verticale de 30 s pour un produit : canevas, plan en 6 scènes, nœuds vidéo 9:16 reliés aux photos du produit, coût vérifié avant tout lancement.',
    body: `# Pub TikTok 30 s (9:16)

Objectif : préparer sur le canevas une pub verticale de 30 s prête à générer, sans rien lancer sans mon accord.

1. Si aucun canevas n'est ouvert ou s'il s'agit d'un nouveau produit, crée un canevas « Pub – <produit> » (create_canvas).
2. Rassemble les photos du produit : pièces jointes du message, nœuds déjà présents (read_canvas), bibliothèque (search_library) ou mes dossiers (list_pc_folder puis import_pc_file). Un fichier = un nœud, avec un nom de mention : @Produit, @Logo, @Modele…
3. Écris dans un nœud texte « Plan de la pub » : accroche (0-3 s), problème, produit en action, bénéfices, preuve, appel à l'action avec le logo. 6 scènes de 5 s, en français.
4. Crée un nœud vidéo par scène, format 9:16, 5 s, avec un modèle qui accepte des images de référence (list_models). Prompt en français qui cite les références (@Produit…), le mouvement de caméra, la lumière et l'ambiance.
5. Relie les photos aux vidéos avec un rôle : identity pour le produit, style pour une ambiance, first_frame si une image doit ouvrir la scène.
6. Vérifie chaque scène avec estimate_video (gratuit) et donne-moi le coût total. Ne lance aucune génération sans mon accord.
7. Style : vrai tournage pro, fond simple, pas d'effet « IA », texte à l'écran court et lisible.`,
  },
  {
    slug: 'rendu-archi-photo',
    title: 'Rendu archi → photo réelle',
    description: 'Transforme des rendus 3D (SketchUp, D5, Lumion…) en photos d’architecture réalistes : un nœud image par rendu, même cadrage, coût annoncé avant génération.',
    body: `# Rendu archi → photo réelle

1. Prends les rendus joints au message ou sélectionnés sur le canevas ; sinon demande-moi lesquels, ou importe-les depuis le dossier que j'indique (import_pc_file).
2. Pour chaque rendu, crée un nœud image à côté (paramètre near), relié au rendu avec connect (le rendu devient @Image1), même format que le rendu (16:9, 4:3…), 2K.
3. Prompt : « Transforme @Image1 en photographie d'architecture photoréaliste. Garde exactement le même cadrage, la même architecture, les mêmes ouvertures et matériaux. Lumière naturelle réaliste, ombres douces, végétation et ciel crédibles, appareil plein format, objectif 24 mm, pas de personnes inventées, pas de texte. »
4. Ajoute à la fin du prompt l'ambiance demandée (matin, coucher de soleil, nuit éclairée, pluie…).
5. Annonce le coût total, puis lance les générations seulement si je dis oui (l'application me demande confirmation).
6. Quand c'est fini, regarde les résultats (look_at) : signale les déformations (fenêtres, verticales, toiture) et propose une correction.`,
  },
  {
    slug: 'serie-continuite',
    title: 'Série avec personnages récurrents',
    description: 'Épisodes vidéo avec les mêmes personnages et décors : fiches de continuité, mentions @, rôles des références, scène suivante enchaînée sur la dernière image.',
    body: `# Série avec personnages récurrents

1. Lis les fiches de continuité (list_continuity). Chaque personnage, décor ou voix a un nom de mention (@Rayane, @Salon, @VoixNana). S'il en manque une, propose de la créer (save_continuity_sheet) avec ses images.
2. Pour chaque scène : un nœud vidéo, prompt en français qui cite les mentions (« @Rayane entre dans @Salon… »), avec les dialogues et émotions que je donne.
3. Relie les références avec un rôle précis : identity (personnage), outfit (tenue), set (décor), voice (voix), previous (scène précédente), first_frame (image d'ouverture).
4. Respecte les limites réelles du modèle (list_models) : nombre d'images, de vidéos et d'audios de référence, durées. Vérifie avec estimate_video avant toute génération.
5. Pour enchaîner deux scènes : quand une scène est terminée, utilise continue_scene pour partir de sa dernière image.
6. Ne promets jamais une ressemblance parfaite ; signale les incohérences (vêtements, décor, lumière) entre les scènes.
7. Ne lance aucune génération sans mon accord.`,
  },
];
