/** The boiler's fuel-specific readings and fuel use as display rows: only for mapped sensors, in the fuel's own units. */
import type { BoilerFuel, HeatPumpCardConfig, TemperatureUnit } from '../config';
import type { PlantState } from '../state/derive';
import type { FuelUse } from '../state/fuel';
import { localeOf, t, type Lang, type TKey } from '../i18n';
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

/** The boiler's own readings, in display order, with the fuels each applies to. */
const READINGS: { role: BoilerReading; key: TKey; fuels: readonly BoilerFuel[] }[] = [
  { role: 'boiler_modulation', key: 'eq.modulation', fuels: ['gas', 'oil', 'pellet'] },
  { role: 'boiler_flue_temp', key: 'eq.flueTemp', fuels: ['gas', 'oil', 'pellet'] },
  { role: 'boiler_status', key: 'eq.burnerStatus', fuels: ['gas', 'oil', 'pellet', 'electric'] },
  { role: 'pellet_level', key: 'eq.pelletLevel', fuels: ['pellet'] },
  { role: 'oil_tank_level', key: 'eq.oilTank', fuels: ['oil'] },
];
export type BoilerReading = 'boiler_modulation' | 'boiler_flue_temp' | 'boiler_status' | 'pellet_level' | 'oil_tank_level';

/** The readings the card shows for this boiler: mapped, and meaningful for its fuel (no hopper level on an oil boiler). */
export function boilerReadings(cfg: Pick<HeatPumpCardConfig, 'entities' | 'boiler'>): { role: BoilerReading; key: TKey; entity: string }[] {
  const fuel = cfg.boiler?.fuel ?? 'gas';
  return READINGS.filter((r) => r.fuels.includes(fuel) && cfg.entities[r.role])
    .map((r) => ({ role: r.role, key: r.key, entity: cfg.entities[r.role]! }));
}

/** One reading's display text ("no data" when it can't be read). */
export function boilerReadingText(role: BoilerReading, b: NonNullable<PlantState['boiler']>, lang: Lang, unit: TemperatureUnit = 'C'): string {
  const noData = t(lang, 'common.noData');
  const pct = (v: number | null) => formatStat(v, '%', null, lang);
  switch (role) {
    case 'boiler_modulation': return pct(b.modulation);
    case 'boiler_flue_temp': return formatTemp(b.flueTemp, lang, unit);
    case 'boiler_status': return b.status ?? noData;
    case 'pellet_level': return pct(b.pelletLevel);
    case 'oil_tank_level': return b.oilTank ? formatStat(b.oilTank.value, b.oilTank.unit, null, lang) : noData;
  }
}

/** Mapped burner/flue/status/level readings, then one fuel-use row per period. Empty without a boiler. */
export function boilerRows(cfg: HeatPumpCardConfig, s: PlantState, lang: Lang): BoilerRow[] {
  const b = s.boiler;
  if (!b) return [];
  const rows: (BoilerRow | null)[] = [
    ...boilerReadings({ entities: cfg.entities, boiler: { ...cfg.boiler, fuel: b.fuel } })
      .map((r) => ({ title: t(lang, r.key), entity: r.entity, value: boilerReadingText(r.role, b, lang, cfg.temperature_unit) })),
    ...(s.efficiency?.fuel ?? []).map((u) => ({
      title: `${t(lang, `fuelUse.${b.fuel}`)} · ${t(lang, `period.${u.period}`)}`,
      entity: cfg.efficiency.periods[u.period]?.fuel ?? '',
      value: fuelUseText(u, lang),
    })),
  ];
  return rows.filter((r): r is BoilerRow => r !== null);
}
