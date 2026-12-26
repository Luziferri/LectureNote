import React from 'react';
import { useStore } from '../store.js';
import ChatThread from './ChatThread.jsx';
import { t } from '../lib/i18n.js';

const QUICK = [
  { label: 'O que estudei esta semana?', prompt: 'Faz um resumo do que estudei nas aulas desta semana, agrupado por cadeira.' },
  { label: 'Plano de revisão para o exame', prompt: 'Cria um plano de revisão de 7 dias com base em todas as aulas gravadas, indicando que aulas rever em cada dia.' },
  { label: 'Ligar conceitos entre aulas', prompt: 'Que conceitos aparecem em mais do que uma aula? Explica como se relacionam e indica as aulas e os minutos.' },
];

/** Global AI Chat: crosses every recorded lecture (summaries + full-text retrieval). */
export default function GlobalChat() {
  const stats = useStore((s) => s.stats);
  const notes = useStore((s) => s.notes);
  return (
    <div className="flex h-full min-h-0 flex-col pb-[14px] pr-[14px]">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-card bg-surface">
        <div className="px-7 pt-6">
          <h1 className="text-title font-semibold tracking-[-0.01em]">{t('AI Chat')}</h1>
          <p className="mt-1 text-body text-muted">
            {t('Pergunta sobre')} <span className="tnum text-ink">{stats.notes}</span> {stats.notes === 1 ? t('aula gravada') : t('aulas gravadas')}{t('. As respostas dizem de que aula e de que minuto vem cada informação.')}
          </p>
        </div>
        <div className="min-h-0 flex-1">
          <ChatThread
            noteId={null}
            wide
            quick={notes.length ? QUICK : []}
            contextLabel={t('Todas as aulas')}
            placeholder={t('Ex.: Onde é que o professor explicou a elasticidade da procura?')}
          />
        </div>
      </div>
    </div>
  );
}
