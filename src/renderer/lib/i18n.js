import en from './en.js';

// The Portuguese source text is the key, so a missing translation falls back to
// readable Portuguese instead of a code. Module-level constants are defined
// before the language is known: translate them where they are rendered.
let lang = 'pt';

export const getLang = () => lang;
export const setLang = (next) => { lang = next === 'en' ? 'en' : 'pt'; };

export function t(key, vars) {
  const text = lang === 'en' ? (en[key] ?? key) : key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : text;
}

/** Locale for dates and numbers. English follows the system's own variant. */
export function locale() {
  if (lang === 'pt') return 'pt-PT';
  const own = (globalThis.navigator?.languages || []).find((l) => /^en-/i.test(l));
  return own || 'en-GB';
}
