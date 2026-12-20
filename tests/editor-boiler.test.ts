import { describe, expect, it } from 'vitest';
import '../src/editor/editor';
import { validateConfig } from '../src/config';
import { TAB_FIELDS } from '../src/editor/schema';
import { plantParts } from '../src/scene/plant';

type Raw = Record<string, any>;
type Ed = HTMLElement & { setConfig(c: unknown): void; updateComplete: Promise<unknown>; _config: Raw };

async function mountEditor(config: Raw): Promise<Ed> {
  const ed = document.createElement('heat-pump-3d-card-editor') as Ed;
  ed.setConfig(config);
  document.body.appendChild(ed);
  await ed.updateComplete;
  return ed;
}
const text = (ed: Ed) => ed.shadowRoot!.textContent!.replace(/\s+/g, ' ');
const button = (ed: Ed, label: string) =>
  [...ed.shadowRoot!.querySelectorAll('.seg button')].find((b) => b.textContent!.trim() === label) as HTMLButtonElement | undefined;
const fieldPaths = (ed: Ed) => [...ed.shadowRoot!.querySelectorAll('[data-field]')].map((f) => f.getAttribute('data-field'));
async function openTab(ed: Ed, id: string) {
  (ed.shadowRoot!.querySelector(`#tab-${id}`) as HTMLElement).click();
  await ed.updateComplete;
}
const BUFFERED = { template: 'buffered', zones: [{ name: 'Living', type: 'underfloor' }], entities: { flow_temp: 'sensor.flow' } };

describe('editor: boiler fuel and the Buffered switch', () => {
  it('buffered_offers_the_source_choice', async () => {
    const ed = await mountEditor(BUFFERED);
    expect(button(ed, 'Boiler')).toBeDefined();
    expect(button(ed, 'Parallel hybrid')).toBeDefined();
    ed.remove();
  });

  it('picking_boiler_in_buffered_switches_to_separated_buffer', async () => {
    const ed = await mountEditor(BUFFERED);
    button(ed, 'Boiler')!.click();
    await ed.updateComplete;
    expect(ed._config).toMatchObject({ template: 'separated', separator: 'buffer', source: 'boiler',
      zones: BUFFERED.zones, entities: BUFFERED.entities });
    expect(text(ed)).toContain('Boiler plants use the Separated layout with a four-port buffer, so the card switched to it.');
    ed.remove();
  });

  it('picking_boiler_in_buffered_keeps_the_cylinder', async () => {
    // Buffered always has a cylinder; Separated keeps one only with dhw.enabled, which a Buffered config rarely sets
    const ed = await mountEditor(BUFFERED);
    button(ed, 'Boiler')!.click();
    await ed.updateComplete;
    expect(ed._config.dhw?.enabled).toBe(true);
    expect(plantParts(validateConfig(ed._config)).cylinder).toBe(true);
    ed.remove();
  });

  it('switching_back_to_heat_pump_stays_valid', async () => {
    const ed = await mountEditor(BUFFERED);
    button(ed, 'Parallel hybrid')!.click();
    await ed.updateComplete;
    button(ed, 'Heat pump')!.click();
    await ed.updateComplete;
    const c = validateConfig(ed._config);
    expect(c).toMatchObject({ template: 'separated', separator: 'buffer', source: 'heat_pump' });
    expect(c.zones.map((z) => z.name)).toEqual(['Living']);
    expect(c.entities.flow_temp).toBe('sensor.flow');
    ed.remove();
  });

  it('fuel_choice_and_price_for_a_boiler', async () => {
    const ed = await mountEditor({ template: 'separated', source: 'boiler' });
    expect(fieldPaths(ed)).toContain('boiler.price');
    expect(fieldPaths(ed)).toContain('boiler.currency');
    expect(text(ed)).toContain('Price per m³ or kWh');
    button(ed, 'Pellet')!.click();
    await ed.updateComplete;
    expect(ed._config.boiler).toEqual({ fuel: 'pellet' });
    expect(text(ed)).toContain('Price per kg');
    ed.remove();
  });

  it('heat_pump_source_shows_no_fuel_fields', async () => {
    const ed = await mountEditor({ template: 'separated' });
    expect(button(ed, 'Pellet')).toBeUndefined();
    expect(fieldPaths(ed)).not.toContain('boiler.price');
    ed.remove();
  });

  it('fuel_specific_pickers_follow_the_fuel', async () => {
    const paths = async (fuel: string) => {
      const ed = await mountEditor({ template: 'separated', source: 'boiler', boiler: { fuel } });
      const p = fieldPaths(ed);
      ed.remove();
      return p;
    };
    expect(await paths('pellet')).toContain('entities.pellet_level');
    expect(await paths('pellet')).not.toContain('entities.oil_tank_level');
    expect(await paths('oil')).toContain('entities.oil_tank_level');
    expect(await paths('electric')).not.toContain('entities.boiler_flue_temp');
    expect(await paths('electric')).toContain('entities.boiler_status');
  });

  it('period_fuel_field_only_with_a_boiler', async () => {
    const withBoiler = await mountEditor({ template: 'separated', source: 'hybrid' });
    await openTab(withBoiler, 'efficiency');
    expect(fieldPaths(withBoiler)).toContain('efficiency.periods.day.fuel');
    withBoiler.remove();
    const heatPump = await mountEditor({ template: 'buffered' });
    await openTab(heatPump, 'efficiency');
    expect(fieldPaths(heatPump)).not.toContain('efficiency.periods.day.fuel');
    heatPump.remove();
  });

  it('compare_offers_pellet', () => {
    const json = JSON.stringify(TAB_FIELDS.efficiency);
    expect(json).toContain('"value":"pellet"');
    expect(json).toContain('pellet per kg');
  });
});
