import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/scene/engine', () => ({
  createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn(), resetView: vi.fn() }),
}));

import '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { TABS } from '../src/editor/schema';
import { t } from '../src/i18n';
import type { HomeAssistant } from '../src/types';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
type El = HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };

const states = (list: [string, string, string?][]): HomeAssistant => ({
  states: Object.fromEntries(list.map(([id, state, unit]) => [id, { entity_id: id, state, attributes: unit ? { unit_of_measurement: unit } : {} }])),
});

async function mount(tag: string, config: unknown, h: HomeAssistant): Promise<El> {
  const el = document.createElement(tag) as El;
  el.setConfig(config);
  el.hass = h;
  document.body.appendChild(el);
  await settle();
  await el.updateComplete;
  return el;
}

describe('check tab', () => {
  it('editor_has_check_tab_last', async () => {
    expect(TABS[TABS.length - 1]).toBe('check');
    const ed = await mount('heat-pump-3d-card-editor', { template: 'buffered', entities: { flow_temp: 'sensor.f' } }, states([]));
    const tabs = ed.shadowRoot!.querySelectorAll('[role="tab"]');
    expect(tabs[tabs.length - 1].textContent!.trim()).toBe(t('en', 'ed.tab.check'));
  });

  it('check_tab_lists_rows_with_status', async () => {
    const ed = await mount('heat-pump-3d-card-editor',
      { template: 'buffered', entities: { flow_temp: 'sensor.f', power: 'sensor.p' } },
      states([['sensor.f', '40', '°C'], ['sensor.p', '900', 'VA']]));
    const tabs = ed.shadowRoot!.querySelectorAll('[role="tab"]');
    (tabs[TABS.indexOf('check')] as HTMLElement).click();
    await ed.updateComplete;
    const power = ed.shadowRoot!.querySelector('[data-role="power"]')!;
    expect(power.classList.contains('wrong_unit')).toBe(true);
    expect(power.textContent).toContain('sensor.p');
    expect(ed.shadowRoot!.querySelector('[data-role="flow_temp"]')!.classList.contains('ok')).toBe(true);
  });
});

describe('card banner', () => {
  const broken = states([['sensor.f', 'unavailable', '°C'], ['sensor.p', '900', 'VA']]);
  const cfg = (view: string) => ({ template: 'buffered', view, entities: { flow_temp: 'sensor.f', power: 'sensor.p' } });

  it('card_banner_shows_attention_count', async () => {
    for (const view of ['status', 'plant']) {
      const card = await mount('heat-pump-3d-card', cfg(view), broken);
      expect(card.shadowRoot!.querySelector('.setup-banner')?.textContent?.trim()).toBe(t('en', 'banner.attention', { n: 2 }));
      card.remove();
    }
  });

  it('card_banner_hidden_when_only_not_set', async () => {
    const card = await mount('heat-pump-3d-card', { template: 'buffered', view: 'status', entities: { flow_temp: 'sensor.f' } },
      states([['sensor.f', '40', '°C']]));
    expect(card.shadowRoot!.querySelector('.setup-banner')).toBeNull();
  });

  it('card_banner_singular', async () => {
    const card = await mount('heat-pump-3d-card', { template: 'buffered', view: 'status', entities: { flow_temp: 'sensor.f' } },
      states([['sensor.f', 'unknown', '°C']]));
    expect(card.shadowRoot!.querySelector('.setup-banner')?.textContent?.trim()).toBe(t('en', 'banner.attention1'));
  });
});
