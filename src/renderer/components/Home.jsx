import React, { useMemo } from 'react';
import { MoreHorizontal, FolderInput, Trash2, MessageSquareText, Highlighter, Loader2, AudioLines } from 'lucide-react';
import { useStore } from '../store.js';
import { Button, EmptyState, IconButton, Menu, cx } from './ui.jsx';
import { dayLabel, fmtClock, fmtDuration, sc } from '../lib/format.js';
import { t } from '../lib/i18n.js';

function SetupNotice() {
  const whisper = useStore((s) => s.whisper);
  const settings = useStore((s) => s.settings);
  const providersMeta = useStore((s) => s.providersMeta);
  const needsWhisper = !whisper?.binary || !whisper?.modelReady;
  // Only a cloud key counts: an enabled-but-not-installed Ollama would hide this help from new users.
  const hasAi = settings.providers.some((p) => p.enabled && providersMeta[p.id]?.needsKey && p.apiKey);
  if (!needsWhisper && hasAi) return null;
  const open = (section) => useStore.setState({ settingsOpen: true, settingsSection: section });
  return (
    <div className="mb-6 flex items-center gap-4 rounded-card bg-surface px-5 py-4">
      <div className="flex-1">
        <div className="text-body font-semibold text-ink">{needsWhisper ? t('Falta preparar a transcrição local') : t('Liga uma IA gratuita para resumos e chat')}</div>
        <div className="mt-0.5 text-body text-muted">
          {needsWhisper
            ? !whisper?.binary ? (/Mac/.test(navigator.platform) ? t('Instala o whisper.cpp com o Homebrew e descarrega um modelo. Demora 2 minutos.') : t('O Whisper não foi encontrado: volta a extrair o zip completo da LectureNote.')) : t('Descarrega o modelo «{model}» ({size}).', { model: whisper.model, size: whisper.models.find((m) => m.id === whisper.model)?.size })
            : t('A transcrição já funciona offline. Para resumos e chat rápidos, cola uma key grátis do Groq (1 minuto, recomendado) ou do Google AI Studio.')}
        </div>
      </div>
      <Button variant="primary" onClick={() => open(needsWhisper ? 'transcription' : 'ai')}>{needsWhisper ? t('Preparar Whisper') : t('Configurar IA')}</Button>
    </div>
  );
}

function NoteRow({ n, folders }) {
  const { navigate, updateNote, deleteNote } = useStore.getState();
  const recording = useStore((s) => s.recording);
  const importing = useStore((s) => s.importing[n.id]);
  const isRec = recording?.noteId === n.id;
  const line2 = n.overview || n.preview;
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => navigate('note', n.id)}
        className="flex w-full items-start gap-4 rounded-2xl px-4 py-3.5 text-left transition-colors hover:bg-surface"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {isRec && <span className={cx('h-2 w-2 shrink-0 rounded-full bg-danger', recording.state === 'recording' && 'rec-dot')} />}
            <span className="truncate text-body font-semibold text-ink">{n.title}</span>
          </div>
          <div className="mt-1 truncate text-body text-muted">
            {importing ? t('A transcrever o ficheiro importado…') : line2 || (isRec ? t('A ouvir…') : t('Sem transcrição'))}
          </div>
          <div className="mt-2 flex items-center gap-3 text-small text-faint">
            <span>{n.folder_name}</span>
            {n.annotation_count > 0 && (
              <span className="inline-flex items-center gap-1"><Highlighter size={12} />{n.annotation_count} {n.annotation_count === 1 ? t('nota') : t('notas')}</span>
            )}
            {n.source === 'import' && <span className="inline-flex items-center gap-1"><AudioLines size={12} />{t('Importada')}</span>}
          </div>
        </div>
        <div className="flex w-[110px] shrink-0 flex-col items-end gap-1 pt-0.5 text-small">
          <span className="tnum text-ink">{importing ? <Loader2 size={14} className="animate-spin text-faint" /> : fmtDuration(n.duration_ms)}</span>
          <span className="tnum text-faint">{fmtClock(n.created_at)}</span>
        </div>
      </button>
      <div className="absolute right-[128px] top-3 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <Menu
          align="right"
          width={230}
          trigger={() => <IconButton label={t('Ações da aula')}><MoreHorizontal size={16} /></IconButton>}
          items={[
            { header: t('Mover para') },
            ...folders.map((f) => ({ label: f.kind === 'channel' ? `# ${f.name}` : f.name, icon: FolderInput, checked: f.id === n.folder_id, onClick: () => updateNote(n.id, { folder_id: f.id }) })),
            'sep',
            { label: t('Apagar aula'), icon: Trash2, danger: true, disabled: isRec, onClick: () => { if (confirm(t('Apagar «{title}»? O áudio e as notas também são apagados.', { title: n.title }))) deleteNote(n.id); } },
          ]}
        />
      </div>
    </div>
  );
}

export default function Home({ folderId }) {
  const notes = useStore((s) => s.notes);
  const folders = useStore((s) => s.folders);
  const recording = useStore((s) => s.recording);
  const lang = useStore((s) => s.lang);
  const { newLecture, importAudio } = useStore.getState();
  const folder = folders.find((f) => f.id === folderId);
  const list = useMemo(() => (folderId ? notes.filter((n) => n.folder_id === folderId) : notes), [notes, folderId]);

  const groups = useMemo(() => {
    const m = new Map();
    for (const n of list) {
      const k = dayLabel(n.created_at);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(n);
    }
    return [...m.entries()];
  }, [list, lang]);

  const weekMs = Date.now() - 7 * 86400000;
  const thisWeek = list.filter((n) => n.created_at >= weekMs);
  const weekDur = thisWeek.reduce((a, n) => a + n.duration_ms, 0);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-7 pb-16 pt-4">
        <div className="mb-6 flex items-end justify-between gap-6">
          <div>
            <h1 className="text-title font-semibold tracking-[-0.01em]">{folder ? (folder.kind === 'channel' ? `# ${folder.name}` : folder.name) : t('Todas as aulas')}</h1>
            <p className="mt-1 text-body text-muted">
              {list.length
                ? <>{list.length} {list.length === 1 ? t('aula') : t('aulas')} · <span className="tnum">{thisWeek.length}</span> {t('esta semana,')} <span className="tnum">{fmtDuration(weekDur)}</span> {t('gravados')}</>
                : t('Ainda não há aulas aqui.')}
            </p>
          </div>
        </div>

        <SetupNotice />

        {!list.length && (
          <EmptyState
            title={folder ? t('Nenhuma aula em {name}', { name: folder.name }) : t('Grava a tua primeira aula')}
            action={(
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => newLecture({ folderId })} disabled={!!recording}>{t('Gravar aula')} · {sc('⌘N')}</Button>
                <Button onClick={() => importAudio(folderId)}>{t('Importar áudio')}</Button>
              </div>
            )}
          >
            {t('O LectureNote transcreve no teu computador, sem internet e sem limite de minutos. Durante a aula podes destacar momentos, escrever notas e anexar o slide que está no ecrã.')}
          </EmptyState>
        )}

        {groups.map(([day, items]) => (
          <section key={day} className="mb-6">
            <h2 className="mb-1 px-4 text-small font-medium text-faint">{day}</h2>
            <div>{items.map((n) => <NoteRow key={n.id} n={n} folders={folders} />)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

export { MessageSquareText };
