import { describe, expect, it } from 'vitest';
import { validateConfig, type BoilerFuel } from '../src/config';
import { deriveState } from '../src/state/derive';
import { makeHass, type Ent } from './preset-hass';

const boilerState = (fuel: BoilerFuel, entities: Record<string, string>, states: Record<string, Ent>) =>
  deriveState(validateConfig({ template: 'separated', source: 'boiler', boiler: { fuel }, entities }), makeHass(states)).boiler!;

describe('boiler fuel readings', () => {
  it('heat_pump_plant_has_no_boiler_state', () => {
    expect(deriveState(validateConfig({ template: 'separated' }), makeHass({})).boiler).toBeUndefined();
  });

  it('fuel_is_carried_into_the_state', () => {
    expect(boilerState('pellet', {}, {}).fuel).toBe('pellet');
    expect(deriveState(validateConfig({ template: 'separated', source: 'hybrid' }), makeHass({})).boiler!.fuel).toBe('gas');
  });

  it('burner_on_falls_back_to_the_pump', () => {
    expect(boilerState('oil', { boiler_pump: 'binary_sensor.boiler_pump' }, { 'binary_sensor.boiler_pump': { state: 'on' } }).burnerOn).toBe(true);
    // running wins over the pump when both are mapped
    expect(boilerState('oil', { boiler_running: 'binary_sensor.boiler_burner', boiler_pump: 'binary_sensor.boiler_pump' },
      { 'binary_sensor.boiler_burner': { state: 'off' }, 'binary_sensor.boiler_pump': { state: 'on' } }).burnerOn).toBe(false);
  });

  it('no_running_or_pump_means_unknown_burner', () => {
    expect(boilerState('oil', {}, {}).burnerOn).toBeNull();
    expect(boilerState('oil', { boiler_running: 'binary_sensor.boiler_burner' }, { 'binary_sensor.boiler_burner': { state: 'unavailable' } }).burnerOn).toBeNull();
  });

  it('pellet_level_only_on_pellet_fuel', () => {
    const ents = { pellet_level: 'sensor.boiler_hopper' };
    const states = { 'sensor.boiler_hopper': { state: '62', unit: '%' } };
    expect(boilerState('pellet', ents, states).pelletLevel).toBe(62);
    expect(boilerState('oil', ents, states).pelletLevel).toBeNull();
  });

  it('oil_tank_reads_percent_or_litres', () => {
    const tank = (unit: string, fuel: BoilerFuel = 'oil') => boilerState(fuel, { oil_tank_level: 'sensor.boiler_tank' },
      { 'sensor.boiler_tank': { state: '800', unit } }).oilTank;
    expect(tank('L')).toEqual({ value: 800, unit: 'L' });
    expect(tank('%')).toEqual({ value: 800, unit: '%' });
    expect(tank('gal')).toBeNull();
    expect(tank('L', 'pellet')).toBeNull();
  });

  it('modulation_is_clamped', () => {
    const mod = (state: string, fuel: BoilerFuel = 'pellet') => boilerState(fuel, { boiler_modulation: 'sensor.boiler_modulation' },
      { 'sensor.boiler_modulation': { state, unit: '%' } }).modulation;
    expect(mod('120')).toBe(100);
    expect(mod('-5')).toBe(0);
    expect(mod('45')).toBe(45);
    expect(mod('45', 'electric')).toBeNull();
  });

  it('flue_temperature_reads_in_celsius_except_electric', () => {
    const flue = (fuel: BoilerFuel) => boilerState(fuel, { boiler_flue_temp: 'sensor.boiler_flue' },
      { 'sensor.boiler_flue': { state: '140', unit: '°C' } }).flueTemp;
    expect(flue('oil')).toBe(140);
    expect(flue('electric')).toBeNull();
  });

  it('status_text_shown_as_is', () => {
    const status = (state: string) => boilerState('pellet', { boiler_status: 'sensor.boiler_status' },
      { 'sensor.boiler_status': { state } }).status;
    expect(status('Ignition')).toBe('Ignition');
    expect(status('unavailable')).toBeNull();
  });
});
