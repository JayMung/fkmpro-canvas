// Small shared UI building blocks: modal, popover, menu, segmented control, toasts, dialogs.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { useApp } from './store.js';
import { cx } from './util.js';

// Escape closes only the overlay on top (dialog over a modal, menu over the canvas…), never two at once.
const escStack = [];
const editable = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !escStack.length) return;
    const top = escStack[escStack.length - 1];
    const box = top.box?.current ?? top.box;
    if (top.passEditable && editable(e.target) && !box?.contains?.(e.target)) return; // the field handles it (closes its list, cancels a rename…)
    e.preventDefault(); e.stopImmediatePropagation();
    top.current?.(e);
  }, true);
}
// passEditable: non-modal panels let Escape reach a field being edited elsewhere; box = the panel's element.
export function useEscape(active, handler, { passEditable = false, box = null } = {}) {
  const ref = useRef(handler); ref.current = handler; ref.passEditable = passEditable; ref.box = box; // a ref object: read when Escape is pressed
  useEffect(() => {
    if (!active) return undefined;
    escStack.push(ref);
    return () => { const i = escStack.lastIndexOf(ref); if (i >= 0) escStack.splice(i, 1); };
  }, [active]);
}

export function Spinner({ size = 16, className }) { return <Loader2 size={size} className={cx('spin', className)} />; }

export function IconButton({ icon: Icon, label, onClick, active, danger, disabled, size = 18, className, tip = 'right', ...rest }) {
  return (
    <button type="button" className={cx('icon-btn', active && 'active', danger && 'danger', className)} onClick={onClick} disabled={disabled} aria-label={label} data-tip={label} data-tip-pos={tip} {...rest}>
      <Icon size={size} />
    </button>
  );
}

export function Modal({ open, onClose, title, subtitle, children, width = 720, className, headerExtra, bodyClass }) {
  useEscape(open, () => onClose?.());
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={cx('modal', className)} style={{ width: `min(${typeof width === 'number' ? `${width}px` : width}, calc(100vw - 32px))` }} role="dialog" aria-label={title}>
        {(title || headerExtra) && (
          <div className="modal-head">
            <div><div className="modal-title">{title}</div>{subtitle && <div className="modal-sub">{subtitle}</div>}</div>
            <div className="row gap8">{headerExtra}<IconButton icon={X} label="Fermer" onClick={onClose} tip="bottom" /></div>
          </div>
        )}
        <div className={cx('modal-body', bodyClass)}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// Floating panel anchored to an element (ref) or to a point {x, y}.
export function Popover({ open, onClose, anchor, point, placement = 'top', children, className, offset = 8, matchWidth }) {
  const ref = useRef(null);
  const [style, setStyle] = useState({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current; if (!el) return;
    const r = point ? { left: point.x, right: point.x, top: point.y, bottom: point.y, width: 0 } : anchor?.current?.getBoundingClientRect();
    if (!r) return;
    const w = el.offsetWidth; const h = el.offsetHeight; const vw = window.innerWidth; const vh = window.innerHeight;
    let left = placement === 'right' ? r.right + offset : placement === 'left' ? r.left - w - offset : r.left;
    let top = placement === 'top' ? r.top - h - offset : placement === 'bottom' ? r.bottom + offset : r.top;
    if (placement === 'top' && top < 8) top = r.bottom + offset;
    if (placement === 'bottom' && top + h > vh - 8) top = Math.max(8, r.top - h - offset);
    left = Math.max(8, Math.min(left, vw - w - 8)); top = Math.max(8, Math.min(top, vh - h - 8));
    setStyle({ left, top, ...(matchWidth && r.width ? { minWidth: r.width } : {}) });
  }, [open, anchor, point, placement, offset, matchWidth, children]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current?.contains(e.target) || anchor?.current?.contains(e.target)) return; onClose?.(); };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open, onClose, anchor]);
  useEscape(open, () => onClose?.());
  if (!open) return null;
  return createPortal(<div ref={ref} className={cx('popover', className)} style={{ position: 'fixed', zIndex: 1000, ...style }} onWheel={(e) => e.stopPropagation()}>{children}</div>, document.body);
}

// Context / add menus: items = [{ icon, label, hint, onClick, danger, disabled } | 'divider' | { title }]
export function Menu({ open, onClose, point, anchor, placement = 'bottom', items, className }) {
  return (
    <Popover open={open} onClose={onClose} point={point} anchor={anchor} placement={placement} className={cx('menu', className)}>
      {items.filter(Boolean).map((it, i) => {
        if (it === 'divider') return <div key={i} className="menu-sep" />;
        if (it.title) return <div key={i} className="menu-title">{it.title}</div>;
        const Icon = it.icon;
        return (
          <button key={i} type="button" className={cx('menu-item', it.danger && 'danger')} disabled={it.disabled} onClick={() => { onClose?.(); it.onClick?.(); }}>
            {Icon && <Icon size={16} />}<span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
          </button>
        );
      })}
    </Popover>
  );
}

export function Segmented({ options, value, onChange, className, small }) {
  return (
    <div className={cx('segmented', small && 'small', className)}>
      {options.map((o) => {
        const v = typeof o === 'object' ? o.value : o; const label = typeof o === 'object' ? o.label : o;
        return <button key={String(v)} type="button" className={cx(v === value && 'on')} disabled={o.disabled} onClick={() => onChange(v)}>{label}</button>;
      })}
    </div>
  );
}

export function Toasts() {
  const toasts = useApp('toasts');
  return createPortal(
    <div className="toasts">
      {toasts.map((t) => {
        const Icon = t.type === 'error' ? AlertTriangle : t.type === 'success' ? CheckCircle2 : Info;
        return <div key={t.id} className={cx('toast', t.type)}><Icon size={16} /><span>{t.message}</span></div>;
      })}
    </div>,
    document.body,
  );
}

// initialFocus: 'confirm' (default), 'cancel' (dialogs opened by the agent) or 'none' (opened by itself, e.g. a
// save conflict): a key pressed while typing elsewhere must not answer a dialog the user has not read.
export function DialogHost() {
  const dialogs = useApp('dialogs');
  const d = dialogs[dialogs.length - 1];
  const [value, setValue] = useState('');
  const inputRef = useRef(null); const boxRef = useRef(null);
  const openedAt = useRef(0); const prevFocus = useRef(null);
  useEffect(() => {
    if (!d) { const p = prevFocus.current; prevFocus.current = null; if (p?.isConnected && !dialogs.length) setTimeout(() => p.focus?.(), 0); return; }
    openedAt.current = Date.now();
    if (!prevFocus.current) prevFocus.current = document.activeElement;
    if (d.type === 'prompt') { setValue(d.value || ''); setTimeout(() => inputRef.current?.select(), 30); }
    else if (d.initialFocus === 'none') setTimeout(() => boxRef.current?.focus(), 0);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const ok = () => d.resolve(d.type === 'prompt' ? value.trim() || null : true);
  const cancel = () => d.resolve(d.type === 'prompt' ? null : false);
  // keyboard activation (click with detail 0) during the first 0.6 s: ignored
  const early = (e) => e.detail === 0 && Date.now() - openedAt.current < 600;
  const focus = d.type === 'prompt' ? null : d.initialFocus || 'confirm';
  return (
    <Modal open onClose={cancel} title={d.title} width={460} className="dialog">
      <div ref={boxRef} tabIndex={-1} className="dialog-box">
        {d.message && <div className="dialog-msg">{d.message}</div>}
        {d.type === 'prompt' && <input ref={inputRef} className="input wide" value={value} placeholder={d.placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ok(); }} />}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={(e) => { if (!early(e)) cancel(); }} autoFocus={focus === 'cancel'}>{d.cancelLabel || 'Annuler'}</button>
          {/* A held key (Ctrl+Entrée qui se répète) must never confirm a paid generation by itself. */}
          <button type="button" className={cx('btn', d.danger ? 'danger' : 'primary')} onClick={(e) => { if (!early(e)) ok(); }} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} autoFocus={focus === 'confirm'}>{d.confirmLabel || 'Valider'}</button>
        </div>
      </div>
    </Modal>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return <div className="empty">{Icon && <Icon size={28} />}<div className="empty-title">{title}</div>{children && <div className="empty-sub">{children}</div>}</div>;
}

// Hidden file input helper: const pick = useFilePicker(onFiles, 'image/*'); pick()
export function useFilePicker(onFiles, accept = 'image/*,video/*,audio/*', multiple = true) {
  const cb = useRef(onFiles); cb.current = onFiles;
  return () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept; input.multiple = multiple;
    input.onchange = () => { if (input.files?.length) cb.current([...input.files]); };
    input.click();
  };
}
