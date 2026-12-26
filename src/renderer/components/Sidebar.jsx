import React, { useState } from 'react';
import { Home, MessageSquare, Hash, Folder, Plus, ChevronDown, ChevronRight, Settings as Gear, Sun, Moon, Trash2, Pencil, Mic } from 'lucide-react';
import { useStore } from '../store.js';
import { cx, IconButton, Menu } from './ui.jsx';
import { fmtDuration, sc } from '../lib/format.js';
import { t } from '../lib/i18n.js';

/** The product's mark: a highlighter stroke under a lowercase "l" — what a student does to a lecture. */
export function LogoMark({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="2" y="13" width="20" height="7" rx="2" fill="var(--accent)" transform="rotate(-6 12 16)" />
      <path d="M9 3v14.5" stroke="var(--text)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M13.5 9.5c2.4 0 3.6 1.4 3.6 3.9v4.1" stroke="var(--text)" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function NavItem({ icon: Icon, label, active, onClick, count, children }) {
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={cx(
          'flex h-[34px] w-full items-center gap-2.5 rounded-xl px-2.5 text-body transition-colors',
          active ? 'bg-active text-ink' : 'text-[#bbb] hover:bg-hover hover:text-ink [[data-theme=light]_&]:text-muted',
        )}
      >
        <Icon size={16} className="shrink-0" />
        <span className="flex-1 truncate text-left">{label}</span>
        {count > 0 && <span className="tnum text-small text-faint group-hover:opacity-0">{count}</span>}
      </button>
      {children}
    </div>
  );
}

function Group({ title, open, onToggle, action, children }) {
  return (
    <div className="mt-5">
      <div className="flex h-7 items-center pl-2.5 pr-1">
        <button type="button" onClick={onToggle} className="flex flex-1 items-center gap-1.5 text-small font-medium text-faint hover:text-ink">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {title}
        </button>
        {action}
      </div>
      {open && <div className="mt-0.5 space-y-px">{children}</div>}
    </div>
  );
}

export default function Sidebar() {
  const folders = useStore((s) => s.folders);
  const stats = useStore((s) => s.stats);
  const theme = useStore((s) => s.settings?.theme);
  const tab = useStore((s) => s.tabs.find((t) => t.key === s.activeKey));
  const whisper = useStore((s) => s.whisper);
  const recording = useStore((s) => s.recording);
  const { navigate, toggleTheme, refreshLists } = useStore.getState();
  const [openCh, setOpenCh] = useState(true);
  const [openF, setOpenF] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState(null);

  const channels = folders.filter((f) => f.kind === 'channel');
  const userFolders = folders.filter((f) => f.kind === 'folder');

  const create = async () => {
    const n = name.trim();
    setCreating(false); setName('');
    if (!n) return;
    const f = await window.ln.folders.create(n);
    await refreshLists();
    navigate('folder', f.id);
  };
  const rename = async (id, n) => {
    setRenaming(null);
    if (n.trim()) { await window.ln.folders.rename(id, n.trim()); refreshLists(); }
  };
  const remove = async (f) => {
    if (!confirm(t('Apagar a pasta «{name}»? As aulas passam para «General».', { name: f.name }))) return;
    await window.ln.folders.remove(f.id);
    await refreshLists();
    if (tab?.kind === 'folder' && tab.id === f.id) navigate('home');
  };

  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-r border-rule">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <LogoMark />
        <span className="text-section font-semibold tracking-[-0.01em]">LectureNote</span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={t('Navegação principal')}>
        <div className="space-y-px">
          <NavItem icon={Home} label={t('Home')} active={tab?.kind === 'home'} onClick={() => navigate('home')} />
          <NavItem icon={MessageSquare} label={t('AI Chat')} active={tab?.kind === 'chat'} onClick={() => navigate('chat')} />
        </div>

        <Group title={t('Canais')} open={openCh} onToggle={() => setOpenCh(!openCh)}>
          {channels.map((c) => (
            <NavItem key={c.id} icon={Hash} label={c.name} count={c.note_count} active={tab?.kind === 'folder' && tab.id === c.id} onClick={() => navigate('folder', c.id)} />
          ))}
        </Group>

        <Group
          title={t('Pastas')}
          open={openF}
          onToggle={() => setOpenF(!openF)}
          action={<IconButton size="sm" label={t('Nova pasta')} onClick={() => { setOpenF(true); setCreating(true); }}><Plus size={14} /></IconButton>}
        >
          {userFolders.map((f) => (renaming === f.id ? (
            <input
              key={f.id}
              autoFocus
              defaultValue={f.name}
              onBlur={(e) => rename(f.id, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }}
              className="h-[34px] w-full rounded-xl bg-raised px-2.5 text-body outline-none"
            />
          ) : (
            <NavItem key={f.id} icon={Folder} label={f.name} count={f.note_count} active={tab?.kind === 'folder' && tab.id === f.id} onClick={() => navigate('folder', f.id)}>
              <div className="absolute right-1 top-1/2 hidden -translate-y-1/2 group-hover:flex">
                <IconButton size="sm" label={t('Mudar o nome')} onClick={() => setRenaming(f.id)}><Pencil size={13} /></IconButton>
                <IconButton size="sm" label={t('Apagar pasta')} onClick={() => remove(f)}><Trash2 size={13} /></IconButton>
              </div>
            </NavItem>
          )))}
          {creating && (
            <input
              autoFocus
              value={name}
              placeholder={t('Nome da cadeira')}
              onChange={(e) => setName(e.target.value)}
              onBlur={create}
              onKeyDown={(e) => { if (e.key === 'Enter') create(); if (e.key === 'Escape') { setCreating(false); setName(''); } }}
              className="h-[34px] w-full rounded-xl bg-raised px-2.5 text-body outline-none placeholder:text-faint"
            />
          )}
          {!userFolders.length && !creating && (
            <button type="button" onClick={() => setCreating(true)} className="w-full rounded-xl px-2.5 py-2 text-left text-small text-faint hover:text-ink">
              {t('Cria uma pasta por cadeira')}
            </button>
          )}
        </Group>
      </nav>

      <div className="px-5 pb-4 pt-3">
        {recording && (
          <button type="button" onClick={() => navigate('note', recording.noteId)} className="mb-3 flex w-full items-center gap-2 rounded-xl bg-surface px-3 py-2 text-left text-small">
            <span className={cx('h-2 w-2 rounded-full bg-danger', recording.state === 'recording' && 'rec-dot')} />
            <span className="flex-1 text-ink">{recording.state === 'paused' ? t('Gravação em pausa') : t('A gravar agora')}</span>
            <Mic size={13} className="text-faint" />
          </button>
        )}
        <div className="text-small text-muted">
          <span className="tnum text-ink">{stats.notes}</span> {stats.notes === 1 ? t('aula') : t('aulas')} · <span className="tnum text-ink">{fmtDuration(stats.total_ms)}</span> {t('transcritos')}
        </div>
        <div className="mt-0.5 text-small text-faint">
          {whisper?.binary && whisper?.modelReady ? t('Whisper {model} · local, sem limites', { model: whisper.model === 'auto' ? t('automático') : whisper.model }) : t('Transcrição local por configurar')}
        </div>
        <div className="mt-3 flex items-center gap-1">
          <IconButton label={theme === 'light' ? t('Mudar para tema escuro') : t('Mudar para tema claro')} onClick={toggleTheme}>
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </IconButton>
          <IconButton label={sc(t('Definições (⌘,)'))} onClick={() => useStore.setState({ settingsOpen: true })}>
            <Gear size={16} />
          </IconButton>
        </div>
      </div>
    </aside>
  );
}

export { Menu };
