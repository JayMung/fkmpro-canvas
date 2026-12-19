// "Comparer A / B": two images in a full-screen view — wipe slider, side by side, or toggle.
// Zoom (wheel) and pan (drag) stay in sync between A and B. Light previews first; the originals
// are loaded only when zooming in (8K files are heavy).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowLeftRight, Columns2, SquareSplitHorizontal, Repeat2, Scan, Download, ChevronsLeftRight } from 'lucide-react';
import { Segmented, Spinner, useEscape } from './ui.jsx';
import { prefs } from './store.js';
import { clamp, download, thumbOf } from './util.js';

const MODES = ['slider', 'side', 'toggle'];
const clampView = (v, w, h) => ({ s: v.s, x: Math.min(0, Math.max(w - w * v.s, v.x)), y: Math.min(0, Math.max(h - h * v.s, v.y)) });
const ratioText = (it) => {
  if (!it.width || !it.height) return '?';
  const g = (x, y) => (y ? g(y, x % y) : x); const d = g(it.width, it.height);
  const r = `${it.width / d}:${it.height / d}`;
  return r.length <= 7 ? r : (it.width / it.height).toFixed(2);
};

// Stage with a non-passive wheel listener (React's onWheel is passive: it cannot stop the page zoom).
function Stage({ onZoom, className, children, ...handlers }) {
  const ref = useRef(null);
  const zoom = useRef(onZoom); zoom.current = onZoom;
  useEffect(() => {
    const el = ref.current;
    const fn = (e) => { e.preventDefault(); zoom.current(e.clientX, e.clientY, el, Math.exp(-e.deltaY * 0.0015)); };
    el.addEventListener('wheel', fn, { passive: false });
    return () => el.removeEventListener('wheel', fn);
  }, []);
  return <div ref={ref} className={className} {...handlers}>{children}</div>;
}

function Tag({ letter, item, side }) {
  return (
    <div className={`cmp-tag ${side}`} onPointerDown={(e) => e.stopPropagation()}>
      <b><i>{letter}</i>{item.title || item.name}</b>
      <small>{item.meta || [item.width && `${item.width} × ${item.height}`].filter(Boolean).join(' · ')}</small>
      <button type="button" className="cmp-dl" onClick={() => download(item.url, item.name)} aria-label={`Télécharger ${letter}`} title={`Télécharger ${letter}`}><Download size={13} /></button>
    </div>
  );
}

// a, b: { id, url, thumb?, kind, width, height, name, title?, meta? }
export default function CompareView({ a, b, onClose }) {
  const [mode, setModeState] = useState(() => (MODES.includes(prefs.get('compare.mode')) ? prefs.get('compare.mode') : 'slider'));
  const [swapped, setSwapped] = useState(false);
  const [pos, setPos] = useState(0.5);
  const [showB, setShowB] = useState(false);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [full, setFull] = useState({});
  const [dragKind, setDragKind] = useState(null);
  const drag = useRef(null);
  const [A, B] = swapped ? [b, a] : [a, b];
  // « Côte à côte » has half-width stages: a zoom made for the full width would point elsewhere, so start fitted.
  const setMode = (m) => { if ((mode === 'side') !== (m === 'side')) setView({ s: 1, x: 0, y: 0 }); setModeState(m); prefs.set('compare.mode', m); };
  useEscape(true, onClose);

  // Originals only when zoomed in enough for the light previews to look soft.
  const wantFull = view.s >= 1.6;
  useEffect(() => {
    if (!wantFull) return undefined;
    const imgs = [];
    for (const it of [a, b]) {
      if (full[it.id] || thumbOf(it) === it.url) continue;
      const img = new Image();
      img.onload = () => setFull((f) => ({ ...f, [it.id]: it.url }));
      img.src = it.url; imgs.push(img);
    }
    return () => { for (const img of imgs) img.onload = null; };
  }, [wantFull, a, b]);
  const srcOf = (it) => full[it.id] || thumbOf(it) || it.url;
  const loading = wantFull && [a, b].some((it) => thumbOf(it) !== it.url && !full[it.id]);
  const sameFormat = !a.width || !b.width || Math.abs(a.width / a.height - b.width / b.height) < 0.01;

  const zoomAt = (cx, cy, el, factor) => {
    const r = el.getBoundingClientRect();
    const px = cx - r.left; const py = cy - r.top;
    setView((v) => { const s = clamp(v.s * factor, 1, 16); const k = s / v.s; return clampView({ s, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, r.width, r.height); });
  };
  const zoomCenter = (factor) => { const el = document.querySelector('.cmp-stage'); if (el) { const r = el.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, el, factor); } };
  const reset = () => setView({ s: 1, x: 0, y: 0 });

  // Drag: the divider (or the whole picture when not zoomed) moves the wipe; otherwise it pans. A click toggles in "Bascule".
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const onHandle = !!e.target.closest?.('.cmp-divider');
    if (mode === 'slider' && (onHandle || view.s === 1)) {
      drag.current = { kind: 'wipe', r };
      setPos(clamp((e.clientX - r.left) / r.width, 0, 1));
    } else drag.current = { kind: 'pan', r, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    setDragKind(drag.current.kind);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'wipe') { setPos(clamp((e.clientX - d.r.left) / d.r.width, 0, 1)); return; }
    const dx = e.clientX - d.sx; const dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setView((v) => clampView({ s: v.s, x: d.vx + dx, y: d.vy + dy }, d.r.width, d.r.height));
  };
  const onPointerUp = () => {
    const d = drag.current; drag.current = null; setDragKind(null);
    if (d?.kind === 'pan' && !d.moved && mode === 'toggle') setShowB((x) => !x);
  };
  const stageProps = { onZoom: zoomAt, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick: reset };

  useEffect(() => { // keep the picture inside the stage when the window is resized
    const f = () => setView((v) => { const el = document.querySelector('.cmp-stage'); if (!el) return v; const r = el.getBoundingClientRect(); return clampView(v, r.width, r.height); });
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === '1' || k === '2' || k === '3') { setMode(MODES[Number(k) - 1]); e.preventDefault(); }
      else if (k === 's') setSwapped((x) => !x);
      else if (k === '0' || k === 'f') reset();
      else if (k === '+' || k === '=') zoomCenter(1.25);
      else if (k === '-') zoomCenter(0.8);
      else if (k === ' ' && mode === 'toggle') { e.preventDefault(); setShowB((x) => !x); }
      else if (k === 'a' && mode === 'toggle') setShowB(false);
      else if (k === 'b' && mode === 'toggle') setShowB(true);
      else if ((k === 'arrowleft' || k === 'arrowright') && mode === 'slider') { e.preventDefault(); setPos((p) => clamp(p + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 0.01 : 0.05), 0, 1)); }
      else if ((k === 'arrowleft' || k === 'arrowright') && mode === 'toggle') { e.preventDefault(); setShowB(k === 'arrowright'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  const layer = (it, style) => (
    <div className="cmp-layer" style={style}>
      <div className="cmp-canvas" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}><img src={srcOf(it)} alt="" draggable={false} /></div>
    </div>
  );
  const cls = (extra) => `cmp-stage ${extra || ''} ${dragKind === 'pan' ? 'panning' : ''}`;
  const hint = mode === 'slider' ? (view.s > 1 ? 'Poignée = curseur · glisse l’image pour te déplacer · double-clic = ajuster' : 'Glisse pour déplacer le curseur · molette = zoom · ← → au clavier')
    : mode === 'side' ? 'Molette = zoom synchronisé · glisse pour te déplacer · double-clic = ajuster'
      : 'Clic, Espace ou ← → = basculer A / B · molette = zoom';

  return createPortal(
    <div className="lightbox compare" role="dialog" aria-label="Comparer deux images">
      <div className="cmp-top">
        <b className="cmp-title">Comparer A / B</b>
        <Segmented small value={mode} onChange={setMode} options={[
          { value: 'slider', label: <><SquareSplitHorizontal size={14} />Curseur</> },
          { value: 'side', label: <><Columns2 size={14} />Côte à côte</> },
          { value: 'toggle', label: <><Repeat2 size={14} />Bascule</> },
        ]} />
        <button type="button" className="btn ghost small" onClick={() => setSwapped((x) => !x)} data-tip="Inverser A et B (S)" data-tip-pos="bottom"><ArrowLeftRight size={14} />Inverser</button>
        {!sameFormat && <span className="cmp-note">Formats différents : A {ratioText(A)} · B {ratioText(B)}</span>}
        {loading && <span className="lb-loading"><Spinner size={13} />Chargement des originaux…</span>}
        <div className="grow" />
        <span className="cmp-zoom">{Math.round(view.s * 100)} %</span>
        <button type="button" className="icon-btn" onClick={reset} aria-label="Ajuster (0)" data-tip="Ajuster (0)" data-tip-pos="bottom"><Scan size={17} /></button>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer (Échap)" data-tip="Fermer (Échap)" data-tip-pos="bottom"><X size={18} /></button>
      </div>
      <div className="cmp-body">
        {mode === 'slider' && (
          <Stage className={cls('wipe')} {...stageProps}>
            {layer(A)}
            {layer(B, { clipPath: `inset(0 0 0 ${pos * 100}%)` })}
            <div className="cmp-divider" style={{ left: `${pos * 100}%` }}><span className="cmp-knob"><ChevronsLeftRight size={18} /></span></div>
            <Tag letter="A" item={A} side="left" />
            <Tag letter="B" item={B} side="right" />
            <div className="cmp-hint">{hint}</div>
          </Stage>
        )}
        {mode === 'side' && [A, B].map((it, i) => (
          <Stage key={i} className={cls()} {...stageProps}>
            {layer(it)}
            <Tag letter={i ? 'B' : 'A'} item={it} side="left" />
            {i === 1 && <div className="cmp-hint">{hint}</div>}
          </Stage>
        ))}
        {mode === 'toggle' && (
          <Stage className={cls('toggle')} {...stageProps}>
            {layer(showB ? B : A)}
            <Tag letter={showB ? 'B' : 'A'} item={showB ? B : A} side="left" />
            <div className="cmp-switch" onPointerDown={(e) => e.stopPropagation()}>
              <button type="button" className={showB ? '' : 'on'} onClick={() => setShowB(false)}>A</button>
              <button type="button" className={showB ? 'on' : ''} onClick={() => setShowB(true)}>B</button>
            </div>
            <div className="cmp-hint">{hint}</div>
          </Stage>
        )}
      </div>
    </div>,
    document.body,
  );
}
