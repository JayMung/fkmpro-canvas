import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { download, thumbOf } from '../util.js';
import { Spinner, useEscape } from '../ui.jsx';

// Full-screen viewer. Big images show their light preview at once, then the original once loaded.
export default function Lightbox({ items, index, onIndex, onClose, title }) {
  const it = items[index];
  const [fullUrl, setFullUrl] = useState(null);
  useEscape(!!it, onClose);
  useEffect(() => {
    if (!it) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowLeft' && index > 0) { e.preventDefault(); onIndex(index - 1); }
      if (e.key === 'ArrowRight' && index < items.length - 1) { e.preventDefault(); onIndex(index + 1); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [it, index, items.length, onIndex]);
  useEffect(() => {
    setFullUrl(null);
    if (!it || it.kind === 'video') return undefined;
    const img = new Image();
    img.onload = () => setFullUrl(it.url);
    img.src = it.url;
    return () => { img.onload = null; };
  }, [it?.url, it?.kind]);
  if (!it) return null;
  const preview = thumbOf(it);
  const loading = it.kind !== 'video' && !fullUrl && preview !== it.url;
  return createPortal(
    <div className="lightbox" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lb-top">
        <span>{title} · {index + 1}/{items.length}{it.width ? ` · ${it.width}×${it.height}` : ''}{loading && <span className="lb-loading"><Spinner size={13} />Chargement de l’original…</span>}</span>
        <div className="row gap8">
          <button type="button" className="btn ghost small" onClick={() => download(it.url, it.name)}><Download size={14} />Télécharger</button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </div>
      </div>
      {index > 0 && <button type="button" className="lb-nav left" onClick={() => onIndex(index - 1)} aria-label="Précédent"><ChevronLeft size={26} /></button>}
      {it.kind === 'video'
        ? <video key={it.url} src={it.url} controls autoPlay className="lb-media" />
        : <img key={it.url} src={fullUrl || preview || it.url} alt="" className="lb-media" />}
      {index < items.length - 1 && <button type="button" className="lb-nav right" onClick={() => onIndex(index + 1)} aria-label="Suivant"><ChevronRight size={26} /></button>}
    </div>,
    document.body,
  );
}
