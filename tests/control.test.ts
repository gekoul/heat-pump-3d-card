import { describe, it, expect } from 'vitest';
import { readControl } from '../src/state/control';
import type { HomeAssistant } from '../src/types';

const h = (id: string, state: string, attributes: Record<string, unknown> = {}, f = false): HomeAssistant =>
  ({ states: { [id]: { entity_id: id, state, attributes } }, ...(f ? { config: { unit_system: { temperature: '°F' } } } : {}) });

describe('readControl', () => {
  it('climate_heating_reads_demand_fan_and_room_temp', () => {
    const r = readControl(h('climate.k', 'heat', { hvac_action: 'heating', fan_mode: 'low', current_temperature: 20.5 }), 'climate.k');
    expect(r).toMatchObject({ demand: true, temp: 20.5 });
    expect(r.fan).toBeCloseTo(1 / 3);
  });
  it('climate_idle_is_no_demand_fan_stopped', () => {
    expect(readControl(h('climate.k', 'heat', { hvac_action: 'idle', fan_mode: 'high' }), 'climate.k')).toMatchObject({ demand: false, fan: 0 });
  });
  it('climate_fan_only_runs_fan', () => {
    expect(readControl(h('climate.k', 'fan_only', { hvac_action: 'fan', fan_mode: 'high' }), 'climate.k')).toMatchObject({ demand: true, fan: 1 });
  });
  it('climate_without_hvac_action', () => {
    expect(readControl(h('climate.k', 'off'), 'climate.k').demand).toBe(false);
    expect(readControl(h('climate.k', 'heat'), 'climate.k').demand).toBeNull();
  });
  it('climate_temp_fahrenheit_converted', () => {
    expect(readControl(h('climate.k', 'heat', { current_temperature: 68 }, true), 'climate.k').temp).toBeCloseTo(20);
  });
  it('fan_percentage_sets_level', () => {
    expect(readControl(h('fan.f', 'on', { percentage: 60 }), 'fan.f')).toMatchObject({ demand: true, fan: 0.6 });
    expect(readControl(h('fan.f', 'on'), 'fan.f').fan).toBeCloseTo(2 / 3);
    expect(readControl(h('fan.f', 'off', { percentage: 60 }), 'fan.f').fan).toBe(0);
  });
  it('fan_on_zero_percent_is_stopped', () => {
    expect(readControl(h('fan.f', 'on', { percentage: 0 }), 'fan.f').fan).toBe(0);
  });
  it('switch_and_numeric_sensor', () => {
    expect(readControl(h('switch.s', 'on'), 'switch.s')).toMatchObject({ demand: true });
    expect(readControl(h('sensor.p', '45'), 'sensor.p')).toMatchObject({ demand: true, fan: 0.45 });
    expect(readControl(h('sensor.p', '0'), 'sensor.p')).toMatchObject({ demand: false, fan: 0 });
  });
  it('unavailable_control_is_null', () => {
    expect(readControl(h('climate.k', 'unavailable'), 'climate.k')).toMatchObject({ demand: null, fan: null, temp: null });
    expect(readControl(h('fan.f', 'unavailable'), 'fan.f')).toMatchObject({ demand: null, fan: null });
    expect(readControl(h('x.y', 'on'), undefined)).toMatchObject({ demand: null, fan: null, temp: null });
  });
});
