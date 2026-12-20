import { describe, expect, it } from 'vitest';
import '../src/editor/editor';
import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import { t } from '../src/i18n';
import type { HomeAssistant } from '../src/types';
import { makeHass } from './preset-hass';

type Ed = HTMLElement & { setConfig(c: unknown): void; hass?: HomeAssistant; updateComplete: Promise<unknown> };

const MEL = makeHass({
  'sensor.ecodan_outside_temperature': { key: 'outside_temperature', device: 'mel', platform: 'melcloud', dc: 'temperature', unit: '°C' },
  'sensor.ecodan_flow_temperature': { key: 'flow_temperature', device: 'mel', platform: 'melcloud', dc: 'temperature', unit: '°C' },
  'sensor.ecodan_return_temperature': { key: 'return_temperature', device: 'mel', platform: 'melcloud', dc: 'temperature', unit: '°C' },
  'sensor.ecodan_tank_temperature': { key: 'tank_temperature', device: 'mel', platform: 'melcloud', dc: 'temperature', unit: '°C' },
  'sensor.ecodan_compressor_frequency': { device: 'mel', platform: 'melcloud', unit: 'Hz' },
  'sensor.kitchen': { device: 'other', platform: 'zha', dc: 'temperature', unit: '°C' },
}, { mel: { name: 'Ecodan' }, other: { name: 'Kitchen sensor' } });

const NIBE = makeHass({ 'sensor.bt1_outdoor_temperature_40004': { device: 'nb', platform: 'nibe_heatpump', unit: '°C' } },
  { nb: { name: 'F1255' } });

async function mount(config: unknown, hass: HomeAssistant | undefined = MEL): Promise<Ed> {
  const ed = document.createElement('heat-pump-3d-card-editor') as Ed;
  ed.setConfig(config);
  if (hass) ed.hass = hass;
  document.body.appendChild(ed);
  await ed.updateComplete;
  return ed;
}
const wiz = (ed: Ed) => ed.shadowRoot!.querySelector('[data-wizard]') as (HTMLElement & { updateComplete: Promise<unknown> }) | null;
const $ = (ed: Ed, sel: string) => wiz(ed)!.shadowRoot!.querySelector(sel) as HTMLElement;
const $$ = (ed: Ed, sel: string) => [...wiz(ed)!.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
async function settle(ed: Ed) { await ed.updateComplete; await wiz(ed)?.updateComplete; await ed.updateComplete; }
async function click(ed: Ed, sel: string) { $(ed, sel).click(); await settle(ed); }
async function chooseDevice(ed: Ed, id: string) {
  const s = $(ed, 'select.device') as HTMLSelectElement;
  s.value = id;
  s.dispatchEvent(new Event('change'));
  await settle(ed);
}

describe('setup wizard', () => {
  it('wizard_shown_for_stub_config', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig());
    await settle(ed);
    expect(wiz(ed)).not.toBeNull();
    expect(ed.shadowRoot!.querySelector('[role="tablist"]')).toBeNull();
  });

  it('wizard_hidden_when_entities_exist_or_no_registry', async () => {
    const ed = await mount({ template: 'buffered', entities: { flow_temp: 'sensor.ecodan_flow_temperature' } });
    expect(wiz(ed)).toBeNull();
    const headless = await mount(HeatPump3dCard.getStubConfig(), { states: {} });
    expect(wiz(headless)).toBeNull();
  });

  it('run_setup_again_button_opens_wizard', async () => {
    const ed = await mount({ template: 'buffered', entities: { flow_temp: 'sensor.ecodan_flow_temperature' } });
    (ed.shadowRoot!.querySelector('button.rerun') as HTMLElement).click();
    await settle(ed);
    expect(wiz(ed)).not.toBeNull();
  });

  it('device_step_lists_devices_and_detects_preset', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig());
    await settle(ed);
    const options = $$(ed, 'select.device option').map((o) => o.textContent!.trim());
    expect(options).toContain('Ecodan');
    await chooseDevice(ed, 'mel');
    expect($(ed, '.detected').textContent).toContain(t('en', 'wiz.detected', { name: 'MELCloud (Mitsubishi Ecodan)' }));
  });

  it('disabled_hint_shown_for_nibe', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig(), NIBE);
    await settle(ed);
    await chooseDevice(ed, 'nb');
    expect(wiz(ed)!.shadowRoot!.textContent).toContain(t('en', 'wiz.disabledHint'));
  });

  it('layout_step_has_four_pictures', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig());
    await settle(ed);
    await click(ed, 'button.next');
    expect($$(ed, 'button.layout')).toHaveLength(4);
    expect($$(ed, 'button.layout svg')).toHaveLength(4);
    // Buffered offers the source choice (boiler/hybrid switch to Separated); Direct does not.
    expect(wiz(ed)!.shadowRoot!.querySelector('.sources')).not.toBeNull();
    await click(ed, 'button.layout[data-template="direct"]');
    expect(wiz(ed)!.shadowRoot!.querySelector('.sources')).toBeNull();
    await click(ed, 'button.layout[data-template="separated"]');
    expect(wiz(ed)!.shadowRoot!.querySelector('.sources')).not.toBeNull();
  });

  it('review_marks_found_guessed_missing', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig());
    await settle(ed);
    await chooseDevice(ed, 'mel');
    await click(ed, 'button.next');
    await click(ed, 'button.next');
    await click(ed, 'button.next');
    expect($(ed, '[data-role="flow_temp"]').classList.contains('found')).toBe(true);
    expect($(ed, '[data-role="compressor_running"]').classList.contains('guessed')).toBe(true);
    expect($(ed, '[data-role="power"]').classList.contains('missing')).toBe(true);
  });

  it('apply_emits_config', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig());
    await settle(ed);
    let got: Record<string, any> | undefined;
    ed.addEventListener('config-changed', (e) => { got = (e as CustomEvent).detail.config; });
    await chooseDevice(ed, 'mel');
    await click(ed, 'button.next');
    await click(ed, 'button.layout[data-template="direct"]');
    await click(ed, 'button.next');
    const count = $(ed, 'select.zone-count') as HTMLSelectElement;
    count.value = '2';
    count.dispatchEvent(new Event('change'));
    await settle(ed);
    await click(ed, 'button.next');
    await click(ed, 'button.apply');
    expect(got).toMatchObject({
      template: 'direct', preset: 'melcloud',
      entities: { outdoor_temp: 'sensor.ecodan_outside_temperature', flow_temp: 'sensor.ecodan_flow_temperature',
        return_temp: 'sensor.ecodan_return_temperature' },
    });
    expect(got!.zones).toHaveLength(2);
    expect(wiz(ed)).toBeNull();
    expect(ed.shadowRoot!.querySelector('[role="tablist"]')).not.toBeNull();
  });

  it('skip_returns_to_tabs', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig());
    await settle(ed);
    await click(ed, 'button.skip');
    expect(wiz(ed)).toBeNull();
    expect(ed.shadowRoot!.textContent).toContain(t('en', 'wiz.rerun'));
  });

  it('greek_wizard', async () => {
    const ed = await mount(HeatPump3dCard.getStubConfig(), { ...MEL, language: 'el' });
    await settle(ed);
    expect(wiz(ed)!.shadowRoot!.textContent).toContain(t('el', 'wiz.device.title'));
  });
});

describe('wizard: boiler sources and fuel', () => {
  async function toLayout(config: unknown) {
    const ed = await mount(config);
    await settle(ed);
    await click(ed, 'button.next');
    return ed;
  }
  const sourceButton = (ed: Ed, label: string) => $$(ed, '.sources button').find((b) => b.textContent!.trim() === label)!;
  const fuelButton = (ed: Ed, label: string) => $$(ed, '.fuels button').find((b) => b.textContent!.trim() === label)!;
  async function applyAll(ed: Ed) {
    let got: Record<string, any> | undefined;
    ed.addEventListener('config-changed', (e) => { got = (e as CustomEvent).detail.config; });
    await click(ed, 'button.next');
    await click(ed, 'button.next');
    await click(ed, 'button.apply');
    return got!;
  }

  it('wizard_buffered_boiler_becomes_separated', async () => {
    const ed = await toLayout({ template: 'buffered' });
    expect($(ed, '.sources')).not.toBeNull();
    sourceButton(ed, 'Boiler').click();
    await settle(ed);
    expect($(ed, 'button.layout[data-template="separated"]').getAttribute('aria-pressed')).toBe('true');
    expect(wiz(ed)!.shadowRoot!.textContent).toContain(t('en', 'ed.source.switched'));
    expect(await applyAll(ed)).toMatchObject({ template: 'separated', source: 'boiler', boiler: { fuel: 'gas' } });
  });

  it('wizard_writes_the_chosen_fuel', async () => {
    const ed = await toLayout({ template: 'separated', source: 'hybrid' });
    expect($(ed, '.fuels')).not.toBeNull();
    fuelButton(ed, 'Pellet').click();
    await settle(ed);
    expect(await applyAll(ed)).toMatchObject({ template: 'separated', source: 'hybrid', boiler: { fuel: 'pellet' } });
  });

  it('wizard_keeps_existing_boiler_price', async () => {
    const ed = await toLayout({ template: 'separated', source: 'boiler', boiler: { fuel: 'oil', price: 1.1, currency: 'EUR' } });
    expect(fuelButton(ed, 'Oil').getAttribute('aria-pressed')).toBe('true');
    expect((await applyAll(ed)).boiler).toEqual({ fuel: 'oil', price: 1.1, currency: 'EUR' });
  });

  it('heat_pump_source_asks_no_fuel', async () => {
    const ed = await toLayout({ template: 'separated' });
    expect($(ed, '.fuels')).toBeNull();
  });
});
