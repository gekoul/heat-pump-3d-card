/** Display formatting. Missing values never show as NaN. */

export const formatTemp = (t: number | null): string => (t === null ? 'no data' : `${t.toFixed(1)} °C`);

export const formatPower = (kw: number | null): string =>
  kw === null ? '—' : kw < 0.1 ? `${Math.round(kw * 1000)} W` : `${kw.toFixed(2)} kW`;

export const formatHeat = (kw: number | null): string => (kw === null ? '—' : kw.toFixed(1));

export const formatCop = (c: number | null): string => (c === null ? '—' : c.toFixed(2));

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
