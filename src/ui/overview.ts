import { css, html, nothing, svg } from 'lit';
import type { HeatPumpCardConfig } from '../config';
import type { HomeAssistant } from '../types';
import { readNumber } from '../state/read';

interface HistoryRow {
  s: string;
  lu: number;
  lc?: number;
}
type HistoryResponse = Record<string, HistoryRow[]>;
export const HISTORY_WINDOW = 24 * 60 * 60 * 1000;

export function overviewEntities(config: HeatPumpCardConfig) {
  const e = config.entities;
  return [
    { label: 'Operating mode', id: e.duty, numeric: false },
    { label: 'Supply water', id: e.flow_temp, numeric: true },
    { label: 'Return water', id: e.return_temp, numeric: true },
    { label: 'Outdoor temperature', id: e.outdoor_temp, numeric: true },
    { label: 'Electrical input', id: e.power, numeric: true },
    { label: 'Hot water', id: e.dhw_top, numeric: true },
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

function displayState(value: string | undefined) {
  return value && value !== 'unknown' && value !== 'unavailable' ? value : null;
}

function insideTime(row: HistoryRow, start: number, end: number) {
  return Math.min(end, Math.max(start, (row.lc ?? row.lu) * 1000));
}

function numericChart(rows: HistoryRow[], start: number, end: number, unit: string) {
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
  if (!Number.isFinite(low)) return html`<p>No numeric readings recorded.</p>`;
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
  const scale = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  return html`<svg viewBox="0 0 480 64" preserveAspectRatio="none" aria-hidden="true">
    ${svg`<path d=${path} />`}
  </svg><div class="history-scale"><span>Low ${scale.format(low)} ${unit}</span><span>High ${scale.format(high)} ${unit}</span></div>`;
}

function modeHistory(rows: HistoryRow[], start: number, end: number) {
  const transitions = rows.filter((row, i) => row.s !== rows[i - 1]?.s);
  return html`<ol class="history-events">${transitions.map((row) => html`
    <li><time>${new Date(insideTime(row, start, end)).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</time>
      ${displayState(row.s) ?? 'Unavailable'}</li>`)}</ol>`;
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
  end: number, error: boolean, onToggle: (event: Event) => void, refresh: () => void,
) {
  const readings = overviewEntities(config);
  const todayId = config.efficiency?.periods?.day?.electricity;
  const today = readNumber(hass, todayId, 'energy_kwh');
  if (!readings.length && !todayId) return nothing;
  const start = end - HISTORY_WINDOW;
  const now = Date.now();
  return html`<section class="overview" aria-label="Heat pump overview">
    <h3>Overview</h3>
    <dl class="overview-readings">
      ${readings.map(({ label, id }) => {
        const entity = hass.states[id];
        const value = displayState(entity?.state);
        const reported = Date.parse(entity?.last_reported ?? '');
        const oldReport = Number.isFinite(reported) && now - reported > 60 * 60 * 1000;
        return html`<div><dt>${label}</dt><dd>${value === null ? 'Unavailable' :
          [value, entity.attributes.unit_of_measurement].filter(Boolean).join(' ')}
          ${value !== null && oldReport ? html`<small> · Last reported ${new Date(reported).toLocaleString()}</small>` : nothing}</dd></div>`;
      })}
      ${todayId ? html`<div><dt>Electricity today</dt><dd>${today === null || today < 0
        ? 'Unavailable' : `${today.toLocaleString(undefined, { maximumFractionDigits: 2 })} kWh`}</dd></div>` : nothing}
    </dl>
    ${readings.length ? html`<details @toggle=${onToggle}>
      <summary>Last 24 hours</summary>
      <p role="status">${error ? 'Home Assistant history could not be loaded.' : !history ? 'Loading history…'
        : `${new Date(start).toLocaleString()} – ${new Date(end).toLocaleString()}`}</p>
      ${history || error ? html`<button class="view-button" type="button" @click=${refresh}>Refresh history</button>` : nothing}
      ${history ? readings.map(({ label, id, numeric }) => html`<section class="history-series">
        <h4>${label}</h4>
        ${!history[id]?.length ? html`<p>No history recorded for this entity.</p>`
          : numeric ? numericChart(history[id], start, end, hass.states[id]?.attributes.unit_of_measurement ?? '')
          : modeHistory(history[id], start, end)}
      </section>`) : nothing}
    </details>` : nothing}
  </section>`;
}
