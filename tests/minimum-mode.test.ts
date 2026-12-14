import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { deriveState, kpiAvailability } from '../src/state/derive';
import { HUD_TAG } from '../src/identity';
import '../src/ui/hud';
import { makeHass } from './preset-hass';

type Hud = HTMLElement & { state: unknown; updateComplete: Promise<unknown> };

async function hud(entities: Record<string, string>, states: Parameters<typeof makeHass>[0], over: Record<string, unknown> = {}) {
  const cfg = validateConfig({ template: 'direct', entities, ...over });
  const el = document.createElement(HUD_TAG) as Hud;
  el.state = deriveState(cfg, makeHass(states));
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}
const tiles = (el: Hud) => [...el.shadowRoot!.querySelectorAll('.top > div')] as HTMLElement[];

describe('minimum mode', () => {
  it('availability_rules', () => {
    const a = (entities: Record<string, string>, over: Record<string, unknown> = {}) =>
      kpiAvailability(validateConfig({ template: 'direct', entities, ...over }));
    expect(a({ flow_temp: 'sensor.f', duty: 'sensor.d' })).toEqual({ heat: false, cop: false, power: false });
    expect(a({ power: 'sensor.p' })).toEqual({ heat: false, cop: false, power: true });
    expect(a({ power: 'sensor.p', heat_output: 'sensor.h' })).toEqual({ heat: true, cop: true, power: true });
    expect(a({ cop: 'sensor.c' }).cop).toBe(true);
    expect(a({ flow_temp: 'sensor.f', return_temp: 'sensor.r', primary_flow_rate: 'sensor.q' }, { efficiency: { water: true } }).heat).toBe(true);
    expect(a({ flow_temp: 'sensor.f', return_temp: 'sensor.r', power: 'sensor.p' }, { rules: { flow_rate_lpm: 20 } }))
      .toEqual({ heat: true, cop: false, power: true });
    expect(a({ power: 'sensor.p' }, { template: 'separated', source: 'boiler' }).power).toBe(false);
  });

  it('two_role_config_hides_kpis', async () => {
    const el = await hud({ flow_temp: 'sensor.f', duty: 'sensor.d' }, { 'sensor.f': { state: '35', unit: '°C' }, 'sensor.d': { state: 'heating' } });
    expect(el.shadowRoot!.querySelector('.top')).toBeNull();
    expect(el.shadowRoot!.querySelector('.pill')).not.toBeNull();
  });

  it('power_only_shows_power_tile', async () => {
    const el = await hud({ power: 'sensor.p' }, { 'sensor.p': { state: '900', unit: 'W' } });
    expect(tiles(el)).toHaveLength(1);
    expect(tiles(el)[0].textContent).toContain('0.9');
  });

  it('configured_offline_power_shows_dash', async () => {
    const el = await hud({ power: 'sensor.p' }, { 'sensor.p': { state: 'unavailable', unit: 'W' } });
    expect(tiles(el)).toHaveLength(1);
    expect(tiles(el)[0].textContent).toContain('—');
  });

  it('full_config_keeps_three_tiles', async () => {
    const el = await hud({ power: 'sensor.p', heat_output: 'sensor.h' },
      { 'sensor.p': { state: '900', unit: 'W' }, 'sensor.h': { state: '3600', unit: 'W' } });
    expect(tiles(el)).toHaveLength(3);
  });
});
