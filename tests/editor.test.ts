import { vi } from 'vitest';
vi.mock('../src/scene/engine', () => ({ createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn() }) }));

import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { validateConfig, ROLES } from '../src/config';
import { addZone, removeZone, moveZone, addStat, removeStat, sensorSchema, setPath } from '../src/editor/schema';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
type Raw = Record<string, any>;

describe('options editor', () => {
  it('stub_config_is_valid', () => {
    expect(() => validateConfig(HeatPump3dCard.getStubConfig())).not.toThrow();
  });

  it('partial_config_shows_hint', async () => {
    const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void; updateComplete: Promise<unknown> };
    card.setConfig(HeatPump3dCard.getStubConfig());
    document.body.appendChild(card);
    await settle();
    await card.updateComplete;
    const text = card.shadowRoot!.textContent!;
    expect(text.toLowerCase()).toContain('pick your heat pump');
    expect(text).not.toContain('could not load');
    card.remove();
  });

  it('zone_rows_stay_aligned', () => {
    let c: Raw = HeatPump3dCard.getStubConfig();
    c = addZone(c); c = addZone(c); c = addZone(c);
    c = setPath(c, ['entities', 'zones', 1], 'binary_sensor.b');
    c = setPath(c, ['entities', 'zone_temps', 1], 'sensor.t_b');
    c = setPath(c, ['emitters', 'underfloor', 1], 'Bedrooms');
    c = removeZone(c, 0);
    c = moveZone(c, 0, +1);
    expect(c.emitters.underfloor).toHaveLength(2);
    expect(c.entities.zones).toHaveLength(2);
    expect(c.entities.zone_temps).toHaveLength(2);
    expect(c.emitters.underfloor[1]).toBe('Bedrooms');
    expect(c.entities.zones[1]).toBe('binary_sensor.b');
    expect(c.entities.zone_temps[1]).toBe('sensor.t_b');
    expect(() => validateConfig(c)).not.toThrow();
  });

  it('statistics_rows_add_and_remove', () => {
    let c: Raw = HeatPump3dCard.getStubConfig();
    c = addStat(c); c = addStat(c);
    c = setPath(c, ['statistics', 1, 'entity'], 'sensor.e');
    c = removeStat(c, 0);
    expect(c.statistics).toEqual([{ entity: 'sensor.e' }]);
  });

  it('editor_covers_every_role', () => {
    const names = sensorSchema().map((f) => f.name);
    for (const r of ROLES) expect(names).toContain(r);
  });

  it('round_trip_preserves_unknown_keys', () => {
    const c = { ...HeatPump3dCard.getStubConfig(), view_layout: { position: 'main' }, custom_thing: 7 };
    const out = setPath(c, ['dhw', 'litres'], 200) as Raw;
    expect(out.view_layout).toEqual({ position: 'main' });
    expect(out.custom_thing).toBe(7);
    expect(out.dhw.litres).toBe(200);
    expect((c as Raw).dhw?.litres).not.toBe(200);   // immutable
  });

  it('field_change_fires_config_changed', async () => {
    const ed = document.createElement('heat-pump-3d-card-editor') as HTMLElement & { setConfig(c: unknown): void; updateConfig(path: (string | number)[], v: unknown): void };
    ed.setConfig(HeatPump3dCard.getStubConfig());
    document.body.appendChild(ed);
    const seen: Raw[] = [];
    ed.addEventListener('config-changed', (e) => seen.push((e as CustomEvent).detail.config));
    ed.updateConfig(['buffer', 'litres'], 750);
    expect(seen).toHaveLength(1);
    expect(seen[0].buffer.litres).toBe(750);
    expect(() => validateConfig(seen[0])).not.toThrow();
    ed.remove();
  });
});
