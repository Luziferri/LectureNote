import React, { useEffect, useState } from 'react';
import { ChevronsLeft, Sparkles, RefreshCw, Loader2, Hash, Folder, Languages, Copy, AlignLeft, ListOrdered, Users, Undo2 } from 'lucide-react';
import { useStore } from '../store.js';
import { Button, InlineEdit, Menu, cx } from './ui.jsx';
import { fmtDuration, fmtTime, dayLabel, fmtClock } from '../lib/format.js';
import Transcript from './Transcript.jsx';
import ControlBar from './ControlBar.jsx';
import RightPanel from './RightPanel.jsx';
import { t } from '../lib/i18n.js';

const LANGS = [
  { id: 'auto', label: 'Deteção automática' },
  { id: 'pt', label: 'Português (Portugal)' },
  { id: 'pt-BR', label: 'Português (Brasil)' },
  { id: 'en', label: 'English' },
  { id: 'nl', label: 'Nederlands' },
];

export function Summary({ noteId, data }) {
  const busy = useStore((s) => s.outlineBusy[noteId]);
  const { generateOutline, jumpTo } = useStore.getState();
  const s = data.note.summary;
  const words = data.segments.reduce((n, x) => n + (x.text ? x.text.split(/\s+/).length : 0), 0);
  if (!s) {
    return (
      <div className="max-w-[640px] py-6">
        <h2 className="text-section font-semibold">{t('Ainda sem resumo')}</h2>
        <p className="mt-1 text-body text-muted">
          {words < 40
            ? t('O resumo aparece quando houver alguns minutos de aula transcritos.')
            : t('Há {n} palavras transcritas. O resumo é gerado automaticamente a cada ~3 minutos de gravação e no fim da aula.', { n: words })}
        </p>
        <Button className="mt-4" variant="primary" disabled={busy || words < 40} onClick={() => generateOutline(noteId)}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
          {busy ? t('A gerar…') : t('Gerar resumo agora')}
        </Button>
      </div>
    );
  }
  return (
    <div className="selectable max-w-[680px] pb-40 pt-2">
      <p className="text-read text-ink">{s.overview}</p>
      {s.keywords?.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {s.keywords.map((k) => <span key={k} className="rounded-full bg-raised px-3 py-1 text-small text-ink">{k}</span>)}
        </div>
      )}
      {s.action_items?.length > 0 && (
        <section className="mt-8">
          <h3 className="text-section font-semibold">{t('Tarefas e avisos')}</h3>
          <ul className="mt-2 space-y-1.5">
            {s.action_items.map((a, i) => (
              <li key={i} className="flex gap-2.5 text-body text-ink"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />{a}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-8 space-y-6">
        {s.sections.map((sec, i) => (
          <div key={i}>
            <div className="flex items-baseline gap-3">
              <h3 className="text-section font-semibold">{sec.title}</h3>
              <button type="button" onClick={() => jumpTo(noteId, sec.start_ms)} className="tnum text-small text-faint hover:text-accent-ink">{fmtTime(sec.start_ms)}</button>
            </div>
            <ul className="mt-2 space-y-1.5">
              {sec.bullets.map((b, j) => <li key={j} className="flex gap-2.5 text-body text-muted"><span className="mt-[9px] h-px w-2.5 shrink-0 bg-faint" />{b}</li>)}
            </ul>
          </div>
        ))}
      </section>
      <div className="mt-8 flex items-center gap-3 text-small text-faint">
        <span>{data.note.summary_at
          ? t('Gerado às {time} com {ai}', { time: fmtClock(data.note.summary_at), ai: s.provider || t('IA') })
          : t('Gerado com {ai}', { ai: s.provider || t('IA') })}</span>
        <button type="button" onClick={() => generateOutline(noteId)} disabled={busy} className="inline-flex items-center gap-1 hover:text-ink">
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> {t('Atualizar')}
        </button>
      </div>
    </div>
  );
}

export default function NoteView({ noteId }) {
  const data = useStore((s) => s.notesData[noteId]);
  const rightOpen = useStore((s) => s.rightOpen);
  const folders = useStore((s) => s.folders);
  const recording = useStore((s) => s.recording);
  const importing = useStore((s) => s.importing[noteId]);
  const diarizeState = useStore((s) => s.diarize?.[noteId]);
  const { loadNote, updateNote } = useStore.getState();
  const [tab, setTab] = useState('transcript');

  useEffect(() => { if (!data) loadNote(noteId); }, [noteId, data, loadNote]);
  useEffect(() => { window.ln.ai.warm().catch(() => {}); }, [noteId]);
  if (!data) return <div className="p-8 text-muted">{t('A abrir…')}</div>;

  const { note } = data;
  const isRec = recording?.noteId === noteId;
  const duration = isRec ? recording.elapsedMs : note.duration_ms;
  const folder = folders.find((f) => f.id === note.folder_id);
  const lang = LANGS.find((l) => l.id === (note.language || 'auto')) || LANGS[0];

  const setLang = (id) => {
    updateNote(noteId, { language: id });
    if (isRec) window.ln.rec.setLanguage(noteId, id);
  };

  return (
    <div className="flex h-full min-h-0 gap-[14px] pb-[14px] pr-[14px]">
      <section className="relative flex min-w-0 flex-1 flex-col">
        <header className="px-7">
          <InlineEdit
            value={note.title}
            onSave={(t) => updateNote(noteId, { title: t })}
            className="text-title font-semibold tracking-[-0.01em] text-ink"
            inputClassName="h-9 text-title font-semibold"
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted">
            <span>{dayLabel(note.created_at)}, {fmtClock(note.created_at)}</span>
            <span className="tnum">{fmtDuration(duration)}</span>
            <Menu
              width={220}
              trigger={() => (
                <button type="button" className="inline-flex items-center gap-1 hover:text-ink">
                  {folder?.kind === 'channel' ? <Hash size={12} /> : <Folder size={12} />}{folder?.name || t('Sem pasta')}
                </button>
              )}
              items={folders.map((f) => ({ label: f.kind === 'channel' ? `# ${f.name}` : f.name, checked: f.id === note.folder_id, onClick: () => updateNote(noteId, { folder_id: f.id }) }))}
            />
            <Menu
              width={220}
              trigger={() => <button type="button" className="inline-flex items-center gap-1 hover:text-ink"><Languages size={12} />{t(lang.label)}</button>}
              items={[{ header: t('Idioma da transcrição') }, ...LANGS.map((l) => ({ label: t(l.label), checked: l.id === lang.id, onClick: () => setLang(l.id) }))]}
            />
            {importing && (
              <span className="inline-flex items-center gap-1.5 text-ink">
                <Loader2 size={12} className="animate-spin" />
                {importing.phase === 'convert' ? t('A preparar o áudio…') : t('A transcrever {progress}', { progress: importing.totalMs ? `${Math.min(99, Math.round((importing.atMs / importing.totalMs) * 100))}%` : fmtTime(importing.atMs) })}
              </span>
            )}
          </div>
          <div className="mt-4 flex items-center gap-6 border-b border-rule" role="tablist">
            {[['transcript', t('Transcrição')], ['summary', t('Resumo')]].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cx('relative -mb-px pb-2.5 text-body font-medium transition-colors', tab === id ? 'text-ink' : 'text-faint hover:text-ink')}
              >
                {label}
                {tab === id && <span className="absolute inset-x-0 bottom-0 h-px bg-ink" />}
              </button>
            ))}
            <div className="flex-1" />
            {tab === 'transcript' && note.audio_path && !isRec && (
              diarizeState ? (
                <span className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-small text-ink">
                  <Loader2 size={13} className="animate-spin" />
                  {diarizeState.phase === 'models' ? t('A preparar…') : diarizeState.phase === 'voices' ? t('A ouvir as vozes…') : t('A separar a transcrição · {pct}%', { pct: diarizeState.pct })}
                </span>
              ) : data.hasDiarizeBackup ? (
                <button type="button" onClick={() => useStore.getState().undoVoices(noteId)} className="mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-small text-muted hover:bg-hover hover:text-ink" title={t('Voltar à transcrição de antes da separação de vozes')}>
                  <Undo2 size={13} /> {t('Desfazer separação')}
                </button>
              ) : (
                <button type="button" onClick={() => useStore.getState().distinguishVoices(noteId)} className="mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-small text-muted hover:bg-hover hover:text-ink" title={t('Descobre quem fala quando e divide a transcrição por orador (no teu computador, ~1 min por cada 6 min de aula)')}>
                  <Users size={13} /> {t('Distinguir vozes')}
                </button>
              )
            )}
            {tab === 'transcript' && data.segments.some((x) => x.kind === 'text') && (
              <Menu
                align="right"
                width={250}
                trigger={() => (
                  <button type="button" className="mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-small text-muted hover:bg-hover hover:text-ink">
                    <Copy size={13} /> {t('Copiar transcrição')}
                  </button>
                )}
                items={[
                  { label: t('Só o texto'), icon: AlignLeft, onClick: () => useStore.getState().exportNote(noteId, 'copy', 'text') },
                  { label: t('Com oradores e tempos'), icon: ListOrdered, onClick: () => useStore.getState().exportNote(noteId, 'copy', 'transcript') },
                ]}
              />
            )}
            {!rightOpen && (
              <button type="button" onClick={() => useStore.setState({ rightOpen: true })} className="mb-2 inline-flex items-center gap-1.5 text-small text-muted hover:text-ink">
                <ChevronsLeft size={14} /> {t('AI Chat')}
              </button>
            )}
          </div>
        </header>

        <div className="min-h-0 flex-1">
          {tab === 'transcript'
            ? <Transcript noteId={noteId} data={data} />
            : <div className="h-full overflow-y-auto px-7 pt-5"><Summary noteId={noteId} data={data} /></div>}
        </div>

        <ControlBar noteId={noteId} data={data} />
      </section>

      {rightOpen && <RightPanel noteId={noteId} data={data} />}
    </div>
  );
}
