import { create } from 'zustand';
import { MicRecorder } from './lib/audio.js';
import { cleanErr, defaultNoteTitle } from './lib/format.js';
import { setLang, t } from './lib/i18n.js';

const api = window.ln;
let tabSeq = 1;
let toastSeq = 1;
let recorder = null;

const upsert = (list, item) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) return [...list, item].sort((a, b) => a.start_ms - b.start_ms || a.id - b.id);
  const next = list.slice();
  next[i] = item;
  return next;
};

function applyLang(lang) {
  setLang(lang);
  document.documentElement.lang = lang === 'en' ? 'en' : 'pt-PT';
}

export const useStore = create((set, get) => ({
  ready: false,
  tabs: [{ key: 't1', kind: 'home' }],
  activeKey: 't1',
  sidebarOpen: true,
  rightOpen: true,
  rightTab: 'chat',
  notes: [],
  folders: [],
  stats: { notes: 0, total_ms: 0 },
  settings: null,
  lang: 'pt', // resolved interface language ('auto' follows the system)
  providersMeta: {},
  whisper: null,
  notesData: {},
  outlineBusy: {},
  importing: {},
  diarize: {}, // noteId -> { phase, pct } while distinguishing voices
  recording: null, // { noteId, state: 'starting'|'recording'|'paused'|'finishing', elapsedMs, muted, pending, micLabel, error }
  playback: { noteId: null, tMs: 0, playing: false },
  jump: null, // { noteId, segmentId?, tMs, nonce, play? }
  searchOpen: false,
  settingsOpen: false,
  settingsSection: 'ai',
  picker: null, // { noteId, tMs }
  commentDraft: null, // { noteId, tMs, segmentId? }
  toasts: [],

  // ------------------------------------------------ boot
  async boot() {
    const b = await api.bootstrap();
    document.documentElement.dataset.theme = b.settings.theme;
    applyLang(b.lang);
    set({
      ready: true, lang: b.lang, settings: b.settings, folders: b.folders, notes: b.notes, stats: b.stats,
      whisper: b.whisper, providersMeta: b.providers, quota: b.quota,
    });
  },
  async refreshLists() {
    const [notes, folders, stats] = await Promise.all([api.notes.list(), api.folders.list(), api.stats()]);
    set({ notes, folders, stats });
  },
  async refreshWhisper() { set({ whisper: await api.whisper.status() }); },

  // ------------------------------------------------ toasts
  toast(raw, kind = 'info') {
    const id = toastSeq++;
    const message = kind === 'error' ? cleanErr(raw) : raw;
    set((s) => ({ toasts: [...s.toasts, { id, message, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 7000 : 3500);
  },

  // ------------------------------------------------ tabs / navigation
  activeTab() { const s = get(); return s.tabs.find((t) => t.key === s.activeKey); },
  navigate(kind, id) {
    const s = get();
    const existing = s.tabs.find((t) => t.kind === kind && (t.id ?? null) === (id ?? null));
    if (existing) return set({ activeKey: existing.key });
    set({ tabs: s.tabs.map((t) => (t.key === s.activeKey ? { ...t, kind, id } : t)) });
    if (kind === 'note') get().loadNote(id);
  },
  openTab(kind = 'home', id) {
    const s = get();
    const existing = s.tabs.find((t) => t.kind === kind && (t.id ?? null) === (id ?? null) && kind === 'note');
    if (existing) return set({ activeKey: existing.key });
    const key = `t${++tabSeq}`;
    set({ tabs: [...s.tabs, { key, kind, id }], activeKey: key });
    if (kind === 'note') get().loadNote(id);
  },
  closeTab(key) {
    const s = get();
    const k = key || s.activeKey;
    const idx = s.tabs.findIndex((t) => t.key === k);
    if (idx < 0) return;
    let tabs = s.tabs.filter((t) => t.key !== k);
    if (!tabs.length) tabs = [{ key: `t${++tabSeq}`, kind: 'home' }];
    const activeKey = s.activeKey === k ? tabs[Math.max(0, idx - 1)].key : s.activeKey;
    set({ tabs, activeKey });
  },

  // ------------------------------------------------ notes
  async loadNote(id) {
    const data = await api.notes.get(id);
    if (!data) return;
    set((s) => ({ notesData: { ...s.notesData, [id]: data } }));
  },
  patchNoteLocal(id, patch) {
    set((s) => {
      const d = s.notesData[id];
      return {
        notesData: d ? { ...s.notesData, [id]: { ...d, note: { ...d.note, ...patch } } } : s.notesData,
        notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
      };
    });
  },
  async updateNote(id, patch) {
    get().patchNoteLocal(id, patch);
    await api.notes.update(id, patch);
    get().refreshLists();
  },
  async deleteNote(id) {
    await api.notes.remove(id);
    set((s) => {
      const tabs = s.tabs.map((t) => (t.kind === 'note' && t.id === id ? { ...t, kind: 'home', id: undefined } : t));
      const notesData = { ...s.notesData };
      delete notesData[id];
      return { tabs, notesData };
    });
    get().refreshLists();
  },
  applySegment(noteId, segment) {
    set((s) => {
      const d = s.notesData[noteId];
      if (!d) return {};
      return { notesData: { ...s.notesData, [noteId]: { ...d, segments: upsert(d.segments, segment) } } };
    });
  },
  removeSegmentLocal(noteId, segId) {
    set((s) => {
      const d = s.notesData[noteId];
      if (!d) return {};
      return { notesData: { ...s.notesData, [noteId]: { ...d, segments: d.segments.filter((x) => x.id !== segId) } } };
    });
  },
  async updateSegment(noteId, segId, patch) {
    const seg = await api.segments.update(segId, patch);
    get().applySegment(noteId, seg);
  },
  async renameSpeaker(noteId, from, to) {
    if (!to || from === to) return;
    await api.segments.renameSpeaker(noteId, from, to);
    await get().loadNote(noteId);
  },

  // ------------------------------------------------ annotations
  currentMoment(noteId) {
    const s = get();
    if (s.recording?.noteId === noteId) return s.recording.elapsedMs;
    if (s.playback.noteId === noteId) return s.playback.tMs;
    const d = s.notesData[noteId];
    return d ? d.segments.reduce((m, x) => Math.max(m, x.end_ms), 0) : 0;
  },
  async addAnnotation(noteId, kind, { tMs, segmentId, text } = {}) {
    const at = tMs ?? get().currentMoment(noteId);
    const res = await api.annotations.add({ note_id: noteId, kind, t_ms: at, segment_id: segmentId ?? null, text: text ?? null });
    set((s) => {
      const d = s.notesData[noteId];
      if (!d) return {};
      return {
        notesData: {
          ...s.notesData,
          [noteId]: {
            ...d,
            annotations: [...d.annotations, res.annotation].sort((a, b) => a.t_ms - b.t_ms),
            segments: res.segment ? upsert(d.segments, res.segment) : d.segments,
          },
        },
      };
    });
    if (kind === 'highlight') get().toast(res.segment ? t('Momento destacado') : t('Destaque guardado — o texto aparece em segundos'));
    return res;
  },
  async removeAnnotation(noteId, id) {
    await api.annotations.remove(id);
    await get().loadNote(noteId);
  },
  async toggleHighlight(noteId, seg) {
    const d = get().notesData[noteId];
    const existing = d?.annotations.filter((a) => a.kind === 'highlight' && a.segment_id === seg.id) || [];
    if (existing.length) {
      for (const a of existing) await api.annotations.remove(a.id);
      await get().loadNote(noteId);
    } else {
      await get().addAnnotation(noteId, 'highlight', { tMs: seg.start_ms, segmentId: seg.id });
    }
  },
  imageInserted(noteId, res) {
    if (!res) return;
    set((s) => {
      const d = s.notesData[noteId];
      if (!d) return {};
      return {
        notesData: {
          ...s.notesData,
          [noteId]: { ...d, segments: upsert(d.segments, res.segment), annotations: [...d.annotations, res.annotation].sort((a, b) => a.t_ms - b.t_ms) },
        },
      };
    });
    get().toast(t('Slide anexado à transcrição'));
  },
  async pickImage(noteId) {
    const res = await api.images.pick(noteId, get().currentMoment(noteId));
    get().imageInserted(noteId, res);
  },

  // Clicking a timestamp only moves the playhead; playing stays the student's choice.
  jumpTo(noteId, tMs, { segmentId, play = false } = {}) {
    set({ jump: { noteId, tMs, segmentId, play, nonce: Date.now() } });
  },

  // ------------------------------------------------ recording
  async newLecture({ folderId, record = true } = {}) {
    const s = get();
    if (s.recording) {
      s.toast(t('Já há uma gravação em curso. Pára-a antes de começar outra.'), 'error');
      get().openTab('note', s.recording.noteId);
      return;
    }
    const note = await api.notes.create({ title: defaultNoteTitle(), folderId });
    await get().refreshLists();
    get().openTab('note', note.id);
    if (record) await get().startRecording(note.id);
  },
  async startRecording(noteId) {
    const s = get();
    if (s.recording) return;
    if (!s.whisper?.binary || !s.whisper?.modelReady) {
      s.toast(!s.whisper?.binary ? t('whisper-cli não encontrado. Vê as instruções nas Definições.') : t('Descarrega um modelo Whisper nas Definições.'), 'error');
      set({ settingsOpen: true, settingsSection: 'transcription' });
      return;
    }
    const source = s.settings.audioSource || 'mic';
    if (source !== 'mic') {
      const scr = await api.perm.screen();
      if (scr !== 'granted') {
        s.toast(t('Para gravar o som de reuniões, ativa a LectureNote em Definições do Sistema › Privacidade e segurança › Gravação de ecrã e de áudio do sistema. Depois fecha e volta a abrir a app.'), 'error');
        api.images.openScreenSettings();
        return;
      }
    }
    const perm = source === 'system' ? 'granted' : await api.perm.mic();
    if (perm !== 'granted') {
      s.toast(t('O LectureNote não tem acesso ao microfone. Ativa-o em Definições do Sistema › Privacidade.'), 'error');
      api.perm.openMicSettings();
      return;
    }
    set({ recording: { noteId, state: 'starting', elapsedMs: 0, muted: false, pending: 0 } });
    try {
      const info = await api.rec.start(noteId, { language: get().notesData[noteId]?.note.language || s.settings.language });
      const base = info.elapsedMs;
      let sentSamples = 0;
      recorder = new MicRecorder({
        onChunk: (bytes, meta) => {
          sentSamples += bytes.byteLength / 2;
          api.rec.chunk(noteId, bytes, meta);
        },
      });
      const micLabel = await recorder.start(s.settings.micDeviceId, s.settings.audioSource || 'mic', { noiseSuppression: s.settings.micNoiseSuppression, autoGain: s.settings.micAutoGain, rumbleCutHz: s.settings.rumbleCutHz, autoAudio: s.settings.autoAudio });
      recorder.baseMs = base;
      recorder.sent = () => sentSamples;
      set({ recording: { noteId, state: 'recording', elapsedMs: base, muted: false, pending: 0, micLabel } });
      get().patchNoteLocal(noteId, { status: 'recording' });
      clearInterval(get()._timer);
      const timer = setInterval(() => {
        const r = get().recording;
        if (!r || !recorder || r.state !== 'recording') return;
        const ms = recorder.baseMs + ((recorder.sent() + recorder.bufLen) / 16);
        set({ recording: { ...r, elapsedMs: ms, signal: recorder.signal } });
      }, 200);
      set({ _timer: timer });
    } catch (err) {
      await api.rec.stop(noteId).catch(() => {});
      set({ recording: null });
      get().toast(t('Não foi possível iniciar a gravação: {err}', { err: cleanErr(err) }), 'error');
    }
  },
  pauseRecording() {
    const r = get().recording;
    if (!r || !recorder) return;
    if (r.state === 'recording') { recorder.pause(); set({ recording: { ...r, state: 'paused' } }); }
    else if (r.state === 'paused') { recorder.resume(); set({ recording: { ...r, state: 'recording' } }); }
  },
  toggleMute() {
    const r = get().recording;
    if (!r || !recorder) return;
    recorder.setMuted(!r.muted);
    set({ recording: { ...r, muted: !r.muted } });
  },
  async switchSource(source) {
    if (source !== 'mic' && (await api.perm.screen()) !== 'granted') {
      get().toast(t('Falta a permissão de Gravação de ecrã e de áudio do sistema. Ativa-a e reabre a app.'), 'error');
      api.images.openScreenSettings();
      return;
    }
    await get().saveSettings({ audioSource: source });
    return get().switchMic(get().settings.micDeviceId, true);
  },
  async switchMic(deviceId, keepSaved) {
    if (!keepSaved) await get().saveSettings({ micDeviceId: deviceId });
    const r = get().recording;
    if (!r || !recorder) return;
    // hot-swap the input without ending the session
    const old = recorder;
    const next = new MicRecorder({ onChunk: old.onChunk });
    old.pause();
    let label;
    try {
      label = await next.start(deviceId, get().settings.audioSource || 'mic', { noiseSuppression: get().settings.micNoiseSuppression, autoGain: get().settings.micAutoGain, rumbleCutHz: get().settings.rumbleCutHz, autoAudio: get().settings.autoAudio });
    } catch (err) {
      // keep recording with the old input if the new one can't start
      old.resume();
      get().toast(err.message, 'error');
      return;
    }
    next.baseMs = old.baseMs;
    next.sent = old.sent;
    next.muted = r.muted;
    await old.stop();
    recorder = next;
    if (r.state === 'paused') recorder.pause();
    set({ recording: { ...get().recording, micLabel: label } });
  },
  readLevels(n) { return recorder ? recorder.readLevels(n) : new Array(n).fill(0); },
  async stopRecording() {
    const r = get().recording;
    if (!r || r.state === 'finishing') return;
    set({ recording: { ...r, state: 'finishing' } });
    clearInterval(get()._timer);
    try {
      await recorder?.stop();
      recorder = null;
      const data = await api.rec.stop(r.noteId);
      if (data) set((s) => ({ notesData: { ...s.notesData, [r.noteId]: data } }));
    } catch (err) {
      get().toast(t('Erro ao terminar: {err}', { err: cleanErr(err) }), 'error');
    } finally {
      set({ recording: null });
      get().refreshLists();
    }
  },

  // ------------------------------------------------ settings
  async saveSettings(patch) {
    const settings = await api.settings.set(patch);
    if (patch.theme) document.documentElement.dataset.theme = patch.theme;
    if (patch.uiLanguage) {
      // provider notes and model hints come translated from the main process
      const b = await api.bootstrap();
      applyLang(b.lang);
      set({ settings, lang: b.lang, providersMeta: b.providers, whisper: b.whisper });
      return settings;
    }
    set({ settings });
    if (patch.whisperModel || patch.whisperBinary !== undefined) get().refreshWhisper();
    return settings;
  },
  toggleTheme() {
    const t = get().settings?.theme === 'light' ? 'dark' : 'light';
    get().saveSettings({ theme: t });
  },

  async exportNote(noteId, format, what = 'all') {
    try {
      const res = await api.exportNote(noteId, format, what);
      if (res?.copied) get().toast(t('Copiado para a área de transferência'));
      else if (res?.ok) get().toast(t('Exportado para {file}', { file: res.filePath.split(/[\\/]/).pop() }));
    } catch (err) {
      get().toast(err.message, 'error');
    }
  },

  async importAudio(folderId) {
    try {
      const note = await api.notes.importAudio({ folderId });
      if (!note) return;
      set((s) => ({ importing: { ...s.importing, [note.id]: { phase: 'convert' } } }));
      await get().refreshLists();
      get().openTab('note', note.id);
    } catch (err) {
      get().toast(err.message, 'error');
    }
  },

  async distinguishVoices(noteId) {
    useStore.setState((st) => ({ diarize: { ...st.diarize, [noteId]: { phase: 'models', pct: 0 } } }));
    try {
      const r = await api.notes.diarize(noteId, {});
      get().toast(t(r.speakers === 1 ? '{n} voz encontrada. Clica no nome de um orador para lhe dar nome.' : '{n} vozes encontradas. Clica no nome de um orador para lhe dar nome.', { n: r.speakers }));
      await get().loadNote(noteId);
    } catch (err) {
      get().toast(err.message, 'error');
    } finally {
      useStore.setState((st) => { const d = { ...st.diarize }; delete d[noteId]; return { diarize: d }; });
    }
  },
  async undoVoices(noteId) {
    try { await api.notes.undoDiarize(noteId); await get().loadNote(noteId); get().toast(t('Transcrição reposta como estava')); } catch (err) { get().toast(err.message, 'error'); }
  },

  async generateOutline(noteId) {
    set((s) => ({ outlineBusy: { ...s.outlineBusy, [noteId]: true } }));
    try {
      await api.ai.outline(noteId);
      await get().loadNote(noteId);
      get().refreshLists();
    } catch (err) {
      get().toast(err.message, 'error');
    } finally {
      set((s) => ({ outlineBusy: { ...s.outlineBusy, [noteId]: false } }));
    }
  },
}));

// ------------------------------------------------ events from the main process
export function wireEvents() {
  const s = useStore.getState;
  const offs = [
    api.on.segment(({ noteId, segment }) => s().applySegment(noteId, segment)),
    api.on.recStatus((st) => {
      const r = s().recording;
      if (r && r.noteId === st.noteId) useStore.setState({ recording: { ...r, pending: st.pending, liveModel: st.liveModel, refineModel: st.refineModel, refining: st.refining } });
    }),
    api.on.recError(({ message }) => s().toast(message, 'error')),
    api.on.recFinished(({ noteId }) => { s().loadNote(noteId); s().refreshLists(); }),
    api.on.noteLanguage(({ noteId, language }) => s().patchNoteLocal(noteId, { language })),
    api.on.noteUpdated(({ noteId }) => { s().loadNote(noteId); s().refreshLists(); }),
    api.on.outlineStatus(({ noteId, busy, error }) => {
      useStore.setState((st) => ({ outlineBusy: { ...st.outlineBusy, [noteId]: busy } }));
      if (error) console.warn('Automatic outline failed:', error);
    }),
    api.on.importProgress((p) => {
      useStore.setState((st) => {
        const importing = { ...st.importing };
        if (p.phase === 'done' || p.phase === 'error') delete importing[p.noteId];
        else importing[p.noteId] = p;
        return { importing };
      });
    }),
    api.on.toast(({ message, kind }) => s().toast(message, kind)),
    api.on.settingsChanged((settings) => useStore.setState({ settings })),
    api.on.aiQuota((quota) => useStore.setState({ quota })),
    api.on.segmentRemoved(({ noteId, segmentId }) => s().removeSegmentLocal(noteId, segmentId)),
    api.on.languageHint((hint) => useStore.setState({ languageHint: hint })),
    api.on.diarizeProgress((p) => useStore.setState((st) => {
      const diarize = { ...st.diarize };
      if (p.phase === 'done' || p.phase === 'error') delete diarize[p.noteId];
      else diarize[p.noteId] = p;
      return { diarize };
    })),
    api.on.whisperChanged(() => s().refreshWhisper()),
  ];
  return () => offs.forEach((off) => off());
}
