import React from 'react';
import { Plus, X, PanelLeft, FileText, Home as HomeIcon, MessageSquare, Folder } from 'lucide-react';
import { useStore } from '../store.js';
import { sc, IS_MAC } from '../lib/format.js';
import { cx, IconButton } from './ui.jsx';
import { t } from '../lib/i18n.js';

function tabInfo(tab, notes, folders) {
  if (tab.kind === 'note') return { icon: FileText, title: notes.find((n) => n.id === tab.id)?.title || t('Aula') };
  if (tab.kind === 'chat') return { icon: MessageSquare, title: t('AI Chat') };
  if (tab.kind === 'folder') return { icon: Folder, title: folders.find((f) => f.id === tab.id)?.name || t('Pasta') };
  return { icon: HomeIcon, title: t('Home') };
}

/** Native-looking title bar: traffic lights (hiddenInset) live in the left 80px. */
export default function TitleBar() {
  const tabs = useStore((s) => s.tabs);
  const activeKey = useStore((s) => s.activeKey);
  const notes = useStore((s) => s.notes);
  const folders = useStore((s) => s.folders);
  const recording = useStore((s) => s.recording);
  const { openTab, closeTab } = useStore.getState();

  return (
    <header className={cx('drag flex h-11 shrink-0 items-center gap-1 border-b border-rule', IS_MAC ? 'pl-[84px] pr-3' : 'pl-3 pr-[150px]')}>
      <IconButton label={sc(t('Barra lateral (⌘⌥S)'))} size="sm" onClick={() => useStore.setState((s) => ({ sidebarOpen: !s.sidebarOpen }))}>
        <PanelLeft size={16} />
      </IconButton>
      <div className="ml-2 flex min-w-0 items-center gap-1 overflow-x-auto" role="tablist">
        {tabs.map((tab) => {
          const { icon: Icon, title } = tabInfo(tab, notes, folders);
          const active = tab.key === activeKey;
          const isRec = tab.kind === 'note' && recording?.noteId === tab.id;
          return (
            <div
              key={tab.key}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onClick={() => useStore.setState({ activeKey: tab.key })}
              onKeyDown={(e) => e.key === 'Enter' && useStore.setState({ activeKey: tab.key })}
              onAuxClick={(e) => e.button === 1 && closeTab(tab.key)}
              className={cx(
                'no-drag group flex h-8 min-w-[120px] max-w-[220px] cursor-default items-center gap-2 rounded-full pl-3 pr-1.5 text-body transition-colors',
                active ? 'bg-surface text-ink' : 'text-muted hover:bg-hover hover:text-ink',
              )}
            >
              {isRec ? (
                <span className="relative flex h-3.5 w-3.5 items-center justify-center" title={recording.state === 'paused' ? t('Em pausa') : t('A gravar')}>
                  <span className={cx('h-2 w-2 rounded-full bg-danger', recording.state !== 'paused' && 'rec-dot')} />
                </span>
              ) : <Icon size={14} className="shrink-0" />}
              <span className="flex-1 truncate">{title}</span>
              <button
                type="button"
                aria-label={t('Fechar {title}', { title })}
                onClick={(e) => { e.stopPropagation(); closeTab(tab.key); }}
                className={cx('flex h-5 w-5 items-center justify-center rounded-full text-faint hover:bg-raised2 hover:text-ink', active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>
      <IconButton label={sc(t('Novo separador (⌘T)'))} size="sm" onClick={() => openTab('home')}>
        <Plus size={16} />
      </IconButton>
      <div className="flex-1 self-stretch" />
    </header>
  );
}
