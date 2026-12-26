import React, { useEffect } from 'react';
import { useStore, wireEvents } from './store.js';
import TitleBar from './components/TitleBar.jsx';
import Sidebar from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import Home from './components/Home.jsx';
import NoteView from './components/NoteView.jsx';
import GlobalChat from './components/GlobalChat.jsx';
import SearchPalette from './components/SearchPalette.jsx';
import Settings from './components/Settings.jsx';
import SourcePicker from './components/SourcePicker.jsx';
import CommentDialog from './components/CommentDialog.jsx';
import { Toasts } from './components/ui.jsx';
import { IS_MAC } from './lib/format.js';

export default function App() {
  const ready = useStore((s) => s.ready);
  useStore((s) => s.lang); // re-render every screen when the interface language changes
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const tab = useStore((s) => s.tabs.find((t) => t.key === s.activeKey));

  useEffect(() => {
    useStore.getState().boot();
    const off = wireEvents();
    const offMenu = window.ln.on.menu((action) => runAction(action));
    const onKey = (e) => {
      const mod = IS_MAC ? e.metaKey : e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'k') { e.preventDefault(); useStore.setState({ searchOpen: true }); return; }
      // Windows: the menu bar is hidden under the custom title bar, so handle the main shortcuts here too.
      if (!IS_MAC) {
        const map = e.shiftKey
          ? { p: 'rec-toggle', m: 'rec-mute', h: 'rec-highlight', c: 'rec-comment', s: 'rec-capture', '.': 'rec-stop', l: 'toggle-theme', e: 'export-md' }
          : { n: 'new-note', o: 'import', t: 'new-tab', w: 'close-tab', ',': 'settings', p: 'export-pdf' };
        if (map[k]) { e.preventDefault(); runAction(map[k]); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { off(); offMenu(); window.removeEventListener('keydown', onKey); };
  }, []);

  if (!ready) return <div className="h-full bg-ground" />;

  return (
    <div className="flex h-full flex-col bg-ground text-ink">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        {sidebarOpen && <Sidebar />}
        <main className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <div className="min-h-0 flex-1">
            {tab?.kind === 'note' && <NoteView key={tab.id} noteId={tab.id} />}
            {tab?.kind === 'chat' && <GlobalChat />}
            {(tab?.kind === 'home' || tab?.kind === 'folder') && <Home folderId={tab.kind === 'folder' ? tab.id : null} />}
          </div>
        </main>
      </div>
      <SearchPalette />
      <Settings />
      <SourcePicker />
      <CommentDialog />
      <Toasts />
    </div>
  );
}

function activeNoteId() {
  const s = useStore.getState();
  const t = s.tabs.find((x) => x.key === s.activeKey);
  return t?.kind === 'note' ? t.id : s.recording?.noteId;
}

export function runAction(action) {
  const s = useStore.getState();
  const noteId = activeNoteId();
  const folderId = (() => { const t = s.tabs.find((x) => x.key === s.activeKey); return t?.kind === 'folder' ? t.id : undefined; })();
  switch (action) {
    case 'new-note': return s.newLecture({ folderId });
    case 'import': return s.importAudio(folderId);
    case 'search': return useStore.setState({ searchOpen: true });
    case 'settings': return useStore.setState({ settingsOpen: true });
    case 'new-tab': return s.openTab('home');
    case 'close-tab': return s.closeTab();
    case 'toggle-theme': return s.toggleTheme();
    case 'toggle-sidebar': return useStore.setState({ sidebarOpen: !s.sidebarOpen });
    case 'toggle-right': return useStore.setState({ rightOpen: !s.rightOpen });
    case 'export-md': return noteId && s.exportNote(noteId, 'md');
    case 'export-pdf': return noteId && s.exportNote(noteId, 'pdf');
    case 'rec-toggle': return s.pauseRecording();
    case 'rec-mute': return s.toggleMute();
    case 'rec-stop': return s.stopRecording();
    case 'rec-highlight': return noteId && s.addAnnotation(noteId, 'highlight');
    case 'rec-comment': return noteId && useStore.setState({ commentDraft: { noteId, tMs: s.currentMoment(noteId) } });
    case 'rec-capture': return noteId && useStore.setState({ picker: { noteId, tMs: s.currentMoment(noteId) } });
    default: return null;
  }
}
