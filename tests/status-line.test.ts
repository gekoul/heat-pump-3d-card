import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/scene/engine', () => ({
  createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn(), resetView: vi.fn() }),
}));

import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { plainStatus } from '../src/state/plain-status';
import { HUD_TAG } from '../src/identity';
import '../src/ui/hud';
import '../src/heat-pump-3d-card';
import type { HomeAssistant } from '../src/types';
import { makeHass } from './preset-hass';

type Hud = HTMLElement & { state: unknown; status: unknown; updateComplete: Promise<unknown> };
type Card = HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

describe('status line', () => {
  it('hud_shows_status_line', async () => {
    const cfg = validateConfig({ template: 'direct', entities: { duty: 'sensor.d', cop: 'sensor.c' } });
    const state = deriveState(cfg, makeHass({ 'sensor.d': { state: 'heating' }, 'sensor.c': { state: '3.84' } }));
    const el = document.createElement(HUD_TAG) as Hud;
    el.state = state;
    el.status = plainStatus(state, cfg, 'en');
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.say .long')?.textContent).toBe('Heating the house · 3.8× more heat than the electricity it uses');
    expect(el.shadowRoot!.querySelector('.say .short')?.textContent).toBe('Heating the house');
  });

  it('status_view_uses_sentence', async () => {
    const card = document.createElement('heat-pump-3d-card') as Card;
    card.setConfig({ template: 'direct', view: 'status', entities: { duty: 'sensor.d' } });
    card.hass = makeHass({ 'sensor.d': { state: 'heating' } });
    document.body.appendChild(card);
    await settle();
    await card.updateComplete;
    const root = card.shadowRoot!;
    expect(root.querySelector('.say')?.textContent?.trim()).toBe('Heating the house');
    expect([...root.querySelectorAll('p')].some((p) => p.textContent?.trim() === 'Space heating')).toBe(false);
  });
});
