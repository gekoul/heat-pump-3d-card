import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { readFuelUse } from '../src/state/fuel';
import { makeHass } from './preset-hass';

type Raw = Record<string, unknown>;
const cfgOf = (fuel: string, boiler: Raw = {}, over: Raw = {}) => validateConfig({
  template: 'separated', source: 'boiler', boiler: { fuel, ...boiler },
  efficiency: { periods: { day: { fuel: 'sensor.boiler_fuel_today' } } }, ...over,
});
const used = (state: string, unit: string) => makeHass({ 'sensor.boiler_fuel_today': { state, unit } });

describe('boiler fuel use and cost', () => {
  it('pellet_kg_times_price_per_kg', () => {
    const [d] = readFuelUse(cfgOf('pellet', { price: 0.35, currency: 'EUR' }), used('12', 'kg'));
    expect(d).toMatchObject({ period: 'day', amount: 12, unit: 'kg' });
    expect(d.cost!.currency).toBe('EUR');
    expect(d.cost!.value).toBeCloseTo(4.2, 6);
  });

  it('wrong_unit_gives_no_amount_and_no_cost', () => {
    const [d] = readFuelUse(cfgOf('pellet', { price: 0.35, currency: 'EUR' }), used('12', 'kWh'));
    expect(d).toMatchObject({ amount: null, unit: 'kg', cost: { value: null, currency: 'EUR' } });
  });

  it('gas_accepts_m3_or_kwh', () => {
    expect(readFuelUse(cfgOf('gas'), used('3.5', 'm³'))[0]).toMatchObject({ amount: 3.5, unit: 'm³' });
    expect(readFuelUse(cfgOf('gas'), used('3.5', 'm3'))[0]).toMatchObject({ amount: 3.5, unit: 'm³' });
    expect(readFuelUse(cfgOf('gas'), used('35', 'kWh'))[0]).toMatchObject({ amount: 35, unit: 'kWh' });
    expect(readFuelUse(cfgOf('gas'), used('3500', 'Wh'))[0]).toMatchObject({ amount: 3.5, unit: 'kWh' });
    expect(readFuelUse(cfgOf('gas'), used('3', 'L'))[0]).toMatchObject({ amount: null, unit: 'm³' });
  });

  it('oil_litres_and_electric_kwh', () => {
    expect(readFuelUse(cfgOf('oil'), used('4.2', 'l'))[0]).toMatchObject({ amount: 4.2, unit: 'L' });
    expect(readFuelUse(cfgOf('electric'), used('18', 'kWh'))[0]).toMatchObject({ amount: 18, unit: 'kWh' });
    expect(readFuelUse(cfgOf('electric'), used('18', 'm³'))[0]).toMatchObject({ amount: null, unit: 'kWh' });
  });

  it('no_price_means_amount_only', () => {
    expect(readFuelUse(cfgOf('pellet', {}, { efficiency: { flat_rate: { price: 0.2, currency: 'EUR' }, periods: { day: { fuel: 'sensor.boiler_fuel_today' } } } }),
      used('12', 'kg'))[0]).not.toHaveProperty('cost');
  });

  it('no_currency_means_amount_only', () => {
    expect(readFuelUse(cfgOf('pellet', { price: 0.35 }), used('12', 'kg'))[0]).not.toHaveProperty('cost');
  });

  it('currency_falls_back_to_flat_rate', () => {
    const c = cfgOf('pellet', { price: 0.35 }, { efficiency: { flat_rate: { price: 0.2, currency: 'gbp' }, periods: { day: { fuel: 'sensor.boiler_fuel_today' } } } });
    expect(readFuelUse(c, used('12', 'kg'))[0].cost!.currency).toBe('GBP');
  });

  it('negative_or_unavailable_amount_gives_no_cost', () => {
    const c = cfgOf('pellet', { price: 0.35, currency: 'EUR' });
    expect(readFuelUse(c, used('-1', 'kg'))[0]).toMatchObject({ amount: null, cost: { value: null } });
    expect(readFuelUse(c, used('unavailable', 'kg'))[0]).toMatchObject({ amount: null, cost: { value: null } });
  });

  it('periods_in_order_and_only_with_a_fuel_sensor', () => {
    const c = validateConfig({ template: 'separated', source: 'hybrid', boiler: { fuel: 'oil' }, efficiency: { periods: {
      season: { fuel: 'sensor.s' }, day: { fuel: 'sensor.d' }, month: { heat: 'sensor.h' } } } });
    expect(readFuelUse(c, makeHass({ 'sensor.s': { state: '900', unit: 'L' }, 'sensor.d': { state: '5', unit: 'L' } })).map((u) => u.period))
      .toEqual(['day', 'season']);
  });

  it('heat_pump_source_has_no_fuel_use', () => {
    const c = validateConfig({ template: 'separated', efficiency: { periods: { day: { fuel: 'sensor.boiler_fuel_today' } } } });
    expect(readFuelUse(c, used('12', 'kg'))).toEqual([]);
  });

  it('derive_state_carries_fuel_use', () => {
    expect(deriveState(cfgOf('pellet'), used('12', 'kg')).efficiency!.fuel).toEqual([{ period: 'day', amount: 12, unit: 'kg' }]);
    expect(deriveState(validateConfig({ template: 'buffered' }), makeHass({})).efficiency!.fuel).toEqual([]);
  });
});
