import { COP_PERIODS, type CopPeriod, type Fuel, type HeatPumpCardConfig } from '../config';
import type { HomeAssistant } from '../types';
import { readNumber, readStat } from './read';
import { t, type Lang } from '../i18n';

export interface PeriodCop {
  period: CopPeriod;
  cop: number | null;
  heatKwh: number | null;
  electricityKwh: number | null;
  cost?: { value: number | null; currency: string; estimated: boolean };
  /** Compared with a gas or oil boiler making the same heat; negative when the heat pump cost more. */
  savings?: Savings;
  detail: string;
}

/** Three-letter energy units that are not currencies: an energy sensor picked as the cost sensor gives no cost. */
const ENERGY_UNITS: ReadonlySet<string> = new Set(['KWH', 'MWH', 'GWH']);

/** Heating oil: about 10 kWh per litre (the editor says so beside the price). */
export const OIL_KWH_PER_LITRE = 10;
/** Wood pellets: about 4.8 kWh per kg. */
export const PELLET_KWH_PER_KG = 4.8;
export interface Savings { value: number; currency: string; estimated: boolean; fuel: Fuel }

/** heat ÷ boiler efficiency × fuel price − the heat pump's cost; null without a price, a heat figure or a known cost. */
export function savingsFor(reading: Pick<PeriodCop, 'heatKwh' | 'cost'>, compare: HeatPumpCardConfig['efficiency']['compare']): Savings | null {
  const cost = reading.cost;
  if (!compare || reading.heatKwh === null || reading.heatKwh < 0 || !cost || cost.value === null || !Number.isFinite(cost.value)) return null;
  const perKwh = compare.fuel === 'oil' ? compare.price / OIL_KWH_PER_LITRE
    : compare.fuel === 'pellet' ? compare.price / PELLET_KWH_PER_KG : compare.price;
  const value = reading.heatKwh / compare.efficiency * perKwh - cost.value;
  // Period heat always comes from a meter, so the cost is the only input that can be an estimate.
  return Number.isFinite(value) ? { value, currency: cost.currency, estimated: cost.estimated, fuel: compare.fuel } : null;
}

export function readPeriodCop(cfg: HeatPumpCardConfig['efficiency'], hass: HomeAssistant, lang: Lang = 'en'): PeriodCop[] {
  return COP_PERIODS.flatMap((period) => {
    const pair = cfg.periods[period];
    if (!pair) return [];
    const heatKwh = readNumber(hass, pair.heat, 'energy_kwh');
    const electricityKwh = readNumber(hass, pair.electricity, 'energy_kwh');
    const heat = pair.heat ? hass.states[pair.heat] : undefined;
    const electricity = pair.electricity ? hass.states[pair.electricity] : undefined;
    const costSensor = pair.cost ? readStat(hass, pair.cost) : undefined;
    const costEntity = pair.cost ? hass.states[pair.cost] : undefined;
    const sensorCurrency = costSensor?.unit.toUpperCase() ?? '';
    const rate = cfg.flat_rate;
    const estimatedCost = rate && electricityKwh !== null && electricityKwh >= 0
      && electricity?.attributes.status !== 'paused' ? rate.price * electricityKwh : NaN;
    const cost = costSensor
      ? { value: /^[A-Z]{3}$/.test(sensorCurrency) && !ENERGY_UNITS.has(sensorCurrency) && costEntity?.attributes.status !== 'paused'
        ? costSensor.value : null, currency: sensorCurrency, estimated: false }
      : rate && pair.electricity
        ? { value: Number.isFinite(estimatedCost) ? estimatedCost : null, currency: rate.currency, estimated: true }
        : undefined;
    const heatReset = Date.parse(String(heat?.attributes.last_reset ?? ''));
    const electricityReset = Date.parse(String(electricity?.attributes.last_reset ?? ''));
    const verifiedReset = Number.isFinite(heatReset) && Number.isFinite(electricityReset);
    // Utility Meters can record the same scheduled reset a few milliseconds apart.
    const matchingReset = Math.abs(heatReset - electricityReset) < 1000;
    let detail: string;
    let cop: number | null = null;
    if (!pair.heat || !pair.electricity) detail = t(lang, 'effd.selectBoth');
    else if (pair.heat === pair.electricity) detail = t(lang, 'effd.separate');
    else if (heatKwh === null || electricityKwh === null) detail = t(lang, 'effd.unavailable');
    else if (heat?.attributes.status === 'paused' || electricity?.attributes.status === 'paused') detail = t(lang, 'effd.paused');
    else if (verifiedReset && !matchingReset) detail = t(lang, 'effd.resetMismatch');
    else if (heatKwh < 0 || electricityKwh <= 0) detail = t(lang, 'effd.needsPositive');
    else {
      const ratio = heatKwh / electricityKwh;
      if (Number.isFinite(ratio)) cop = ratio;
      detail = cop === null ? t(lang, 'effd.outOfRange') : verifiedReset ? t(lang, 'effd.matching') : t(lang, 'effd.configured');
    }
    // Savings only from readings that passed every COP check (not paused, separate meters, matching resets).
    const savings = cop === null ? null : savingsFor({ heatKwh, cost }, cfg.compare);
    return [{ period, cop, heatKwh, electricityKwh, detail, ...(cost ? { cost } : {}), ...(savings ? { savings } : {}) }];
  });
}
