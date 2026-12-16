import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { deriveState, kpiAvailability } from '../src/state/derive';
import { HUD_TAG } from '../src/identity';
import '../src/ui/hud';
import { makeHass, type Ent } from './preset-hass';

type Hud = HTMLElement & { state: unknown; updateComplete: Promise<unknown> };
const BOILER = { template: 'separated', source: 'boiler' };

async function hud(entities: Record<string, string>, states: Record<string, Ent>) {
  const cfg = validateConfig({ ...BOILER, entities });
  const el = document.createElement(HUD_TAG) as Hud;
  el.state = deriveState(cfg, makeHass(states));
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

describe('boiler off', () => {
  it('boiler_off_is_resting', async () => {
    const { validateConfig } = await import('../src/config');
    const { deriveState } = await import('../src/state/derive');
    const { plainStatus } = await import('../src/state/plain-status');
    const cfg = validateConfig({ template: 'separated', separator: 'header', source: 'boiler',
      entities: { boiler_running: 'binary_sensor.b', boiler_supply: 'sensor.s', boiler_return: 'sensor.r' } });
    const hass = { states: {
      'binary_sensor.b': { entity_id: 'binary_sensor.b', state: 'off', attributes: {} },
      'sensor.s': { entity_id: 'sensor.s', state: '45', attributes: { unit_of_measurement: '°C' } },
      'sensor.r': { entity_id: 'sensor.r', state: '40', attributes: { unit_of_measurement: '°C' } },
    } } as never;
    const s = deriveState(cfg, hass);
    expect(s.mode).toBe('idle');
    expect(plainStatus(s, cfg, 'en').text).toBe('Resting');
  });
});

describe('boiler-only headline', () => {
  it('boiler_availability', () => {
    expect(kpiAvailability(validateConfig({ ...BOILER, entities: { boiler_supply: 'sensor.s', boiler_running: 'binary_sensor.b' } })))
      .toEqual({ heat: false, cop: false, power: false, boiler: { supply: true, ret: false, running: true } });
    expect(kpiAvailability(validateConfig({ template: 'direct', entities: { power: 'sensor.p' } }))).not.toHaveProperty('boiler');
  });

  it('boiler_tiles_render', async () => {
    const el = await hud({ boiler_supply: 'sensor.s', boiler_running: 'binary_sensor.b' },
      { 'sensor.s': { state: '61.2', unit: '°C' }, 'binary_sensor.b': { state: 'on' } });
    const tiles = [...el.shadowRoot!.querySelectorAll('.top > div')];
    expect(tiles).toHaveLength(2);
    expect(tiles[0].textContent).toContain('61.2');
    expect(tiles[1].textContent).toContain('On');
  });

  it('boiler_none_mapped_no_top', async () => {
    const el = await hud({ outdoor_temp: 'sensor.o' }, { 'sensor.o': { state: '5', unit: '°C' } });
    expect(el.shadowRoot!.querySelector('.top')).toBeNull();
  });
});
