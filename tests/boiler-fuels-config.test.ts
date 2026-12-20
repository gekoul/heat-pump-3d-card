import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { checkSetup, relevantRoles } from '../src/state/check';
import { readNumber } from '../src/state/read';
import type { HomeAssistant } from '../src/types';

const hassWith = (states: Record<string, { state: string; unit?: string }>) => ({
  states: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, {
    entity_id: id, state: s.state, attributes: s.unit === undefined ? {} : { unit_of_measurement: s.unit },
  }])),
}) as unknown as HomeAssistant;

describe('boiler fuel config', () => {
  it('config_without_boiler_block_is_gas', () => {
    expect(validateConfig({ template: 'separated', source: 'boiler' }).boiler).toEqual({ fuel: 'gas' });
    expect(validateConfig({ template: 'buffered' }).boiler).toEqual({ fuel: 'gas' });
  });

  it('boiler_fuel_price_currency_validate', () => {
    const c = validateConfig({ template: 'separated', source: 'boiler', boiler: { fuel: 'pellet', price: 0.35, currency: 'eur' } });
    expect(c.boiler).toEqual({ fuel: 'pellet', price: 0.35, currency: 'EUR' });
    expect(validateConfig({ template: 'separated', boiler: { fuel: 'coal', price: -1, currency: 'euro' } }).boiler).toEqual({ fuel: 'gas' });
    expect(validateConfig({ template: 'separated', boiler: { fuel: 'oil', price: 0 } }).boiler).toEqual({ fuel: 'oil' });
  });

  it('period_with_only_a_fuel_sensor_is_kept', () => {
    const c = validateConfig({ template: 'separated', efficiency: { periods: { day: { fuel: 'sensor.boiler_pellets_today' } } } });
    expect(c.efficiency.periods.day).toEqual({ heat: undefined, electricity: undefined, fuel: 'sensor.boiler_pellets_today' });
    expect(validateConfig({ template: 'separated', efficiency: { periods: { day: { heat: 'sensor.h' } } } }).efficiency.periods.day)
      .not.toHaveProperty('fuel');
  });

  it('compare_accepts_pellet_with_085_default', () => {
    expect(validateConfig({ template: 'buffered', efficiency: { compare: { fuel: 'pellet', price: 0.35 } } }).efficiency.compare)
      .toEqual({ fuel: 'pellet', price: 0.35, efficiency: 0.85 });
    expect(validateConfig({ template: 'buffered', efficiency: { compare: { fuel: 'electric', price: 0.2 } } }).efficiency.compare!.fuel).toBe('gas');
  });

  it('fuel_specific_roles_follow_the_fuel', () => {
    const roles = (fuel: string) => relevantRoles(validateConfig({ template: 'separated', source: 'boiler', boiler: { fuel } }));
    expect(roles('pellet')).toEqual(expect.arrayContaining(['pellet_level', 'boiler_modulation', 'boiler_flue_temp', 'boiler_status']));
    expect(roles('pellet')).not.toContain('oil_tank_level');
    expect(roles('oil')).toContain('oil_tank_level');
    expect(roles('oil')).not.toContain('pellet_level');
    expect(roles('gas')).not.toContain('pellet_level');
    expect(roles('electric')).not.toContain('boiler_flue_temp');
    expect(roles('electric')).not.toContain('boiler_modulation');
    expect(roles('electric')).toContain('boiler_status');
    expect(relevantRoles(validateConfig({ template: 'separated' }))).not.toContain('boiler_status');
  });

  it('new_roles_are_kept_in_entities', () => {
    const e = validateConfig({ template: 'separated', source: 'boiler', entities: {
      boiler_modulation: 'sensor.boiler_modulation', boiler_flue_temp: 'sensor.boiler_flue', boiler_status: 'sensor.boiler_status',
      pellet_level: 'sensor.boiler_hopper', oil_tank_level: 'sensor.boiler_tank',
    } }).entities;
    expect(Object.keys(e)).toEqual(['boiler_modulation', 'boiler_flue_temp', 'boiler_status', 'pellet_level', 'oil_tank_level']);
  });

  it('percent_reads_percent_or_bare_numbers_only', () => {
    const hass = hassWith({ 'sensor.a': { state: '55', unit: '%' }, 'sensor.b': { state: '55' }, 'sensor.c': { state: '55', unit: 'kWh' } });
    expect(readNumber(hass, 'sensor.a', 'percent')).toBe(55);
    expect(readNumber(hass, 'sensor.b', 'percent')).toBe(55);
    expect(readNumber(hass, 'sensor.c', 'percent')).toBeNull();
  });

  it('oil_tank_check_accepts_percent_or_litres', () => {
    const cfg = validateConfig({ template: 'separated', source: 'boiler', boiler: { fuel: 'oil' }, entities: { oil_tank_level: 'sensor.boiler_tank' } });
    const row = (unit: string) => checkSetup(hassWith({ 'sensor.boiler_tank': { state: '800', unit } }), cfg, 'en')
      .find((r) => r.role === 'oil_tank_level')!.status;
    expect(row('L')).toBe('ok');
    expect(row('%')).toBe('ok');
    expect(row('l')).toBe('ok');
    expect(row('gal')).toBe('wrong_unit');
  });
});
