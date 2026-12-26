import { t } from './i18n.js';

// Microphone capture → 16 kHz mono Int16 chunks of ≈3 s for whisper.cpp (text appears faster).
// Chunks are cut at the quietest 20 ms between 2.0 s and 3.4 s so words are rarely split;
// each paragraph is later re-transcribed whole in the main process for accuracy.

const SR = 16000;
const MIN_CUT = SR * 2;
const MAX_CHUNK = SR * 3.4;
const FRAME = 320; // 20 ms

const WORKLET = `
class LnCapture extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('ln-capture', LnCapture);
`;

function rms(f32) {
  let s = 0;
  for (let i = 0; i < f32.length; i++) s += f32[i] * f32[i];
  return Math.sqrt(s / Math.max(1, f32.length));
}

function toInt16(f32) {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

function quietestCut(all) {
  let best = all.length;
  let bestE = Infinity;
  for (let i = MIN_CUT; i + FRAME <= Math.min(all.length, MAX_CHUNK); i += FRAME / 2) {
    let e = 0;
    for (let j = i; j < i + FRAME; j++) e += all[j] * all[j];
    if (e < bestE) { bestE = e; best = i + FRAME / 2; }
  }
  return best;
}

export class MicRecorder {
  constructor({ onChunk }) {
    this.onChunk = onChunk;
    this.buf = [];
    this.bufLen = 0;
    this.paused = false;
    this.muted = false;
  }

  /**
   * source: 'mic' (in the room) · 'system' (what the computer plays: Teams, Zoom, Meet, YouTube) · 'both'.
   * System audio comes through getDisplayMedia with loopback audio (granted in the main process);
   * the video track is dropped immediately — only the sound is kept.
   */
  async start(deviceId, source = 'mic', opts = {}) {
    this.streams = [];
    const labels = [];
    if (source === 'mic' || source === 'both') {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          channelCount: 1,
          // with 'both' the mic also hears the speakers: echo cancellation removes that copy
          echoCancellation: source === 'both',
          // off: browser noise suppression treats a distant, quiet lecturer as noise; whisper copes with noise fine
          noiseSuppression: !!opts.noiseSuppression,
          autoGainControl: opts.autoGain !== false,
        },
      });
      this.streams.push(mic);
      labels.push(mic.getAudioTracks()[0]?.label || t('Microfone'));
    }
    if (source === 'system' || source === 'both') {
      let sys;
      try {
        sys = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } catch (err) {
        this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
        throw new Error(t('Não foi possível captar o áudio do computador. No macOS, dá acesso em Definições do Sistema › Privacidade › Gravação de ecrã e de áudio do sistema.'));
      }
      sys.getVideoTracks().forEach((t) => t.stop());
      if (!sys.getAudioTracks().length) {
        this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
        throw new Error(t('O sistema não entregou áudio do computador. Atualiza o sistema operativo ou usa «Microfone».'));
      }
      this.streams.push(sys);
      labels.push(t('Áudio do computador'));
    }
    this.stream = this.streams[0];
    this.ctx = new AudioContext({ sampleRate: SR });
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    // Every input goes into one mixer → rumble filter → analyser (waveform) + worklet (chunks for whisper).
    // The high-pass removes ventilation / projector / desk rumble (< ~100 Hz): voice has nothing there,
    // and that rumble is what makes whisper invent phrases in a quiet lecture hall.
    const mix = this.ctx.createGain();
    for (const st of this.streams) this.ctx.createMediaStreamSource(st).connect(mix);
    this.source = this.ctx.createBiquadFilter();
    this.source.type = 'highpass';
    this.source.frequency.value = opts.rumbleCutHz ?? 100;
    this.source.Q.value = 0.7;
    mix.connect(this.source);
    // Room meter on the unfiltered mix: voice band vs rumble → adaptive rumble cut + "voice signal" indicator.
    this.opts = opts;
    this.meter = this.ctx.createAnalyser();
    this.meter.fftSize = 2048;
    this.meter.smoothingTimeConstant = 0.3;
    mix.connect(this.meter);
    this.meterBuf = new Float32Array(this.meter.frequencyBinCount);
    this.signal = { quality: 'starting', snr: 0 };
    this.hist = [];
    this.meterTimer = setInterval(() => this._measure(), 250);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.6;
    this.node = new AudioWorkletNode(this.ctx, 'ln-capture', { numberOfOutputs: 1 });
    this.node.port.onmessage = (e) => this._push(e.data);
    const sink = this.ctx.createGain();
    sink.gain.value = 0;
    this.source.connect(this.analyser);
    this.source.connect(this.node);
    this.node.connect(sink).connect(this.ctx.destination);
    this.levels = new Uint8Array(this.analyser.frequencyBinCount);
    return labels.join(' + ');
  }

  _push(f32) {
    if (this.paused) return;
    const data = this.muted ? new Float32Array(f32.length) : f32;
    this.buf.push(data);
    this.bufLen += data.length;
    if (this.bufLen >= MAX_CHUNK) this._flush(false);
  }

  _flush(final) {
    if (!this.bufLen) return;
    const all = new Float32Array(this.bufLen);
    let o = 0;
    for (const b of this.buf) { all.set(b, o); o += b.length; }
    const cut = final ? all.length : quietestCut(all);
    const chunk = all.subarray(0, cut);
    const rest = all.slice(cut);
    this.buf = rest.length ? [rest] : [];
    this.bufLen = rest.length;
    const pcm = toInt16(chunk);
    this.onChunk(new Uint8Array(pcm.buffer), { rms: rms(chunk) });
  }

  _band(lo, hi) {
    const hz = SR / this.meter.fftSize;
    let p = 0; let n = 0;
    for (let i = Math.max(1, Math.floor(lo / hz)); i <= Math.min(this.meterBuf.length - 1, Math.ceil(hi / hz)); i++) { p += 10 ** (this.meterBuf[i] / 10); n++; }
    return 10 * Math.log10(p / Math.max(1, n) + 1e-12);
  }

  /**
   * Every 250 ms: voice band (300–3400 Hz) against the room's own floor, and rumble (< 150 Hz).
   * quality: 'good' | 'weak' | 'none'. With autoAudio the rumble cut follows the room.
   */
  _measure() {
    if (!this.meter || this.paused) return;
    this.meter.getFloatFrequencyData(this.meterBuf);
    const voice = this._band(300, 3400);
    const low = this._band(30, 150);
    this.hist.push({ voice, low, t: Date.now() });
    const cut = Date.now() - 12_000;
    while (this.hist.length && this.hist[0].t < cut) this.hist.shift();
    // floor = quiet moments of this room (10th percentile); peak = loudest recent voice (last 4 s)
    const sorted = this.hist.map((h) => h.voice).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.1)] ?? voice;
    const recent = this.hist.filter((h) => h.t > Date.now() - 4000);
    const peak = Math.max(...recent.map((h) => h.voice));
    const snr = peak - floor;
    const lowAvg = recent.reduce((a, h) => a + h.low, 0) / Math.max(1, recent.length);
    const voiceAvg = recent.reduce((a, h) => a + h.voice, 0) / Math.max(1, recent.length);
    const rumbly = lowAvg - voiceAvg > 6;
    this.signal = {
      quality: this.muted ? 'muted' : this.hist.length < 8 ? 'starting' : snr > 14 ? 'good' : snr > 6 ? 'weak' : 'none',
      snr: Math.round(snr),
      rumbly,
    };
    if (this.opts.autoAudio !== false) {
      const base = this.opts.rumbleCutHz ?? 100;
      const want = rumbly ? Math.max(base, 180) : base;
      if (Math.abs(this.source.frequency.value - want) > 1) this.source.frequency.setTargetAtTime(want, this.ctx.currentTime, 0.5);
    }
  }

  /** 0..1 levels for the live waveform (empty while paused or muted). */
  readLevels(bars) {
    const out = new Array(bars).fill(0);
    if (!this.analyser || this.paused || this.muted) return out;
    this.analyser.getByteFrequencyData(this.levels);
    const usable = Math.floor(this.levels.length * 0.45); // speech band
    const per = Math.max(1, Math.floor(usable / bars));
    for (let i = 0; i < bars; i++) {
      let m = 0;
      for (let j = 0; j < per; j++) m = Math.max(m, this.levels[i * per + j] || 0);
      out[i] = m / 255;
    }
    return out;
  }

  pause() { this.paused = true; this._flush(true); this.ctx?.suspend(); }
  resume() { this.paused = false; this.ctx?.resume(); }
  setMuted(m) { this.muted = m; }

  async stop() {
    clearInterval(this.meterTimer);
    this.paused = true;
    this._flush(true);
    (this.streams || [this.stream]).forEach((s) => s?.getTracks().forEach((t) => t.stop()));
    try { await this.ctx?.close(); } catch { /* already closed */ }
  }
}

export async function listMics() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, label: d.label || t('Microfone') }));
}
