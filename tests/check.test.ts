import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { attentionCount, checkSetup, relevantRoles } from '../src/state/check';
import { t } from '../src/i18n';
import type { HomeAssistant } from '../src/types';

type S = [string, string, string?];
function hass(states: S[]): HomeAssistant {
  const out: HomeAssistant['states'] = {};
  for (const [id, state, unit] of states) out[id] = { entity_id: id, state, attributes: unit ? { unit_of_measurement: unit } : {} };
  return { states: out };
}
const cfg = (over: Record<string, unknown> = {}) => validateConfig({ template: 'buffered', zones: [], ...over });
const row = (rows: ReturnType<typeof checkSetup>, role: string) => rows.find((r) => r.role === role);

describe('checkSetup', () => {
  it('ok_when_reading_parses', () => {
    const rows = checkSetup(hass([['sensor.flow', '42.5', '°C']]), cfg({ entities: { flow_temp: 'sensor.flow' } }), 'en');
    expect(row(rows, 'flow_temp')).toMatchObject({ status: 'ok', entity: 'sensor.flow' });
  });

  it('offline_when_unavailable', () => {
    const rows = checkSetup(hass([['sensor.flow', 'unavailable', '°C']]), cfg({ entities: { flow_temp: 'sensor.flow' } }), 'en');
    expect(row(rows, 'flow_temp')?.status).toBe('offline');
  });

  it('wrong_unit_when_numeric_but_unit_unknown', () => {
    const rows = checkSetup(hass([['sensor.p', '1200', 'VA']]), cfg({ entities: { power: 'sensor.p' } }), 'en');
    expect(row(rows, 'power')?.status).toBe('wrong_unit');
    expect(row(rows, 'power')?.detail).toContain('VA');
  });

  it('missing_when_entity_absent', () => {
    const rows = checkSetup(hass([]), cfg({ entities: { power: 'sensor.gone' } }), 'en');
    expect(row(rows, 'power')).toMatchObject({ status: 'missing', detail: t('en', 'check.missingDetail') });
  });

  it('onoff_wrong_value', () => {
    const rows = checkSetup(hass([['sensor.pump', 'Tank']]), cfg({ entities: { primary_pump: 'sensor.pump' } }), 'en');
    expect(row(rows, 'primary_pump')?.status).toBe('wrong_unit');
    expect(row(rows, 'primary_pump')?.detail).toContain('Tank');
  });

  it('not_set_listed_only_for_relevant_roles', () => {
    const direct = relevantRoles(cfg({ template: 'direct' }));
    expect(direct).not.toContain('dhw_top');
    expect(direct).not.toContain('buffer_top');
    expect(direct).toContain('flow_temp');
    const boiler = relevantRoles(cfg({ template: 'separated', source: 'boiler' }));
    expect(boiler).not.toContain('power');
    expect(boiler).toContain('boiler_supply');
    const rows = checkSetup(hass([]), cfg({ template: 'direct' }), 'en');
    expect(row(rows, 'flow_temp')?.status).toBe('not_set');
    expect(row(rows, 'dhw_top')).toBeUndefined();
  });

  it('attention_count_ignores_not_set', () => {
    const rows = checkSetup(hass([['sensor.flow', 'unknown', '°C'], ['sensor.p', '5', 'VA']]),
      cfg({ entities: { flow_temp: 'sensor.flow', power: 'sensor.p', duty: 'sensor.none' } }), 'en');
    expect(attentionCount(rows)).toBe(3);
    expect(attentionCount(checkSetup(hass([]), cfg(), 'en'))).toBe(0);
  });

  it('greek_details', () => {
    const rows = checkSetup(hass([]), cfg({ entities: { power: 'sensor.gone' } }), 'el');
    expect(row(rows, 'power')?.detail).toBe(t('el', 'check.missingDetail'));
  });
});
