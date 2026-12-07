// SQLite storage in app.getPath('userData')/lecturenote.db
// Uses the SQLite built into Electron's Node (node:sqlite): no native module to compile,
// so the same code ships to macOS and Windows. Same file format as before (existing lectures keep working).
const { DatabaseSync } = require('node:sqlite');

const clean = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
const cleanArgs = (args) => args.map((a) => (a && typeof a === 'object' && !Buffer.isBuffer(a) && !Array.isArray(a)
  ? Object.fromEntries(Object.entries(a).map(([k, v]) => [k, clean(v)]))
  : clean(a)));

/** Tiny better-sqlite3-style facade over node:sqlite (prepare().run/get/all, pragma, exec). */
class Database {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.cache = new Map();
  }
  exec(sql) { return this.db.exec(sql); }
  pragma(p) { return this.db.exec(`PRAGMA ${p}`); }
  prepare(sql) {
    let st = this.cache.get(sql);
    if (!st) {
      st = this.db.prepare(sql);
      st.setAllowUnknownNamedParameters?.(true); // callers pass whole objects; extra keys are fine
      this.cache.set(sql, st);
    }
    return {
      run: (...args) => {
        const r = st.run(...cleanArgs(args));
        return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
      },
      get: (...args) => { const row = st.get(...cleanArgs(args)); return row ? { ...row } : undefined; },
      all: (...args) => st.all(...cleanArgs(args)).map((row) => ({ ...row })),
    };
  }
}
const path = require('node:path');

let db;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'folder',      -- 'channel' | 'folder'
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  language TEXT,
  audio_path TEXT,
  summary TEXT,                              -- JSON: { title, overview, keywords, sections, action_items }
  summary_at INTEGER,
  status TEXT NOT NULL DEFAULT 'idle',       -- 'idle' | 'recording' | 'importing'
  source TEXT NOT NULL DEFAULT 'mic'         -- 'mic' | 'import'
);
CREATE TABLE IF NOT EXISTS segments (
  id INTEGER PRIMARY KEY,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  speaker TEXT NOT NULL DEFAULT 'Professor',
  text TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'text',         -- 'text' | 'image'
  image_path TEXT,
  highlighted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_segments_note ON segments(note_id, start_ms);
CREATE TABLE IF NOT EXISTS annotations (
  id INTEGER PRIMARY KEY,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  segment_id INTEGER REFERENCES segments(id) ON DELETE SET NULL,
  t_ms INTEGER NOT NULL,
  kind TEXT NOT NULL,                        -- 'highlight' | 'comment' | 'image'
  text TEXT,
  image_path TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_annotations_note ON annotations(note_id, t_ms);
CREATE TABLE IF NOT EXISTS chats (
  id INTEGER PRIMARY KEY,
  note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,  -- NULL = global chat across all lectures
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  provider TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE VIRTUAL TABLE IF NOT EXISTS segments_fts USING fts5(
  text, content='segments', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS seg_ai AFTER INSERT ON segments BEGIN
  INSERT INTO segments_fts(rowid, text) VALUES (new.id, new.text);
END;
CREATE TRIGGER IF NOT EXISTS seg_ad AFTER DELETE ON segments BEGIN
  INSERT INTO segments_fts(segments_fts, rowid, text) VALUES ('delete', old.id, old.text);
END;
CREATE TRIGGER IF NOT EXISTS seg_au AFTER UPDATE OF text ON segments BEGIN
  INSERT INTO segments_fts(segments_fts, rowid, text) VALUES ('delete', old.id, old.text);
  INSERT INTO segments_fts(rowid, text) VALUES (new.id, new.text);
END;
`;

function init(dir) {
  db = new Database(path.join(dir, 'lecturenote.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  const hasGeneral = db.prepare("SELECT id FROM folders WHERE kind = 'channel' LIMIT 1").get();
  if (!hasGeneral) {
    db.prepare("INSERT INTO folders (name, kind, created_at) VALUES ('General', 'channel', ?)").run(Date.now());
  }
  return db;
}

const now = () => Date.now();

// ---------- folders ----------
const listFolders = () => db.prepare(`
  SELECT f.*, (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id) AS note_count
  FROM folders f ORDER BY f.kind = 'channel' DESC, f.name COLLATE NOCASE`).all();
const createFolder = (name) => {
  const r = db.prepare("INSERT INTO folders (name, kind, created_at) VALUES (?, 'folder', ?)").run(name.trim(), now());
  return db.prepare('SELECT * FROM folders WHERE id = ?').get(r.lastInsertRowid);
};
const renameFolder = (id, name) => db.prepare('UPDATE folders SET name = ? WHERE id = ?').run(name.trim(), id);
const deleteFolder = (id) => db.prepare("DELETE FROM folders WHERE id = ? AND kind = 'folder'").run(id);
const generalChannelId = () => db.prepare("SELECT id FROM folders WHERE kind = 'channel' ORDER BY id LIMIT 1").get().id;

// ---------- notes ----------
function listNotes({ folderId } = {}) {
  const where = folderId ? 'WHERE n.folder_id = @folderId' : '';
  return db.prepare(`
    SELECT n.id, n.title, n.folder_id, n.created_at, n.updated_at, n.duration_ms, n.status, n.source,
           n.audio_path IS NOT NULL AS has_audio, f.name AS folder_name,
           json_extract(n.summary, '$.overview') AS overview,
           (SELECT text FROM segments s WHERE s.note_id = n.id AND s.kind = 'text' ORDER BY start_ms LIMIT 1) AS preview,
           (SELECT COUNT(*) FROM annotations a WHERE a.note_id = n.id) AS annotation_count
    FROM notes n LEFT JOIN folders f ON f.id = n.folder_id
    ${where}
    ORDER BY n.created_at DESC`).all({ folderId });
}
const getNoteRow = (id) => db.prepare(`
  SELECT n.*, f.name AS folder_name FROM notes n LEFT JOIN folders f ON f.id = n.folder_id WHERE n.id = ?`).get(id);
function getNote(id) {
  const note = getNoteRow(id);
  if (!note) return null;
  return { note: parseNote(note), segments: listSegments(id), annotations: listAnnotations(id) };
}
function parseNote(n) {
  let summary = null;
  try { summary = n.summary ? JSON.parse(n.summary) : null; } catch { summary = null; }
  return { ...n, summary };
}
function createNote({ title, folderId, source = 'mic', language }) {
  const t = now();
  const r = db.prepare(`INSERT INTO notes (title, folder_id, created_at, updated_at, source, language)
                        VALUES (?, ?, ?, ?, ?, ?)`).run(title, folderId || generalChannelId(), t, t, source, language || null);
  return parseNote(getNoteRow(r.lastInsertRowid));
}
const NOTE_FIELDS = ['title', 'folder_id', 'duration_ms', 'language', 'audio_path', 'summary', 'summary_at', 'status'];
function updateNote(id, patch) {
  const keys = Object.keys(patch).filter((k) => NOTE_FIELDS.includes(k));
  if (!keys.length) return;
  const vals = keys.map((k) => (k === 'summary' && patch[k] && typeof patch[k] !== 'string' ? JSON.stringify(patch[k]) : patch[k]));
  db.prepare(`UPDATE notes SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...vals, now(), id);
}
const deleteNote = (id) => db.prepare('DELETE FROM notes WHERE id = ?').run(id);
const notesWithStatus = (status) => db.prepare('SELECT * FROM notes WHERE status = ?').all(status);

// ---------- segments ----------
const listSegments = (noteId) => db.prepare('SELECT * FROM segments WHERE note_id = ? ORDER BY start_ms, id').all(noteId);
const getSegment = (id) => db.prepare('SELECT * FROM segments WHERE id = ?').get(id);
function addSegment(s) {
  const r = db.prepare(`INSERT INTO segments (note_id, start_ms, end_ms, speaker, text, kind, image_path)
                        VALUES (@note_id, @start_ms, @end_ms, @speaker, @text, @kind, @image_path)`).run({
    speaker: 'Professor', kind: 'text', image_path: null, text: '', ...s,
  });
  return getSegment(r.lastInsertRowid);
}
const SEG_FIELDS = ['text', 'speaker', 'highlighted', 'end_ms'];
function updateSegment(id, patch) {
  const keys = Object.keys(patch).filter((k) => SEG_FIELDS.includes(k));
  if (keys.length) db.prepare(`UPDATE segments SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...patch, id });
  return getSegment(id);
}
const deleteSegment = (id) => db.prepare('DELETE FROM segments WHERE id = ?').run(id);
const renameSpeaker = (noteId, from, to) => db.prepare('UPDATE segments SET speaker = ? WHERE note_id = ? AND speaker = ?').run(to, noteId, from);
const lastTextSegment = (noteId) => db.prepare("SELECT * FROM segments WHERE note_id = ? AND kind = 'text' ORDER BY start_ms DESC, id DESC LIMIT 1").get(noteId);
const segmentAt = (noteId, tMs) => db.prepare(`
  SELECT * FROM segments WHERE note_id = ? AND kind = 'text' AND start_ms <= ? ORDER BY start_ms DESC LIMIT 1`).get(noteId, tMs);

/** Replace a lecture's text paragraphs in one go (images stay). Returns the new rows. */
function replaceTextSegments(noteId, segs) {
  db.exec('BEGIN');
  try {
    db.prepare("DELETE FROM segments WHERE note_id = ? AND kind = 'text'").run(noteId);
    const ins = db.prepare(`INSERT INTO segments (note_id, start_ms, end_ms, speaker, text, kind, highlighted)
                            VALUES (?, ?, ?, ?, ?, 'text', ?)`);
    for (const s of segs) ins.run(noteId, s.start_ms, s.end_ms, s.speaker, s.text, s.highlighted ? 1 : 0);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return db.prepare("SELECT * FROM segments WHERE note_id = ? AND kind = 'text' ORDER BY start_ms, id").all(noteId);
}
/** Put back paragraphs exactly as they were (same ids), for "Desfazer". */
function restoreTextSegments(noteId, segs) {
  db.exec('BEGIN');
  try {
    db.prepare("DELETE FROM segments WHERE note_id = ? AND kind = 'text'").run(noteId);
    const ins = db.prepare(`INSERT INTO segments (id, note_id, start_ms, end_ms, speaker, text, kind, image_path, highlighted)
                            VALUES (?, ?, ?, ?, ?, ?, 'text', NULL, ?)`);
    for (const s of segs) ins.run(s.id, noteId, s.start_ms, s.end_ms, s.speaker, s.text, s.highlighted ? 1 : 0);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}
const setAnnotationSegment = (id, segId) => db.prepare('UPDATE annotations SET segment_id = ? WHERE id = ?').run(segId, id);

// ---------- annotations ----------
const listAnnotations = (noteId) => db.prepare('SELECT * FROM annotations WHERE note_id = ? ORDER BY t_ms, id').all(noteId);
function addAnnotation(a) {
  const r = db.prepare(`INSERT INTO annotations (note_id, segment_id, t_ms, kind, text, image_path, created_at)
                        VALUES (@note_id, @segment_id, @t_ms, @kind, @text, @image_path, @created_at)`).run({
    segment_id: null, text: null, image_path: null, ...a, created_at: now(),
  });
  return db.prepare('SELECT * FROM annotations WHERE id = ?').get(r.lastInsertRowid);
}
const updateAnnotation = (id, text) => db.prepare('UPDATE annotations SET text = ? WHERE id = ?').run(text, id);
const getAnnotation = (id) => db.prepare('SELECT * FROM annotations WHERE id = ?').get(id);
const deleteAnnotation = (id) => db.prepare('DELETE FROM annotations WHERE id = ?').run(id);

// ---------- chats ----------
const listChats = (noteId) => (noteId
  ? db.prepare('SELECT * FROM chats WHERE note_id = ? ORDER BY created_at DESC').all(noteId)
  : db.prepare('SELECT * FROM chats WHERE note_id IS NULL ORDER BY created_at DESC').all());
function createChat(noteId, title) {
  const r = db.prepare('INSERT INTO chats (note_id, title, created_at) VALUES (?, ?, ?)').run(noteId || null, title, now());
  return db.prepare('SELECT * FROM chats WHERE id = ?').get(r.lastInsertRowid);
}
const renameChat = (id, title) => db.prepare('UPDATE chats SET title = ? WHERE id = ?').run(title, id);
const deleteChat = (id) => db.prepare('DELETE FROM chats WHERE id = ?').run(id);
const listMessages = (chatId) => db.prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY id').all(chatId);
function addMessage(chatId, role, content, provider) {
  const r = db.prepare('INSERT INTO messages (chat_id, role, content, provider, created_at) VALUES (?, ?, ?, ?, ?)').run(chatId, role, content, provider || null, now());
  return db.prepare('SELECT * FROM messages WHERE id = ?').get(r.lastInsertRowid);
}

// ---------- settings ----------
function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}
const setSetting = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));

// ---------- search ----------
function ftsQuery(q) {
  const tokens = q.normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1).slice(0, 8);
  return tokens.map((t) => `"${t.replace(/"/g, '')}"*`).join(' ');
}
function search(q, limit = 30) {
  const query = ftsQuery(q);
  const like = `%${q.trim()}%`;
  const notes = db.prepare(`
    SELECT id, title, created_at, duration_ms, json_extract(summary, '$.overview') AS overview FROM notes
    WHERE title LIKE ? OR summary LIKE ? ORDER BY created_at DESC LIMIT 8`).all(like, like);
  let segments = [];
  if (query) {
    try {
      segments = db.prepare(`
        SELECT s.id, s.note_id, s.start_ms, s.speaker, n.title,
               snippet(segments_fts, 0, '[[', ']]', '…', 14) AS snip
        FROM segments_fts JOIN segments s ON s.id = segments_fts.rowid JOIN notes n ON n.id = s.note_id
        WHERE segments_fts MATCH ? ORDER BY rank LIMIT ?`).all(query, limit);
    } catch { segments = []; }
  }
  return { notes, segments };
}
// Retrieval for the global AI chat: best matching paragraphs across every lecture.
function retrieve(q, limit = 40) {
  const tokens = ftsQuery(q).split(' ').filter(Boolean);
  if (!tokens.length) return [];
  try {
    return db.prepare(`
      SELECT s.note_id, s.start_ms, s.text, n.title, n.created_at
      FROM segments_fts JOIN segments s ON s.id = segments_fts.rowid JOIN notes n ON n.id = s.note_id
      WHERE segments_fts MATCH ? ORDER BY rank LIMIT ?`).all(tokens.join(' OR '), limit);
  } catch { return []; }
}
const allSummaries = () => db.prepare(`
  SELECT id, title, created_at, duration_ms, summary FROM notes ORDER BY created_at DESC LIMIT 200`).all().map(parseNote);

function stats() {
  return db.prepare(`SELECT COUNT(*) AS notes, COALESCE(SUM(duration_ms), 0) AS total_ms FROM notes`).get();
}

module.exports = {
  init, listFolders, createFolder, renameFolder, deleteFolder, generalChannelId,
  listNotes, getNote, getNoteRow, createNote, updateNote, deleteNote, notesWithStatus,
  listSegments, getSegment, addSegment, updateSegment, deleteSegment, renameSpeaker, lastTextSegment, segmentAt,
  replaceTextSegments, restoreTextSegments, setAnnotationSegment,
  listAnnotations, addAnnotation, updateAnnotation, getAnnotation, deleteAnnotation,
  listChats, createChat, renameChat, deleteChat, listMessages, addMessage,
  getSetting, setSetting, search, retrieve, allSummaries, stats,
};
