import { describe, expect, it } from 'vitest';
import type { RoleName } from '../src/config';
import { validateConfig } from '../src/config';
import { PRESETS } from '../src/presets';
import { detectPreset, proposeRoles } from '../src/presets/match';
import { deriveState } from '../src/state/derive';
import { readNumber } from '../src/state/read';
import { makeHass, type Ent } from './preset-hass';

const ALL: RoleName[] = ['outdoor_temp', 'flow_temp', 'flow_target', 'return_temp', 'power', 'heat_output', 'duty', 'diverter',
  'primary_pump', 'compressor_running', 'defrost', 'auxiliary_heat', 'primary_flow_rate', 'dhw_top', 'dhw_bottom', 'buffer_top',
  'boiler_running', 'boiler_pump', 'boiler_supply', 'boiler_return'];

function run(ents: Record<string, Ent>, device?: string) {
  const h = makeHass(ents);
  const preset = detectPreset(h, device, PRESETS);
  const out = proposeRoles(h, device, preset, ALL);
  return { preset, map: Object.fromEntries(out.proposals.map((p) => [p.role, p.entity])), out };
}

describe('presets', () => {
  it('melcloud', () => {
    const k = (key: string, device = 'mel', dc = 'temperature', unit = '°C'): Ent => ({ key, device, platform: 'melcloud', dc, unit });
    const { preset, map } = run({
      'sensor.ecodan_outside_temperature': k('outside_temperature'),
      'sensor.ecodan_flow_temperature': k('flow_temperature'),
      'sensor.ecodan_zone_1_flow_temperature': k('flow_temperature', 'mel_zone1'),
      'sensor.ecodan_return_temperature': k('return_temperature'),
      'sensor.ecodan_tank_temperature': k('tank_temperature'),
      'binary_sensor.ecodan_water_pump_1': { key: 'water_pump_status', device: 'mel', platform: 'melcloud', state: 'on' },
      'binary_sensor.ecodan_immersion_heater': { key: 'immersion_heater_status', device: 'mel', platform: 'melcloud', state: 'off' },
    }, 'mel');
    expect(preset?.id).toBe('melcloud');
    expect(map).toMatchObject({
      outdoor_temp: 'sensor.ecodan_outside_temperature', flow_temp: 'sensor.ecodan_flow_temperature',
      return_temp: 'sensor.ecodan_return_temperature', dhw_top: 'sensor.ecodan_tank_temperature',
      primary_pump: 'binary_sensor.ecodan_water_pump_1', auxiliary_heat: 'binary_sensor.ecodan_immersion_heater',
    });
  });

  it('nibe_local_and_disabled_hint', () => {
    const c = (id: string, unit = '°C', state = '30'): [string, Ent] => [id, { device: 'nb', platform: 'nibe_heatpump', unit, state }];
    const { preset, map } = run(Object.fromEntries([
      c('sensor.bt1_outdoor_temperature_40004'), c('sensor.bt2_supply_temp_s1_40008'), c('sensor.calc_supply_s1_43009'),
      c('sensor.eb100_ep14_bt3_return_temp_40012'), c('sensor.bt7_hw_top_40013'), c('sensor.bt6_hw_load_40014'),
      c('sensor.prio_43086', '', 'Hot Water'), c('sensor.compressor_frequency_actual_43136', 'Hz', '45'),
      c('sensor.int_el_add_power_43084', 'kW', '0'), c('sensor.bf1_ep14_flow_40072', 'l/m', '18'),
      c('sensor.supply_pump_speed_ep14_43437', '%', '60'), c('sensor.compr_in_power_43141', 'kW', '1.2'),
    ]), 'nb');
    expect(preset?.id).toBe('nibe_heatpump');
    expect(preset?.disabledHint).toBe(true);
    expect(preset?.dhw_when).toEqual(['Hot Water']);
    expect(map).toMatchObject({
      outdoor_temp: 'sensor.bt1_outdoor_temperature_40004', flow_temp: 'sensor.bt2_supply_temp_s1_40008',
      flow_target: 'sensor.calc_supply_s1_43009', return_temp: 'sensor.eb100_ep14_bt3_return_temp_40012',
      dhw_top: 'sensor.bt7_hw_top_40013', dhw_bottom: 'sensor.bt6_hw_load_40014', duty: 'sensor.prio_43086',
      compressor_running: 'sensor.compressor_frequency_actual_43136', auxiliary_heat: 'sensor.int_el_add_power_43084',
      primary_flow_rate: 'sensor.bf1_ep14_flow_40072', primary_pump: 'sensor.supply_pump_speed_ep14_43437',
      power: 'sensor.compr_in_power_43141',
    });
  });

  it('myuplink_duty', () => {
    const { preset, map } = run({
      'sensor.f730_priority': { key: 'priority', device: 'mu', platform: 'myuplink', state: 'Hot water' },
    }, 'mu');
    expect(preset?.id).toBe('myuplink');
    expect(map.duty).toBe('sensor.f730_priority');
  });

  it('heishamon_text_valve_goes_to_rule', () => {
    const p = 'panasonic_heat_pump_main_';
    const { preset, map, out } = run({
      [`sensor.${p}outside_temp`]: { unit: '°C' }, [`sensor.${p}main_outlet_temp`]: { unit: '°C' },
      [`sensor.${p}main_target_temp`]: { unit: '°C' }, [`sensor.${p}main_inlet_temp`]: { unit: '°C' },
      [`sensor.${p}heat_power_consumption`]: { unit: 'W' }, [`sensor.${p}heat_power_production`]: { unit: 'W' },
      [`sensor.${p}threeway_valve_state`]: { state: 'Room' }, [`binary_sensor.${p}pump_duty`]: { state: 'on' },
      [`sensor.${p}pump_flow`]: { unit: 'L/min' }, [`sensor.${p}compressor_freq`]: { unit: 'Hz' },
      [`binary_sensor.${p}internal_heater_state`]: { state: 'off' }, [`sensor.${p}dhw_temp`]: { unit: '°C' },
      [`sensor.${p}buffer_temp`]: { unit: '°C' },
    });
    expect(preset?.id).toBe('heishamon');
    expect(map.diverter).toBeUndefined();
    expect(out.rules?.diverter).toEqual({ entity: `sensor.${p}threeway_valve_state`, dhw_when: ['Tank'] });
    expect(map).toMatchObject({
      outdoor_temp: `sensor.${p}outside_temp`, flow_temp: `sensor.${p}main_outlet_temp`, flow_target: `sensor.${p}main_target_temp`,
      return_temp: `sensor.${p}main_inlet_temp`, power: `sensor.${p}heat_power_consumption`, heat_output: `sensor.${p}heat_power_production`,
      primary_pump: `binary_sensor.${p}pump_duty`, primary_flow_rate: `sensor.${p}pump_flow`, compressor_running: `sensor.${p}compressor_freq`,
      auxiliary_heat: `binary_sensor.${p}internal_heater_state`, dhw_top: `sensor.${p}dhw_temp`, buffer_top: `sensor.${p}buffer_temp`,
    });
  });

  it('ems_esp', () => {
    const { preset, map } = run({
      'sensor.boiler_outdoortemp': { unit: '°C' }, 'sensor.boiler_hptc1': { unit: '°C' }, 'sensor.boiler_curflowtemp': { unit: '°C' },
      'number.boiler_selflowtemp': { unit: '°C' }, 'sensor.boiler_hptc0': { unit: '°C' }, 'sensor.boiler_rettemp': { unit: '°C' },
      'sensor.boiler_hpcurrpower': { unit: 'W' }, 'sensor.boiler_hpactivity': { state: 'hot water' },
      'switch.boiler_primepump': { state: 'on' }, 'sensor.boiler_pc0lpm': { unit: 'l/min' },
      'binary_sensor.boiler_hpcompon': { state: 'on' }, 'switch.boiler_auxheater': { state: 'off' },
      'sensor.boiler_dhw_curtemp': { unit: '°C' }, 'binary_sensor.boiler_burngas': { state: 'off' },
      'binary_sensor.boiler_heatingpump': { state: 'off' },
    });
    expect(preset?.id).toBe('ems_esp');
    expect(preset?.dhw_when).toEqual(['hot water']);
    expect(map).toMatchObject({
      outdoor_temp: 'sensor.boiler_outdoortemp', flow_temp: 'sensor.boiler_hptc1', flow_target: 'number.boiler_selflowtemp',
      return_temp: 'sensor.boiler_hptc0', power: 'sensor.boiler_hpcurrpower', duty: 'sensor.boiler_hpactivity',
      primary_pump: 'switch.boiler_primepump', primary_flow_rate: 'sensor.boiler_pc0lpm', compressor_running: 'binary_sensor.boiler_hpcompon',
      auxiliary_heat: 'switch.boiler_auxheater', dhw_top: 'sensor.boiler_dhw_curtemp', boiler_running: 'binary_sensor.boiler_burngas',
      boiler_supply: 'sensor.boiler_curflowtemp', boiler_return: 'sensor.boiler_rettemp', boiler_pump: 'binary_sensor.boiler_heatingpump',
    });
  });

  it('espaltherma_is_guess_only', () => {
    const h = makeHass({
      'sensor.espaltherma_outdoor_air_temp': { unit: '°C' }, 'sensor.espaltherma_outlet_buhr2t': { unit: '°C' },
      'sensor.espaltherma_inlet_temperaturer4t': { unit: '°C' }, 'sensor.espaltherma_dhw_temperaturer5t': { unit: '°C' },
      'sensor.espaltherma_operation_mode': { state: 'Heating' },
    });
    const preset = detectPreset(h, undefined, PRESETS);
    expect(preset?.id).toBe('espaltherma');
    const out = proposeRoles(h, undefined, preset, ALL);
    expect(out.proposals.every((p) => p.source === 'guess')).toBe(true);
    expect(Object.fromEntries(out.proposals.map((p) => [p.role, p.entity]))).toMatchObject({
      outdoor_temp: 'sensor.espaltherma_outdoor_air_temp', flow_temp: 'sensor.espaltherma_outlet_buhr2t',
      return_temp: 'sensor.espaltherma_inlet_temperaturer4t', dhw_top: 'sensor.espaltherma_dhw_temperaturer5t',
      duty: 'sensor.espaltherma_operation_mode',
    });
  });

  it('flow_units_nibe_and_ems', () => {
    const h = makeHass({ 'sensor.a': { unit: 'l/m', state: '18' }, 'sensor.b': { unit: 'l/min', state: '12' } });
    expect(readNumber(h, 'sensor.a', 'flow_lpm')).toBe(18);
    expect(readNumber(h, 'sensor.b', 'flow_lpm')).toBe(12);
  });

  it('derive_maps_hot_water_and_heat', () => {
    const cfg = validateConfig({ template: 'direct', entities: { duty: 'sensor.d' } });
    const at = (state: string) => deriveState(cfg, makeHass({ 'sensor.d': { state } })).mode;
    expect(at('hot water')).toBe('dhw');
    expect(at('Heat')).toBe('heating');
  });
});
