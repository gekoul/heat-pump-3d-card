import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/scene/engine', () => ({
  createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn(), resetView: vi.fn() }),
}));

import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { readPeriodCop, savingsFor } from '../src/state/efficiency';
import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { TABS } from '../src/editor/schema';
import type { HomeAssistant } from '../src/types';

type Raw = Record<string, any>;
const hassOf = (list: Record<string, [string, string?, Raw?]>): HomeAssistant => ({
  states: Object.fromEntries(Object.entries(list).map(([id, [state, unit, extra]]) =>
    [id, { entity_id: id, state, attributes: { ...(unit ? { unit_of_measurement: unit } : {}), ...extra } }])),
});
const DAY = { heat: 'sensor.h', electricity: 'sensor.e', cost: 'sensor.cost' };
const efficiency = (over: Raw) => validateConfig({ template: 'direct', efficiency: { periods: { day: DAY }, ...over } }).efficiency;
const day = (eff: ReturnType<typeof efficiency>, hass: HomeAssistant) => readPeriodCop(eff, hass)[0];
const meters = (heat: string, cost = '2.00', costUnit = 'EUR', extra: Record<string, [string, string?, Raw?]> = {}) =>
  hassOf({ 'sensor.h': [heat, 'kWh'], 'sensor.e': ['8', 'kWh'], 'sensor.cost': [cost, costUnit], ...extra });

describe('savings vs a boiler', () => {
  it('savings_math_gas', () => {
    const s = day(efficiency({ compare: { fuel: 'gas', price: 0.1 } }), meters('30')).savings!;
    expect(s.value).toBeCloseTo(30 / 0.9 * 0.1 - 2, 4);
    expect(s).toMatchObject({ estimated: false, currency: 'EUR', fuel: 'gas' });
    expect(savingsFor({ heatKwh: 30, cost: { value: 2, currency: 'EUR', estimated: false } }, { fuel: 'gas', price: 0.1, efficiency: 0.9 })!.value)
      .toBeCloseTo(1.3333, 4);
  });

  it('savings_math_oil', () => {
    const s = day(efficiency({ compare: { fuel: 'oil', price: 1.2 } }), meters('30')).savings!;
    expect(s.value).toBeCloseTo(30 / 0.9 * 0.12 - 2, 4);
  });

  it('estimated_with_flat_rate', () => {
    const eff = validateConfig({ template: 'direct', efficiency: { periods: { day: { heat: 'sensor.h', electricity: 'sensor.e' } },
      flat_rate: { price: 0.25, currency: 'EUR' }, compare: { price: 0.1 } } }).efficiency;
    const s = day(eff, meters('30')).savings!;
    expect(s.estimated).toBe(true);
    expect(s.value).toBeCloseTo(30 / 0.9 * 0.1 - 0.25 * 8, 4);
  });

  it('savings_hidden_without_cost_value', () => {
    const compare = { compare: { price: 0.1 } };
    expect(day(efficiency(compare), meters('30', '2.00', '€')).savings).toBeUndefined();
    expect(day(efficiency({}), meters('30')).savings).toBeUndefined();
    expect(day(efficiency(compare), meters('unavailable')).savings).toBeUndefined();
    const paused = validateConfig({ template: 'direct', efficiency: { periods: { day: { heat: 'sensor.h', electricity: 'sensor.e' } },
      flat_rate: { price: 0.25, currency: 'EUR' }, compare: { price: 0.1 } } }).efficiency;
    expect(day(paused, meters('30', '2', 'EUR', { 'sensor.e': ['8', 'kWh', { status: 'paused' }] })).savings).toBeUndefined();
  });

  it('savings_follow_cop_checks', () => {
    const compare = efficiency({ compare: { price: 0.1 } });
    expect(day(compare, meters('30', '2', 'EUR', { 'sensor.h': ['30', 'kWh', { status: 'paused' }] })).savings).toBeUndefined();
    const same = validateConfig({ template: 'direct', efficiency: { periods: { day: { heat: 'sensor.e', electricity: 'sensor.e', cost: 'sensor.cost' } },
      compare: { price: 0.1 } } }).efficiency;
    expect(day(same, meters('30')).savings).toBeUndefined();
    const reset = (at: string) => ({ last_reset: at });
    expect(day(compare, meters('30', '2', 'EUR', { 'sensor.h': ['30', 'kWh', reset('2026-12-16T00:00:00Z')],
      'sensor.e': ['8', 'kWh', reset('2026-12-15T00:00:00Z')] })).savings).toBeUndefined();
  });

  it('energy_unit_is_not_a_currency', () => {
    const r = day(efficiency({ compare: { price: 0.1 } }), meters('30', '2', 'kWh'));
    expect(r.cost?.value).toBeNull();
    expect(r.savings).toBeUndefined();
  });

  it('hybrid_needs_heat_pump_only', () => {
    const cfg = (hpOnly: boolean) => validateConfig({ template: 'separated', source: 'hybrid',
      efficiency: { periods: { day: DAY }, compare: { price: 0.1 }, heat_pump_only: hpOnly } });
    expect(deriveState(cfg(false), meters('30')).efficiency!.periods[0].savings).toBeUndefined();
    expect(deriveState(cfg(true), meters('30')).efficiency!.periods[0].savings).toBeDefined();
  });

  it('negative_shows_cost_more', async () => {
    const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };
    card.setConfig({ template: 'direct', view: 'status', efficiency: { periods: { day: DAY }, compare: { price: 0.1 } } });
    card.hass = meters('5');
    document.body.appendChild(card);
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    await card.updateComplete;
    const text = card.shadowRoot!.querySelector('.period-cop .savings')?.textContent?.replace(/\s+/g, ' ');
    expect(text).toContain('Cost more than a gas boiler');
    expect(text).toContain('€1.44');
    expect(text).not.toContain('(estimated)');
    card.remove();
  });

  it('estimated_mark_in_view', async () => {
    const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };
    card.setConfig({ template: 'direct', view: 'status', efficiency: { periods: { day: { heat: 'sensor.h', electricity: 'sensor.e' } },
      flat_rate: { price: 0.25, currency: 'EUR' }, compare: { price: 0.1 } } });
    card.hass = meters('30');
    document.body.appendChild(card);
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    await card.updateComplete;
    const text = card.shadowRoot!.querySelector('.period-cop .savings')?.textContent?.replace(/\s+/g, ' ');
    expect(text).toContain('Saved vs a gas boiler');
    expect(text).toContain('(estimated)');
    card.remove();
  });

  it('editor_compare_fields', async () => {
    const ed = document.createElement('heat-pump-3d-card-editor') as HTMLElement & { setConfig(c: unknown): void; updateComplete: Promise<unknown> };
    ed.setConfig(HeatPump3dCard.getStubConfig());
    document.body.appendChild(ed);
    await ed.updateComplete;
    (ed.shadowRoot!.querySelectorAll('[role="tab"]')[TABS.indexOf('efficiency')] as HTMLElement).click();
    await ed.updateComplete;
    for (const p of ['efficiency.compare.fuel', 'efficiency.compare.price', 'efficiency.compare.efficiency']) {
      expect(ed.shadowRoot!.querySelector(`[data-field="${p}"]`), p).not.toBeNull();
    }
    ed.remove();
  });
});

describe('pellet savings', () => {
  it('pellet_savings_use_4_8_kwh_per_kg', () => {
    const s = savingsFor({ heatKwh: 48, cost: { value: 2, currency: 'EUR', estimated: false } }, { fuel: 'pellet', price: 0.35, efficiency: 0.85 })!;
    expect(s.value).toBeCloseTo(48 / 0.85 * (0.35 / 4.8) - 2, 6);
    expect(s.fuel).toBe('pellet');
  });
});
