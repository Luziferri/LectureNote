// LectureNote — Electron main process.
// Owns: window + native menu, mic permission, SQLite, the live whisper.cpp pipeline,
// slide capture (desktopCapturer), the hybrid AI engine and exports.
const {
  app, BrowserWindow, ipcMain, Menu, dialog, systemPreferences, session, protocol, net,
  desktopCapturer, clipboard, shell, nativeTheme, screen, safeStorage,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { Readable } = require('node:stream');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const db = require('./db.cjs');
const whisper = require('./whisper.cjs');
const ai = require('./ai.cjs');
const exporter = require('./exporter.cjs');
const diarize = require('./diarize.cjs');
const { t, lang: uiLang, locale, setLang, isDefaultTitle } = require('./i18n.cjs');
const { prompt } = require('./prompts.cjs');

protocol.registerSchemesAsPrivileged([
  { scheme: 'lnmedia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const SAMPLE_RATE = 16000;
// Below this a chunk is treated as silence. Kept low so a quiet lecturer far from the mic still gets transcribed.
const SILENCE_RMS = 0.0012;

let win = null;
let dataDir;
let audioDir;
let imagesDir;
let tmpDir;

// ---------------------------------------------------------------- settings
const DEFAULT_SETTINGS = {
  theme: 'dark',
  language: 'pt',
  whisperModel: 'auto',      // live pass: 'auto' = small for Portuguese, base otherwise (fast)
  refineModel: 'auto',       // second pass per paragraph: 'auto' = best installed (large-v3-turbo > small); 'off' to disable
  uiLanguage: 'auto',        // language of the app itself: 'auto' (follows the computer) | 'pt' | 'en'
  whisperBinary: '',
  threads: Math.max(2, Math.min(8, os.cpus().length - 2)),
  autoOutline: true,
  keepLocalWarm: true,       // keep the Ollama model loaded while the app is open (instant answers, uses RAM)
  aiProvider: 'auto',        // 'auto' = try in priority order with fallback; or a provider id to use only that one
  micDeviceId: '',
  audioSource: 'mic',        // 'mic' | 'system' (meetings, online classes) | 'both'
  // Audio tuning (Definições › Áudio). Defaults suit a lecture hall with a quiet lecturer.
  silenceRms: 0.0012,        // chunks below this volume are treated as silence (not sent to whisper)
  boostQuiet: true,          // raise quiet speech before whisper (the saved recording is untouched)
  boostMax: 20,              // maximum amplification
  micNoiseSuppression: false,
  micAutoGain: true,
  rumbleCutHz: 100,          // high-pass on the input: removes ventilation/projector/desk rumble
  autoAudio: true,           // adapt to the room: raise the rumble cut when the room hums, show voice signal
  vad: true,                 // Silero voice detector before whisper
  vadThreshold: 0.35,        // 0.2 = catches more speech, 0.5 = stricter (fewer invented sentences)
  providers: ai.DEFAULT_PROVIDERS,
};

function encryptKey(k) {
  if (!k) return '';
  if (safeStorage.isEncryptionAvailable()) return `enc:${safeStorage.encryptString(k).toString('base64')}`;
  return k;
}
function decryptKey(k) {
  if (!k || !k.startsWith('enc:')) return k || '';
  try { return safeStorage.decryptString(Buffer.from(k.slice(4), 'base64')); } catch { return ''; }
}

function getSettings() {
  const stored = db.getSetting('app', {});
  // v2: correction model became "auto" (picks large-v3-turbo when installed)
  if ((stored.settingsVersion || 1) < 2) { stored.refineModel = 'auto'; stored.settingsVersion = 2; }
  // v3 (2026-11-18): the student asked for the correction model to be chosen automatically by language
  if (stored.settingsVersion < 3) { stored.refineModel = 'auto'; stored.settingsVersion = 3; }
  // v4: live model automatic too (a large live model lags behind and doubles the work)
  if (stored.settingsVersion < 4) { stored.whisperModel = 'auto'; stored.settingsVersion = 4; }
  const s = { ...DEFAULT_SETTINGS, ...stored };
  // keep provider order from storage, add any provider that is new in this version
  const known = (stored.providers || []).filter((p) => ai.PROVIDERS[p.id]);
  // Providers added in a newer version: cloud ones go before the local fallbacks, local ones at the end.
  for (const p of ai.DEFAULT_PROVIDERS) {
    if (known.find((k) => k.id === p.id)) continue;
    const firstLocal = known.findIndex((k) => !ai.PROVIDERS[k.id].needsKey);
    if (ai.PROVIDERS[p.id].needsKey && firstLocal >= 0) known.splice(firstLocal, 0, p);
    else known.push(p);
  }
  // Unlimited keys per provider (apiKeys); the old single apiKey is migrated into the list.
  s.providers = known.map((p) => {
    const keys = (Array.isArray(p.apiKeys) ? p.apiKeys : [p.apiKey]).map(decryptKey).filter(Boolean);
    return { ...p, apiKeys: [...new Set(keys)], apiKey: keys[0] || '' };
  });
  return s;
}
// ---------- AI quota: what the provider says is left + what we used today ----------
const today = () => new Date().toLocaleDateString('sv-SE'); // local YYYY-MM-DD, so the count restarts at the student's midnight
function quotaState() {
  const quota = db.getSetting('aiQuota', {});
  let usage = db.getSetting('aiUsage', { date: today() });
  if (usage.date !== today()) usage = { date: today() };
  return { quota, usage };
}
function recordQuota(id, headers) {
  const quota = db.getSetting('aiQuota', {});
  quota[id] = { headers, at: Date.now() };
  db.setSetting('aiQuota', quota);
  send('ai:quota', quotaState());
}
function recordUsage(id, tokens) {
  const { usage } = quotaState();
  const u = usage[id] || { requests: 0, tokens: 0 };
  usage[id] = { requests: u.requests + 1, tokens: u.tokens + tokens };
  db.setSetting('aiUsage', usage);
  send('ai:quota', quotaState());
}
/** A provider that now asks for a card is switched off, so Automatic stops wasting time on it. */
function disablePaidProvider(id, label) {
  const s = getSettings();
  if (!s.providers.find((p) => p.id === id && p.enabled)) return;
  saveSettings({ providers: s.providers.map((p) => (p.id === id ? { ...p, enabled: false } : p)), ...(s.aiProvider === id ? { aiProvider: 'auto' } : {}) });
  send('settings:changed', getSettings());
  toast(t('{name} foi desligado: passou a exigir um método de pagamento.', { name: label }), 'error');
}
const quotaHooks = { onQuota: recordQuota, onUsage: recordUsage, onNeedsPayment: disablePaidProvider };

function rememberModel(id, model) {
  const s = getSettings();
  saveSettings({ providers: s.providers.map((p) => (p.id === id ? { ...p, model } : p)) });
  send('settings:changed', getSettings());
}

/** Providers to try: the whole chain (auto) or only the one the student picked. */
function activeProviders(settings = getSettings()) {
  if (!settings.aiProvider || settings.aiProvider === 'auto') return settings.providers;
  const chosen = settings.providers.find((p) => p.id === settings.aiProvider);
  return chosen ? [{ ...chosen, enabled: true }] : settings.providers;
}

/** Load the local model in the background if it is part of the active AI chain. */
function warmLocalAi() {
  const settings = getSettings();
  ai.setOllamaKeepAlive(settings.keepLocalWarm ? -1 : '30m');
  const ollama = activeProviders(settings).find((p) => p.id === 'ollama' && p.enabled);
  if (ollama) ai.warmOllama(ollama).catch(() => {});
  else ai.unloadOllama().catch(() => {});
}

const systemLanguages = () => app.getPreferredSystemLanguages();
const applyLanguage = () => setLang(getSettings().uiLanguage, systemLanguages());

/**
 * First start of a version with more than one language. People who already use the app keep it in Portuguese;
 * a new install follows the computer, and its lectures start in that language too.
 */
function initLanguage() {
  const stored = db.getSetting('app', null);
  if (!stored?.uiLanguage) {
    const existing = stored || db.listNotes().length > 0;
    const patch = { uiLanguage: existing ? 'pt' : 'auto' };
    const first = systemLanguages()[0] || '';
    if (!existing && !/^pt\b/i.test(first)) patch.language = /^en\b/i.test(first) ? 'en' : 'auto';
    saveSettings(patch);
  }
  applyLanguage();
}

function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  db.setSetting('app', {
    ...next,
    providers: next.providers.map((p) => {
      const keys = [...new Set((Array.isArray(p.apiKeys) ? p.apiKeys : [p.apiKey]).map((k) => (k || '').trim()).filter(Boolean))];
      return { ...p, apiKeys: keys.map(encryptKey), apiKey: '' };
    }),
  });
  if (patch.theme) {
    nativeTheme.themeSource = patch.theme;
    if (process.platform !== 'darwin' && win && !win.isDestroyed()) win.setTitleBarOverlay?.(overlayFor(patch.theme));
  }
  if ('keepLocalWarm' in patch || 'aiProvider' in patch || 'providers' in patch) setTimeout(warmLocalAi, 0);
  // whisper-server reads VAD options at start: restart it (between recordings) so new values apply
  if (('vad' in patch || 'vadThreshold' in patch) && !sessions.size) whisper.stopServers();
  return getSettings();
}

// ---------------------------------------------------------------- helpers
const send = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };
const toast = (message, kind = 'info') => send('app:toast', { message, kind });
const mediaPath = (rel) => path.join(dataDir, rel);

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return await fn(...args); } catch (err) {
      console.error(`[${channel}]`, err);
      throw new Error(err.message || String(err));
    }
  });
}

// ---------------------------------------------------------------- live recording pipeline
// Renderer captures mic → 16 kHz mono Int16 chunks of ~4 s (cut at a quiet point) → IPC here.
// Each chunk: appended to <id>.pcm (the full recording) + queued for whisper-cli.
const sessions = new Map();

function startSession(noteId, { language } = {}) {
  if (sessions.has(noteId)) return sessionInfo(sessions.get(noteId));
  const pcmPath = path.join(audioDir, `${noteId}.pcm`);
  const wavPath = path.join(audioDir, `${noteId}.wav`);
  // Continuing a lecture that already has audio: turn the WAV back into raw PCM and keep appending.
  if (!fs.existsSync(pcmPath) && fs.existsSync(wavPath)) {
    const wav = fs.readFileSync(wavPath);
    fs.writeFileSync(pcmPath, wav.subarray(44));
    fs.rmSync(wavPath);
  }
  const existing = fs.existsSync(pcmPath) ? fs.statSync(pcmPath).size : 0;
  const s = {
    noteId,
    pcmPath,
    fd: fs.openSync(pcmPath, 'a'),
    rfd: null,
    speechMs: 0,
    samples: Math.floor(existing / 2),
    queue: Promise.resolve(),
    pending: 0,
    backlog: [],
    refines: [],
    working: false,
    language: language || getSettings().language,
    seg: db.lastTextSegment(noteId) || null,
    breakNext: true,
    prompt: '',
    charsSinceOutline: 0,
    lastOutlineAt: Date.now(),
    lastDurationSave: 0,
  };
  s.rfd = fs.openSync(pcmPath, 'r');
  sessions.set(noteId, s);
  warmWhisper(s.language);
  db.updateNote(noteId, { status: 'recording', language: s.language });
  return sessionInfo(s);
}

const sessionInfo = (s) => {
  const settings = getSettings();
  return {
    noteId: s.noteId,
    elapsedMs: Math.round(s.samples / 16),
    pending: s.pending,
    liveModel: liveModelFor(settings, s.language),       // shown live in the recorder bar
    refineModel: refineModelFor(settings, s.language),
    refining: !!s.refiningNow,
  };
};
const emitStatus = (s, extra = {}) => send('rec:status', { ...sessionInfo(s), ...extra });

function onChunk(noteId, bytes, meta = {}) {
  const s = sessions.get(noteId);
  if (!s) return;
  const pcm = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const startMs = Math.round(s.samples / 16);
  fs.writeSync(s.fd, pcm);
  s.samples += pcm.length / 2;
  const endMs = Math.round(s.samples / 16);
  if (Date.now() - s.lastDurationSave > 5000) {
    s.lastDurationSave = Date.now();
    db.updateNote(noteId, { duration_ms: endMs });
  }
  // Silence keeps the audio but skips whisper (and stops chunks on either side from being merged).
  s.backlog.push({ pcm, startMs, endMs, silent: (meta.rms ?? 1) < (getSettings().silenceRms ?? SILENCE_RMS) });
  s.pending = s.backlog.filter((c) => !c.silent).length;
  emitStatus(s);
  pump(s);
}

/**
 * One worker per session. Live chunks first, paragraph refinements when idle.
 * If whisper falls behind, all waiting chunks (up to 24 s) go in ONE call: whisper's cost is
 * almost fixed per call, so the backlog clears in a couple of seconds instead of growing.
 */
function takeBatch(s) {
  while (s.backlog.length && s.backlog[0].silent) s.backlog.shift();
  const batch = [];
  let ms = 0;
  while (s.backlog.length && !s.backlog[0].silent && ms + (s.backlog[0].endMs - s.backlog[0].startMs) <= 24_000) {
    const c = s.backlog.shift();
    ms += c.endMs - c.startMs;
    batch.push(c);
  }
  if (!batch.length && s.backlog.length) batch.push(s.backlog.shift());
  return batch;
}

function pump(s) {
  if (s.working) return s.queue;
  s.working = true;
  s.queue = (async () => {
    try {
      for (;;) {
        const batch = takeBatch(s);
        if (batch.length && !batch[0].silent) {
          s.pending = s.backlog.filter((c) => !c.silent).length + 1;
          emitStatus(s);
          try {
            await transcribeChunk(s, Buffer.concat(batch.map((c) => c.pcm)), batch[0].startMs, batch[batch.length - 1].endMs);
          } catch (err) {
            send('rec:error', { noteId: s.noteId, message: err.message });
          }
          continue;
        }
        if (s.backlog.length) continue;
        if (s.refines.length) {
          s.refiningNow = true;
          emitStatus(s);
          await refineSegment(s, s.refines.shift()).catch(() => {});
          s.refiningNow = false;
          emitStatus(s);
          continue;
        }
        break;
      }
    } finally {
      s.working = false;
      s.pending = 0;
      emitStatus(s);
    }
  })();
  return s.queue;
}

/**
 * Quiet speech (lecturer far away) → raise it to a normal level for whisper only (max 20×).
 * The saved recording stays untouched.
 */
function normalizeForWhisper(pcm, maxGain = 20) {
  const n = Math.floor(pcm.length / 2);
  if (!n) return pcm;
  const src = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + n * 2));
  // 99.5th percentile instead of the max, so one click doesn't block the boost
  const abs = new Uint16Array(n);
  for (let i = 0; i < n; i++) abs[i] = Math.abs(src[i]);
  const sorted = abs.slice().sort();
  const ref = sorted[Math.floor(n * 0.995)] || 1;
  const gain = Math.min(maxGain, 16000 / ref);
  if (gain <= 1.3) return pcm;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(src[i] * gain)));
  return Buffer.from(out.buffer);
}

async function withWav(s, pcm, fn) {
  const file = path.join(tmpDir, `${s.noteId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`);
  const st = getSettings();
  if (st.boostQuiet !== false) pcm = normalizeForWhisper(pcm, st.boostMax || 20);
  fs.writeFileSync(file, Buffer.concat([whisper.wavHeader(pcm.length), pcm]));
  try { return await fn(file); } finally { fs.rmSync(file, { force: true }); }
}

/**
 * Live model. 'auto' = always a fast one (text is provisional, speed matters):
 * Portuguese → small (better Portuguese spelling, still fast), other languages → base.
 */
function liveModelFor(settings, language) {
  const want = settings.whisperModel || 'auto';
  const st = whisper.status(settings);
  const installed = (id) => st.models.find((m) => m.id === id)?.installed;
  if (want !== 'auto') return want;
  const isPt = String(language || settings.language || '').startsWith('pt');
  const fast = isPt ? ['small', 'base', 'tiny'] : ['base', 'small', 'tiny'];
  for (const id of [...fast, 'medium', 'large-v3-turbo', 'large-v2', 'large-v3']) if (installed(id)) return id;
  return 'base';
}

/**
 * Paragraph correction model. 'auto' picks by the lecture's language (tested on the user's recordings):
 * Portuguese → large-v2 (writes European Portuguese), other languages → large-v3 (best on quiet/hard speech).
 * Falls back to the best installed model.
 */
function refineModelFor(settings, language) {
  if (settings.refineModel === 'off') return null;
  const st = whisper.status(settings);
  const installed = (id) => st.models.find((m) => m.id === id)?.installed;
  const want = settings.refineModel || 'auto';
  if (want !== 'auto' && installed(want)) return want;
  const isPt = String(language || settings.language || '').startsWith('pt');
  const order = isPt ? ['large-v2', 'large-v3-turbo', 'large-v3', 'small'] : ['large-v3', 'large-v3-turbo', 'large-v2', 'small'];
  for (const id of order) if (installed(id)) return id;
  return st.modelReady ? liveModelFor(settings, language) : null;
}

/** Warm the servers when a recording starts so the first words aren't delayed by model loading. */
function warmWhisper(language) {
  const settings = getSettings();
  const keep = [liveModelFor(settings, language), refineModelFor(settings, language)].filter(Boolean);
  whisper.pruneServers(keep);
  for (const m of keep) whisper.getServer(settings, m);
}

/** Read a time range back from the session's raw PCM file. */
function readPcm(s, startMs, endMs) {
  const start = Math.max(0, Math.floor(startMs * 16)) * 2;
  const end = Math.min(s.samples, Math.floor(endMs * 16)) * 2;
  const buf = Buffer.alloc(Math.max(0, end - start));
  if (buf.length) fs.readSync(s.rfd, buf, 0, buf.length, start);
  return buf;
}

async function transcribeChunk(s, pcm, startMs, endMs) {
  const settings = getSettings();
  // Auto mode: detect the language once on ~8 s of speech, then lock it (no more per-chunk switching).
  if (s.language === 'auto') {
    s.speechMs += endMs - startMs;
    if (s.speechMs >= 8000 && s.rfd != null) {
      const lang = await withWav(s, readPcm(s, Math.max(0, endMs - 30_000), endMs), (f) => whisper.detectLanguage(f, { settings }));
      if (lang) {
        s.language = lang;
        db.updateNote(s.noteId, { language: lang });
        send('note:language', { noteId: s.noteId, language: lang });
      }
    }
  }
  const text = await withWav(s, pcm, (f) => whisper.transcribe(f, { settings, language: s.language, model: liveModelFor(settings, s.language) }));
  if (!text) return;
  addText(s, { start_ms: startMs, end_ms: endMs, text });
}

/**
 * Second pass: when a paragraph closes, re-transcribe its whole audio (20–45 s of context)
 * and replace the provisional 4-second text. Much better accuracy, still fully local.
 */
async function refineSegment(s, seg) {
  if (!seg || seg.kind !== 'text' || s.rfd == null || seg.end_ms - seg.start_ms < 5000) return;
  const settings = getSettings();
  const model = refineModelFor(settings, s.language);
  if (!model) return;
  const pcm = readPcm(s, Math.max(0, seg.start_ms - 250), seg.end_ms + 250);
  const text = await withWav(s, pcm, (f) => whisper.transcribe(f, { settings, language: s.language, model, usePrompt: true }));
  // The accurate pass + voice detector found no speech at all → the live text was invented from noise.
  if (!text && settings.vad !== false && !seg.highlighted) {
    const cur0 = db.getSegment(seg.id);
    if (cur0 && cur0.text === seg.text && !db.listAnnotations(s.noteId).some((a) => a.segment_id === seg.id)) {
      db.deleteSegment(seg.id);
      if (s.seg?.id === seg.id) s.seg = null;
      send('transcript:segment-removed', { noteId: s.noteId, segmentId: seg.id });
    }
    return;
  }
  maybeLanguageHint(s, pcm, settings);
  if (!text || text.length < seg.text.length * 0.5) return;
  const cur = db.getSegment(seg.id);
  if (!cur || cur.text !== seg.text) return; // edited by the student meanwhile: keep theirs
  const updated = db.updateSegment(seg.id, { text });
  if (s.seg?.id === seg.id) s.seg = updated;
  send('transcript:segment', { noteId: s.noteId, segment: updated, refined: true });
}

/**
 * The lecture is set to one language but people speak another (e.g. set to English, lecturer speaks
 * Portuguese or Dutch) → whisper writes nonsense. Check closed paragraphs and, if two in a row are
 * confidently another language, suggest switching (the student decides).
 */
const LANG_NAMES = { pt: 'português', en: 'inglês', nl: 'neerlandês', fr: 'francês', de: 'alemão', es: 'espanhol', it: 'italiano' };
async function maybeLanguageHint(s, pcm, settings) {
  if (settings.autoAudio === false || s.language === 'auto' || s.hintDismissed || s.hinting || pcm.length < 16000 * 2 * 8) return;
  s.hinting = true;
  try {
    const r = await withWav(s, pcm, (f) => whisper.detectLanguage(f, { settings, withP: true, minP: 0.75 }));
    const set = String(s.language).split('-')[0];
    if (r && r.lang !== set && LANG_NAMES[r.lang]) {
      s.otherLang = s.otherLang?.lang === r.lang ? { lang: r.lang, n: s.otherLang.n + 1 } : { lang: r.lang, n: 1 };
      if (s.otherLang.n >= 2) send('rec:language-hint', { noteId: s.noteId, lang: r.lang, name: t(LANG_NAMES[r.lang]) });
    } else s.otherLang = null;
  } finally { s.hinting = false; }
}

/** Merge whisper output into readable paragraphs (Otter-style blocks). */
function addText(s, { start_ms, end_ms, text }) {
  s.prompt = `${s.prompt} ${text}`.slice(-300);
  s.charsSinceOutline += text.length;
  const cur = s.seg;
  const gap = cur ? start_ms - cur.end_ms : Infinity;
  const length = cur ? end_ms - cur.start_ms : 0;
  const sentenceDone = cur && /[.?!…]["»”]?$/.test(cur.text.trim());
  const append = cur && !s.breakNext && gap <= 2500 && length <= 30_000 && !(length > 14_000 && sentenceDone);
  if (append) {
    s.seg = db.updateSegment(cur.id, { text: `${cur.text} ${text}`.trim(), end_ms });
  } else {
    if (cur && s.rfd != null && s.refines) s.refines.push(cur);
    s.seg = db.addSegment({ note_id: s.noteId, start_ms, end_ms, text, speaker: cur?.speaker || 'Professor' });
  }
  s.breakNext = false;
  send('transcript:segment', { noteId: s.noteId, segment: s.seg });
  maybeAutoOutline(s);
}

function maybeAutoOutline(s) {
  const settings = getSettings();
  if (!settings.autoOutline || s.outlining) return;
  if (Date.now() - s.lastOutlineAt < 180_000 || s.charsSinceOutline < 1200) return;
  s.outlining = true;
  s.lastOutlineAt = Date.now();
  s.charsSinceOutline = 0;
  generateOutline(s.noteId, { silent: true }).catch(() => {}).finally(() => { s.outlining = false; });
}

async function finalizeAudio(noteId, pcmPath) {
  const wavPath = path.join(audioDir, `${noteId}.wav`);
  const size = fs.statSync(pcmPath).size;
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(wavPath);
    out.write(whisper.wavHeader(size));
    const input = fs.createReadStream(pcmPath);
    input.on('error', reject);
    out.on('error', reject);
    out.on('finish', resolve);
    input.pipe(out);
  });
  fs.rmSync(pcmPath, { force: true });
  return { rel: `audio/${noteId}.wav`, durationMs: Math.round(size / 2 / 16) };
}

async function stopSession(noteId) {
  const s = sessions.get(noteId);
  if (!s) return null;
  emitStatus(s, { finishing: true });
  // Finish what is left: live chunks always; refinements only if they are few (stopping must feel instant).
  if (s.refines.length > 3) s.refines.splice(0, s.refines.length - 3);
  while (s.working || s.backlog.length || s.refines.length) await pump(s);
  await refineSegment(s, s.seg).catch(() => {});
  fs.closeSync(s.fd);
  fs.closeSync(s.rfd);
  sessions.delete(noteId);
  const { rel, durationMs } = await finalizeAudio(noteId, s.pcmPath);
  db.updateNote(noteId, { status: 'idle', audio_path: rel, duration_ms: durationMs });
  send('rec:finished', { noteId });
  if (!sessions.size) whisper.stopServers(); // free ~1 GB of RAM/GPU until the next recording
  const settings = getSettings();
  if (settings.autoOutline && db.listSegments(noteId).some((x) => x.kind === 'text')) {
    generateOutline(noteId, { silent: true }).catch(() => {});
  }
  return db.getNote(noteId);
}

// Crash recovery: a recording interrupted by a crash/force-quit still has its .pcm file.
async function recoverInterrupted() {
  for (const n of db.notesWithStatus('recording')) {
    const pcm = path.join(audioDir, `${n.id}.pcm`);
    if (fs.existsSync(pcm)) {
      const { rel, durationMs } = await finalizeAudio(n.id, pcm);
      db.updateNote(n.id, { audio_path: rel, duration_ms: durationMs, status: 'idle' });
    } else db.updateNote(n.id, { status: 'idle' });
  }
  for (const n of db.notesWithStatus('importing')) db.updateNote(n.id, { status: 'idle' });
}

// ---------------------------------------------------------------- import an audio file
async function importAudio({ folderId, language }) {
  whisper.assertReady(getSettings()); // before asking for a file that could not be transcribed
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: t('Importar gravação de aula'),
    properties: ['openFile'],
    filters: [{ name: t('Áudio'), extensions: ['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'webm', 'mp4', 'mov'] }],
  });
  if (canceled || !filePaths[0]) return null;
  const src = filePaths[0];
  const ext = path.extname(src).slice(1).toLowerCase();
  const settings = getSettings();
  let lang = language || settings.language;
  const ffmpeg = whisper.findFfmpeg();
  const native = ['wav', 'mp3', 'flac', 'ogg'].includes(ext);
  if (!native && !ffmpeg) {
    throw new Error(t(process.platform === 'win32'
      ? 'Para importar .{ext} instala o ffmpeg: winget install ffmpeg (ou converte para .mp3/.wav).'
      : 'Para importar .{ext} instala o ffmpeg: brew install ffmpeg (ou converte para .mp3/.wav).', { ext }));
  }
  const note = db.createNote({ title: path.basename(src, path.extname(src)), folderId, source: 'import', language: lang });
  db.updateNote(note.id, { status: 'importing' });
  // Keep a playable copy: 16 kHz WAV when ffmpeg exists (seekable, small), else the original.
  let playable;
  let whisperInput;
  if (ffmpeg) {
    playable = path.join(audioDir, `${note.id}.wav`);
    // conversion happens in the background job below
  } else {
    playable = path.join(audioDir, `${note.id}.${ext}`);
    fs.copyFileSync(src, playable);
    whisperInput = playable;
  }
  db.updateNote(note.id, { audio_path: path.relative(dataDir, playable) });

  (async () => {
    try {
      send('import:progress', { noteId: note.id, phase: 'convert' });
      if (ffmpeg) whisperInput = await whisper.convertToWav(ffmpeg, src, playable);
      let durationMs = 0;
      if (whisperInput.endsWith('.wav')) durationMs = Math.round((fs.statSync(whisperInput).size - 44) / 2 / 16);
      db.updateNote(note.id, { duration_ms: durationMs });
      const s = { noteId: note.id, seg: null, breakNext: true, prompt: '', charsSinceOutline: 0, lastOutlineAt: Date.now(), outlining: true };
      if (lang === 'auto') {
        lang = await whisper.detectLanguage(whisperInput, { settings }) || 'auto';
        if (lang !== 'auto') db.updateNote(note.id, { language: lang });
      }
      // Nobody is waiting for live text here: use the accurate model.
      const model = refineModelFor(settings, lang) || liveModelFor(settings, lang);
      await whisper.transcribeLong(whisperInput, {
        settings: { ...settings, whisperModel: model }, language: lang,
        onSegment: (seg) => {
          addText(s, seg);
          send('import:progress', { noteId: note.id, phase: 'transcribe', atMs: seg.end_ms, totalMs: durationMs });
        },
      });
      const last = db.lastTextSegment(note.id);
      if (!durationMs && last) db.updateNote(note.id, { duration_ms: last.end_ms });
      db.updateNote(note.id, { status: 'idle' });
      send('import:progress', { noteId: note.id, phase: 'done' });
      send('rec:finished', { noteId: note.id });
      if (settings.autoOutline) generateOutline(note.id, { silent: true }).catch(() => {});
    } catch (err) {
      db.updateNote(note.id, { status: 'idle' });
      send('import:progress', { noteId: note.id, phase: 'error', message: err.message });
      toast(err.message, 'error');
    }
  })();
  return db.getNote(note.id).note;
}

// ---------------------------------------------------------------- distinguish voices (speaker diarization)
const diarizing = new Set();

async function diarizeNote(noteId, { numSpeakers } = {}) {
  if (sessions.has(noteId)) throw new Error(t('Pára a gravação antes de distinguir as vozes.'));
  if (diarizing.has(noteId)) throw new Error(t('Já está a distinguir as vozes desta aula.'));
  const data = db.getNote(noteId);
  if (!data) throw new Error(t('Aula não encontrada'));
  const note = data.note;
  if (!note.audio_path || !/\.wav$/i.test(note.audio_path)) throw new Error(t('Esta aula não tem áudio WAV para analisar.'));
  const wavPath = mediaPath(note.audio_path);
  diarizing.add(noteId);
  const prog = (phase, pct) => send('diarize:progress', { noteId, phase, pct });
  try {
    prog('models', 0);
    const models = await diarize.ensureModels(path.join(dataDir, 'models'), net);
    prog('voices', 3);
    const settings = getSettings();
    const raw = await diarize.findTurns({
      wavPath, ...models, threshold: settings.diarizeThreshold ?? 0.5, numSpeakers, threads: Math.max(2, os.cpus().length - 2),
    });
    const turns = diarize.tidyTurns(raw);
    if (!turns.length) throw new Error(t('Não foi encontrada fala nesta gravação.'));
    const order = [];
    for (const turn of turns) if (!order.includes(turn.speaker)) order.push(turn.speaker);
    // re-transcribe every turn with the correction model, so each paragraph has one speaker
    const fd = fs.openSync(wavPath, 'r');
    const size = fs.statSync(wavPath).size;
    const language = note.language || settings.language;
    const model = refineModelFor(settings, language);
    const out = [];
    try {
      for (let i = 0; i < turns.length; i++) {
        const turn = turns[i];
        const a = 44 + Math.floor(turn.start * 16000) * 2;
        const b = Math.min(size, 44 + Math.floor(turn.end * 16000) * 2);
        const buf = Buffer.alloc(Math.max(0, b - a));
        if (buf.length) fs.readSync(fd, buf, 0, buf.length, a);
        const file = path.join(tmpDir, `diar-${noteId}-${i}.wav`);
        fs.writeFileSync(file, Buffer.concat([whisper.wavHeader(buf.length), buf]));
        let text = '';
        try { text = await whisper.transcribe(file, { settings, language, model, usePrompt: true }); } finally { fs.rmSync(file, { force: true }); }
        if (text) {
          const speaker = t('Orador {n}', { n: order.indexOf(turn.speaker) + 1 });
          const last = out[out.length - 1];
          if (last && last.speaker === speaker && turn.start * 1000 - last.end_ms < 1500 && last.end_ms - last.start_ms < 45_000) {
            last.text = `${last.text} ${text}`;
            last.end_ms = Math.round(turn.end * 1000);
          } else out.push({ start_ms: Math.round(turn.start * 1000), end_ms: Math.round(turn.end * 1000), speaker, text });
        }
        prog('text', 8 + Math.round((92 * (i + 1)) / turns.length));
      }
    } finally { fs.closeSync(fd); }
    if (!out.length) throw new Error(t('Não foi possível transcrever a fala encontrada.'));
    // keep the previous version for "Desfazer"
    db.setSetting(`diarizeBackup:${noteId}`, {
      segments: data.segments.filter((s) => s.kind === 'text'),
      annotations: data.annotations.map((a) => ({ id: a.id, segment_id: a.segment_id })),
    });
    const inserted = db.replaceTextSegments(noteId, out);
    for (const a of data.annotations) {
      if (a.kind === 'image') continue;
      const seg = inserted.filter((s) => s.start_ms <= a.t_ms).pop() || inserted[0];
      db.setAnnotationSegment(a.id, seg.id);
      if (a.kind === 'highlight') db.updateSegment(seg.id, { highlighted: 1 });
    }
    send('note:updated', { noteId });
    prog('done', 100);
    return { speakers: new Set(out.map((o) => o.speaker)).size, paragraphs: out.length };
  } catch (err) {
    prog('error', 0);
    throw err;
  } finally {
    diarizing.delete(noteId);
    if (!sessions.size) whisper.stopServers();
  }
}

function undoDiarize(noteId) {
  const backup = db.getSetting(`diarizeBackup:${noteId}`, null);
  if (!backup) throw new Error(t('Não há nada para desfazer.'));
  db.restoreTextSegments(noteId, backup.segments);
  for (const a of backup.annotations) db.setAnnotationSegment(a.id, a.segment_id);
  db.setSetting(`diarizeBackup:${noteId}`, null);
  send('note:updated', { noteId });
  return true;
}

// ---------------------------------------------------------------- AI
async function generateOutline(noteId, { silent } = {}) {
  const data = db.getNote(noteId);
  if (!data) throw new Error(t('Aula não encontrada'));
  const transcript = ai.transcriptText(data.segments, data.annotations);
  if (transcript.length < 200) throw new Error(t('Ainda há pouca transcrição para resumir.'));
  send('note:outline-status', { noteId, busy: true });
  try {
    const out = await ai.run(activeProviders(), (max) => [
      { role: 'system', content: prompt('outline') },
      { role: 'user', content: ai.fit(transcript, max - 3000) },
    ], { json: true, onModelFix: rememberModel, ...quotaHooks });
    const summary = { ...ai.parseJson(out.text), provider: out.provider };
    db.updateNote(noteId, { summary, summary_at: Date.now() });
    const note = db.getNoteRow(noteId);
    if (summary.title && isDefaultTitle(note.title)) db.updateNote(noteId, { title: summary.title });
    send('note:updated', { noteId });
    return summary;
  } catch (err) {
    if (!silent) throw err;
    send('note:outline-status', { noteId, busy: false, error: err.message });
    return null;
  } finally {
    send('note:outline-status', { noteId, busy: false });
  }
}

const activeAi = new Map();

// Small local models mix up the current question with earlier ones: give them less history.
const historyFor = (providerId) => (['ollama', 'lmstudio'].includes(providerId) ? 2 : 10);

function noteMessages(noteId, history, question, mode, max, providerId) {
  const data = db.getNote(noteId);
  const fromMs = mode === 'catchup' ? Math.max(0, (data.note.duration_ms || lastEnd(data)) - 5 * 60_000) : 0;
  let transcript = ai.transcriptText(data.segments, data.annotations, { fromMs });
  if (!transcript.trim()) transcript = t('(a transcrição ainda está vazia)');
  const summary = data.note.summary ? `\n${t('Resumo já gerado:')}\n${data.note.summary.overview}\n` : '';
  const budget = max - 4000 - history.reduce((n, m) => n + m.content.length, 0);
  const header = mode === 'catchup' ? t('Últimos 5 minutos da aula') : t('Transcrição da aula');
  return [
    { role: 'system', content: `${prompt('note')}\n\n${t('Aula: «{title}» ({date})', { title: data.note.title, date: new Date(data.note.created_at).toLocaleDateString(locale()) })}${summary}\n${header}:\n${ai.fit(transcript, Math.max(4000, budget))}` },
    ...history.slice(-historyFor(providerId)).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: question },
  ];
}
const lastEnd = (data) => data.segments.reduce((m, s) => Math.max(m, s.end_ms), 0);

function globalMessages(history, question, max, providerId) {
  const summaries = db.allSummaries().map((n) => {
    const d = new Date(n.created_at).toLocaleDateString(locale());
    return `• «${n.title}» (${d}, ${ai.fmt(n.duration_ms)}): ${n.summary?.overview || t('sem resumo')}${n.summary?.keywords?.length ? ` [${n.summary.keywords.join(', ')}]` : ''}`;
  }).join('\n');
  const hits = db.retrieve(`${question} ${history.slice(-2).map((m) => m.content).join(' ')}`.slice(0, 400), 60)
    .map((h) => `«${h.title}» [${ai.fmt(h.start_ms)}]: ${h.text}`).join('\n');
  const ctx = `${t('Aulas gravadas:')}\n${summaries || t('(nenhuma)')}\n\n${t('Excertos relevantes:')}\n${hits || t('(nenhum excerto encontrado)')}`;
  return [
    { role: 'system', content: `${prompt('global')}\n\n${ai.fit(ctx, max - 4000)}` },
    ...history.slice(-historyFor(providerId)).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: question },
  ];
}

async function chat({ reqId, chatId, noteId, text, mode }) {
  let chatRow = chatId ? { id: chatId } : null;
  if (!chatRow) chatRow = db.createChat(noteId, text.slice(0, 60));
  const history = db.listMessages(chatRow.id);
  const userMsg = db.addMessage(chatRow.id, 'user', text);
  const ctrl = new AbortController();
  activeAi.set(reqId, ctrl);
  (async () => {
    try {
      const out = await ai.run(activeProviders(), (max, providerId) => (noteId
        ? noteMessages(noteId, history, text, mode, max, providerId)
        : globalMessages(history, text, max, providerId)), {
        signal: ctrl.signal,
        onAttempt: (label, lastFail, local) => send('ai:status', { reqId, trying: label, lastFail, local }),
        onModelFix: rememberModel,
        ...quotaHooks,
        onDelta: (delta, provider) => send('ai:delta', { reqId, delta, provider }),
      });
      const msg = db.addMessage(chatRow.id, 'assistant', out.text, out.provider);
      send('ai:done', { reqId, message: msg });
    } catch (err) {
      send('ai:error', { reqId, message: err.message });
    } finally {
      activeAi.delete(reqId);
    }
  })();
  return { chat: chatRow, userMessage: userMsg };
}

// ---------------------------------------------------------------- images / slides
function saveImage(noteId, buffer, ext = 'png') {
  const name = `${noteId}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(imagesDir, name), buffer);
  return `images/${name}`;
}

/** iPhone photos (HEIC) can't be shown by the app: turn them into JPEG with the converter built into macOS. */
async function readImage(file) {
  const ext = path.extname(file).slice(1).toLowerCase() || 'png';
  if (ext !== 'heic') return { data: fs.readFileSync(file), ext };
  const out = path.join(tmpDir, `heic-${Date.now()}.jpg`);
  try {
    await promisify(execFile)('/usr/bin/sips', ['-s', 'format', 'jpeg', file, '--out', out]);
    return { data: fs.readFileSync(out), ext: 'jpg' };
  } finally { fs.rmSync(out, { force: true }); }
}

function insertImage(noteId, tMs, rel) {
  const seg = db.addSegment({ note_id: noteId, start_ms: tMs, end_ms: tMs, kind: 'image', image_path: rel, text: '' });
  const ann = db.addAnnotation({ note_id: noteId, segment_id: seg.id, t_ms: tMs, kind: 'image', image_path: rel });
  const s = sessions.get(noteId);
  if (s) s.breakNext = true; // next words start a new paragraph after the slide
  return { segment: seg, annotation: ann };
}

async function listCaptureSources() {
  const status = systemPreferences.getMediaAccessStatus('screen');
  const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 360, height: 225 } });
  return {
    status,
    sources: sources
      .filter((s) => !/^LectureNote/.test(s.name) && !s.thumbnail.isEmpty())
      .map((s) => ({ id: s.id, name: s.name, kind: s.id.startsWith('screen') ? 'screen' : 'window', thumb: s.thumbnail.toDataURL() })),
  };
}

async function captureSource(sourceId) {
  const { width, height } = screen.getPrimaryDisplay().size;
  const f = screen.getPrimaryDisplay().scaleFactor;
  const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: width * f, height: height * f } });
  const src = sources.find((s) => s.id === sourceId);
  if (!src || src.thumbnail.isEmpty()) throw new Error(t('Não foi possível capturar esta janela.'));
  return src.thumbnail.toPNG();
}

// ---------------------------------------------------------------- IPC
function registerIpc() {
  handle('app:bootstrap', () => ({
    settings: getSettings(),
    folders: db.listFolders(),
    notes: db.listNotes(),
    stats: db.stats(),
    whisper: whisper.status(getSettings()),
    quota: quotaState(),
    providers: ai.providersInfo(),
    lang: uiLang(),
    platform: process.platform,
    version: app.getVersion(),
  }));

  handle('settings:get', () => getSettings());
  handle('settings:set', (patch) => {
    const saved = saveSettings(patch);
    if (patch.uiLanguage) { applyLanguage(); buildMenu(); }
    return saved;
  });

  handle('folders:list', () => db.listFolders());
  handle('folders:create', (name) => db.createFolder(name));
  handle('folders:rename', (id, name) => db.renameFolder(id, name));
  handle('folders:delete', (id) => db.deleteFolder(id));

  handle('notes:list', (opts) => db.listNotes(opts));
  handle('notes:get', (id) => {
    const d = db.getNote(id);
    return d && { ...d, hasDiarizeBackup: !!db.getSetting(`diarizeBackup:${id}`, null), diarizing: diarizing.has(id) };
  });
  handle('notes:diarize', (id, opts) => diarizeNote(id, opts));
  handle('notes:undoDiarize', (id) => undoDiarize(id));
  handle('notes:create', (opts) => db.createNote({ ...opts, language: opts?.language || getSettings().language }));
  handle('notes:update', (id, patch) => { db.updateNote(id, patch); return db.getNote(id).note; });
  handle('notes:delete', (id) => {
    const n = db.getNoteRow(id);
    if (sessions.has(id)) throw new Error(t('Pára a gravação antes de apagar.'));
    db.deleteNote(id);
    if (n?.audio_path) fs.rmSync(mediaPath(n.audio_path), { force: true });
    for (const f of fs.readdirSync(imagesDir)) if (f.startsWith(`${id}-`)) fs.rmSync(path.join(imagesDir, f), { force: true });
    return true;
  });
  handle('notes:import', (opts) => importAudio(opts || {}));
  handle('stats', () => db.stats());

  handle('segments:update', (id, patch) => db.updateSegment(id, patch));
  handle('segments:delete', (id) => db.deleteSegment(id));
  handle('segments:renameSpeaker', (noteId, from, to) => db.renameSpeaker(noteId, from, to));

  handle('annotations:add', (a) => {
    const seg = a.segment_id ? db.getSegment(a.segment_id) : db.segmentAt(a.note_id, a.t_ms);
    if (a.kind === 'highlight' && seg) db.updateSegment(seg.id, { highlighted: 1 });
    const ann = db.addAnnotation({ ...a, segment_id: seg?.id ?? null });
    return { annotation: ann, segment: seg ? db.getSegment(seg.id) : null };
  });
  handle('annotations:update', (id, text) => db.updateAnnotation(id, text));
  handle('annotations:delete', (id) => {
    const a = db.getAnnotation(id);
    db.deleteAnnotation(id);
    if (a?.kind === 'highlight' && a.segment_id) {
      const still = db.listAnnotations(a.note_id).some((x) => x.kind === 'highlight' && x.segment_id === a.segment_id);
      if (!still) db.updateSegment(a.segment_id, { highlighted: 0 });
    }
    if (a?.kind === 'image' && a.segment_id) db.deleteSegment(a.segment_id);
    return true;
  });

  handle('images:pick', async (noteId, tMs) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('Anexar imagem ou slide'), properties: ['openFile'],
      filters: [{ name: t('Imagens'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', ...(process.platform === 'darwin' ? ['heic'] : [])] }],
    });
    if (canceled || !filePaths[0]) return null;
    const file = await readImage(filePaths[0]);
    return insertImage(noteId, tMs, saveImage(noteId, file.data, file.ext));
  });
  handle('images:sources', () => listCaptureSources());
  handle('images:capture', async (noteId, tMs, sourceId) => insertImage(noteId, tMs, saveImage(noteId, await captureSource(sourceId))));
  handle('images:openScreenSettings', () => shell.openExternal(process.platform === 'darwin'
    ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
    : 'ms-settings:privacy'));

  handle('search', (q) => db.search(q));

  handle('perm:mic', async () => {
    if (process.platform !== 'darwin') return 'granted';
    const status = systemPreferences.getMediaAccessStatus('microphone');
    if (status === 'granted') return status;
    if (status === 'not-determined') return (await systemPreferences.askForMediaAccess('microphone')) ? 'granted' : 'denied';
    return status;
  });
  handle('perm:openMicSettings', () => shell.openExternal(process.platform === 'darwin'
    ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'
    : 'ms-settings:privacy-microphone'));
  // System audio (meetings) needs the macOS "Screen & System Audio Recording" permission.
  handle('perm:screen', async () => {
    if (process.platform !== 'darwin') return 'granted';
    let status = systemPreferences.getMediaAccessStatus('screen');
    if (status !== 'granted') {
      await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {}); // shows the system prompt the first time
      status = systemPreferences.getMediaAccessStatus('screen');
    }
    return status;
  });

  handle('rec:start', (noteId, opts) => startSession(noteId, opts));
  handle('rec:stop', (noteId) => stopSession(noteId));
  handle('rec:dismissLanguageHint', (noteId) => { const s = sessions.get(noteId); if (s) s.hintDismissed = true; });
  handle('rec:language', (noteId, language) => {
    const s = sessions.get(noteId);
    if (s) { s.language = language; s.otherLang = null; emitStatus(s); }
    db.updateNote(noteId, { language });
  });
  ipcMain.on('rec:chunk', (_e, noteId, bytes, meta) => {
    try { onChunk(noteId, bytes, meta); } catch (err) { send('rec:error', { noteId, message: err.message }); }
  });

  handle('whisper:status', () => whisper.status(getSettings()));
  handle('whisper:download', async (name) => {
    await whisper.downloadModel(name, net, (p) => send('whisper:progress', p));
    return whisper.status(getSettings());
  });
  handle('whisper:revealModels', () => shell.openPath(path.join(dataDir, 'models')));

  handle('ai:chat', (args) => chat(args));
  handle('ai:cancel', (reqId) => { activeAi.get(reqId)?.abort(); return true; });
  handle('ai:outline', (noteId) => generateOutline(noteId));
  handle('ai:test', (cfg) => ai.test(cfg, rememberModel, quotaHooks));
  handle('ai:testKeys', (cfg) => ai.testKeys(cfg, rememberModel, quotaHooks));
  handle('ai:keyStatus', () => Object.fromEntries(getSettings().providers.map((p) => [p.id, ai.keyStatus(p.id, p.apiKeys)])));
  handle('ai:quota', () => quotaState());
  handle('ai:warm', async () => {
    const first = activeProviders().find((p) => ai.usable(p));
    if (first?.id === 'ollama') return ai.warmOllama(first).catch(() => null);
    return null;
  });
  handle('chats:list', (noteId) => db.listChats(noteId));
  handle('chats:messages', (chatId) => db.listMessages(chatId));
  handle('chats:delete', (chatId) => db.deleteChat(chatId));

  handle('export', async (noteId, format, what) => exporter.exportNote({
    data: db.getNote(noteId), format, what, dialog, BrowserWindow, clipboard, win, mediaPath,
  }));
  handle('shell:openExternal', (url) => (/^https:\/\//.test(url) ? shell.openExternal(url) : null));
  handle('app:dataDir', () => dataDir);
}

// ---------------------------------------------------------------- media protocol (with Range → seekable audio)
const MIME = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', flac: 'audio/flac', ogg: 'audio/ogg', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic' };

function registerMediaProtocol() {
  protocol.handle('lnmedia', async (req) => {
    const u = new URL(req.url);
    const root = path.join(dataDir, u.hostname);
    const file = path.normalize(path.join(root, decodeURIComponent(u.pathname)));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return new Response('not found', { status: 404 });
    const size = fs.statSync(file).size;
    const type = MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), {
        status: 206,
        headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' },
      });
    }
    return new Response(Readable.toWeb(fs.createReadStream(file)), {
      headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' },
    });
  });
}

// ---------------------------------------------------------------- menu
function buildMenu() {
  const m = (action) => () => send('menu', action);
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: t('Acerca do LectureNote') },
        { type: 'separator' },
        { label: t('Definições…'), accelerator: 'CmdOrCtrl+,', click: m('settings') },
        { type: 'separator' },
        { role: 'hide', label: t('Ocultar LectureNote') }, { role: 'hideOthers', label: t('Ocultar outros') }, { role: 'unhide', label: t('Mostrar tudo') },
        { type: 'separator' },
        { role: 'quit', label: t('Sair do LectureNote') },
      ],
    },
    {
      label: t('Ficheiro'),
      submenu: [
        { label: t('Nova aula'), accelerator: 'CmdOrCtrl+N', click: m('new-note') },
        { label: t('Importar áudio…'), accelerator: 'CmdOrCtrl+O', click: m('import') },
        { type: 'separator' },
        { label: t('Novo separador'), accelerator: 'CmdOrCtrl+T', click: m('new-tab') },
        { label: t('Fechar separador'), accelerator: 'CmdOrCtrl+W', click: m('close-tab') },
        { type: 'separator' },
        { label: t('Exportar Markdown…'), accelerator: 'CmdOrCtrl+Shift+E', click: m('export-md') },
        { label: t('Exportar PDF…'), accelerator: 'CmdOrCtrl+P', click: m('export-pdf') },
      ],
    },
    {
      label: t('Editar'),
      submenu: [
        { role: 'undo', label: t('Desfazer') }, { role: 'redo', label: t('Refazer') }, { type: 'separator' },
        { role: 'cut', label: t('Cortar') }, { role: 'copy', label: t('Copiar') }, { role: 'paste', label: t('Colar') },
        { role: 'selectAll', label: t('Selecionar tudo') }, { type: 'separator' },
        { label: t('Pesquisar…'), accelerator: 'CmdOrCtrl+K', click: m('search') },
      ],
    },
    {
      label: t('Gravação'),
      submenu: [
        { label: t('Pausar / Retomar'), accelerator: 'CmdOrCtrl+Shift+P', click: m('rec-toggle') },
        { label: t('Silenciar microfone'), accelerator: 'CmdOrCtrl+Shift+M', click: m('rec-mute') },
        { label: t('Parar gravação'), accelerator: 'CmdOrCtrl+Shift+.', click: m('rec-stop') },
        { type: 'separator' },
        { label: t('Destacar este momento'), accelerator: 'CmdOrCtrl+Shift+H', click: m('rec-highlight') },
        { label: t('Comentar este momento'), accelerator: 'CmdOrCtrl+Shift+C', click: m('rec-comment') },
        { label: t('Capturar slide'), accelerator: 'CmdOrCtrl+Shift+S', click: m('rec-capture') },
      ],
    },
    {
      label: t('Ver'),
      submenu: [
        { label: t('Alternar tema claro/escuro'), accelerator: 'CmdOrCtrl+Shift+L', click: m('toggle-theme') },
        { label: t('Mostrar/ocultar barra lateral'), accelerator: 'CmdOrCtrl+Alt+S', click: m('toggle-sidebar') },
        { label: t('Mostrar/ocultar painel de IA'), accelerator: 'CmdOrCtrl+Alt+B', click: m('toggle-right') },
        { type: 'separator' },
        { role: 'resetZoom', label: t('Tamanho real') }, { role: 'zoomIn', label: t('Ampliar') }, { role: 'zoomOut', label: t('Reduzir') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('Ecrã inteiro') },
        ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }]),
      ],
    },
    {
      role: 'windowMenu',
      label: t('Janela'),
      submenu: [
        { role: 'minimize', label: t('Minimizar') }, { role: 'zoom', label: t('Redimensionar') },
        ...(process.platform === 'darwin' ? [{ type: 'separator' }, { role: 'front', label: t('Trazer tudo para a frente') }] : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- window
const overlayFor = (theme) => (theme === 'light'
  ? { color: '#f4f4f2', symbolColor: '#0b0b0b', height: 44 }
  : { color: '#000000', symbolColor: '#ffffff', height: 44 });

function createWindow() {
  const settings = getSettings();
  nativeTheme.themeSource = settings.theme;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    title: 'LectureNote',
    // macOS: traffic lights inside our title bar. Windows: our tabs + native min/max/close on the right.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 14 } }
      : { titleBarStyle: 'hidden', titleBarOverlay: overlayFor(settings.theme), autoHideMenuBar: true }),
    backgroundColor: settings.theme === 'light' ? '#f4f4f2' : '#000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => {
    win.show();
    // this version started fine → tell the boot loader it can keep using it
    if (global.__lnBoot?.marker) fs.rmSync(global.__lnBoot.marker, { force: true });
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    e.preventDefault();
  });
  win.on('close', async (e) => {
    if (!sessions.size || win.forceClose) return;
    e.preventDefault();
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', buttons: [t('Parar e fechar'), t('Continuar a gravar')], defaultId: 1, cancelId: 1,
      message: t('Há uma gravação em curso.'), detail: t('A gravação será guardada antes de fechar.'),
    });
    if (response === 0) {
      for (const id of [...sessions.keys()]) await stopSession(id);
      win.forceClose = true;
      win.close();
    }
  });
  win.on('closed', () => { win = null; });

  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.setName('LectureNote');
// Optional separate data folder (used for testing without touching your real lectures).
if (process.env.LN_USER_DATA) app.setPath('userData', process.env.LN_USER_DATA);

app.whenReady().then(async () => {
  dataDir = app.getPath('userData');
  audioDir = path.join(dataDir, 'audio');
  imagesDir = path.join(dataDir, 'images');
  tmpDir = path.join(os.tmpdir(), 'lecturenote');
  for (const d of [audioDir, imagesDir, tmpDir]) fs.mkdirSync(d, { recursive: true });
  whisper.setModelsDir(path.join(dataDir, 'models'));
  db.init(dataDir);
  initLanguage();
  await recoverInterrupted();

  // Grant mic (getUserMedia) and enumerate devices for our own window only.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(['media', 'clipboard-sanitized-write', 'display-capture'].includes(permission)));
  // "Áudio do computador": answer getDisplayMedia with the main screen + loopback audio, no picker.
  session.defaultSession.setDisplayMediaRequestHandler((_req, callback) => {
    desktopCapturer.getSources({ types: ['screen'] })
      .then((sources) => {
        try {
          if (sources[0]) callback({ video: sources[0], audio: 'loopback' });
          else callback({}); // no permission: the renderer explains and opens Settings
        } catch { /* request already answered or cancelled */ }
      })
      .catch(() => { try { callback({}); } catch { /* ignore */ } });
  }, { useSystemPicker: false });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ['media', 'clipboard-sanitized-write'].includes(permission));

  registerMediaProtocol();
  registerIpc();
  buildMenu();
  createWindow();
  setTimeout(warmLocalAi, 3000); // after the window is up, so startup stays snappy
  setTimeout(() => whisper.ensureVad(net).then((ok) => ok && send('whisper:changed')), 1500); // 885 KB, once

  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

let quitting = false;
app.on('before-quit', async (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  // Save every open recording, but never hang the quit: 10 s at most, then the .pcm is recovered on next launch.
  if (sessions.size) {
    const all = Promise.all([...sessions.keys()].map((id) => stopSession(id).catch(() => {})));
    await Promise.race([all, new Promise((r) => setTimeout(r, 10_000))]);
  }
  await ai.unloadOllama().catch(() => {}); // free the RAM the "always ready" model was holding
  whisper.stopServers();
  app.exit(0);
});

app.on('will-quit', () => whisper.stopServers());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
