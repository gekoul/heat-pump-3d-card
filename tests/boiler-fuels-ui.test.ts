import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/scene/engine', () => ({
  createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn(), resetView: vi.fn() }),
}));

import '../src/heat-pump-3d-card';
import '../src/ui/hud';
import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { boilerRows } from '../src/ui/boiler-readings';
import { en } from '../src/i18n/en';
import { el } from '../src/i18n/el';
import type { HomeAssistant } from '../src/types';
import { makeHass, type Ent } from './preset-hass';

type Card = HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };
type Raw = Record<string, unknown>;

async function mount(config: Raw, states: Record<string, Ent>) {
  const card = document.createElement('heat-pump-3d-card') as Card;
  card.setConfig({ view: 'status', language: 'en', ...config });
  card.hass = makeHass(states);
  document.body.appendChild(card);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  await card.updateComplete;
  return card;
}
const text = (card: Card, sel: string) => card.shadowRoot!.querySelector(sel)?.textContent?.replace(/\s+/g, ' ') ?? '';

const PELLET = { template: 'separated', source: 'boiler', boiler: { fuel: 'pellet', price: 0.35, currency: 'EUR' },
  efficiency: { periods: { day: { fuel: 'sensor.boiler_pellets_today' } } } };

describe('boiler fuel in the cost area', () => {
  it('boiler_only_plant_shows_fuel_cost_in_the_cost_area', async () => {
    const card = await mount(PELLET, { 'sensor.boiler_pellets_today': { state: '12', unit: 'kg' } });
    const t = text(card, '.period-cop');
    expect(t).toContain('Today');
    expect(t).toContain('Pellets 12 kg');
    expect(t).toContain('€4.20');
    expect(t).not.toContain('COP');
    card.remove();
  });

  it('fuel_use_without_a_price_shows_the_amount_only', async () => {
    const card = await mount({ ...PELLET, boiler: { fuel: 'pellet' } }, { 'sensor.boiler_pellets_today': { state: '12', unit: 'kg' } });
    expect(text(card, '.period-cop')).toContain('Pellets 12 kg');
    expect(text(card, '.period-cop')).not.toContain('€');
    card.remove();
  });

  it('wrong_unit_shows_unavailable_not_money', async () => {
    const card = await mount(PELLET, { 'sensor.boiler_pellets_today': { state: '12', unit: 'kWh' } });
    const t = text(card, '.period-cop');
    expect(t).toContain('Pellets unavailable');
    expect(t).not.toContain('€');
    card.remove();
  });

  it('hybrid_shows_both_costs', async () => {
    const card = await mount({ template: 'separated', source: 'hybrid', boiler: { fuel: 'oil', price: 1.1, currency: 'EUR' },
      efficiency: { periods: { day: { heat: 'sensor.h', electricity: 'sensor.e', cost: 'sensor.cost', fuel: 'sensor.boiler_oil_today' } } } },
    { 'sensor.h': { state: '30', unit: 'kWh' }, 'sensor.e': { state: '8', unit: 'kWh' }, 'sensor.cost': { state: '2.00', unit: 'EUR' },
      'sensor.boiler_oil_today': { state: '4', unit: 'L' } });
    const t = text(card, '.period-cop');
    expect(t).toContain('€2.00');
    expect(t).toContain('Oil 4 L');
    expect(t).toContain('€4.40');
    expect(card.shadowRoot!.querySelectorAll('.period-cop details')).toHaveLength(1);
    card.remove();
  });

  it('heat_pump_plant_unchanged', async () => {
    const card = await mount({ template: 'buffered' }, {});
    expect(card.shadowRoot!.querySelector('.period-cop')).toBeNull();
    card.remove();
  });
});

describe('boiler readings rows', () => {
  const READINGS = { boiler_modulation: 'sensor.boiler_modulation', boiler_flue_temp: 'sensor.boiler_flue',
    boiler_status: 'sensor.boiler_status', pellet_level: 'sensor.boiler_hopper', oil_tank_level: 'sensor.boiler_tank' };
  const STATES: Record<string, Ent> = { 'sensor.boiler_modulation': { state: '45', unit: '%' }, 'sensor.boiler_flue': { state: '140', unit: '°C' },
    'sensor.boiler_status': { state: 'Ignition' }, 'sensor.boiler_hopper': { state: '62', unit: '%' }, 'sensor.boiler_tank': { state: '800', unit: 'L' } };

  it('mapped_readings_show_in_equipment_details', async () => {
    const card = await mount({ template: 'separated', source: 'boiler', boiler: { fuel: 'pellet' }, entities: READINGS }, STATES);
    const t = text(card, '.equipment');
    expect(t).toContain('Burner modulation');
    expect(t).toContain('45 %');
    expect(t).toContain('Flue gas');
    expect(t).toContain('140.0 °C');
    expect(t).toContain('Ignition');
    expect(t).toContain('Pellet hopper');
    expect(t).toContain('62 %');
    card.remove();
  });

  it('unmapped_readings_make_no_rows', async () => {
    const card = await mount({ template: 'separated', source: 'boiler', boiler: { fuel: 'pellet' }, entities: { boiler_supply: 'sensor.s' } },
      { 'sensor.s': { state: '60', unit: '°C' } });
    const t = text(card, '.equipment');
    for (const title of ['Burner modulation', 'Flue gas', 'Burner status', 'Pellet hopper', 'Oil tank']) expect(t).not.toContain(title);
    card.remove();
  });

  it('switching_fuel_hides_stale_pellet_row', async () => {
    const card = await mount({ template: 'separated', source: 'boiler', boiler: { fuel: 'oil' }, entities: READINGS }, STATES);
    const t = text(card, '.equipment');
    expect(t).not.toContain('Pellet hopper');
    expect(t).toContain('Oil tank');
    expect(t).toContain('800 L');
    card.remove();
  });

  it('engineer_panel_lists_boiler_rows', async () => {
    const cfg = validateConfig({ ...PELLET, entities: { boiler_modulation: 'sensor.boiler_modulation' } });
    const hass = makeHass({ ...STATES, 'sensor.boiler_pellets_today': { state: '12', unit: 'kg' } });
    const hud = document.createElement('hp3d-hud') as HTMLElement & { state: unknown; engineer: boolean; boilerRows: unknown; updateComplete: Promise<unknown> };
    const state = deriveState(cfg, hass);
    hud.state = state;
    hud.boilerRows = boilerRows(cfg, state, 'en');
    hud.engineer = true;
    document.body.appendChild(hud);
    await hud.updateComplete;
    const t = hud.shadowRoot!.querySelector('.eng')!.textContent!.replace(/\s+/g, ' ');
    expect(t).toContain('Burner modulation');
    expect(t).toContain('Pellets · Today');
    expect(t).toContain('12 kg · €4.20');
    hud.remove();
  });

  it('new_keys_have_greek', () => {
    for (const k of ['fuelUse.gas', 'fuelUse.oil', 'fuelUse.pellet', 'fuelUse.electric', 'fuel.pellet', 'eq.modulation', 'eq.flueTemp',
      'eq.burnerStatus', 'eq.pelletLevel', 'eq.oilTank', 'eng.boiler'] as const) {
      expect(en[k], k).toBeTruthy();
      expect(el[k], k).toBeTruthy();
    }
  });
});
