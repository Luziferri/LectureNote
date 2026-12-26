// Local, offline transcription with whisper.cpp (Homebrew build uses Metal on Apple Silicon).
const { execFile, spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { t } = require('./i18n.cjs');

const MODELS = {
  tiny: { file: 'ggml-tiny.bin', size: '75 MB', note: 'Mais rápido, menos preciso' },
  base: { file: 'ggml-base.bin', size: '142 MB', note: 'Rápido · bom para o texto ao vivo', rec: 'Recomendado ao vivo' },
  small: { file: 'ggml-small.bin', size: '466 MB', note: 'Recomendado para português' },
  medium: { file: 'ggml-medium-q5_0.bin', size: '539 MB', note: 'Meio-termo entre o small e os grandes' },
  'large-v3-turbo': { file: 'ggml-large-v3-turbo-q5_0.bin', size: '547 MB', note: 'Muito bom e o mais rápido dos grandes: boa escolha se quiseres rapidez' },
  'large-v3': { file: 'ggml-large-v3-q5_0.bin', size: '1,1 GB', note: 'O mais preciso com voz baixa ou difícil; mais lento', rec: 'Recomendado para inglês e outras línguas' },
  'large-v2': { file: 'ggml-large-v2-q5_0.bin', size: '1,1 GB', note: 'O que mais escreve como em Portugal («estou a», «-lhe»)', rec: 'Recomendado para português' },
};
const MODEL_URL = (file) => `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${file}`;

// Phrases whisper invents on silence/noise. Dropped when they are the whole chunk.
const HALLUCINATIONS = [
  /^\s*[[(].*[\])]\s*$/,
  /^(obrigad[oa]|thank you|thanks)( for watching| por assistir)?[.!]*$/i,
  /legendas? (pela|por) comunidade/i,
  /amara\.org/i,
  /^(subtitles|legendas) by/i,
  /^\.+$/,
];
// Removed wherever they appear inside a chunk (classic whisper inventions on music or noise).
const JUNK_PHRASES = [
  /[^.!?]*\b(inscrev\w*|subscrev\w*)\b[^.!?]*\bcanal\b[^.!?]*[.!?]?/gi,
  /[^.!?]*\b(deixa|deixem) (o )?(seu |teu )?(like|gosto)\b[^.!?]*[.!?]?/gi,
  /[^.!?]*\bativ\w* (o )?(sininho|notifica\w*)[^.!?]*[.!?]?/gi,
  /[^.!?]*\b(obrigad[oa]|thanks|thank you) (por|for) (assistir|ver|watching)[^.!?]*[.!?]?/gi,
  /[^.!?]*\bat[ée] (a )?pr[óo]xima[!.]*/gi,
  /[^.!?]*\bsubtitles? by\b[^.!?]*[.!?]?/gi,
  /[^.!?]*\b(in|na|nos) (the )?(comments|coment[áa]rios)\b[^.!?]*[.!?]?/gi,
  /[^.!?]*\b(see you|vemo-nos)( all| a todos)? (in|no) (the )?(next|pr[óo]ximo) (one|video|vídeo)\b[^.!?]*[.!?]?/gi,
  /[^.!?]*\bthanks? (you )?for (watching|listening)\b[^.!?]*[.!?]?/gi,
];

let modelsDir = '';
function setModelsDir(dir) {
  modelsDir = dir;
  fs.mkdirSync(dir, { recursive: true });
}

/** Where a program would be, following the system PATH (apps opened from the Finder get a very short one). */
const onPath = (exe) => (process.env.PATH || '').split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, exe));

function findBinary(custom) {
  const exe = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const candidates = [
    custom,
    process.resourcesPath && path.join(process.resourcesPath, 'bin', exe),
    '/opt/homebrew/bin/whisper-cli',
    '/usr/local/bin/whisper-cli',
    '/opt/homebrew/bin/whisper-cpp',
    '/usr/local/bin/whisper-cpp',
    ...onPath(exe),
  ].filter(Boolean);
  return candidates.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}

function findFfmpeg() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return [
    process.resourcesPath && path.join(process.resourcesPath, 'bin', exe),
    '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', ...onPath(exe),
  ].find((p) => p && fs.existsSync(p)) || null;
}

const modelPath = (name) => path.join(modelsDir, (MODELS[name] || MODELS.base).file);
const installed = (id) => !!MODELS[id] && fs.existsSync(modelPath(id));

/** The model to use when none was asked for: the student's choice or, in 'auto', the fastest one installed. */
const FAST_FIRST = ['base', 'small', 'tiny', 'medium', 'large-v3-turbo', 'large-v2', 'large-v3'];
function pickModel(settings, model) {
  const want = model || settings.whisperModel || 'auto';
  return want !== 'auto' ? want : FAST_FIRST.find(installed) || 'base';
}

/** Is there anything to transcribe with? Throws the reason when there isn't. */
function assertReady(settings, model) {
  if (!findBinary(settings.whisperBinary)) throw noBinary();
  if (!installed(pickModel(settings, model))) throw new Error(t('Modelo Whisper em falta. Descarrega-o nas Definições.'));
}
const noBinary = () => new Error(process.platform === 'darwin'
  ? t('whisper-cli não encontrado. Corre: brew install whisper-cpp')
  : t('O Whisper não foi encontrado: volta a extrair o zip completo da LectureNote.'));

// Silero voice-activity detector (885 KB): whisper only sees stretches that contain human speech,
// so ventilation, chatter far away or silence no longer turn into invented sentences.
const VAD_FILE = 'ggml-silero-v5.1.2.bin';
const VAD_URL = 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin';
const vadPath = () => path.join(modelsDir, VAD_FILE);
function vadArgs(settings) {
  if (settings.vad === false || !fs.existsSync(vadPath())) return [];
  return ['--vad', '-vm', vadPath(), '-vt', String(settings.vadThreshold ?? 0.35)];
}
async function ensureVad(net) {
  if (fs.existsSync(vadPath())) return true;
  try {
    const res = await net.fetch(VAD_URL);
    if (!res.ok) return false;
    const tmp = `${vadPath()}.part`;
    fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    fs.renameSync(tmp, vadPath());
    return true;
  } catch { return false; }
}

function status(settings) {
  const binary = findBinary(settings.whisperBinary);
  const models = Object.entries(MODELS).map(([id, m]) => ({
    id, ...m, size: t(m.size), note: t(m.note), rec: m.rec && t(m.rec), installed: installed(id),
  }));
  const model = settings.whisperModel || 'auto';
  return {
    binary,
    model,
    modelReady: installed(pickModel(settings)),
    modelsDir,
    models,
    ffmpeg: findFfmpeg(),
    vad: fs.existsSync(vadPath()),
  };
}

function wavHeader(dataBytes, sampleRate = 16000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + dataBytes, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(dataBytes, 40);
  return h;
}

function cleanText(raw) {
  let text = raw.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')
    .replace(/\[BLANK_AUDIO\]|\[MÚSICA\]|\[Music\]|\(música\)/gi, '')
    .replace(/\s+/g, ' ').trim()
    // "Um dia. Um dia. Um dia." → "Um dia." (whisper loops on noise)
    .replace(/(\b[^.!?]{1,60}?[.!?,]?)(?:\s+\1){2,}/giu, '$1')
    .replace(/([^.!?]{8,}[.!?])(?:\s+\1)+/giu, '$1');
  for (const re of JUNK_PHRASES) text = text.replace(re, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  if (!text || HALLUCINATIONS.some((re) => re.test(text))) return '';
  return text;
}

/** Windows without the Visual C++ runtime fails with STATUS_DLL_NOT_FOUND (0xC0000135). */
function whisperError(err) {
  const code = err.code ?? err.status;
  if (process.platform === 'win32' && (code === 3221225781 || code === -1073741515 || /0xC0000135|VCRUNTIME|MSVCP/i.test(err.message))) {
    return t('Falta o «Microsoft Visual C++ Redistributable» no Windows. Instala-o em https://aka.ms/vs/17/release/vc_redist.x64.exe e volta a abrir a app.');
  }
  return t('O whisper falhou: {err}', { err: String(err.message).split('\n')[0] });
}

// 'pt' = Português de Portugal (default), 'pt-BR' = do Brasil. Whisper itself only knows "pt".
function langArg(language) {
  const base = String(language || '').split('-')[0].toLowerCase();
  return /^[a-z]{2,3}$/.test(base) ? base : 'auto';
}

/**
 * Whisper leans towards Brazilian Portuguese (far more training audio). A short European-Portuguese
 * context steers spelling, vocabulary and how it hears the accent ("estão a perceber", "rapaz", "facto").
 * Static on purpose: feeding the previous transcript made it repeat sentences.
 */
const STYLE_PROMPT = {
  pt: 'Pois, está bem. Então, vamos lá ver isto agora.',
};
const promptFor = (language) => (language === 'pt' ? STYLE_PROMPT.pt : null);

/** Whisper sometimes "reads back" the context prompt on near-silence: drop that. */
function isPromptEcho(text, prompt) {
  if (!prompt || !text) return false;
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
  const t = norm(text);
  if (!t) return false;
  if (norm(prompt).includes(t)) return true;
  // short phrase made mostly of the prompt's words ("E aí, vamos continuar.") = invented on noise
  const words = t.split(' ');
  const vocab = new Set(norm(prompt).split(' '));
  return words.length <= 8 && words.filter((w) => vocab.has(w)).length / words.length >= 0.6;
}

// ---------- persistent whisper-server (model stays loaded → no 0.5–3 s reload per chunk) ----------
const servers = new Map(); // model id -> { proc, port, ready }

function serverBinary(settings) {
  const cli = findBinary(settings.whisperBinary);
  if (!cli) return null;
  const srv = path.join(path.dirname(cli), process.platform === 'win32' ? 'whisper-server.exe' : 'whisper-server');
  return fs.existsSync(srv) ? srv : null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  });
}

async function waitUp(port, proc, ms = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (proc.exitCode !== null) throw new Error('whisper-server terminou ao arrancar');
    try { const r = await fetch(`http://127.0.0.1:${port}/`); if (r.status < 500) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(t('O whisper-server não respondeu'));
}

function getServer(settings, modelId) {
  const existing = servers.get(modelId);
  // still starting (no process yet) or running → reuse; only a server that exited is replaced
  if (existing && (!existing.proc || existing.proc.exitCode === null)) return existing.ready;
  const bin = serverBinary(settings);
  const model = modelPath(modelId);
  if (!bin || !fs.existsSync(model)) return Promise.resolve(null);
  const entry = {};
  entry.ready = (async () => {
    const port = await freePort();
    const proc = spawn(bin, ['-m', model, '--host', '127.0.0.1', '--port', String(port), '-t', String(settings.threads || 4), '-sns', ...vadArgs(settings)], { stdio: 'ignore' });
    entry.proc = proc;
    entry.port = port;
    proc.on('exit', () => { if (servers.get(modelId) === entry) servers.delete(modelId); });
    await waitUp(port, proc);
    return entry;
  })().catch(() => { servers.delete(modelId); try { entry.proc?.kill(); } catch { /* gone */ } return null; });
  servers.set(modelId, entry);
  return entry.ready;
}

/** Keep only the servers for the models in use (live + refine). */
function pruneServers(keep) {
  for (const [id, e] of servers) if (!keep.includes(id)) { try { e.proc?.kill(); } catch { /* gone */ } servers.delete(id); }
}
function stopServers() { pruneServers([]); }

/** One request at a time per server: whisper-server keeps language/params globally, so overlapping
 *  requests (two lectures, or live + refine) could swap languages and come back translated. */
function viaServer(srv, wavPath, language, usePrompt) {
  const run = () => viaServerNow(srv, wavPath, language, usePrompt);
  srv.lock = (srv.lock || Promise.resolve()).then(run, run);
  return srv.lock;
}

async function viaServerNow(srv, wavPath, language, usePrompt) {
  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(wavPath)], { type: 'audio/wav' }), 'chunk.wav');
  fd.append('language', langArg(language));
  // Live 3 s chunks get no context: on short noisy audio whisper copies it into the text.
  const prompt = usePrompt ? promptFor(language) : null;
  if (prompt) fd.append('prompt', prompt);
  fd.append('response_format', 'json');
  fd.append('temperature', '0.0');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  try {
    const res = await fetch(`http://127.0.0.1:${srv.port}/inference`, { method: 'POST', body: fd, signal: ctrl.signal });
    if (!res.ok) throw new Error(`whisper-server HTTP ${res.status}`);
    const json = await res.json();
    const text = cleanText(json.text || '');
    return isPromptEcho(text, prompt) ? '' : text;
  } finally {
    clearTimeout(timer);
  }
}

/** Transcribe a WAV with a given model: persistent server when available, CLI otherwise. */
async function transcribe(wavPath, { settings, language, model, usePrompt = false }) {
  const modelId = pickModel(settings, model);
  const srv = await getServer(settings, modelId);
  if (srv) {
    try { return await viaServer(srv, wavPath, language, usePrompt); } catch { /* fall back to the CLI below */ }
  }
  return transcribeFile(wavPath, { settings: { ...settings, whisperModel: modelId }, language, usePrompt });
}

/** Transcribe one short WAV file with whisper-cli (fallback path). Resolves with plain text. */
function transcribeFile(wavPath, { settings, language, usePrompt = false }) {
  const binary = findBinary(settings.whisperBinary);
  if (!binary) return Promise.reject(noBinary());
  const model = modelPath(pickModel(settings));
  if (!fs.existsSync(model)) return Promise.reject(new Error(t('Modelo Whisper em falta. Descarrega-o nas Definições.')));
  const args = ['-m', model, '-f', wavPath, '-l', langArg(language), '-t', String(settings.threads || 4), '-nt', '-np', '-sns', ...vadArgs(settings)];
  const prompt = usePrompt ? promptFor(language) : null;
  if (prompt) args.push('--prompt', prompt);
  // No --prompt: on 4 s chunks it makes whisper repeat the previous sentence.
  return new Promise((resolve, reject) => {
    execFile(binary, args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) return reject(new Error(whisperError(err)));
      const text = cleanText(stdout);
      resolve(isPromptEcho(text, prompt) ? '' : text);
    });
  });
}

/** Detect the spoken language once (on ≥8 s of speech) so auto mode stops switching languages per chunk. */
function detectLanguage(wavPath, { settings, ...opts }) {
  const binary = findBinary(settings.whisperBinary);
  const model = modelPath(pickModel(settings));
  if (!binary || !fs.existsSync(model)) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(binary, ['-m', model, '-f', wavPath, '-l', 'auto', '-dl', '-t', String(settings.threads || 4)], { timeout: 30_000 }, (err, stdout, stderr) => {
      const m = /auto-detected language: (\w+) \(p = ([\d.]+)\)/.exec(`${stdout}\n${stderr}`);
      resolve(m && Number(m[2]) > (opts.minP ?? 0.5) ? (opts.withP ? { lang: m[1], p: Number(m[2]) } : m[1]) : null);
    });
  });
}

/**
 * Transcribe a whole file (imports). Streams segments as whisper prints them:
 * "[00:00:00.000 --> 00:00:04.000]   text"
 */
function transcribeLong(filePath, { settings, language, onSegment }) {
  const binary = findBinary(settings.whisperBinary);
  if (!binary) return Promise.reject(noBinary());
  const model = modelPath(pickModel(settings));
  if (!fs.existsSync(model)) return Promise.reject(new Error(t('Modelo Whisper em falta. Descarrega-o nas Definições.')));
  const args = ['-m', model, '-f', filePath, '-l', langArg(language), '-t', String(settings.threads || 4), '-np', '-sns', ...vadArgs(settings)];
  if (promptFor(language)) args.push('--prompt', promptFor(language));
  const re = /^\[(\d+):(\d+):(\d+)\.(\d+) --> (\d+):(\d+):(\d+)\.(\d+)\]\s*(.*)$/;
  const toMs = (h, m, s, ms) => ((+h * 60 + +m) * 60 + +s) * 1000 + +ms;
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args);
    let buf = '';
    let errBuf = '';
    child.stdout.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const m = re.exec(line.trim());
        if (!m) continue;
        const text = cleanText(m[9]);
        if (text) onSegment({ start_ms: toMs(m[1], m[2], m[3], m[4]), end_ms: toMs(m[5], m[6], m[7], m[8]), text });
      }
    });
    child.stderr.on('data', (d) => { errBuf = (errBuf + d.toString()).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(whisperError({ code, message: t('código {code}: {err}', { code, err: errBuf.split('\n').filter(Boolean).pop() || '' }) })))));
  });
}

function convertToWav(ffmpeg, input, output) {
  return new Promise((resolve, reject) => {
    execFile(ffmpeg, ['-y', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', output], { timeout: 30 * 60_000 }, (err) => (err ? reject(new Error(t('ffmpeg não conseguiu converter o ficheiro.'))) : resolve(output)));
  });
}

/** Download a ggml model from Hugging Face with progress (bytes). */
async function downloadModel(name, net, onProgress) {
  const m = MODELS[name];
  if (!m) throw new Error(t('Modelo desconhecido'));
  const dest = path.join(modelsDir, m.file);
  const tmp = `${dest}.part`;
  const res = await net.fetch(MODEL_URL(m.file));
  if (!res.ok) throw new Error(t('O download falhou ({status})', { status: res.status }));
  const total = Number(res.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(tmp);
  const reader = res.body.getReader();
  let got = 0;
  let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
    if (Date.now() - last > 200) { last = Date.now(); onProgress({ name, got, total }); }
  }
  await new Promise((r) => out.end(r));
  fs.renameSync(tmp, dest);
  onProgress({ name, got: total || got, total: total || got, done: true });
  return dest;
}

module.exports = { ensureVad, assertReady, cleanText, whisperError, MODELS, setModelsDir, status, findBinary, findFfmpeg, wavHeader, transcribe, transcribeFile, getServer, pruneServers, stopServers, detectLanguage, transcribeLong, convertToWav, downloadModel };
