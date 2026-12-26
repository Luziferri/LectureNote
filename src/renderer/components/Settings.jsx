import React, { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, Check, Loader2, ExternalLink, Download, Copy, FolderOpen, Trash2, Plus, ChevronDown, Eye, EyeOff } from 'lucide-react';
import { useStore } from '../store.js';
import { sc, IS_MAC, cleanErr as stripIpc } from '../lib/format.js';
import { Button, CloseButton, IconButton, Modal, cx } from './ui.jsx';
import { listMics } from '../lib/audio.js';
import { describeQuota } from '../lib/quota.js';
import { AUDIO_PRESETS, currentPreset } from '../lib/audioPresets.js';
import { t } from '../lib/i18n.js';

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-10 shrink-0 rounded-full transition-colors', checked ? 'bg-ink' : 'bg-raised2')}
    >
      <span className={cx('absolute top-1 h-4 w-4 rounded-full transition-[left]', checked ? 'left-5 bg-ground' : 'left-1 bg-faint')} />
    </button>
  );
}

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-small text-muted">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-small text-faint">{hint}</span>}
    </label>
  );
}

const inputCls = 'h-9 w-full rounded-xl bg-raised2 px-3 text-body text-ink outline-none placeholder:text-faint focus:bg-control/40';

const TIER = {
  free: { label: 'Grátis', cls: 'bg-[var(--pill-positive-bg,#222a10)] text-accent-ink' },
  paid: { label: 'Pago', cls: 'bg-[#2b2414] text-warn [[data-theme=light]_&]:bg-[#fbefd6]' },
  card: { label: 'Precisa de cartão', cls: 'bg-[#2b2414] text-warn [[data-theme=light]_&]:bg-[#fbefd6]' },
  local: { label: 'Local · sem key', cls: 'bg-raised2 text-ink' },
};

/** Recognise a pasted key by its prefix. */
const KEY_PREFIX = [
  [/^AIza/, 'gemini'], [/^gsk_/, 'groq'], [/^nvapi-/, 'nvidia'], [/^sk-or-/, 'openrouter'], [/^csk-/, 'cerebras'],
];
const detectProvider = (key) => KEY_PREFIX.find(([re]) => re.test(key.trim()))?.[1] || null;
const mask = (k) => (k.length > 10 ? `${k.slice(0, 4)}••••${k.slice(-4)}` : '••••');
const cleanErr = (m) => stripIpc(m).split('\n').slice(-1)[0].replace(/^•\s*/, '');

/** Paste any key: the app works out whose it is, tests it and stores it. */
function QuickAdd({ settings, meta, save }) {
  const [key, setKey] = useState('');
  const [manual, setManual] = useState('');
  const [state, setState] = useState(null); // { busy } | { ok, text }
  const detected = detectProvider(key);
  const target = detected || manual;
  const keyed = settings.providers.filter((p) => meta[p.id]?.needsKey);
  const add = async () => {
    const k = key.trim();
    if (!k || !target) return;
    const prov = settings.providers.find((p) => p.id === target);
    if ((prov.apiKeys || []).includes(k)) { setState({ ok: false, text: t('Esta key já está guardada.') }); return; }
    setState({ busy: true });
    const keys = [...(prov.apiKeys || []), k];
    await save({ providers: settings.providers.map((p) => (p.id === target ? { ...p, apiKeys: keys, apiKey: keys[0], enabled: true } : p)) });
    try {
      const [r] = await window.ln.ai.testKeys({ ...prov, enabled: true, apiKeys: [k], apiKey: k });
      setState(r.ok
        ? { ok: true, text: t('Key adicionada ao {name} ({n} no total) e a funcionar.', { name: meta[target].label, n: keys.length }) }
        : { ok: false, text: t('Guardada no {name}, mas o teste falhou: {err}', { name: meta[target].label, err: cleanErr(r.text) }) });
    } catch (e) {
      setState({ ok: false, text: cleanErr(e.message) });
    }
    setKey('');
    setManual('');
  };
  return (
    <div className="rounded-2xl bg-raised p-4">
      <div className="text-body font-semibold text-ink">{t('Colar uma key')}</div>
      <div className="mt-0.5 text-small text-muted">{t('Cola qualquer key: a app reconhece de que fornecedor é, testa-a e guarda-a. Podes juntar quantas quiseres; quando uma chega ao limite, passa para a seguinte.')}</div>
      <div className="mt-3 flex gap-2">
        <input
          value={key}
          onChange={(e) => { setKey(e.target.value); setState(null); }}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="gsk_…, AIza…, nvapi-…, sk-or-…, csk-…"
          className={cx(inputCls, 'flex-1 font-mono text-small')}
          spellCheck={false}
          autoComplete="off"
        />
        {key.trim() && !detected && (
          <select value={manual} onChange={(e) => setManual(e.target.value)} className={cx(inputCls, 'w-48')} aria-label={t('Fornecedor')}>
            <option value="">{t('De que fornecedor?')}</option>
            {keyed.map((p) => <option key={p.id} value={p.id}>{meta[p.id].label}</option>)}
          </select>
        )}
        <Button variant="primary" disabled={!key.trim() || !target || state?.busy} onClick={add}>
          {state?.busy ? <Loader2 size={14} className="animate-spin" /> : null}{t('Adicionar')}
        </Button>
      </div>
      {key.trim() && detected && !state && <div className="mt-2 text-small text-muted">{t('Reconhecida:')} <span className="text-ink">{meta[detected].label}</span></div>}
      {state && !state.busy && <div className={cx('mt-2 text-small', state.ok ? 'text-accent-ink' : 'text-danger')}>{state.text}</div>}
    </div>
  );
}

function KeyList({ p, meta, onChange }) {
  const [adding, setAdding] = useState('');
  const [results, setResults] = useState({}); // index -> { ok, text }
  const [busy, setBusy] = useState(false);
  const [resting, setResting] = useState([]);
  const [shown, setShown] = useState({}); // index -> true while the full key is visible
  const [copied, setCopied] = useState(null);
  const keys = p.apiKeys || [];
  const copyKey = async (k, i) => {
    try { await navigator.clipboard.writeText(k); } catch { /* clipboard blocked */ }
    setCopied(i);
    useStore.getState().toast(t('Key {n} do {name} copiada', { n: i + 1, name: meta.label }));
    setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500);
  };
  useEffect(() => { window.ln.ai.keyStatus().then((st) => setResting((st[p.id] || []).map((x) => x.restingUntil > Date.now() ? x.restingUntil : 0))).catch(() => {}); }, [p.id, keys.length, busy]);
  const setKeys = (next) => onChange({ apiKeys: next, apiKey: next[0] || '' });
  const add = () => {
    const k = adding.trim();
    if (!k || keys.includes(k)) { setAdding(''); return; }
    setKeys([...keys, k]);
    setAdding('');
  };
  const testAll = async () => {
    setBusy(true);
    try {
      const r = await window.ln.ai.testKeys({ ...p, enabled: true });
      setResults(Object.fromEntries(r.map((x) => [x.index, x])));
    } catch (e) {
      setResults({ 0: { ok: false, text: cleanErr(e.message) } });
    } finally { setBusy(false); }
  };
  const minutes = (t) => Math.max(1, Math.round((t - Date.now()) / 60000));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-small text-muted">{t('API keys')} {keys.length > 0 && `(${keys.length})`}</span>
        {keys.length > 0 && (
          <button type="button" onClick={testAll} disabled={busy} className="inline-flex items-center gap-1 text-small font-medium text-ink hover:underline disabled:opacity-50">
            {busy && <Loader2 size={12} className="animate-spin" />}{keys.length > 1 ? t('Testar todas') : t('Testar ligação')}
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {keys.map((k, i) => {
          const r = results[i];
          return (
            <li key={k} className="flex items-center gap-2 rounded-xl bg-raised2 px-3 py-2">
              <span className="tnum w-12 text-small text-faint">{t('Key {n}', { n: i + 1 })}</span>
              <code className="selectable flex-1 truncate font-mono text-small text-ink">{shown[i] ? k : mask(k)}</code>
              <IconButton size="sm" label={shown[i] ? t('Esconder key') : t('Mostrar key')} onClick={() => setShown((x) => ({ ...x, [i]: !x[i] }))}>{shown[i] ? <EyeOff size={13} /> : <Eye size={13} />}</IconButton>
              <IconButton size="sm" label={t('Copiar key')} onClick={() => copyKey(k, i)}>{copied === i ? <Check size={13} className="text-accent-ink" /> : <Copy size={13} />}</IconButton>
              {r ? (
                <span className={cx('max-w-[55%] truncate text-small', r.ok ? 'text-accent-ink' : 'text-danger')} title={r.text}>
                  {r.ok ? `${t('Funciona')}${r.model ? ` · ${r.model}` : ''}` : r.text}
                </span>
              ) : resting[i] ? <span className="text-small text-warn">{t('No limite · volta em ~{n} min', { n: minutes(resting[i]) })}</span> : null}
              <IconButton size="sm" label={t('Remover key')} onClick={() => setKeys(keys.filter((_, j) => j !== i))}><Trash2 size={13} /></IconButton>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex gap-2">
        <input
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder={keys.length ? t('Adicionar outra key') : t('Cola aqui a tua key')}
          className={cx(inputCls, 'flex-1 font-mono text-small')}
          spellCheck={false}
          autoComplete="off"
        />
        <Button size="sm" onClick={add} disabled={!adding.trim()}><Plus size={13} />{t('Adicionar')}</Button>
      </div>
    </div>
  );
}

function ProviderRow({ p, meta, index, total, onChange, onMove }) {
  const [open, setOpen] = useState(false);
  const [test, setTest] = useState(null);
  const tier = TIER[meta.tier] || TIER.free;
  const quotaState = useStore((s) => s.quota);
  const q = describeQuota(p.id, quotaState);
  const nKeys = (p.apiKeys || []).length;
  const status = !meta.needsKey ? t('Local') : nKeys ? `${nKeys} ${nKeys === 1 ? 'key' : 'keys'}${q.short ? ` · ${q.short}` : ''}` : t('Sem key');
  const runLocal = async () => {
    setTest({ busy: true });
    try { const r = await window.ln.ai.test(p); setTest({ ok: true, text: `${t('Funciona')} · ${r.ms} ms` }); } catch (e) { setTest({ ok: false, text: cleanErr(e.message) }); }
  };
  return (
    <div className={cx('rounded-2xl bg-raised', !p.enabled && 'opacity-60')}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-raised2 text-small font-semibold text-ink">{index + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-body font-semibold text-ink">{meta.label}</span>
              <span className={cx('rounded-full px-2 py-0.5 text-small font-medium', tier.cls)}>{t(tier.label)}</span>
              {meta.recommended && <span className="rounded-full bg-raised2 px-2 py-0.5 text-small text-ink">{t('Recomendado')}</span>}
            </span>
            <span className={cx('mt-0.5 block text-small', nKeys || !meta.needsKey ? 'text-muted' : 'text-faint')}>{status} · {meta.speed}</span>
          </span>
          <ChevronDown size={16} className={cx('shrink-0 text-faint transition-transform', open && 'rotate-180')} />
        </button>
        <Toggle checked={p.enabled} onChange={(v) => onChange({ enabled: v })} label={t('Ativar {name}', { name: meta.label })} />
      </div>
      {open && (
        <div className="space-y-4 border-t border-rule px-4 pb-4 pt-3">
          <p className="text-small text-muted">{meta.note}</p>
          {meta.needsKey && (q.remaining || q.used) && (
            <div className="space-y-0.5 text-small">
              {q.remaining && <div className={q.low ? 'text-warn' : 'text-ink'}>{q.remaining}</div>}
              {q.used && <div className="text-faint">{q.used}</div>}
              {!q.remaining && <div className="text-faint">{t('{name} não indica quanto resta.', { name: meta.label })}</div>}
            </div>
          )}
          {meta.needsKey ? <KeyList p={p} meta={meta} onChange={onChange} /> : (
            <Field label={t('Endereço')}>
              <input defaultValue={p.baseUrl || ''} onBlur={(e) => onChange({ baseUrl: e.target.value.trim() })} className={inputCls} placeholder={p.id === 'lmstudio' ? 'http://localhost:1234' : 'http://localhost:11434'} />
            </Field>
          )}
          {meta.steps?.length > 0 && (
            <div>
              <div className="text-small font-medium text-ink">{meta.needsKey ? t('Como obter uma key') : t('Como instalar')}</div>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-small text-muted">{meta.steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Modelo')}>
              <input key={p.model} defaultValue={p.model || ''} onBlur={(e) => onChange({ model: e.target.value.trim() })} className={inputCls} placeholder={meta.defaultModel || t('o modelo carregado')} spellCheck={false} />
            </Field>
            <Field label={t('Prioridade')}>
              <div className="flex h-9 items-center gap-1">
                <IconButton size="sm" label={t('Subir')} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={14} /></IconButton>
                <IconButton size="sm" label={t('Descer')} disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown size={14} /></IconButton>
                <span className="text-small text-faint">{t('{n}.º na ordem automática', { n: index + 1 })}</span>
              </div>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!meta.needsKey && (
              <Button size="sm" onClick={runLocal} disabled={test?.busy}>{test?.busy && <Loader2 size={13} className="animate-spin" />}{t('Testar ligação')}</Button>
            )}
            {test && !test.busy && <span className={cx('text-small', test.ok ? 'text-accent-ink' : 'text-danger')}>{test.text}</span>}
            <div className="flex-1" />
            {meta.keyUrl && (
              <button type="button" onClick={() => window.ln.openExternal(meta.keyUrl)} className="inline-flex items-center gap-1 text-small text-muted hover:text-ink">
                {meta.tier === 'paid' || meta.tier === 'card' ? t('Abrir consola') : t('Obter key grátis')} <ExternalLink size={12} />
              </button>
            )}
            {p.id === 'ollama' && <button type="button" onClick={() => window.ln.openExternal('https://ollama.com/download')} className="inline-flex items-center gap-1 text-small text-muted hover:text-ink">{t('Instalar Ollama')} <ExternalLink size={12} /></button>}
            {p.id === 'lmstudio' && <button type="button" onClick={() => window.ln.openExternal('https://lmstudio.ai')} className="inline-flex items-center gap-1 text-small text-muted hover:text-ink">{t('Instalar LM Studio')} <ExternalLink size={12} /></button>}
          </div>
        </div>
      )}
    </div>
  );
}

function AiSection({ settings, meta, save }) {
  const providers = settings.providers;
  const change = (i, patch) => save({ providers: providers.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const move = (i, d) => {
    const next = providers.slice();
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save({ providers: next });
  };
  const ready = providers.filter((p) => p.enabled && (!meta[p.id]?.needsKey || (p.apiKeys || []).length));
  return (
    <div className="space-y-3">
      <QuickAdd settings={settings} meta={meta} save={save} />
      <Field label={t('IA a usar')} hint={t('Automático usa a primeira da lista que funcionar: roda pelas tuas keys e passa ao fornecedor seguinte quando todas chegam ao limite.')}>
        <select value={settings.aiProvider || 'auto'} onChange={(e) => save({ aiProvider: e.target.value })} className={inputCls}>
          <option value="auto">{t('Automático (melhor disponível)')}</option>
          {ready.map((p) => <option key={p.id} value={p.id}>{t('Só {name}', { name: meta[p.id].label })}</option>)}
        </select>
      </Field>
      <div className="pt-1 text-small text-faint">{t('Fornecedores · toca num para ver as keys, o modelo e as instruções. As keys ficam encriptadas neste computador.')}</div>
      {providers.map((p, i) => (
        <ProviderRow key={p.id} p={p} meta={meta[p.id]} index={i} total={providers.length} onChange={(patch) => change(i, patch)} onMove={(d) => move(i, d)} />
      ))}
      <div className="flex items-center justify-between rounded-2xl bg-raised p-4">
        <div className="pr-4">
          <div className="text-body font-semibold text-ink">{t('Manter a IA local sempre pronta')}</div>
          <div className="text-small text-faint">{t('Carrega o modelo do Ollama ao abrir a app (2–5 GB de RAM) para respostas locais sem espera. A memória é libertada ao fechar.')}</div>
        </div>
        <Toggle checked={settings.keepLocalWarm !== false} onChange={(v) => save({ keepLocalWarm: v })} label={t('Manter IA local pronta')} />
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-raised p-4">
        <div>
          <div className="text-body font-semibold text-ink">{t('Resumo e índice automáticos')}</div>
          <div className="text-small text-faint">{t('Atualiza o Outline a cada ~3 minutos de gravação e no fim da aula.')}</div>
        </div>
        <Toggle checked={settings.autoOutline} onChange={(v) => save({ autoOutline: v })} label={t('Resumo automático')} />
      </div>
    </div>
  );
}

function CopyLine({ cmd }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-raised2 px-3 py-2">
      <code className="selectable flex-1 font-mono text-small text-ink">{cmd}</code>
      <IconButton size="sm" label={t('Copiar comando')} onClick={() => { navigator.clipboard.writeText(cmd); useStore.getState().toast(t('Comando copiado')); }}><Copy size={13} /></IconButton>
    </div>
  );
}

function TranscriptionSection({ settings, save }) {
  const whisper = useStore((s) => s.whisper);
  const [progress, setProgress] = useState({});
  useEffect(() => window.ln.on.whisperProgress((p) => setProgress((x) => ({ ...x, [p.name]: p }))), []);
  const download = async (id) => {
    setProgress((x) => ({ ...x, [id]: { got: 0, total: 0 } }));
    try {
      await window.ln.whisper.download(id);
      await useStore.getState().refreshWhisper();
      if (!whisper.modelReady) save({ whisperModel: id });
    } catch (e) {
      useStore.getState().toast(e.message, 'error');
    } finally {
      setProgress((x) => { const n = { ...x }; delete n[id]; return n; });
    }
  };
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-raised p-4">
        <div className="flex items-center gap-2 text-body font-semibold text-ink">
          {whisper.binary ? <Check size={16} className="text-accent-ink" /> : <span className="h-2 w-2 rounded-full bg-warn" />}
          {whisper.binary ? t('whisper.cpp instalado') : t('whisper.cpp não encontrado')}
        </div>
        {whisper.binary ? (
          <p className="mt-1 text-small text-faint">{IS_MAC ? t('{path} · aceleração Metal no Apple Silicon', { path: whisper.binary }) : t('Incluído na app · corre no processador')}</p>
        ) : (
          <div className="mt-3 space-y-2">
            {IS_MAC ? (
              <>
                <p className="text-small text-muted">{t('Abre o Terminal uma vez e corre:')}</p>
                <CopyLine cmd="brew install whisper-cpp ffmpeg" />
              </>
            ) : <p className="text-small text-muted">{t('O Whisper vem dentro da app. Se não for encontrado, volta a extrair o zip completo da LectureNote.')}</p>}
            <Button size="sm" onClick={() => useStore.getState().refreshWhisper()}>{t('Verificar outra vez')}</Button>
          </div>
        )}
        <div className="mt-3">
          <Field label={t('Caminho personalizado (opcional)')}>
            <input defaultValue={settings.whisperBinary} onBlur={(e) => save({ whisperBinary: e.target.value.trim() })} placeholder="/opt/homebrew/bin/whisper-cli" className={inputCls} spellCheck={false} />
          </Field>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-body font-semibold">{t('Modelo')}</h3>
          <button type="button" onClick={() => window.ln.whisper.revealModels()} className="inline-flex items-center gap-1 text-small text-muted hover:text-ink"><FolderOpen size={12} />{t('Abrir pasta')}</button>
        </div>
        <div className="space-y-1.5">
          {whisper.models.map((m) => {
            const pr = progress[m.id];
            const active = settings.whisperModel === m.id;
            return (
              <div key={m.id} className={cx('flex items-center gap-3 rounded-2xl px-4 py-3', active ? 'bg-raised2' : 'bg-raised')}>
                <button type="button" disabled={!m.installed} onClick={() => save({ whisperModel: m.id })} className="flex flex-1 items-center gap-3 text-left disabled:cursor-default">
                  <span className={cx('flex h-4 w-4 items-center justify-center rounded-full', active ? 'bg-ink' : 'bg-control')}>{active && <span className="h-1.5 w-1.5 rounded-full bg-ground" />}</span>
                  <span className="flex-1">
                    <span className="text-body font-medium text-ink">{m.id}</span>
                    <span className="ml-2 text-small text-faint">{m.size} · {m.note}</span>
                    {m.rec && <span className="ml-2 rounded-full bg-raised2 px-2 py-0.5 text-small text-ink">{m.rec}</span>}
                  </span>
                </button>
                {m.installed ? <span className="text-small text-faint">{t('Instalado')}</span>
                  : pr ? (
                    <span className="tnum flex w-28 items-center gap-2 text-small text-muted">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-control"><span className="block h-full bg-ink" style={{ width: `${pr.total ? (pr.got / pr.total) * 100 : 5}%` }} /></span>
                      {pr.total ? `${Math.round((pr.got / pr.total) * 100)}%` : '…'}
                    </span>
                  ) : <Button size="sm" onClick={() => download(m.id)}><Download size={13} />{t('Descarregar')}</Button>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Field label={t('Modelo ao vivo')} hint={t('Recomendado: Automático. O texto ao vivo é provisório: aqui conta a rapidez. Modelos grandes ficam para trás e atrasam tudo.')}>
          <select value={settings.whisperModel || 'auto'} onChange={(e) => save({ whisperModel: e.target.value })} className={inputCls}>
            <option value="auto">{t('Automático (PT → small · outras → base)')}</option>
            {whisper.models.filter((m) => m.installed).map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
          </select>
        </Field>
        <Field label={t('Correção de cada parágrafo')} hint={t('Recomendado: Automático. Em aulas em português usa o large-v2, que escreve mais como em Portugal; nas outras usa o large-v3, o mais preciso com voz difícil.')}>
          <select value={settings.refineModel || 'auto'} onChange={(e) => save({ refineModel: e.target.value })} className={inputCls}>
            <option value="auto">{t('Automático pelo idioma (PT → large-v2 · outras → large-v3)')}</option>
            {whisper.models.filter((m) => m.installed).map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
            <option value="off">{t('Desligada')}</option>
          </select>
        </Field>
        <Field label={t('Idioma por defeito')} hint={t('Escolher o idioma é mais rápido e preciso do que a deteção automática.')}>
          <select value={settings.language} onChange={(e) => save({ language: e.target.value })} className={inputCls}>
            <option value="auto">{t('Automático')}</option>
            <option value="pt">{t('Português (Portugal)')}</option>
            <option value="pt-BR">{t('Português (Brasil)')}</option>
            <option value="en">English</option>
            <option value="nl">Nederlands</option>
          </select>
        </Field>
        <Field label={t('Threads de CPU')} hint={t('Mais threads = mais rápido, mais bateria.')}>
          <input type="number" min={1} max={16} value={settings.threads} onChange={(e) => save({ threads: Math.max(1, Math.min(16, Number(e.target.value) || 4)) })} className={cx(inputCls, 'tnum')} />
        </Field>
      </div>
    </div>
  );
}

function GeneralSection({ settings, save }) {
  const [mics, setMics] = useState([]);
  useEffect(() => { listMics().then(setMics).catch(() => {}); }, []);
  return (
    <div className="space-y-4">
      <Field label={t('Idioma da app')} hint={t('Muda os menus, os botões e a língua em que a IA te responde. O idioma das aulas escolhe-se em Transcrição.')}>
        <select value={settings.uiLanguage || 'auto'} onChange={(e) => save({ uiLanguage: e.target.value })} className={inputCls}>
          <option value="auto">{t('Automático (idioma do sistema)')}</option>
          <option value="pt">Português</option>
          <option value="en">English</option>
        </select>
      </Field>
      <div className="flex items-center justify-between rounded-2xl bg-raised p-4">
        <div>
          <div className="text-body font-semibold text-ink">{t('Tema escuro')}</div>
          <div className="text-small text-faint">{sc('⇧⌘L')} {t('alterna em qualquer altura.')}</div>
        </div>
        <Toggle checked={settings.theme !== 'light'} onChange={(v) => save({ theme: v ? 'dark' : 'light' })} label={t('Tema escuro')} />
      </div>
      <Field label={t('O que gravar por defeito')} hint={t('«Áudio do computador» apanha aulas e reuniões online (Teams, Zoom, Meet) sem o ruído da sala. Com «Microfone + computador», usa auscultadores para não haver eco.')}>
        <select value={settings.audioSource || 'mic'} onChange={(e) => save({ audioSource: e.target.value })} className={inputCls}>
          <option value="mic">{t('Microfone (aula na sala)')}</option>
          <option value="system">{t('Áudio do computador (reuniões, aulas online)')}</option>
          <option value="both">{t('Microfone + computador (reunião em que falas)')}</option>
        </select>
      </Field>
      <Field label={t('Microfone por defeito')} hint={mics.length && !mics[0].label ? t('Os nomes aparecem depois da primeira gravação (permissão do macOS).') : undefined}>
        <select value={settings.micDeviceId} onChange={(e) => save({ micDeviceId: e.target.value })} className={inputCls}>
          <option value="">{t('Predefinido do sistema')}</option>
          {mics.filter((m) => m.id !== 'default').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </Field>
      <p className="text-small text-faint">{t('As aulas, áudio, slides e conversas ficam em {path}. Nada sai do teu computador exceto o texto enviado ao fornecedor de IA que escolheres.', { path: IS_MAC ? '~/Library/Application Support/LectureNote' : '%APPDATA%\\LectureNote' })}</p>
    </div>
  );
}

const SECTIONS = [
  ['ai', 'Inteligência artificial'],
  ['transcription', 'Transcrição de voz'],
  ['audio', 'Áudio'],
  ['general', 'Geral'],
];

const AUDIO_DEFAULTS = { autoAudio: true, vad: true, vadThreshold: 0.35, silenceRms: 0.0012, boostQuiet: true, boostMax: 20, micNoiseSuppression: false, micAutoGain: true, rumbleCutHz: 100 };
// Slider positions → silence threshold (log scale: small numbers matter most)
const SENS = [0.0003, 0.0006, 0.0009, 0.0012, 0.002, 0.003, 0.0045, 0.007, 0.01];
const SENS_LABEL = (i) => (i <= 1 ? t('Muito sensível (apanha sussurros, mais risco de texto inventado no silêncio)') : i <= 3 ? t('Sensível (professor longe ou a falar baixo)') : i <= 5 ? t('Equilibrado') : t('Pouco sensível (sala barulhenta, só voz forte)'));

function AudioSection({ settings, save }) {
  const v = { ...AUDIO_DEFAULTS, ...settings };
  const idx = SENS.reduce((best, x, i) => (Math.abs(x - v.silenceRms) < Math.abs(SENS[best] - v.silenceRms) ? i : best), 0);
  const isDefault = Object.entries(AUDIO_DEFAULTS).every(([k, d]) => v[k] === d);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-raised p-4">
        <div className="text-body font-semibold text-ink">{t('Perfil de áudio')}</div>
        <div className="mt-0.5 text-small text-muted">{t('Troca para comparar na mesma sala. Vale a partir da próxima gravação.')}</div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {Object.entries(AUDIO_PRESETS).map(([id, pr]) => {
            const on = currentPreset(settings) === id;
            return (
              <button key={id} type="button" onClick={() => save(pr.values)} className={cx('rounded-xl p-3 text-left transition-colors', on ? 'bg-ink text-ground' : 'bg-raised2 text-ink hover:bg-control/40')}>
                <div className="text-body font-semibold">{t(pr.label)}</div>
                <div className={cx('mt-0.5 text-small', on ? 'opacity-80' : 'text-muted')}>{t(pr.hint)}</div>
              </button>
            );
          })}
        </div>
        {currentPreset(settings) === 'custom' && <div className="mt-2 text-small text-faint">{t('Estás com valores personalizados (abaixo).')}</div>}
      </div>
      <p className="text-body text-muted">{t('Ajuste fino (opcional). As mudanças valem a partir da próxima gravação.')}</p>
      <div className="flex items-center justify-between rounded-2xl bg-raised p-4">
        <div className="pr-4">
          <div className="text-body font-semibold text-ink">{t('Adaptar automaticamente à sala')}</div>
          <div className="text-small text-faint">{t('Mede o ruído enquanto gravas: reforça o corte de zumbidos quando a sala os tem, mostra se a voz está a chegar bem e avisa se a aula parece estar noutro idioma.')}</div>
        </div>
        <Toggle checked={v.autoAudio} onChange={(x) => save({ autoAudio: x })} label={t('Adaptar à sala')} />
      </div>
      <div className="rounded-2xl bg-raised p-4">
        <div className="flex items-center justify-between">
          <div className="pr-4">
            <div className="text-body font-semibold text-ink">{t('Detetor de voz')}</div>
            <div className="text-small text-faint">{t('Só deixa passar trechos com fala humana. Evita frases inventadas a partir de ruído, música ou silêncio.')}</div>
          </div>
          <Toggle checked={v.vad} onChange={(x) => save({ vad: x })} label={t('Detetor de voz')} />
        </div>
        {v.vad && (
          <div className="mt-3">
            <div className="flex justify-between text-small"><span className="text-muted">{t('Rigor')}</span><span className="tnum text-ink">{v.vadThreshold}</span></div>
            <input type="range" min={0.15} max={0.6} step={0.05} value={v.vadThreshold} onChange={(e) => save({ vadThreshold: Number(Number(e.target.value).toFixed(2)) })} className="mt-2 w-full" style={{ accentColor: 'var(--text)' }} aria-label={t('Rigor do detetor de voz')} />
            <div className="mt-1 flex justify-between text-small text-faint"><span>{t('Apanha mais (voz muito baixa)')}</span><span>{t('Mais rigoroso (sala barulhenta)')}</span></div>
          </div>
        )}
      </div>
      <div className="rounded-2xl bg-raised p-4">
        <div className="flex items-baseline justify-between">
          <div className="text-body font-semibold text-ink">{t('Sensibilidade')}</div>
          <span className="tnum text-small text-faint">{t('limite')} {v.silenceRms}</span>
        </div>
        <div className="mt-0.5 text-small text-muted">{t('Abaixo deste volume, o som conta como silêncio e não é transcrito.')}</div>
        <input type="range" min={0} max={SENS.length - 1} step={1} value={SENS.length - 1 - idx} onChange={(e) => save({ silenceRms: SENS[SENS.length - 1 - Number(e.target.value)] })} className="mt-3 w-full" style={{ accentColor: 'var(--text)' }} aria-label={t('Sensibilidade')} />
        <div className="mt-1 flex justify-between text-small text-faint"><span>{t('Menos sensível')}</span><span>{t('Mais sensível')}</span></div>
        <div className="mt-1 text-small text-ink">{SENS_LABEL(idx)}</div>
      </div>
      <div className="rounded-2xl bg-raised p-4">
        <div className="flex items-center justify-between">
          <div className="pr-4">
            <div className="text-body font-semibold text-ink">{t('Amplificar voz baixa')}</div>
            <div className="text-small text-faint">{t('Sobe o volume da voz antes de a transcrever. A gravação guardada fica igual.')}</div>
          </div>
          <Toggle checked={v.boostQuiet} onChange={(x) => save({ boostQuiet: x })} label={t('Amplificar voz baixa')} />
        </div>
        {v.boostQuiet && (
          <div className="mt-3">
            <div className="flex justify-between text-small"><span className="text-muted">{t('Amplificação máxima')}</span><span className="tnum text-ink">{v.boostMax}×</span></div>
            <input type="range" min={2} max={40} step={1} value={v.boostMax} onChange={(e) => save({ boostMax: Number(e.target.value) })} className="mt-2 w-full" style={{ accentColor: 'var(--text)' }} aria-label={t('Amplificação máxima')} />
          </div>
        )}
      </div>
      <div className="rounded-2xl bg-raised p-4">
        <div className="flex justify-between">
          <div className="text-body font-semibold text-ink">{t('Cortar ruído grave')}</div>
          <span className="tnum text-small text-ink">{v.rumbleCutHz ? t('abaixo de {hz} Hz', { hz: v.rumbleCutHz }) : t('desligado')}</span>
        </div>
        <div className="mt-0.5 text-small text-muted">{t('Remove o zumbido de ventilação, ar condicionado, projetor e vibração da mesa, que faz o Whisper inventar frases. As palavras estão acima de ~300 Hz, por isso o corte não as apaga; numa voz muito grave só tira um pouco de «corpo». Põe a 0 para desligar.')}</div>
        <input type="range" min={0} max={200} step={20} value={v.rumbleCutHz} onChange={(e) => save({ rumbleCutHz: Number(e.target.value) })} className="mt-3 w-full" style={{ accentColor: 'var(--text)' }} aria-label={t('Cortar ruído grave')} />
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-raised p-4">
        <div className="pr-4">
          <div className="text-body font-semibold text-ink">{t('Filtro de ruído do microfone')}</div>
          <div className="text-small text-faint">{t('Reduz ventoinhas e teclado, mas também pode apagar uma voz distante. Liga-o só em sítios muito barulhentos.')}</div>
        </div>
        <Toggle checked={v.micNoiseSuppression} onChange={(x) => save({ micNoiseSuppression: x })} label={t('Filtro de ruído')} />
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-raised p-4">
        <div className="pr-4">
          <div className="text-body font-semibold text-ink">{t('Ganho automático do microfone')}</div>
          <div className="text-small text-faint">{t('O sistema ajusta o volume do microfone sozinho. Desliga se o volume estiver sempre a subir e a descer.')}</div>
        </div>
        <Toggle checked={v.micAutoGain} onChange={(x) => save({ micAutoGain: x })} label={t('Ganho automático')} />
      </div>
      <Button disabled={isDefault} onClick={() => save(AUDIO_DEFAULTS)}>{t('Repor predefinições')}</Button>
    </div>
  );
}

export default function Settings() {
  const open = useStore((s) => s.settingsOpen);
  const section = useStore((s) => s.settingsSection);
  const settings = useStore((s) => s.settings);
  const meta = useStore((s) => s.providersMeta);
  const whisper = useStore((s) => s.whisper);
  const save = useStore.getState().saveSettings;
  useEffect(() => { if (open) useStore.getState().refreshWhisper(); }, [open]);
  const close = () => useStore.setState({ settingsOpen: false });
  if (!settings || !whisper) return null;
  return (
    <Modal open={open} onClose={close} width={860} label={t('Definições')}>
      <div className="flex h-[72vh] max-h-[640px]">
        <nav className="w-[200px] shrink-0 border-r border-rule p-3">
          <div className="px-3 pb-3 pt-2 text-section font-semibold">{t('Definições')}</div>
          {SECTIONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => useStore.setState({ settingsSection: id })}
              className={cx('flex h-[34px] w-full items-center rounded-xl px-3 text-body', section === id ? 'bg-active text-ink' : 'text-muted hover:bg-hover hover:text-ink')}
            >
              {t(label)}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-14 shrink-0 items-center px-6">
            <h2 className="flex-1 text-section font-semibold">{t(SECTIONS.find((s) => s[0] === section)?.[1])}</h2>
            <CloseButton onClick={close} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            {section === 'ai' && <AiSection settings={settings} meta={meta} save={save} />}
            {section === 'transcription' && <TranscriptionSection settings={settings} save={save} />}
            {section === 'general' && <GeneralSection settings={settings} save={save} />}
            {section === 'audio' && <AudioSection settings={settings} save={save} />}
          </div>
        </div>
      </div>
    </Modal>
  );
}
