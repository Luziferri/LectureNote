import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ai = require('../electron/ai.cjs');
const whisper = require('../electron/whisper.cjs');
const exporter = require('../electron/exporter.cjs');
const { tidyTurns } = require('../electron/diarize.cjs');
const i18n = require('../electron/i18n.cjs');

test('fmt shows hours only when there are any', () => {
  assert.equal(ai.fmt(65_000), '01:05');
  assert.equal(ai.fmt(3_725_000), '1:02:05');
});

test('fit keeps the start and the end within the limit', () => {
  const text = `START${'x'.repeat(5000)}END`;
  assert.equal(ai.fit('short', 100), 'short');
  for (const lang of ['pt', 'en']) {
    i18n.setLang(lang);
    const out = ai.fit(text, 1000);
    assert.ok(out.length <= 1000 && out.startsWith('START') && out.endsWith('END'));
  }
  i18n.setLang('pt');
});

test('parseJson reads an outline wrapped in other text and turns times into ms', () => {
  const out = ai.parseJson('Sure!\n```json\n{"title":"T","sections":[{"start":"12:40"},{"title":"A","start":"1:02:03","bullets":["b"]}]}\n```');
  assert.equal(out.sections[0].start_ms, 760_000);
  assert.equal(out.sections[1].start_ms, 3_723_000);
  assert.equal(out.sections[0].title, 'Secção');
  assert.deepEqual(out.keywords, []);
  assert.throws(() => ai.parseJson('no json here'));
});

test('cleanText drops what whisper invents on silence and keeps real speech', () => {
  for (const junk of ['[Music]', 'Thank you.', 'Obrigado.', '...', 'Legendas pela comunidade Amara.org']) assert.equal(whisper.cleanText(junk), '', junk);
  assert.equal(whisper.cleanText('  The  demand curve\nslopes down. '), 'The demand curve slopes down.');
});

test("'auto' picks an installed model, and a missing one is reported before any work", () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ln-test-'));
  try {
    whisper.setModelsDir(dir);
    assert.equal(whisper.status({ whisperModel: 'auto' }).modelReady, false);
    assert.throws(() => whisper.assertReady({ whisperModel: 'auto' }));
    writeFileSync(path.join(dir, whisper.MODELS.medium.file), '');
    assert.equal(whisper.status({ whisperModel: 'auto' }).modelReady, true);
    assert.equal(whisper.status({ whisperModel: 'small' }).modelReady, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('tidyTurns returns turns in order', () => {
  const turns = tidyTurns([{ start: 5, end: 9, speaker: 1 }, { start: 0, end: 4, speaker: 0 }]);
  assert.deepEqual(turns.map((x) => x.speaker), [0, 1]);
});

test('Markdown export follows the language of the app', () => {
  const data = {
    note: { title: 'Micro', created_at: Date.UTC(2026, 0, 5, 12), duration_ms: 60_000, summary: null },
    segments: [{ id: 1, kind: 'text', start_ms: 0, end_ms: 5000, speaker: 'Professor', text: 'Hello' }],
    annotations: [],
  };
  i18n.setLang('en');
  assert.match(exporter.toMarkdown(data, 'all', () => ''), /## Summary[\s\S]*No summary yet[\s\S]*## Transcript/);
  i18n.setLang('pt');
  assert.match(exporter.toMarkdown(data, 'all', () => ''), /## Resumo[\s\S]*## Transcrição/);
});
