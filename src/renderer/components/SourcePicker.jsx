import React, { useEffect, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useStore } from '../store.js';
import { Button, CloseButton, Modal, cx } from './ui.jsx';
import { fmtTime } from '../lib/format.js';
import { t } from '../lib/i18n.js';

/** Pick a window (Keynote, the PDF of the slides, the browser…) or a screen to drop into the transcript. */
export default function SourcePicker() {
  const picker = useStore((s) => s.picker);
  const [state, setState] = useState({ loading: true, sources: [], status: 'granted' });
  const [busy, setBusy] = useState(null);
  const close = () => useStore.setState({ picker: null });

  useEffect(() => {
    if (!picker) return;
    setState({ loading: true, sources: [], status: 'granted' });
    window.ln.images.sources().then((r) => setState({ loading: false, ...r })).catch((e) => {
      setState({ loading: false, sources: [], status: 'error' });
      useStore.getState().toast(e.message, 'error');
    });
  }, [picker]);

  const capture = async (id) => {
    setBusy(id);
    try {
      const res = await window.ln.images.capture(picker.noteId, picker.tMs, id);
      useStore.getState().imageInserted(picker.noteId, res);
      close();
    } catch (e) {
      useStore.getState().toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const windows = state.sources.filter((s) => s.kind === 'window');
  const screens = state.sources.filter((s) => s.kind === 'screen');
  const denied = state.status === 'denied' || state.status === 'restricted' || (!state.loading && !windows.length && state.status !== 'granted');

  return (
    <Modal open={!!picker} onClose={close} width={760} label={t('Capturar slide')}>
      <div className="flex items-center gap-3 px-6 pb-2 pt-5">
        <div className="flex-1">
          <h2 className="text-section font-semibold">{t('Capturar slide')}</h2>
          <p className="text-small text-muted">{t('Vai ficar na transcrição aos')} <span className="tnum text-ink">{picker && fmtTime(picker.tMs)}</span>.</p>
        </div>
        <CloseButton onClick={close} />
      </div>
      <div className="max-h-[60vh] overflow-y-auto px-6 pb-6">
        {state.loading && <div className="flex items-center gap-2 py-10 text-muted"><Loader2 size={16} className="animate-spin" />{t('A procurar janelas…')}</div>}
        {!state.loading && denied && (
          <div className="mt-2 flex items-start gap-3 rounded-2xl bg-raised p-4">
            <ShieldAlert size={18} className="mt-0.5 text-warn" />
            <div className="flex-1 text-body">
              <div className="font-medium text-ink">{t('O macOS ainda não deu acesso à gravação do ecrã')}</div>
              <p className="mt-1 text-muted">{t('Ativa o LectureNote em Definições do Sistema › Privacidade e segurança › Gravação de ecrã e de áudio do sistema, e volta a abrir este painel.')}</p>
              <Button className="mt-3" size="sm" variant="primary" onClick={() => window.ln.images.openScreenSettings()}>{t('Abrir Definições do Sistema')}</Button>
            </div>
          </div>
        )}
        {!state.loading && [[t('Janelas'), windows], [t('Ecrãs'), screens]].map(([title, list]) => list.length > 0 && (
          <section key={title} className="mt-4">
            <h3 className="mb-2 text-small font-medium text-faint">{title}</h3>
            <div className="grid grid-cols-3 gap-3">
              {list.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={!!busy}
                  onClick={() => capture(s.id)}
                  className={cx('group rounded-2xl p-2 text-left transition-colors hover:bg-raised disabled:opacity-60', busy === s.id && 'bg-raised')}
                >
                  <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-xl bg-raised2">
                    {busy === s.id ? <Loader2 size={18} className="animate-spin text-muted" /> : <img src={s.thumb} alt="" className="h-full w-full object-contain" />}
                  </div>
                  <div className="mt-1.5 truncate px-1 text-small text-ink">{s.name}</div>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  );
}
