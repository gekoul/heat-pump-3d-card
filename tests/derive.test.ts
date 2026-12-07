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
    expect(s.zones[1].demand).toBe(true);
    expect(s.zones[1].flowing).toBe(false);
  });

  it('zone_open_and_wilo_running_heats', () => {
    const s = deriveState(cfg(), withOverrides([]));
    expect(s.zones[1].flowing).toBe(true);
    expect(s.zones[0].flowing).toBe(false);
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
    expect(s.kpi.heatEstimated).toBe(true);
    expect(s.kpi.cop).toBeNull();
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

  describe('circuits and per-zone flow', () => {
    const P = 'sensor.direct_pump';
    const st = (id: string, state: string, attributes: Record<string, unknown> = {}) => [id, { entity_id: id, state, attributes }] as const;
    const mk = (extra: (readonly [string, { entity_id: string; state: string; attributes: Record<string, unknown> }])[], extraBase: S[] = []) => {
      const h = withOverrides(extraBase);
      for (const [id, v] of extra) h.states[id] = v;
      return h;
    };
    const W = { unit_of_measurement: 'W' };
    const dcfg = (zone: Record<string, unknown>, pump: string | undefined = P) => validateConfig({
      template: 'buffered', secondary_pump: true, entities: E,
      zones: [{ name: 'K', type: 'radiator', circuit: 'direct', ...zone }],
      circuits: { direct: { ...(pump ? { pump } : {}), running_above: 20 } },
    });
    const heatingClimate = st('climate.k', 'heat', { hvac_action: 'heating', current_temperature: 21.4 });

    it('radiator_on_direct_flows_with_direct_pump', () => {
      const s = deriveState(dcfg({ control: 'climate.k' }), mk([heatingClimate, st(P, '35', W)]));
      expect(s.zones[0].flowing).toBe(true);
      expect(s.directFlow).toBe(true);
    });
    it('direct_pump_off_no_flow', () => {
      const s = deriveState(dcfg({ control: 'climate.k' }), mk([heatingClimate, st(P, '5', W)]));
      expect(s.zones[0].flowing).toBe(false);
      expect(s.zones[0].label).toBe('calling');
    });
    it('direct_flows_while_heating_hot_water', () => {
      const s = deriveState(dcfg({ control: 'climate.k' }), mk([heatingClimate, st(P, '35', W)], [[E.duty, 'DHW']]));
      expect(s.mode).toBe('dhw');
      expect(s.directFlow).toBe(true);
      expect(s.zones[0].flowing).toBe(true);
    });
    it('direct_pump_missing_is_no_data', () => {
      const s = deriveState(dcfg({ control: 'climate.k' }, undefined), mk([heatingClimate]));
      expect(s.directFlow).toBeNull();
      expect(s.zones[0].flowing).toBe(false);
      expect(s.reasons.direct).toContain('no data');
    });
    it('direct_flow_temperature', () => {
      const c = validateConfig({
        template: 'buffered', secondary_pump: true, entities: E,
        zones: [{ name: 'K', type: 'radiator', control: 'climate.k' }],
        circuits: { direct: { pump: P, flow_temp: 'sensor.direct_flow' } },
      });
      expect(deriveState(c, mk([heatingClimate, st(P, '35', W), st('sensor.direct_flow', '52.4', { unit_of_measurement: '°C' })])).temps.direct).toBe(52.4);
      expect(deriveState(dcfg({ control: 'climate.k' }), mk([heatingClimate])).temps.direct).toBeNull();
    });
    it('direct_pump_on_off_entity', () => {
      const s = deriveState(dcfg({ control: 'climate.k' }, 'switch.p'), mk([heatingClimate, st('switch.p', 'on')]));
      expect(s.directFlow).toBe(true);
    });
    it('valveless_fan_coil_flows_with_pump', () => {
      const s = deriveState(dcfg({ type: 'fan_coil', control: 'fan.f' }), mk([st('fan.f', 'on', { percentage: 50 }), st(P, '35', W)]));
      expect(s.zones[0].flowing).toBe(true);
      expect(s.zones[0].fan).toBe(0.5);
    });
    it('fan_coil_valve_closed_fan_only', () => {
      const s = deriveState(dcfg({ type: 'fan_coil', control: 'fan.f', valve: 'switch.v' }),
        mk([st('fan.f', 'on', { percentage: 50 }), st('switch.v', 'off'), st(P, '35', W)]));
      expect(s.zones[0].flowing).toBe(false);
      expect(s.zones[0].label).toBe('fan only');
    });
    it('underfloor_on_mixed_unchanged', () => {
      const c = validateConfig({
        template: 'buffered', secondary_pump: true, entities: E,
        zones: [{ name: 'Bed', type: 'underfloor', circuit: 'mixed', control: ZONES[1] }],
      });
      expect(deriveState(c, withOverrides([])).zones[0].flowing).toBe(true);
    });
    it('empty_control_is_no_data', () => {
      const c = validateConfig({ template: 'buffered', entities: E, zones: [{ name: 'K', type: 'radiator' }] });
      const s = deriveState(c, withOverrides([]));
      expect(s.zones[0].demand).toBeNull();
      expect(s.zones[0].flowing).toBe(false);
      expect(s.zones[0].label).toBe('no data');
    });
    it('thermostat_temperature_used_when_no_sensor', () => {
      const s = deriveState(dcfg({ control: 'climate.k' }), mk([heatingClimate, st(P, '35', W)]));
      expect(s.zones[0].temp).toBe(21.4);
    });
    it('climate_as_temperature_entity', () => {
      const c = validateConfig({
        template: 'buffered', secondary_pump: true, entities: E,
        zones: [{ name: 'GF', type: 'underfloor', circuit: 'mixed', control: 'binary_sensor.v', temperature: 'climate.gf' }],
      });
      const s = deriveState(c, mk([st('binary_sensor.v', 'on'), st('climate.gf', 'heat', { current_temperature: 20.8 })]));
      expect(s.zones[0].temp).toBe(20.8);
    });
    it('cooling_label', () => {
      const s = deriveState(dcfg({ type: 'fan_coil', control: 'fan.f' }),
        mk([st('fan.f', 'on', { percentage: 50 }), st(P, '35', W)], [[E.duty, 'Cooling']]));
      expect(s.zones[0].flowing).toBe(true);
      expect(s.zones[0].label).toBe('estimated flow');
    });
  });
});


describe('telemetry confidence', () => {
  it('keeps an unrecognised duty from choosing a hydraulic route', () => {
    const s = deriveState(cfg({ secondary_pump: false }), withOverrides([[E.duty, 'vendor_special_mode']]));
    expect(s.primaryFlow).toBe(true);
    expect(s.diverter).toBeNull();
    expect(s.zones[1].label).toBe('calling');
  });

  it('uses valve feedback ahead of duty and leaves a moving valve unresolved', () => {
    const valve = 'valve.diverter';
    const c = cfg({}, { ...E, diverter: valve });
    expect(deriveState(c, withOverrides([[valve, 'open']])).diverter).toBe('dhw');
    expect(deriveState(c, withOverrides([[valve, 'opening']])).diverter).toBeNull();
  });

  it('uses a configured DHW duty value and honours an explicitly stopped primary pump', () => {
    const pump = 'binary_sensor.primary_pump';
    const c = cfg({ rules: { diverter: { entity: 'duty', dhw_when: ['Cylinder charge'] } } }, { ...E, primary_pump: pump });
    const s = deriveState(c, withOverrides([[E.duty, 'CYLINDER CHARGE'], [pump, 'off']]));
    expect(s).toMatchObject({ mode: 'dhw', diverter: 'dhw', primaryFlow: false });
  });

  it('recognises defrost and retains signed thermal transfer without reporting heating COP', () => {
    const defrost = 'binary_sensor.defrost';
    const s = deriveState(cfg({ rules: { flow_rate_lpm: 24 } }, { ...E, heat_output: undefined, defrost }),
      withOverrides([[defrost, 'on'], [E.flow_temp, '25', '°C'], [E.return_temp, '30', '°C']]));
    expect(s.mode).toBe('defrost');
    expect(s.kpi.heatKw).toBeCloseTo(-8.37, 2);
    expect(s.kpi.cop).toBeNull();
  });

  it('separates compressor and auxiliary state from the electricity meter', () => {
    const running = 'binary_sensor.compressor';
    const auxiliary = 'binary_sensor.backup_heater';
    const c = cfg({}, { ...E, compressor_running: running, auxiliary_heat: auxiliary });
    const s = deriveState(c, withOverrides([[running, 'off'], [auxiliary, 'on']]));
    expect(s.mode).toBe('auxiliary');
    expect(s.compressor).toBe(false);
    expect(s.kpi).toMatchObject({ powerKw: 1.62, cop: null });
    expect(deriveState(c, withOverrides([[E.power, '12', 'kWh']])).kpi.powerKw).toBeNull();
  });

  it('distinguishes device COP from a ratio calculated using mapped meters', () => {
    const cop = 'sensor.device_cop';
    const c = cfg({}, { ...E, cop });
    expect(deriveState(c, withOverrides([[cop, '4.1']])).kpi).toMatchObject({ cop: 4.1, copReported: true });
    const kpi = deriveState(c, withOverrides([[cop, '4.1', 'kWh']])).kpi;
    expect(kpi.copReported).toBe(false);
    expect(kpi.cop).toBeCloseTo(3.27, 2);
  });
});

describe('direct-to-emitters layout', () => {
  const runningPump = 'binary_sensor.primary_pump';
  const zones = [
    { name: 'Floor', type: 'underfloor', control: ZONES[1] },
    { name: 'Radiator', type: 'radiator', control: ZONES[3] },
  ];

  it('uses the same primary pump for every emitter without a secondary pump', () => {
    const c = cfg({ template: 'direct', zones }, { ...E, duty: undefined, primary_pump: runningPump });
    const s = deriveState(c, withOverrides([[runningPump, 'on']]));
    expect(s.diverter).toBe('heating');
    expect(s.secondaryFlow).toBeNull();
    expect(s.directFlow).toBeNull();
    expect(s.zones.map(z => z.flowing)).toEqual([true, true]);
  });

  it('keeps space heating neutral during cylinder charging or an unknown valve position', () => {
    const c = cfg({ template: 'direct', dhw: { enabled: true }, zones }, { ...E, primary_pump: runningPump });
    const charging = deriveState(c, withOverrides([[runningPump, 'on'], [E.duty, 'DHW']]));
    expect(charging.diverter).toBe('dhw');
    expect(charging.zones.every(z => !z.flowing)).toBe(true);
    const unknown = deriveState(c, withOverrides([[runningPump, 'on'], [E.duty, 'unavailable']]));
    expect(unknown.diverter).toBeNull();
    expect(unknown.zones.every(z => !z.flowing)).toBe(true);
  });
});

describe('hydraulic separation', () => {
  const primary = 'binary_sensor.primary_pump';
  const secondary = 'binary_sensor.secondary_pump';
  const c = cfg({ template: 'separated', dhw: { enabled: true },
    zones: [{ name: 'Floor', type: 'underfloor', control: ZONES[1] }] },
    { ...E, primary_pump: primary, secondary_pump_running: secondary });

  it('allows the distribution loop to circulate while the source is off', () => {
    const s = deriveState(c, withOverrides([[primary, 'off'], [secondary, 'on'], [E.power, '19', 'W'], [E.duty, 'Idle']]));
    expect(s).toMatchObject({ primaryFlow: false, secondaryFlow: true });
    expect(s.zones[0].flowing).toBe(true);
  });

  it('keeps distribution circulation independent during hot-water charging', () => {
    const s = deriveState(c, withOverrides([[primary, 'on'], [secondary, 'on'], [E.duty, 'DHW']]));
    expect(s).toMatchObject({ primaryFlow: true, secondaryFlow: true, diverter: 'dhw' });
    expect(s.zones[0].flowing).toBe(true);
  });

  it('honours pump feedback ahead of the power estimate and disables primary fallback', () => {
    const s = deriveState(c, withOverrides([[primary, 'on'], [secondary, 'off']]));
    expect(s.secondaryFlow).toBe(false);
    expect(s.zones[0].flowing).toBe(false);
    const disabled = deriveState({ ...c, secondary_pump: false }, withOverrides([[primary, 'on']]));
    expect(disabled.zones[0].flowing).toBe(false);
  });
});

describe('installer efficiency', () => {
  const meterConfig = validateConfig({
    template: 'buffered',
    efficiency: { scope: 'Whole heat pump', defrost: 'included', periods: {
      day: { heat: 'sensor.heat_today', electricity: 'sensor.electricity_today' },
      month: { heat: 'sensor.heat_month' },
    } },
  });
  const meters = () => hass([['sensor.heat_today', '36000', 'Wh'], ['sensor.electricity_today', '12', 'kWh']]);

  it('estimates period cost without a heat meter and prioritizes mapped cost sensors', () => {
    const config = validateConfig({ view: 'status', efficiency: {
      flat_rate: { price: 0.25, currency: 'eur' },
      periods: {
        day: { electricity: 'sensor.electricity_today' },
        month: { electricity: 'sensor.electricity_today', cost: 'sensor.cost' },
      },
    } });
    const h = hass([['sensor.electricity_today', '12000', 'Wh'], ['sensor.cost', '8.25', 'EUR']]);
    expect(deriveState(config, h).efficiency?.periods).toMatchObject([
      { period: 'day', cop: null, electricityKwh: 12, cost: { value: 3, currency: 'EUR', estimated: true } },
      { period: 'month', cost: { value: 8.25, currency: 'EUR', estimated: false } },
    ]);
    h.states['sensor.cost'].state = 'unavailable';
    expect(deriveState(config, h).efficiency?.periods[1].cost).toMatchObject({ value: null, estimated: false });
  });

  it('uses the ratio of matching period totals and reports incomplete pairs', () => {
    const { efficiency } = deriveState(meterConfig, meters());
    expect(efficiency).toMatchObject({
      scope: 'Whole heat pump', defrost: 'included', periods: [
        { period: 'day', cop: 3, heatKwh: 36, electricityKwh: 12 },
        { period: 'month', cop: null, detail: 'Select both energy counters' },
      ],
    });
  });

  it('rejects counters with unequal reset times or a zero input', () => {
    const h = meters();
    h.states['sensor.heat_today'].attributes.last_reset = '2026-12-06T00:00:00Z';
    h.states['sensor.electricity_today'].attributes.last_reset = '2026-12-05T00:00:00Z';
    expect(deriveState(meterConfig, h).efficiency?.periods[0]).toMatchObject({
      cop: null, detail: 'Meters started their periods at different times',
    });
    h.states['sensor.heat_today'].attributes.last_reset = '2026-12-06T00:00:00.025835+00:00';
    h.states['sensor.electricity_today'].attributes.last_reset = '2026-12-06T00:00:00.017908+00:00';
    expect(deriveState(meterConfig, h).efficiency?.periods[0].cop).toBe(3);
    h.states['sensor.electricity_today'].attributes.status = 'paused';
    expect(deriveState(meterConfig, h).efficiency?.periods[0].detail).toBe('A meter is paused');
    delete h.states['sensor.electricity_today'].attributes.status;
    h.states['sensor.electricity_today'].state = '0';
    expect(deriveState(meterConfig, h).efficiency?.periods[0].cop).toBeNull();
  });

  it('uses measured water flow and gives zero flow priority over pump inference', () => {
    const flow = 'sensor.volume_flow';
    const c = cfg({ efficiency: { water: true } }, { ...E, heat_output: undefined, primary_flow_rate: flow });
    const running = deriveState(c, withOverrides([[flow, '1.2', 'm³/h']]));
    expect(running.kpi.heatKw).toBeCloseTo(4.884, 2);
    expect(running.kpi.cop).toBeCloseTo(3.015, 2);
    const stopped = deriveState(c, withOverrides([[flow, '0', 'L/min']]));
    expect(stopped.primaryFlow).toBe(false);
    expect(stopped.kpi.heatKw).toBe(0);
    expect(stopped.kpi.cop).toBeNull();
    const unknownFluid = deriveState({ ...c, efficiency: { ...c.efficiency, water: false } }, withOverrides([[flow, '20', 'L/min']]));
    expect(unknownFluid.kpi.heatKw).toBeNull();
  });
});

describe('boiler and hybrid sources', () => {
  const running = 'binary_sensor.boiler';
  const boilerPump = 'binary_sensor.boiler_pump';
  const supply = 'sensor.boiler_supply';
  const fuel = 'sensor.fuel_energy';
  const secondary = 'binary_sensor.distribution_pump';

  it('uses boiler readings alone in a boiler plant and leaves COP unset', () => {
    const c = cfg({ template: 'separated', source: 'boiler' }, {
      ...E, duty: undefined, boiler_running: running, boiler_pump: boilerPump, boiler_supply: supply, boiler_fuel_energy: fuel,
    });
    const s = deriveState(c, withOverrides([[running, 'on'], [boilerPump, 'on'], [supply, '62', '°C'], [fuel, '30', 'kWh']]));
    expect(s).toMatchObject({ mode: 'heating', compressor: null, primaryFlow: true, boiler: { running: true, pump: true, fuelKwh: 30 } });
    expect(s.temps.flow).toBe(62);
    expect(s.kpi).toMatchObject({ powerKw: null, heatKw: null, cop: null });
  });

  it('supports independent boiler activity and requires a dedicated COP meter declaration', () => {
    const c = cfg({ template: 'separated', source: 'hybrid', dhw: { enabled: true }, efficiency: { periods: {
      day: { heat: 'sensor.heat_today', electricity: 'sensor.electricity_today' },
    } } }, { ...E, boiler_running: running, boiler_pump: boilerPump, secondary_pump_running: secondary });
    const h = withOverrides([[running, 'on'], [boilerPump, 'on'], [secondary, 'on'],
      ['sensor.heat_today', '36', 'kWh'], ['sensor.electricity_today', '12', 'kWh']]);
    const s = deriveState(c, h);
    expect(s).toMatchObject({ compressor: true, primaryFlow: true, secondaryFlow: true, boiler: { running: true, pump: true } });
    expect(s.kpi.cop).toBeNull();
    expect(s.efficiency?.periods[0].cop).toBeNull();
    const dedicated = deriveState({ ...c, efficiency: { ...c.efficiency, heat_pump_only: true } }, h);
    expect(dedicated.kpi.cop).toBeCloseTo(3.27, 2);
    expect(dedicated.efficiency?.periods[0].cop).toBe(3);
  });
});
