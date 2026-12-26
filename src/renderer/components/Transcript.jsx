import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Highlighter, MessageSquarePlus, Copy, Pencil, ArrowDown, Trash2, X } from 'lucide-react';
import { useStore } from '../store.js';
import { Avatar, IconButton, cx } from './ui.jsx';
import { fmtTime, mediaUrl } from '../lib/format.js';
import { t } from '../lib/i18n.js';

function SpeakerName({ noteId, name }) {
  const [editing, setEditing] = useState(false);
  const { renameSpeaker } = useStore.getState();
  if (editing) {
    return (
      <input
        autoFocus
        defaultValue={name}
        onBlur={(e) => { setEditing(false); renameSpeaker(noteId, name, e.target.value.trim()); }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
        className="h-6 w-40 rounded-md bg-raised px-1.5 text-body font-semibold outline-none"
      />
    );
  }
  return (
    <button type="button" onClick={() => setEditing(true)} title={t('Mudar o nome do orador em toda a aula')} className="text-body font-semibold text-ink hover:underline">
      {name}
    </button>
  );
}

function SegmentText({ seg, noteId, editing, setEditing, provisional }) {
  const { updateSegment } = useStore.getState();
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (editing && ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = `${ref.current.scrollHeight}px`;
      ref.current.focus();
    }
  }, [editing]);
  if (editing) {
    return (
      <textarea
        ref={ref}
        defaultValue={seg.text}
        onInput={(e) => { e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }}
        onBlur={(e) => { setEditing(false); if (e.target.value.trim() !== seg.text) updateSegment(noteId, seg.id, { text: e.target.value.trim() }); }}
        onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.blur(); }}
        className="mt-1 w-full resize-none rounded-xl bg-raised px-3 py-2 text-read text-ink outline-none"
      />
    );
  }
  return (
    <p className={cx('selectable mt-1 text-read transition-colors duration-500', provisional ? 'text-muted' : 'text-ink')} title={provisional ? t('Texto provisório: é corrigido quando o parágrafo terminar') : undefined}>
      {seg.highlighted ? <span className="hl-mark">{seg.text}</span> : seg.text}
    </p>
  );
}

function Lightbox({ src, onClose }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-10" onClick={onClose}>
      <img src={src} alt={t('Slide anexado')} className="max-h-full max-w-full rounded-xl" />
      <IconButton label={t('Fechar')} className="absolute right-5 top-5 text-white" onClick={onClose}><X size={18} /></IconButton>
    </div>
  );
}

export default function Transcript({ noteId, data }) {
  const recording = useStore((s) => s.recording);
  const playback = useStore((s) => s.playback);
  const jump = useStore((s) => s.jump);
  const { toggleHighlight, removeAnnotation, jumpTo } = useStore.getState();
  const scroller = useRef(null);
  const [follow, setFollow] = useState(true);
  const [editing, setEditing] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const [lightbox, setLightbox] = useState(null);

  const isRec = recording?.noteId === noteId;
  const { segments, annotations } = data;
  const lastTextId = useMemo(() => [...segments].reverse().find((x) => x.kind === 'text')?.id, [segments]);

  const commentsBySeg = useMemo(() => {
    const m = new Map();
    for (const a of annotations) {
      if (a.kind !== 'comment') continue;
      const key = a.segment_id ?? 'orphan';
      m.set(key, [...(m.get(key) || []), a]);
    }
    return m;
  }, [annotations]);

  const currentId = useMemo(() => {
    if (playback.noteId !== noteId || !playback.playing) return null;
    let cur = null;
    for (const s of segments) if (s.kind === 'text' && s.start_ms <= playback.tMs + 300) cur = s.id;
    return cur;
  }, [playback, segments, noteId]);

  // Follow the live edge while recording, unless the student scrolled up to read.
  useEffect(() => {
    const el = scroller.current;
    if (el && isRec && follow) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [segments.length, segments[segments.length - 1]?.text, isRec, follow]);

  useEffect(() => {
    if (!jump || jump.noteId !== noteId) return;
    let target = jump.segmentId ? segments.find((s) => s.id === jump.segmentId) : null;
    if (!target) for (const s of segments) if (s.start_ms <= jump.tMs + 500) target = s;
    if (!target) return;
    const el = document.getElementById(`seg-${target.id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFollow(false);
    setFlashId(target.id);
    const t = setTimeout(() => setFlashId(null), 1700);
    return () => clearTimeout(t);
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!currentId) return;
    const el = document.getElementById(`seg-${currentId}`);
    const box = scroller.current;
    if (!el || !box) return;
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.top < b.top + 40 || r.bottom > b.bottom - 160) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentId]);

  const onScroll = (e) => {
    const el = e.currentTarget;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (nearBottom !== follow) setFollow(nearBottom);
  };

  const copy = (text) => { navigator.clipboard.writeText(text); useStore.getState().toast(t('Parágrafo copiado')); };

  return (
    <div className="relative h-full">
      <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto px-7 pb-44 pt-5">
        {!segments.length && (
          <div className="max-w-[560px] py-8">
            <div className="text-section font-semibold">{isRec ? t('A ouvir a aula…') : t('Sem transcrição')}</div>
            <p className="mt-1 text-body text-muted">
              {isRec
                ? t('O texto aparece aqui a cada 4 segundos, transcrito no teu computador pelo Whisper. Podes destacar, comentar ou anexar o slide a qualquer momento na barra de baixo.')
                : t('Esta aula ainda não tem texto. Carrega em «Gravar» na barra de baixo para começar.')}
            </p>
          </div>
        )}

        <div className="max-w-[760px] space-y-1">
          {segments.map((seg) => {
            if (seg.kind === 'image') {
              return (
                <figure key={seg.id} id={`seg-${seg.id}`} className={cx('rise rounded-2xl py-3 pl-11', flashId === seg.id && 'flash')}>
                  <button type="button" onClick={() => setLightbox(mediaUrl(seg.image_path))} className="block overflow-hidden rounded-xl bg-surface">
                    <img src={mediaUrl(seg.image_path)} alt={t('Slide anexado aos {time}', { time: fmtTime(seg.start_ms) })} className="max-h-[340px] w-auto max-w-full object-contain" />
                  </button>
                  <figcaption className="mt-1.5 flex items-center gap-2 text-small text-faint">
                    <button type="button" className="tnum hover:text-ink" onClick={() => jumpTo(noteId, seg.start_ms, { segmentId: seg.id })}>{fmtTime(seg.start_ms)}</button>
                    <span>{t('Slide anexado')}</span>
                  </figcaption>
                </figure>
              );
            }
            const comments = commentsBySeg.get(seg.id) || [];
            const provisional = isRec && seg.id === lastTextId;
            const isCurrent = currentId === seg.id;
            return (
              <div
                key={seg.id}
                id={`seg-${seg.id}`}
                className={cx('group relative rounded-2xl px-3 py-3 transition-colors', isCurrent ? 'bg-surface' : 'hover:bg-[var(--hover)]', flashId === seg.id && 'flash')}
                style={{ marginLeft: -12 }}
              >
                <div className="flex gap-3">
                  <Avatar name={seg.speaker} />
                  <div className="min-w-0 flex-1">
                    <div className="flex h-7 items-center gap-2.5">
                      <SpeakerName noteId={noteId} name={seg.speaker} />
                      <button type="button" onClick={() => jumpTo(noteId, seg.start_ms, { segmentId: seg.id })} className="tnum text-small text-faint hover:text-accent-ink" title={t('Ir para este momento (carrega em ▶ ou espaço para ouvir)')}>
                        {fmtTime(seg.start_ms)}
                      </button>
                    </div>
                    <SegmentText seg={seg} noteId={noteId} provisional={provisional} editing={editing === seg.id} setEditing={(v) => setEditing(v ? seg.id : null)} />
                    {comments.map((c) => (
                      <div key={c.id} className="group/c mt-2 flex items-start gap-2.5 rounded-xl bg-surface px-3 py-2">
                        <span className="mt-1 h-3.5 w-[3px] shrink-0 rounded-full bg-accent" />
                        <p className="selectable flex-1 text-body text-ink">{c.text}</p>
                        <span className="tnum pt-0.5 text-small text-faint">{fmtTime(c.t_ms)}</span>
                        <button type="button" aria-label={t('Apagar nota')} onClick={() => removeAnnotation(noteId, c.id)} className="pt-0.5 text-faint opacity-0 hover:text-danger group-hover/c:opacity-100"><Trash2 size={13} /></button>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="absolute right-2 top-2 hidden items-center gap-0.5 rounded-full bg-raised p-0.5 group-hover:flex">
                  <IconButton size="sm" label={seg.highlighted ? t('Remover destaque') : t('Destacar')} active={!!seg.highlighted} onClick={() => toggleHighlight(noteId, seg)}><Highlighter size={14} /></IconButton>
                  <IconButton size="sm" label={t('Comentar')} onClick={() => useStore.setState({ commentDraft: { noteId, tMs: seg.start_ms, segmentId: seg.id } })}><MessageSquarePlus size={14} /></IconButton>
                  <IconButton size="sm" label={t('Editar texto')} onClick={() => setEditing(seg.id)}><Pencil size={14} /></IconButton>
                  <IconButton size="sm" label={t('Copiar')} onClick={() => copy(seg.text)}><Copy size={14} /></IconButton>
                </div>
              </div>
            );
          })}

          {isRec && (
            <div className="flex items-center gap-3 py-3 pl-11 text-small text-faint" aria-live="polite">
              {recording.state === 'paused' ? t('Gravação em pausa')
                : recording.state === 'finishing' ? t('A terminar a transcrição…')
                  : recording.pending > 0 ? <span className="typing-caret">{t('A transcrever')}</span>
                    : recording.muted ? t('Microfone silenciado') : <span className="typing-caret">{t('A ouvir')}</span>}
            </div>
          )}
        </div>
      </div>

      {isRec && !follow && (
        <button
          type="button"
          onClick={() => { setFollow(true); scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }}
          className="rise absolute bottom-36 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-small font-medium text-ground shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
        >
          <ArrowDown size={14} /> {t('Voltar ao vivo')}
        </button>
      )}
      {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
