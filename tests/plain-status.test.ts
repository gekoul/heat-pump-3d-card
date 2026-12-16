import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { plainStatus } from '../src/state/plain-status';
import type { Lang } from '../src/i18n';
import { makeHass, type Ent } from './preset-hass';

function status(entities: Record<string, string>, states: Record<string, Ent>, over: Record<string, unknown> = {}, lang: Lang = 'en') {
  const cfg = validateConfig({ template: 'direct', entities, ...over });
  return plainStatus(deriveState(cfg, makeHass(states), lang), cfg, lang);
}
const heating = (extra: Record<string, string> = {}, extraStates: Record<string, Ent> = {}, lang: Lang = 'en') =>
  status({ duty: 'sensor.d', ...extra }, { 'sensor.d': { state: 'heating' }, ...extraStates }, {}, lang);

describe('plainStatus', () => {
  it('heating_with_cop', () => {
    const s = heating({ cop: 'sensor.c' }, { 'sensor.c': { state: '3.84' } });
    expect(s.text).toBe('Heating the house · 3.8× more heat than the electricity it uses');
    expect(s.short).toBe('Heating the house');
    expect(s.tone).toBe('active');
  });

  it('greek_decimal_comma', () => {
    const s = heating({ cop: 'sensor.c' }, { 'sensor.c': { state: '3.84' } }, 'el');
    expect(s.text).toContain('3,8×');
    expect(s.short).toBe('Θερμαίνει το σπίτι');
  });

  it('no_cop_what_only', () => {
    expect(heating().text).toBe('Heating the house');
  });

  it('defrost_no_how', () => {
    const s = status({ duty: 'sensor.d', cop: 'sensor.c' }, { 'sensor.d': { state: 'defrost' }, 'sensor.c': { state: '3.5' } });
    expect(s.text).toBe('Melting ice on the outdoor unit');
    expect(s.tone).toBe('info');
  });

  it('auxiliary_warn', () => {
    const s = status({ auxiliary_heat: 'binary_sensor.a' }, { 'binary_sensor.a': { state: 'on' } });
    expect(s.text).toBe('Backup heater helping');
    expect(s.tone).toBe('warn');
  });

  it('waiting_without_state', () => {
    const cfg = validateConfig({ template: 'direct' });
    expect(plainStatus(undefined, cfg, 'en').text).toBe('Waiting for readings');
    const s = status({ flow_temp: 'sensor.f' }, { 'sensor.f': { state: '30', unit: '°C' } });
    expect(s.text).toBe('Waiting for readings');
    expect(s.tone).toBe('none');
  });

  it('boiler_wording', () => {
    const s = status({ boiler_running: 'binary_sensor.b', boiler_supply: 'sensor.s' },
      { 'binary_sensor.b': { state: 'on' }, 'sensor.s': { state: '60', unit: '°C' } },
      { template: 'separated', source: 'boiler' });
    expect(s.text).toBe('Boiler heating the house');
    expect(s.tone).toBe('active');
  });

  it('hybrid_boiler_running_while_hp_idle', () => {
    const s = status({ compressor_running: 'binary_sensor.c', boiler_running: 'binary_sensor.b' },
      { 'binary_sensor.c': { state: 'off' }, 'binary_sensor.b': { state: 'on' } },
      { template: 'separated', source: 'hybrid' });
    expect(s.text).toBe('Boiler heating the house');
  });

  it('no_jargon', () => {
    for (const lang of ['en', 'el'] as Lang[]) {
      for (const duty of ['heating', 'dhw', 'defrost', 'cooling', 'circulating', 'idle', 'auxiliary heat']) {
        const s = status({ duty: 'sensor.d', cop: 'sensor.c' }, { 'sensor.d': { state: duty }, 'sensor.c': { state: '3.1' } }, {}, lang);
        expect(s.text).not.toMatch(/COP|ΔT|DHW/);
      }
    }
  });
});
