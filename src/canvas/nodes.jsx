// Canvas node components: Text, Image, Video, Audio, Group.
import { memo, useEffect, useRef, useState } from 'react';
import { Handle, Position, NodeResizer } from '@xyflow/react';
import { Type, Image as ImageIcon, Video, Music, Maximize2, Download, MoreHorizontal, AlertTriangle, Upload, Plus, Sparkles, PenLine, ChevronLeft, ChevronRight, Play, History, Boxes } from 'lucide-react';
import { useEditor } from './context.js';
import { Spinner } from '../ui.jsx';
import { cx, currentOutput, specLabel, download, fmtNum, thumbOf } from '../util.js';

const ICONS = { text: Type, image: ImageIcon, video: Video, audio: Music };

function StatusPill({ data }) {
  const s = data.status;
  if (s === 'queued') return <span className="spill amber"><i />En file</span>;
  if (s === 'running') return <span className="spill blue"><i />{data.progress ? `${Math.round(data.progress)} %` : 'En cours'}</span>;
  if (s === 'done' && data.source !== 'upload' && data.source !== 'derived') return <span className="spill green"><i />Terminé</span>;
  if (s === 'error') return <span className="spill red"><i />Échec</span>;
  if (data.source === 'upload') return <span className="spill grey"><i />Importé</span>;
  if (data.source === 'derived') return <span className="spill grey"><i />Extrait</span>;
  return <span className="spill grey"><i />Prêt</span>;
}

function NodeHead({ id, data, type }) {
  const ed = useEditor();
  const [editing, setEditing] = useState(false);
  const Icon = ICONS[type] || Boxes;
  return (
    <div className="node-head">
      <Icon size={14} />
      {editing ? (
        <input className="nodrag node-title-input" autoFocus defaultValue={data.title}
          onBlur={(e) => { ed.patchData(id, { title: e.target.value.trim() || data.title }, true); setEditing(false); }}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }} />
      ) : <span className="node-title" title="Double-clic pour renommer" onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}>{data.title}</span>}
      <span className="grow" />
      {data.alias && <span className="alias-pill" title="Nom de mention : cite ce nœud dans un prompt vidéo">@{data.alias}</span>}
      {type === 'video' && data.cast?.length > 0 && <span className="alias-pill cast" title="Fiches de continuité de la scène">{data.cast.length} fiche{data.cast.length > 1 ? 's' : ''}</span>}
      <StatusPill data={data} />
    </div>
  );
}

function Handles({ id }) {
  const ed = useEditor();
  return (
    <>
      <Handle type="target" position={Position.Left} className="fh fh-in" />
      <Handle type="source" position={Position.Right} className="fh fh-out" />
      <button type="button" className="handle-plus nodrag nopan" onClick={(e) => { e.stopPropagation(); ed.plusMenu(id, e); }} aria-label="Créer un nœud relié" title="Créer un nœud relié"><Plus size={13} /></button>
    </>
  );
}

function BusyOverlay({ data }) {
  if (data.status !== 'queued' && data.status !== 'running') return null;
  return (
    <>
      <div className="node-busy"><Spinner size={16} /><span>{data.statusText || (data.status === 'queued' ? 'En file d’attente…' : 'Génération…')}</span></div>
      <div className="node-progress"><div style={{ width: `${Math.max(3, Math.min(100, data.progress || 0))}%` }} /></div>
    </>
  );
}
function ErrorBar({ data }) {
  if (data.status !== 'error' || !data.error) return null;
  return <div className="node-error" title={data.error}><AlertTriangle size={13} /><span>{data.error}</span></div>;
}

function Pager({ id, data }) {
  const ed = useEditor();
  const n = data.outputs?.length || 0;
  if (n < 2) return null;
  const i = Math.min(n - 1, data.current ?? n - 1);
  return (
    <div className="node-pager nodrag nopan">
      <button type="button" onClick={(e) => { e.stopPropagation(); ed.setCurrent(id, i - 1); }} disabled={i <= 0} aria-label="Version précédente"><ChevronLeft size={14} /></button>
      <span>{i + 1}/{n}</span>
      <button type="button" onClick={(e) => { e.stopPropagation(); ed.setCurrent(id, i + 1); }} disabled={i >= n - 1} aria-label="Version suivante"><ChevronRight size={14} /></button>
    </div>
  );
}

const MediaNode = memo(({ id, type, data, selected }) => {
  const ed = useEditor();
  const out = currentOutput({ data });
  const missing = out && out.missing;
  const ratio = out?.width && out?.height ? `${out.width} / ${out.height}` : String(data.params?.ratio || (type === 'image' ? '1:1' : '16:9')).replace(':', ' / ');
  const busy = data.status === 'queued' || data.status === 'running';
  const videoRef = useRef(null);
  return (
    <div className={cx('fnode media', type, selected && 'selected', busy && 'busy')}>
      <NodeResizer isVisible={selected} minWidth={140} minHeight={110} keepAspectRatio lineClassName="rs-line" handleClassName="rs-handle" onResizeStart={ed.record} />
      <NodeHead id={id} data={data} type={type} />
      <div className="node-card" style={{ aspectRatio: ratio }} onDoubleClick={() => out && ed.openLightbox(id)}>
        {out && !missing ? (type === 'image'
          ? <img src={thumbOf(out)} alt="" draggable={false} loading="lazy" decoding="async" onError={() => ed.markMissing(id, out.id)} />
          : <video ref={videoRef} src={`${out.url}#t=0.1`} muted loop playsInline preload="metadata" onMouseEnter={(e) => e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => { e.currentTarget.pause(); }} />)
          : (
            <div className="node-empty">
              {missing ? <><AlertTriangle size={22} /><span>Fichier supprimé</span></> : busy ? null : (
                <>
                  {type === 'image' ? <ImageIcon size={26} /> : <Video size={26} />}
                  <span>{selected ? 'Écris ton prompt dans le compositeur en bas' : 'Sélectionne ce nœud pour générer'}</span>
                  <button type="button" className="btn ghost small nodrag" onClick={(e) => { e.stopPropagation(); ed.uploadInto(id); }}><Upload size={13} />Importer</button>
                </>
              )}
            </div>
          )}
        {type === 'video' && out && !busy && <span className="play-badge"><Play size={14} /></span>}
        <BusyOverlay data={data} />
        {out && !missing && (
          <div className="node-tools nodrag nopan">
            <button type="button" onClick={(e) => { e.stopPropagation(); ed.openLightbox(id); }} aria-label="Voir en grand" title="Voir en grand"><Maximize2 size={14} /></button>
            <button type="button" onClick={(e) => { e.stopPropagation(); download(out.url, out.name); }} aria-label="Télécharger" title="Télécharger"><Download size={14} /></button>
            <button type="button" onClick={(e) => { e.stopPropagation(); ed.nodeMenu(id, e); }} aria-label="Plus d’actions" title="Plus d’actions"><MoreHorizontal size={14} /></button>
          </div>
        )}
        <Pager id={id} data={data} />
      </div>
      <ErrorBar data={data} />
      <div className="node-foot">
        {data.source === 'upload' || data.source === 'derived' ? <span>{out?.width ? `${out.width} × ${out.height}` : 'Fichier importé'}{out?.duration ? ` · ${Math.round(out.duration * 10) / 10} s` : ''}</span> : <span>{out?.width ? `${data.params?.ratio ? `${data.params.ratio} · ` : ''}${out.width} × ${out.height}` : specLabel(type, data.params || {})}</span>}
        {data.modelLabel && data.source !== 'upload' && data.source !== 'derived' && <span className="ellipsis">· {data.modelLabel}</span>}
      </div>
      <Handles id={id} />
    </div>
  );
});

export const ImageNode = (p) => <MediaNode {...p} type="image" />;
export const VideoNode = (p) => <MediaNode {...p} type="video" />;

export const TextNode = memo(({ id, data, selected }) => {
  const ed = useEditor();
  const ref = useRef(null);
  const armed = useRef(false); // undo step taken at the first keystroke after focus, not on a mere click
  const busy = data.status === 'queued' || data.status === 'running';
  const versions = data.versions || [];
  const [showVersions, setShowVersions] = useState(false);
  useEffect(() => { if (!selected) setShowVersions(false); }, [selected]);
  return (
    <div className={cx('fnode text', selected && 'selected', busy && 'busy')}>
      <NodeResizer isVisible={selected} minWidth={220} minHeight={150} lineClassName="rs-line" handleClassName="rs-handle" onResizeStart={ed.record} />
      <NodeHead id={id} data={data} type="text" />
      <div className="node-card text-card">
        <textarea ref={ref} className="node-textarea nodrag nowheel" value={data.text || ''} placeholder="Écris ici ton texte, ton script ou ton prompt…" spellCheck={false}
          onFocus={() => { armed.current = true; }} onChange={(e) => { if (armed.current) { armed.current = false; ed.record(); } ed.patchData(id, { text: e.target.value }); }} onKeyDown={(e) => e.stopPropagation()} />
        {!data.text && !busy && (
          <div className="text-try">
            <span>Essayer :</span>
            <button type="button" className="nodrag" onClick={(e) => { e.stopPropagation(); ref.current?.focus(); }}><PenLine size={13} />Écrire moi-même</button>
            <button type="button" className="nodrag" onClick={(e) => { e.stopPropagation(); ed.select(id, true); }}><Sparkles size={13} />Générer avec l’IA</button>
          </div>
        )}
        <BusyOverlay data={data} />
        {showVersions && versions.length > 0 && (
          <div className="versions nodrag nowheel" onWheel={(e) => e.stopPropagation()}>
            <div className="versions-title">Versions précédentes — clic pour restaurer</div>
            {[...versions].reverse().map((v, i) => <button type="button" key={i} onClick={() => { ed.restoreTextVersion(id, versions.length - 1 - i); setShowVersions(false); }}>{v.slice(0, 140)}</button>)}
          </div>
        )}
      </div>
      <ErrorBar data={data} />
      <div className="node-foot">
        <span>{fmtNum((data.text || '').length)} caractères</span>
        {versions.length > 0 && <button type="button" className="foot-btn nodrag" onClick={(e) => { e.stopPropagation(); setShowVersions((s) => !s); }}><History size={12} />{versions.length} version{versions.length > 1 ? 's' : ''}</button>}
      </div>
      <Handles id={id} />
    </div>
  );
});

export const AudioNode = memo(({ id, data, selected }) => {
  const ed = useEditor();
  const out = currentOutput({ data });
  return (
    <div className={cx('fnode audio', selected && 'selected')}>
      <NodeHead id={id} data={data} type="audio" />
      <div className="node-card audio-card">
        {out ? <audio src={out.url} controls className="nodrag" preload="metadata" /> : (
          <div className="node-empty small"><Music size={22} /><button type="button" className="btn ghost small nodrag" onClick={(e) => { e.stopPropagation(); ed.uploadInto(id); }}><Upload size={13} />Importer un audio</button></div>
        )}
      </div>
      <div className="node-foot"><span className="ellipsis">{out?.name || 'Audio'}</span></div>
      <Handles id={id} />
    </div>
  );
});

export const GroupNode = memo(({ id, data, selected }) => {
  const ed = useEditor();
  const [editing, setEditing] = useState(false);
  return (
    <div className={cx('fgroup', selected && 'selected')}>
      <NodeResizer isVisible={selected} minWidth={200} minHeight={140} lineClassName="rs-line" handleClassName="rs-handle" onResizeStart={ed.record} />
      <div className="fgroup-title">
        <Boxes size={13} />
        {editing ? <input className="nodrag node-title-input" autoFocus defaultValue={data.title} onBlur={(e) => { ed.patchData(id, { title: e.target.value.trim() || data.title }, true); setEditing(false); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }} />
          : <span onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}>{data.title}</span>}
      </div>
    </div>
  );
});

export const nodeTypes = { text: TextNode, image: ImageNode, video: VideoNode, audio: AudioNode, group: GroupNode };
