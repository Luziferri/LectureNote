import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../store.js';
import { Button, Modal } from './ui.jsx';
import { fmtTime } from '../lib/format.js';
import { t } from '../lib/i18n.js';

/** Quick note tied to the exact minute. Opens with ⇧⌘C or the comment button; ⌘↵ saves. */
export default function CommentDialog() {
  const draft = useStore((s) => s.commentDraft);
  const [text, setText] = useState('');
  const ref = useRef(null);
  useEffect(() => { if (draft) { setText(''); setTimeout(() => ref.current?.focus(), 10); } }, [draft]);
  const close = () => useStore.setState({ commentDraft: null });
  const save = async () => {
    if (!text.trim()) return close();
    await useStore.getState().addAnnotation(draft.noteId, 'comment', { tMs: draft.tMs, segmentId: draft.segmentId, text: text.trim() });
    close();
  };
  return (
    <Modal open={!!draft} onClose={close} width={520} label={t('Nova nota')}>
      <div className="p-5">
        <div className="text-small text-muted">{t('Nota aos')} <span className="tnum font-medium text-ink">{draft && fmtTime(draft.tMs)}</span></div>
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || !e.shiftKey)) { e.preventDefault(); save(); } }}
          rows={4}
          placeholder={t('Ex.: isto sai no exame · rever o exemplo do livro, cap. 3')}
          className="mt-3 w-full resize-none rounded-2xl bg-raised p-3 text-body text-ink outline-none placeholder:text-faint"
        />
        <div className="mt-3 flex items-center justify-end gap-2">
          <span className="mr-auto text-small text-faint">{t('Enter para guardar · Shift+Enter nova linha')}</span>
          <Button variant="ghost" onClick={close}>{t('Cancelar')}</Button>
          <Button variant="primary" onClick={save}>{t('Guardar nota')}</Button>
        </div>
      </div>
    </Modal>
  );
}
