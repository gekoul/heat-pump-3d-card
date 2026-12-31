/** Display formatting. Missing values never show as NaN. Decimals follow the card language's locale. */
import { formatNumber, t, type Lang } from '../i18n';
import type { TemperatureUnit } from '../config';

/** State and thresholds stay in Celsius. Only absolute readings take the Fahrenheit offset. */
export const displayTemp = (c: number, unit: TemperatureUnit) => unit === 'F' ? c * 1.8 + 32 : c;

export const formatTemp = (v: number | null, lang: Lang = 'en', unit: TemperatureUnit = 'C'): string =>
  v === null ? t(lang, 'common.noData') : `${formatNumber(displayTemp(v, unit), 1, lang)} °${unit}`;

export const formatDelta = (dt: number, lang: Lang, unit: TemperatureUnit, metric: 'K' | '°C' = 'K'): string =>
  unit === 'F' ? `${formatNumber(dt * 1.8, 1, lang)} °F` : `${formatNumber(dt, 1, lang)} ${metric}`;

export const formatPower = (kw: number | null, lang: Lang = 'en'): string =>
  kw === null ? '—' : kw < 0.1 ? `${Math.round(kw * 1000)} W` : `${formatNumber(kw, 2, lang)} kW`;

export const formatHeat = (kw: number | null, lang: Lang = 'en'): string => (kw === null ? '—' : formatNumber(kw, 1, lang));

/** Headline heat figure. Cooling shows its output as a positive number. Defrost keeps the raw transfer. Any other mode
 *  shows "Heat output" and never goes below 0: a negative reading there is a sensor or buffer artefact, so the raw value
 *  stays visible in the engineer view only. */
export function heatKpi(mode: string, kw: number | null, lang: Lang = 'en'): { kw: number | null; label: string } {
  if (mode === 'cooling') return { kw: kw === null ? null : Math.abs(kw), label: t(lang, 'kpi.cooling') };
  if (mode === 'defrost') return { kw, label: t(lang, 'kpi.defrost') };
  return { kw: kw === null ? null : Math.max(0, kw), label: t(lang, 'kpi.heat') };
}

export const formatCop = (c: number | null, lang: Lang = 'en'): string => (c === null ? '—' : formatNumber(c, 2, lang));

/** Statistics tile value: sensible decimals for the magnitude; text states pass through; missing → "no data". */
export function formatStat(value: number | null, unit: string, text: string | null = null, lang: Lang = 'en'): string {
  if (value === null) return text ?? t(lang, 'common.noData');
  const a = Math.abs(value);
  const v = formatNumber(value, Number.isInteger(value) || a >= 100 ? 0 : a >= 10 ? 1 : 2, lang);
  return unit ? `${v} ${unit}` : v;
}

const MODES = ['heating', 'cooling', 'dhw', 'defrost', 'auxiliary', 'circulating', 'idle', 'unknown'] as const;
type ModeName = typeof MODES[number];
const isMode = (m: string): m is ModeName => (MODES as readonly string[]).includes(m);

/** Mode pill / status text. */
export const modeLabel = (mode: string, lang: Lang = 'en'): string => (isMode(mode) ? t(lang, `mode.${mode}`) : mode);
/** Upper-case status for the hydro unit's display. */
export const screenLabel = (mode: string, lang: Lang = 'en'): string => (isMode(mode) ? t(lang, `screen.${mode}`) : mode.toUpperCase());
