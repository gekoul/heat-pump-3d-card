import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/scene/engine', () => ({ createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn() }) }));

import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import '../src/editor/editor';
import { TABS } from '../src/editor/schema';

type Raw = Record<string, any>;
type Ed = HTMLElement & { setConfig(c: unknown): void; hass: unknown; updateComplete: Promise<unknown> };

async function checkTab(config: Raw = HeatPump3dCard.getStubConfig()) {
  const ed = document.createElement('heat-pump-3d-card-editor') as Ed;
  ed.setConfig(config);
  ed.hass = { states: {} };
  document.body.appendChild(ed);
  await ed.updateComplete;
  (ed.shadowRoot!.querySelectorAll('[role="tab"]')[TABS.indexOf('check')] as HTMLElement).click();
  await ed.updateComplete;
  return ed;
}
const field = (ed: Ed, path: string) => ed.shadowRoot!.querySelector<HTMLInputElement>(`[data-field="${path}"] input`);
const PATHS = ['alerts.enabled', 'alerts.stale_minutes', 'alerts.low_dt', 'alerts.backup_heater', 'alerts.defrost'];

describe('alert settings', () => {
  it('check_tab_shows_alert_fields', async () => {
    const ed = await checkTab();
    for (const p of PATHS) expect(field(ed, p), p).not.toBeNull();
    ed.remove();
  });

  it('alert_booleans_default_checked', async () => {
    const ed = await checkTab();
    for (const p of ['alerts.enabled', 'alerts.backup_heater', 'alerts.defrost']) expect(field(ed, p)!.checked, p).toBe(true);
    ed.remove();
  });

  it('unchecking_writes_false', async () => {
    const ed = await checkTab();
    const seen: Raw[] = [];
    ed.addEventListener('config-changed', (e) => seen.push((e as CustomEvent).detail.config));
    const box = field(ed, 'alerts.defrost')!;
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(seen.at(-1)!.alerts).toEqual({ defrost: false });
    ed.remove();
  });
});
