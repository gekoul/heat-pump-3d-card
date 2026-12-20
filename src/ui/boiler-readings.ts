/** The boiler's fuel-specific readings and fuel use as display rows: only for mapped sensors, in the fuel's own units. */
import type { HeatPumpCardConfig } from '../config';
import type { PlantState } from '../state/derive';
import type { FuelUse } from '../state/fuel';
import { localeOf, t, type Lang } from '../i18n';
import { formatStat, formatTemp } from './format';

export interface BoilerRow { title: string; entity: string; value: string }

const money = (value: number, currency: string, lang: Lang) =>
  new Intl.NumberFormat(localeOf(lang), { style: 'currency', currency }).format(value);

/** "12 kg · €4.20"; just the amount without a price; "unavailable" when the amount can't be read. */
export function fuelUseText(u: FuelUse, lang: Lang): string {
  if (u.amount === null) return t(lang, 'common.unavailable');
  const amount = formatStat(u.amount, u.unit, null, lang);
  return u.cost?.value == null ? amount : `${amount} · ${money(u.cost.value, u.cost.currency, lang)}`;
}

/** Mapped burner/flue/status/level readings, then one fuel-use row per period. Empty without a boiler. */
export function boilerRows(cfg: HeatPumpCardConfig, s: PlantState, lang: Lang): BoilerRow[] {
  const b = s.boiler;
  if (!b) return [];
  const e = cfg.entities;
  const noData = t(lang, 'common.noData');
  const pct = (v: number | null) => formatStat(v, '%', null, lang);
  const rows: (BoilerRow | null)[] = [
    b.fuel !== 'electric' && e.boiler_modulation ? { title: t(lang, 'eq.modulation'), entity: e.boiler_modulation, value: pct(b.modulation) } : null,
    b.fuel !== 'electric' && e.boiler_flue_temp ? { title: t(lang, 'eq.flueTemp'), entity: e.boiler_flue_temp, value: formatTemp(b.flueTemp, lang) } : null,
    e.boiler_status ? { title: t(lang, 'eq.burnerStatus'), entity: e.boiler_status, value: b.status ?? noData } : null,
    b.fuel === 'pellet' && e.pellet_level ? { title: t(lang, 'eq.pelletLevel'), entity: e.pellet_level, value: pct(b.pelletLevel) } : null,
    b.fuel === 'oil' && e.oil_tank_level ? { title: t(lang, 'eq.oilTank'), entity: e.oil_tank_level,
      value: b.oilTank ? formatStat(b.oilTank.value, b.oilTank.unit, null, lang) : noData } : null,
    ...(s.efficiency?.fuel ?? []).map((u) => ({
      title: `${t(lang, `fuelUse.${b.fuel}`)} · ${t(lang, `period.${u.period}`)}`,
      entity: cfg.efficiency.periods[u.period]?.fuel ?? '',
      value: fuelUseText(u, lang),
    })),
  ];
  return rows.filter((r): r is BoilerRow => r !== null);
}
