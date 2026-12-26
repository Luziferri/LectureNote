import { t, locale } from './i18n.js';

// Turn provider rate-limit headers + our own daily count into honest, short text.

const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x.toLocaleString(locale()) : v;
};

function windowLabel(provider, key, kind) {
  if (/-day$/.test(key)) return 'day';
  if (/-minute$/.test(key)) return 'minute';
  if (/-hour$/.test(key)) return 'hour';
  if (provider === 'groq') return kind === 'requests' ? 'day' : 'minute';
  return '';
}

const WINDOW = { day: 'hoje', hour: 'por hora', minute: 'por minuto' };

/** [{ kind, remaining, limit, window }] from headers like remaining-requests-day / limit-requests-day. */
export function parseQuota(provider, headers = {}) {
  const out = [];
  for (const [k, v] of Object.entries(headers)) {
    const m = /^remaining-(requests|tokens)(-\w+)?$/.exec(k);
    if (!m) continue;
    const limit = headers[`limit-${m[1]}${m[2] || ''}`];
    out.push({ kind: m[1], remaining: Number(v), limit: limit != null ? Number(limit) : null, window: windowLabel(provider, k, m[1]) });
  }
  // requests first, daily windows first
  return out.sort((a, b) => (a.kind === b.kind ? (a.window === 'day' ? -1 : 1) : a.kind === 'requests' ? -1 : 1));
}

const ago = (at) => {
  const m = Math.round((Date.now() - at) / 60000);
  return m < 1 ? t('agora mesmo') : m < 60 ? t('há {n} min', { n: m }) : t('há {n} h', { n: Math.round(m / 60) });
};

/** { remaining: 'Restam 986/1000 pedidos hoje · …' | null, used: 'Usado hoje: 12 pedidos · ~18k tokens (estimativa)' | null, short } */
export function describeQuota(provider, state) {
  const q = state?.quota?.[provider];
  const u = state?.usage?.[provider];
  const parts = q ? parseQuota(provider, q.headers) : [];
  const part = (p) => [`${n(p.remaining)}${p.limit ? `/${n(p.limit)}` : ''}`, p.kind === 'requests' ? t('pedidos') : 'tokens', p.window && t(WINDOW[p.window])].filter(Boolean).join(' ');
  const remaining = parts.length
    ? t('Restam {parts} (atualizado {when})', { parts: parts.map(part).join(' · '), when: ago(q.at) })
    : null;
  const used = u ? t(u.requests === 1 ? 'Usado hoje: {n} pedido · ~{tokens} tokens (estimativa)' : 'Usado hoje: {n} pedidos · ~{tokens} tokens (estimativa)', { n: u.requests, tokens: n(u.tokens) }) : null;
  const req = parts.find((p) => p.kind === 'requests');
  const short = req ? t('{n} restam', { n: n(req.remaining) }) : u ? t('{n} hoje', { n: u.requests }) : '';
  const low = req && req.limit ? req.remaining / req.limit < 0.1 : false;
  return { remaining, used, short, low, known: parts.length > 0 };
}
