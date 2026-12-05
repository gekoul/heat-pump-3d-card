/** Dev harness: George's plant config with sample states. Not shipped. */
(globalThis as { HP3D_ASSET_BASE?: string }).HP3D_ASSET_BASE = '/assets/';
import '../src/heat-pump-3d-card';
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

const config = {
  type: 'custom:heat-pump-3d-card',
  template: 'buffered',
  secondary_pump: true,
  mixing_valve: true,
  dhw: { litres: 300, immersion: true },
  buffer: { litres: 500 },
  zones: ['Attic', 'Bedrooms', 'Ground floor', 'Living room'].map((name, i) => ({
    name, type: 'underfloor', control: ZONES[i], temperature: TEMPS[i],
  })),
  // To try the wall emitters, swap two zones (circuit 'mixed' until the direct circuit lands), e.g.:
  //   zones[1] = { name: 'Bedrooms', type: 'radiator', circuit: 'mixed', control: ZONES[1], temperature: TEMPS[1] }
  //   zones[2] = { name: 'Ground floor', type: 'fan_coil', circuit: 'mixed', control: ZONES[2], temperature: TEMPS[2] }
  entities: { ...E },
  // Daily values only (George, 2026-12-01). Outside temperature stays on the outdoor unit, not on the floor.
  statistics: [
    { entity: 'sensor.heat_pump_energy_today', name: 'Electricity today' },
    { entity: 'sensor.heat_pump_heat_today', name: 'Heat produced today' },
    { entity: 'sensor.heat_pump_space_cop_today', name: 'Space COP today' },
    { entity: 'sensor.heat_pump_space_heat_today', name: 'Space heating today' },
    { entity: 'sensor.heat_pump_dhw_heat_today', name: 'Hot water today' },
    { entity: 'sensor.heat_pump_runtime_today', name: 'Runtime today' },
  ],
};
const STATS: Row[] = [
  ['sensor.heat_pump_energy_today', '12.46', 'kWh'], ['sensor.heat_pump_heat_today', '38.9', 'kWh'],
  ['sensor.heat_pump_space_cop_today', '3.21'], ['sensor.heat_pump_space_heat_today', '31.2', 'kWh'],
  ['sensor.heat_pump_dhw_heat_today', '7.7', 'kWh'], ['sensor.heat_pump_runtime_today', '7.4', 'h'],
];

type Row = [string, string, string?];
const common = (o: Partial<Record<string, string>>): Row[] => [
  [E.outdoor_temp, o.out ?? '6.2', '°C'], [E.flow_temp, o.flow ?? '34.1', '°C'], [E.return_temp, o.ret ?? '30.6', '°C'],
  [E.dhw_top, o.dhwT ?? '46.2', '°C'], [E.dhw_bottom, o.dhwB ?? '39.0', '°C'],
  [E.buffer_top, o.bufT ?? '33.4', '°C'], [E.buffer_bottom, o.bufB ?? '29.8', '°C'],
];
const zones = (z: string[]): Row[] => [
  ...ZONES.map((id, i) => [id, z[i]] as Row),
  ...TEMPS.map((id, i) => [id, ['18.6', '21.2', '20.4', '21.8'][i], '°C'] as Row),
  ...STATS,
];
const SCENES: Record<string, Row[]> = {
  heating: [[E.duty, 'Heating'], [E.power, '1620', 'W'], [E.secondary_pump_power, '36', 'W'], [E.heat_output, '5.3', 'kW'],
    ...common({}), ...zones(['off', 'on', 'off', 'on'])],
  'DHW charge': [[E.duty, 'DHW'], [E.power, '2400', 'W'], [E.secondary_pump_power, '34', 'W'], [E.heat_output, '6.1', 'kW'],
    ...common({ flow: '47.8', ret: '43.9', dhwT: '44.8', dhwB: '41.2', bufT: '32.9', bufB: '29.5' }), ...zones(['off', 'on', 'off', 'off'])],
  idle: [[E.duty, 'Idle'], [E.power, '19', 'W'], [E.secondary_pump_power, '3', 'W'], [E.heat_output, '0', 'kW'],
    ...common({ flow: '31.0', ret: '30.9' }), ...zones(['off', 'on', 'off', 'off'])],
  'zone open, Wilo idle': [[E.duty, 'Heating'], [E.power, '1500', 'W'], [E.secondary_pump_power, '5', 'W'], [E.heat_output, '4.9', 'kW'],
    ...common({}), ...zones(['on', 'on', 'off', 'off'])],
  'sensor dropout': [[E.duty, 'Heating'], [E.power, 'unavailable'], [E.secondary_pump_power, '36', 'W'], [E.heat_output, 'unavailable'],
    ...common({ out: 'unavailable', dhwT: 'unavailable' }), ...zones(['off', 'on', 'off', 'on'])],
};

const toHass = (rows: Row[]): HomeAssistant => ({
  states: Object.fromEntries(rows.map(([id, state, unit]) => [id, { entity_id: id, state, attributes: unit ? { unit_of_measurement: unit } : {} }])),
});

const card = document.getElementById('card') as HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant };
card.setConfig(config);
const bar = document.getElementById('bar')!;
for (const name of Object.keys(SCENES)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = () => {
    bar.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    card.hass = toHass(SCENES[name]);
  };
  bar.appendChild(b);
}
(bar.firstChild as HTMLButtonElement).click();
