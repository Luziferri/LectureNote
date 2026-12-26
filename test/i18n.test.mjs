// The Portuguese text is the translation key, so a new phrase without an English entry
// would silently show up in Portuguese. These tests read the source and catch that.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseAst, transformWithEsbuild } from 'vite';
import rendererEn from '../src/renderer/lib/en.js';
import * as ui from '../src/renderer/lib/i18n.js';

const require = createRequire(import.meta.url);
const main = require('../electron/i18n.cjs');
const { PROMPTS } = require('../electron/prompts.cjs');
const ai = require('../electron/ai.cjs');
const whisper = require('../electron/whisper.cjs');

const root = path.join(import.meta.dirname, '..');
const list = (dir, ext) => readdirSync(path.join(root, dir), { recursive: true })
  .filter((f) => ext.test(f)).map((f) => path.join(dir, f));
const rendererFiles = list('src/renderer', /\.jsx?$/).filter((f) => !f.endsWith('lib/en.js'));
const mainFiles = list('electron', /\.cjs$/).filter((f) => !/i18n|prompts/.test(f));
const source = (f) => readFileSync(path.join(root, f), 'utf8');

const STRING = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/y;
const unescape = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');

/** String literals inside the first argument of every t(…) / tr(…) call. */
function usedKeys(code) {
  const keys = [];
  for (const call of code.matchAll(/(?<![\w.$])tr?\(/g)) {
    let i = call.index + call[0].length;
    for (let depth = 0; i < code.length; i++) {
      STRING.lastIndex = i;
      const m = STRING.exec(code);
      if (m) {
        const compared = /[=!]==?\s*$/.test(code.slice(0, i)) || /^\s*[=!]==?/.test(code.slice(STRING.lastIndex));
        if (depth === 0 && !compared) keys.push(unescape(m[1] ?? m[2]));
        i = STRING.lastIndex - 1;
        continue;
      }
      if ('([{'.includes(code[i])) depth++;
      else if (')]}'.includes(code[i])) { if (!depth) break; depth--; }
      else if (code[i] === ',' && !depth) break;
    }
  }
  return keys;
}

const vars = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort();

for (const [name, files, dict] of [['interface', rendererFiles, rendererEn], ['main process', mainFiles, main.EN]]) {
  test(`${name}: every translated phrase has an English version`, () => {
    let total = 0;
    const missing = files.flatMap((f) => {
      const keys = usedKeys(source(f));
      total += keys.length;
      return keys.filter((k) => !(k in dict)).map((k) => `${f}: ${k}`);
    });
    assert.ok(total > 50, 'the scanner found the t() calls');
    assert.deepEqual(missing, []);
  });

  test(`${name}: translations keep the same {placeholders}`, () => {
    const wrong = Object.entries(dict).filter(([pt, en]) => String(vars(pt)) !== String(vars(en)));
    assert.deepEqual(wrong, []);
  });
}

/** Every text in a file, comments left out: string literals, JSX text and template pieces. */
async function texts(file) {
  const { code } = await transformWithEsbuild(source(file), file, { jsx: 'transform' });
  const out = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'Literal' && typeof node.value === 'string') out.push(node.value);
    if (node.type === 'TemplateElement') out.push(node.value.cooked);
    for (const child of Object.values(node)) walk(child);
  };
  walk(parseAst(code));
  return out;
}

test('interface: no Portuguese text outside the dictionary', async () => {
  const found = [];
  for (const f of rendererFiles) {
    for (const s of await texts(f)) if (/[ãõçáéíóúâêôà]/i.test(s) && !(s in rendererEn)) found.push(`${path.basename(f)}: ${s}`);
  }
  // Language names are written in their own language.
  assert.deepEqual([...new Set(found)].filter((s) => !/: Português( \(\w+\))?$/.test(s)), []);
});

test('main process: provider, model and language descriptions are translated', () => {
  const texts = [
    ...Object.values(ai.PROVIDERS).flatMap((p) => [p.speed, p.note, ...p.steps]),
    ...Object.values(whisper.MODELS).flatMap((m) => [m.note, m.rec]).filter(Boolean),
    'português', 'inglês', 'neerlandês', 'francês', 'alemão', 'espanhol', 'italiano',
  ];
  assert.deepEqual(texts.filter((s) => !(s in main.EN)), []);
});

test('both languages have the same AI prompts, and the outline keeps its JSON keys', () => {
  assert.deepEqual(Object.keys(PROMPTS.en), Object.keys(PROMPTS.pt));
  const keys = (s) => [...s.matchAll(/"(\w+)":/g)].map((m) => m[1]);
  assert.deepEqual(keys(PROMPTS.en.outline), keys(PROMPTS.pt.outline));
});

test('t() translates, fills placeholders and falls back to Portuguese', () => {
  main.setLang('en');
  assert.equal(main.t('Orador {n}', { n: 2 }), 'Speaker 2');
  assert.equal(main.t('Frase sem tradução {x}', { x: 1 }), 'Frase sem tradução 1');
  main.setLang('pt');
  assert.equal(main.t('Orador {n}', { n: 2 }), 'Orador 2');
  ui.setLang('en');
  assert.equal(ui.t('Hoje'), 'Today');
  ui.setLang('pt');
  assert.equal(ui.t('Hoje'), 'Hoje');
});

test('automatic language follows the first system language', () => {
  assert.equal(main.resolveLang('auto', ['pt-PT', 'en-US']), 'pt');
  assert.equal(main.resolveLang('auto', ['pt-BR']), 'pt');
  assert.equal(main.resolveLang('auto', ['en-US', 'pt-PT']), 'en');
  assert.equal(main.resolveLang('auto', ['nl-NL']), 'en');
  assert.equal(main.resolveLang('auto', []), 'en');
  assert.equal(main.resolveLang('pt', ['en-US']), 'pt');
  main.setLang('en', ['nl-NL', 'en-US']);
  assert.equal(main.locale(), 'en-US');
  main.setLang('pt');
  assert.equal(main.locale(), 'pt-PT');
});

test('only titles made up by the app are replaced by the AI title', async () => {
  const { defaultNoteTitle } = await import('../src/renderer/lib/format.js');
  for (const lang of ['pt', 'en']) {
    ui.setLang(lang);
    for (const at of [new Date(2026, 0, 5, 9, 3), new Date(2026, 11, 26, 14, 30)]) assert.ok(main.isDefaultTitle(defaultNoteTitle(at)), defaultNoteTitle(at));
  }
  ui.setLang('pt');
  for (const t of ['Lecture on Dec 26, 2:30 PM', 'Nova aula']) assert.ok(main.isDefaultTitle(t), t);
  for (const t of ['Aula de Economia', 'Aula de Direito, parte 2', 'Lecture on Thermodynamics', 'Nova aula de Química']) assert.ok(!main.isDefaultTitle(t), t);
});
