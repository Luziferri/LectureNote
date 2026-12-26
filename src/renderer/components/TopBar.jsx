import React from 'react';
import { Search, Download, Copy, MoreHorizontal, FileDown, FileText, Trash2, Mic, Upload, Sparkles } from 'lucide-react';
import { useStore } from '../store.js';
import { sc } from '../lib/format.js';
import { Button, IconButton, Kbd, Menu } from './ui.jsx';
import { t } from '../lib/i18n.js';

/** 64px bar over the content: global search (⌘K), the main job, and per-lecture export. */
export default function TopBar() {
  const tab = useStore((s) => s.tabs.find((t) => t.key === s.activeKey));
  const recording = useStore((s) => s.recording);
  const s = useStore.getState();
  const noteId = tab?.kind === 'note' ? tab.id : null;
  const folderId = tab?.kind === 'folder' ? tab.id : undefined;

  return (
    <div className="flex h-16 shrink-0 items-center gap-3 px-7">
      <button
        type="button"
        onClick={() => useStore.setState({ searchOpen: true })}
        className="flex h-10 w-full max-w-[460px] items-center gap-2.5 rounded-full bg-surface px-4 text-body text-faint transition-colors hover:bg-raised"
      >
        <Search size={16} />
        <span className="flex-1 text-left">{t('Pesquisar ou perguntar')}</span>
        <Kbd>{sc('⌘K')}</Kbd>
      </button>
      <div className="flex-1" />
      {noteId ? (
        <>
          <Menu
            align="right"
            width={250}
            trigger={() => <Button variant="secondary"><Download size={16} />{t('Exportar')}</Button>}
            items={[
              { header: t('Aula completa') },
              { label: 'Markdown (.md)', icon: FileText, hint: sc('⇧⌘E'), onClick: () => s.exportNote(noteId, 'md', 'all') },
              { label: 'PDF', icon: FileDown, hint: sc('⌘P'), onClick: () => s.exportNote(noteId, 'pdf', 'all') },
              'sep',
              { header: t('Só o resumo') },
              { label: t('Resumo em Markdown'), icon: FileText, onClick: () => s.exportNote(noteId, 'md', 'summary') },
              { label: t('Resumo em PDF'), icon: FileDown, onClick: () => s.exportNote(noteId, 'pdf', 'summary') },
            ]}
          />
          <Menu
            align="right"
            width={240}
            trigger={() => <IconButton label={t('Copiar')} size="lg" className="bg-surface"><Copy size={16} /></IconButton>}
            items={[
              { label: t('Copiar resumo'), icon: Sparkles, onClick: () => s.exportNote(noteId, 'copy', 'summary') },
              { label: t('Copiar transcrição'), icon: FileText, onClick: () => s.exportNote(noteId, 'copy', 'transcript') },
              { label: t('Copiar tudo'), icon: Copy, onClick: () => s.exportNote(noteId, 'copy', 'all') },
            ]}
          />
          <Menu
            align="right"
            width={220}
            trigger={() => <IconButton label={t('Mais')} size="lg" className="bg-surface"><MoreHorizontal size={16} /></IconButton>}
            items={[
              { label: t('Apagar aula'), icon: Trash2, danger: true, disabled: recording?.noteId === noteId, onClick: () => { if (confirm(t('Apagar esta aula, o áudio e as notas? Não é possível desfazer.'))) s.deleteNote(noteId); } },
            ]}
          />
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={() => s.importAudio(folderId)}><Upload size={16} />{t('Importar áudio')}</Button>
          <Button variant="primary" onClick={() => s.newLecture({ folderId })} disabled={!!recording}>
            <Mic size={16} />{t('Gravar aula')}
          </Button>
        </>
      )}
    </div>
  );
}
