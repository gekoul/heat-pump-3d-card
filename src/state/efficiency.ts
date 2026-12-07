import { COP_PERIODS, type CopPeriod, type HeatPumpCardConfig } from '../config';
import type { HomeAssistant } from '../types';
import { readNumber, readStat } from './read';

export interface PeriodCop {
  period: CopPeriod;
  cop: number | null;
  heatKwh: number | null;
  electricityKwh: number | null;
  cost?: { value: number | null; currency: string; estimated: boolean };
  detail: string;
}

export function readPeriodCop(cfg: HeatPumpCardConfig['efficiency'], hass: HomeAssistant): PeriodCop[] {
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
      ? { value: /^[A-Z]{3}$/.test(sensorCurrency) && costEntity?.attributes.status !== 'paused'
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
    if (!pair.heat || !pair.electricity) detail = 'Select both energy counters';
    else if (pair.heat === pair.electricity) detail = 'Use separate heat and electricity counters';
    else if (heatKwh === null || electricityKwh === null) detail = 'A reading is unavailable or has incompatible energy units';
    else if (heat?.attributes.status === 'paused' || electricity?.attributes.status === 'paused') detail = 'A meter is paused';
    else if (verifiedReset && !matchingReset) detail = 'Meters started their periods at different times';
    else if (heatKwh < 0 || electricityKwh <= 0) detail = 'Needs nonnegative heating energy and positive electricity';
    else {
      const ratio = heatKwh / electricityKwh;
      if (Number.isFinite(ratio)) cop = ratio;
      detail = cop === null ? 'Ratio out of range' : verifiedReset ? 'Matching meter reset times' : 'Period timing supplied by configuration';
    }
    return [{ period, cop, heatKwh, electricityKwh, detail, ...(cost ? { cost } : {}) }];
  });
}
