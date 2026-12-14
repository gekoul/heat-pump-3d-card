import { describe, expect, it } from 'vitest';
import { applySetup } from '../src/presets/apply';
import { guessRoles } from '../src/presets/generic';
import { candidates, detectPreset, proposeRoles } from '../src/presets/match';
import type { Preset } from '../src/presets/types';
import { makeHass } from './preset-hass';

const KEYED: Preset = {
  id: 'kp', name: 'Keyed', platforms: ['kplat'], sure: true,
  roles: { flow_temp: [{ key: 'flow_temperature' }], outdoor_temp: [{ key: 'outside_temperature' }], power: [{ id: /_power$/ }] },
};

describe('matching', () => {
  const h = makeHass({
    'sensor.main_flow': { key: 'flow_temperature', device: 'd1', platform: 'kplat', unit: '°C', dc: 'temperature' },
    'sensor.zone_flow': { key: 'flow_temperature', device: 'd2', platform: 'kplat', unit: '°C', dc: 'temperature' },
    'sensor.main_outside': { key: 'outside_temperature', device: 'd1', platform: 'kplat', unit: '°C', dc: 'temperature' },
    'sensor.main_power': { device: 'd1', platform: 'kplat', unit: 'W', dc: 'power' },
    'sensor.kitchen_temp': { unit: '°C', dc: 'temperature' },
  });

  it('candidates_limited_to_device', () => {
    expect(candidates(h, 'd1').sort()).toEqual(['sensor.main_flow', 'sensor.main_outside', 'sensor.main_power']);
    const { proposals } = proposeRoles(h, 'd1', KEYED, ['flow_temp']);
    expect(proposals).toEqual([{ role: 'flow_temp', entity: 'sensor.main_flow', source: 'preset' }]);
  });

  it('key_matcher_hits_translation_key', () => {
    expect(proposeRoles(h, 'd1', KEYED, ['outdoor_temp']).proposals[0].entity).toBe('sensor.main_outside');
  });

  it('id_matcher_hits_entity_id', () => {
    expect(proposeRoles(h, 'd1', KEYED, ['power']).proposals[0].entity).toBe('sensor.main_power');
  });

  it('entity_used_once', () => {
    const p: Preset = { id: 'x', name: 'X', platforms: ['kplat'], sure: true,
      roles: { flow_temp: [{ id: /main_flow/ }], return_temp: [{ id: /main_flow/ }] } };
    const { proposals } = proposeRoles(h, 'd1', p, ['flow_temp', 'return_temp']);
    expect(proposals.map((x) => x.role)).toEqual(['flow_temp']);
  });

  it('detect_by_platform_then_by_id_hits', () => {
    expect(detectPreset(h, 'd1', [KEYED])?.id).toBe('kp');
    const mq: Preset = { id: 'mq', name: 'MQ', platforms: [], anyEntity: true, sure: true,
      roles: { flow_temp: [{ id: /^sensor\.mq_flow$/ }], return_temp: [{ id: /^sensor\.mq_ret$/ }], power: [{ id: /^sensor\.mq_pw$/ }] } };
    const m = makeHass({ 'sensor.mq_flow': {}, 'sensor.mq_ret': {}, 'sensor.mq_pw': {} });
    expect(detectPreset(m, undefined, [KEYED, mq])?.id).toBe('mq');
    expect(detectPreset(makeHass({ 'sensor.mq_flow': {} }), undefined, [mq])).toBeUndefined();
  });

  it('sure_false_proposals_are_guesses', () => {
    const loose = { ...KEYED, sure: false };
    expect(proposeRoles(h, 'd1', loose, ['flow_temp']).proposals[0].source).toBe('guess');
  });
});

describe('generic guess', () => {
  it('guess_only_with_single_winner', () => {
    const h = makeHass({
      'sensor.a_outlet_temp': { unit: '°C', dc: 'temperature' },
      'sensor.b_outlet_temp': { unit: '°C', dc: 'temperature' },
    });
    expect(guessRoles(h, Object.keys(h.states), ['flow_temp'])).toEqual([]);
  });

  it('guess_flow_temp_by_keyword', () => {
    const h = makeHass({
      'sensor.x_leaving_water_temperature': { unit: '°C', dc: 'temperature' },
      'sensor.x_return_water_temperature': { unit: '°C', dc: 'temperature' },
      'sensor.x_outdoor_temperature': { unit: '°C', dc: 'temperature' },
      'sensor.x_power': { unit: 'W', dc: 'power' },
    });
    const got = Object.fromEntries(guessRoles(h, Object.keys(h.states), ['flow_temp', 'return_temp', 'outdoor_temp', 'power'])
      .map((p) => [p.role, [p.entity, p.source]]));
    expect(got).toEqual({
      flow_temp: ['sensor.x_leaving_water_temperature', 'guess'],
      return_temp: ['sensor.x_return_water_temperature', 'guess'],
      outdoor_temp: ['sensor.x_outdoor_temperature', 'guess'],
      power: ['sensor.x_power', 'guess'],
    });
  });

  it('guess_needs_matching_unit', () => {
    const h = makeHass({ 'sensor.flow_rate': { unit: 'L/min' } });
    expect(guessRoles(h, ['sensor.flow_rate'], ['flow_temp'])).toEqual([]);
    expect(guessRoles(h, ['sensor.flow_rate'], ['primary_flow_rate'])[0]?.entity).toBe('sensor.flow_rate');
  });

  it('preset_then_guess_for_the_rest', () => {
    const h = makeHass({
      'sensor.main_flow': { key: 'flow_temperature', device: 'd1', platform: 'kplat', unit: '°C', dc: 'temperature' },
      'sensor.main_return_temperature': { device: 'd1', platform: 'kplat', unit: '°C', dc: 'temperature' },
    });
    const { proposals } = proposeRoles(h, 'd1', KEYED, ['flow_temp', 'return_temp']);
    expect(proposals).toEqual([
      { role: 'flow_temp', entity: 'sensor.main_flow', source: 'preset' },
      { role: 'return_temp', entity: 'sensor.main_return_temperature', source: 'guess' },
    ]);
  });
});

describe('applySetup', () => {
  const base = { type: 'custom:heat-pump-3d-card', template: 'buffered', entities: { flow_temp: 'sensor.mine' }, zones: [], custom_key: 1 };
  const proposals = [
    { role: 'flow_temp' as const, entity: 'sensor.new_flow', source: 'preset' as const },
    { role: 'power' as const, entity: 'sensor.new_power', source: 'guess' as const },
  ];

  it('apply_fill_empty_keeps_existing', () => {
    const c = applySetup(base, { proposals, replace: false });
    expect(c.entities).toEqual({ flow_temp: 'sensor.mine', power: 'sensor.new_power' });
    expect(c.custom_key).toBe(1);
  });

  it('apply_replace_overwrites', () => {
    expect(applySetup(base, { proposals, replace: true }).entities.flow_temp).toBe('sensor.new_flow');
  });

  it('apply_writes_diverter_rule_not_role', () => {
    const c = applySetup(base, { proposals: [], rules: { diverter: { entity: 'sensor.valve', dhw_when: ['Tank'] } }, replace: false });
    expect(c.rules.diverter).toEqual({ entity: 'sensor.valve', dhw_when: ['Tank'] });
    expect(c.entities.diverter).toBeUndefined();
  });

  it('apply_dhw_when_keeps_rule_entity', () => {
    const c = applySetup({ ...base, rules: { diverter: { entity: 'duty' } } }, { proposals: [], dhwWhen: ['hot water'], replace: false });
    expect(c.rules.diverter).toEqual({ entity: 'duty', dhw_when: ['hot water'] });
  });

  it('apply_sets_template_zones_preset', () => {
    const withZone = { ...base, zones: [{ name: 'Kitchen', type: 'radiator', circuit: 'direct', control: 'switch.k' }] };
    const c = applySetup(withZone, {
      proposals: [], presetId: 'melcloud', template: 'separated', source: 'hybrid', dhwEnabled: true, unitKind: 'monobloc',
      zones: [{ type: 'radiator' }, { type: 'underfloor' }], replace: false,
    });
    expect(c).toMatchObject({ preset: 'melcloud', template: 'separated', source: 'hybrid', dhw: { enabled: true }, unit: { kind: 'monobloc' } });
    expect(c.zones).toEqual([
      { name: 'Kitchen', type: 'radiator', circuit: 'direct', control: 'switch.k' },
      { name: 'Zone 2', type: 'underfloor', circuit: 'mixed' },
    ]);
  });
});
