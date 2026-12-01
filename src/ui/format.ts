/** Display formatting. Missing values never show as NaN. */

export const formatTemp = (t: number | null): string => (t === null ? 'no data' : `${t.toFixed(1)} °C`);

export const formatPower = (kw: number | null): string =>
  kw === null ? '—' : kw < 0.1 ? `${Math.round(kw * 1000)} W` : `${kw.toFixed(2)} kW`;

export const formatHeat = (kw: number | null): string => (kw === null ? '—' : kw.toFixed(1));

export const formatCop = (c: number | null): string => (c === null ? '—' : c.toFixed(2));

export const MODE_LABEL: Record<string, string> = {
  heating: 'Space heating', cooling: 'Cooling', dhw: 'Hot water', circulating: 'Circulating', idle: 'Idle', unknown: 'No data',
};
