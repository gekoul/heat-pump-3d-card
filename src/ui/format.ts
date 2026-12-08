/** Display formatting. Missing values never show as NaN. */

export const formatTemp = (t: number | null): string => (t === null ? 'no data' : `${t.toFixed(1)} °C`);

export const formatPower = (kw: number | null): string =>
  kw === null ? '—' : kw < 0.1 ? `${Math.round(kw * 1000)} W` : `${kw.toFixed(2)} kW`;

export const formatHeat = (kw: number | null): string => (kw === null ? '—' : kw.toFixed(1));

/** Headline heat figure. Cooling shows its output as a positive number. Defrost keeps the raw transfer. Any other mode
 *  shows "Heat output" and never goes below 0: a negative reading there is a sensor or buffer artefact, so the raw value
 *  stays visible in the engineer view only. */
export function heatKpi(mode: string, kw: number | null): { kw: number | null; label: string } {
  if (mode === 'cooling') return { kw: kw === null ? null : Math.abs(kw), label: 'Cooling output' };
  if (mode === 'defrost') return { kw, label: 'Defrost heat transfer' };
  return { kw: kw === null ? null : Math.max(0, kw), label: 'Heat output' };
}

export const formatCop =(c: number | null): string => (c === null ? '—' : c.toFixed(2));

/** Statistics tile value: sensible decimals for the magnitude; text states pass through; missing → "no data". */
export function formatStat(value: number | null, unit: string, text: string | null = null): string {
  if (value === null) return text ?? 'no data';
  const a = Math.abs(value);
  const v = Number.isInteger(value) || a >= 100 ? value.toFixed(0) : a >= 10 ? value.toFixed(1) : value.toFixed(2);
  return unit ? `${v} ${unit}` : v;
}

export const MODE_LABEL: Record<string, string> = {
  heating: 'Space heating', cooling: 'Cooling', dhw: 'Charging hot water', defrost: 'Defrosting', auxiliary: 'Auxiliary heat', circulating: 'Circulating', idle: 'Idle', unknown: 'No data',
};
