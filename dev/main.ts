/** Dev harness: a sample plant config with sample states. Not shipped. */
(globalThis as { HP3D_ASSET_BASE?: string }).HP3D_ASSET_BASE = '/assets/';
import '../src/heat-pump-3d-card';
import '../src/editor/editor';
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
const TEMPS = ['sensor.attic_temperature', 'sensor.bedrooms_temperature', 'sensor.ground_floor_temperature', 'sensor.living_room_temperature'];
const UFH_NAMES = ['Attic', 'Bedrooms', 'Ground floor', 'Living room'];
/** Direct (unmixed) circuit: its own pump (power sensor) and flow temperature. */
const DIRECT = { pump: 'sensor.direct_pump_power', flow_temp: 'sensor.direct_flow_temp' };
const RAD = 'climate.kitchen_radiator';
const FC = 'climate.lounge_fan_coil', FC_VALVE = 'switch.lounge_fan_coil_valve', FC_FAN = 'fan.lounge_fan_coil';

const STATISTICS = [
  { entity: 'sensor.heat_pump_energy_today', name: 'Electricity today' },
  { entity: 'sensor.heat_pump_heat_today', name: 'Heat produced today' },
  { entity: 'sensor.heat_pump_space_cop_today', name: 'Space COP today' },
  { entity: 'sensor.heat_pump_space_heat_today', name: 'Space heating today' },
  { entity: 'sensor.heat_pump_dhw_heat_today', name: 'Hot water today' },
  { entity: 'sensor.heat_pump_runtime_today', name: 'Runtime today' },
];
const plant = {
  type: 'custom:heat-pump-3d-card',
  template: 'buffered',
  secondary_pump: true,
  mixing_valve: true,
  dhw: { litres: 300, immersion: true },
  buffer: { litres: 500 },
  entities: { ...E },
  // Daily values only. Outside temperature stays on the outdoor unit, not on the floor.
  statistics: STATISTICS,
};
const ufh = (i: number) => ({ name: UFH_NAMES[i], type: 'underfloor', control: ZONES[i], temperature: TEMPS[i] });

/** Default: 2 underfloor zones (mixed) + 1 radiator and 1 fan coil (direct, own pump). */
const config = {
  ...plant,
  zones: [ufh(0), ufh(1),
    { name: 'Kitchen', type: 'radiator', control: RAD },
    { name: 'Lounge', type: 'fan_coil', control: FC, valve: FC_VALVE }],
  circuits: { direct: DIRECT },
  // savings vs a gas boiler, from a flat electricity rate (marked estimated)
  efficiency: {
    periods: { day: { electricity: 'sensor.heat_pump_energy_today', heat: 'sensor.heat_pump_heat_today' } },
    flat_rate: { price: 0.25, currency: 'EUR' }, compare: { fuel: 'gas', price: 0.1 },
  },
};
/** Fan coil driven by a `fan.*` entity with no valve: water flows whenever the direct pump runs. */
const valvelessConfig = { ...config, zones: [ufh(0), ufh(1), config.zones[2], { name: 'Lounge', type: 'fan_coil', control: FC_FAN }] };
/** No underfloor at all: the mixer, Wilo and mixed manifold are not drawn. */
const radiatorHouseConfig = {
  ...plant,
  zones: [
    { name: 'Kitchen', type: 'radiator', control: RAD },
    { name: 'Bedroom', type: 'radiator', control: 'climate.bedroom_radiator' },
    { name: 'Lounge', type: 'fan_coil', control: FC, valve: FC_VALVE },
  ],
  circuits: { direct: DIRECT },
};
/** The pre-zones shape: emitters.underfloor names + entities.zones valves (+ a fan coil list). No direct pump configured. */
const legacyConfig = {
  ...plant,
  emitters: { underfloor: UFH_NAMES, fan_coils: ['Office'] },
  entities: { ...E, zones: ZONES, zone_temps: TEMPS },
};
/** All 8 tiles: 4 underfloor (mixed), 2 radiators + 2 fan coils (direct). */
const eightConfig = {
  ...plant,
  zones: [ufh(0), ufh(1), ufh(2), ufh(3),
    { name: 'Kitchen', type: 'radiator', control: RAD },
    { name: 'Bedroom', type: 'radiator', control: 'climate.bedroom_radiator' },
    { name: 'Lounge', type: 'fan_coil', control: FC, valve: FC_VALVE },
    { name: 'Office', type: 'fan_coil', control: FC_FAN }],
  circuits: { direct: DIRECT },
};

/** Direct to emitters (no buffer, mixer or secondary pump): all zones on one primary manifold. */
const directPlant = {
  type: 'custom:heat-pump-3d-card',
  template: 'direct',
  entities: { ...E, primary_pump: 'binary_sensor.primary_pump' },
  statistics: STATISTICS,
};
const directZones = [ufh(0), ufh(1), { name: 'Kitchen', type: 'radiator', control: RAD }];
/** Monobloc, cylinder, inline volumiser, 2 underfloor + 1 radiator. */
const directMonoblocConfig = {
  ...directPlant, unit: { kind: 'monobloc' }, inline_volumiser: true, dhw: { enabled: true, litres: 200, immersion: true }, zones: directZones,
};
/** Split heat pump, no cylinder, no volumiser. */
const directNoCylinderConfig = { ...directPlant, dhw: { enabled: false }, zones: directZones };
/** Split heat pump with a cylinder on a diverter valve. */
const directCylinderConfig = { ...directPlant, dhw: { enabled: true, litres: 200 }, zones: directZones };
/** Buffered layout with a monobloc outdoor unit. */
const bufferedMonoblocConfig = { ...config, unit: { kind: 'monobloc' } };
/** Heating only: the buffered plant without a cylinder or diverter. 2 underfloor (mixed) + 1 radiator (direct). */
const { dhw: _dhw, ...heatingPlant } = plant;
const { dhw_top: _dhwTop, dhw_bottom: _dhwBottom, ...heatingEntities } = E;
const heatingOnlyConfig = {
  ...heatingPlant, template: 'heating_only', entities: heatingEntities,
  zones: directZones, circuits: { direct: DIRECT },
};
const heatingOnlyMonoblocConfig = { ...heatingOnlyConfig, unit: { kind: 'monobloc' } };
/** Hydraulically separated, heat-pump source: each separator; the header without tank probes. */
const separatedConfig = (separator: string, o: object = {}) => ({
  ...heatingPlant, template: 'separated', separator, entities: heatingEntities,
  zones: directZones, circuits: { direct: DIRECT }, ...o,
});
const { buffer_top: _bufTop, buffer_bottom: _bufBottom, ...headerNoBuffer } = heatingEntities;
/** The header sample keeps its cylinder: hot-water sensors back in. */
const headerEntities = { ...headerNoBuffer, dhw_top: E.dhw_top, dhw_bottom: E.dhw_bottom };
/** Boiler readings (boiler and parallel hybrid sources). */
const BOILER = {
  boiler_running: 'binary_sensor.boiler_burner',
  boiler_pump: 'binary_sensor.boiler_circulator',
  boiler_supply: 'sensor.boiler_supply_temperature',
  boiler_return: 'sensor.boiler_return_temperature',
  boiler_fuel_energy: 'sensor.boiler_gas_energy',
  boiler_electricity: 'sensor.boiler_power',
};
const BOILER_DIVERTER = 'binary_sensor.boiler_diverter';
/** Boiler source: no heat-pump sensors; outside, tank probes, distribution pump and the boiler's readings. */
const boilerEntities = {
  outdoor_temp: E.outdoor_temp, buffer_top: E.buffer_top, buffer_bottom: E.buffer_bottom,
  secondary_pump_power: E.secondary_pump_power, ...BOILER,
};
/** Boiler source with a cylinder on the boiler diverter, behind a low-loss header (no tank probes). */
const boilerDhwEntities = {
  outdoor_temp: E.outdoor_temp, dhw_top: E.dhw_top, dhw_bottom: E.dhw_bottom, diverter: BOILER_DIVERTER,
  secondary_pump_power: E.secondary_pump_power, ...BOILER,
};
/** Parallel hybrid: the heat pump's sensors, its cylinder and the boiler's readings. */
const hybridEntities = { ...heatingEntities, dhw_top: E.dhw_top, dhw_bottom: E.dhw_bottom, ...BOILER };
/** The burner's own readings, mapped on the fuel samples (each fuel shows the ones that apply to it). */
const BURNER = {
  boiler_modulation: 'sensor.boiler_modulation', boiler_flue_temp: 'sensor.boiler_flue',
  boiler_status: 'sensor.boiler_status', pellet_level: 'sensor.boiler_pellet_level', oil_tank_level: 'sensor.boiler_oil_tank',
};
const FUEL_USE = 'sensor.boiler_fuel_today';
/** Boiler only on a four-port buffer, one fuel: its readings, its fuel use today and a price. */
const fuelConfig = (fuel: string, price: number, extra: object = {}) => separatedConfig('buffer', {
  source: 'boiler', boiler: { fuel, price, currency: 'EUR' }, entities: { ...boilerEntities, ...BURNER },
  efficiency: { periods: { day: { fuel: FUEL_USE } } }, ...extra,
});
const fuelSamples = {
  gas: fuelConfig('gas', 0.1), electric: fuelConfig('electric', 0.25), oil: fuelConfig('oil', 1.15), pellet: fuelConfig('pellet', 0.38),
};
/** Pellet boiler beside a heat pump on the two-pipe buffer. */
const pelletHybridConfig = separatedConfig('buffer_2', { source: 'hybrid', boiler: { fuel: 'pellet', price: 0.38, currency: 'EUR' },
  dhw: { enabled: true, litres: 200 }, entities: { ...hybridEntities, ...BURNER }, efficiency: { periods: { day: { fuel: FUEL_USE } } } });
/** The burner's readings: burner on/off, modulation, flue, status text, pellet level, oil tank and today's fuel use. */
const burnerRows = (on: boolean, mod: string, fuelUse: [string, string]): Row[] => [
  ...boilerRows(on ? 'on' : 'off', on ? 'on' : 'off', on ? '64.0' : '41.0', on ? '50.5' : '39.5'),
  ['sensor.boiler_modulation', on ? mod : '0', '%'], ['sensor.boiler_flue', on ? '118' : '46', '°C'],
  ['sensor.boiler_status', on ? 'Burning' : 'Standby'], ['sensor.boiler_pellet_level', '62', '%'],
  ['sensor.boiler_oil_tank', '740', 'L'], [FUEL_USE, fuelUse[0], fuelUse[1]],
  [E.secondary_pump_power, '36', 'W'], ...common({ bufT: on ? '55.0' : '44.0', bufB: on ? '46.0' : '38.5' }),
  ...ufhRows(['off', 'on']), pump('35'), climate(RAD, 'heating', '20.8'),
];

/** Rows for the direct samples: no secondary pump, no buffer probes. */
const directRows = (duty: string, power: string, heat: string, o: Partial<Record<string, string>> = {}, valves: string[] = ['off', 'on']): Row[] => [
  [E.duty, duty], [E.power, power, 'W'], [E.heat_output, heat, 'kW'], ['binary_sensor.primary_pump', o.pump ?? 'on'],
  ...common(o), ...ufhRows(valves), climate(RAD, o.rad ?? 'heating', '20.8'),
];

const STATS: Row[] = [
  ['sensor.heat_pump_energy_today', '12.46', 'kWh'], ['sensor.heat_pump_heat_today', '38.9', 'kWh'],
  ['sensor.heat_pump_space_cop_today', '3.21'], ['sensor.heat_pump_space_heat_today', '31.2', 'kWh'],
  ['sensor.heat_pump_dhw_heat_today', '7.7', 'kWh'], ['sensor.heat_pump_runtime_today', '7.4', 'h'],
];

/** [entity_id, state, unit?, extra attributes?] */
type Row = [string, string, string?, Record<string, unknown>?];
const common = (o: Partial<Record<string, string>>): Row[] => [
  [E.outdoor_temp, o.out ?? '6.2', '°C'], [E.flow_temp, o.flow ?? '34.1', '°C'], [E.return_temp, o.ret ?? '30.6', '°C'],
  [E.dhw_top, o.dhwT ?? '46.2', '°C'], [E.dhw_bottom, o.dhwB ?? '39.0', '°C'],
  [E.buffer_top, o.bufT ?? '33.4', '°C'], [E.buffer_bottom, o.bufB ?? '29.8', '°C'],
  [DIRECT.flow_temp, o.direct ?? '41.5', '°C'],
  ...STATS,
];
/** Underfloor valves (binary sensors) + room temperatures. */
const ufhRows = (z: string[]): Row[] => [
  ...ZONES.map((id, i) => [id, z[i] ?? 'off'] as Row),
  ...TEMPS.map((id, i) => [id, ['18.6', '21.2', '20.4', '21.8'][i], '°C'] as Row),
];
/** A thermostat: hvac_action heating / cooling / fan / idle / off. */
const climate = (id: string, action: string, temp: string, fan_mode?: string): Row =>
  [id, action === 'off' ? 'off' : action === 'cooling' ? 'cool' : action === 'fan' ? 'fan_only' : 'heat', undefined,
    { hvac_action: action, current_temperature: Number(temp), ...(fan_mode ? { fan_mode } : {}) }];
const pump = (w: string): Row => [DIRECT.pump, w, 'W'];
/** Rows for the default config's two direct zones. */
const direct = (rad: string, fc: string, valve: string, fan_mode = 'medium'): Row[] =>
  [climate(RAD, rad, '20.8'), climate(FC, fc, '22.1', fan_mode), [FC_VALVE, valve]];
/** The boiler's burner and circulator signals (on/off), supply and return temperatures, gas counter and power. */
const boilerRows = (running: string, pump: string, supply: string, ret: string): Row[] => [
  [BOILER.boiler_running, running], [BOILER.boiler_pump, pump],
  [BOILER.boiler_supply, supply, '°C'], [BOILER.boiler_return, ret, '°C'],
  [BOILER.boiler_fuel_energy, '18.4', 'kWh'], [BOILER.boiler_electricity, running === 'on' ? '92' : '4', 'W'],
];
const plantRows = (duty: string, power: string, wilo: string, heat: string): Row[] =>
  [[E.duty, duty], [E.power, power, 'W'], [E.secondary_pump_power, wilo, 'W'], [E.heat_output, heat, 'kW']];

/** A made-up MELCloud heat pump for the setup-wizard sample. */
const WIZ: [string, string, string, string?][] = [
  ['sensor.ecodan_outside_temperature', 'outside_temperature', '6.5', '°C'], ['sensor.ecodan_flow_temperature', 'flow_temperature', '36.5', '°C'],
  ['sensor.ecodan_return_temperature', 'return_temperature', '32.0', '°C'], ['sensor.ecodan_tank_temperature', 'tank_temperature', '47.0', '°C'],
  ['binary_sensor.ecodan_water_pump', 'water_pump_status', 'on'], ['sensor.ecodan_energy_consumed', '', '1520', 'kWh'],
];
const WIZ_ROWS: Row[] = WIZ.map(([id, , state, unit]) => [id, state, unit]);
const WIZ_REGISTRY: Pick<HomeAssistant, 'entities' | 'devices'> = {
  entities: Object.fromEntries(WIZ.map(([id, key]) => [id, { device_id: 'ecodan', platform: 'melcloud', translation_key: key || null }])),
  devices: { ecodan: { name: 'Ecodan', manufacturer: 'Mitsubishi Electric', model: 'ATW' } },
};

/** Boiler only, behind a low-loss header: boiler tiles, the camera on the house. */
const boilerOnlyConfig = separatedConfig('header', { source: 'boiler', entities: {
  outdoor_temp: E.outdoor_temp, secondary_pump_power: E.secondary_pump_power, ...BOILER } });
/** The default plant with a backup-heater signal, for the alerts sample. */
const AUX = 'binary_sensor.backup_heater';
const alertsConfig = { ...config, entities: { ...config.entities, auxiliary_heat: AUX } };

interface Sample { rows: Row[]; config?: object; registry?: Pick<HomeAssistant, 'entities' | 'devices'> }
const SCENES: Record<string, Sample> = {
  heating: { rows: [...plantRows('Heating', '1620', '36', '5.3'), ...common({}), ...ufhRows(['off', 'on']),
    pump('35'), ...direct('heating', 'heating', 'on')] },
  // the direct pump keeps running while the heat pump charges the cylinder (its pipes move, the mixed ones don't)
  'DHW charge': { rows: [...plantRows('DHW', '2400', '34', '6.1'),
    ...common({ flow: '47.8', ret: '43.9', dhwT: '44.8', dhwB: '41.2', bufT: '32.9', bufB: '29.5' }), ...ufhRows(['off', 'on']),
    pump('35'), ...direct('heating', 'idle', 'off')] },
  idle: { rows: [...plantRows('Idle', '19', '3', '0'), ...common({ flow: '31.0', ret: '30.9' }), ...ufhRows(['off', 'on']),
    pump('2'), ...direct('idle', 'idle', 'off')] },
  'zone open, Wilo idle': { rows: [...plantRows('Heating', '1500', '5', '4.9'), ...common({}), ...ufhRows(['on', 'on']),
    pump('3'), ...direct('idle', 'idle', 'off')] },
  'sensor dropout': { rows: [[E.duty, 'Heating'], [E.power, 'unavailable'], [E.secondary_pump_power, '36', 'W'], [E.heat_output, 'unavailable'],
    ...common({ out: 'unavailable', dhwT: 'unavailable', direct: 'unavailable' }), ...ufhRows(['off', 'on']),
    pump('35'), ...direct('heating', 'heating', 'on')] },
  'radiator heating': { rows: [...plantRows('Heating', '1450', '4', '4.2'), ...common({ direct: '44.0' }), ...ufhRows(['off', 'off']),
    pump('35'), ...direct('heating', 'idle', 'off')] },
  'fan coil cooling high': { rows: [...plantRows('Cooling', '1300', '4', '3.8'),
    ...common({ flow: '11.8', ret: '15.9', bufT: '12.4', bufB: '14.9', direct: '12.1' }), ...ufhRows(['off', 'off']),
    pump('35'), ...direct('off', 'cooling', 'on', 'high')] },
  'fan only': { rows: [...plantRows('Idle', '19', '3', '0'), ...common({ flow: '31.0', ret: '30.9' }), ...ufhRows(['off', 'off']),
    pump('3'), ...direct('idle', 'fan', 'off', 'medium')] },
  'valveless fan coil': { config: valvelessConfig, rows: [...plantRows('Heating', '1450', '4', '4.2'), ...common({}), ...ufhRows(['off', 'off']),
    pump('35'), climate(RAD, 'idle', '20.8'), [FC_FAN, 'on', undefined, { percentage: 60 }]] },
  'direct pump no data': { rows: [...plantRows('Heating', '1620', '36', '5.3'), ...common({}), ...ufhRows(['off', 'on']),
    [DIRECT.pump, 'unavailable'], ...direct('heating', 'heating', 'on')] },
  'radiator house': { config: radiatorHouseConfig, rows: [...plantRows('Heating', '1500', '0', '4.6'), ...common({ direct: '47.2' }),
    pump('38'), climate(RAD, 'heating', '20.8'), climate('climate.bedroom_radiator', 'idle', '19.9'), climate(FC, 'heating', '21.6', 'low'), [FC_VALVE, 'on']] },
  'legacy config': { config: legacyConfig, rows: [...plantRows('Heating', '1620', '36', '5.3'), ...common({}), ...ufhRows(['off', 'on', 'off', 'on'])] },
  'eight zones': { config: eightConfig, rows: [...plantRows('Heating', '1700', '36', '5.6'), ...common({}), ...ufhRows(['on', 'off', 'on', 'off']),
    pump('35'), climate(RAD, 'heating', '20.8'), climate('climate.bedroom_radiator', 'idle', '19.9'),
    climate(FC, 'heating', '21.6', 'high'), [FC_VALVE, 'on'], [FC_FAN, 'on', undefined, { percentage: 40 }]] },
  'direct monobloc': { config: directMonoblocConfig, rows: directRows('Heating', '1450', '4.6') },
  'direct no cylinder': { config: directNoCylinderConfig, rows: directRows('Heating', '1380', '4.3') },
  'direct hot water': { config: directCylinderConfig, rows: directRows('DHW', '2300', '5.9',
    { flow: '48.2', ret: '44.1', dhwT: '45.0', dhwB: '41.0', rad: 'idle' }, ['off', 'off']) },
  'buffered monobloc': { config: bufferedMonoblocConfig, rows: [...plantRows('Heating', '1620', '36', '5.3'), ...common({}), ...ufhRows(['off', 'on']),
    pump('35'), ...direct('heating', 'heating', 'on')] },
  'heating only': { config: heatingOnlyConfig, rows: [...plantRows('Heating', '1550', '36', '5.0'), ...common({}), ...ufhRows(['off', 'on']),
    pump('35'), climate(RAD, 'heating', '20.8')] },
  'heating only monobloc': { config: heatingOnlyMonoblocConfig, rows: [...plantRows('Heating', '1550', '36', '5.0'), ...common({}),
    ...ufhRows(['on', 'off']), pump('3'), climate(RAD, 'idle', '20.8')] },
  'separated four-port': { config: separatedConfig('buffer'), rows: [...plantRows('Heating', '1550', '36', '5.0'), ...common({}),
    ...ufhRows(['off', 'on']), pump('35'), climate(RAD, 'heating', '20.8')] },
  'separated two-pipe DHW': { config: separatedConfig('buffer_2', { dhw: { enabled: true, litres: 200 }, entities: E }),
    rows: [...plantRows('DHW', '2400', '34', '6.1'), ...common({ flow: '47.8', ret: '43.9', dhwT: '44.8', dhwB: '41.2' }),
      ...ufhRows(['off', 'on']), pump('35'), climate(RAD, 'heating', '20.8')] },
  'separated three-pipe monobloc': { config: separatedConfig('buffer_3', { unit: { kind: 'monobloc' } }),
    rows: [...plantRows('Idle', '19', '36', '0'), ...common({ flow: '31.0', ret: '30.9' }), ...ufhRows(['off', 'on']),
      pump('35'), climate(RAD, 'heating', '20.8')] },
  'separated header': { config: separatedConfig('header', { entities: headerEntities, dhw: { enabled: true, litres: 200 } }),
    rows: [...plantRows('Heating', '1550', '36', '5.0'), ...common({}), ...ufhRows(['on', 'off']), pump('3'), climate(RAD, 'idle', '20.8')] },
  'separated boiler': { config: separatedConfig('buffer', { source: 'boiler', entities: boilerEntities }),
    rows: [...boilerRows('on', 'on', '62.0', '48.5'), [E.secondary_pump_power, '36', 'W'], ...common({}), ...ufhRows(['off', 'on']),
      pump('35'), climate(RAD, 'heating', '20.8')] },
  // the boiler diverter charges the cylinder: the separator's source side rests, the distribution keeps running
  'separated boiler DHW': { config: separatedConfig('header', { source: 'boiler', dhw: { enabled: true, litres: 200 }, entities: boilerDhwEntities }),
    rows: [...boilerRows('on', 'on', '68.5', '55.0'), [BOILER_DIVERTER, 'on'], [E.secondary_pump_power, '36', 'W'],
      ...common({ dhwT: '49.0', dhwB: '42.5' }), ...ufhRows(['off', 'on']), pump('35'), climate(RAD, 'heating', '20.8')] },
  // heat pump heating the two-pipe buffer, boiler off
  'separated hybrid': { config: separatedConfig('buffer_2', { source: 'hybrid', dhw: { enabled: true, litres: 200 }, entities: hybridEntities }),
    rows: [...plantRows('Heating', '1550', '36', '5.0'), ...boilerRows('off', 'off', '31.5', '30.8'), ...common({}),
      ...ufhRows(['off', 'on']), pump('35'), climate(RAD, 'heating', '20.8')] },
  // heat pump charging the cylinder while the boiler heats the four-port buffer
  'hybrid both running': { config: separatedConfig('buffer', { source: 'hybrid', unit: { kind: 'monobloc' }, dhw: { enabled: true, litres: 200 },
    entities: hybridEntities }),
    rows: [...plantRows('DHW', '2400', '36', '6.1'), ...boilerRows('on', 'on', '60.5', '47.0'),
      ...common({ flow: '47.8', ret: '43.9', dhwT: '44.8', dhwB: '41.2', bufT: '52.0', bufB: '41.5' }), ...ufhRows(['off', 'on']),
      pump('35'), climate(RAD, 'heating', '20.8')] },
  // minimum mode: two sensors only, the headline numbers hide themselves
  minimum: { config: { template: 'direct', entities: { flow_temp: 'sensor.ecodan_flow_temperature', duty: 'sensor.ecodan_operation' } },
    rows: [['sensor.ecodan_flow_temperature', '36.5', '°C'], ['sensor.ecodan_operation', 'heating']] },
  // first run: no sensors mapped, a MELCloud device in the registry; "show editor" opens the setup wizard
  'setup wizard': { config: { template: 'buffered', entities: {} }, rows: WIZ_ROWS, registry: WIZ_REGISTRY },
  'direct defrost': { config: directCylinderConfig, rows: directRows('Defrost', '1900', '0', { flow: '27.5', ret: '29.0', out: '-1.5', rad: 'idle' }) },
  'boiler only': { config: boilerOnlyConfig, rows: [...boilerRows('on', 'on', '63.5', '49.0'), [E.secondary_pump_power, '36', 'W'],
    ...common({}), ...ufhRows(['off', 'on']), pump('35'), climate(RAD, 'heating', '20.8')] },
  // one sample per boiler fuel (gas and electric on the wall, oil and pellet on the floor); pellet at 30 % and off
  'boiler gas': { config: fuelSamples.gas, rows: burnerRows(true, '100', ['6.2', 'm³']) },
  'boiler electric': { config: fuelSamples.electric, rows: burnerRows(true, '100', ['24.0', 'kWh']) },
  'boiler oil': { config: fuelSamples.oil, rows: burnerRows(true, '100', ['5.4', 'L']) },
  'boiler pellet': { config: fuelSamples.pellet, rows: burnerRows(true, '100', ['12.0', 'kg']) },
  'pellet 30 %': { config: fuelSamples.pellet, rows: burnerRows(true, '30', ['12.0', 'kg']) },
  'pellet off': { config: fuelSamples.pellet, rows: burnerRows(false, '0', ['12.0', 'kg']) },
  'pellet hybrid': { config: pelletHybridConfig, rows: [...plantRows('Idle', '19', '36', '0'), ...burnerRows(true, '70', ['9.5', 'kg'])] },
  // defrost on the default plant: the pill's (i) and the blue info banner
  defrost: { rows: [...plantRows('Defrost', '1900', '36', '0'), ...common({ flow: '27.5', ret: '29.0', out: '-1.5' }),
    ...ufhRows(['off', 'on']), pump('35'), ...direct('heating', 'idle', 'off')] },
  // one offline sensor plus the backup heater: the banner shows the first item and "+1 more"
  alerts: { config: alertsConfig, rows: [...plantRows('Heating', '3900', '36', '5.1'), ...common({ out: 'unavailable', flow: '35.0', ret: '31.2' }),
    [AUX, 'on'], ...ufhRows(['off', 'on']), pump('35'), ...direct('heating', 'heating', 'on')] },
};

const toHass = (rows: Row[], registry?: Sample['registry']): HomeAssistant => ({
  ...registry,
  states: Object.fromEntries(rows.map(([id, state, unit, attrs]) =>
    [id, { entity_id: id, state, attributes: { ...(unit ? { unit_of_measurement: unit } : {}), ...attrs } }])),
});

const card = document.getElementById('card') as HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant };
let current: object = config;
/** The card's hass setter has no getter: keep the last one for the editor. */
let devHass: HomeAssistant = { states: {} };
card.setConfig(config);
const bar = document.getElementById('bar')!;
for (const [name, sample] of Object.entries(SCENES)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = () => {
    bar.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    const c = sample.config ?? config;
    if (c !== current) { current = c; card.setConfig(c); }
    devHass = toHass(sample.rows, sample.registry);
    card.hass = devHass;
  };
  bar.appendChild(b);
}
(bar.firstChild as HTMLButtonElement).click();

// ---- Editor preview: "show editor" mounts the visual editor in a 500 px box (HA's dialog width) beside the card.
// Edits re-render the card, as in HA: config-changed → card.setConfig + editor.setConfig.
const editorBox = document.getElementById('editor-box')!;
type EditorEl = HTMLElement & { setConfig(c: unknown): void; hass?: HomeAssistant };
let editor: EditorEl | undefined;
const toggle = document.createElement('button');
toggle.className = 'tool';
toggle.textContent = 'show editor';
toggle.onclick = () => {
  if (!editor) {
    editor = document.createElement('heat-pump-3d-card-editor') as EditorEl;
    editor.addEventListener('config-changed', (e) => {
      const next = (e as CustomEvent).detail.config;
      editor!.setConfig(next);
      try { current = next; card.setConfig(next); } catch (err) { console.warn(err); }
    });
    editorBox.appendChild(editor);
  }
  editor.setConfig(current);
  editor.hass = devHass;
  editorBox.hidden = !editorBox.hidden;
  toggle.textContent = editorBox.hidden ? 'show editor' : 'hide editor';
  toggle.classList.toggle('on', !editorBox.hidden);
};
bar.appendChild(toggle);
// Scene buttons swap the config: keep an open editor in step.
bar.addEventListener('click', (e) => {
  if (editor && e.target !== toggle && (e.target as HTMLElement).tagName === 'BUTTON') { editor.setConfig(current); editor.hass = devHass; }
});
