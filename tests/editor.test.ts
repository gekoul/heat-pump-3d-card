import { vi } from 'vitest';
vi.mock('../src/scene/engine', () => ({ createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn() }) }));

import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { validateConfig, ROLES } from '../src/config';
import {
  addZone, removeZone, moveZone, setZoneField, setZoneType, zonesOf, zonesOnCircuit, zoneEntityDomains,
  addStat, removeStat, setPath, TABS, TAB_FIELDS, BOILER_FIELDS,
} from '../src/editor/schema';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
type Raw = Record<string, any>;
type Ed = HTMLElement & { setConfig(c: unknown): void; updateComplete: Promise<unknown> };

/** Create the editor, set its config, attach it and wait for the first render. */
async function mountEditor(config: unknown): Promise<Ed> {
  const ed = document.createElement('heat-pump-3d-card-editor') as Ed;
  ed.setConfig(config);
  document.body.appendChild(ed);
  await ed.updateComplete;
  return ed;
}
const tabEl = (ed: Ed, i: number) => ed.shadowRoot!.querySelectorAll('[role="tab"]')[i] as HTMLElement;
async function openTab(ed: Ed, i: number) { tabEl(ed, i).click(); await ed.updateComplete; }
async function openZone(ed: Ed, i = 0) {
  (ed.shadowRoot!.querySelectorAll('.zone-toggle')[i] as HTMLElement).click(); await ed.updateComplete;
}
const buttonByText = (ed: Ed, text: string) =>
  [...ed.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent!.trim() === text) as HTMLButtonElement | undefined;
const configEvents = (ed: Ed) => {
  const seen: Raw[] = [];
  ed.addEventListener('config-changed', (e) => seen.push((e as CustomEvent).detail.config));
  return seen;
};
const zoneCfg = (zones: Raw[]) => ({ ...HeatPump3dCard.getStubConfig(), zones });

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
  it('legacy_over_cap_drops_fan_coils_and_add_is_noop', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const legacy: Raw = {
      ...HeatPump3dCard.getStubConfig(),
      emitters: { underfloor: Array.from({ length: 8 }, (_, i) => `U${i}`), fan_coils: ['FC'] },
      entities: { zones: Array(8).fill('binary_sensor.x'), zone_temps: [] },
    };
    expect(() => validateConfig(legacy)).not.toThrow();
    expect(validateConfig(legacy).zones).toHaveLength(8);
    expect(zonesOf(legacy)).toHaveLength(8);
    expect(addZone(legacy)).toBe(legacy);
    warn.mockRestore();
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
    expect(zoneEntityDomains('underfloor')).toEqual(['binary_sensor', 'switch', 'valve', 'climate', 'input_boolean', 'sensor']);
    expect(zoneEntityDomains('radiator')).toEqual(['binary_sensor', 'switch', 'valve', 'climate', 'input_boolean', 'sensor']);
    expect(zoneEntityDomains('fan_coil')).toEqual(['climate', 'fan', 'switch', 'binary_sensor', 'input_boolean', 'sensor']);
  });
  it('empty_string_removes_zone_field', () => {
    let c = addZone(HeatPump3dCard.getStubConfig());
    c = setZoneField(c, 0, 'control', 'switch.a'); c = setZoneField(c, 0, 'control', '');
    expect('control' in c.zones[0]).toBe(false);
  });
  it('tabs_cover_every_role_once', () => {
    expect(TABS).toEqual(['heat_pump', 'tanks', 'circuits', 'zones', 'stats', 'efficiency', 'check']);
    const paths = [...Object.values(TAB_FIELDS).flat(), ...BOILER_FIELDS].flatMap((s) => s.fields.map((f) => f.path.join('.')));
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
    const ed = await mountEditor({
      ...HeatPump3dCard.getStubConfig(), entities: { power: 'sensor.p' }, buffer: { litres: 500 },
      zones: [{ name: 'Lounge', type: 'fan_coil', control: 'climate.l' }],
    });
    const seen = configEvents(ed);
    const inputs = () => [...ed.shadowRoot!.querySelectorAll('input')] as HTMLInputElement[];
    const power = inputs().find((x) => x.value === 'sensor.p')!;
    expect(power).toBeDefined();
    power.value = 'sensor.q'; power.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.entities.power).toBe('sensor.q');
    await openTab(ed, 1);
    const lit = inputs().find((x) => x.type === 'number' && x.value === '500')!;
    expect(lit).toBeDefined();
    lit.value = '600'; lit.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.buffer.litres).toBe(600);
    // every TAB_FIELDS field is a plain control on its own tab (a heat-pump plant has no boiler fuel-use pickers)
    const boilerOnly = (f: { path: (string | number)[] }) => f.path[1] === 'periods' && f.path[3] === 'fuel';
    let total = 0;
    for (const id of ['heat_pump', 'tanks', 'circuits', 'efficiency'] as const) {
      await openTab(ed, TABS.indexOf(id));
      const n = TAB_FIELDS[id].reduce((k, s) => k + s.fields.filter((f) => !boilerOnly(f)).length, 0);
      expect(ed.shadowRoot!.querySelectorAll('[data-field]').length).toBe(n);
      total += n;
    }
    expect(total).toBe(Object.values(TAB_FIELDS).flat().reduce((n, s) => n + s.fields.filter((f) => !boilerOnly(f)).length, 0));
    // zone card pickers fall back to plain inputs too
    await openTab(ed, 3); await openZone(ed);
    const control = inputs().find((x) => x.value === 'climate.l')!;
    expect(control).toBeDefined();
    control.value = 'fan.l'; control.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.zones[0].control).toBe('fan.l');
    const valve = ed.shadowRoot!.querySelector('[data-zone-field="valve"] input') as HTMLInputElement;
    valve.value = 'switch.v'; valve.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.zones[0].valve).toBe('switch.v');
    ed.remove();
  });

  it('tabs_render_and_switch', async () => {
    const ed = await mountEditor(HeatPump3dCard.getStubConfig());   // test helper: create, setConfig, append, await updateComplete
    const tabs = [...ed.shadowRoot!.querySelectorAll('[role="tab"]')].map((t) => t.textContent!.trim());
    expect(tabs).toEqual(['Heat pump', 'Tanks', 'Circuits', 'Zones', 'Floor stats', 'Efficiency', 'Check']);
    (ed.shadowRoot!.querySelectorAll('[role="tab"]')[3] as HTMLElement).click(); await ed.updateComplete;
    expect(ed.shadowRoot!.textContent).toContain('Add zone (0 of 8)');
    expect(tabEl(ed, 3).getAttribute('aria-selected')).toBe('true');
    expect(tabEl(ed, 0).getAttribute('aria-selected')).toBe('false');
    ed.remove();
  });

  it('zone_card_collapsed_line_and_expand', async () => {
    const ed = await mountEditor(zoneCfg([{ name: 'Kitchen', type: 'radiator', circuit: 'direct' }]));
    await openTab(ed, 3);
    const text = ed.shadowRoot!.textContent!;
    expect(text).toContain('Kitchen');
    expect(text).toContain('Radiator · Unmixed circuit');
    expect(buttonByText(ed, 'Fan coil')).toBeUndefined();
    await openZone(ed);
    const name = [...ed.shadowRoot!.querySelectorAll('label')].find((l) => l.textContent!.trim().startsWith('Name'));
    expect(name?.querySelector('input')?.value).toBe('Kitchen');
    expect(buttonByText(ed, 'Fan coil')).toBeDefined();
    ed.remove();
  });

  it('type_segment_fires_config_changed', async () => {
    const ed = await mountEditor(zoneCfg([{ name: 'Kitchen', type: 'radiator', circuit: 'direct' }]));
    const seen = configEvents(ed);
    await openTab(ed, 3); await openZone(ed);
    buttonByText(ed, 'Fan coil')!.click();
    expect(seen.at(-1)!.zones[0].type).toBe('fan_coil');
    ed.remove();
  });

  it('valve_field_only_for_fan_coils', async () => {
    for (const [type, has] of [['radiator', false], ['fan_coil', true]] as const) {
      const ed = await mountEditor(zoneCfg([{ name: 'Z', type }]));
      await openTab(ed, 3); await openZone(ed);
      expect(ed.shadowRoot!.textContent!.includes('Valve (optional)')).toBe(has);
      ed.remove();
    }
  });

  it('circuits_tab_shows_usage', async () => {
    const ed = await mountEditor(zoneCfg([
      { name: 'A', type: 'underfloor' }, { name: 'B', type: 'underfloor', circuit: 'mixed' }, { name: 'C', type: 'radiator' },
    ]));
    await openTab(ed, 2);
    const text = ed.shadowRoot!.textContent!;
    expect(text).toContain('used by 2 zones');
    expect(text).toContain('used by 1 zone');
    ed.remove();
  });

  it('zone_header_has_no_nested_interactive_controls', async () => {
    const ed = await mountEditor(zoneCfg([{ name: 'Kitchen', type: 'radiator' }, { name: 'Lounge', type: 'fan_coil' }]));
    await openTab(ed, 3);
    const root = ed.shadowRoot!;
    for (const el of root.querySelectorAll('.zone [role="button"], .zone button')) {
      expect(el.querySelector('button, [role="button"]')).toBeNull();
    }
    const toggle = root.querySelector('.zone-toggle') as HTMLElement;
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click(); await ed.updateComplete;
    expect((root.querySelector('.zone-toggle') as HTMLElement).getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('[data-zone-field="name"]')).not.toBeNull();
    // the whole-row click is still a convenience: clicking the header (outside the controls) collapses it again
    (root.querySelector('.zone-head') as HTMLElement).click(); await ed.updateComplete;
    expect(root.querySelector('[data-zone-field="name"]')).toBeNull();
    // move/remove stay separate, labelled buttons
    expect(root.querySelectorAll('.zone-head button[aria-label="Remove"]')).toHaveLength(2);
    ed.remove();
  });

  it('zone_toggle_aria_controls_only_when_open', async () => {
    const ed = await mountEditor(zoneCfg([{ name: 'Kitchen', type: 'radiator' }, { name: 'Lounge', type: 'fan_coil' }]));
    await openTab(ed, 3);
    const root = ed.shadowRoot!;
    const toggles = () => [...root.querySelectorAll('.zone-toggle')] as HTMLElement[];
    expect(toggles().every((t) => !t.hasAttribute('aria-controls'))).toBe(true);
    await openZone(ed, 1);
    expect(toggles()[0].hasAttribute('aria-controls')).toBe(false);
    const id = toggles()[1].getAttribute('aria-controls');
    expect(id).toBe('zone-body-1');
    expect(root.getElementById(id!)).not.toBeNull();
    ed.remove();
  });

  it('thermostat_hint_when_control_is_climate', async () => {
    const ed = await mountEditor(zoneCfg([{ name: 'K', type: 'radiator', control: 'climate.k' }]));
    await openTab(ed, 3); await openZone(ed);
    expect(ed.shadowRoot!.textContent).toContain('Optional — taken from the thermostat');
    ed.remove();
  });

  it('boolean_shows_effective_default_without_writing_it', async () => {
    const { secondary_pump: _s, ...rest } = HeatPump3dCard.getStubConfig() as Raw;
    const ed = await mountEditor(rest);
    const seen = configEvents(ed);
    await openTab(ed, 2);
    const box = ed.shadowRoot!.querySelector('[data-field="secondary_pump"] input') as HTMLInputElement;
    expect(box.checked).toBe(true);           // buffered template: secondary pump defaults on
    const mix = ed.shadowRoot!.querySelector('[data-field="mixing_valve"] input') as HTMLInputElement;
    mix.checked = false; mix.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.mixing_valve).toBe(false);
    expect('secondary_pump' in seen.at(-1)!).toBe(false);
    ed.remove();
  });
});

describe('simple status', () => {
  it('displays one temperature without mounting a plant scene', async () => {
    const card = document.createElement('heat-pump-3d-card') as HeatPump3dCard;
    card.setConfig({ view: 'status', entities: { flow_temp: 'sensor.supply' } });
    card.hass = { states: { 'sensor.supply': { entity_id: 'sensor.supply', state: '31.5', attributes: { unit_of_measurement: '°C' } } } };
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain('31.5 °C');
    expect(card.shadowRoot?.textContent).not.toContain('Heating COP');
    expect(card.shadowRoot?.querySelector('.stage')).toBeNull();
    card.remove();
  });

  it('defaults legacy configs to the 3D plant', () => {
    expect(validateConfig({ template: 'buffered' }).view).toBe('plant');
    expect(validateConfig(HeatPump3dCard.getStubConfig()).view).toBe('status');
  });

  it('suggests a compatible reading on the same device without silently applying it', async () => {
    const ed = await mountEditor({ view: 'status', entities: { duty: 'sensor.mode' } });
    const make = (entity_id: string, state: string, attributes = {}) => ({ entity_id, state, attributes });
    Object.assign(ed, { hass: {
      states: {
        'sensor.mode': make('sensor.mode', 'Heating'),
        'sensor.supply': make('sensor.supply', '31.5', { friendly_name: 'Supply probe', device_class: 'temperature' }),
        'sensor.other': make('sensor.other', '21.5', { friendly_name: 'Other probe', device_class: 'temperature' }),
      },
      entities: {
        'sensor.mode': { device_id: 'heat-pump' },
        'sensor.supply': { device_id: 'heat-pump', translation_key: 'flow_temperature' },
        'sensor.other': { device_id: 'different-device', translation_key: 'flow_temperature' },
      },
    } });
    const added = configEvents(ed);
    await ed.updateComplete;
    expect(ed.shadowRoot?.textContent).toContain('Heating');
    expect(buttonByText(ed, 'Use Other probe')).toBeUndefined();
    expect(added).toHaveLength(0);
    buttonByText(ed, 'Use Supply probe')?.click();
    expect(added.at(-1)?.entities.flow_temp).toBe('sensor.supply');
    ed.remove();
  });
});

describe('direct schematic', () => {
  it('draws the configured cylinder and inline return volumiser in the 2D fallback', async () => {
    const card = document.createElement('heat-pump-3d-card') as HeatPump3dCard;
    card.setConfig({ template: 'direct', unit: { kind: 'monobloc' }, dhw: { enabled: true }, inline_volumiser: true,
      entities: { duty: 'sensor.duty', primary_pump: 'binary_sensor.pump' } });
    card.hass = { states: {
      'sensor.duty': { entity_id: 'sensor.duty', state: 'DHW', attributes: {} },
      'binary_sensor.pump': { entity_id: 'binary_sensor.pump', state: 'on', attributes: {} },
    } };
    (card as unknown as { _showSchematic: boolean })._showSchematic = true; // the 2D fallback view of the Direct layout
    document.body.appendChild(card);
    await card.updateComplete;
    const root = card.shadowRoot!;
    expect(root.querySelector('.stage')).toBeNull();
    expect(root.querySelector('[data-active]')?.textContent).toContain('Hot-water cylinder');
    expect(root.querySelector('.schematic')?.textContent).toContain('Inline volumiser');
    card.setConfig({ template: 'direct' });
    await card.updateComplete;
    expect(root.querySelector('.schematic')?.textContent).not.toContain('Hot-water cylinder');
    expect(root.querySelector('.schematic')?.textContent).not.toContain('Inline volumiser');
    card.remove();
  });
});

it('renders a low-loss header and keeps DHW separate from the distribution loop', async () => {
  const card = document.createElement('heat-pump-3d-card') as HeatPump3dCard;
  card.setConfig({ template: 'separated', separator: 'header', dhw: { enabled: true } });
  (card as unknown as { _showSchematic: boolean })._showSchematic = true; // Show 2D: a heat-pump source is drawn in 3D
  document.body.appendChild(card);
  await card.updateComplete;
  const root = card.shadowRoot!;
  const layout = root.querySelector('.schematic')!;
  expect(root.querySelector('.stage')).toBeNull();
  expect(layout.textContent).toContain('Low-loss header');
  expect(layout.textContent).not.toContain('Four-port buffer');
  const top = [...layout.querySelectorAll(':scope > ul > li')];
  expect(top[0].textContent).toContain('Distribution circuit');
  expect(top[1].textContent).toContain('Hot-water cylinder');
  expect(top[1].textContent).not.toContain('Distribution circuit');
  card.remove();
});

it('shows shared tees for a two-pipe buffer and separate lower returns for a three-pipe buffer', async () => {
  const card = document.createElement('heat-pump-3d-card') as HeatPump3dCard;
  const config = { template: 'separated', entities: { buffer_top: 'sensor.buffer' } };
  card.setConfig({ ...config, separator: 'buffer_2' });
  (card as unknown as { _showSchematic: boolean })._showSchematic = true; // Show 2D: a heat-pump source is drawn in 3D
  card.hass = { states: { 'sensor.buffer': { entity_id: 'sensor.buffer', state: '35', attributes: { unit_of_measurement: '°C' } } } };
  document.body.appendChild(card);
  await card.updateComplete;
  const root = card.shadowRoot!;
  const svg = () => root.querySelector('.separator-diagram')!;
  expect(svg().getAttribute('aria-label')).toContain('Shared supply tee and shared return tee');
  const sharedReturn = svg().querySelector('.return-line')?.getAttribute('d');
  expect(root.querySelector('.schematic')?.textContent).toContain('35.0 °C');

  card.setConfig({ ...config, separator: 'buffer_3' });
  await card.updateComplete;
  expect(svg().getAttribute('aria-label')).toContain('return connect separately');
  expect(svg().querySelector('.return-line')?.getAttribute('d')).not.toBe(sharedReturn);
  expect(root.querySelector('.schematic')?.textContent).toContain('35.0 °C');
  card.remove();
});

it('shows metered period COP and scope in the simple status card', async () => {
  const card = document.createElement('heat-pump-3d-card') as HeatPump3dCard;
  card.setConfig({ view: 'status', efficiency: { scope: 'Heat pump and pumps', defrost: 'excluded',
    periods: { day: { heat: 'sensor.heat_today', electricity: 'sensor.electric_today' } } } });
  card.hass = { states: {
    'sensor.heat_today': { entity_id: 'sensor.heat_today', state: '36', attributes: { unit_of_measurement: 'kWh' } },
    'sensor.electric_today': { entity_id: 'sensor.electric_today', state: '12', attributes: { unit_of_measurement: 'kWh' } },
  } };
  document.body.appendChild(card);
  await card.updateComplete;
  const panel = card.shadowRoot?.querySelector('.period-cop');
  expect(panel?.querySelector('summary')?.textContent?.replace(/\s+/g, ' ')).toContain('Today Electricity 12 kWh Heat 36 kWh COP 3.00');
  expect(panel?.textContent).toContain('Heat pump and pumps · Defrost losses excluded');
  card.remove();
});

it('explains return water temperature without changing the configured entity', async () => {
  const ed = await mountEditor({ template: 'buffered', entities: { return_temp: 'sensor.hp_return' } });
  const emitted = configEvents(ed);
  const summary = ed.shadowRoot?.querySelector<HTMLElement>('summary[aria-label="Help: Return water temperature"]');
  const help = summary?.parentElement as HTMLDetailsElement | undefined;
  expect(help?.open).toBe(false);
  summary?.click();
  expect(help?.open).toBe(true);
  expect(help?.textContent).toContain('water coming back into the heat pump');
  expect(ed.shadowRoot?.querySelector<HTMLInputElement>('[data-field="entities.return_temp"] input')?.value).toBe('sensor.hp_return');
  expect(emitted).toHaveLength(0);
  ed.remove();
});

it('shows parallel boiler and heat-pump activity beside distinct hot-water routing', async () => {
  const card = document.createElement('heat-pump-3d-card') as HeatPump3dCard;
  card.setConfig({ template: 'separated', source: 'hybrid', dhw: { enabled: true },
    entities: { duty: 'sensor.mode', boiler_running: 'binary_sensor.boiler', boiler_pump: 'binary_sensor.boiler_pump' } });
  card.hass = { states: Object.fromEntries([
    ['sensor.mode', 'DHW'], ['binary_sensor.boiler', 'on'], ['binary_sensor.boiler_pump', 'on'],
  ].map(([entity_id, state]) => [entity_id, { entity_id, state, attributes: {} }])) };
  document.body.appendChild(card);
  await card.updateComplete;
  // a hybrid is drawn in 3D: Show 2D opens the schematic
  [...card.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Show 2D')?.click();
  await card.updateComplete;
  const text = card.shadowRoot?.querySelector('.schematic')?.textContent?.replace(/\s+/g, ' ');
  expect(text).toContain('Parallel boiler on heating branch · Running');
  expect(text).toContain('Hot-water cylinder Heat-pump branch');
  card.remove();
});

describe('direct layout editor', () => {
  it('labels_direct_and_monobloc_as_available', () => {
    const labels = JSON.stringify(TAB_FIELDS.heat_pump);
    expect(labels).toContain('"label":"Direct to emitters"');
    expect(labels).toContain('"label":"Monobloc (outdoor unit only)"');
    expect(labels).not.toContain('Direct to emitters (2D');
    expect(labels).not.toContain('Monobloc (coming');
  });
  it('direct_keeps_volumiser_and_cylinder_checkboxes', async () => {
    const ed = await mountEditor({ template: 'direct' });
    await openTab(ed, TABS.indexOf('tanks'));
    const text = ed.shadowRoot!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Inline volumiser on the shared return');
    expect(text).toContain('Hot-water cylinder with a diverter valve');
    ed.remove();
  });
});

describe('hydraulically separated layout editor', () => {
  it('labels_separated_without_the_2d_qualifier', () => {
    const labels = JSON.stringify(TAB_FIELDS.heat_pump);
    expect(labels).toContain('"label":"Hydraulically separated"');
    expect(labels).not.toContain('2D schematic');
  });
  it('describes_boiler_and_hybrid_sources_without_a_2d_only_note', async () => {
    for (const source of ['boiler', 'hybrid', 'heat_pump']) {
      const ed = await mountEditor({ template: 'separated', source });
      const text = ed.shadowRoot!.textContent!;
      expect(text, source).not.toContain('2D schematic');
      expect(text, source).not.toMatch(/stay 2D|shown as a 2D/);
      if (source === 'boiler') expect(text).toContain('The wall-hung boiler feeds the separator');
      if (source === 'hybrid') expect(text).toContain('The optional cylinder is on the heat-pump branch');
      ed.remove();
    }
  });
});

describe('heating only layout editor', () => {
  it('labels_heating_only_as_available', () => {
    const labels = JSON.stringify(TAB_FIELDS.heat_pump);
    expect(labels).toContain('"label":"Heating only"');
    expect(labels).not.toMatch(/Heating only \(/);
  });
  it('shows_buffer_and_circuits_but_no_cylinder', async () => {
    const ed = await mountEditor({ template: 'heating_only' });
    await openTab(ed, TABS.indexOf('tanks'));
    const heads = () => [...ed.shadowRoot!.querySelectorAll('#panel h4')].map((h) => h.textContent!.replace(/\s+/g, ' ').trim());
    expect(heads().some((h) => h.startsWith('Buffer'))).toBe(true);
    expect(heads().some((h) => h.includes('Hot water'))).toBe(false);
    const text = ed.shadowRoot!.querySelector('#panel')!.textContent!.replace(/\s+/g, ' ');
    expect(text).not.toContain('Hot-water cylinder with a diverter valve');
    expect(text).not.toContain('Inline volumiser');
    await openTab(ed, TABS.indexOf('circuits'));
    expect(heads().some((h) => h.startsWith('Mixed circuit'))).toBe(true);
    expect(heads().some((h) => h.startsWith('Unmixed circuit'))).toBe(true);
    ed.remove();
  });
});
