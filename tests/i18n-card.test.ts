import { vi } from 'vitest';

const engines: { apply: ReturnType<typeof vi.fn> }[] = [];
const createEngine = vi.fn(async () => {
  const e = { apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn(), resetView: vi.fn() };
  engines.push(e);
  return e;
});
vi.mock('../src/scene/engine', () => ({ createEngine: (...a: unknown[]) => (createEngine as (...x: unknown[]) => unknown)(...a) }));

import '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { LANGUAGE_KEY } from '../src/i18n';
import { formatTemp, formatPower, formatCop, formatStat } from '../src/ui/format';
import { deriveState } from '../src/state/derive';
import { validateConfig } from '../src/config';
import type { HomeAssistant } from '../src/types';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
type Card = HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };

const CONFIG = { template: 'buffered', entities: { power: 'sensor.hp_power', heat_output: 'sensor.hp_heat', flow_temp: 'sensor.hp_flow' } };
const hass = (language: string): HomeAssistant => ({
  language,
  states: {
    'sensor.hp_power': { entity_id: 'sensor.hp_power', state: '1620', attributes: { unit_of_measurement: 'W' } },
    'sensor.hp_flow': { entity_id: 'sensor.hp_flow', state: '34.1', attributes: { unit_of_measurement: '°C' } },
    'sensor.hp_heat': { entity_id: 'sensor.hp_heat', state: '4860', attributes: { unit_of_measurement: 'W' } },
  },
});

async function mount(config: unknown, h: HomeAssistant): Promise<Card> {
  const card = document.createElement('heat-pump-3d-card') as Card;
  card.setConfig(config);
  card.hass = h;
  document.body.appendChild(card);
  await settle();
  await card.updateComplete;
  return card;
}
const hudText = (card: Card) => {
  const hud = card.shadowRoot!.querySelector('hp3d-hud') as HTMLElement & { updateComplete: Promise<unknown> };
  return hud.shadowRoot!.textContent!.replace(/\s+/g, ' ');
};
const langButton = (card: Card) => card.shadowRoot!.querySelector<HTMLButtonElement>('.lang-button');

describe('card language', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    engines.length = 0;
  });
  afterAll(() => localStorage.clear());

  it('selects temperature units per card across plant and status views', async () => {
    const boiler = { template: 'separated', source: 'boiler', entities: { boiler_supply: 'sensor.hp_flow' } };
    const metric = await mount(boiler, hass('en'));
    const imperial = await mount({ ...boiler, temperature_unit: 'F' }, hass('en'));
    expect(hudText(imperial)).toContain('93.4°F');
    expect(hudText(metric)).toContain('34.1°C');
    const status = await mount({ ...CONFIG, view: 'status', temperature_unit: 'F' }, hass('el'));
    expect(status.shadowRoot!.textContent).toContain('93,4 °F');
  });

  it('renders_english_by_default', async () => {
    const card = await mount(CONFIG, hass('en'));
    expect(hudText(card)).toContain('Electricity in');
    expect(hudText(card)).toContain('Heating COP');
    expect(card.shadowRoot!.textContent).toContain('Reset view');
  });

  it('renders_greek_kpi_labels_when_home_assistant_is_greek', async () => {
    const card = await mount(CONFIG, hass('el'));
    const text = hudText(card);
    expect(text).toContain('Θερμική ισχύς');
    expect(text).toContain('COP θέρμανσης');
    expect(text).toContain('Ηλεκτρική ισχύς');
    expect(text).toContain('1,62');
    // short Greek button text beside the KPIs; the full phrase stays in title and aria-label
    const buttons = [...card.shadowRoot!.querySelectorAll('.view-actions button')].map((b) => [b.textContent!.trim(), b.getAttribute('title')]);
    expect(buttons.slice(0, 4)).toEqual([['Επαναφορά', 'Επαναφορά προβολής'], ['Αποθήκευση θέσης', 'Αποθήκευση της θέσης σε αυτή τη συσκευή'],
      ['2D', 'Προβολή 2D'], ['Μηχανικός', 'Προβολή μηχανικού']]);
    expect(card.shadowRoot!.querySelector('ha-card')?.getAttribute('lang')).toBe('el');
  });

  it('quick_switch_toggles_persists_and_updates_the_scene_in_place', async () => {
    const card = await mount(CONFIG, hass('en'));
    const button = langButton(card)!;
    expect(button.textContent?.trim()).toBe('ΕΛ');
    expect(button.getAttribute('aria-label')).toBe('Ελληνικά');
    button.click();
    await card.updateComplete;
    await settle();
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('el');
    expect(hudText(card)).toContain('Ηλεκτρική ισχύς');
    expect(langButton(card)!.textContent?.trim()).toBe('EN');
    expect(langButton(card)!.getAttribute('aria-label')).toBe('English');
    expect(createEngine).toHaveBeenCalledTimes(1);   // no remount
    expect(engines[0].apply.mock.calls.at(-1)?.[0].lang).toBe('el');
    langButton(card)!.click();
    await card.updateComplete;
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('en');
    expect(hudText(card)).toContain('Electricity in');
  });

  it('stored_choice_beats_home_assistant_language', async () => {
    localStorage.setItem(LANGUAGE_KEY, 'el');
    const card = await mount(CONFIG, hass('en'));
    expect(hudText(card)).toContain('Ηλεκτρική ισχύς');
  });

  it('config_language_hides_the_switch_and_wins', async () => {
    localStorage.setItem(LANGUAGE_KEY, 'el');
    const card = await mount({ ...CONFIG, language: 'en' }, hass('el'));
    expect(langButton(card)).toBeNull();
    expect(hudText(card)).toContain('Electricity in');
    const greek = await mount({ ...CONFIG, language: 'el' }, hass('en'));
    expect(langButton(greek)).toBeNull();
    expect(hudText(greek)).toContain('Ηλεκτρική ισχύς');
  });

  it('status_view_has_the_switch_in_its_header', async () => {
    const card = await mount({ ...CONFIG, view: 'status' }, hass('el'));
    expect(card.shadowRoot!.querySelector('.status-head .lang-button')).not.toBeNull();
    expect(card.shadowRoot!.querySelector('h2')?.textContent).toBe('Κατάσταση αντλίας θερμότητας');
    expect(card.shadowRoot!.textContent).toContain('34,1 °C');
  });
});

describe('greek formatting and state', () => {
  it('numbers_use_a_decimal_comma', () => {
    expect(formatTemp(46.24, 'el')).toBe('46,2 °C');
    expect(formatTemp(null, 'el')).toBe('χωρίς δεδομένα');
    expect(formatPower(1.624, 'el')).toBe('1,62 kW');
    expect(formatCop(3.456, 'el')).toBe('3,46');
    expect(formatStat(12.46, 'kWh', null, 'el')).toBe('12,5 kWh');
    expect(formatTemp(46.24)).toBe('46.2 °C');
  });
  it('translates_well_known_tile_names_only', () => {
    const cfg = validateConfig({ ...CONFIG, statistics: [
      { entity: 'sensor.hp_power', name: 'Electricity today' }, { entity: 'sensor.hp_flow', name: 'Space COP today' },
      { entity: 'sensor.hp_flow', name: 'My own tile' },
    ] });
    expect(deriveState(cfg, hass('el'), 'el').stats.map((s) => s.name)).toEqual(['Ρεύμα σήμερα', 'COP χώρων σήμερα', 'My own tile']);
    expect(deriveState(cfg, hass('en')).stats.map((s) => s.name)).toEqual(['Electricity today', 'Space COP today', 'My own tile']);
  });
  it('derive_writes_greek_labels_and_reasons', () => {
    const cfg = validateConfig(CONFIG);
    const s = deriveState(cfg, hass('el'), 'el');
    expect(s.lang).toBe('el');
    expect(s.reasons.compressor).toBe('ισχύς 1620 W > 300 W');
    expect(deriveState(cfg, hass('el')).reasons.compressor).toBe('power 1620 W > 300 W');
  });
});

describe('config language', () => {
  it('validates_language', () => {
    expect(validateConfig({ template: 'buffered' }).language).toBe('auto');
    expect(validateConfig({ template: 'buffered', language: 'el' }).language).toBe('el');
    expect(validateConfig({ template: 'buffered', language: 'en' }).language).toBe('en');
    expect(validateConfig({ template: 'buffered', language: 'de' }).language).toBe('auto');
    expect(validateConfig({ template: 'buffered', language: 42 }).language).toBe('auto');
  });
});
