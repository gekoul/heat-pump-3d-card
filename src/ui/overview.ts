import { css, html, nothing, svg } from 'lit';
import type { HeatPumpCardConfig } from '../config';
import type { HomeAssistant } from '../types';
import { readNumber } from '../state/read';
import { readControl } from '../state/control';
import { formatTemp } from './format';
import { localeOf, t, type Lang, type TKey } from '../i18n';

interface HistoryRow {
  s: string;
  lu: number;
  lc?: number;
}
type HistoryResponse = Record<string, HistoryRow[]>;
const runtimeSignals = [
  ['compressor_running', 'ov.compressor'],
  ['defrost', 'ov.defrost'],
  ['auxiliary_heat', 'ov.backup'],
] as const satisfies readonly (readonly [string, TKey])[];
export const HISTORY_WINDOW = 24 * 60 * 60 * 1000;

export function overviewEntities(config: HeatPumpCardConfig, lang: Lang = 'en') {
  const e = config.entities;
  const tr = (key: TKey) => t(lang, key);
  return [
    { label: tr('ov.mode'), id: e.duty, numeric: false },
    { label: tr('ov.supply'), id: e.flow_temp, numeric: true },
    { label: tr('ov.target'), id: e.flow_target, numeric: true },
    { label: tr('ov.return'), id: e.return_temp, numeric: true },
    { label: tr('ov.outdoor'), id: e.outdoor_temp, numeric: true },
    { label: tr('ov.power'), id: e.power, numeric: true },
    { label: tr('ov.hotWater'), id: e.dhw_top, numeric: true },
    { label: tr('ov.cylinderBottom'), id: e.dhw_bottom, numeric: true },
  ].flatMap(({ id, ...reading }) => id ? [{ ...reading, id }] : []);
}

export function fetchHistory(hass: HomeAssistant, ids: string[], end: number) {
  if (!hass.callWS) return Promise.reject(new Error('History unavailable'));
  return hass.callWS<HistoryResponse>({
    type: 'history/history_during_period',
    entity_ids: [...new Set(ids)],
    start_time: new Date(end - HISTORY_WINDOW).toISOString(),
    end_time: new Date(end).toISOString(),
    minimal_response: true,
    no_attributes: true,
    significant_changes_only: false,
  });
}

export function historyEntityIds(config: HeatPumpCardConfig) {
  return [
    ...overviewEntities(config).map(({ id }) => id),
    ...runtimeSignals.flatMap(([role]) => {
      const id = config.entities[role];
      return id ? [id] : [];
    }),
  ];
}

function displayState(value: string | undefined) {
  return value && value !== 'unknown' && value !== 'unavailable' ? value : null;
}

function insideTime(row: HistoryRow, start: number, end: number) {
  return Math.min(end, Math.max(start, (row.lc ?? row.lu) * 1000));
}

export function summarizeRuntime(rows: HistoryRow[], start: number, end: number) {
  let running = 0;
  let unknown = 0;
  let cursor = start;
  let active: boolean | undefined;
  const starts: number[] = [];
  for (const row of rows) {
    const time = insideTime(row, start, end);
    if (!Number.isFinite(time) || time < cursor) continue;
    if (active === true) running += time - cursor;
    if (active === undefined) unknown += time - cursor;
    const state = row.s.trim().toLowerCase();
    const next = ['on', 'true', '1'].includes(state) ? true : ['off', 'false', '0'].includes(state) ? false : undefined;
    if (active === false && next === true && time < end) starts.push(time);
    active = next;
    cursor = time;
  }
  if (active === true) running += end - cursor;
  if (active === undefined) unknown += end - cursor;
  return { running, unknown, starts };
}

function duration(ms: number, lang: Lang) {
  const minutes = Math.floor(ms / 60_000);
  return minutes ? t(lang, 'ov.hm', { h: Math.floor(minutes / 60), m: minutes % 60 }) : t(lang, ms ? 'ov.lessMin' : 'ov.zeroMin');
}

function numericChart(rows: HistoryRow[], start: number, end: number, unit: string, lang: Lang) {
  const points = rows.map((row) => ({
    time: insideTime(row, start, end),
    value: displayState(row.s) ? Number(row.s) : NaN,
  }));
  let low = Infinity;
  let high = -Infinity;
  for (const { value } of points) {
    if (!Number.isFinite(value)) continue;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (!Number.isFinite(low)) return html`<p>${t(lang, 'ov.noNumeric')}</p>`;
  const x = (time: number) => ((time - start) / HISTORY_WINDOW * 480).toFixed(2);
  const y = (value: number) => (high === low ? 32 : 60 - (value - low) / (high - low) * 56).toFixed(2);
  let previous: number | undefined;
  let path = '';
  for (const { time, value } of points) {
    if (previous !== undefined) path += `H${x(time)}`;
    if (Number.isFinite(value)) path += previous === undefined ? `M${x(time)} ${y(value)}` : `V${y(value)}`;
    previous = Number.isFinite(value) ? value : undefined;
  }
  if (previous !== undefined) path += 'H480';
  const scale = new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: 2 });
  return html`<svg viewBox="0 0 480 64" preserveAspectRatio="none" aria-hidden="true">
    ${svg`<path d=${path} />`}
  </svg><div class="history-scale"><span>${t(lang, 'ov.low', { value: `${scale.format(low)} ${unit}` })}</span><span>${t(lang, 'ov.high', { value: `${scale.format(high)} ${unit}` })}</span></div>`;
}

function modeHistory(rows: HistoryRow[], start: number, end: number, lang: Lang) {
  const transitions = rows.filter((row, i) => row.s !== rows[i - 1]?.s);
  return html`<ol class="history-events">${transitions.map((row) => html`
    <li><time>${new Date(insideTime(row, start, end)).toLocaleString(localeOf(lang), { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</time>
      ${displayState(row.s) ?? t(lang, 'common.Unavailable')}</li>`)}</ol>`;
}

export const overviewStyles = css`
  .overview { padding: 12px 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color, #222); }
  .status .overview { padding: 12px 0 0; }
  .overview h3, .overview h4 { margin: 0 0 8px; font-size: .9rem; }
  .overview p { margin: 4px 0; color: var(--secondary-text-color, #555); }
  .overview-readings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); gap: 8px 16px; margin: 0 0 12px; }
  .overview-readings dt, .history-scale { color: var(--secondary-text-color, #555); font-size: .8rem; }
  .overview-readings dd { margin: 2px 0 0; overflow-wrap: anywhere; }
  .overview summary { cursor: pointer; }
  .history-series { margin-top: 12px; }
  .history-series svg { display: block; width: 100%; height: 64px; background: var(--secondary-background-color, #eee); border-radius: 4px; }
  .history-series path { fill: none; stroke: var(--primary-color, #1976d2); stroke-width: 2; vector-effect: non-scaling-stroke; }
  .history-scale { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
  .history-events { margin: 0; padding-inline-start: 1.4em; max-height: 10em; overflow: auto; }
`;

export function renderOverview(
  config: HeatPumpCardConfig, hass: HomeAssistant, history: HistoryResponse | undefined,
  end: number, error: boolean, onToggle: (event: Event) => void, refresh: () => void, lang: Lang = 'en',
) {
  const tr = (key: TKey, vars?: Record<string, string | number>) => t(lang, key, vars);
  const locale = localeOf(lang);
  const when = (time: number) => new Date(time).toLocaleString(locale);
  const readings = overviewEntities(config, lang);
  const signals = runtimeSignals.flatMap(([role, key]) => {
    const id = config.entities[role];
    return id ? [{ id, label: tr(key) }] : [];
  });
  const zones = config.zones.flatMap((zone) => {
    const climate = zone.control?.startsWith('climate.') ? zone.control
      : zone.temperature?.startsWith('climate.') ? zone.temperature : undefined;
    if (!climate && !zone.temperature) return [];
    const current = readNumber(hass, zone.temperature, 'temp_c')
      ?? readControl(hass, zone.temperature?.startsWith('climate.') ? zone.temperature : climate, lang).temp;
    const entity = climate ? hass.states[climate] : undefined;
    const targetValue = entity?.attributes.temperature;
    const target = displayState(entity?.state) && typeof targetValue === 'number' && Number.isFinite(targetValue)
      ? hass.config?.unit_system?.temperature === '°F' ? (targetValue - 32) * 5 / 9 : targetValue
      : null;
    return [{ name: zone.name, current, target }];
  });
  const todayId = config.efficiency?.periods?.day?.electricity;
  const today = readNumber(hass, todayId, 'energy_kwh');
  if (!readings.length && !todayId && !signals.length && !zones.length) return nothing;
  const start = end - HISTORY_WINDOW;
  const now = Date.now();
  return html`<section class="overview" aria-label=${tr('ov.aria')}>
    <h3>${tr('ov.title')}</h3>
    <dl class="overview-readings">
      ${readings.map(({ label, id }) => {
        const entity = hass.states[id];
        const value = displayState(entity?.state);
        const reported = Date.parse(entity?.last_reported ?? '');
        const oldReport = Number.isFinite(reported) && now - reported > 60 * 60 * 1000;
        return html`<div><dt>${label}</dt><dd>${value === null ? tr('common.Unavailable') :
          [value, entity.attributes.unit_of_measurement].filter(Boolean).join(' ')}
          ${value !== null && oldReport ? html`<small> · ${tr('ov.lastReported', { time: when(reported) })}</small>` : nothing}</dd></div>`;
      })}
      ${todayId ? html`<div><dt>${tr('ov.electricityToday')}</dt><dd>${today === null || today < 0
        ? tr('common.Unavailable') : `${today.toLocaleString(locale, { maximumFractionDigits: 2 })} kWh`}</dd></div>` : nothing}
    </dl>
    ${zones.length ? html`<section aria-label=${tr('ov.comfort')}>
      <h4>${tr('ov.comfort')}</h4>
      <dl class="overview-readings">${zones.map(({ name, current, target }) => html`
        <div><dt>${name}</dt><dd>${formatTemp(current, lang, config.temperature_unit)}${target === null ? nothing : html` · ${tr('ov.target2', { temp: formatTemp(target, lang, config.temperature_unit) })}`}</dd></div>`)}</dl>
    </section>` : nothing}
    ${readings.length || signals.length ? html`<details @toggle=${onToggle}>
      <summary>${tr('ov.last24')}</summary>
      <p role="status">${error ? tr('ov.historyError') : !history ? tr('ov.loading')
        : `${when(start)} – ${when(end)}`}</p>
      ${history || error ? html`<button class="view-button" type="button" @click=${refresh}>${tr('ov.refresh')}</button>` : nothing}
      ${history && signals.length ? html`<section class="history-series">
        <h4>${tr('ov.diagnostics')}</h4>
        ${signals.map(({ id, label }) => {
          const result = summarizeRuntime(history[id] ?? [], start, end);
          if (result.unknown === HISTORY_WINDOW) return html`<p>${tr('ov.noOnOff', { label })}</p>`;
          return html`<details>
            <summary>${tr('ov.runtime', { label, active: duration(result.running, lang), starts: result.starts.length })}
              ${result.unknown ? ` · ${tr('ov.unknownTime', { time: duration(result.unknown, lang) })}` : ''}</summary>
            ${result.starts.length ? html`<ol class="history-events">${result.starts.map((time) => html`
              <li><time datetime=${new Date(time).toISOString()}>${when(time)}</time></li>`)}</ol>`
              : html`<p>${tr('ov.noStarts')}</p>`}
          </details>`;
        })}
      </section>` : nothing}
      ${history && config.entities.duty && history[config.entities.duty]?.length ? (() => {
        const hotWaterStates = new Set(['dhw', ...config.rules.diverter.dhw_when.map((value) => value.trim().toLowerCase())]);
        const rows = history[config.entities.duty].map((row) => {
          const state = displayState(row.s.trim().toLowerCase());
          return { ...row, s: state === null ? 'unavailable' : hotWaterStates.has(state) ? 'on' : 'off' };
        });
        const { starts } = summarizeRuntime(rows, start, end);
        return html`<section class="history-series"><h4>${tr('ov.dhwStarts')}</h4>
          ${starts.length ? html`<ol class="history-events">${starts.map((time) => html`
            <li><time datetime=${new Date(time).toISOString()}>${when(time)}</time></li>`)}</ol>`
            : html`<p>${tr('ov.noDhwStarts')}</p>`}
        </section>`;
      })() : nothing}
      ${history ? readings.map(({ label, id, numeric }) => html`<section class="history-series">
        <h4>${label}</h4>
        ${!history[id]?.length ? html`<p>${tr('ov.noHistory')}</p>`
          : numeric ? numericChart(history[id], start, end, hass.states[id]?.attributes.unit_of_measurement ?? '', lang)
          : modeHistory(history[id], start, end, lang)}
      </section>`) : nothing}
    </details>` : nothing}
  </section>`;
}
