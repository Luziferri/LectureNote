import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square, SquarePen, ChevronDown, Trash2, AtSign, FileText, Lock, Sparkles } from 'lucide-react';
import { useStore } from '../store.js';
import { IconButton, Menu, cx } from './ui.jsx';
import { Markdown } from '../lib/markdown.jsx';
import { describeQuota } from '../lib/quota.js';
import { cleanErr } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const PROVIDER_LABEL = {
  gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', cerebras: 'Cerebras', mistral: 'Mistral',
  nvidia: 'NVIDIA', sambanova: 'SambaNova', zai: 'GLM', ollama: 'Ollama', lmstudio: 'LM Studio',
};

/** "Automático" (priority chain with fallback) or one fixed provider among those that are configured. */
function ProviderPicker() {
  const settings = useStore((s) => s.settings);
  const meta = useStore((s) => s.providersMeta);
  const { saveSettings } = useStore.getState();
  const quotaState = useStore((s) => s.quota);
  const ready = settings.providers.filter((p) => p.enabled && (!meta[p.id]?.needsKey || p.apiKey));
  const current = settings.aiProvider && settings.aiProvider !== 'auto' ? settings.aiProvider : 'auto';
  const label = current === 'auto' ? t('Automático') : PROVIDER_LABEL[current] || current;
  return (
    <Menu
      align="right"
      placement="top"
      width={260}
      trigger={() => (
        <button type="button" title={t('Escolher a IA')} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-small text-muted hover:bg-raised2 hover:text-ink">
          <Sparkles size={12} />{label}<ChevronDown size={12} />
        </button>
      )}
      items={[
        { header: t('Que IA responde · pedidos restantes') },
        { label: t('Automático (melhor disponível)'), checked: current === 'auto', onClick: () => saveSettings({ aiProvider: 'auto' }) },
        ...(ready.length ? ['sep'] : []),
        ...ready.map((p) => ({ label: meta[p.id]?.label || p.id, hint: meta[p.id]?.needsKey ? describeQuota(p.id, quotaState).short || t('sem dados') : 'local', checked: current === p.id, onClick: () => saveSettings({ aiProvider: p.id }) })),
        'sep',
        { label: t('Adicionar keys…'), onClick: () => useStore.setState({ settingsOpen: true, settingsSection: 'ai' }) },
      ]}
    />
  );
}

/**
 * One chat surface for both the lecture's AI Chat (noteId) and the global AI Chat (noteId = null).
 * Answers stream token by token; [mm:ss] in an answer jumps to that moment.
 */
export default function ChatThread({ noteId, quick = [], contextLabel, placeholder, onStamp, wide }) {
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [stream, setStream] = useState(null); // { reqId, text, provider, trying }
  const [input, setInput] = useState('');
  const [hidePrivacy, setHidePrivacy] = useState(() => localStorage.getItem('ln.privacyOk') === '1');
  const listRef = useRef(null);
  const taRef = useRef(null);
  const reqRef = useRef(null);

  const loadChats = async (selectLatest) => {
    const list = await window.ln.chats.list(noteId);
    setChats(list);
    if (selectLatest) setChatId(list[0]?.id ?? null);
    return list;
  };

  useEffect(() => { loadChats(true); }, [noteId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!chatId) { setMessages([]); return; }
    window.ln.chats.messages(chatId).then(setMessages);
  }, [chatId]);

  useEffect(() => {
    const offs = [
      window.ln.on.aiDelta(({ reqId, delta, provider }) => {
        if (reqId !== reqRef.current) return;
        setStream((s) => (s ? { ...s, text: s.text + delta, provider } : s));
      }),
      window.ln.on.aiStatus(({ reqId, trying, lastFail, local }) => {
        if (reqId !== reqRef.current) return;
        setStream((s) => (s ? { ...s, trying, lastFail, local } : s));
      }),
      window.ln.on.aiDone(({ reqId, message }) => {
        if (reqId !== reqRef.current) return;
        reqRef.current = null;
        setStream(null);
        setMessages((m) => [...m, message]);
      }),
      window.ln.on.aiError(({ reqId, message }) => {
        if (reqId !== reqRef.current) return;
        reqRef.current = null;
        setStream(null);
        setMessages((m) => [...m, { id: `err-${Date.now()}`, role: 'error', content: message }]);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, stream?.text]);

  const send = async (text, mode) => {
    const q = (text ?? input).trim();
    if (!q || stream) return;
    setInput('');
    if (taRef.current) taRef.current.style.height = 'auto';
    const reqId = `r${Date.now()}`;
    reqRef.current = reqId;
    setStream({ reqId, text: '', provider: null });
    setMessages((m) => [...m, { id: `tmp-${reqId}`, role: 'user', content: q }]);
    try {
      const res = await window.ln.ai.chat({ reqId, chatId, noteId, text: q, mode });
      if (!chatId) { setChatId(res.chat.id); loadChats(false); }
    } catch (err) {
      reqRef.current = null;
      setStream(null);
      setMessages((m) => [...m, { id: `err-${reqId}`, role: 'error', content: err.message }]);
    }
  };

  // ⌘K → "Perguntar à IA" lands here as a new global conversation.
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (noteId) return undefined;
    const onAsk = (e) => { setChatId(null); setMessages([]); setTimeout(() => sendRef.current(e.detail), 0); };
    window.addEventListener('ln:ask', onAsk);
    return () => window.removeEventListener('ln:ask', onAsk);
  }, [noteId]);

  const cancel = () => { if (stream) window.ln.ai.cancel(stream.reqId); };
  const newChat = () => { setChatId(null); setMessages([]); taRef.current?.focus(); };
  const deleteChat = async () => {
    if (!chatId) return;
    await window.ln.chats.remove(chatId);
    const list = await loadChats(false);
    setChatId(list[0]?.id ?? null);
  };

  const current = chats.find((c) => c.id === chatId);
  const empty = !messages.length && !stream;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-1 px-4">
        <Menu
          width={300}
          className="flex-1"
          trigger={() => (
            <button type="button" className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full px-2 py-1 text-body font-medium text-ink hover:bg-hover">
              <span className="truncate">{current?.title || t('Nova conversa')}</span>
              <ChevronDown size={14} className="shrink-0 text-faint" />
            </button>
          )}
          items={chats.length
            ? [{ header: t('Conversas') }, ...chats.map((c) => ({ label: c.title, checked: c.id === chatId, onClick: () => setChatId(c.id) }))]
            : [{ header: t('Ainda sem conversas') }]}
        />
        {chatId && <IconButton label={t('Apagar conversa')} onClick={deleteChat}><Trash2 size={15} /></IconButton>}
        <IconButton label={t('Nova conversa')} onClick={newChat}><SquarePen size={15} /></IconButton>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className={cx('mx-auto flex flex-col gap-4', wide ? 'max-w-[760px]' : '')}>
          {empty && (
            <div className="pt-6">
              <div className="text-section font-semibold">{noteId ? t('Pergunta sobre esta aula') : t('Pergunta sobre todas as tuas aulas')}</div>
              <p className="mt-1 text-body text-muted">
                {noteId
                  ? t('Funciona durante a gravação. As respostas citam o minuto, por exemplo [12:40]; carrega no minuto para lá saltar.')
                  : t('O LectureNote procura nas transcrições e resumos de todas as aulas gravadas e indica de que aula vem cada resposta.')}
              </p>
            </div>
          )}
          {messages.map((m) => (m.role === 'user' ? (
            <div key={m.id} className="selectable ml-8 self-end whitespace-pre-wrap rounded-2xl bg-raised px-4 py-2.5 text-body text-ink">{m.content}</div>
          ) : m.role === 'error' ? (
            <div key={m.id} className="selectable whitespace-pre-wrap rounded-2xl bg-[#2c1a20] px-4 py-3 text-body text-[#ffb3bd] [[data-theme=light]_&]:bg-[#fde8ea] [[data-theme=light]_&]:text-[#a01c28]">
              {cleanErr(m.content)}
              <button type="button" onClick={() => useStore.setState({ settingsOpen: true, settingsSection: 'ai' })} className="mt-2 block font-medium text-ink underline underline-offset-4">{t('Abrir definições de IA')}</button>
            </div>
          ) : (
            <div key={m.id} className="text-body text-ink">
              <Markdown text={m.content} onStamp={onStamp} />
              {m.provider && <div className="mt-1.5 text-small text-faint">{PROVIDER_LABEL[m.provider] || m.provider}</div>}
            </div>
          )))}
          {stream && (
            <div className="text-body text-ink">
              {stream.text ? <Markdown text={stream.text} onStamp={onStamp} /> : (
                <div className="text-faint">
                  <span className="typing-caret">{stream.trying ? t('A pensar · {name}', { name: stream.trying }) : t('A pensar')}</span>
                  {stream.lastFail && <div className="mt-1 text-small">{t('Antes falhou:')} {stream.lastFail}</div>}
                  {stream.local && <div className="mt-1 text-small">{t('IA local: a primeira resposta pode demorar 30–60 s enquanto o modelo carrega.')}</div>}
                </div>
              )}
              {stream.provider && <div className="mt-1.5 text-small text-faint">{PROVIDER_LABEL[stream.provider]}</div>}
            </div>
          )}
        </div>
      </div>

      <div className={cx('shrink-0 px-4 pb-4', wide && 'mx-auto w-full max-w-[808px]')}>
        {quick.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button key={q.label} type="button" disabled={!!stream} onClick={() => send(t(q.prompt), q.mode)} className="rounded-full bg-raised px-3 py-1.5 text-small text-ink transition-colors hover:bg-raised2 disabled:opacity-40">
                {t(q.label)}
              </button>
            ))}
          </div>
        )}
        <div className="rounded-card bg-raised p-3">
          {!hidePrivacy && (
            <div className="mb-2 flex items-center gap-2 text-small text-muted">
              <Lock size={12} />
              <span className="flex-1">{t('As conversas ficam guardadas só neste computador.')}</span>
              <button type="button" className="font-medium text-ink hover:underline" onClick={() => { localStorage.setItem('ln.privacyOk', '1'); setHidePrivacy(true); }}>{t('OK')}</button>
            </div>
          )}
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="inline-flex h-7 items-center gap-1 rounded-full bg-raised2 px-2.5 text-small text-ink">
              {noteId ? <FileText size={12} /> : <AtSign size={12} />}{contextLabel}
            </span>
            <div className="flex-1" />
            <ProviderPicker />
          </div>
          <div className="flex items-end gap-2">
            <textarea
              ref={taRef}
              rows={1}
              value={input}
              placeholder={placeholder}
              onChange={(e) => { setInput(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`; }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2 text-body text-ink outline-none placeholder:text-faint"
            />
            {stream ? (
              <IconButton label={t('Parar resposta')} className="bg-ink text-ground hover:bg-ink hover:text-ground" onClick={cancel}><Square size={12} fill="currentColor" /></IconButton>
            ) : (
              <IconButton label={t('Enviar (Enter)')} disabled={!input.trim()} className="bg-ink text-ground hover:bg-ink hover:text-ground disabled:bg-raised2 disabled:text-faint" onClick={() => send()}><ArrowUp size={16} /></IconButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
