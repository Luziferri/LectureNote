// Export a lecture as Markdown, PDF or plain text for the clipboard.
const fs = require('node:fs');
const path = require('node:path');
const { fmt } = require('./ai.cjs');
const { t, lang, locale } = require('./i18n.cjs');

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dateStr = (at) => new Date(at).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });
const IMAGE_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.heic': 'image/heic' };

function summaryMd(summary) {
  if (!summary) return `_${t('Ainda sem resumo. Gera-o no separador Outline.')}_\n`;
  let md = `${summary.overview}\n\n`;
  if (summary.keywords?.length) md += `**${t('Conceitos-chave:')}** ${summary.keywords.join(' · ')}\n\n`;
  for (const s of summary.sections || []) {
    md += `### ${s.title} · ${fmt(s.start_ms)}\n${s.bullets.map((b) => `- ${b}`).join('\n')}\n\n`;
  }
  if (summary.action_items?.length) md += `### ${t('Tarefas e avisos')}\n${summary.action_items.map((a) => `- [ ] ${a}`).join('\n')}\n\n`;
  return md;
}

function toMarkdown({ note, segments, annotations }, what, imageRef) {
  let md = `# ${note.title}\n\n${dateStr(note.created_at)} · ${fmt(note.duration_ms)}${note.folder_name ? ` · ${note.folder_name}` : ''}\n\n`;
  if (what !== 'transcript') md += `## ${t('Resumo')}\n\n${summaryMd(note.summary)}`;
  if (what !== 'summary') {
    const comments = new Map();
    for (const a of annotations) if (a.kind === 'comment' && a.segment_id) comments.set(a.segment_id, [...(comments.get(a.segment_id) || []), a.text]);
    md += `## ${t('Transcrição')}\n\n`;
    for (const s of segments) {
      if (s.kind === 'image') { md += `![Slide ${fmt(s.start_ms)}](${imageRef(s.image_path)})\n\n`; continue; }
      const text = s.highlighted ? `==${s.text}==` : s.text;
      md += `**${s.speaker}** · ${fmt(s.start_ms)}\n${text}\n\n`;
      for (const c of comments.get(s.id) || []) md += `> 💬 ${c}\n\n`;
    }
  }
  return md;
}

function toHtml(data, what, imageDataUrl) {
  const { note, segments, annotations } = data;
  const s = note.summary;
  const comments = new Map();
  for (const a of annotations) if (a.kind === 'comment' && a.segment_id) comments.set(a.segment_id, [...(comments.get(a.segment_id) || []), a.text]);
  let body = `<h1>${esc(note.title)}</h1><p class="meta">${esc(dateStr(note.created_at))} · ${fmt(note.duration_ms)}${note.folder_name ? ` · ${esc(note.folder_name)}` : ''}</p>`;
  if (what !== 'transcript') {
    body += `<h2>${t('Resumo')}</h2>`;
    if (!s) body += `<p><em>${t('Ainda sem resumo.')}</em></p>`;
    else {
      body += `<p>${esc(s.overview)}</p>`;
      if (s.keywords?.length) body += `<p><strong>${t('Conceitos-chave:')}</strong> ${s.keywords.map(esc).join(' · ')}</p>`;
      for (const sec of s.sections || []) body += `<h3>${esc(sec.title)} <span class="t">${fmt(sec.start_ms)}</span></h3><ul>${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`;
      if (s.action_items?.length) body += `<h3>${t('Tarefas e avisos')}</h3><ul>${s.action_items.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`;
    }
  }
  if (what !== 'summary') {
    body += `<h2>${t('Transcrição')}</h2>`;
    for (const seg of segments) {
      if (seg.kind === 'image') {
        const src = imageDataUrl(seg.image_path);
        if (src) body += `<figure><img src="${src}"/><figcaption>Slide · ${fmt(seg.start_ms)}</figcaption></figure>`;
        continue;
      }
      body += `<div class="seg"><div class="who">${esc(seg.speaker)} <span class="t">${fmt(seg.start_ms)}</span></div><p${seg.highlighted ? ' class="hl"' : ''}>${esc(seg.text)}</p>`;
      for (const c of comments.get(seg.id) || []) body += `<p class="note">${t('Nota:')} ${esc(c)}</p>`;
      body += '</div>';
    }
  }
  return `<!doctype html><html lang="${lang()}"><head><meta charset="utf-8"><title>${esc(note.title)}</title><style>
    body{font:11pt/1.55 -apple-system,"Inter",Helvetica,sans-serif;color:#111;margin:0;padding:0}
    h1{font-size:22pt;margin:0 0 4pt;letter-spacing:-.02em} h2{font-size:14pt;margin:22pt 0 8pt} h3{font-size:11.5pt;margin:14pt 0 4pt}
    .meta{color:#555;margin:0 0 12pt} .t{color:#777;font-weight:400;font-variant-numeric:tabular-nums}
    .seg{margin:0 0 10pt;break-inside:avoid} .who{font-weight:600;font-size:10pt} .seg p{margin:2pt 0 0}
    .hl{background:#e7f8b8} .note{color:#444;border-left:3px solid #c6f24e;padding-left:8pt;font-size:10pt}
    figure{margin:10pt 0;break-inside:avoid} img{max-width:100%;border-radius:6pt} figcaption{color:#666;font-size:9pt}
    ul{padding-left:16pt;margin:4pt 0}
  </style></head><body>${body}</body></html>`;
}

function toPlain(data, what) {
  // Only the words, one paragraph per block: for pasting into a document or another AI.
  if (what === 'text') {
    return data.segments.filter((s) => s.kind === 'text' && s.text.trim()).map((s) => s.text.trim()).join('\n\n');
  }
  // With speaker and time, without Markdown symbols.
  if (what === 'transcript') {
    return data.segments.filter((s) => s.kind === 'text' && s.text.trim())
      .map((s) => `${s.speaker} · ${fmt(s.start_ms)}\n${s.text.trim()}`).join('\n\n');
  }
  return toMarkdown(data, what, () => '').replace(/!\[[^\]]*\]\(\)\n\n/g, '');
}

async function exportNote({ data, format, what, dialog, BrowserWindow, clipboard, win, mediaPath }) {
  const base = data.note.title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || t('Aula');
  if (format === 'copy') {
    clipboard.writeText(toPlain(data, what));
    return { ok: true, copied: true };
  }
  if (format === 'md') {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: `${base}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (canceled || !filePath) return { ok: false };
    const assetsDir = filePath.replace(/\.md$/i, '') + '_slides';
    const ref = (p) => {
      if (!p) return '';
      fs.mkdirSync(assetsDir, { recursive: true });
      const dest = path.join(assetsDir, path.basename(p));
      try { fs.copyFileSync(mediaPath(p), dest); } catch { return ''; }
      return `${path.basename(assetsDir)}/${path.basename(p)}`;
    };
    fs.writeFileSync(filePath, toMarkdown(data, what, ref));
    return { ok: true, filePath };
  }
  if (format === 'pdf') {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: `${base}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled || !filePath) return { ok: false };
    const dataUrl = (p) => {
      try { return `data:${IMAGE_MIME[path.extname(p).toLowerCase()] || 'image/png'};base64,${fs.readFileSync(mediaPath(p)).toString('base64')}`; } catch { return ''; }
    };
    const html = toHtml(data, what, dataUrl);
    const tmp = path.join(require('node:os').tmpdir(), `lecturenote-export-${Date.now()}.html`);
    fs.writeFileSync(tmp, html);
    const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await pdfWin.loadFile(tmp);
      const pdf = await pdfWin.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.7, bottom: 0.7, left: 0.75, right: 0.75 } });
      fs.writeFileSync(filePath, pdf);
    } finally {
      pdfWin.destroy();
      fs.rmSync(tmp, { force: true });
    }
    return { ok: true, filePath };
  }
  throw new Error(t('Formato desconhecido'));
}

module.exports = { exportNote, toMarkdown };
