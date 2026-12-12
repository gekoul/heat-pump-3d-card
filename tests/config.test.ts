import { hasSinglePrimaryRoute, isSchematicTemplate, validateConfig } from '../src/config';

describe('validateConfig', () => {
  it('missing_template_throws', () => {
    expect(() => validateConfig({ entities: {} })).toThrow(/template/);
  });

  it('unknown_template_throws', () => {
    expect(() => validateConfig({ template: 'geothermal', entities: {} })).toThrow(
      /buffered.*direct.*heating_only/,
    );
  });

  it('defaults_applied', () => {
    const c = validateConfig({ template: 'buffered', entities: {} });
    expect(c.dhw.litres).toBe(300);
    expect(c.buffer.litres).toBe(500);
    expect(c.rules.compressor_on.above).toBe(300);
    expect(c.rules.secondary_running.above).toBe(20);
  });

  it('zones_new_shape_with_defaults', () => {
    const c = validateConfig({ template: 'buffered', zones: [
      { name: 'GF', type: 'underfloor', control: 'binary_sensor.gf' },
      { name: 'Kitchen', type: 'radiator', control: 'climate.k' },
      { name: 'Living', type: 'fan_coil', control: 'fan.l', valve: 'switch.v', temperature: 'sensor.t', circuit: 'mixed' }] });
    expect(c.zones.map((z) => [z.type, z.circuit])).toEqual([['underfloor', 'mixed'], ['radiator', 'direct'], ['fan_coil', 'mixed']]);
    expect(c.zones[2]).toMatchObject({ valve: 'switch.v', temperature: 'sensor.t' });
    expect(c.circuits.direct.running_above).toBe(20);
  });
  it('legacy_underfloor_lists_migrate', () => {
    const c = validateConfig({ template: 'buffered', emitters: { underfloor: ['A', 'B'] },
      entities: { zones: ['binary_sensor.a', 'binary_sensor.b'], zone_temps: ['sensor.ta', 'sensor.tb'] } });
    expect(c.zones).toEqual([
      { name: 'A', type: 'underfloor', circuit: 'mixed', control: 'binary_sensor.a', temperature: 'sensor.ta' },
      { name: 'B', type: 'underfloor', circuit: 'mixed', control: 'binary_sensor.b', temperature: 'sensor.tb' }]);
  });
  it('legacy_fan_coils_become_no_data_zones', () => {
    const c = validateConfig({ template: 'buffered', emitters: { underfloor: [], fan_coils: ['Office'] }, entities: { zones: [] } });
    expect(c.zones).toEqual([{ name: 'Office', type: 'fan_coil', circuit: 'direct' }]);
  });
  it('legacy_count_mismatch_still_throws', () => {
    expect(() => validateConfig({ template: 'buffered', emitters: { underfloor: ['A', 'B'] }, entities: { zones: ['x.a'] } }))
      .toThrow('2 underfloor zone names but 1 zone entities');
  });
  it('new_shape_wins_over_legacy', () => {
    const c = validateConfig({ template: 'buffered', zones: [{ name: 'N', type: 'radiator' }], emitters: { underfloor: ['Old'] }, entities: { zones: ['x.o'] } });
    expect(c.zones.map((z) => z.name)).toEqual(['N']);
  });
  it('zones_max_8', () => {
    const zones = Array.from({ length: 9 }, (_, i) => ({ name: `Z${i}`, type: 'underfloor' }));
    expect(() => validateConfig({ template: 'buffered', zones })).toThrow('Heat Pump 3D Card: at most 8 zones (got 9).');
  });
  it('unknown_zone_type_names_the_zone', () => {
    expect(() => validateConfig({ template: 'buffered', zones: [{ name: 'A', type: 'underfloor' }, { name: 'B' }, { name: 'Kitchen', type: 'radiators' }] }))
      .toThrow('Heat Pump 3D Card: zone 3 ("Kitchen") has unknown type "radiators" — use underfloor, radiator or fan_coil.');
  });
  it('unknown_circuit_names_the_zone', () => {
    expect(() => validateConfig({ template: 'buffered', zones: [{ name: 'K', type: 'radiator', circuit: 'hot' }] }))
      .toThrow('Heat Pump 3D Card: zone 1 ("K") has unknown circuit "hot" — use mixed or direct.');
  });
  it('empty_entity_strings_dropped_and_direct_circuit_options', () => {
    const c = validateConfig({ template: 'buffered', zones: [{ name: 'A', control: '', temperature: '' }],
      circuits: { direct: { pump: '', running_above: 35, flow_temp: 'sensor.ft' } } });
    expect(c.zones).toEqual([{ name: 'A', type: 'underfloor', circuit: 'mixed' }]);
    expect(c.circuits.direct).toEqual({ running_above: 35, flow_temp: 'sensor.ft' });
  });

  it('statistics_defaults_and_max_8', () => {
    expect(validateConfig({ template: 'buffered', entities: {} }).statistics).toEqual([]);
    const s = validateConfig({ template: 'buffered', entities: {}, statistics: [{ entity: 'sensor.e', name: 'Energy today' }, 'sensor.f'] });
    expect(s.statistics).toEqual([{ entity: 'sensor.e', name: 'Energy today' }, { entity: 'sensor.f' }]);
    const nine = Array.from({ length: 9 }, (_, i) => ({ entity: `sensor.s${i}` }));
    expect(() => validateConfig({ template: 'buffered', entities: {}, statistics: nine })).toThrow(/8/);
  });

  it('flow_rate_is_optional', () => {
    const c = validateConfig({ template: 'buffered', entities: {}, rules: { flow_rate_lpm: 36 } });
    expect(c.rules.flow_rate_lpm).toBe(36);
    expect(validateConfig({ template: 'direct', entities: {} }).rules.flow_rate_lpm).toBeUndefined();
  });

  it('empty_zones_does_not_shadow_legacy_keys', () => {
    const c = validateConfig({ template: 'buffered', zones: [], emitters: { underfloor: ['A'] }, entities: { zones: ['binary_sensor.a'] } });
    expect(c.zones).toEqual([{ name: 'A', type: 'underfloor', circuit: 'mixed', control: 'binary_sensor.a' }]);
  });
});

it('keeps the existing four-port default and accepts tee-connected buffer layouts', () => {
  expect(validateConfig({ template: 'separated' }).separator).toBe('buffer');
  expect(validateConfig({ template: 'separated', separator: 'buffer_2' }).separator).toBe('buffer_2');
  expect(validateConfig({ template: 'separated', separator: 'buffer_3' }).separator).toBe('buffer_3');
});

describe('template routing helpers', () => {
  it('direct_is_not_a_schematic_template', () => {
    expect(isSchematicTemplate('direct')).toBe(false);
    expect(isSchematicTemplate('separated')).toBe(true);
  });
  it('single_primary_route_for_direct_without_cylinder_only', () => {
    expect(hasSinglePrimaryRoute(validateConfig({ template: 'direct' }))).toBe(true);
    expect(hasSinglePrimaryRoute(validateConfig({ template: 'direct', dhw: { enabled: true } }))).toBe(false);
    expect(hasSinglePrimaryRoute(validateConfig({ template: 'buffered' }))).toBe(false);
  });
});

describe('heating only template', () => {
  it('gets_the_buffered_secondary_defaults_and_no_hot_water', () => {
    const zones = [{ name: 'GF', type: 'underfloor' }, { name: 'Bed', type: 'radiator' }];
    const ho = validateConfig({ template: 'heating_only', zones, dhw: { enabled: true } });
    const bu = validateConfig({ template: 'buffered', zones });
    expect(ho.dhw.enabled).toBe(false);
    expect(ho.secondary_pump).toBe(true);
    expect(ho.secondary_pump).toBe(bu.secondary_pump);
    expect(validateConfig({ template: 'heating_only', secondary_pump: false }).secondary_pump).toBe(false);
    expect(validateConfig({ template: 'heating_only', mixing_valve: true }).mixing_valve).toBe(true);
    expect(ho.mixing_valve).toBe(bu.mixing_valve);
    expect(ho.zones.map((z) => z.circuit)).toEqual(bu.zones.map((z) => z.circuit));
    expect(hasSinglePrimaryRoute(ho)).toBe(true);
    expect(isSchematicTemplate('heating_only')).toBe(false);
  });
});
