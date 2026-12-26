// Secure bridge: the renderer only sees this `window.ln` API (contextIsolation + sandbox).
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);
const on = (ch) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(ch, fn);
  return () => ipcRenderer.removeListener(ch, fn);
};

contextBridge.exposeInMainWorld('ln', {
  bootstrap: invoke('app:bootstrap'),
  settings: { get: invoke('settings:get'), set: invoke('settings:set') },
  folders: { list: invoke('folders:list'), create: invoke('folders:create'), rename: invoke('folders:rename'), remove: invoke('folders:delete') },
  notes: {
    list: invoke('notes:list'), get: invoke('notes:get'), create: invoke('notes:create'),
    update: invoke('notes:update'), remove: invoke('notes:delete'), importAudio: invoke('notes:import'),
    diarize: invoke('notes:diarize'), undoDiarize: invoke('notes:undoDiarize'),
  },
  stats: invoke('stats'),
  segments: { update: invoke('segments:update'), remove: invoke('segments:delete'), renameSpeaker: invoke('segments:renameSpeaker') },
  annotations: { add: invoke('annotations:add'), update: invoke('annotations:update'), remove: invoke('annotations:delete') },
  images: {
    pick: invoke('images:pick'), sources: invoke('images:sources'), capture: invoke('images:capture'),
    openScreenSettings: invoke('images:openScreenSettings'),
  },
  search: invoke('search'),
  perm: { mic: invoke('perm:mic'), screen: invoke('perm:screen'), openMicSettings: invoke('perm:openMicSettings') },
  rec: {
    start: invoke('rec:start'),
    stop: invoke('rec:stop'),
    setLanguage: invoke('rec:language'),
    dismissLanguageHint: invoke('rec:dismissLanguageHint'),
    chunk: (noteId, bytes, meta) => ipcRenderer.send('rec:chunk', noteId, bytes, meta),
  },
  whisper: { status: invoke('whisper:status'), download: invoke('whisper:download'), revealModels: invoke('whisper:revealModels') },
  ai: { chat: invoke('ai:chat'), cancel: invoke('ai:cancel'), outline: invoke('ai:outline'), test: invoke('ai:test'), testKeys: invoke('ai:testKeys'), keyStatus: invoke('ai:keyStatus'), warm: invoke('ai:warm') },
  chats: { list: invoke('chats:list'), messages: invoke('chats:messages'), remove: invoke('chats:delete') },
  exportNote: invoke('export'),
  openExternal: invoke('shell:openExternal'),
  on: {
    menu: on('menu'),
    toast: on('app:toast'),
    segment: on('transcript:segment'),
    recStatus: on('rec:status'),
    recError: on('rec:error'),
    noteLanguage: on('note:language'),
    recFinished: on('rec:finished'),
    segmentRemoved: on('transcript:segment-removed'),
    languageHint: on('rec:language-hint'),
    diarizeProgress: on('diarize:progress'),
    whisperChanged: on('whisper:changed'),
    importProgress: on('import:progress'),
    noteUpdated: on('note:updated'),
    outlineStatus: on('note:outline-status'),
    aiDelta: on('ai:delta'),
    aiStatus: on('ai:status'),
    settingsChanged: on('settings:changed'),
    aiQuota: on('ai:quota'),
    aiDone: on('ai:done'),
    aiError: on('ai:error'),
    whisperProgress: on('whisper:progress'),
  },
});
