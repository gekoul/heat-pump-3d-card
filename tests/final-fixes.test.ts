import { describe, it, expect, vi, afterEach } from 'vitest';
import { validateConfig, type ZoneConfig } from '../src/config';
import { deriveState, type ZoneState } from '../src/state/derive';
import { readControl } from '../src/state/control';
import { addZone, zonesOf } from '../src/editor/schema';
import { zoneChipText, zoneChipActive } from '../src/ui/zone-chip';
import type { HomeAssistant } from '../src/types';

type Raw = Record<string, any>;
const E = {
  power: 'sensor.hp_power', flow_temp: 'sensor.flow', return_temp: 'sensor.ret',
  duty: 'sensor.duty', secondary_pump_power: 'sensor.sec_pump',
};
const P = 'sensor.direct_pump';
const W = { unit_of_measurement: 'W' };
function hass(states: [string, string, Record<string, unknown>?][]): HomeAssistant {
  const out: HomeAssistant['states'] = {};
  for (const [id, state, attributes] of states) out[id] = { entity_id: id, state, attributes: attributes ?? {} };
  return { states: out };
}
const running: [string, string, Record<string, unknown>?][] = [
  [E.power, '1620', W], [E.flow_temp, '34', { unit_of_measurement: '°C' }], [E.return_temp, '30', { unit_of_measurement: '°C' }],
  [E.duty, 'Heating'], [E.secondary_pump_power, '36', W], [P, '35', W],
];
const coil = (zone: Raw) => validateConfig({
  template: 'buffered', secondary_pump: true, entities: E,
  zones: [{ name: 'K', type: 'fan_coil', circuit: 'direct', ...zone }],
  circuits: { direct: { pump: P, running_above: 20 } },
});

afterEach(() => vi.restoreAllMocks());

describe('1. truthful valveless fan-coil labels', () => {
  it('control_unavailable_with_pump_running_is_no_data_but_pipes_flow', () => {
    const s = deriveState(coil({ control: 'climate.k' }), hass([...running, ['climate.k', 'unavailable']]));
    expect(s.zones[0].flowing).toBe(true);
    expect(s.zones[0].label).toBe('no data');
  });
  it('idle_thermostat_fan_zero_is_not_heating', () => {
    const s = deriveState(coil({ control: 'climate.k' }), hass([...running, ['climate.k', 'heat', { hvac_action: 'idle' }]]));
    expect(s.zones[0].fan).toBe(0);
    expect(s.zones[0].flowing).toBe(true);
    expect(s.zones[0].label).toBe('off');
  });
  it('fan_running_with_flow_is_heating', () => {
    const s = deriveState(coil({ control: 'fan.f' }), hass([...running, ['fan.f', 'on', { percentage: 50 }]]));
    expect(s.zones[0].label).toBe('estimated flow');
  });
  it('fan_coil_chip_inactive_when_fan_idle_even_if_water_moves', () => {
    const z: ZoneState = { name: 'K', type: 'fan_coil', circuit: 'direct', demand: false, flowing: true, fan: 0, temp: null, label: 'off' };
    expect(zoneChipActive(z)).toBe(false);
    expect(zoneChipActive({ ...z, fan: null })).toBe(false);
    expect(zoneChipActive({ ...z, fan: 0.5 })).toBe(true);
    expect(zoneChipActive({ ...z, type: 'underfloor', fan: null })).toBe(true);
    expect(zoneChipActive(undefined)).toBe(false);
  });
});

describe('2. per-zone chip text', () => {
  const zs = (over: Partial<ZoneState> = {}): ZoneState =>
    ({ name: 'K', type: 'radiator', circuit: 'mixed', demand: true, flowing: true, fan: null, temp: 21.4, label: 'heating', ...over });
  it('climate_control_without_temperature_shows_temperature', () => {
    const c: ZoneConfig = { name: 'K', type: 'radiator', circuit: 'direct', control: 'climate.k' };
    expect(zoneChipText(c, zs())).toBe('21.4 °C');
  });
  it('valve_only_shows_label', () => {
    const c: ZoneConfig = { name: 'K', type: 'underfloor', circuit: 'mixed', control: 'binary_sensor.v' };
    expect(zoneChipText(c, zs())).toBe('heating');
  });
  it('temperature_entity_shows_temperature', () => {
    const c: ZoneConfig = { name: 'K', type: 'underfloor', circuit: 'mixed', control: 'binary_sensor.v', temperature: 'sensor.t' };
    expect(zoneChipText(c, zs({ temp: null }))).toBe('no data');
    expect(zoneChipText(c, zs())).toBe('21.4 °C');
  });
  it('missing_state_is_off', () => {
    expect(zoneChipText({ name: 'K', type: 'underfloor', circuit: 'mixed' }, undefined)).toBe('off');
  });
});

describe('3. v0.1.0 sensor.* zone entities', () => {
  it('sensor_open_reads_as_demand', () => {
    expect(readControl(hass([['sensor.v', 'open']]), 'sensor.v')).toMatchObject({ demand: true, fan: 2 / 3 });
    expect(readControl(hass([['sensor.v', 'closed']]), 'sensor.v')).toMatchObject({ demand: false, fan: 0 });
    expect(readControl(hass([['sensor.v', 'banana']]), 'sensor.v').demand).toBeNull();
    expect(readControl(hass([['sensor.v', '40']]), 'sensor.v')).toMatchObject({ demand: true, fan: 0.4 });
  });
  it('legacy_sensor_zone_open_flows_on_mixed_circuit', () => {
    const c = validateConfig({
      template: 'buffered', secondary_pump: true, entities: { ...E, zones: ['sensor.attic_valve'] },
      emitters: { underfloor: ['Attic'] },
    });
    expect(c.zones[0]).toMatchObject({ type: 'underfloor', circuit: 'mixed', control: 'sensor.attic_valve' });
    const s = deriveState(c, hass([...running, ['sensor.attic_valve', 'open']]));
    expect(s.zones[0].flowing).toBe(true);
    expect(s.zones[0].label).toBe('estimated flow');
  });
});

describe('4. legacy 8 underfloor + fan coils', () => {
  const legacy = (nUfh: number, coils: string[]): Raw => ({
    template: 'buffered',
    emitters: { underfloor: Array.from({ length: nUfh }, (_, i) => `U${i}`), fan_coils: coils },
    entities: { zones: Array(nUfh).fill('binary_sensor.x') },
  });
  it('truncates_fan_coils_with_one_warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const c = validateConfig(legacy(7, ['A', 'B', 'C']));
    expect(c.zones).toHaveLength(8);
    expect(c.zones.map((z) => z.name)).toEqual(['U0', 'U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'A']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('2 fan coil');
    expect(zonesOf(legacy(7, ['A', 'B', 'C']))).toHaveLength(8);
  });
  it('more_than_8_underfloor_still_throws', () => {
    expect(() => validateConfig(legacy(9, []))).toThrow(/at most 8 zones \(got 9\)/);
  });
  it('new_shape_over_cap_still_throws', () => {
    expect(() => validateConfig({ template: 'buffered', zones: Array.from({ length: 9 }, (_, i) => ({ name: `Z${i}` })) }))
      .toThrow(/at most 8 zones \(got 9\)/);
  });
  it('editor_agrees_and_add_is_noop', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const l = legacy(8, ['FC']);
    expect(zonesOf(l)).toHaveLength(8);
    expect(addZone(l)).toBe(l);
  });
});

describe('6. preheating / defrosting', () => {
  it('preheating_is_demand_with_fan', () => {
    const r = readControl(hass([['climate.k', 'heat', { hvac_action: 'preheating', fan_mode: 'high' }]]), 'climate.k');
    expect(r).toMatchObject({ demand: true, fan: 1 });
  });
  it('defrosting_is_demand_fan_stopped', () => {
    const r = readControl(hass([['climate.k', 'heat', { hvac_action: 'defrosting', fan_mode: 'high' }]]), 'climate.k');
    expect(r).toMatchObject({ demand: true, fan: 0 });
  });
});

describe('7. zone reasons keyed by index', () => {
  it('duplicate_names_do_not_collide', () => {
    const c = validateConfig({
      template: 'buffered', secondary_pump: true, entities: E,
      zones: [{ name: 'Room', type: 'underfloor', control: 'binary_sensor.a' }, { name: 'Room', type: 'underfloor', control: 'binary_sensor.b' }],
    });
    const s = deriveState(c, hass([...running, ['binary_sensor.a', 'on'], ['binary_sensor.b', 'off']]));
    expect(s.reasons['zone:0']).toBe('binary_sensor on');
    expect(s.reasons['zone:1']).toBe('binary_sensor off');
    expect(s.reasons['zone:Room']).toBeUndefined();
  });
});
