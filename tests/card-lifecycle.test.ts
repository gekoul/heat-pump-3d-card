import { vi } from 'vitest';

const live = new Set<object>();
const createEngine = vi.fn();
vi.mock('../src/scene/engine', () => ({ createEngine: (...a: unknown[]) => createEngine(...a) }));

import '../src/heat-pump-3d-card';
import type { HomeAssistant } from '../src/types';

const CONFIG = { template: 'buffered', entities: { power: 'sensor.p' } };
const hass = (w: number): HomeAssistant => ({
  states: { 'sensor.p': { entity_id: 'sensor.p', state: String(w), attributes: { unit_of_measurement: 'W' } } },
});

function fakeEngine() {
  const e = {
    apply: vi.fn(),
    onPick: vi.fn(),
    resetView: vi.fn(),
    dispose: vi.fn(() => live.delete(e)),
  };
  live.add(e);
  return e;
}

async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

type Card = HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };

describe('card lifecycle', () => {
  beforeEach(() => {
    createEngine.mockReset();
    live.clear();
    document.body.innerHTML = '';
  });

  it('set_hass_does_not_rebuild', async () => {
    let engine!: ReturnType<typeof fakeEngine>;
    createEngine.mockImplementation(async () => (engine = fakeEngine()));
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    card.hass = hass(1000);
    document.body.appendChild(card);
    await settle();
    for (let i = 0; i < 50; i++) card.hass = hass(1000 + i);
    await settle();
    expect(createEngine).toHaveBeenCalledTimes(1);
    expect(engine.apply.mock.calls.length).toBeGreaterThanOrEqual(50);
  });

  it('dispose_releases_renderer', async () => {
    createEngine.mockImplementation(async () => fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    card.hass = hass(1000);
    for (let i = 0; i < 20; i++) {
      document.body.appendChild(card);
      await settle();
      card.remove();
      await settle();
    }
    expect(createEngine).toHaveBeenCalledTimes(20);
    expect(live.size).toBe(0);
  });

  it('disposes_engine_that_resolves_after_removal', async () => {
    let resolve!: (e: unknown) => void;
    createEngine.mockImplementation(() => new Promise((r) => (resolve = r)));
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    document.body.appendChild(card);
    await settle();
    card.remove();
    resolve(fakeEngine());
    await settle();
    expect(live.size).toBe(0);
  });

  it('set_config_during_mount_rebuilds_for_the_new_config', async () => {
    const resolvers: ((e: unknown) => void)[] = [];
    createEngine.mockImplementation(() => new Promise((r) => resolvers.push(r)));
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    document.body.appendChild(card);
    await settle();
    card.setConfig({ ...CONFIG, dhw: { litres: 200 } }); // edited while the first scene is still loading
    await settle();
    resolvers.forEach((r) => r(fakeEngine()));
    await settle();
    expect(createEngine).toHaveBeenCalledTimes(2);
    expect((createEngine.mock.calls[1][1] as { dhw: { litres: number } }).dhw.litres).toBe(200);
    expect(live.size).toBe(1); // the stale first engine was disposed
    card.remove();
  });

  it('load_error_recovers_on_config_change_and_reconnect', async () => {
    createEngine.mockRejectedValueOnce(new Error('outdoor_split.glb: 404')).mockImplementation(async () => fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    document.body.appendChild(card);
    await settle();
    card.remove();
    document.body.appendChild(card);       // e.g. tablet wakes, view switched back
    await settle();
    await card.updateComplete;
    expect(createEngine).toHaveBeenCalledTimes(2);
    expect(card.shadowRoot!.textContent).not.toContain('404');
    card.remove();
  });


  it('can switch to a live 2D view and back without changing its configuration', async () => {
    const engine = fakeEngine();
    createEngine.mockResolvedValueOnce(engine).mockImplementation(async () => fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ ...CONFIG, entities: { ...CONFIG.entities, flow_temp: 'sensor.flow' } });
    card.hass = { states: { 'sensor.flow': { entity_id: 'sensor.flow', state: '34', attributes: { unit_of_measurement: '°C' } } } };
    document.body.appendChild(card);
    await settle();
    const button = (label: string) => [...card.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
    button('Reset view').click();
    expect(engine.resetView).toHaveBeenCalledOnce();
    button('Show 2D').click();
    await settle();
    expect(engine.dispose).toHaveBeenCalledOnce();
    expect(card.shadowRoot?.querySelector('.schematic')).not.toBeNull();
    expect(card.shadowRoot?.textContent).toContain('34.0 °C');
    button('Show 3D').click();
    await settle();
    expect(createEngine).toHaveBeenCalledTimes(2);
    expect(card.shadowRoot?.querySelector('.stage')).not.toBeNull();
    card.remove();
  });

  it('keeps readings visible when WebGL is lost and allows manual retry', async () => {
    createEngine.mockImplementation(async () => fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    card.hass = hass(1000);
    document.body.appendChild(card);
    await settle();
    createEngine.mock.calls[0][2].onContextLost();
    await settle();
    expect(card.shadowRoot?.textContent).toContain('WebGL context was lost.');
    expect(card.shadowRoot?.textContent).toContain('1.00 kW');
    expect(card.shadowRoot?.querySelector('.schematic')).not.toBeNull();
    const retry = [...card.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Retry 3D')!;
    retry.click();
    await settle();
    expect(createEngine).toHaveBeenCalledTimes(2);
    expect(card.shadowRoot?.querySelector('.stage')).not.toBeNull();
    card.remove();
  });

  it('direct_template_mounts_the_3d_engine', async () => {
    createEngine.mockImplementation(async () => fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ template: 'direct', entities: { power: 'sensor.p' } });
    document.body.appendChild(card);
    await settle();
    expect(createEngine).toHaveBeenCalledTimes(1);
    expect(card.shadowRoot?.querySelector('.stage')).not.toBeNull();
    expect(card.shadowRoot?.querySelector('.schematic')).toBeNull();
    card.remove();
  });

  it('direct_fallback_is_the_direct_schematic', async () => {
    createEngine.mockRejectedValue(new Error('no webgl'));
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ template: 'direct', entities: { power: 'sensor.p' } });
    document.body.appendChild(card);
    await settle();
    expect(card.shadowRoot?.querySelector('.schematic')?.getAttribute('aria-label')).toBe('Direct system pipework');
    card.remove();
  });

  it('direct_show_2d_renders_the_direct_schematic', async () => {
    createEngine.mockResolvedValue(fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ template: 'direct', entities: { power: 'sensor.p' } });
    document.body.appendChild(card);
    await settle();
    const show2d = [...card.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Show 2D')!;
    show2d.click();
    await settle();
    expect(card.shadowRoot?.querySelector('.schematic')?.getAttribute('aria-label')).toBe('Direct system pipework');
    card.remove();
  });

  it('separated_heat_pump_mounts_the_3d_engine', async () => {
    for (const separator of ['buffer', 'buffer_2', 'buffer_3', 'header']) {
      createEngine.mockReset();
      createEngine.mockImplementation(async () => fakeEngine());
      const card = document.createElement('heat-pump-3d-card') as Card;
      card.setConfig({ template: 'separated', separator, entities: { power: 'sensor.p' } });
      document.body.appendChild(card);
      await settle();
      expect(createEngine, separator).toHaveBeenCalledTimes(1);
      expect(card.shadowRoot?.querySelector('.stage')).not.toBeNull();
      expect(card.shadowRoot?.querySelector('.schematic')).toBeNull();
      card.remove();
    }
  });

  it('separated_boiler_and_hybrid_mount_the_3d_engine_and_show_2d_opens_the_schematic', async () => {
    for (const source of ['boiler', 'hybrid']) {
      createEngine.mockReset();
      createEngine.mockImplementation(async () => fakeEngine());
      const card = document.createElement('heat-pump-3d-card') as Card;
      card.setConfig({ template: 'separated', source, entities: { boiler_running: 'binary_sensor.boiler' } });
      document.body.appendChild(card);
      await settle();
      expect(createEngine, source).toHaveBeenCalledTimes(1);
      expect(card.shadowRoot?.querySelector('.stage'), source).not.toBeNull();
      expect(card.shadowRoot?.querySelector('.schematic'), source).toBeNull();
      const show2d = [...card.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Show 2D')!;
      show2d.click();
      await settle();
      expect(card.shadowRoot?.querySelector('.schematic')?.getAttribute('aria-label'), source).toBe('Hydraulically separated system');
      card.remove();
    }
  });

  it('boiler_source_setup_hint_asks_for_boiler_readings', async () => {
    createEngine.mockImplementation(async () => fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ template: 'separated', source: 'boiler' });
    document.body.appendChild(card);
    await settle();
    expect(card.shadowRoot?.querySelector('.setup')?.textContent).toContain('boiler');
    card.setConfig({ template: 'separated', source: 'boiler', entities: { boiler_running: 'binary_sensor.boiler' } });
    await settle();
    expect(card.shadowRoot?.querySelector('.setup')).toBeNull();
    card.remove();
  });

  it('picking_the_boiler_opens_its_running_signal', () => {
    const card = document.createElement('heat-pump-3d-card') as Card & { _onPick(role: string): void };
    card.setConfig({ template: 'separated', source: 'hybrid', entities: { boiler_running: 'binary_sensor.boiler', boiler_supply: 'sensor.boiler_supply' } });
    const received = vi.fn();
    card.addEventListener('hass-more-info', received);
    card._onPick('boiler');
    expect(received.mock.calls[0][0].detail.entityId).toBe('binary_sensor.boiler');
    card.setConfig({ template: 'separated', source: 'boiler', entities: { boiler_supply: 'sensor.boiler_supply' } });
    card._onPick('boiler');
    expect(received.mock.calls[1][0].detail.entityId).toBe('sensor.boiler_supply');
  });

  it('separated_show_2d_and_fallback_render_the_separated_schematic', async () => {
    createEngine.mockResolvedValue(fakeEngine());
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ template: 'separated', separator: 'buffer_3', entities: { power: 'sensor.p' } });
    document.body.appendChild(card);
    await settle();
    const show2d = [...card.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Show 2D')!;
    show2d.click();
    await settle();
    expect(card.shadowRoot?.querySelector('.schematic')?.getAttribute('aria-label')).toBe('Hydraulically separated system');
    expect(card.shadowRoot?.querySelector('.separator-diagram')?.getAttribute('aria-label')).toContain('Three-pipe buffer');
    card.remove();

    createEngine.mockReset();
    createEngine.mockRejectedValue(new Error('no webgl'));
    const failed = document.createElement('heat-pump-3d-card') as Card;
    failed.setConfig({ template: 'separated', separator: 'header', entities: { power: 'sensor.p' } });
    document.body.appendChild(failed);
    await settle();
    expect(failed.shadowRoot?.querySelector('.schematic')?.getAttribute('aria-label')).toBe('Hydraulically separated system');
    failed.remove();
  });

  it('direct_card_size_is_8', () => {
    const card = document.createElement('heat-pump-3d-card') as Card & { getCardSize(): number };
    card.setConfig({ template: 'direct' });
    expect(card.getCardSize()).toBe(8);
    card.setConfig({ template: 'separated' });
    expect(card.getCardSize()).toBe(8);
    card.setConfig({ template: 'separated', source: 'boiler' });
    expect(card.getCardSize()).toBe(8);
  });

  it('opens the target supply sensor from the keyboard-accessible equipment list', async () => {
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ view: 'status', entities: { flow_target: 'sensor.target' } });
    card.hass = { states: { 'sensor.target': { entity_id: 'sensor.target', state: '42', attributes: { unit_of_measurement: '°C' } } } };
    document.body.appendChild(card);
    await settle();
    const received = vi.fn();
    card.addEventListener('hass-more-info', received);
    const target = card.shadowRoot?.querySelector<HTMLButtonElement>('.equipment button');
    expect(target?.textContent).toBe('Target supply');
    expect(card.shadowRoot?.querySelector('.equipment')?.textContent).toContain('42.0 °C');
    target?.click();
    expect(received.mock.calls[0][0].detail.entityId).toBe('sensor.target');
    card.remove();
  });

  it('asset_load_error_is_shown', async () => {
    createEngine.mockRejectedValue(new Error('outdoor_split.glb: 404'));
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig(CONFIG);
    document.body.appendChild(card);
    await settle();
    await card.updateComplete;
    expect(card.shadowRoot!.textContent).toContain('outdoor_split.glb: 404');
  });
});
