// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { circuitFlowOn } from '../src/scene/circuits';
import { plantParts, primaryFlowOn } from '../src/scene/plant';
import { buildModel, roleEntity } from '../src/schematic/model';
import { deriveState } from '../src/state/derive';
import { t } from '../src/i18n';
import { makeHass, type Ent } from './preset-hass';

const ZONES = [
  { name: 'Attic', type: 'underfloor', control: 'switch.attic', temperature: 'sensor.attic' },
  { name: 'Lounge', type: 'fan_coil', control: 'climate.lounge' },
];
const ENTITIES = { duty: 'sensor.duty', compressor_running: 'binary_sensor.comp', primary_pump: 'binary_sensor.pump',
  secondary_pump_running: 'binary_sensor.sec', boiler_running: 'binary_sensor.boiler', flow_temp: 'sensor.flow' };
const BASE = { entities: ENTITIES, zones: ZONES, mixing_valve: true, circuits: { direct: { pump: 'binary_sensor.direct' } } };
const PLANTS = [
  { template: 'buffered' }, { template: 'heating_only' }, { template: 'direct', dhw: { enabled: true } },
  ...['heat_pump', 'boiler', 'hybrid'].map((source) => ({ template: 'separated', source, dhw: { enabled: true } })),
];
const live = (duty: string, on = 'on'): Record<string, Ent> => ({
  'sensor.duty': { state: duty }, 'binary_sensor.comp': { state: on }, 'binary_sensor.pump': { state: on },
  'binary_sensor.sec': { state: on }, 'binary_sensor.direct': { state: on }, 'binary_sensor.boiler': { state: on },
  'switch.attic': { state: 'on' }, 'sensor.attic': { state: '20.5', unit: '°C' }, 'sensor.flow': { state: '35', unit: '°C' },
});

describe('schematic model', () => {
  it('converts mixed sensor units once and keeps state in Celsius', () => {
    const cfg = validateConfig({ ...BASE, template: 'buffered', temperature_unit: 'F' });
    const state = deriveState(cfg, makeHass({ ...live('Heating'), 'sensor.flow': { state: '104', unit: '°F' } }));
    const model = buildModel(cfg, state, 'en');
    expect(state.temps.flow).toBeCloseTo(40);
    expect(model.temps.flow).toBe('104.0 °F');
    expect(model.zones[0].value).toBe('68.9 °F');
  });

  it('flow_equals_the_3d_rules', () => {
    const cases = [...['Heating', 'DHW', 'Cooling', 'Defrost'].map((d) => live(d)), live('Idle', 'off'), {}];
    let moving = 0;
    for (const plant of PLANTS) for (const states of cases) {
      const cfg = validateConfig({ ...BASE, ...plant });
      const s = deriveState(cfg, makeHass(states));
      const m = buildModel(cfg, s, 'en');
      expect(m.on).toMatchObject({ ...circuitFlowOn(s), ...primaryFlowOn(plantParts(cfg), s) });
      s.zones.forEach((z, i) => {
        expect(m.on[`zone_${i}_flow`]).toBe(z.flowing);
        expect(m.on[`zone_${i}_return`]).toBe(z.flowing);
      });
      if (m.on.zone_0_flow) moving++;
      expect(m.cooling).toBe(s.mode === 'cooling');
    }
    expect(moving).toBeGreaterThan(5);
  });

  it('without_state_nothing_moves', () => {
    for (const plant of PLANTS) {
      const m = buildModel(validateConfig({ ...BASE, ...plant }), undefined, 'en');
      expect(Object.keys(m.on).length).toBeGreaterThan(4);
      expect(Object.values(m.on).every((v) => v === false)).toBe(true);
      expect(m.temps.flow).toBe('—');
      expect([m.flame, m.compressor, m.mixedPump, m.directPump]).toEqual([0, false, false, false]);
      expect(m.zones.map((z) => z.name)).toEqual(['Attic', 'Lounge']);
    }
  });

  it('mixing_valve_follows_the_setting', () => {
    const valve = (o: object) => buildModel(validateConfig({ template: 'buffered', ...o }), undefined, 'en').mixingValve;
    expect(valve({ mixing_valve: true, zones: [ZONES[0]] })).toBe(true);
    expect(valve({ mixing_valve: false, zones: [ZONES[0]] })).toBe(false);
    expect(valve({ mixing_valve: true, zones: [ZONES[1]] })).toBe(false);
  });

  it('zones_keep_their_config_index', () => {
    const cfg = validateConfig({ template: 'buffered', zones: [
      { name: 'A', type: 'radiator', control: 'climate.a' }, { name: 'B', type: 'underfloor', control: 'switch.b' }] });
    const m = buildModel(cfg, undefined, 'en');
    expect(m.zones.map((z) => [z.index, z.name, z.circuit])).toEqual([[0, 'A', 'direct'], [1, 'B', 'mixed']]);
    expect(roleEntity(cfg, 'zone_1')).toBe('switch.b');
    const direct = buildModel(validateConfig({ template: 'direct', zones: [{ name: 'A', type: 'radiator' }] }), undefined, 'en');
    expect(direct.zones[0].circuit).toBe('primary');
  });

  it('empty_zone_name_falls_back', () => {
    const cfg = validateConfig({ template: 'buffered', zones: [{ name: '', type: 'radiator' }] });
    expect(buildModel(cfg, undefined, 'en').zones[0].name).toBe('Zone 1');
    expect(buildModel(cfg, undefined, 'el').zones[0].name).toBe(t('el', 'common.zone', { n: 1 }));
  });

  it('unmixed_label_is_never_guessed', () => {
    const cfg = validateConfig({ ...BASE, template: 'buffered' });
    const label = (states: Record<string, Ent>) => buildModel(cfg, deriveState(cfg, makeHass(states)), 'en').directFlow;
    expect(label({})).toBe(t('en', 'common.noData'));
    expect(label(live('Heating'))).toBe(t('en', 'chip.running'));
    expect(buildModel(validateConfig({ template: 'buffered', zones: [ZONES[0]] }), undefined, 'en').directFlow).toBeNull();
  });

  it('roles_need_an_entity', () => {
    const roles = (entities: object) => buildModel(validateConfig({ template: 'buffered', entities }), undefined, 'en').roles;
    expect(roles({ dhw_top: 'sensor.dhw' }).dhw).toBe(true);
    expect(roles({}).dhw).toBe(false);
  });

  it('hybrid_boiler_lists_its_mapped_readings', () => {
    const cfg = validateConfig({ template: 'separated', source: 'hybrid', boiler: { fuel: 'pellet' },
      entities: { boiler_supply: 'sensor.bs', pellet_level: 'sensor.level' } });
    const m = buildModel(cfg, deriveState(cfg, makeHass({ 'sensor.bs': { state: '60', unit: '°C' }, 'sensor.level': { state: '40', unit: '%' } })), 'en');
    expect(m.boilerReadings.map((r) => [r.id, r.value])).toEqual([['boiler_supply', '60.0 °C'], ['pellet_level', '40 %']]);
    expect([m.fuel, m.pelletLevel]).toEqual(['pellet', 40]);
  });
});
