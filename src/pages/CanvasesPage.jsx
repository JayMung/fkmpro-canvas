import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, FolderPlus, Search, LayoutGrid, List, MoreHorizontal, Folder, ArrowLeft, ImageOff, Pencil, Copy, Trash2, FolderInput, FolderOpen } from 'lucide-react';
import { API } from '../api.js';
import { go } from '../router.js';
import { toast, confirmDialog, promptDialog, prefs } from '../store.js';
import { newCanvas } from '../shell/Shell.jsx';
import { Menu, Spinner, Empty } from '../ui.jsx';
import { cx, fmtDate, relTime } from '../util.js';

export default function CanvasesPage({ route }) {
  const folderId = route.id || null;
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('all');
  const [view, setView] = useState(prefs.get('canvases.view', 'grid'));
  const [sort, setSort] = useState(prefs.get('canvases.sort', 'updated'));
  const [menu, setMenu] = useState(null); // { point, item, type }

  const load = () => API.canvases().then(setData).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const folder = data?.folders.find((f) => f.id === folderId);
  const canvases = useMemo(() => {
    if (!data) return [];
    const ql = q.trim().toLowerCase();
    let list = data.canvases.filter((c) => (folderId ? c.folderId === folderId : ql ? true : !c.folderId) && (!ql || c.name.toLowerCase().includes(ql)));
    list = [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt));
    return list;
  }, [data, q, folderId, sort]);
  const folders = useMemo(() => (data && !folderId ? data.folders.filter((f) => !q || f.name.toLowerCase().includes(q.toLowerCase())) : []), [data, folderId, q]);
  const countIn = (fid) => data?.canvases.filter((c) => c.folderId === fid).length || 0;

  async function rename(c) { const name = await promptDialog({ title: 'Renommer le canevas', value: c.name, confirmLabel: 'Renommer' }); if (name) { await API.patchCanvas(c.id, { name }); load(); } }
  async function duplicate(c) { await API.duplicateCanvas(c.id); toast('Canevas dupliqué', 'success'); load(); }
  async function remove(c) { if (await confirmDialog({ title: 'Supprimer le canevas ?', message: `« ${c.name} » sera retiré de la liste (copie gardée dans data/trash).`, confirmLabel: 'Supprimer', danger: true })) { await API.deleteCanvas(c.id); load(); } }
  async function moveTo(c, fid) { await API.patchCanvas(c.id, { folderId: fid }); toast(fid ? 'Déplacé dans le dossier' : 'Retiré du dossier', 'success'); load(); }
  async function newFolder() { const name = await promptDialog({ title: 'Nouveau dossier', placeholder: 'Nom du dossier', confirmLabel: 'Créer' }); if (name) { await API.createFolder(name, 'canvas'); load(); } }
  async function renameFolder(f) { const name = await promptDialog({ title: 'Renommer le dossier', value: f.name, confirmLabel: 'Renommer' }); if (name) { await API.renameFolder(f.id, name); load(); } }
  async function removeFolder(f) { if (await confirmDialog({ title: 'Supprimer le dossier ?', message: 'Les canevas qu’il contient reviennent à la racine.', confirmLabel: 'Supprimer', danger: true })) { await API.deleteFolder(f.id); if (folderId === f.id) go('/canvases'); load(); } }

  const showCanvases = tab !== 'folders';
  const showFolders = tab !== 'canvases' && !folderId;
  const menuItems = menu?.type === 'canvas' ? [
    { icon: FolderOpen, label: 'Ouvrir', onClick: () => go(`/canvas/${menu.item.id}`) },
    { icon: Pencil, label: 'Renommer', onClick: () => rename(menu.item) },
    { icon: Copy, label: 'Dupliquer', onClick: () => duplicate(menu.item) },
    'divider', { title: 'Déplacer vers' },
    ...(menu.item.folderId ? [{ icon: FolderInput, label: 'Racine (aucun dossier)', onClick: () => moveTo(menu.item, null) }] : []),
    ...(data?.folders || []).filter((f) => f.id !== menu.item.folderId).map((f) => ({ icon: Folder, label: f.name, onClick: () => moveTo(menu.item, f.id) })),
    ...((data?.folders || []).length ? [] : [{ icon: FolderPlus, label: 'Créer un dossier d’abord', onClick: newFolder }]),
    'divider',
    { icon: Trash2, label: 'Supprimer', danger: true, onClick: () => remove(menu.item) },
  ] : menu?.type === 'folder' ? [
    { icon: FolderOpen, label: 'Ouvrir', onClick: () => go(`/canvases/${menu.item.id}`) },
    { icon: Pencil, label: 'Renommer', onClick: () => renameFolder(menu.item) },
    { icon: Trash2, label: 'Supprimer', danger: true, onClick: () => removeFolder(menu.item) },
  ] : [];

  return (
    <div className="listing">
      <div className="listing-head">
        <div>
          {folder ? (
            <><button type="button" className="link-btn" onClick={() => go('/canvases')}><ArrowLeft size={16} />Mes canevas</button><h1>{folder.name}</h1></>
          ) : (<><h1>Mes canevas</h1><p className="muted">Tous tes canevas et dossiers : crée, range, change de couverture et reprends ton travail à tout moment.</p></>)}
        </div>
      </div>
      <div className="listing-tools">
        <div className="tabs">
          {[['all', 'Tout', (folderId ? canvases.length : (data?.canvases.length || 0) + (data?.folders.length || 0))], ['canvases', 'Canevas', canvases.length], ['folders', 'Dossiers', data?.folders.length || 0]].filter(([k]) => !(folderId && k === 'folders')).map(([k, l, n]) => (
            <button key={k} type="button" className={cx(tab === k && 'on')} onClick={() => setTab(k)}>{l} <span>{n}</span></button>
          ))}
        </div>
        <div className="grow" />
        {!folderId && <button type="button" className="btn ghost" onClick={newFolder}><FolderPlus size={16} />Nouveau dossier</button>}
        <label className="search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un canevas ou un dossier" /></label>
        <select className="select" value={sort} onChange={(e) => { setSort(e.target.value); prefs.set('canvases.sort', e.target.value); }}>
          <option value="updated">Modifiés récemment</option><option value="created">Créés récemment</option><option value="name">Nom (A→Z)</option>
        </select>
        <div className="segmented small">
          <button type="button" className={cx(view === 'grid' && 'on')} onClick={() => { setView('grid'); prefs.set('canvases.view', 'grid'); }} aria-label="Grille"><LayoutGrid size={15} /></button>
          <button type="button" className={cx(view === 'list' && 'on')} onClick={() => { setView('list'); prefs.set('canvases.view', 'list'); }} aria-label="Liste"><List size={15} /></button>
        </div>
      </div>

      {!data ? <div className="center pad40"><Spinner size={22} /></div> : (
        <div className={cx(view === 'grid' ? 'card-grid' : 'card-list')}>
          {showCanvases && !q && (
            <button type="button" className="canvas-card new" onClick={() => newCanvas({ folderId })}>
              <div className="cover"><Plus size={26} /></div>
              <div className="meta"><b>Nouveau canevas</b><span>{folder ? `Dans « ${folder.name} »` : 'Canevas indépendant'}</span></div>
            </button>
          )}
          {showFolders && folders.map((f) => (
            <div key={f.id} className="canvas-card folder" onClick={() => go(`/canvases/${f.id}`)} onContextMenu={(e) => { e.preventDefault(); setMenu({ point: { x: e.clientX, y: e.clientY }, item: f, type: 'folder' }); }}>
              <div className="cover"><Folder size={34} /></div>
              <div className="meta"><b>{f.name}</b><span>{countIn(f.id)} canevas</span></div>
              <button type="button" className="card-more" onClick={(e) => { e.stopPropagation(); setMenu({ point: { x: e.clientX, y: e.clientY }, item: f, type: 'folder' }); }} aria-label="Options"><MoreHorizontal size={16} /></button>
            </div>
          ))}
          {showCanvases && canvases.map((c) => (
            <div key={c.id} className="canvas-card" onClick={() => go(`/canvas/${c.id}`)} onContextMenu={(e) => { e.preventDefault(); setMenu({ point: { x: e.clientX, y: e.clientY }, item: c, type: 'canvas' }); }}>
              <div className="cover">{c.coverUrl ? <img src={c.coverUrl} alt="" loading="lazy" /> : <span className="no-cover"><ImageOff size={20} />Pas encore de couverture</span>}</div>
              <div className="meta"><b className="ellipsis">{c.name}</b><span title={fmtDate(c.updatedAt)}>{relTime(c.updatedAt)} · {c.nodeCount} nœud{c.nodeCount > 1 ? 's' : ''}</span></div>
              <button type="button" className="card-more" onClick={(e) => { e.stopPropagation(); setMenu({ point: { x: e.clientX, y: e.clientY }, item: c, type: 'canvas' }); }} aria-label="Options"><MoreHorizontal size={16} /></button>
            </div>
          ))}
          {showCanvases && q && !canvases.length && !folders.length && <Empty icon={Search} title="Aucun résultat">Essaie un autre mot.</Empty>}
        </div>
      )}
      <Menu open={!!menu} onClose={() => setMenu(null)} point={menu?.point} items={menuItems} />
    </div>
  );
}
