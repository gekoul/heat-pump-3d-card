import { vi } from 'vitest';

let pickCb: ((role: string) => void) | null = null;
vi.mock('../src/scene/engine', () => ({
  createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: (cb: (r: string) => void) => { pickCb = cb; } }),
}));

import '../src/heat-pump-3d-card';
import '../src/ui/hud';
import { formatTemp, formatPower, formatCop, formatStat, heatKpi } from '../src/ui/format';
import type { PlantState } from '../src/state/derive';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

const STATE: PlantState = {
  mode: 'heating', compressor: true, primaryFlow: true, diverter: 'heating', secondaryFlow: true, directFlow: null,
  zones: [{ name: 'Attic', type: 'underfloor', circuit: 'mixed', demand: false, flowing: false, fan: null, temp: null, label: 'off' }, { name: 'Bedrooms', type: 'underfloor', circuit: 'mixed', demand: true, flowing: true, fan: null, temp: 21, label: 'heating' }],
  stats: [],
  temps: { outdoor: 6.2, flow: 34.1, ret: 30.6, dhwTop: null, dhwBottom: 39, bufTop: 33.4, bufBottom: 29.8, direct: null },
  kpi: { heatKw: 5.3, cop: null, powerKw: 1.62 },
  reasons: { compressor: 'power 1620 W > 300 W', mode: 'duty = Heating' },
};

describe('ui', () => {
  it('pick_fires_more_info', async () => {
    const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void };
    card.setConfig({
      template: 'buffered',
      emitters: { underfloor: ['Attic', 'Bedrooms'] },
      entities: { zones: ['binary_sensor.attic_valve', 'binary_sensor.bedrooms_valve'], dhw_top: 'sensor.boiler_top' },
    });
    document.body.appendChild(card);
    await settle();
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    pickCb!('zone_1');
    pickCb!('dhw');
    expect(seen).toEqual(['binary_sensor.bedrooms_valve', 'sensor.boiler_top']);
    card.remove();
  });

  it('pick_zone_without_control_falls_back_to_temperature', async () => {
    const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void };
    card.setConfig({
      template: 'buffered',
      zones: [{ name: 'Kitchen', type: 'radiator', temperature: 'sensor.kitchen_temp' }, { name: 'Hall', type: 'radiator' }],
    });
    document.body.appendChild(card);
    await settle();
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    pickCb!('zone_0');
    pickCb!('zone_1');
    expect(seen).toEqual(['sensor.kitchen_temp']);
    card.remove();
  });

  it('engineer_zone_rows_keyed_by_index_show_names', async () => {
    const hud = document.createElement('hp3d-hud') as HTMLElement & { state: PlantState; engineer: boolean; updateComplete: Promise<unknown> };
    hud.state = {
      ...STATE,
      zones: [{ ...STATE.zones[0], name: 'Room' }, { ...STATE.zones[1], name: 'Room' }],
      reasons: { ...STATE.reasons, 'zone:0': 'reason-zero', 'zone:1': 'reason-one' },
    };
    hud.engineer = true;
    document.body.appendChild(hud);
    await hud.updateComplete;
    const rows = [...hud.shadowRoot!.querySelectorAll('.row')].map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows.some((r) => r.startsWith('Room') && r.includes('reason-zero'))).toBe(true);
    expect(rows.some((r) => r.startsWith('Room') && r.includes('reason-one'))).toBe(true);
    // index keys are not listed again as generic reason rows
    expect(rows.some((r) => r.startsWith('zone:'))).toBe(false);
    hud.remove();
  });

  describe('engineer rows follow the plant parts', () => {
    type Hud = HTMLElement & { state: PlantState; engineer: boolean; parts?: { buffer: boolean; cylinder: boolean }; updateComplete: Promise<unknown> };
    const rowsFor = async (parts?: { buffer: boolean; cylinder: boolean }) => {
      const hud = document.createElement('hp3d-hud') as Hud;
      hud.state = STATE;
      hud.engineer = true;
      if (parts) hud.parts = parts;
      document.body.appendChild(hud);
      await hud.updateComplete;
      const labels = [...hud.shadowRoot!.querySelectorAll('.row b')].map((b) => b.textContent);
      hud.remove();
      return labels;
    };
    it('direct_without_cylinder_hides_both', async () => {
      const l = await rowsFor({ buffer: false, cylinder: false });
      expect(l).not.toContain('buffer bottom');
      expect(l).not.toContain('cylinder bottom');
    });
    it('direct_with_cylinder_shows_cylinder_only', async () => {
      const l = await rowsFor({ buffer: false, cylinder: true });
      expect(l).toContain('cylinder bottom');
      expect(l).not.toContain('buffer bottom');
    });
    it('buffered_unchanged', async () => {
      for (const parts of [undefined, { buffer: true, cylinder: true }]) {
        const l = await rowsFor(parts);
        expect(l).toContain('cylinder bottom');
        expect(l).toContain('buffer bottom');
      }
    });
    it('card_passes_plant_parts_to_hud', async () => {
      const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void };
      card.setConfig({ template: 'direct', entities: { power: 'sensor.p' } });
      document.body.appendChild(card);
      await settle();
      const hud = card.shadowRoot!.querySelector('hp3d-hud') as Hud;
      expect(hud.parts).toMatchObject({ buffer: false, cylinder: false });
      card.remove();
    });
    it('heating_only_hides_cylinder_rows', async () => {
      const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void };
      card.setConfig({ template: 'heating_only', entities: { power: 'sensor.p' } });
      document.body.appendChild(card);
      await settle();
      const hud = card.shadowRoot!.querySelector('hp3d-hud') as Hud;
      expect(hud.parts).toMatchObject({ buffer: true, cylinder: false });
      card.remove();
      const l = await rowsFor({ buffer: true, cylinder: false });
      expect(l).not.toContain('cylinder bottom');
      expect(l).toContain('buffer bottom');
    });
    it('separated_header_has_no_tank_rows_buffers_keep_theirs', async () => {
      for (const [separator, buffer] of [['header', false], ['buffer', true], ['buffer_2', true], ['buffer_3', true]] as const) {
        const card = document.createElement('heat-pump-3d-card') as HTMLElement & { setConfig(c: unknown): void };
        card.setConfig({ template: 'separated', separator, entities: { power: 'sensor.p' } });
        document.body.appendChild(card);
        await settle();
        const hud = card.shadowRoot!.querySelector('hp3d-hud') as Hud;
        expect(hud.parts, separator).toMatchObject({ buffer, cylinder: false });
        card.remove();
      }
      const l = await rowsFor({ buffer: false, cylinder: false });
      expect(l).not.toContain('buffer bottom');
      expect(l).not.toContain('cylinder bottom');
    });
  });

  it('hud_shows_dash_for_null', async () => {
    const hud = document.createElement('hp3d-hud') as HTMLElement & { state: PlantState; updateComplete: Promise<unknown> };
    hud.state = STATE;
    document.body.appendChild(hud);
    await hud.updateComplete;
    const text = hud.shadowRoot!.textContent!;
    expect(text).toContain('—');
    expect(text).not.toContain('NaN');
    expect(text).toContain('5.3');
    hud.remove();
  });

  it('engineer_shows_reasons', async () => {
    const hud = document.createElement('hp3d-hud') as HTMLElement & { state: PlantState; engineer: boolean; updateComplete: Promise<unknown> };
    hud.state = STATE;
    hud.engineer = true;
    document.body.appendChild(hud);
    await hud.updateComplete;
    expect(hud.shadowRoot!.textContent).toContain('power 1620 W > 300 W');
    hud.remove();
  });

  it('engineer_shows_energy_section', async () => {
    const hud = document.createElement('hp3d-hud') as HTMLElement & { state: PlantState; engineer: boolean; updateComplete: Promise<unknown> };
    hud.state = { ...STATE, kpi: { heatKw: 5.3, cop: 3.27, powerKw: 1.62 }, reasons: { ...STATE.reasons, heat: 'heat output sensor', cop: 'heat ÷ power' } };
    hud.engineer = true;
    document.body.appendChild(hud);
    await hud.updateComplete;
    const t = hud.shadowRoot!.textContent!;
    expect(t).toContain('Electricity in');
    expect(t).toContain('1.62 kW');
    expect(t).toContain('Heat out');
    expect(t).toContain('heat output sensor');
    expect(t).toContain('COP');
    expect(t).toContain('heat ÷ power');
    hud.remove();
  });

  it('no_data_mark', () => {
    expect(formatTemp(null)).toBe('no data');
    expect(formatTemp(46.24)).toBe('46.2 °C');
    expect(formatPower(0.019)).toBe('19 W');
    expect(formatPower(1.62)).toBe('1.62 kW');
    expect(formatPower(null)).toBe('—');
    expect(formatCop(null)).toBe('—');
    expect(formatCop(3.271)).toBe('3.27');
    expect(formatStat(12.46, 'kWh')).toBe('12.5 kWh');
    expect(formatStat(3.214, '')).toBe('3.21');
    expect(formatStat(412.6, 'kWh')).toBe('413 kWh');
    expect(formatStat(null, 'kWh')).toBe('no data');
    expect(formatStat(23, '')).toBe('23');          // counts stay whole
    expect(formatStat(null, '', 'Heating')).toBe('Heating');
  });
});

describe('heat headline', () => {
  it('heat_output_label_never_negative_outside_cooling_and_defrost', () => {
    expect(heatKpi('heating', 4.2)).toEqual({ kw: 4.2, label: 'Heat output' });
    expect(heatKpi('heating', -1.3)).toEqual({ kw: 0, label: 'Heat output' });
    expect(heatKpi('dhw', -0.4)).toEqual({ kw: 0, label: 'Heat output' });
    expect(heatKpi('idle', null)).toEqual({ kw: null, label: 'Heat output' });
  });
  it('cooling_output_is_positive_and_defrost_keeps_raw_value', () => {
    expect(heatKpi('cooling', -3.1)).toEqual({ kw: 3.1, label: 'Cooling output' });
    expect(heatKpi('defrost', -2)).toEqual({ kw: -2, label: 'Defrost heat transfer' });
  });
});
