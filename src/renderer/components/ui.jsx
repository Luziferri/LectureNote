import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { speakerHue } from '../lib/format.js';
import { useStore } from '../store.js';
import { t } from '../lib/i18n.js';

export const cx = (...a) => a.filter(Boolean).join(' ');

/** Primary = inversion (ink pill, ground text). Secondary = raised tone. Ghost = text only. */
export function Button({ variant = 'secondary', size = 'md', className, children, ...props }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background,transform,opacity] duration-150 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none';
  const sizes = { sm: 'h-8 px-3 text-small', md: 'h-9 px-4 text-body', lg: 'h-10 px-5 text-body' };
  const variants = {
    primary: 'bg-ink text-ground hover:opacity-90',
    secondary: 'bg-raised text-ink hover:bg-raised2',
    ghost: 'text-muted hover:text-ink hover:bg-hover',
    danger: 'bg-danger text-white hover:opacity-90',
  };
  return <button type="button" className={cx(base, sizes[size], variants[variant], className)} {...props}>{children}</button>;
}

export function IconButton({ label, active, className, children, size = 'md', ...props }) {
  const sizes = { sm: 'h-7 w-7', md: 'h-8 w-8', lg: 'h-10 w-10' };
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full transition-[background,color,transform] duration-150 active:scale-95 disabled:opacity-35 disabled:pointer-events-none',
        sizes[size],
        active ? 'bg-active text-ink' : 'text-muted hover:text-ink hover:bg-hover',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Avatar({ name = '?', size = 28 }) {
  const hue = speakerHue(name);
  const theme = useStore((s) => s.settings?.theme);
  const bg = theme === 'light' ? `hsl(${hue} 70% 90%)` : `hsl(${hue} 30% 20%)`;
  const fg = theme === 'light' ? `hsl(${hue} 55% 28%)` : `hsl(${hue} 70% 82%)`;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.42 }}
      aria-hidden
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

/** Popover menu anchored to a trigger. items: [{label, icon, onClick, danger, hint, checked}] | 'sep' */
export function Menu({ trigger, items, align = 'left', placement = 'bottom', width = 220, className }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const left = align === 'right' ? r.right - width : r.left;
    setPos({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)), top: placement === 'top' ? undefined : r.bottom + 6, bottom: placement === 'top' ? window.innerHeight - r.top + 6 : undefined });
  }, [open, align, placement, width]);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!menuRef.current?.contains(e.target) && !ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <>
      <span ref={ref} className={cx('inline-flex min-w-0', className)} onClick={() => setOpen((o) => !o)}>{trigger(open)}</span>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          role="menu"
          className="rise fixed z-50 rounded-2xl bg-raised p-1.5 text-body shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
          style={{ ...pos, width }}
        >
          {items.map((it, i) => (it === 'sep'
            ? <div key={i} className="my-1 h-px bg-raised2" />
            : it.header
              ? <div key={i} className="px-3 pb-1 pt-2 text-small text-faint">{it.header}</div>
              : (
                <button
                  key={i}
                  type="button"
                  role="menuitem"
                  disabled={it.disabled}
                  onClick={() => { setOpen(false); it.onClick?.(); }}
                  className={cx('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-raised2 disabled:opacity-40', it.danger ? 'text-danger' : 'text-ink')}
                >
                  {it.icon && <it.icon size={16} className={it.danger ? '' : 'text-muted'} />}
                  <span className="flex-1 truncate">{it.label}</span>
                  {it.checked && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                  {it.hint && <span className="text-small text-faint">{it.hint}</span>}
                </button>
              )))}
        </div>,
        document.body,
      )}
    </>
  );
}

export function Modal({ open, onClose, children, width = 640, label }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-[var(--scrim)] pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={label} className="rise max-h-[80vh] overflow-hidden rounded-card bg-surface shadow-[0_24px_80px_rgba(0,0,0,0.5)]" style={{ width }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className={cx('rise pointer-events-auto max-w-[520px] whitespace-pre-line rounded-2xl px-4 py-2.5 text-body shadow-[0_10px_30px_rgba(0,0,0,0.4)]', t.kind === 'error' ? 'bg-[var(--pill-negative-bg,#2c1a20)] text-[#ff9aa6]' : 'bg-ink text-ground')}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

export function Kbd({ children }) {
  return <kbd className="rounded-md bg-raised2 px-1.5 py-0.5 font-sans text-small text-muted">{children}</kbd>;
}

export function CloseButton({ onClick, label = t('Fechar') }) {
  return <IconButton label={label} onClick={onClick}><X size={16} /></IconButton>;
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-card bg-surface p-6">
      <div className="text-section font-semibold text-ink">{title}</div>
      <div className="max-w-[46ch] text-body text-muted">{children}</div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Text that becomes an input on double-click / click. */
export function InlineEdit({ value, onSave, className, inputClassName, placeholder }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  if (!editing) {
    return (
      <button type="button" className={cx('max-w-full truncate text-left', className)} onClick={() => setEditing(true)} title={t('Clicar para editar')}>
        {value || <span className="text-faint">{placeholder}</span>}
      </button>
    );
  }
  const commit = () => { setEditing(false); if (v.trim() && v !== value) onSave(v.trim()); else setV(value); };
  return (
    <input
      autoFocus
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setV(value); setEditing(false); } }}
      className={cx('w-full rounded-lg bg-raised px-2 outline-none', inputClassName)}
    />
  );
}
