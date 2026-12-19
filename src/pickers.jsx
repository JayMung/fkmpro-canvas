// Model selector and spec selector (ratio / resolution / count / duration) used by both composers.
import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, Search, SlidersHorizontal, Cpu } from 'lucide-react';
import { Popover, Segmented } from './ui.jsx';
import { cx, priceLabel, specLabel, modelsFor } from './util.js';

const PROVIDER_ORDER = ['goodapi', 'guagu', 'demo'];

export function ModelPicker({ catalog, kind, value, onChange, placement = 'top', compact }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const anchor = useRef(null);
  const models = modelsFor(catalog, kind);
  const current = models.find((m) => m.id === value);
  const groups = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const list = models.filter((m) => !ql || `${m.label} ${m.model} ${m.description}`.toLowerCase().includes(ql));
    return PROVIDER_ORDER.map((p) => ({ p, label: list.find((m) => m.provider === p)?.providerLabel, items: list.filter((m) => m.provider === p) })).filter((g) => g.items.length);
  }, [models, q]);
  return (
    <>
      <button ref={anchor} type="button" className={cx('chip-btn', compact && 'compact')} onClick={() => setOpen((o) => !o)} title={current?.description || ''}>
        <Cpu size={14} /><span className="ellipsis">{current ? current.label : models.length ? 'Choisir un modèle' : 'Aucun modèle'}</span>
        {current && <span className="provider-tag">{current.providerLabel}</span>}<ChevronDown size={14} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} placement={placement} className="model-pop">
        <div className="pop-title">Choisir le modèle</div>
        {models.length > 8 && <label className="pop-search"><Search size={14} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un modèle…" /></label>}
        <div className="model-list">
          {groups.map((g) => (
            <div key={g.p}>
              <div className="model-group">{g.label}</div>
              {g.items.map((m) => (
                <button key={m.id} type="button" className={cx('model-item', m.id === value && 'on')} onClick={() => { onChange(m.id); setOpen(false); }}>
                  <div className="model-main"><span className="model-name">{m.label}</span><span className="model-price">{priceLabel(m)}</span></div>
                  {m.description && <div className="model-desc">{m.description}</div>}
                  {m.id === value && <Check size={14} className="model-check" />}
                </button>
              ))}
            </div>
          ))}
          {!groups.length && <div className="muted pad12">Aucun modèle {kind === 'image' ? 'image' : kind === 'video' ? 'vidéo' : 'texte'} disponible. Vérifie tes clés dans Paramètres.</div>}
        </div>
      </Popover>
    </>
  );
}

function RatioIcon({ ratio }) {
  const [w, h] = ratio.split(':').map(Number);
  const s = 18 / Math.max(w, h);
  return <span className="ratio-ico" style={{ width: Math.max(6, w * s), height: Math.max(6, h * s) }} />;
}

export function SpecPicker({ kind, model, params, onChange, placement = 'top' }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const caps = model?.caps || {};
  if (kind === 'text' || !model) return null;
  const set = (k, v) => onChange({ ...params, [k]: v });
  const sec = caps.seconds || {};
  return (
    <>
      <button ref={anchor} type="button" className="chip-btn" onClick={() => setOpen((o) => !o)}><SlidersHorizontal size={14} /><span>{specLabel(kind, params)}</span><ChevronDown size={14} /></button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} placement={placement} className="spec-pop">
        <div className="pop-label">Format</div>
        <div className="ratio-grid">
          {(caps.ratios || []).map((r) => (
            <button key={r} type="button" className={cx('ratio-btn', params.ratio === r && 'on')} onClick={() => set('ratio', r)}><RatioIcon ratio={r} /><span>{r}</span></button>
          ))}
        </div>
        {(caps.resolutions || []).length > 1 && (<><div className="pop-label">Résolution</div><Segmented options={caps.resolutions} value={params.resolution} onChange={(v) => set('resolution', v)} /></>)}
        {kind === 'image' && (caps.counts || []).length > 1 && (<><div className="pop-label">Nombre d’images <span className="muted">· une par nœud</span></div><Segmented options={caps.counts.map((c) => ({ value: c, label: `${c}` }))} value={params.count || 1} onChange={(v) => set('count', v)} /></>)}
        {kind === 'video' && (
          <>
            <div className="pop-label">Durée <b>{params.seconds} s</b></div>
            {sec.options ? (
              <Segmented options={sec.options.map((s) => ({ value: s, label: `${s} s` }))} value={params.seconds} onChange={(v) => set('seconds', v)} />
            ) : (
              <input type="range" className="range" min={sec.min} max={sec.max} step={1} value={params.seconds} onChange={(e) => { let v = Number(e.target.value); if (sec.exclude?.includes(v)) v += 1; set('seconds', v); }} />
            )}
          </>
        )}
      </Popover>
    </>
  );
}
