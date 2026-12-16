import { afterEach, describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { HINT_TAG, HUD_TAG } from '../src/identity';
import { t } from '../src/i18n';
import '../src/ui/hint';
import '../src/ui/hud';
import { makeHass, type Ent } from './preset-hass';

type Hint = HTMLElement & { topic: string; lang: string; open: boolean; updateComplete: Promise<unknown> };
type Hud = HTMLElement & { state: unknown; engineer: boolean; parts?: unknown; updateComplete: Promise<unknown> };

async function hint(topic = 'cop', lang = 'en'): Promise<Hint> {
  const el = document.createElement(HINT_TAG) as Hint;
  el.topic = topic;
  el.lang = lang;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}
const button = (el: Hint) => el.shadowRoot!.querySelector('button')!;
const tip = (el: Hint) => el.shadowRoot!.querySelector('.tip');
async function click(el: Hint) { button(el).click(); await el.updateComplete; }

afterEach(() => { document.body.innerHTML = ''; });

describe('hints', () => {
  it('hint_toggles_tooltip', async () => {
    const el = await hint();
    expect(button(el).getAttribute('aria-label')).toBe(t('en', 'hint.button'));
    expect(tip(el)).toBeNull();
    await click(el);
    expect(tip(el)?.textContent?.trim()).toBe(t('en', 'hint.cop'));
    expect(button(el).getAttribute('aria-expanded')).toBe('true');
    await click(el);
    expect(tip(el)).toBeNull();
  });

  it('hint_closes_on_escape_and_outside_tap', async () => {
    const a = await hint('cop');
    const b = await hint('dt');
    await click(a);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await a.updateComplete;
    expect(a.open).toBe(false);
    await click(a);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    await a.updateComplete;
    expect(a.open).toBe(false);
    await click(a);
    await click(b);
    await a.updateComplete;
    expect(a.open).toBe(false);
    expect(b.open).toBe(true);
  });

  it('hud_places_hints', async () => {
    const make = async (duty: string, engineer: boolean) => {
      const cfg = validateConfig({ template: 'buffered', entities: { duty: 'sensor.d', cop: 'sensor.c', flow_temp: 'sensor.f', return_temp: 'sensor.r' } });
      const states: Record<string, Ent> = { 'sensor.d': { state: duty }, 'sensor.c': { state: '3.2' },
        'sensor.f': { state: '35', unit: '°C' }, 'sensor.r': { state: '30', unit: '°C' } };
      const el = document.createElement(HUD_TAG) as Hud;
      el.state = deriveState(cfg, makeHass(states));
      el.engineer = engineer;
      el.parts = { buffer: true, cylinder: true };
      document.body.appendChild(el);
      await el.updateComplete;
      return el;
    };
    const topics = (el: Hud) => [...el.shadowRoot!.querySelectorAll(HINT_TAG)].map((h) => (h as Hint).topic);
    const heating = await make('heating', true);
    expect(topics(heating)).toEqual(expect.arrayContaining(['cop', 'dt', 'buffer']));
    const defrost = await make('defrost', false);
    expect(defrost.shadowRoot!.querySelector(`.pill ${HINT_TAG}`)).not.toBeNull();
    expect((defrost.shadowRoot!.querySelector(`.pill ${HINT_TAG}`) as Hint).topic).toBe('defrost');
  });

  it('greek_hint_text', async () => {
    const el = await hint('buffer', 'el');
    await click(el);
    expect(tip(el)?.textContent?.trim()).toBe(t('el', 'hint.buffer'));
  });
});
