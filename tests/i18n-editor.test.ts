import { vi } from 'vitest';
vi.mock('../src/scene/engine', () => ({ createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn() }) }));

import '../src/editor/editor';
import { LANGUAGE_KEY } from '../src/i18n';
import { TABS } from '../src/editor/schema';
import type { HomeAssistant } from '../src/types';

type Raw = Record<string, any>;
type Ed = HTMLElement & { setConfig(c: unknown): void; hass?: HomeAssistant; updateComplete: Promise<unknown> };

async function mountEditor(config: Raw, language?: string): Promise<Ed> {
  const ed = document.createElement('heat-pump-3d-card-editor') as Ed;
  ed.setConfig(config);
  if (language) ed.hass = { language, states: {} };
  document.body.appendChild(ed);
  await ed.updateComplete;
  return ed;
}
const text = (ed: Ed) => ed.shadowRoot!.textContent!.replace(/\s+/g, ' ');
const languageSelect = (ed: Ed) => ed.shadowRoot!.querySelector<HTMLSelectElement>('.language select')!;

describe('editor language', () => {
  afterEach(() => { document.body.innerHTML = ''; localStorage.clear(); });

  it('changes the temperature unit without changing language', async () => {
    const ed = await mountEditor({ template: 'buffered', language: 'el' });
    const seen: Raw[] = [];
    ed.addEventListener('config-changed', (e) => seen.push((e as CustomEvent).detail.config));
    const buttons = ed.shadowRoot!.querySelectorAll<HTMLButtonElement>('.temperature-unit button');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    buttons[1].click();
    expect(seen[0]).toMatchObject({ temperature_unit: 'F', language: 'el' });
  });

  it('shows_the_language_select', async () => {
    const ed = await mountEditor({ template: 'buffered' }, 'en');
    const select = languageSelect(ed);
    expect([...select.options].map((o) => [o.value, o.textContent!.trim()])).toEqual([
      ['auto', 'Auto — follow Home Assistant'], ['en', 'English'], ['el', 'Ελληνικά'],
    ]);
    expect(select.value).toBe('auto');
    const seen: Raw[] = [];
    ed.addEventListener('config-changed', (e) => seen.push((e as CustomEvent).detail.config));
    select.value = 'el'; select.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.language).toBe('el');
    select.value = 'auto'; select.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.language).toBeUndefined();
  });

  it('follows_a_greek_home_assistant', async () => {
    const ed = await mountEditor({ template: 'buffered' }, 'el');
    expect(text(ed)).toContain('Γλώσσα');
    expect(text(ed)).toContain('Εμφάνιση');
    expect(ed.shadowRoot!.querySelector('[role="tab"]')!.textContent!.trim()).toBe('Αντλία');
    expect(text(ed)).toContain('Θερμοκρασία προσαγωγής');   // plain-field label from the schema
    expect(ed.getAttribute('lang')).toBe('el');
  });

  it('config_language_wins_and_the_quick_switch_is_ignored', async () => {
    localStorage.setItem(LANGUAGE_KEY, 'el');
    const en = await mountEditor({ template: 'buffered' }, 'en');
    expect(text(en)).toContain('Display');
    const el = await mountEditor({ template: 'buffered', language: 'el' }, 'en');
    expect(text(el)).toContain('Εμφάνιση');
    expect(languageSelect(el).value).toBe('el');
  });

  it('translates_zone_cards_and_select_options', async () => {
    const ed = await mountEditor({ template: 'buffered', zones: [{ name: 'Lounge', type: 'radiator' }] }, 'el');
    (ed.shadowRoot!.querySelectorAll('[role="tab"]')[TABS.indexOf('zones')] as HTMLElement).click();
    await ed.updateComplete;
    expect(text(ed)).toContain('Lounge');
    expect(text(ed)).toContain('Καλοριφέρ · Απευθείας κύκλωμα');
    expect(text(ed)).toContain('+ Προσθήκη ζώνης (1 από 8)');
    (ed.shadowRoot!.querySelectorAll('[role="tab"]')[TABS.indexOf('heat_pump')] as HTMLElement).click();
    await ed.updateComplete;
    const options = [...ed.shadowRoot!.querySelectorAll('[data-field="template"] option')].map((o) => o.textContent);
    expect(options).toContain('Απευθείας στα τερματικά');
  });
});
