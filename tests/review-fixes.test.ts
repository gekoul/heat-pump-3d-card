import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import '../src/editor/editor';
import { applySetup } from '../src/presets/apply';
import { HEISHAMON } from '../src/presets/data';
import { deriveState } from '../src/state/derive';
import type { HomeAssistant } from '../src/types';
import { makeHass } from './preset-hass';

const VALVE = 'sensor.panasonic_heat_pump_main_threeway_valve_state';

describe('final review fixes', () => {
  it('text_valve_room_means_heating_route', () => {
    const cfg = validateConfig({ template: 'buffered', entities: { compressor_running: 'binary_sensor.comp' },
      rules: { diverter: { entity: VALVE, dhw_when: ['Tank'] } } });
    const s = deriveState(cfg, makeHass({ [VALVE]: { state: 'Room' }, 'binary_sensor.comp': { state: 'on' } }));
    expect(s.diverter).toBe('heating');
  });

  it('stuck_tank_valve_does_not_force_dhw_while_compressor_off', () => {
    const cfg = validateConfig({ template: 'buffered', entities: { compressor_running: 'binary_sensor.comp' },
      rules: { diverter: { entity: VALVE, dhw_when: ['Tank'] } } });
    const s = deriveState(cfg, makeHass({ [VALVE]: { state: 'Tank' }, 'binary_sensor.comp': { state: 'off' } }));
    expect(s.mode).not.toBe('dhw');
    expect(s.diverter).toBe('dhw');
  });

  it('nibe_duty_heat_means_heating_route', () => {
    const cfg = validateConfig({ template: 'buffered', entities: { duty: 'sensor.prio' }, rules: { diverter: { dhw_when: ['Hot Water'] } } });
    const s = deriveState(cfg, makeHass({ 'sensor.prio': { state: 'Heat' } }));
    expect(s.mode).toBe('heating');
    expect(s.diverter).toBe('heating');
  });

  it('fill_empty_keeps_hand_written_dhw_when_and_unit', () => {
    const base = { template: 'buffered', unit: { kind: 'split' }, entities: {}, rules: { diverter: { entity: 'duty', dhw_when: ['WW'] } } };
    const c = applySetup(base, { proposals: [], dhwWhen: ['Hot Water'], unitKind: 'monobloc', replace: false });
    expect(c.rules.diverter.dhw_when).toEqual(['WW']);
    expect(c.unit.kind).toBe('split');
    const r = applySetup(base, { proposals: [], dhwWhen: ['Hot Water'], unitKind: 'monobloc', replace: true });
    expect(r.rules.diverter.dhw_when).toEqual(['Hot Water']);
    expect(r.unit.kind).toBe('monobloc');
  });

  it('heishamon_does_not_force_monobloc', () => {
    expect(HEISHAMON.unit).toBeUndefined();
  });
});

// ---- the wizard's own apply path (two applySetup passes, cleared rows, Replace all)
type Ed = HTMLElement & { setConfig(c: unknown): void; hass?: HomeAssistant; updateComplete: Promise<unknown> };
const MEL = makeHass({
  'sensor.ecodan_outside_temperature': { key: 'outside_temperature', device: 'mel', platform: 'melcloud', unit: '°C' },
  'sensor.ecodan_flow_temperature': { key: 'flow_temperature', device: 'mel', platform: 'melcloud', unit: '°C' },
  'sensor.ecodan_return_temperature': { key: 'return_temperature', device: 'mel', platform: 'melcloud', unit: '°C' },
  'sensor.my_flow': { device: 'other', platform: 'template', unit: '°C' },
}, { mel: { name: 'Ecodan' } });

async function runWizard(config: Record<string, unknown>, opts: { replace?: boolean; clear?: string } = {}) {
  const ed = document.createElement('heat-pump-3d-card-editor') as Ed;
  ed.setConfig(config);
  ed.hass = MEL;
  document.body.appendChild(ed);
  await ed.updateComplete;
  (ed.shadowRoot!.querySelector('button.rerun') as HTMLElement).click();
  await ed.updateComplete;
  const w = ed.shadowRoot!.querySelector('[data-wizard]') as HTMLElement & { updateComplete: Promise<unknown> };
  await w.updateComplete;
  const root = w.shadowRoot!;
  const dev = root.querySelector('select.device') as HTMLSelectElement;
  dev.value = 'mel'; dev.dispatchEvent(new Event('change')); await w.updateComplete;
  for (let i = 0; i < 3; i++) { (root.querySelector('button.next') as HTMLElement).click(); await w.updateComplete; }
  if (opts.replace) {
    (root.querySelectorAll('.mode input')[1] as HTMLInputElement).dispatchEvent(new Event('change')); await w.updateComplete;
  }
  if (opts.clear) {
    const input = root.querySelector(`[data-role="${opts.clear}"] input`) as HTMLInputElement;
    input.value = ''; input.dispatchEvent(new Event('change')); await w.updateComplete;
  }
  let got: Record<string, any> | undefined;
  ed.addEventListener('config-changed', (e) => { got = (e as CustomEvent).detail.config; });
  (root.querySelector('button.apply') as HTMLElement).click();
  await ed.updateComplete;
  return got!;
}

describe('wizard apply path', () => {
  const configured = { template: 'direct', entities: { flow_temp: 'sensor.my_flow' }, zones: [{ name: 'Living', type: 'radiator' }] };

  it('fill_empty_rerun_keeps_existing_mapping_and_zones', async () => {
    const c = await runWizard(configured);
    expect(c.entities.flow_temp).toBe('sensor.my_flow');
    expect(c.entities.return_temp).toBe('sensor.ecodan_return_temperature');
    expect(c.zones[0].name).toBe('Living');
  });

  it('replace_all_overwrites_existing_mapping', async () => {
    const c = await runWizard(configured, { replace: true });
    expect(c.entities.flow_temp).toBe('sensor.ecodan_flow_temperature');
  });

  it('clearing_a_row_removes_the_mapping', async () => {
    const c = await runWizard(configured, { clear: 'flow_temp' });
    expect(c.entities.flow_temp).toBeUndefined();
    expect(c.entities.outdoor_temp).toBe('sensor.ecodan_outside_temperature');
  });
});
