import { vi } from 'vitest';
vi.mock('../src/scene/engine', () => ({ createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn() }) }));

import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { validateConfig, ROLES } from '../src/config';
import {
  addZone, removeZone, moveZone, setZoneField, setZoneType, zonesOf, zonesOnCircuit, zoneEntityDomains,
  addStat, removeStat, setPath, TABS, TAB_FIELDS,
} from '../src/editor/schema';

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

  it('move_keeps_zone_fields_together', () => {
    let c: Raw = HeatPump3dCard.getStubConfig();
    c = addZone(c); c = addZone(c);
    c = setZoneField(c, 1, 'control', 'climate.b'); c = setZoneField(c, 1, 'temperature', 'sensor.tb');
    c = moveZone(c, 1, -1);
    expect(c.zones[0]).toMatchObject({ name: 'Zone 2', control: 'climate.b', temperature: 'sensor.tb' });
  });
  it('type_change_sets_default_circuit', () => {
    let c = addZone(HeatPump3dCard.getStubConfig());
    c = setZoneType(c, 0, 'radiator'); expect(c.zones[0].circuit).toBe('direct');
  });
  it('type_change_keeps_custom_circuit', () => {
    let c = addZone(HeatPump3dCard.getStubConfig());
    c = setZoneType(c, 0, 'radiator'); c = setZoneField(c, 0, 'circuit', 'mixed');
    c = setZoneType(c, 0, 'fan_coil'); expect(c.zones[0].circuit).toBe('mixed');
  });
  it('valve_dropped_when_not_fan_coil', () => {
    let c = addZone(HeatPump3dCard.getStubConfig());
    c = setZoneType(c, 0, 'fan_coil'); c = setZoneField(c, 0, 'valve', 'switch.v');
    c = setZoneType(c, 0, 'radiator'); expect(c.zones[0].valve).toBeUndefined();
  });
  it('save_drops_legacy_keys', () => {
    const legacy = { ...HeatPump3dCard.getStubConfig(), emitters: { underfloor: ['A'] }, entities: { zones: ['binary_sensor.a'], zone_temps: ['sensor.a'], power: 'sensor.p' } };
    const c = setZoneField(legacy, 0, 'name', 'Attic');
    expect(c.emitters).toBeUndefined(); expect(c.entities.zones).toBeUndefined(); expect(c.entities.power).toBe('sensor.p');
    expect(c.zones[0]).toMatchObject({ name: 'Attic', control: 'binary_sensor.a', temperature: 'sensor.a' });
    expect(() => validateConfig(c)).not.toThrow();
  });
  it('zones_max_8_in_editor', () => {
    let c: Raw = HeatPump3dCard.getStubConfig(); for (let i = 0; i < 9; i++) c = addZone(c);
    expect(c.zones).toHaveLength(8);
  });
  it('legacy_over_cap_is_rejected_and_add_is_noop', () => {
    const legacy: Raw = {
      ...HeatPump3dCard.getStubConfig(),
      emitters: { underfloor: Array.from({ length: 8 }, (_, i) => `U${i}`), fan_coils: ['FC'] },
      entities: { zones: Array(8).fill('binary_sensor.x'), zone_temps: [] },
    };
    expect(() => validateConfig(legacy)).toThrow(/^Heat Pump 3D Card: at most 8 zones \(got 9\)\.$/);
    expect(zonesOf(legacy)).toHaveLength(9);
    expect(addZone(legacy)).toBe(legacy);
  });
  it('add_zone_never_duplicates_names', () => {
    let c: Raw = HeatPump3dCard.getStubConfig();
    c = addZone(c); c = addZone(c); c = addZone(c);
    c = removeZone(c, 0);            // leaves Zone 2, Zone 3
    c = addZone(c);
    const names = c.zones.map((z: Raw) => z.name);
    expect(names).toEqual(['Zone 2', 'Zone 3', 'Zone 1']);
    expect(new Set(names).size).toBe(3);
  });
  it('zones_of_and_on_circuit_and_domains', () => {
    let c: Raw = HeatPump3dCard.getStubConfig();
    c = addZone(c); c = addZone(c); c = setZoneType(c, 1, 'radiator');
    expect(zonesOf(c)).toHaveLength(2);
    expect(zonesOnCircuit(c, 'mixed')).toBe(1);
    expect(zonesOnCircuit(c, 'direct')).toBe(1);
    expect(zoneEntityDomains('underfloor')).toEqual(['binary_sensor', 'switch', 'valve', 'climate', 'input_boolean']);
    expect(zoneEntityDomains('fan_coil')).toEqual(['climate', 'fan', 'switch', 'binary_sensor', 'input_boolean', 'sensor']);
  });
  it('empty_string_removes_zone_field', () => {
    let c = addZone(HeatPump3dCard.getStubConfig());
    c = setZoneField(c, 0, 'control', 'switch.a'); c = setZoneField(c, 0, 'control', '');
    expect('control' in c.zones[0]).toBe(false);
  });
  it('tabs_cover_every_role_once', () => {
    expect(TABS).toEqual(['heat_pump', 'tanks', 'circuits', 'zones', 'stats']);
    const paths = Object.values(TAB_FIELDS).flat().flatMap((s) => s.fields.map((f) => f.path.join('.')));
    for (const r of ROLES) expect(paths.filter((p) => p === `entities.${r}`)).toHaveLength(1);
    expect(paths).toContain('circuits.direct.pump');
  });

  it('statistics_rows_add_and_remove', () => {
    let c: Raw = HeatPump3dCard.getStubConfig();
    c = addStat(c); c = addStat(c);
    c = setPath(c, ['statistics', 1, 'entity'], 'sensor.e');
    c = removeStat(c, 0);
    expect(c.statistics).toEqual([{ entity: 'sensor.e' }]);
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

  it('plain_inputs_when_ha_form_absent', async () => {
    expect(customElements.get('ha-form')).toBeUndefined();
    const ed = document.createElement('heat-pump-3d-card-editor') as HTMLElement & { setConfig(c: unknown): void; updateComplete: Promise<unknown> };
    ed.setConfig({ ...HeatPump3dCard.getStubConfig(), entities: { power: 'sensor.p' }, buffer: { litres: 500 } });
    document.body.appendChild(ed);
    await ed.updateComplete;
    const seen: Raw[] = [];
    ed.addEventListener('config-changed', (e) => seen.push((e as CustomEvent).detail.config));
    const inputs = [...ed.shadowRoot!.querySelectorAll('input')] as HTMLInputElement[];
    const power = inputs.find((x) => x.value === 'sensor.p')!;
    expect(power).toBeDefined();
    power.value = 'sensor.q'; power.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.entities.power).toBe('sensor.q');
    const lit = inputs.find((x) => x.type === 'number' && x.value === '500')!;
    expect(lit).toBeDefined();
    lit.value = '600'; lit.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.buffer.litres).toBe(600);
    const total = Object.values(TAB_FIELDS).flat().reduce((n, s) => n + s.fields.length, 0);
    expect(ed.shadowRoot!.querySelectorAll('[data-field]').length).toBe(total);
    ed.remove();
  });
});
