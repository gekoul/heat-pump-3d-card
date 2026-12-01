import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { readNumber } from '../src/state/read';
import type { HomeAssistant } from '../src/types';

const E = {
  outdoor_temp: 'sensor.outdoor_temperature',
  flow_temp: 'sensor.hp_flow_temp',
  return_temp: 'sensor.hp_return_temp',
  power: 'sensor.heat_pump_power',
  dhw_top: 'sensor.boiler_top',
  dhw_bottom: 'sensor.boiler_bottom',
  buffer_top: 'sensor.buffer_top',
  buffer_bottom: 'sensor.buffer_bottom',
  duty: 'sensor.heat_pump_duty',
  secondary_pump_power: 'sensor.secondary_pump_power',
  heat_output: 'sensor.heat_pump_heat_output',
};
const ZONES = ['binary_sensor.attic_valve', 'binary_sensor.bedrooms_valve', 'binary_sensor.ground_floor_valve', 'binary_sensor.living_room_valve'];

function cfg(over: Record<string, unknown> = {}, entities: Record<string, unknown> = E) {
  return validateConfig({
    template: 'buffered',
    secondary_pump: true,
    emitters: { underfloor: ['Attic', 'Bedrooms', 'Ground floor', 'Living room'] },
    entities: { ...entities, zones: ZONES },
    ...over,
  });
}

type S = [string, string, string?];
function hass(states: S[]): HomeAssistant {
  const out: HomeAssistant['states'] = {};
  for (const [id, state, unit] of states) {
    out[id] = { entity_id: id, state, attributes: unit ? { unit_of_measurement: unit } : {} };
  }
  return { states: out };
}

const base: S[] = [
  [E.outdoor_temp, '6.2', '°C'],
  [E.flow_temp, '34.1', '°C'],
  [E.return_temp, '30.6', '°C'],
  [E.power, '1620', 'W'],
  [E.dhw_top, '46.2', '°C'],
  [E.dhw_bottom, '39.0', '°C'],
  [E.buffer_top, '33.4', '°C'],
  [E.buffer_bottom, '29.8', '°C'],
  [E.duty, 'Heating'],
  [E.secondary_pump_power, '36', 'W'],
  [E.heat_output, '5.3', 'kW'],
  [ZONES[0], 'off'], [ZONES[1], 'on'], [ZONES[2], 'off'], [ZONES[3], 'on'],
];
const withOverrides = (o: S[]) => {
  const m = new Map(base.map((s) => [s[0], s] as const));
  for (const s of o) m.set(s[0], s);
  return hass([...m.values()]);
};

describe('deriveState', () => {
  it('heating_from_duty', () => {
    const s = deriveState(cfg(), withOverrides([]));
    expect(s.mode).toBe('heating');
    expect(s.compressor).toBe(true);
    expect(s.diverter).toBe('heating');
  });

  it('dhw_from_duty', () => {
    const s = deriveState(cfg(), withOverrides([[E.duty, 'DHW']]));
    expect(s.diverter).toBe('dhw');
    expect(s.mode).toBe('dhw');
  });

  it('idle_low_power', () => {
    const s = deriveState(cfg(), withOverrides([[E.power, '19', 'W'], [E.duty, 'Idle']]));
    expect(s.compressor).toBe(false);
    expect(s.mode).toBe('idle');
  });

  it('zone_temperatures_read_per_floor', () => {
    const T = ['sensor.t_attic', 'sensor.t_bed', 'sensor.t_ground', 'sensor.t_living'];
    const c = cfg({}, { ...E, zone_temps: T });
    const s = deriveState(c, withOverrides([[T[0], '19.4', '°C'], [T[1], '21.0', '°C'], [T[2], 'unavailable'], [T[3], '71.6', '°F']]));
    expect(s.zones.map((z) => z.temp)).toEqual([19.4, 21.0, null, expect.closeTo(22, 2)]);
  });

  it('statistics_read_with_units', () => {
    const c = cfg({ statistics: [{ entity: 'sensor.e_today', name: 'Energy today' }, { entity: 'sensor.missing' }] });
    const s = deriveState(c, withOverrides([['sensor.e_today', '12.46', 'kWh']]));
    expect(s.stats).toEqual([
      { name: 'Energy today', value: 12.46, unit: 'kWh', text: null },
      { name: 'sensor.missing', value: null, unit: '', text: null },
    ]);
  });

  it('circulating_pump_shows_primary_flow', () => {
    const s = deriveState(cfg(), withOverrides([[E.duty, 'Circulating'], [E.power, '120', 'W']]));
    expect(s.compressor).toBe(false);
    expect(s.primaryFlow).toBe(true);
    expect(s.mode).toBe('circulating');
  });

  it('zone_open_but_wilo_idle_no_heat', () => {
    const s = deriveState(cfg(), withOverrides([[E.secondary_pump_power, '5', 'W']]));
    expect(s.secondaryFlow).toBe(false);
    expect(s.zones[1].open).toBe(true);
    expect(s.zones[1].heating).toBe(false);
  });

  it('zone_open_and_wilo_running_heats', () => {
    const s = deriveState(cfg(), withOverrides([]));
    expect(s.zones[1].heating).toBe(true);
    expect(s.zones[0].heating).toBe(false);
  });

  it('cooling_without_duty', () => {
    const noDuty = { ...E, duty: undefined };
    const s = deriveState(
      cfg({}, noDuty),
      withOverrides([[E.flow_temp, '18', '°C'], [E.return_temp, '22', '°C']]),
    );
    expect(s.mode).toBe('cooling');
  });

  it('cop_computed', () => {
    const s = deriveState(cfg(), withOverrides([]));
    expect(s.kpi.cop).toBeCloseTo(3.27, 2);
    expect(s.kpi.powerKw).toBeCloseTo(1.62, 3);
  });

  it('heat_computed_from_flow_rate', () => {
    const noHeat = { ...E, heat_output: undefined };
    const s = deriveState(cfg({ rules: { flow_rate_lpm: 36 } }, noHeat), withOverrides([]));
    expect(s.kpi.heatKw).toBeCloseTo(8.79, 1);
    expect(deriveState(cfg({}, noHeat), withOverrides([])).kpi.heatKw).toBeNull();
  });

  it('heat_zero_when_primary_idle', () => {
    const noHeat = { ...E, heat_output: undefined };
    const s = deriveState(cfg({ rules: { flow_rate_lpm: 36 } }, noHeat), withOverrides([[E.power, '19', 'W'], [E.duty, 'Idle']]));
    expect(s.kpi.heatKw).toBe(0);
  });

  it('unavailable_and_garbage_states', () => {
    const s = deriveState(cfg(), withOverrides([[E.power, 'unavailable'], [E.dhw_top, '23,5', '°C']]));
    expect(s.compressor).toBeNull();
    expect(s.kpi.powerKw).toBeNull();
    expect(s.temps.dhwTop).toBeNull();
    expect(Number.isNaN(s.kpi.cop as number)).toBe(false);
  });

  it('normalises_units', () => {
    const h = withOverrides([[E.power, '1.62', 'kW'], [E.flow_temp, '93.38', '°F']]);
    expect(readNumber(h, E.power, 'power_w')).toBeCloseTo(1620, 3);
    expect(readNumber(h, E.flow_temp, 'temp_c')).toBeCloseTo(34.1, 2);
    expect(deriveState(cfg(), h).compressor).toBe(true);
  });

  it('reasons_present', () => {
    const s = deriveState(cfg(), withOverrides([]));
    expect(s.reasons.compressor).toBe('power 1620 W > 300 W');
  });
});
