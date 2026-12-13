/** Card languages: string lookup, language resolution and locale-aware number formatting. */
import { en, type TKey } from './en';
import { el } from './el';

export type { TKey } from './en';
export type Lang = 'en' | 'el';
export const LANGS: readonly Lang[] = ['en', 'el'];
export type LanguageSetting = 'auto' | Lang;
/** Per-browser quick-switch choice (the card's language button). */
export const LANGUAGE_KEY = 'heat-pump-3d-card.language';

const TABLES: Record<Lang, Record<TKey, string>> = { en, el };

export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'el';

/** The string for `key` in `lang` (English for an unknown language), with `{name}` placeholders filled from `vars`. */
export function t(lang: string, key: TKey, vars?: Record<string, string | number>): string {
  const table: Record<TKey, string> = TABLES[lang as Lang] ?? en;
  const text = table[key] ?? en[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : text;
}

/** Card language: the config override, else the quick-switch choice, else Home Assistant's language; Greek or English. */
export function resolveLanguage(opts: {
  config?: string | null;
  stored?: string | null;
  hass?: { language?: string; locale?: { language?: string } } | null;
}): Lang {
  if (isLang(opts.config)) return opts.config;
  if (isLang(opts.stored)) return opts.stored;
  const ha = opts.hass?.locale?.language ?? opts.hass?.language ?? '';
  return ha.toLowerCase().startsWith('el') ? 'el' : 'en';
}

export function readStoredLanguage(): Lang | null {
  try {
    const v = localStorage.getItem(LANGUAGE_KEY);
    return isLang(v) ? v : null;
  } catch { return null; }
}

export function storeLanguage(lang: Lang): void {
  try { localStorage.setItem(LANGUAGE_KEY, lang); } catch { /* storage may be blocked */ }
}

/** BCP 47 locale for Intl formatting. */
export const localeOf = (lang: string): string => (lang === 'el' ? 'el-GR' : 'en-US');

const formatters = new Map<string, Intl.NumberFormat>();
/** `n` with exactly `digits` decimals in the language's locale (Greek uses a decimal comma); no grouping, like toFixed. */
export function formatNumber(n: number, digits: number, lang: string = 'en'): string {
  const key = lang + digits;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(localeOf(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
    formatters.set(key, f);
  }
  return f.format(n);
}

const TILE_NAMES: ReadonlyMap<string, TKey> = new Map(
  (Object.keys(en) as TKey[]).filter((k) => k.startsWith('tile.')).map((k) => [en[k].toLowerCase(), k]),
);
/** A floor tile's name in `lang` when it is one of the well-known English names; any other name is kept as configured. */
export function tileName(name: string, lang: string): string {
  const key = TILE_NAMES.get(name.trim().toLowerCase());
  return key ? t(lang, key) : name;
}
