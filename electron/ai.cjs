// Hybrid AI engine: tries providers in the user's priority order and falls back automatically.
// Each provider carries honest metadata (tier, speed, how to get a key) shown in Settings,
// because the app is shared with people who set it up on their own.

const { t } = require('./i18n.cjs');

const PROVIDERS = {
  gemini: { label: 'Google AI Studio', defaultModel: 'gemini-flash-lite-latest', needsKey: true, maxChars: 600_000, firstByteMs: 60_000, keyUrl: 'https://aistudio.google.com/apikey' },
  groq: { label: 'Groq', defaultModel: 'openai/gpt-oss-120b', needsKey: true, maxChars: 22_000, keyUrl: 'https://console.groq.com/keys' },
  openrouter: { label: 'OpenRouter', defaultModel: 'meta-llama/llama-3.3-70b-instruct:free', needsKey: true, maxChars: 40_000, firstByteMs: 60_000, keyUrl: 'https://openrouter.ai/keys' },
  cerebras: { label: 'Cerebras', defaultModel: 'gpt-oss-120b', needsKey: true, maxChars: 60_000, keyUrl: 'https://cloud.cerebras.ai/platform', url: 'https://api.cerebras.ai/v1/chat/completions' },
  sambanova: { label: 'SambaNova', defaultModel: 'gpt-oss-120b', needsKey: true, maxChars: 60_000, keyUrl: 'https://cloud.sambanova.ai/apis', url: 'https://api.sambanova.ai/v1/chat/completions' },
  zai: { label: 'Z.ai (GLM)', defaultModel: 'glm-4.7-flash', needsKey: true, maxChars: 60_000, firstByteMs: 60_000, keyUrl: 'https://z.ai/manage-apikey/apikey-list', url: 'https://api.z.ai/api/paas/v4/chat/completions' },
  mistral: { label: 'Mistral', defaultModel: 'mistral-small-latest', needsKey: true, maxChars: 90_000, keyUrl: 'https://console.mistral.ai/api-keys', url: 'https://api.mistral.ai/v1/chat/completions' },
  nvidia: { label: 'NVIDIA NIM', defaultModel: 'mistralai/mistral-large-4-1t-a52b', needsKey: true, maxChars: 30_000, firstByteMs: 90_000, keyUrl: 'https://build.nvidia.com/settings/api-keys', url: 'https://integrate.api.nvidia.com/v1/chat/completions' },
  ollama: { label: 'Ollama (local)', defaultModel: 'llama3.2', needsKey: false, maxChars: 9_000, baseUrl: 'http://localhost:11434' },
  lmstudio: { label: 'LM Studio (local)', defaultModel: '', needsKey: false, maxChars: 24_000, baseUrl: 'http://localhost:1234' },
};

// What the student sees for each provider. tier: free | paid | local.
const INFO = {
  groq: {
    tier: 'free', recommended: true, speed: 'Muito rápido (1–2 s)',
    note: 'Grátis com limite diário generoso. Melhor escolha para o chat.',
    steps: ['Abre console.groq.com/keys e entra com Google ou email.', 'Carrega em «Create API Key», dá um nome e confirma.', 'Copia a key (começa por gsk_) e cola-a aqui.'],
  },
  gemini: {
    tier: 'free', recommended: true, speed: 'Rápido (2–4 s)',
    note: 'Grátis com limites por minuto. Aguenta aulas muito longas de uma vez.',
    steps: ['Abre aistudio.google.com/apikey com a tua conta Google.', 'Carrega em «Create API key».', 'Copia a key (começa por AIza) e cola-a aqui.'],
  },
  cerebras: {
    tier: 'free', speed: 'Muito rápido (1–2 s)',
    note: 'Grátis, cerca de 1 milhão de tokens por dia.',
    steps: ['Abre cloud.cerebras.ai e cria conta.', 'No menu, abre «API Keys» e gera uma key.', 'Copia a key (começa por csk-) e cola-a aqui.'],
  },
  sambanova: {
    tier: 'card', speed: 'Muito rápido (1–3 s)',
    note: 'Exige um cartão associado à conta (erro 402 sem ele), mesmo para uso leve. Só vale a pena se já tiveres conta com pagamento.',
    steps: ['Abre cloud.sambanova.ai e cria conta.', 'Em «Plans & Billing», associa um método de pagamento.', 'Abre «APIs» › «Create API Key», copia-a e cola-a aqui.'],
  },
  zai: {
    tier: 'free', speed: 'Médio (3–8 s)',
    note: 'Só os modelos GLM «Flash» são grátis. A app nunca troca para um modelo pago.',
    steps: ['Abre z.ai e cria conta.', 'Abre a área de API Keys e carrega em «Create API Key».', 'Copia a key e cola-a aqui. Mantém um modelo «-flash» (ex.: glm-4.7-flash).'],
  },
  nvidia: {
    tier: 'free', speed: 'Mais lento (5–10 s)',
    note: 'Grátis com limite de pedidos. Bons modelos grandes, mas demora mais.',
    steps: ['Abre build.nvidia.com e entra (conta NVIDIA grátis).', 'Avatar › «API Keys» › «Generate API Key». Copia logo: só é mostrada uma vez (começa por nvapi-).', 'Para trocar de modelo, abre a página do modelo e copia o texto de "model" no exemplo de código.'],
  },
  openrouter: {
    tier: 'free', speed: 'Variável (3–15 s)',
    note: 'Só os modelos terminados em :free são grátis, com ~50 pedidos por dia.',
    steps: ['Abre openrouter.ai/keys e cria conta.', 'Carrega em «Create Key».', 'Copia a key (começa por sk-or-) e cola-a aqui.'],
  },
  mistral: {
    tier: 'paid', speed: 'Rápido',
    note: 'Pago: o plano grátis da Mistral não ativa API keys. Para os modelos da Mistral sem pagar, usa a NVIDIA NIM.',
    steps: ['Só funciona com um plano pago em console.mistral.ai.'],
  },
  ollama: {
    tier: 'local', speed: 'Depende do computador (lento a carregar da 1.ª vez)',
    note: 'Corre no teu computador, sem internet e sem limites. Respostas mais fracas do que na cloud.',
    steps: ['Instala a app em ollama.com/download.', 'No Terminal: ollama pull qwen2.5:7b', 'Deixa a app Ollama aberta.'],
  },
  lmstudio: {
    tier: 'local', speed: 'Depende do computador',
    note: 'Alternativa ao Ollama, com interface gráfica.',
    steps: ['Instala o LM Studio (lmstudio.ai) e descarrega um modelo.', 'No separador «Developer», liga o servidor local.'],
  },
};
for (const [id, info] of Object.entries(INFO)) Object.assign(PROVIDERS[id], info);
/** Provider details for the UI, in the language of the app. */
const providersInfo = () => Object.fromEntries(Object.entries(PROVIDERS).map(([id, p]) => [id, {
  ...p, speed: t(p.speed), note: t(p.note), steps: p.steps.map((step) => t(step)),
}]));

const DEFAULT_PROVIDERS = [
  { id: 'groq', enabled: true, apiKey: '', model: PROVIDERS.groq.defaultModel },
  { id: 'gemini', enabled: true, apiKey: '', model: PROVIDERS.gemini.defaultModel },
  { id: 'cerebras', enabled: true, apiKey: '', model: PROVIDERS.cerebras.defaultModel },
  { id: 'sambanova', enabled: false, apiKey: '', model: PROVIDERS.sambanova.defaultModel },
  { id: 'zai', enabled: true, apiKey: '', model: PROVIDERS.zai.defaultModel },
  { id: 'nvidia', enabled: true, apiKey: '', model: PROVIDERS.nvidia.defaultModel },
  { id: 'openrouter', enabled: true, apiKey: '', model: PROVIDERS.openrouter.defaultModel },
  { id: 'mistral', enabled: false, apiKey: '', model: PROVIDERS.mistral.defaultModel },
  { id: 'ollama', enabled: true, apiKey: '', model: PROVIDERS.ollama.defaultModel, baseUrl: PROVIDERS.ollama.baseUrl },
  { id: 'lmstudio', enabled: false, apiKey: '', model: '', baseUrl: PROVIDERS.lmstudio.baseUrl },
];

// ---------- streaming helpers ----------
async function* readLines(res, signal) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    if (signal?.aborted) throw new Error(t('cancelado'));
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const l of lines) yield l;
  }
  if (buf) yield buf;
}

async function* sseData(res, signal) {
  for await (const line of readLines(res, signal)) {
    const l = line.trim();
    if (!l.startsWith('data:')) continue;
    const data = l.slice(5).trim();
    if (data === '[DONE]') return;
    try { yield JSON.parse(data); } catch { /* keep-alive or partial */ }
  }
}

async function failText(res) {
  let body = '';
  try { body = (await res.text()).slice(0, 300); } catch { /* ignore */ }
  return new Error(`HTTP ${res.status} ${body}`);
}

// ---------- providers ----------
async function* streamGemini(cfg, messages, { json, signal, onHeaders }) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const model = cfg.model || PROVIDERS.gemini.defaultModel;
  // Newer Gemini models "think" silently before answering; for lecture Q&A a little thinking is plenty.
  const ver = Number((/gemini-(\d+(?:\.\d+)?)/.exec(model) || [])[1] || 0);
  const thinking = /latest/.test(model) ? null
    : ver >= 3 ? { thinkingLevel: 'low' }
      : ver >= 2.5 && !/pro/.test(model) ? { thinkingBudget: 0 } : null;
  const makeBody = (withThinking) => ({
    contents,
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    generationConfig: {
      temperature: 0.4,
      ...(json ? { responseMimeType: 'application/json' } : {}),
      ...(withThinking && thinking ? { thinkingConfig: thinking } : {}),
    },
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const post = (withThinking) => fetch(url, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
    body: JSON.stringify(makeBody(withThinking)),
  });
  let res = await post(true);
  // A model that rejects the thinking setting gets the plain request instead.
  if (res.status === 400 && thinking) {
    const body = await res.text();
    if (/thinking/i.test(body)) res = await post(false);
    else { onHeaders?.(res.headers); throw new Error(`HTTP 400 ${body.slice(0, 300)}`); }
  }
  onHeaders?.(res.headers);
  if (!res.ok) throw await failText(res);
  for await (const evt of sseData(res, signal)) {
    const text = evt?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (text) yield text;
  }
}

async function* streamOpenAICompatible(url, headers, cfg, messages, { json, signal, onHeaders }) {
  const res = await fetch(url, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      model: cfg.model, messages, stream: true, temperature: 0.4,
      ...(json && url.includes('groq') ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  onHeaders?.(res.headers);
  if (!res.ok) throw await failText(res);
  for await (const evt of sseData(res, signal)) {
    if (evt.error) throw new Error(evt.error.message || t('erro do fornecedor'));
    const text = evt?.choices?.[0]?.delta?.content || '';
    if (text) yield text;
  }
}

// -1 = keep the model in memory while LectureNote is open (set from the "always ready" setting).
let ollamaKeepAlive = '30m';
let warmedModel = null;
function setOllamaKeepAlive(v) { ollamaKeepAlive = v; }

async function ollamaModel(base, wanted) {
  let tags;
  try {
    const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
    tags = (await r.json()).models || [];
  } catch {
    throw new Error(t('o Ollama não está a correr (abre a app Ollama)'));
  }
  const names = tags.map((m) => m.name);
  const notText = /vision|embed|minilm|nomic|whisper|llava|mllama/i;
  if (!notText.test(wanted) && (names.includes(wanted) || names.includes(`${wanted}:latest`))) return wanted;
  // Smallest general text model first (speed), coder models last.
  const text = tags.filter((m) => !notText.test(m.name)).sort((a, b) => (/coder/i.test(a.name) - /coder/i.test(b.name)) || a.size - b.size).map((m) => m.name);
  const pick = text[0];
  if (!pick) throw new Error(t('o Ollama não tem modelos de texto. Corre no Terminal: ollama pull {model}', { model: PROVIDERS.ollama.defaultModel }));
  return pick;
}

async function* streamOllama(cfg, messages, { json, signal, onHeaders }) {
  const base = (cfg.baseUrl || PROVIDERS.ollama.baseUrl).replace(/\/$/, '');
  const model = await ollamaModel(base, cfg.model || PROVIDERS.ollama.defaultModel);
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, keep_alive: ollamaKeepAlive, options: { num_ctx: 8192 }, ...(json ? { format: 'json' } : {}) }),
  });
  onHeaders?.(res.headers);
  if (!res.ok) throw await failText(res);
  for await (const line of readLines(res, signal)) {
    if (!line.trim()) continue;
    let evt;
    try { evt = JSON.parse(line); } catch { continue; }
    if (evt.error) throw new Error(evt.error);
    if (evt.message?.content) yield evt.message.content;
    if (evt.done) return;
  }
}

async function* streamLmStudio(cfg, messages, opts) {
  const base = (cfg.baseUrl || PROVIDERS.lmstudio.baseUrl).replace(/\/$/, '');
  let model = cfg.model;
  if (!model) {
    try {
      const r = await fetch(`${base}/v1/models`, { signal: AbortSignal.timeout(3000) });
      model = (await r.json()).data?.[0]?.id;
    } catch { throw new Error(t('o LM Studio não está a correr (ativa o servidor local na app LM Studio)')); }
    if (!model) throw new Error(t('o LM Studio não tem nenhum modelo carregado'));
  }
  yield* streamOpenAICompatible(`${base}/v1/chat/completions`, {}, { ...cfg, model }, messages, opts);
}

const API_BASE = {
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  cerebras: 'https://api.cerebras.ai/v1',
  mistral: 'https://api.mistral.ai/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  sambanova: 'https://api.sambanova.ai/v1',
  zai: 'https://api.z.ai/api/paas/v4',
};
const PREFER = [/mistral-large/, /gpt-oss-120b/, /llama-3\.3-70b/, /llama-4/, /llama.*70b/, /qwen.*(32|72|235)b/, /mistral-(medium|small)-latest/, /deepseek/, /gemma.*27b/, /llama/, /qwen/, /mistral/];
const NOT_CHAT = /whisper|guard|tts|embed|vision|audio|moderation|rerank|transcribe|ocr|image/i;

/** When a provider retires a model (HTTP 404), ask it which models exist and pick a good chat model. */
async function discoverModel(cfg, failed) {
  if (cfg.id === 'gemini') {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': cfg.apiKey }, signal: AbortSignal.timeout(8000) });
    const ids = ((await r.json()).models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((n) => n !== failed && !/^gemini-(1|2\.0|2\.5)/.test(n.replace(/-latest$/, '')) || /latest/.test(n))
      .filter((n) => n !== failed);
    // newest version first: gemini-3.1-flash > gemini-3-flash > …
    const ver = (n) => Number((/gemini-(\d+(?:\.\d+)?)/.exec(n) || [])[1] || 0);
    const flash = ids.filter((n) => /flash/.test(n) && !/lite|image|tts|live|audio|embedding/.test(n));
    // Stable alias first (Google keeps it pointing at the current Flash), then stable before preview, newest first.
    if (flash.includes('gemini-flash-latest')) return 'gemini-flash-latest';
    flash.sort((a, b) => (/preview|exp/.test(a) - /preview|exp/.test(b)) || ver(b) - ver(a));
    return flash[0] || ids.find((n) => /flash/.test(n)) || ids[0] || null;
  }
  const base = API_BASE[cfg.id];
  if (!base) return null;
  const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(8000) });
  let ids = ((await r.json()).data || []).map((m) => m.id).filter((id) => !NOT_CHAT.test(id));
  if (cfg.id === 'openrouter') ids = ids.filter((id) => id.endsWith(':free'));
  if (cfg.id === 'zai') ids = ids.filter((id) => /flash/i.test(id) && !/v-flash|vision/i.test(id)); // only the free ones
  for (const re of PREFER) { const hit = ids.find((id) => re.test(id)); if (hit) return hit; }
  return ids[0] || null;
}

function streamFor(cfg, messages, opts) {
  switch (cfg.id) {
    case 'gemini': return streamGemini(cfg, messages, opts);
    case 'groq': return streamOpenAICompatible('https://api.groq.com/openai/v1/chat/completions', { Authorization: `Bearer ${cfg.apiKey}` }, cfg, messages, opts);
    case 'openrouter': return streamOpenAICompatible('https://openrouter.ai/api/v1/chat/completions', {
      Authorization: `Bearer ${cfg.apiKey}`, 'HTTP-Referer': 'https://lecturenote.app', 'X-Title': 'LectureNote',
    }, cfg, messages, opts);
    case 'cerebras':
    case 'mistral':
    case 'nvidia':
    case 'sambanova':
    case 'zai':
      return streamOpenAICompatible(PROVIDERS[cfg.id].url, { Authorization: `Bearer ${cfg.apiKey}` }, cfg, messages, opts);
    case 'lmstudio': return streamLmStudio(cfg, messages, opts);
    case 'ollama': return streamOllama(cfg, messages, opts);
    default: throw new Error(t('Fornecedor desconhecido: {id}', { id: cfg.id }));
  }
}

/** Turn provider errors into one line that says what happened and what to do. */
function friendly(cfg, err) {
  const m = `${err.cause?.code || ''} ${err.message || ''}`;
  if (/mllama|unknown model architecture|vision/i.test(m)) return t('o modelo «{model}» é de imagem e não serve para texto. Escolhe outro modelo nas Definições.', { model: cfg.model });
  if (/HTTP 410|gone|deprecat|end of life/i.test(m)) return t('o modelo «{model}» foi retirado pelo fornecedor. Escolhe outro modelo.', { model: cfg.model });
  if (/not found|pull/i.test(m) && cfg.id === 'ollama') return t('o modelo «{model}» não está instalado (ollama pull {model}).', { model: cfg.model });
  if (/HTTP 402|PAYMENT_METHOD_REQUIRED|payment|billing|insufficient.*(balance|credit)/i.test(m)) return t('este fornecedor exige um método de pagamento ou créditos na conta. Desliga-o ou usa outro.');
  if (/HTTP 401|HTTP 403|API key not valid|invalid.*key/i.test(m)) return t('a API key não é válida. Volta a colá-la nas Definições.');
  if (/HTTP 429/.test(m) && /limit: 0|free_tier.*0|FreeTier/i.test(m)) return t('esta conta não tem plano grátis para este modelo (acontece em algumas regiões/contas). Usa o Groq ou a NVIDIA.');
  if (/HTTP 429|quota|rate/i.test(m)) return t('atingiste o limite gratuito por agora. Tenta daqui a um minuto (ou amanhã, se for o limite diário).');
  if (/HTTP 400/.test(m) && /API key|API_KEY_INVALID/i.test(m)) return t('a API key não é válida. Volta a copiá-la por inteiro.');
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|network/i.test(m)) {
    if (cfg.id === 'ollama') return t('o Ollama não está a correr (abre a app Ollama)');
    if (cfg.id === 'lmstudio') return t('o LM Studio não está a correr (ativa o servidor local na app LM Studio)');
    return t('sem ligação à internet.');
  }
  if (/HTTP 50[23]|HTTP 529|overloaded|high demand|UNAVAILABLE/i.test(m)) return t('está sobrecarregado neste momento (é temporário, do lado do fornecedor). Tenta daqui a um minuto.');
  if (/aborted|timeout/i.test(m)) return t('não respondeu a tempo ({s} s). Modelos grandes podem estar sobrecarregados: tenta outra vez ou usa o Groq.', { s: Math.round((PROVIDERS[cfg.id].firstByteMs || 30_000) / 1000) });
  return m.replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** Rate-limit headers (Groq, Cerebras, OpenRouter…) → { 'remaining-requests': '986', 'limit-requests': '1000', … } */
function parseRateHeaders(h) {
  const out = {};
  h.forEach((v, k) => { if (k.startsWith('x-ratelimit-')) out[k.slice(12)] = v; });
  return Object.keys(out).length ? out : null;
}

/** Keys for a provider: the new list (apiKeys) or the old single field (apiKey). */
const keysOf = (cfg) => (Array.isArray(cfg.apiKeys) && cfg.apiKeys.length ? cfg.apiKeys : [cfg.apiKey]).map((k) => (k || '').trim()).filter(Boolean);

function usable(cfg) {
  const p = PROVIDERS[cfg.id];
  return p && cfg.enabled && (!p.needsKey || keysOf(cfg).length > 0);
}

// ---------- several keys per provider: rotate when one hits its limit ----------
const keyCursor = {};             // provider -> index of the last key that worked
const keyCooldown = new Map();    // "provider:key" -> timestamp until which the key is skipped
const KEY_PROBLEM = /HTTP 429|HTTP 401|HTTP 403|HTTP 402|quota|rate.?limit|RESOURCE_EXHAUSTED|API key|API_KEY|PAYMENT_METHOD_REQUIRED|insufficient/i;
function cooldownFor(msg) {
  if (/HTTP 40[123]|API key|API_KEY|PAYMENT/i.test(msg)) return 12 * 3600_000; // invalid / needs payment
  if (/per ?day|daily|PerDay|RPD|requests per day/i.test(msg)) return 6 * 3600_000; // daily limit
  return 90_000; // per-minute limit
}
/** Ordered [{ key, index }]: last good key first, keys resting after a limit at the end. */
function keyPlan(cfg) {
  if (!PROVIDERS[cfg.id].needsKey) return [{ key: null, index: 0 }];
  const all = keysOf(cfg);
  const start = Math.min(keyCursor[cfg.id] || 0, all.length - 1);
  const rotated = [...all.slice(start), ...all.slice(0, start)].map((key) => ({ key, index: all.indexOf(key) }));
  const now = Date.now();
  const resting = (x) => (keyCooldown.get(`${cfg.id}:${x.key}`) || 0) > now;
  return [...rotated.filter((x) => !resting(x)), ...rotated.filter(resting)];
}
/** Status for the UI: which keys are resting and until when. */
function keyStatus(id, keys) {
  return keys.map((key) => ({ restingUntil: keyCooldown.get(`${id}:${key}`) || 0 }));
}

/**
 * Run a prompt with automatic fallback.
 * buildMessages(maxChars, providerId) lets the caller size the context for each provider's window.
 * Order: each provider's keys in turn (rotating on limits), then the next provider.
 * Falls back only while nothing has been streamed yet (so the answer never mixes two models).
 */
async function run(providers, buildMessages, { onDelta, onAttempt, onModelFix, onQuota, onUsage, onNeedsPayment, json = false, signal } = {}) {
  const order = providers.filter(usable);
  if (!order.length) throw new Error(t('Nenhum fornecedor de IA configurado. Abre as Definições e cola uma API key gratuita (ou ativa o Ollama).'));
  const errors = [];

  const attempt = async (cfg, p, messages) => {
    let text = '';
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    const firstByte = setTimeout(() => { if (!text) ctrl.abort(); }, p.firstByteMs || (p.needsKey ? 30_000 : 90_000));
    try {
      let model = cfg.model || p.defaultModel;
      const stream = async () => {
        for await (const delta of streamFor({ ...cfg, model }, messages, {
          json, signal: ctrl.signal,
          onHeaders: (h) => { const q = parseRateHeaders(h); if (q) onQuota?.(cfg.id, q); },
        })) {
          text += delta;
          onDelta?.(delta, cfg.id);
        }
      };
      // Busy model (HTTP 503/529, "overloaded", "high demand"): wait a moment and retry once,
      // then try the provider's lighter model before giving up on this provider.
      const BUSY = /HTTP 50[23]|HTTP 529|overloaded|high demand|UNAVAILABLE|try again later/i;
      const LIGHTER = { gemini: 'gemini-flash-lite-latest' };
      const streamWithRetry = async () => {
        try { return await stream(); } catch (err) {
          if (text || !BUSY.test(err.message)) throw err;
          await new Promise((r) => setTimeout(r, 1500));
          try { return await stream(); } catch (err2) {
            if (text || !BUSY.test(err2.message) || !LIGHTER[cfg.id] || model === LIGHTER[cfg.id]) throw err2;
            onAttempt?.(t('{name} (modelo mais leve)', { name: p.label }), t('{name}: sobrecarregado neste momento', { name: p.label }), !p.needsKey);
            model = LIGHTER[cfg.id];
            return await stream(); // not remembered: next time the usual model is tried first
          }
        }
      };
      try {
        await streamWithRetry();
      } catch (err) {
        // Retired or renamed model → find a valid one, remember it, retry once.
        if (text || !p.needsKey || !/HTTP 40[04]|HTTP 410|HTTP 422|model.*(not found|not exist|decommission|deprecat|invalid|end of life|no longer)|not_found|gone/i.test(err.message)) throw err;
        if (/API key|API_KEY/i.test(err.message)) throw err; // a bad key is not a model problem
        // 1) the provider often names the replacement in the error ("…use models/gemini-…")
        const suggested = [...err.message.matchAll(/models\/([\w.-]+)/g)].map((m) => m[1]).filter((m) => m !== model).pop();
        const fixed = suggested || await discoverModel({ ...cfg, model }, model).catch(() => null);
        if (!fixed || fixed === model) throw err;
        model = fixed;
        onModelFix?.(cfg.id, fixed);
        await stream();
      }
      if (!text.trim()) throw new Error(t('resposta vazia'));
      // ~4 characters per token: an estimate, labelled as such in the UI.
      onUsage?.(cfg.id, Math.round((messages.reduce((n, m) => n + m.content.length, 0) + text.length) / 4));
      return { provider: cfg.id, text };
    } catch (err) {
      err.partial = !!text;
      throw err;
    } finally {
      clearTimeout(firstByte);
      signal?.removeEventListener('abort', onAbort);
    }
  };

  for (const cfg of order) {
    const p = PROVIDERS[cfg.id];
    const messages = buildMessages(p.maxChars, cfg.id);
    const plan = keyPlan(cfg);
    for (let n = 0; n < plan.length; n++) {
      const { key, index } = plan[n];
      const c = key == null ? cfg : { ...cfg, apiKey: key };
      const label = plan.length > 1 ? `${p.label} · key ${index + 1}` : p.label;
      onAttempt?.(label, errors[errors.length - 1] || null, !p.needsKey);
      try {
        const out = await attempt(c, p, messages);
        if (key != null) keyCursor[cfg.id] = index;
        return out;
      } catch (err) {
        if (signal?.aborted) throw new Error(t('Pedido cancelado'));
        if (err.partial) throw new Error(t('{name} interrompeu a resposta: {err}', { name: p.label, err: err.message }));
        const lastKey = n === plan.length - 1;
        errors.push(`${label}: ${friendly(c, err)}`);
        if (key != null && KEY_PROBLEM.test(err.message)) {
          keyCooldown.set(`${cfg.id}:${key}`, Date.now() + cooldownFor(err.message));
          if (!lastKey) continue; // same provider, next key
          if (/HTTP 402|PAYMENT_METHOD_REQUIRED/i.test(err.message)) onNeedsPayment?.(cfg.id, p.label); // every key needs payment
        }
        break; // not a key problem (or no keys left): next provider
      }
    }
  }
  throw new Error(`${t('Nenhuma IA conseguiu responder.')}\n${errors.map((e) => `• ${e}`).join('\n')}`);
}

async function test(cfg, onModelFix, hooks = {}) {
  const t0 = Date.now();
  let fixedTo = null;
  const out = await run([{ ...cfg, enabled: true }], () => [
    { role: 'user', content: t('Responde apenas com a palavra: ok') },
  ], { ...hooks, onModelFix: (id, m) => { fixedTo = m; onModelFix?.(id, m); } });
  return { ok: true, ms: Date.now() - t0, provider: out.provider, sample: out.text.slice(0, 40), model: fixedTo };
}

/** Test every key of a provider separately: [{ index, ok, text }]. */
async function testKeys(cfg, onModelFix, hooks = {}) {
  const keys = keysOf(cfg);
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    try {
      const r = await test({ ...cfg, apiKeys: [keys[i]], apiKey: keys[i] }, onModelFix, hooks);
      out.push({ index: i, ok: true, ms: r.ms, model: r.model });
    } catch (err) {
      out.push({ index: i, ok: false, text: String(err.message).split('\n').slice(-1)[0].replace(/^•\s*/, '') });
    }
  }
  return out;
}

/** Load the local model in the background so the first answer doesn't wait 30–60 s. */
async function warmOllama(cfg) {
  const base = (cfg.baseUrl || PROVIDERS.ollama.baseUrl).replace(/\/$/, '');
  const model = await ollamaModel(base, cfg.model || PROVIDERS.ollama.defaultModel);
  await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, keep_alive: ollamaKeepAlive, options: { num_ctx: 8192 } }) });
  warmedModel = { base, model };
  return model;
}

/** Give the RAM back when LectureNote closes. */
async function unloadOllama() {
  if (!warmedModel) return;
  const { base, model } = warmedModel;
  await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, keep_alive: 0 }), signal: AbortSignal.timeout(2000) });
}

// ---------- prompts ----------
const fmt = (ms) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
};

function transcriptText(segments, annotations = [], { fromMs = 0 } = {}) {
  const notesBySeg = new Map();
  for (const a of annotations) {
    if (!a.segment_id) continue;
    const list = notesBySeg.get(a.segment_id) || [];
    if (a.kind === 'highlight') list.push(t('(o aluno destacou este momento)'));
    if (a.kind === 'comment' && a.text) list.push(t('(nota do aluno: {text})', { text: a.text }));
    notesBySeg.set(a.segment_id, list);
  }
  return segments
    .filter((s) => s.end_ms >= fromMs)
    .map((s) => {
      if (s.kind === 'image') return `[${fmt(s.start_ms)}] ${t('[slide/imagem anexada]')}`;
      const extra = notesBySeg.get(s.id)?.join(' ') || '';
      return `[${fmt(s.start_ms)}] ${s.speaker}: ${s.text}${s.highlighted ? ' ★' : ''}${extra ? ` ${extra}` : ''}`;
    })
    .join('\n');
}

/** Keep the head and the tail of a long transcript so both the opening and the latest minutes survive. */
function fit(text, maxChars) {
  if (text.length <= maxChars) return text;
  const head = Math.floor(maxChars * 0.3);
  const gap = `\n${t('[… parte do meio omitida por limite de contexto …]')}\n`;
  const tail = Math.max(0, maxChars - head - gap.length);
  return text.slice(0, head) + gap + (tail ? text.slice(-tail) : '');
}

function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error(t('A IA não devolveu JSON'));
  const obj = JSON.parse(text.slice(start, end + 1));
  const toMs = (s) => {
    const parts = String(s || '0').split(':').map(Number);
    return parts.reduce((acc, n) => acc * 60 + (Number.isFinite(n) ? n : 0), 0) * 1000;
  };
  return {
    title: String(obj.title || '').slice(0, 80),
    overview: String(obj.overview || ''),
    keywords: Array.isArray(obj.keywords) ? obj.keywords.map(String).slice(0, 12) : [],
    sections: Array.isArray(obj.sections) ? obj.sections.map((s) => ({
      title: String(s.title || t('Secção')),
      start_ms: toMs(s.start),
      bullets: Array.isArray(s.bullets) ? s.bullets.map(String) : [],
    })).sort((a, b) => a.start_ms - b.start_ms) : [],
    action_items: Array.isArray(obj.action_items) ? obj.action_items.map(String) : [],
  };
}

module.exports = {
  PROVIDERS, DEFAULT_PROVIDERS, providersInfo, run, test, warmOllama, unloadOllama, setOllamaKeepAlive, usable, keysOf, keyStatus, testKeys, transcriptText, fit, fmt, parseJson,
};
