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

const dayFmt = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' });
const shortFmt = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short' });

export const fmtClock = (t) => timeFmt.format(new Date(t));
export const fmtShortDate = (t) => shortFmt.format(new Date(t));

export function dayLabel(t) {
  const d = new Date(t);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  const s = dayFmt.format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function defaultNoteTitle(t = Date.now()) {
  const d = new Date(t);
  return `Aula de ${shortFmt.format(d)}, ${timeFmt.format(d)}`;
}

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
