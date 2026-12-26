// "Distinguir vozes": speaker diarization with sherpa-onnx (k2-fsa, open source), fully local.
// 1) pyannote segmentation finds speech turns, 2) CAM++ voice embeddings group them by speaker,
// 3) each turn is re-transcribed with the correction model and labelled "Orador N".
const { fork, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { t } = require('./i18n.cjs');

const SEG_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2';
const EMB_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx';

async function download(net, url, dest) {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(t('O download falhou ({status})', { status: res.status }));
  const tmp = `${dest}.part`;
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(tmp, dest);
}

/** Official models, downloaded once (~37 MB) into <models>/diarization. */
async function ensureModels(modelsDir, net) {
  const dir = path.join(modelsDir, 'diarization');
  fs.mkdirSync(dir, { recursive: true });
  const segModel = path.join(dir, 'sherpa-onnx-pyannote-segmentation-3-0', 'model.onnx');
  const embModel = path.join(dir, '3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx');
  if (!fs.existsSync(segModel)) {
    const tarFile = path.join(dir, 'segmentation.tar.bz2');
    await download(net, SEG_URL, tarFile);
    await new Promise((resolve, reject) => execFile('tar', ['xjf', tarFile, '-C', dir], (err) => (err ? reject(new Error(t('Não foi possível extrair o modelo de segmentação'))) : resolve())));
    fs.rmSync(tarFile, { force: true });
  }
  if (!fs.existsSync(embModel)) await download(net, EMB_URL, embModel);
  return { segModel, embModel };
}

/** Run the worker in a separate Node process (ELECTRON_RUN_AS_NODE) so the UI never freezes. */
function findTurns(job) {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'diarize-worker.cjs'), [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    let errTail = '';
    child.stderr?.on('data', (d) => { errTail = (errTail + d).slice(-500); });
    child.on('message', (m) => { child.kill(); m.ok ? resolve(m.turns) : reject(new Error(m.error)); });
    child.on('exit', (code) => { if (code) reject(new Error(t('A análise de vozes terminou com erro ({code}). {err}', { code, err: errTail }))); });
    child.send(job);
  });
}

/** Tidy raw turns: merge same-speaker turns close together, absorb blips, cap length for transcription. */
function tidyTurns(raw) {
  const turns = raw.map((t) => ({ ...t })).sort((a, b) => a.start - b.start);
  const merged = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.speaker === t.speaker && t.start - last.end < 1.2) last.end = Math.max(last.end, t.end);
    else if (last && t.start < last.end) {
      // overlapping speech: keep the longer turn's speaker for the overlap
      if (t.end - t.start > last.end - last.start) { last.end = t.start; merged.push(t); } else if (t.end > last.end) merged.push({ ...t, start: last.end });
    } else merged.push(t);
  }
  // blips under 0.8 s join the previous turn (often a cough or "hm")
  const clean = [];
  for (const t of merged) {
    if (t.end - t.start < 0.8 && clean.length) clean[clean.length - 1].end = Math.max(clean[clean.length - 1].end, t.end);
    else clean.push(t);
  }
  const pieces = [];
  for (const t of clean) {
    for (let s = t.start; s < t.end; s += 30) pieces.push({ start: s, end: Math.min(t.end, s + 30), speaker: t.speaker });
  }
  return pieces.filter((p) => p.end - p.start >= 0.5);
}

module.exports = { ensureModels, findTurns, tidyTurns };
