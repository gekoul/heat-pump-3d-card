import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const createEngine = vi.fn();
vi.mock('../src/scene/engine', () => ({ createEngine: (...a: unknown[]) => createEngine(...a) }));

import '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { loadView, saveView, viewKey, type CameraView } from '../src/camera-view';
import type { EngineOptions } from '../src/scene/engine';

const VIEW: CameraView = { turn: 10, tilt: 0, zoom: 1.2, x: 0, y: 1, z: 0 };
const YAML = { turn: 0, tilt: 0, zoom: 2, x: 0, y: 0, z: 0 };
const KEY = viewKey({ template: 'buffered', source: 'heat_pump' });
type Card = HTMLElement & { setConfig(c: unknown): void; hass: unknown; updateComplete: Promise<unknown> };
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
let engine: Record<string, ReturnType<typeof vi.fn>>;
const options = () => createEngine.mock.calls.at(-1)![2] as EngineOptions;

async function mount(extra: object = {}): Promise<Card> {
  const card = document.createElement('heat-pump-3d-card') as Card;
  card.setConfig({ template: 'buffered', entities: {}, ...extra });
  card.hass = { states: {} };
  document.body.appendChild(card);
  await settle();
  return card;
}
const pin = (card: Card) => card.shadowRoot!.querySelector<HTMLButtonElement>('.save-view')!;
const reset = (card: Card) => card.shadowRoot!.querySelector<HTMLButtonElement>('.view-actions button')!;
const note = (card: Card) => card.shadowRoot!.querySelector('.view-note')?.textContent ?? '';

describe('saving the view', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    createEngine.mockReset();
    engine = { apply: vi.fn(), onPick: vi.fn(), resetView: vi.fn(), dispose: vi.fn(), getView: vi.fn(() => VIEW) };
    createEngine.mockImplementation(async () => engine);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  it('starts_from_the_standard_view_then_yaml_then_this_device', async () => {
    await mount();
    expect(options().view).toBeUndefined();
    await mount({ camera: { zoom: 2 } });
    expect(options().view).toEqual(YAML);
    saveView(KEY, VIEW);
    await mount({ camera: { zoom: 2 } });
    expect(options().view).toEqual(VIEW);
  });

  it('saves_confirms_and_reset_returns_to_it', async () => {
    const card = await mount({ camera: { zoom: 2 } });
    reset(card).click();
    expect(engine.resetView).toHaveBeenLastCalledWith(YAML);
    pin(card).click();
    await settle();
    expect(loadView(KEY)).toEqual(VIEW);
    expect(note(card)).toContain('Saved on this device');
    expect(pin(card).getAttribute('aria-pressed')).toBe('true');
    reset(card).click();
    expect(engine.resetView).toHaveBeenLastCalledWith(VIEW);
  });

  it('second_press_forgets_but_after_moving_it_saves_the_new_view', async () => {
    const card = await mount();
    pin(card).click();
    await settle();
    options().onMoved!();
    await settle();
    expect(pin(card).getAttribute('aria-pressed')).toBe('false');
    const moved = { ...VIEW, y: 2 };
    engine.getView.mockReturnValue(moved);
    pin(card).click();
    await settle();
    expect(loadView(KEY)).toEqual(moved);
    pin(card).click();
    await settle();
    expect(loadView(KEY)).toBeUndefined();
    expect(pin(card).getAttribute('aria-pressed')).toBe('false');
    reset(card).click();
    expect(engine.resetView).toHaveBeenLastCalledWith(undefined);
  });

  it('says_so_when_the_browser_blocks_storage', async () => {
    const card = await mount();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    pin(card).click();
    await settle();
    spy.mockRestore();
    expect(note(card)).toContain('could not be saved');
    expect(pin(card).getAttribute('aria-pressed')).toBe('false');
  });
});

describe('editor: default view', () => {
  beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });
  async function editor(config: object) {
    const el = document.createElement('heat-pump-3d-card-editor') as Card;
    el.setConfig({ type: 'custom:heat-pump-3d-card', template: 'buffered', view: 'plant', ...config });
    const changes: Record<string, unknown>[] = [];
    el.addEventListener('config-changed', (e) => changes.push((e as CustomEvent).detail.config));
    document.body.appendChild(el);
    await settle();
    return { el, changes, q: (s: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(s) };
  }
  it('copies_this_devices_view_into_the_card_and_removes_it_again', async () => {
    saveView(KEY, VIEW);
    const { el, changes, q } = await editor({});
    expect(q('.camera-clear')).toBeNull();
    q('.camera-use')!.click();
    await settle();
    expect(changes.at(-1)!.camera).toEqual(VIEW);
    q('.camera-clear')!.click();
    await settle();
    expect(changes.at(-1)!.camera).toBeUndefined();   // the editor's way to drop a key, as for language
    expect(el.shadowRoot!.querySelector('.camera-clear')).toBeNull();
  });
  it('explains_when_nothing_is_saved_and_hides_on_the_simple_view', async () => {
    const a = await editor({});
    a.q('.camera-use')!.click();
    await settle();
    expect(a.changes).toHaveLength(0);
    expect(a.q('.camera-field')!.textContent).toContain('No saved view');
    const b = await editor({ view: 'status' });
    expect(b.q('.camera-field')).toBeNull();
  });
});
