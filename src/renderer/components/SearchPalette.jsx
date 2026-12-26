import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, FileText, Sparkles, CornerDownLeft, Mic } from 'lucide-react';
import { useStore } from '../store.js';
import { Kbd, Modal, cx } from './ui.jsx';
import { fmtTime, fmtShortDate, fmtDuration, sc } from '../lib/format.js';
import { t } from '../lib/i18n.js';

function Snip({ text }) {
  const parts = text.split(/(\[\[.*?\]\])/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith('[[') ? <mark key={i} className="hl-mark text-ink">{p.slice(2, -2)}</mark> : <span key={i}>{p}</span>))}
    </>
  );
}

/** ⌘K — instant search across every transcript and summary, plus "ask the AI". */
export default function SearchPalette() {
  const open = useStore((s) => s.searchOpen);
  const notes = useStore((s) => s.notes);
  const lang = useStore((s) => s.lang);
  const [q, setQ] = useState('');
  const [res, setRes] = useState({ notes: [], segments: [] });
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const close = () => { useStore.setState({ searchOpen: false }); setQ(''); };

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 10); }, [open]);
  useEffect(() => {
    if (!q.trim()) { setRes({ notes: [], segments: [] }); return; }
    let alive = true;
    const t = setTimeout(async () => { const r = await window.ln.search(q); if (alive) { setRes(r); setSel(0); } }, 90);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  const items = useMemo(() => {
    const s = useStore.getState();
    const out = [];
    if (!q.trim()) {
      out.push({ key: 'new', icon: Mic, title: t('Gravar nova aula'), meta: sc('⌘N'), run: () => s.newLecture({}) });
      for (const n of notes.slice(0, 6)) out.push({ key: `r${n.id}`, icon: FileText, title: n.title, meta: `${fmtShortDate(n.created_at)} · ${fmtDuration(n.duration_ms)}`, run: () => s.openTab('note', n.id) });
      return out;
    }
    out.push({
      key: 'ask', icon: Sparkles, title: <>{t('Perguntar à IA:')} <span className="text-ink">«{q}»</span></>, meta: t('Todas as aulas'),
      run: () => { s.navigate('chat'); setTimeout(() => window.dispatchEvent(new CustomEvent('ln:ask', { detail: q })), 50); },
    });
    for (const n of res.notes) out.push({ key: `n${n.id}`, icon: FileText, title: n.title, sub: n.overview, meta: fmtShortDate(n.created_at), run: () => s.openTab('note', n.id) });
    for (const seg of res.segments) {
      out.push({
        key: `s${seg.id}`, title: <Snip text={seg.snip} />, sub: seg.title, meta: fmtTime(seg.start_ms), stamp: true,
        run: () => { s.openTab('note', seg.note_id); setTimeout(() => s.jumpTo(seg.note_id, seg.start_ms, { segmentId: seg.id, play: false }), 350); },
      });
    }
    return out;
  }, [q, res, notes, lang]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(items.length - 1, x + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
    if (e.key === 'Enter' && items[sel]) { e.preventDefault(); items[sel].run(); close(); }
  };

  return (
    <Modal open={open} onClose={close} width={680} label={t('Pesquisar')}>
      <div className="flex h-14 items-center gap-3 px-5">
        <Search size={18} className="text-faint" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          placeholder={t('Pesquisar em todas as transcrições e resumos…')}
          className="flex-1 bg-transparent text-section text-ink outline-none placeholder:text-faint"
          aria-label={t('Pesquisar')}
        />
        <Kbd>esc</Kbd>
      </div>
      <div className="max-h-[52vh] overflow-y-auto border-t border-rule p-2">
        {!q.trim() && <div className="px-3 pb-1 pt-2 text-small text-faint">{t('Recentes')}</div>}
        {q.trim() && !res.notes.length && !res.segments.length && (
          <div className="px-3 pb-1 pt-2 text-small text-faint">{t('Nada encontrado nas transcrições. Podes perguntar à IA.')}</div>
        )}
        {items.map((it, i) => (
          <button
            key={it.key}
            type="button"
            onMouseEnter={() => setSel(i)}
            onClick={() => { it.run(); close(); }}
            className={cx('flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left', i === sel ? 'bg-raised' : '')}
          >
            {it.icon ? <it.icon size={16} className="mt-0.5 shrink-0 text-muted" /> : <span className="w-4 shrink-0" />}
            <div className="min-w-0 flex-1">
              <div className={cx('text-body', it.stamp ? 'text-muted' : 'truncate text-ink')}>{it.title}</div>
              {it.sub && <div className="mt-0.5 truncate text-small text-faint">{it.sub}</div>}
            </div>
            <span className="tnum shrink-0 pt-0.5 text-small text-faint">{it.meta}</span>
            {i === sel && <CornerDownLeft size={14} className="mt-1 shrink-0 text-faint" />}
          </button>
        ))}
      </div>
    </Modal>
  );
}
