import React from 'react';
import { parseStamp } from './format.js';

// Tiny, safe Markdown renderer for AI answers (no HTML injection).
// Supports: paragraphs, - / 1. lists, ### headings, **bold**, *italic*, `code`, and [mm:ss] timestamps.

const STAMP = /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g;

function inline(text, onStamp, keyBase) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|\[\d{1,2}:\d{2}(?::\d{2})?\])/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={k}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={k}>{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('[')) {
      const stamp = tok.slice(1, -1);
      out.push(
        onStamp ? (
          <button key={k} type="button" onClick={() => onStamp(parseStamp(stamp))} className="tnum rounded-md bg-raised2 px-1.5 py-px text-small font-medium text-accent-ink hover:bg-control/40">
            {stamp}
          </button>
        ) : <span key={k} className="tnum text-faint">{stamp}</span>,
      );
    } else out.push(<em key={k}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, onStamp }) {
  const lines = (text || '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) { blocks.push({ t: 'p', text: para.join(' ') }); para = []; } };
  const flushList = () => { if (list) { blocks.push(list); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (!list || list.t !== type) { flushList(); list = { t: type, items: [] }; }
      list.items.push((ul || ol)[1]);
    } else if (h) {
      flushPara(); flushList();
      blocks.push({ t: 'h', text: h[1] });
    } else if (!line.trim()) {
      flushPara(); flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara(); flushList();
  return (
    <div className="md selectable">
      {blocks.map((b, i) => {
        if (b.t === 'p') return <p key={i}>{inline(b.text, onStamp, i)}</p>;
        if (b.t === 'h') return <h4 key={i}>{inline(b.text, onStamp, i)}</h4>;
        const L = b.t;
        return <L key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, onStamp, `${i}-${j}`)}</li>)}</L>;
      })}
    </div>
  );
}

export const hasStamps = (t) => STAMP.test(t);
