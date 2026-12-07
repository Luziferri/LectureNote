// Turn provider rate-limit headers + our own daily count into honest, short text.

const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x.toLocaleString('pt-PT') : v;
};

function windowLabel(provider, key, kind) {
  if (/-day$/.test(key)) return 'hoje';
  if (/-minute$/.test(key)) return 'por minuto';
  if (/-hour$/.test(key)) return 'por hora';
  if (provider === 'groq') return kind === 'requests' ? 'hoje' : 'por minuto';
  return '';
}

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
  return out.sort((a, b) => (a.kind === b.kind ? (a.window === 'hoje' ? -1 : 1) : a.kind === 'requests' ? -1 : 1));
}

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'agora mesmo' : m < 60 ? `há ${m} min` : `há ${Math.round(m / 60)} h`;
};

/** { remaining: 'Restam 986/1000 pedidos hoje · …' | null, used: 'Hoje: 12 pedidos · ~18k tokens (estimativa)' | null, short } */
export function describeQuota(provider, state) {
  const q = state?.quota?.[provider];
  const u = state?.usage?.[provider];
  const parts = q ? parseQuota(provider, q.headers) : [];
  const remaining = parts.length
    ? `Restam ${parts.map((p) => `${n(p.remaining)}${p.limit ? `/${n(p.limit)}` : ''} ${p.kind === 'requests' ? 'pedidos' : 'tokens'}${p.window ? ` ${p.window}` : ''}`).join(' · ')} (atualizado ${ago(q.at)})`
    : null;
  const used = u ? `Usado hoje: ${u.requests} ${u.requests === 1 ? 'pedido' : 'pedidos'} · ~${n(u.tokens)} tokens (estimativa)` : null;
  const req = parts.find((p) => p.kind === 'requests');
  const short = req ? `${n(req.remaining)} restam` : u ? `${u.requests} hoje` : '';
  const low = req && req.limit ? req.remaining / req.limit < 0.1 : false;
  return { remaining, used, short, low, known: parts.length > 0 };
}
