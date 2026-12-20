import { COP_PERIODS, type BoilerFuel, type CopPeriod, type HeatPumpCardConfig } from '../config';
import type { HomeAssistant } from '../types';
import { parseStrict } from './read';

/** The units a boiler's fuel-use sensor may report, per fuel; the first is the fuel's usual unit. */
export const FUEL_UNITS: Record<BoilerFuel, readonly string[]> = { gas: ['m³', 'kWh'], oil: ['L'], pellet: ['kg'], electric: ['kWh'] };

/** The boiler's fuel used over a period, in the fuel's own unit, and what it cost at the boiler's price. */
export interface FuelUse {
  period: CopPeriod;
  /** Null when the sensor is unreadable, negative, or reports a unit this fuel can't use (never a wrong figure). */
  amount: number | null;
  unit: string;
  cost?: { value: number | null; currency: string };
}

/** A sensor's amount in one of the fuel's units (m3 → m³, l → L, Wh/MWh → kWh), or null for any other unit. */
function readAmount(hass: HomeAssistant, entityId: string, fuel: BoilerFuel): { amount: number | null; unit: string } {
  const units = FUEL_UNITS[fuel];
  const e = hass.states[entityId];
  const n = e ? parseStrict(e.state) : null;
  const raw = (e?.attributes.unit_of_measurement ?? '').trim();
  const [unit, factor] = raw === 'm3' ? ['m³', 1] : raw === 'l' ? ['L', 1] : raw === 'Wh' ? ['kWh', 0.001] : raw === 'MWh' ? ['kWh', 1000] : [raw, 1];
  if (n === null || n < 0 || !units.includes(unit)) return { amount: null, unit: units.includes(unit) ? unit : units[0] };
  return { amount: n * factor, unit };
}

/** One entry per period with a boiler fuel-use sensor (boiler and hybrid plants only), in COP_PERIODS order. */
export function readFuelUse(cfg: HeatPumpCardConfig, hass: HomeAssistant): FuelUse[] {
  if (cfg.source === 'heat_pump') return [];
  const fuel = cfg.boiler?.fuel ?? 'gas';
  const price = cfg.boiler?.price;
  const currency = cfg.boiler?.currency ?? cfg.efficiency.flat_rate?.currency;
  return COP_PERIODS.flatMap((period) => {
    const sensor = cfg.efficiency.periods[period]?.fuel;
    if (!sensor) return [];
    const { amount, unit } = readAmount(hass, sensor, fuel);
    const cost = price !== undefined && currency
      ? { value: amount === null ? null : amount * price, currency } : undefined;
    return [{ period, amount, unit, ...(cost ? { cost } : {}) }];
  });
}
