// Presets board (right panel of the canvas): built-in image (40) and video (21) presets + « Mes préréglages ».
// A click applies the preset to the selection (Editor.applyPreset). The ⋯ menu sets an example (image, or a
// video played on hover), copies a built-in preset into « Mes préréglages » to customise it, or edits mine.
import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Search, Plus, MoreHorizontal, Bookmark, ImagePlus, Image as ImageIcon, RotateCcw, Copy, Pencil, Trash2, WandSparkles, ClipboardCopy, Video } from 'lucide-react';
import { API } from '../api.js';
import { toast, confirmDialog, getState } from '../store.js';
import { Menu, Modal, Segmented, Spinner, useEscape } from '../ui.jsx';
import { cx } from '../util.js';
import { IMAGE_PRESETS, PRESET_CATEGORIES, VIDEO_PRESETS, VIDEO_PRESET_CATEGORIES, placeText } from '../presets.js';

const RATIOS = [['same', 'Format de l’image de départ'], ['1:1', '1:1 carré'], ['16:9', '16:9 paysage'], ['9:16', '9:16 vertical'], ['4:3', '4:3'], ['3:4', '3:4'], ['3:2', '3:2'], ['2:3', '2:3']];
const BUILTIN = { image: IMAGE_PRESETS, video: VIDEO_PRESETS };
const CATEGORIES = { image: PRESET_CATEGORIES, video: VIDEO_PRESET_CATEGORIES };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // accents ignored in search

function pickFile(accept) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => resolve(i.files?.[0] || null);
    i.click();
  });
}
// Example for a preset card: an image, or (video presets) a short video.
async function uploadExample(kind) {
  const f = await pickFile(kind === 'video' ? 'image/*,video/*' : 'image/*');
  if (!f) return null;
  const a = await API.upload(f, {});
  if (a.kind !== 'image' && a.kind !== 'video') throw new Error('Choisis une image ou une vidéo.');
  return a;
}

function CoverMedia({ url, kind }) {
  if (kind === 'video') {
    return <span className="preset-cover"><video src={`${url}#t=0.1`} muted loop playsInline preload="metadata" onMouseEnter={(e) => e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.pause()} /></span>;
  }
  return <span className="preset-cover"><img src={url} alt="" loading="lazy" draggable={false} /></span>;
}

function PresetCard({ label, desc, Icon, motion, cover, coverKind, onClick, onMore }) {
  return (
    <div className={cx('preset-card', cover && 'has-cover')} role="button" tabIndex={0} title={desc} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter') onClick(); }}>
      {cover ? <CoverMedia url={cover} kind={coverKind} /> : <Icon className={cx('preset-ico', motion && 'motion')} size={40} strokeWidth={1.35} />}
      <span className="preset-name">{label}</span>
      {onMore && <button type="button" className="preset-more" onClick={(e) => { e.stopPropagation(); onMore(e); }} aria-label="Options du préréglage"><MoreHorizontal size={14} /></button>}
    </div>
  );
}

// draft: { id?, kind, name, prompt, ratio, seconds?, imageAssetId?, imageUrl?, imageKind? }; selectedMedia: { assetId, url, kind, title } | null
export function PresetForm({ draft, onClose, onSaved, selectedMedia }) {
  const [v, setV] = useState(draft);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setV(draft); }, [draft]);
  if (!draft || !v) return null;
  const video = v.kind === 'video';
  const set = (p) => setV((x) => ({ ...x, ...p }));
  async function save() {
    if (!v.name?.trim()) { toast('Donne un nom au préréglage.', 'info'); return; }
    if (!v.prompt?.trim()) { toast('Écris le prompt du préréglage.', 'info'); return; }
    setBusy(true);
    try {
      const body = { name: v.name, prompt: v.prompt, ratio: v.ratio || 'same', kind: video ? 'video' : 'image', imageAssetId: v.imageAssetId || null, ...(video ? { seconds: Number(v.seconds) || null } : {}) };
      const r = v.id ? await API.updatePreset(v.id, body) : await API.createPreset(body);
      toast(v.id ? 'Préréglage modifié' : 'Préréglage ajouté à « Mes préréglages »', 'success');
      onSaved?.(r);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const canUseSelection = selectedMedia && (video || selectedMedia.kind === 'image');
  return (
    <Modal open onClose={onClose} title={`${v.id ? 'Modifier le préréglage' : 'Nouveau préréglage'} ${video ? 'vidéo' : 'image'}`} subtitle={video ? 'Écris @Image1 pour l’image de départ, puis décris le mouvement de caméra.' : 'Écris @Image1 là où l’image de départ doit être utilisée.'} width={620}>
      <div className="preset-form">
        <label className="field"><span>Nom</span><input className="input wide" value={v.name || ''} maxLength={60} placeholder={video ? 'Ex. Travelling lent vers l’entrée' : 'Ex. Façade au crépuscule'} onChange={(e) => set({ name: e.target.value })} autoFocus /></label>
        <label className="field"><span>Prompt</span><textarea className="input wide" rows={7} value={v.prompt || ''} placeholder={video ? 'Ex. Start exactly on the frame of @Image1. The camera moves slowly…' : 'Ex. Show the building of @Image1 at dusk with warm lights…'} onChange={(e) => set({ prompt: e.target.value })} /></label>
        <div className="row gap12 wrap">
          <label className="field grow"><span>Format</span>
            <select className="select" value={v.ratio || 'same'} onChange={(e) => set({ ratio: e.target.value })}>{RATIOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          {video && <label className="field"><span>Durée (s)</span><input className="input num" type="number" min={2} max={30} value={v.seconds ?? 5} onChange={(e) => set({ seconds: e.target.value })} /></label>}
          <div className="field"><span>Exemple (vignette)</span>
            <div className="row gap8">
              <div className="pf-thumb">{v.imageUrl ? (v.imageKind === 'video' ? <video src={`${v.imageUrl}#t=0.1`} muted preload="metadata" /> : <img src={v.imageUrl} alt="" />) : (video ? <Video size={20} /> : <ImageIcon size={20} />)}</div>
              <button type="button" className="btn ghost small" onClick={async () => { try { const a = await uploadExample(v.kind); if (a) set({ imageAssetId: a.id, imageUrl: a.thumbUrl || a.url, imageKind: a.kind }); } catch (e) { toast(e.message, 'error'); } }}><ImagePlus size={14} />Importer</button>
              {canUseSelection && <button type="button" className="btn ghost small" onClick={() => set({ imageAssetId: selectedMedia.assetId, imageUrl: selectedMedia.url, imageKind: selectedMedia.kind })} title={`Utiliser « ${selectedMedia.title} »`}>{selectedMedia.kind === 'video' ? <Video size={14} /> : <ImageIcon size={14} />}Sélection</button>}
              {v.imageAssetId && <button type="button" className="icon-btn small" onClick={() => set({ imageAssetId: null, imageUrl: null, imageKind: null })} aria-label="Retirer l’exemple" title="Retirer l’exemple"><X size={14} /></button>}
            </div>
          </div>
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? <Spinner size={14} /> : null}Enregistrer</button>
        </div>
      </div>
    </Modal>
  );
}

// kind: 'image' | 'video'; target: { text } — what a click will do with the current selection.
export default function PresetPanel({ kind, onKind, onClose, onApply, onEdit, target, selectedMedia, version }) {
  const [tab, setTab] = useState('builtin');
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [menu, setMenu] = useState(null);
  const [reload, setReload] = useState(0);
  const box = useRef(null);
  useEscape(true, onClose, { passEditable: true, box }); // Escape in the composer or a rename stays with that field
  useEffect(() => { API.presets().then(setData).catch((e) => { setData({ custom: [], covers: {} }); toast(e.message, 'error'); }); }, [version, reload]);
  useEffect(() => { setCat('all'); }, [kind]);
  const refresh = () => setReload((x) => x + 1);

  const builtinAll = BUILTIN[kind];
  const custom = (data?.custom || []).filter((p) => (p.kind || 'image') === kind);
  const covers = data?.covers || {};
  const builtins = useMemo(() => {
    const s = norm(q);
    return builtinAll.filter((p) => (cat === 'all' || p.cat === cat) && (!s || norm(`${p.label} ${p.en} ${p.desc}`).includes(s)));
  }, [builtinAll, cat, q]);
  const mine = custom.filter((p) => !q || norm(`${p.name} ${p.prompt}`).includes(norm(q)));
  // An example must suit the preset: images for image presets, images or videos for video presets.
  const usable = selectedMedia && (kind === 'video' || selectedMedia.kind === 'image') ? selectedMedia : null;

  const act = (fn) => async () => { try { await fn(); refresh(); } catch (e) { toast(e.message, 'error'); } };
  const builtinMenu = (p, e) => {
    const cover = covers[p.id];
    setMenu({ point: { x: e.clientX, y: e.clientY }, items: [
      { title: p.label },
      usable && { icon: usable.kind === 'video' ? Video : ImageIcon, label: `${usable.kind === 'video' ? 'Vidéo' : 'Image'} sélectionnée comme exemple`, onClick: act(() => API.setPresetCover(p.id, usable.assetId)) },
      { icon: ImagePlus, label: kind === 'video' ? 'Importer un exemple (image ou vidéo)…' : 'Importer une image d’exemple…', onClick: act(async () => { const a = await uploadExample(kind); if (a) await API.setPresetCover(p.id, a.id); }) },
      cover && { icon: RotateCcw, label: 'Remettre l’icône', onClick: act(() => API.setPresetCover(p.id, null)) },
      'divider',
      { icon: Pencil, label: 'Personnaliser (copie dans Mes préréglages)…', onClick: () => onEdit({ kind, name: `${p.label} (perso)`, prompt: placeText(p.prompt, getState().settings?.place), ratio: p.ratio, seconds: p.seconds, imageAssetId: cover?.assetId || null, imageUrl: cover?.url || null, imageKind: cover?.kind || null }) },
      { icon: ClipboardCopy, label: 'Copier le prompt', onClick: () => { navigator.clipboard?.writeText(placeText(p.prompt, getState().settings?.place)); toast('Prompt copié', 'success'); } },
    ].filter(Boolean) });
  };
  const mineMenu = (p, e) => setMenu({ point: { x: e.clientX, y: e.clientY }, items: [
    { title: p.name },
    { icon: Pencil, label: 'Modifier…', onClick: () => onEdit({ ...p }) },
    usable && { icon: usable.kind === 'video' ? Video : ImageIcon, label: `${usable.kind === 'video' ? 'Vidéo' : 'Image'} sélectionnée comme exemple`, onClick: act(() => API.updatePreset(p.id, { imageAssetId: usable.assetId })) },
    { icon: ImagePlus, label: 'Importer un exemple…', onClick: act(async () => { const a = await uploadExample(kind); if (a) await API.updatePreset(p.id, { imageAssetId: a.id }); }) },
    { icon: Copy, label: 'Dupliquer', onClick: act(() => API.createPreset({ name: `${p.name} (copie)`.slice(0, 60), prompt: p.prompt, ratio: p.ratio, kind, seconds: p.seconds, imageAssetId: p.imageAssetId })) },
    'divider',
    { icon: Trash2, label: 'Supprimer', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Supprimer ce préréglage ?', message: `« ${p.name} » sera retiré de Mes préréglages.`, confirmLabel: 'Supprimer', danger: true })) act(() => API.deletePreset(p.id))(); } },
  ].filter(Boolean) });

  return (
    <aside ref={box} className="preset-panel" aria-label="Préréglages">
      <div className="pp-head">
        <b><WandSparkles size={16} />Préréglages</b>
        <Segmented small value={kind} onChange={onKind} options={[{ value: 'image', label: <><ImageIcon size={13} />Image</> }, { value: 'video', label: <><Video size={13} />Vidéo</> }]} />
        <button type="button" className="icon-btn small" onClick={onClose} aria-label="Fermer (Échap)" data-tip="Fermer (Échap)" data-tip-pos="left"><X size={16} /></button>
      </div>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'builtin', label: `Préréglages (${builtinAll.length})` }, { value: 'mine', label: `Mes préréglages (${custom.length})` }]} />
      <label className="search pp-search"><Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === 'video' ? 'Rechercher : drone, travelling, zoom…' : 'Rechercher : nuit, drone, arbres…'} /></label>
      {tab === 'builtin' && (
        <div className="pp-cats">{CATEGORIES[kind].map(([k, l]) => <button type="button" key={k} className={cx(cat === k && 'on')} onClick={() => setCat(k)}>{l}</button>)}</div>
      )}
      <div className="pp-target">{target.text}</div>
      {!data ? <div className="center pad40"><Spinner size={20} /></div> : (
        <div className="pp-grid">
          {tab === 'builtin' && builtins.map((p) => (
            <PresetCard key={p.id} label={p.label} desc={p.desc} Icon={p.icon} motion={p.motion} cover={covers[p.id]?.url} coverKind={covers[p.id]?.kind} onClick={() => onApply(p)} onMore={(e) => builtinMenu(p, e)} />
          ))}
          {tab === 'builtin' && !builtins.length && <div className="pp-empty">Aucun préréglage ne correspond.</div>}
          {tab === 'mine' && (
            <>
              <button type="button" className="preset-card new" onClick={() => onEdit({ kind, name: '', prompt: '', ratio: 'same', ...(kind === 'video' ? { seconds: 5 } : {}) })}><Plus size={28} strokeWidth={1.5} /><span className="preset-name">Nouveau préréglage</span></button>
              {mine.map((p) => (
                <PresetCard key={p.id} label={p.name} desc={p.prompt.slice(0, 240)} Icon={Bookmark} cover={p.imageUrl} coverKind={p.imageKind} onClick={() => onApply({ id: p.id, label: p.name, prompt: p.prompt, ratio: p.ratio, seconds: p.seconds })} onMore={(e) => mineMenu(p, e)} />
              ))}
            </>
          )}
        </div>
      )}
      {tab === 'mine' && !custom.length && data && <div className="pp-hint">Enregistre ici tes prompts favoris : « Nouveau préréglage », le bouton ★ du compositeur, ou « Personnaliser » sur un préréglage.</div>}
      <Menu open={!!menu} onClose={() => setMenu(null)} point={menu?.point} items={menu?.items || []} />
    </aside>
  );
}
