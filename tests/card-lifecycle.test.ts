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
