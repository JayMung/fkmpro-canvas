// Asset library: uploaded + generated files, categories, folders, preview pane. Page and canvas modal.
import { useEffect, useMemo, useState } from 'react';
import { Upload, Search, Folder, FolderPlus, Layers, Image as ImageIcon, Video, Music, Plus, Download, Trash2, Copy, Star, CheckSquare, X, Pencil, Columns2 } from 'lucide-react';
import { API } from '../api.js';
import { toast, confirmDialog, promptDialog, prefs } from '../store.js';
import { Segmented, Empty, Spinner, useFilePicker } from '../ui.jsx';
import { cx, fmtBytes, fmtDate, download, compareItemFromAsset } from '../util.js';
import CompareView from '../Compare.jsx';

export const CATEGORIES = [['none', 'Non classé'], ['character', 'Personnage'], ['scene', 'Scène'], ['object', 'Objet'], ['style', 'Style'], ['sound', 'Son'], ['prompt', 'Prompt'], ['other', 'Autre']];
const catLabel = (c) => CATEGORIES.find(([k]) => k === c)?.[1] || 'Non classé';

export default function AssetLibrary({ canvasId, onAdd }) {
  const [tab, setTab] = useState(canvasId ? 'canvas' : 'library');
  const [assets, setAssets] = useState(null);
  const [folders, setFolders] = useState([]);
  const [folder, setFolder] = useState('');
  const [kind, setKind] = useState('');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [size, setSize] = useState(prefs.get('lib.size', 150));
  const [sel, setSel] = useState(null);
  const [multi, setMulti] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [uploading, setUploading] = useState(false);
  const [compare, setCompare] = useState(null);

  const load = () => {
    API.assets(tab === 'canvas' ? { canvasId } : { library: 1 }).then(setAssets).catch((e) => toast(e.message, 'error'));
    API.folders('asset').then(setFolders).catch(() => {});
  };
  useEffect(() => { setAssets(null); load(); }, [tab]);

  const list = useMemo(() => (assets || []).filter((a) => (!kind || a.kind === kind) && (!cat || a.category === cat) && (!folder || a.folderId === folder)
    && (!q || `${a.name} ${a.prompt || ''}`.toLowerCase().includes(q.toLowerCase()))), [assets, kind, cat, folder, q]);
  const current = assets?.find((a) => a.id === sel) || null;

  const upload = useFilePicker(async (files) => {
    setUploading(true);
    try {
      for (const f of files) await API.upload(f, tab === 'canvas' ? { canvasId } : { library: true, category: cat || undefined });
      toast(`${files.length} fichier${files.length > 1 ? 's' : ''} importé${files.length > 1 ? 's' : ''}`, 'success'); load();
    } catch (e) { toast(e.message, 'error'); } finally { setUploading(false); }
  });
  async function patch(a, p) { try { const r = await API.patchAsset(a.id, p); setAssets((all) => all.map((x) => (x.id === a.id ? r : x))); } catch (e) { toast(e.message, 'error'); } }
  async function remove(items) {
    if (!(await confirmDialog({ title: `Supprimer ${items.length > 1 ? `${items.length} fichiers` : 'ce fichier'} ?`, message: 'Les nœuds qui l’utilisent afficheront « fichier supprimé ». Une copie reste dans data/trash.', confirmLabel: 'Supprimer', danger: true }))) return;
    for (const a of items) await API.deleteAsset(a.id).catch(() => {});
    setSel(null); setPicked(new Set()); load();
  }
  async function newFolder() { const name = await promptDialog({ title: 'Nouveau dossier de fichiers', placeholder: 'Personnages, décors…', confirmLabel: 'Créer' }); if (name) { await API.createFolder(name, 'asset'); load(); } }
  const togglePick = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="library">
      {compare && <CompareView a={compare[0]} b={compare[1]} onClose={() => setCompare(null)} />}
      <div className="lib-top">
        {canvasId && <Segmented options={[{ value: 'canvas', label: 'Fichiers du canevas' }, { value: 'library', label: 'Bibliothèque' }]} value={tab} onChange={(v) => { setTab(v); setSel(null); }} />}
        <label className="search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher par nom ou prompt" /></label>
        <div className="grow" />
        <button type="button" className={cx('btn ghost', multi && 'on')} onClick={() => { setMulti((m) => !m); setPicked(new Set()); }}><CheckSquare size={16} />Sélection multiple</button>
        <button type="button" className="btn white" onClick={upload} disabled={uploading}>{uploading ? <Spinner size={15} /> : <Upload size={16} />}Importer</button>
      </div>
      <div className="lib-filters">
        <span className="muted">Type</span>
        <Segmented small options={[{ value: '', label: 'Tout' }, { value: 'image', label: 'Images' }, { value: 'video', label: 'Vidéos' }, { value: 'audio', label: 'Audio' }]} value={kind} onChange={setKind} />
        <span className="muted">Catégorie</span>
        <Segmented small options={[{ value: '', label: 'Toutes' }, ...CATEGORIES.map(([value, label]) => ({ value, label }))]} value={cat} onChange={setCat} />
        <div className="grow" />
        <input type="range" className="range small" min={100} max={260} value={size} onChange={(e) => { setSize(Number(e.target.value)); prefs.set('lib.size', Number(e.target.value)); }} aria-label="Taille des vignettes" />
      </div>
      <div className="lib-body">
        <div className="lib-folders">
          <div className="row between muted tiny"><span>Dossiers</span><button type="button" className="icon-btn small" onClick={newFolder} aria-label="Nouveau dossier" data-tip="Nouveau dossier"><FolderPlus size={15} /></button></div>
          <button type="button" className={cx('folder-item', !folder && 'on')} onClick={() => setFolder('')}><Layers size={15} />Tous les fichiers <span>{assets?.length || 0}</span></button>
          {folders.map((f) => (
            <button type="button" key={f.id} className={cx('folder-item', folder === f.id && 'on')} onClick={() => setFolder(f.id)} onDoubleClick={async () => { const name = await promptDialog({ title: 'Renommer le dossier', value: f.name }); if (name) { await API.renameFolder(f.id, name); load(); } }}>
              <Folder size={15} />{f.name}<span>{assets?.filter((a) => a.folderId === f.id).length || 0}</span>
            </button>
          ))}
        </div>
        <div className="lib-grid-wrap">
          {!assets ? <div className="center pad40"><Spinner size={22} /></div> : !list.length ? (
            <Empty icon={ImageIcon} title={tab === 'canvas' ? 'Aucun fichier dans ce canevas' : 'Bibliothèque vide'}>{tab === 'canvas' ? 'Les imports et les générations de ce canevas apparaîtront ici.' : 'Importe des personnages, décors, logos… ou ajoute un résultat depuis un canevas.'}</Empty>
          ) : (
            <div className="lib-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` }}>
              {list.map((a) => (
                <button type="button" key={a.id} className={cx('lib-item', sel === a.id && 'on', picked.has(a.id) && 'picked')}
                  draggable onDragStart={(e) => { e.dataTransfer.setData('application/fkm-asset', JSON.stringify(a)); e.dataTransfer.effectAllowed = 'copy'; document.body.classList.add('fkm-dragging'); }} onDragEnd={() => document.body.classList.remove('fkm-dragging')}
                  onClick={() => (multi ? togglePick(a.id) : setSel(a.id))} onDoubleClick={() => onAdd?.([a])}>
                  <div className="lib-thumb" style={{ height: size * 0.72 }}>
                    {a.kind === 'image' ? <img src={a.thumbUrl || a.url} alt="" loading="lazy" /> : a.kind === 'video' ? <video src={`${a.url}#t=0.3`} muted preload="metadata" /> : <Music size={26} />}
                    {a.library && tab === 'canvas' && <span className="lib-star" title="Dans la bibliothèque"><Star size={11} /></span>}
                    {multi && <span className="lib-check">{picked.has(a.id) ? '✓' : ''}</span>}
                  </div>
                  <span className="lib-name ellipsis">{a.name}</span>
                </button>
              ))}
            </div>
          )}
          {multi && picked.size > 0 && (
            <div className="multi-bar">
              <b>{picked.size} sélectionné{picked.size > 1 ? 's' : ''}</b>
              {(() => { const two = [...picked].map((id) => assets.find((a) => a.id === id)).filter((a) => a?.kind === 'image'); return picked.size === 2 && two.length === 2 && <button type="button" className="btn primary small" onClick={() => setCompare(two.map((a) => compareItemFromAsset(a)))}><Columns2 size={14} />Comparer A / B</button>; })()}
              {onAdd && <button type="button" className="btn primary small" onClick={() => onAdd(assets.filter((a) => picked.has(a.id)))}><Plus size={14} />Ajouter au canevas</button>}
              {tab === 'canvas' && <button type="button" className="btn ghost small" onClick={async () => { for (const id of picked) await API.patchAsset(id, { library: true }); toast('Ajouté à la bibliothèque', 'success'); load(); }}><Star size={14} />Bibliothèque</button>}
              <button type="button" className="btn ghost small danger-text" onClick={() => remove(assets.filter((a) => picked.has(a.id)))}><Trash2 size={14} />Supprimer</button>
              <button type="button" className="icon-btn small" onClick={() => setPicked(new Set())} aria-label="Vider"><X size={14} /></button>
            </div>
          )}
        </div>
        <aside className="lib-preview">
          {!current ? <div className="muted center pad40 tiny">Sélectionne un fichier pour le prévisualiser.</div> : (
            <>
              <div className="lib-preview-media">{current.kind === 'image' ? <a href={current.url} target="_blank" rel="noreferrer" title="Ouvrir en taille réelle"><img src={current.thumbUrl || current.url} alt="" /></a> : current.kind === 'video' ? <video src={current.url} controls /> : <audio src={current.url} controls />}</div>
              <div className="row gap6"><b className="ellipsis grow">{current.name}</b><button type="button" className="icon-btn small" aria-label="Renommer" data-tip="Renommer" data-tip-pos="left" onClick={async () => { const name = await promptDialog({ title: 'Renommer le fichier', value: current.name }); if (name) patch(current, { name }); }}><Pencil size={14} /></button></div>
              <div className="muted tiny">{current.origin === 'generated' ? `Généré · ${current.model || ''}` : 'Importé'} · {fmtDate(current.createdAt)}</div>
              <div className="muted tiny">{[current.width && `${current.width}×${current.height}`, fmtBytes(current.bytes)].filter(Boolean).join(' · ')}</div>
              <label className="field"><span>Catégorie</span><select className="select" value={current.category} onChange={(e) => patch(current, { category: e.target.value })}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="field"><span>Dossier</span><select className="select" value={current.folderId || ''} onChange={(e) => patch(current, { folderId: e.target.value || null })}><option value="">Sans dossier</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
              {current.prompt && <div className="detail-prompt small">{current.prompt}</div>}
              <div className="lib-actions">
                {onAdd && <button type="button" className="btn white wide" onClick={() => onAdd([current])}><Plus size={15} />Ajouter au canevas</button>}
                {!current.library && <button type="button" className="btn ghost wide" onClick={() => { patch(current, { library: true }); toast('Ajouté à la bibliothèque', 'success'); }}><Star size={15} />Ajouter à la bibliothèque</button>}
                {current.library && tab === 'library' && <div className="muted tiny">Catégorie : {catLabel(current.category)}</div>}
                <div className="row gap6">
                  <button type="button" className="btn ghost grow" onClick={() => download(current.url, current.name)}><Download size={15} />Télécharger</button>
                  {current.prompt && <button type="button" className="icon-btn" aria-label="Copier le prompt" data-tip="Copier le prompt" data-tip-pos="top" onClick={() => { navigator.clipboard?.writeText(current.prompt); toast('Prompt copié', 'success'); }}><Copy size={15} /></button>}
                  <button type="button" className="icon-btn danger" aria-label="Supprimer" data-tip="Supprimer" data-tip-pos="top" onClick={() => remove([current])}><Trash2 size={15} /></button>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
