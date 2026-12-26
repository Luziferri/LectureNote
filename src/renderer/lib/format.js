import { t as tr, locale } from './i18n.js';

export function fmtTime(ms = 0) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

/** "1 h 12 min", "38 min", "45 s" */
export function fmtDuration(ms = 0) {
  const totalMin = Math.round(ms / 60000);
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

const FORMATS = {
  day: { weekday: 'long', day: 'numeric', month: 'long' },
  time: { hour: '2-digit', minute: '2-digit' },
  short: { day: 'numeric', month: 'short' },
};
const cache = new Map();
/** Intl formatters are slow to build: keep one per language and shape. */
function fmt(kind, t) {
  const key = `${locale()}|${kind}`;
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat(locale(), FORMATS[kind]));
  return cache.get(key).format(new Date(t));
}

export const fmtClock = (t) => fmt('time', t);
export const fmtShortDate = (t) => fmt('short', t);

export function dayLabel(t) {
  const d = new Date(t);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400000);
  if (diff === 0) return tr('Hoje');
  if (diff === 1) return tr('Ontem');
  const s = fmt('day', d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function defaultNoteTitle(t = Date.now()) {
  return tr('Aula de {date}, {time}', { date: fmt('short', t), time: fmt('time', t) });
}

/** Provider and IPC failures arrive wrapped by Electron: keep only the readable part. */
export const cleanErr = (e) => String(e?.message ?? e ?? '').replace(/^(Error: )?Error invoking remote method '[^']+': /, '').replace(/^(\w*Error: )+/, '');

/** Parse "12:40" or "1:02:03" into ms. */
export function parseStamp(s) {
  return s.split(':').map(Number).reduce((acc, n) => acc * 60 + n, 0) * 1000;
}

export const mediaUrl = (rel) => (rel ? `lnmedia://${rel.split('/')[0]}/${rel.split('/').slice(1).map(encodeURIComponent).join('/')}` : '');

/** A stable, pale identity tint per speaker name. Hues ≥60° apart. */
const HUES = [205, 330, 140, 30, 265, 85];
export function speakerHue(name = '') {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}

// ---------- platform ----------
export const IS_MAC = /Mac/.test(navigator.platform || navigator.userAgent);
/** "⇧⌘H" on Mac, "Ctrl+Shift+H" on Windows. */
export function sc(text) {
  if (IS_MAC || typeof text !== 'string') return text;
  return text.replace(/([⇧⌥]*)⌘([⇧⌥]*)(\S)/g, (_, a, b, key) => {
    const mods = `${a}${b}`;
    return `Ctrl+${mods.includes('⇧') ? 'Shift+' : ''}${mods.includes('⌥') ? 'Alt+' : ''}${key.toUpperCase()}`;
  }).replace(/⇧/g, 'Shift+').replace(/⌥/g, 'Alt+');
}
