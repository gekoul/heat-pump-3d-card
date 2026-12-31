import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/scene/engine', () => ({
  createEngine: async () => ({ apply: vi.fn(), dispose: vi.fn(), onPick: vi.fn(), resetView: vi.fn() }),
}));

import { validateConfig } from '../src/config';
import { deriveState } from '../src/state/derive';
import { LOW_DT_SETTLE_MS, liveAlerts, trackCompressor, type AlertMemory } from '../src/state/alerts';
import { t } from '../src/i18n';
import '../src/heat-pump-3d-card';
import type { HomeAssistant } from '../src/types';
import { makeHass, type Ent } from './preset-hass';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const MIN = 60_000;
const ago = (min: number) => new Date(NOW - min * MIN).toISOString();
const idle: AlertMemory = { compressorSince: null };

function setup(entities: Record<string, string>, states: Record<string, Ent>, over: Record<string, unknown> = {},
  reported: Record<string, string> = {}) {
  const cfg = validateConfig({ template: 'direct', entities, ...over });
  const hass = makeHass(states);
  for (const [id, at] of Object.entries(reported)) hass.states[id].last_reported = at;
  return { cfg, hass, state: deriveState(cfg, hass) };
}
const alerts = (s: ReturnType<typeof setup>, memory: AlertMemory = idle) => liveAlerts(s.cfg, s.hass, s.state, memory, NOW, 'en');

describe('live alerts', () => {
  it('stale_only_while_running', () => {
    const run = (comp: string, role = 'flow_temp') => setup({ [role]: 'sensor.f', compressor_running: 'binary_sensor.c' },
      { 'sensor.f': { state: role === 'power' ? '0' : '35', unit: role === 'power' ? 'W' : '°C' }, 'binary_sensor.c': { state: comp } }, {},
      { 'sensor.f': ago(300) });
    expect(alerts(run('off'))).toEqual([]);
    expect(alerts(run('off', 'power'))).toEqual([]);
    expect(alerts(run('on')).map((a) => a.id)).toEqual(['stale']);
    expect(alerts(run('on', 'outdoor_temp'))).toEqual([]);
  });

  it('low_dt_restarts_after_defrost', () => {
    expect(trackCompressor({ compressorSince: 5 }, true, 9, 'defrost')).toEqual({ compressorSince: null });
    expect(trackCompressor({ compressorSince: 5 }, true, 9, 'dhw')).toEqual({ compressorSince: null });
    expect(trackCompressor({ compressorSince: null }, true, 9, 'heating')).toEqual({ compressorSince: 9 });
    expect(trackCompressor({ compressorSince: 5 }, true, 9, 'unknown')).toEqual({ compressorSince: 5 });
  });

  it('stale_needs_last_reported', () => {
    const flow = (reported?: string, state = '35') => setup({ flow_temp: 'sensor.f', compressor_running: 'binary_sensor.c' },
      { 'sensor.f': { state, unit: '°C' }, 'binary_sensor.c': { state: 'on' } }, {},
      reported ? { 'sensor.f': reported } : {});
    expect(alerts(flow())).toEqual([]);
    expect(alerts(flow(ago(59)))).toEqual([]);
    const one = alerts(flow(ago(61)));
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ id: 'stale', tone: 'warn',
      text: t('en', 'alert.stale1', { name: t('en', 'f.flow_temp'), min: 60 }) });
    expect(alerts(flow(ago(120), 'unavailable'))).toEqual([]);
    const two = setup({ flow_temp: 'sensor.f', return_temp: 'sensor.r', compressor_running: 'binary_sensor.c' },
      { 'sensor.f': { state: '35', unit: '°C' }, 'sensor.r': { state: '30', unit: '°C' }, 'binary_sensor.c': { state: 'on' } }, {},
      { 'sensor.f': ago(90), 'sensor.r': ago(90) });
    expect(alerts(two)[0].text).toBe(t('en', 'alert.stale', { n: 2, min: 60 }));
  });

  it('stale_minutes_setting', () => {
    const s = setup({ flow_temp: 'sensor.f', compressor_running: 'binary_sensor.c' },
      { 'sensor.f': { state: '35', unit: '°C' }, 'binary_sensor.c': { state: 'on' } }, { alerts: { stale_minutes: 30 } },
      { 'sensor.f': ago(31) });
    expect(alerts(s).map((a) => a.id)).toEqual(['stale']);
  });

  it('backup_and_defrost', () => {
    const aux = (over: Record<string, unknown> = {}) => setup({ auxiliary_heat: 'binary_sensor.a' }, { 'binary_sensor.a': { state: 'on' } }, over);
    expect(alerts(aux())).toEqual([{ id: 'backup_heater', tone: 'warn', text: t('en', 'alert.backupHeater') }]);
    expect(alerts(aux({ alerts: { backup_heater: false } }))).toEqual([]);
    const def = (over: Record<string, unknown> = {}) => setup({ duty: 'sensor.d' }, { 'sensor.d': { state: 'defrost' } }, over);
    expect(alerts(def())).toEqual([{ id: 'defrost', tone: 'info', text: t('en', 'alert.defrost') }]);
    expect(alerts(def({ alerts: { defrost: false } }))).toEqual([]);
  });

  it('low_dt_waits_ten_minutes', () => {
    const run = (duty: string) => setup({ duty: 'sensor.d', compressor_running: 'binary_sensor.c', flow_temp: 'sensor.f', return_temp: 'sensor.r' },
      { 'sensor.d': { state: duty }, 'binary_sensor.c': { state: 'on' }, 'sensor.f': { state: '35', unit: '°C' }, 'sensor.r': { state: '34.5', unit: '°C' } });
    const heating = run('heating');
    expect(alerts(heating, idle)).toEqual([]);
    expect(alerts(heating, { compressorSince: NOW - 9 * MIN })).toEqual([]);
    expect(alerts(heating, { compressorSince: NOW - LOW_DT_SETTLE_MS })).toEqual([
      { id: 'low_dt', tone: 'warn', text: t('en', 'alert.lowDt', { dt: '0.5 °C' }) }]);
    const imperial = { ...heating, cfg: { ...heating.cfg, temperature_unit: 'F' as const } };
    expect(alerts(imperial, { compressorSince: NOW - LOW_DT_SETTLE_MS })[0].text).toContain('0.9 °F');
    expect(alerts(run('dhw'), { compressorSince: NOW - 60 * MIN })).toEqual([]);
    expect(trackCompressor({ compressorSince: 5 }, false, 9)).toEqual({ compressorSince: null });
    expect(trackCompressor({ compressorSince: null }, true, 9)).toEqual({ compressorSince: 9 });
    expect(trackCompressor({ compressorSince: 5 }, true, 9)).toEqual({ compressorSince: 5 });
    expect(trackCompressor({ compressorSince: 5 }, null, 9)).toEqual({ compressorSince: null });
  });

  it('disabled_silences_new_only', async () => {
    const s = setup({ duty: 'sensor.d' }, { 'sensor.d': { state: 'defrost' } }, { alerts: { enabled: false } });
    expect(alerts(s)).toEqual([]);
    const card = await mount({ template: 'direct', alerts: { enabled: false }, entities: { duty: 'sensor.d', flow_temp: 'sensor.f' } },
      makeHass({ 'sensor.d': { state: 'defrost' }, 'sensor.f': { state: 'unavailable' } }));
    expect(card.shadowRoot!.querySelector('.setup-banner')?.textContent?.trim()).toBe(t('en', 'banner.attention1'));
    card.remove();
  });

  it('banner_priority_and_more', async () => {
    const both = await mount({ template: 'direct', entities: { duty: 'sensor.d', flow_temp: 'sensor.f' } },
      makeHass({ 'sensor.d': { state: 'defrost' }, 'sensor.f': { state: 'unavailable' } }));
    expect(both.shadowRoot!.querySelector('.setup-banner')?.textContent?.replace(/\s+/g, ' ').trim())
      .toBe(`${t('en', 'banner.attention1')} · ${t('en', 'banner.more', { n: 1 })}`);
    both.remove();
    const info = await mount({ template: 'direct', entities: { duty: 'sensor.d' } }, makeHass({ 'sensor.d': { state: 'defrost' } }));
    const banner = info.shadowRoot!.querySelector('.setup-banner')!;
    expect(banner.textContent?.trim()).toBe(t('en', 'alert.defrost'));
    expect(banner.classList.contains('info')).toBe(true);
    info.remove();
  });
});

type Card = HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant; updateComplete: Promise<unknown> };
async function mount(config: unknown, hass: HomeAssistant): Promise<Card> {
  const el = document.createElement('heat-pump-3d-card') as Card;
  el.setConfig(config);
  el.hass = hass;
  document.body.appendChild(el);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  await el.updateComplete;
  return el;
}
