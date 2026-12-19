// In-app agent chat (right panel, available on every page). The agent runs on the local server with the
// user's own models; its canvas actions are executed here, by the open editor, through the bridge.
// Skills: "/nom" in a message (autocomplete on "/"), or pinned to the open canvas. Attachments: paperclip,
// drag and drop, or paste (images, videos, audios, PDF, Word, text files).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, X, Send, Square, Plus, History, Trash2, Wrench, CheckCircle2, XCircle, Loader2, Sparkles, FolderOpen, Coins, ChevronDown, Pencil, ScrollText, Paperclip, Pin, Image as ImageIcon, Film, Music, FileText, FileType2, AlertTriangle } from 'lucide-react';
import { API, streamPost } from '../api.js';
import { useApp, setState, toast, confirmDialog, prefs } from '../store.js';
import { go } from '../router.js';
import { Popover } from '../ui.jsx';
import { cx, fmtNum, relTime, fmtBytes } from '../util.js';
import { openCanvas, waitForCanvas, onCanvasChange } from './bridge.js';
import { checkSkill, findSkillTags, slugify, splitSkillTags } from '../shared/skills.js';
import SkillsManager, { SkillPreview } from './SkillsManager.jsx';
import { ATTACH_ACCEPT, attachKind, prepareAttachment } from './attach.js';

const TOOL_FR = {
  read_canvas: 'Lecture du canevas', add_node: 'Nouveau nœud', update_node: 'Modification d’un nœud', connect: 'Nouveau lien', disconnect: 'Lien supprimé', delete_nodes: 'Suppression', generate: 'Génération', continue_scene: 'Scène suivante', focus_node: 'Centrer', open_canvas: 'Ouverture d’un canevas', create_canvas: 'Nouveau canevas',
  list_canvases: 'Liste des canevas', list_models: 'Modèles', estimate_video: 'Aperçu gratuit', get_jobs: 'Suivi des générations', wait_jobs: 'Attente des générations', get_balances: 'Soldes', search_library: 'Bibliothèque', look_at: 'Regarde une image', video_tool: 'Outil vidéo', list_continuity: 'Fiches de continuité', save_continuity_sheet: 'Fiche de continuité', list_pc_folder: 'Dossier du PC', read_pc_text_file: 'Lecture d’un fichier', import_pc_file: 'Import depuis le PC',
  list_skills: 'Skills', use_skill: 'Skill activé', save_skill: 'Enregistrement d’un skill',
};
const SUGGESTIONS = [
  'Lis le canevas et propose 4 plans pour une pub de 30 s sur ce produit.',
  'Importe les 3 dernières photos de mon dossier Images et crée un nœud pour chacune.',
  'Prépare la scène de Noël : Rayane, Anaëlle, Gad et Nana dans le salon, vidéo 16:9, sans lancer la génération.',
  'Combien coûterait un film de 60 s avec Wan 4 chez Guagu, et quel est mon solde ?',
];
const KIND_ICON = { image: ImageIcon, video: Film, audio: Music, pdf: FileType2, docx: FileText, text: FileText };
const MAX_ATTS = 10;
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const argsLine = (name, a = {}) => {
  if (name === 'add_node') return `${a.type || ''} ${a.title ? `« ${a.title} »` : ''}${a.assetId ? ' (fichier)' : ''}`.trim();
  if (name === 'connect') return `${a.role ? `rôle ${a.role}` : ''}`;
  if (['import_pc_file', 'read_pc_text_file', 'list_pc_folder'].includes(name)) return a.path || 'dossiers autorisés';
  if (name === 'list_models') return a.kind || '';
  if (name === 'search_library' || name === 'list_skills') return a.query || '';
  if (name === 'video_tool') return a.op || '';
  if (name === 'use_skill' || name === 'save_skill') return a.name ? `/${String(a.name).replace(/^\//, '')}` : '';
  return '';
};

// Light rendering of the model's text: paragraphs, lists, **bold**, `code` (no HTML injection).
function Rich({ text }) {
  const inline = (s, k) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <b key={`${k}-${i}`}>{p.slice(2, -2)}</b> : p.startsWith('`') && p.endsWith('`') ? <code key={`${k}-${i}`}>{p.slice(1, -1)}</code> : p));
  const blocks = []; let list = null;
  String(text || '').split('\n').forEach((line, i) => {
    const m = line.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (m) { if (!list) { list = []; blocks.push({ list }); } list.push(inline(m[1], i)); return; }
    list = null;
    if (line.trim()) blocks.push({ p: inline(line, i) }); else blocks.push({ br: true });
  });
  return <>{blocks.map((b, i) => (b.list ? <ul key={i}>{b.list.map((x, j) => <li key={j}>{x}</li>)}</ul> : b.p ? <p key={i}>{b.p}</p> : null))}</>;
}
// User text with the known /skill tags highlighted.
function UserText({ text, known }) {
  return <>{splitSkillTags(text, known).map((p, i) => (p.slug ? <span key={i} className="agent-skill-tag">{p.text}</span> : p.text))}</>;
}
function attMeta(v) {
  if (!v) return '';
  if (v.kind === 'pdf') return `${v.pages ? `${v.pages} page${v.pages > 1 ? 's' : ''}` : 'PDF'}${v.pageImages ? ` · ${v.pageImages} en images` : ''}${v.chars != null ? ` · ${fmtNum(v.chars)} car.` : ''}`;
  if (v.kind === 'text' || v.kind === 'docx') return `${fmtNum(v.chars || 0)} caractères`;
  if (v.duration) return `${Math.round(v.duration * 10) / 10} s`;
  return v.size ? fmtBytes(v.size) : '';
}
function AttChip({ a, onRemove }) {
  const v = a.view || a; const Icon = KIND_ICON[a.kind || v.kind] || FileText;
  return (
    <div className={cx('agent-att', a.status === 'error' && 'bad', a.status === 'work' && 'work')} title={a.error || v.name}>
      {v.thumb ? <img src={v.thumb} alt="" /> : <span className="agent-att-ico"><Icon size={14} /></span>}
      <div className="grow"><div className="agent-att-name">{v.name}</div><div className="agent-att-meta">{a.status === 'work' ? <><Loader2 size={10} className="spin" /> {a.progress || 'Préparation…'}</> : a.status === 'error' ? a.error : attMeta(v)}</div></div>
      {onRemove && <button type="button" className="icon-btn small" onClick={onRemove} aria-label="Retirer"><X size={12} /></button>}
    </div>
  );
}

// Stored conversation (OpenAI messages) -> display items.
function toItems(messages = []) {
  const items = []; const byCall = new Map();
  for (const m of messages) {
    if (m.role === 'user' && !m.ui?.fromTool) items.push({ kind: 'user', text: typeof m.content === 'string' ? m.content : '', atts: (m.attachments || []).map((t) => ({ ...t, pageImages: t.pageAssets?.length || 0 })) });
    else if (m.role === 'assistant') {
      if (m.content) items.push({ kind: 'assistant', text: m.content });
      for (const tc of m.tool_calls || []) { let a = {}; try { a = JSON.parse(tc.function?.arguments || '{}'); } catch { /* raw */ } const it = { kind: 'tool', id: tc.id, name: tc.function?.name, args: a, state: 'done' }; byCall.set(tc.id, it); items.push(it); }
    } else if (m.role === 'tool') {
      const it = byCall.get(m.tool_call_id);
      if (it) { let r = null; try { r = JSON.parse(m.content); } catch { /* text */ } it.ok = !r?.error; it.summary = r?.error || r?.summary || ''; }
    }
  }
  return items;
}

export default function AgentPanel() {
  const open = useApp('agentOpen');
  const catalog = useApp('catalog');
  const [info, setInfo] = useState(null);
  const [modelId, setModelId] = useState(prefs.get('agent.model', null));
  const [convs, setConvs] = useState([]);
  const [convId, setConvId] = useState(null);
  const [items, setItems] = useState([]);
  const [text, setText] = useState('');
  const [run, setRun] = useState(null); // { runId, ctrl }
  const [usage, setUsage] = useState(null);
  const [histOpen, setHistOpen] = useState(false); const histBtn = useRef(null);
  const [modelOpen, setModelOpen] = useState(false); const modelBtn = useRef(null);
  const [skills, setSkills] = useState([]); const skillsRef = useRef([]); skillsRef.current = skills;
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [tagged, setTagged] = useState([]); // skills tagged in this conversation (kept until removed)
  const [ac, setAc] = useState(null); // "/" autocomplete: { start, end, query, index }
  const [atts, setAtts] = useState([]); const attsRef = useRef([]); attsRef.current = atts;
  const [drag, setDrag] = useState(false);
  const [, setTick] = useState(0);
  const scroller = useRef(null); const ta = useRef(null);
  useEffect(() => onCanvasChange(() => setTick((t) => t + 1)), []);
  useEffect(() => { if (open && !info) API.agentInfo().then(setInfo).catch(() => setInfo({ models: [], roots: [] })); }, [open, info, catalog]);
  const loadConvs = useCallback(() => API.agentConversations().then(setConvs).catch(() => {}), []);
  const loadSkills = useCallback(() => API.skills().then((r) => setSkills(r.skills || [])).catch(() => {}), []);
  useEffect(() => { if (open) { loadConvs(); loadSkills(); } }, [open, loadConvs, loadSkills]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [items]);
  const models = info?.models || [];
  const model = models.find((m) => m.id === modelId) || models.find((m) => m.id === info?.defaultModel) || models[0] || null;
  const canvas = openCanvas();
  const known = useMemo(() => new Set(skills.filter((k) => !k.error).map((k) => k.slug)), [skills]);
  const titleOf = (slug) => skills.find((k) => k.slug === slug)?.title || slug;
  const pinned = canvas ? skills.filter((k) => !k.error && k.canvases.includes(canvas.canvasId) && !tagged.includes(k.slug)) : [];
  const inText = useMemo(() => findSkillTags(text, known).filter((s) => !tagged.includes(s)), [text, known, tagged]);
  const acList = useMemo(() => {
    if (!ac) return [];
    const q = fold(ac.query);
    return skills.filter((k) => !k.error && (!q || k.slug.includes(q) || fold(k.title).includes(q))).slice(0, 8);
  }, [ac, skills]);

  const patchLast = (fn) => setItems((list) => { const out = [...list]; for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === 'assistant' && out[i].live) { out[i] = fn(out[i]); return out; } return [...out, fn({ kind: 'assistant', text: '', live: true })]; });

  // The agent proposes a skill: shown to the user, saved only if they confirm.
  async function agentSaveSkill(a) {
    const slug = slugify(a.name || a.title || '');
    const cur = skillsRef.current.find((k) => k.slug === slug);
    const c = openCanvas();
    const canvases = new Set(cur?.canvases || []);
    if (a.linkToCanvas && c?.canvasId) canvases.add(c.canvasId);
    const { skill, errors } = checkSkill({ slug, title: a.title, description: a.description, body: a.instructions, canvases: [...canvases] });
    if (errors.length) return { error: errors.join(' ') };
    const ok = await confirmDialog({ title: cur ? `Remplacer le skill /${slug} ?` : `Enregistrer le skill /${slug} ?`, message: <SkillPreview skill={skill} replacing={!!cur} canvasName={a.linkToCanvas && c ? c.name() : null} />, confirmLabel: cur ? 'Remplacer' : 'Enregistrer', initialFocus: 'cancel' });
    if (!ok) return { cancelled: true, summary: 'Refusé par l’utilisateur : skill non enregistré.' };
    const saved = cur ? await API.updateSkill(slug, skill) : await API.createSkill(skill);
    loadSkills();
    return { ok: true, slug: saved.slug, summary: `Skill /${saved.slug} ${cur ? 'remplacé' : 'enregistré'}` };
  }

  // Canvas tools are run here (the editor is the only writer of the canvas); navigation and skills too.
  async function runClientTool(runId, ev) {
    let result;
    try {
      if (ev.name === 'open_canvas' || ev.name === 'create_canvas') {
        let id = ev.args.canvasId;
        if (ev.name === 'create_canvas') { const c = await API.createCanvas({ name: String(ev.args.name || 'Canevas de l’agent').slice(0, 80) }); id = c.id; }
        go(`/canvas/${id}`);
        const c = await waitForCanvas(id);
        result = c ? { canvasId: id, name: c.name(), summary: `Canevas « ${c.name()} » ouvert` } : { error: 'Le canevas ne s’est pas ouvert.' };
      } else if (ev.name === 'save_skill') {
        result = await agentSaveSkill(ev.args || {});
      } else {
        const c = openCanvas();
        const h = c?.handlers?.[ev.name];
        if (!h) result = { error: 'Aucun canevas ouvert : utilise open_canvas ou create_canvas.' };
        else result = await h(ev.args || {});
      }
    } catch (e) { result = { error: e.message || String(e) }; }
    try { await API.agentToolResult(runId, ev.id, result); } catch { /* run already stopped */ }
  }

  // ---- attachments
  function addFiles(files) {
    let room = MAX_ATTS - attsRef.current.length;
    for (const file of files) {
      const kind = attachKind(file);
      if (!kind) { toast(`« ${file.name} » : type non pris en charge (images, vidéos, audios, PDF, Word .docx, fichiers texte).`, 'error'); continue; }
      if (room <= 0) { toast(`${MAX_ATTS} pièces jointes au maximum par message.`, 'error'); break; }
      room--;
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const set = (p) => setAtts((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
      setAtts((l) => [...l, { id, kind, name: file.name, status: 'work', progress: '' }]);
      prepareAttachment(file, { canvasId: openCanvas()?.canvasId, onProgress: (progress) => set({ progress }) })
        .then((r) => set({ status: 'ready', payload: r.payload, view: r.view }))
        .catch((e) => set({ status: 'error', error: e.message || String(e) }));
    }
  }
  const working = atts.some((a) => a.status === 'work');
  const ready = atts.filter((a) => a.status === 'ready');

  const sendingNow = useRef(false);
  async function send(msg) {
    const message = (msg ?? text).trim();
    if ((!message && !ready.length) || run || sendingNow.current) return;
    if (working) { toast('Attends la fin de la préparation des pièces jointes.', 'info'); return; }
    if (!model) { toast('Aucun modèle de chat disponible : vérifie la clé texte GoodAPI dans Paramètres.', 'error'); return; }
    const sentAtts = msg === undefined ? ready : [];
    const keepText = text; const keepAtts = atts;
    if (msg === undefined) { setText(''); setAtts([]); }
    setAc(null);
    setItems((l) => [...l, { kind: 'user', text: message || (sentAtts.length > 1 ? 'Voici des fichiers.' : 'Voici un fichier.'), atts: sentAtts.map((a) => a.view) }]);
    setUsage(null);
    const ctrl = new AbortController();
    const state = { runId: null };
    sendingNow.current = true;
    setRun({ ctrl });
    const c = openCanvas();
    try {
      await streamPost('/api/agent/runs', { conversationId: convId, message, modelId: model.id, canvasId: c?.canvasId, canvasName: c?.name?.(), selection: c?.selection?.() || [], attachments: sentAtts.map((a) => a.payload) }, (name, d) => {
        if (name === 'start') { state.runId = d.runId; setConvId(d.conversationId); setRun({ ctrl, runId: d.runId }); setTagged((d.skills || []).filter((k) => k.why === 'tag').map((k) => k.slug)); }
        else if (name === 'skills') setTagged((d.skills || []).filter((k) => k.why === 'tag').map((k) => k.slug));
        else if (name === 'delta') patchLast((it) => ({ ...it, text: it.text + d.text }));
        else if (name === 'assistant_end') setItems((l) => l.map((it) => (it.live ? { ...it, live: false } : it)).filter((it) => it.kind !== 'assistant' || it.text.trim()));
        else if (name === 'tool') setItems((l) => [...l, { kind: 'tool', id: d.id, name: d.name, args: d.args, state: 'run' }]);
        else if (name === 'client_tool') runClientTool(d.runId, d);
        else if (name === 'tool_result') setItems((l) => l.map((it) => (it.kind === 'tool' && it.id === d.id ? { ...it, state: 'done', ok: d.ok, summary: d.summary } : it)));
        else if (name === 'usage') setUsage(d);
        else if (name === 'error') setItems((l) => [...l, { kind: 'error', text: d.message }]);
      }, ctrl.signal);
    } catch (e) {
      if (!ctrl.signal.aborted) setItems((l) => [...l, { kind: 'error', text: e.message }]);
      if (!state.runId && msg === undefined) { setText(keepText); setAtts(keepAtts); } // refused before starting: nothing is lost
    } finally {
      sendingNow.current = false;
      setRun(null);
      setItems((l) => l.map((it) => (it.live ? { ...it, live: false } : it.kind === 'tool' && it.state === 'run' ? { ...it, state: 'done', ok: false, summary: 'interrompu' } : it)));
      loadConvs();
    }
  }
  const stop = () => { if (run?.runId) API.stopAgent(run.runId).catch(() => {}); run?.ctrl.abort(); };
  const openConv = async (id) => {
    setHistOpen(false);
    try {
      const c = await API.agentConversation(id);
      setConvId(id); setItems(toItems(c.messages)); setUsage(c.cost ? { total: c.cost } : null); setTagged(c.skills || []);
      if (c.modelId && models.some((m) => m.id === c.modelId)) setModelId(c.modelId);
    } catch (e) { toast(e.message, 'error'); }
  };
  const newConv = () => { if (run) return; setConvId(null); setItems([]); setUsage(null); setTagged([]); setTimeout(() => ta.current?.focus(), 50); };
  const delConv = async (id) => {
    if (!(await confirmDialog({ title: 'Supprimer la conversation', message: 'Cette conversation sera effacée (les nœuds et fichiers créés restent).', confirmLabel: 'Supprimer', danger: true }))) return;
    await API.deleteAgentConversation(id).catch(() => {}); if (id === convId) newConv(); loadConvs();
  };
  const renameConv = async (c) => { const t = window.prompt('Nouveau titre', c.title); if (t && t.trim()) { await API.renameAgentConversation(c.id, t).catch(() => {}); loadConvs(); } };
  const untag = async (slug) => {
    const next = tagged.filter((s) => s !== slug); setTagged(next);
    if (convId) await API.patchAgentConversation(convId, { skills: next }).catch((e) => toast(e.message, 'error'));
  };
  const insertSkillTag = (slug) => {
    setSkillsOpen(false);
    setText((t) => (findSkillTags(t, [slug]).length ? t : `/${slug} ${t}`));
    setTimeout(() => { const el = ta.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 60);
  };

  // ---- "/" autocomplete
  const detectAc = (el) => {
    const pos = el.selectionStart ?? 0; const m = el.value.slice(0, pos).match(/(^|[\s(«"'])\/([a-z0-9-]*)$/i);
    setAc(m && skillsRef.current.length ? { start: pos - m[2].length - 1, end: pos, query: m[2], index: 0 } : null);
  };
  const pickAc = (k) => {
    const next = `${text.slice(0, ac.start)}/${k.slug} ${text.slice(ac.end)}`; const p = ac.start + k.slug.length + 2;
    setText(next); setAc(null);
    requestAnimationFrame(() => { ta.current?.focus(); ta.current?.setSelectionRange(p, p); });
  };

  if (!open) return null;
  const sel = canvas?.selection?.() || [];
  const activeChips = [...tagged.map((slug) => ({ slug, title: titleOf(slug), why: 'tag' })), ...pinned.map((k) => ({ slug: k.slug, title: k.title, why: 'projet' }))];
  return (
    <aside className={cx('agent-panel', drag && 'drag')} onKeyDown={(e) => e.stopPropagation()}
      onDragOver={(e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!drag) setDrag(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
      onDrop={(e) => { setDrag(false); if (!e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); if (run) { toast('Attends la fin de la réponse de l’agent.', 'info'); return; } addFiles([...e.dataTransfer.files]); }}>
      <div className="agent-head">
        <Bot size={18} /><b>Agent</b>
        <button ref={modelBtn} type="button" className="agent-model" onClick={() => setModelOpen((o) => !o)} disabled={!!run} title="Modèle utilisé par l’agent">{model ? model.label : 'Aucun modèle'}<ChevronDown size={13} /></button>
        <div className="grow" />
        <button type="button" className="icon-btn small" onClick={() => setSkillsOpen(true)} aria-label="Skills" title="Skills : tes procédures réutilisables (/nom)"><ScrollText size={16} /></button>
        <button ref={histBtn} type="button" className="icon-btn small" onClick={() => setHistOpen((o) => !o)} aria-label="Conversations" title="Conversations"><History size={16} /></button>
        <button type="button" className="icon-btn small" onClick={newConv} aria-label="Nouvelle conversation" title="Nouvelle conversation" disabled={!!run}><Plus size={16} /></button>
        <button type="button" className="icon-btn small" onClick={() => setState({ agentOpen: false })} aria-label="Fermer" title="Fermer (A)"><X size={16} /></button>
      </div>
      <Popover open={modelOpen} onClose={() => setModelOpen(false)} anchor={modelBtn} placement="bottom" className="menu agent-models">
        <div className="menu-title">Modèle de l’agent (jeton texte GoodAPI)</div>
        {models.map((m) => (
          <button key={m.id} type="button" className={cx('menu-item', m.id === model?.id && 'on')} onClick={() => { setModelId(m.id); prefs.set('agent.model', m.id); setModelOpen(false); }}>
            <span>{m.label}</span><i className={cx('muted tiny', m.ratio > 5 && 'warn-text')} title={m.ratio ? `Prix par token chez GoodAPI : ×${fmtNum(m.ratio)} (GPT‑5.6 Terra = ×1)` : undefined}>{m.ratio === 0 ? 'gratuit' : m.ratio ? `×${fmtNum(m.ratio)}` : m.provider}{m.tools ? '' : ' · outils ?'}</i>
          </button>
        ))}
        <div className="mm-note">Facturé au token par GoodAPI (sauf Démo). ×1 = prix de GPT‑5.6 Terra, le plus économique ; ×37,5 = environ 37 fois plus cher par token (Claude 5.5, GPT‑6.1 à 6.3). DeepSeek demande un jeton GoodAPI du groupe « deepseek ».</div>
      </Popover>
      <Popover open={histOpen} onClose={() => setHistOpen(false)} anchor={histBtn} placement="bottom" className="menu agent-hist">
        <div className="menu-title">Conversations</div>
        {!convs.length && <div className="muted tiny pad12">Aucune conversation.</div>}
        <div className="agent-hist-list nowheel">
          {convs.map((c) => (
            <div key={c.id} className={cx('agent-hist-item', c.id === convId && 'on')} onClick={() => openConv(c.id)}>
              <div className="grow"><b>{c.title}</b><div className="muted tiny">{relTime(c.updatedAt)} · {c.messages} message{c.messages > 1 ? 's' : ''}{c.cost ? ` · ${fmtNum(c.cost)} cr` : ''}</div></div>
              <button type="button" className="icon-btn small" onClick={(e) => { e.stopPropagation(); renameConv(c); }} aria-label="Renommer"><Pencil size={13} /></button>
              <button type="button" className="icon-btn small" onClick={(e) => { e.stopPropagation(); delConv(c.id); }} aria-label="Supprimer"><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      </Popover>
      <div className="agent-ctx">
        {canvas ? <span>Canevas : <b>{canvas.name()}</b>{sel.length ? ` · ${sel.length} nœud${sel.length > 1 ? 's' : ''} sélectionné${sel.length > 1 ? 's' : ''}` : ''}</span> : <span className="muted">Aucun canevas ouvert — l’agent peut en ouvrir ou en créer un.</span>}
        {usage && <span className="agent-cost" title="Crédits GoodAPI consommés par le chat (mesurés sur le jeton texte)"><Coins size={12} />{usage.credits != null ? `${fmtNum(usage.credits)} cr · ` : ''}total {fmtNum(usage.total || 0)} cr</span>}
      </div>
      {activeChips.length > 0 && (
        <div className="agent-skills-on">
          <span className="muted">Skills actifs :</span>
          {activeChips.map((k) => (
            <span key={k.slug} className={cx('agent-skill-chip', k.why)} title={k.why === 'projet' ? `${k.title} — épinglé à ce canevas (Skills pour le retirer)` : `${k.title} — actif dans cette conversation`}>
              {k.why === 'projet' && <Pin size={10} />}/{k.slug}
              {k.why === 'tag' && <button type="button" onClick={() => untag(k.slug)} disabled={!!run} aria-label={`Désactiver /${k.slug}`}><X size={10} /></button>}
            </span>
          ))}
        </div>
      )}
      <div className="agent-msgs nowheel" ref={scroller}>
        {!items.length && (
          <div className="agent-empty">
            <Sparkles size={22} />
            <p>Demande-moi de créer des nœuds, préparer des scènes, importer tes fichiers, lancer des générations (tu confirmes toujours) ou calculer des coûts.</p>
            {SUGGESTIONS.map((s) => <button key={s} type="button" className="agent-sugg" onClick={() => send(s)}>{s}</button>)}
            <p className="muted tiny"><ScrollText size={12} /> Tape <b>/</b> pour utiliser un skill{skills.length ? ` (${skills.length})` : ''} · <Paperclip size={12} /> joins ou glisse des images, vidéos, audios, PDF, Word ou textes.</p>
            <p className="muted tiny"><FolderOpen size={12} /> Dossiers du PC accessibles (lecture seule) : {(info?.roots || []).map((r) => r.split(/[\\/]/).pop()).join(', ') || '—'} · modifiables dans Paramètres → Agent.</p>
          </div>
        )}
        {items.map((it, i) => {
          if (it.kind === 'user') return <div key={i} className="agent-msg user"><UserText text={it.text} known={known} />{it.atts?.length > 0 && <div className="agent-msg-atts">{it.atts.map((v, j) => <AttChip key={j} a={{ ...v, view: v, status: 'ready' }} />)}</div>}</div>;
          if (it.kind === 'assistant') return <div key={i} className={cx('agent-msg bot', it.live && 'live')}><Rich text={it.text} />{it.live && !it.text && <Loader2 size={14} className="spin" />}</div>;
          if (it.kind === 'error') return <div key={i} className="agent-msg err"><XCircle size={14} />{it.text}</div>;
          return (
            <div key={i} className={cx('agent-tool', it.state === 'run' ? 'run' : it.ok ? 'ok' : 'ko')} title={JSON.stringify(it.args || {}, null, 1).slice(0, 800)}>
              {it.state === 'run' ? <Loader2 size={12} className="spin" /> : it.ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
              <Wrench size={11} /><b>{TOOL_FR[it.name] || it.name}</b><span className="muted">{argsLine(it.name, it.args)}</span>
              {it.summary && <span className="agent-tool-sum">{it.summary}</span>}
            </div>
          );
        })}
        {run && !items.some((it) => it.live) && <div className="agent-msg bot live"><Loader2 size={14} className="spin" /> réflexion…</div>}
      </div>
      {drag && <div className="agent-drop"><Paperclip size={22} />Dépose tes fichiers : images, vidéos, audios, PDF, Word, textes</div>}
      <form className="agent-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {atts.length > 0 && <div className="agent-atts">{atts.map((a) => <AttChip key={a.id} a={a} onRemove={() => setAtts((l) => l.filter((x) => x.id !== a.id))} />)}</div>}
        {inText.length > 0 && <div className="agent-intext"><ScrollText size={11} />{inText.map((s) => <span key={s}><b>/{s}</b> {titleOf(s)}</span>)}</div>}
        {ac && acList.length > 0 && (
          <div className="agent-ac nowheel">
            {acList.map((k, i) => (
              <button type="button" key={k.slug} className={cx('agent-ac-opt', i === ac.index && 'on')} onMouseDown={(e) => { e.preventDefault(); pickAc(k); }}>
                <b>/{k.slug}</b><span>{k.title}</span>{canvas && k.canvases.includes(canvas.canvasId) && <Pin size={10} />}
              </button>
            ))}
          </div>
        )}
        <div className="agent-input-row">
          <button type="button" className="icon-btn small agent-clip" onClick={() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = ATTACH_ACCEPT; i.onchange = () => { if (i.files?.length) addFiles([...i.files]); }; i.click(); }} disabled={!!run} aria-label="Joindre des fichiers" title="Joindre des fichiers (images, vidéos, audios, PDF, Word, textes)"><Paperclip size={16} /></button>
          <textarea ref={ta} rows={3} value={text} placeholder={run ? 'L’agent travaille…' : 'Écris ta demande — / pour un skill, Entrée pour envoyer, Maj+Entrée = ligne'} disabled={!!run} spellCheck={false}
            onChange={(e) => { setText(e.target.value); detectAc(e.target); }}
            onClick={(e) => detectAc(e.currentTarget)}
            onBlur={() => setTimeout(() => setAc(null), 150)}
            onPaste={(e) => { const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); addFiles(files); } }}
            onKeyDown={(e) => {
              if (ac && acList.length) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setAc({ ...ac, index: (ac.index + 1) % acList.length }); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setAc({ ...ac, index: (ac.index - 1 + acList.length) % acList.length }); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAc(acList[ac.index] || acList[0]); return; }
                if (e.key === 'Escape') { e.preventDefault(); setAc(null); return; }
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
              if (e.key === 'Escape') e.currentTarget.blur();
            }} />
          {run ? <button type="button" className="send-btn stop" onClick={stop} aria-label="Arrêter" title="Arrêter l’agent"><Square size={15} /></button>
            : <button type="submit" className="send-btn" disabled={(!text.trim() && !ready.length) || working} aria-label="Envoyer" title={working ? 'Préparation des pièces jointes…' : 'Envoyer'}>{working ? <Loader2 size={16} className="spin" /> : <Send size={16} />}</button>}
        </div>
        {atts.some((a) => a.status === 'error') && <div className="agent-att-warn"><AlertTriangle size={11} /> Les fichiers en erreur ne seront pas envoyés.</div>}
      </form>
      <SkillsManager open={skillsOpen} onClose={() => setSkillsOpen(false)} skills={skills} reload={loadSkills} canvas={canvas} onUse={insertSkillTag} />
    </aside>
  );
}
