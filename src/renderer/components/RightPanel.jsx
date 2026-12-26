import React from 'react';
import { ChevronsRight, Highlighter, MessageSquareText, Image as ImageIcon, Trash2, Sparkles, Loader2, RefreshCw } from 'lucide-react';
import { useStore } from '../store.js';
import { Button, IconButton, cx } from './ui.jsx';
import ChatThread from './ChatThread.jsx';
import { fmtTime, mediaUrl, sc } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const QUICK = [
  { label: 'Resumir tópicos principais', prompt: 'Resume os tópicos principais desta aula numa lista curta, com o minuto de cada um.' },
  { label: 'Catch me up · últimos 5 min', prompt: 'Distraí-me. O que foi dito nos últimos 5 minutos? Resume em 3 a 5 pontos com os minutos.', mode: 'catchup' },
  { label: 'Possíveis perguntas de exame', prompt: 'Com base nesta aula, escreve 6 possíveis perguntas de exame (mistura de desenvolvimento e escolha múltipla), cada uma com uma resposta modelo curta e o minuto onde o tema foi explicado.' },
];

function Outline({ noteId, data }) {
  const busy = useStore((s) => s.outlineBusy[noteId]);
  const playback = useStore((s) => s.playback);
  const recording = useStore((s) => s.recording);
  const { jumpTo, generateOutline } = useStore.getState();
  const s = data.note.summary;
  const now = recording?.noteId === noteId ? recording.elapsedMs : playback.noteId === noteId ? playback.tMs : -1;
  if (!s) {
    const enough = data.segments.filter((x) => x.kind === 'text').reduce((n, x) => n + x.text.length, 0) > 200;
    return (
      <div className="px-5 py-4">
        <div className="text-section font-semibold">{t('Índice automático')}</div>
        <p className="mt-1 text-body text-muted">
          {enough ? t('Há texto suficiente para gerar o índice da aula com timestamps.') : t('O índice aparece quando houver alguns minutos de aula. Durante a gravação atualiza-se sozinho a cada ~3 minutos.')}
        </p>
        <Button className="mt-4" variant="primary" disabled={!enough || busy} onClick={() => generateOutline(noteId)}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}{busy ? t('A gerar…') : t('Gerar índice')}
        </Button>
      </div>
    );
  }
  const currentIdx = s.sections.reduce((acc, sec, i) => (now >= sec.start_ms ? i : acc), -1);
  return (
    <div className="h-full overflow-y-auto px-5 pb-6">
      <div className="flex items-center justify-between py-3">
        <span className="text-small text-faint">{s.sections.length} {s.sections.length === 1 ? t('secção') : t('secções')}</span>
        <button type="button" onClick={() => generateOutline(noteId)} disabled={busy} className="inline-flex items-center gap-1 text-small text-muted hover:text-ink disabled:opacity-50">
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''} />{busy ? t('A atualizar') : t('Atualizar')}
        </button>
      </div>
      <ol className="space-y-1">
        {s.sections.map((sec, i) => (
          <li key={i}>
            <button type="button" onClick={() => jumpTo(noteId, sec.start_ms)} className={cx('w-full rounded-2xl px-3 py-3 text-left transition-colors hover:bg-raised', i === currentIdx && 'bg-raised')}>
              <div className="flex items-baseline gap-3">
                <span className={cx('tnum w-11 shrink-0 text-small', i === currentIdx ? 'text-accent-ink' : 'text-faint')}>{fmtTime(sec.start_ms)}</span>
                <span className="text-body font-semibold text-ink">{sec.title}</span>
              </div>
              <ul className="mt-1.5 space-y-1 pl-14">
                {sec.bullets.map((b, j) => <li key={j} className="text-body text-muted">{b}</li>)}
              </ul>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

const KIND = {
  highlight: { icon: Highlighter, label: 'Destaque' },
  comment: { icon: MessageSquareText, label: 'Nota' },
  image: { icon: ImageIcon, label: 'Slide' },
};

function Comments({ noteId, data }) {
  const { jumpTo, removeAnnotation } = useStore.getState();
  const segById = new Map(data.segments.map((x) => [x.id, x]));
  const counts = data.annotations.reduce((m, a) => ({ ...m, [a.kind]: (m[a.kind] || 0) + 1 }), {});
  if (!data.annotations.length) {
    return (
      <div className="px-5 py-4">
        <div className="text-section font-semibold">{t('Sem destaques nem notas')}</div>
        <p className="mt-1 text-body text-muted">{t('Durante a aula, usa os botões à direita do «Parar» para destacar o momento, escrever uma nota ligada ao minuto ou anexar o slide. Tudo aparece aqui.')}</p>
      </div>
    );
  }
  return (
    <div className="h-full overflow-y-auto px-3 pb-6">
      <div className="flex gap-4 px-2 py-3 text-small text-faint">
        <span><span className="tnum text-ink">{counts.highlight || 0}</span> {counts.highlight === 1 ? t('destaque') : t('destaques')}</span>
        <span><span className="tnum text-ink">{counts.comment || 0}</span> {counts.comment === 1 ? t('nota') : t('notas')}</span>
        <span><span className="tnum text-ink">{counts.image || 0}</span> {counts.image === 1 ? t('slide') : t('slides')}</span>
      </div>
      <ul className="space-y-1">
        {data.annotations.map((a) => {
          const K = KIND[a.kind] || KIND.comment;
          const seg = a.segment_id ? segById.get(a.segment_id) : null;
          return (
            <li key={a.id} className="group relative">
              <button type="button" onClick={() => jumpTo(noteId, a.t_ms, { segmentId: a.segment_id })} className="flex w-full gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-raised">
                <K.icon size={15} className={cx('mt-0.5 shrink-0', a.kind === 'highlight' ? 'text-accent-ink' : 'text-muted')} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-small">
                    <span className="font-medium text-ink">{t(K.label)}</span>
                    <span className="tnum text-faint">{fmtTime(a.t_ms)}</span>
                  </div>
                  {a.kind === 'comment' && <p className="mt-1 text-body text-ink">{a.text}</p>}
                  {a.kind === 'image' && a.image_path && <img src={mediaUrl(a.image_path)} alt="" className="mt-2 max-h-28 rounded-lg" />}
                  {a.kind !== 'image' && seg?.text && <p className="mt-1 line-clamp-2 text-body text-muted">{seg.text}</p>}
                  {a.kind === 'highlight' && !seg && <p className="mt-1 text-body text-faint">{t('Momento sem texto transcrito')}</p>}
                </div>
              </button>
              <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100">
                <IconButton size="sm" label={t('Apagar')} onClick={() => removeAnnotation(noteId, a.id)}><Trash2 size={13} /></IconButton>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function RightPanel({ noteId, data }) {
  const tab = useStore((s) => s.rightTab);
  const { jumpTo } = useStore.getState();
  const n = data.annotations.length;
  return (
    <aside className="flex w-[400px] min-w-0 shrink-0 flex-col overflow-hidden rounded-card bg-surface">
      <div className="flex h-14 shrink-0 items-center gap-5 border-b border-rule px-5" role="tablist">
        {[['chat', t('AI Chat')], ['outline', t('Outline')], ['comments', `${t('Comments')}${n ? ` ${n}` : ''}`]].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => useStore.setState({ rightTab: id })}
            className={cx('relative h-full text-body font-medium transition-colors', tab === id ? 'text-ink' : 'text-faint hover:text-ink')}
          >
            {label}
            {tab === id && <span className="absolute inset-x-0 bottom-0 h-px bg-ink" />}
          </button>
        ))}
        <div className="flex-1" />
        <IconButton label={sc(t('Recolher painel (⌘⌥B)'))} onClick={() => useStore.setState({ rightOpen: false })}><ChevronsRight size={16} /></IconButton>
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'chat' && (
          <ChatThread
            noteId={noteId}
            quick={QUICK}
            contextLabel="@Note"
            placeholder={t('Pergunta qualquer coisa sobre esta aula')}
            onStamp={(ms) => jumpTo(noteId, ms)}
          />
        )}
        {tab === 'outline' && <Outline noteId={noteId} data={data} />}
        {tab === 'comments' && <Comments noteId={noteId} data={data} />}
      </div>
    </aside>
  );
}
