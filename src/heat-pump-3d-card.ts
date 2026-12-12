import { LitElement, css, nothing } from 'lit';
import { html, unsafeStatic } from 'lit/static-html.js';
import { CARD_TAG, CARD_NAME, EDITOR_TAG, ENGINEER_KEY, HUD_TAG } from './identity';
import type { HomeAssistant } from './types';
import { COP_PERIOD_LABELS, SEPARATOR_LABELS, validateConfig, type HeatPumpCardConfig, type HeatSource, type Separator } from './config';
import { deriveState, deriveState as _derive, type PlantState } from './state/derive';
import { createEngine, type Engine } from './scene/engine';
import { formatCop, formatPower, formatStat, formatTemp, MODE_LABEL } from './ui/format';
import { readText } from './state/read';
import { fetchHistory, historyEntityIds, overviewStyles, renderOverview } from './ui/overview';
import { SEPARATOR_PLUMBING } from './scene/separator-layout';
import { plantParts } from './scene/plant';
import './ui/hud';
import './editor/editor';

const hudTag = unsafeStatic(HUD_TAG);
const readEngineer = (): boolean => {
  try { return localStorage.getItem(ENGINEER_KEY) === '1'; } catch { return false; }
};

export class HeatPump3dCard extends LitElement {
  static properties = { _showSchematic: { state: true }, _config: { state: true }, _error: { state: true }, _state: { state: true }, _engineer: { state: true } };
  private _state?: PlantState;
  private _engineer = readEngineer();

  private _config?: HeatPumpCardConfig;
  private _hass?: HomeAssistant;
  private _engine?: Engine;
  private _mounting = false;
  /** Bumped on every disconnect so a mount that resolves late knows it is stale. */
  private _gen = 0;
  private _error?: string;
  private _showSchematic = false;

  private _history?: Awaited<ReturnType<typeof fetchHistory>>;
  private _historyEnd = 0;
  private _historyError = false;
  private _historyRequest = 0;

  private async _loadHistory(): Promise<void> {
    if (!this._config?.overview || !this._hass) return;
    const ids = historyEntityIds(this._config);
    if (!ids.length) return;
    const request = ++this._historyRequest;
    this._history = undefined;
    this._historyError = false;
    this._historyEnd = Date.now();
    this.requestUpdate();
    try {
      const history = await fetchHistory(this._hass, ids, this._historyEnd);
      if (request === this._historyRequest) this._history = history;
    } catch {
      if (request === this._historyRequest) this._historyError = true;
    }
    if (request === this._historyRequest && this.isConnected) this.requestUpdate();
  }

  private _overviewView() {
    if (!this._config?.overview || !this._hass) return nothing;
    return renderOverview(this._config, this._hass, this._history, this._historyEnd, this._historyError,
      (event) => {
        if ((event.currentTarget as HTMLDetailsElement).open && !this._history && !this._historyError) void this._loadHistory();
      }, () => void this._loadHistory());
  }

  static styles = [overviewStyles, css`
    :host { display: block; }
    ha-card { overflow: hidden; background: #070a12; }
    .status { padding: 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color, #222); }
    .period-cop { padding: 12px 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color, #222); }
    .status .period-cop { padding: 12px 0 0; }
    .period-cop h3, .period-cop p { margin: 0 0 6px; font-size: 0.875rem; }
    .period-cop details { padding: 4px 0; }
    .period-cop summary { cursor: pointer; }
    .period-summary { display: inline-flex; flex-wrap: wrap; gap: 2px 12px; }
    .notice { margin-bottom: 12px; }
    .notice p { margin: 0 0 8px; }
    .view-actions { position: absolute; right: 16px; top: 56px; z-index: 3; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; max-width: calc(100% - 32px); }
    .view-button { border: 1px solid var(--divider-color, #bbb); background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #222); border-radius: 6px; padding: 5px 8px; cursor: pointer; font: inherit; }
    .view-button:focus-visible, summary:focus-visible { outline: 2px solid var(--primary-color, #1976d2); outline-offset: 3px; }
    .equipment { padding: 12px 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color, #222); }
    .status .equipment { padding: 12px 0 0; }
    .equipment ul { list-style: none; padding: 0; margin: 8px 0 0; }
    .equipment li { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 12px; margin-bottom: 6px; }
    .equipment summary { cursor: pointer; }
    .status h2 { margin: 0 0 8px; font-size: 1rem; }
    .status p { margin: 0; color: var(--secondary-text-color, #555); }
    .readings { display: flex; flex-wrap: wrap; gap: 12px 24px; margin: 12px 0 0; }
    .readings dt { font-size: 0.8rem; color: var(--secondary-text-color, #555); }
    .readings dd { margin: 2px 0 0; font-size: 1.15rem; font-variant-numeric: tabular-nums; }
    .schematic { margin-top: 16px; }
    .schematic h3 { margin: 0 0 8px; font-size: 0.9rem; }
    .pipe-node { border: 1px solid var(--divider-color, #bbb); border-radius: 8px; padding: 8px 12px; }
    .pipe-link { padding: 4px 12px; color: var(--secondary-text-color, #555); font-size: 0.8rem; }
    .branches { display: grid; gap: 8px; margin: 8px 0; padding: 0; list-style: none; }
    .branches > li[data-active] { border-inline-start: 4px solid var(--primary-color, #1976d2); }
    .branches > li > span { display: block; font-size: 0.8rem; color: var(--secondary-text-color, #555); }
    .separator-diagram { display: block; width: min(100%, 28rem); height: auto; margin: 4px auto; }
    .separator-diagram text { fill: currentColor; font: 11px system-ui, sans-serif; }
    .separator-diagram .supply-line { stroke: var(--warning-color, #b45122); }
    .separator-diagram .return-line { stroke: var(--info-color, #2776a8); stroke-dasharray: 4 3; }
    .separator-diagram .tank { fill: var(--card-background-color, #fff); stroke: currentColor; }
    .emitters { padding-inline-start: 18px; margin: 6px 0 0; font-size: 0.85rem; }
    .stage { position: relative; width: 100%; aspect-ratio: 16 / 9; min-height: 280px; overflow: hidden; container-type: inline-size; }
    .stage .chip { padding: 4px 9px; border-radius: 9px; background: rgba(12, 16, 26, 0.62); border: 1px solid rgba(255, 255, 255, 0.08);
      color: #f2f5fb; font: 600 12px system-ui, sans-serif; white-space: nowrap; pointer-events: none; }
    .stage .chip span { display: block; font-size: 9px; letter-spacing: 0.14em; text-transform: uppercase; color: #7f8aa3; font-weight: 500; }
    .stage .chip.hot { color: #ffb27a; } .stage .chip.cold { color: #8cc8ff; } .stage .chip.off { opacity: 0.45; }
    .stage .chip.pair b { display: block; } .stage .chip.pair b.hot { color: #ffb27a; } .stage .chip.pair b.cold { color: #8cc8ff; }
    .stage .chip.engonly { display: none; } .stage.eng .chip.engonly { display: block; }
    /* Narrow cards (phones): value-only chips, no secondary chips, and the button row wrapped below the KPIs. */
    @container (max-width: 520px) {
      .stage .chip { padding: 2px 6px; font-size: 10px; }
      .stage .chip span { display: none; }
      .stage .chip.minor { display: none; }
      .view-actions { top: auto; bottom: 8px; right: 8px; gap: 4px; max-width: calc(100% - 16px); }
      .view-actions .view-button { padding: 3px 7px; font-size: 11px; }
    }
    .setup { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 3; max-width: 80%;
      padding: 10px 16px; border-radius: 12px; background: rgba(16, 20, 32, 0.78); border: 1px solid rgba(255, 255, 255, 0.12);
      color: #e9eef8; font: 13px/1.4 system-ui, sans-serif; text-align: center; }
  `];

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
    this._historyRequest++;
    this._history = undefined;
    this._historyError = false;
    if (this.renderRoot?.querySelector('.overview details[open]')) void this._loadHistory();
    // A new config means a new scene — also when the previous one is still loading (HA's YAML editor calls
    // setConfig on every keystroke). Bumping the generation makes a late-arriving old engine dispose itself.
    this._reset();
    if (this._hass) this._state = _derive(this._config, this._hass);
    if (this.isConnected) this.updateComplete.then(() => this._maybeMount());
  }

  /** Drop the current/pending scene and any load error so the next mount starts clean. */
  private _reset(): void {
    this._gen++;
    this._mounting = false;
    this._engine?.dispose();
    this._engine = undefined;
    this._error = undefined;
    clearTimeout(this._retry);
  }
  private _retry?: ReturnType<typeof setTimeout>;

  set hass(h: HomeAssistant) {
    this._hass = h;
    if (!this._config) return;
    this._state = _derive(this._config, h);
    this._engine?.apply(this._state);
  }

  getCardSize(): number {
    return this._config?.view === 'status' ? 3 : 8;
  }

  /** HA visual editor. */
  static getConfigElement(): HTMLElement {
    return document.createElement(EDITOR_TAG);
  }

  /** What HA inserts when the card is added from the picker: valid, with nothing mapped yet. */
  static getStubConfig(): Record<string, unknown> {
    return {
      type: 'custom:' + CARD_TAG,
      view: 'status',
      overview: true,
      template: 'buffered',
      unit: { kind: 'split' },
      dhw: { litres: 300, immersion: false },
      buffer: { litres: 500 },
      mixing_valve: true,
      secondary_pump: true,
      zones: [],
      entities: {},
      statistics: [],
    };
  }

  /** Sections view: the hero wants the full width. */
  getGridOptions(): Record<string, unknown> {
    return this._config?.view === 'status'
      ? { columns: 6, rows: 'auto', min_columns: 3 }
      : { columns: 'full', rows: 'auto' };
  }

  connectedCallback(): void {
    super.connectedCallback();
    this._error = undefined;     // a tablet waking up / a view switch gets a fresh attempt
    this.updateComplete.then(() => {
      this._maybeMount();
      if (this.renderRoot.querySelector('.overview details[open]')) void this._loadHistory();
    });
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._historyRequest++;
    this._reset();
  }

  protected updated(): void {
    this._maybeMount();
  }

  private async _maybeMount(): Promise<void> {
    if (this._engine || this._mounting || this._error || this._showSchematic || !this.isConnected || !this._config || this._config.view === 'status') return;
    const host = this.renderRoot.querySelector<HTMLElement>('.stage');
    if (!host) return;
    this._mounting = true;
    const gen = this._gen;
    try {
      const engine = await createEngine(host, this._config, {
        onContextLost: () => this._showFallback('WebGL context was lost.', gen),
      });
      if (gen !== this._gen || !this.isConnected) {
        engine.dispose();
        return;
      }
      this._engine = engine;
      engine.onPick((role) => this._onPick(role));
      if (this._hass) engine.apply(deriveState(this._config, this._hass));
    } catch (e) {
      this._showFallback((e as Error)?.message ?? String(e), gen);
    } finally {
      if (gen === this._gen) this._mounting = false;
    }
  }

  private _showFallback(message: string, generation: number): void {
    if (generation !== this._gen) return;
    this._reset();
    this._error = message;
    this._retry = setTimeout(() => { this._error = undefined; }, 30000);
  }

  private _setSchematic(show: boolean): void {
    this._reset();
    this._showSchematic = show;
  }

  /** Tap a component → HA's more-info (history) popup for its main entity. */
  protected _onPick(role: string): void {
    const e = this._config?.entities;
    if (!e) return;
    const zone = /^zone_(\d+)$/.exec(role);
    const ROLE_ENTITY: Record<string, string | undefined> = {
      outdoor: e.outdoor_temp, dhw: e.dhw_top, buffer: e.buffer_top, hydro: e.flow_temp, circulator: e.secondary_pump_power,
      boiler: e.boiler_running ?? e.boiler_supply,
    };
    const z = zone ? this._config?.zones[Number(zone[1])] : undefined;
    const entityId = zone ? z?.control ?? z?.temperature : ROLE_ENTITY[role];
    this._openEntity(entityId);
  }

  private _openEntity(entityId?: string): void {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  private _toggleEngineer(): void {
    this._engineer = !this._engineer;
    try { localStorage.setItem(ENGINEER_KEY, this._engineer ? '1' : '0'); } catch { /* storage may be blocked */ }
  }

  private _directSchematic(cfg: HeatPumpCardConfig) {
    const s = this._state;
    const primary = s?.primaryFlow;
    const branches = [
      { route: 'heating', name: 'Space heating emitters' },
      ...(cfg.dhw.enabled ? [{ route: 'dhw', name: 'Hot-water cylinder' }] : []),
    ];

    return html`<section class="schematic" aria-label="Direct system pipework">
      <h3>Direct to emitters</h3>
      <div class="pipe-node">${cfg.unit.kind === 'monobloc' ? 'Monobloc heat pump' : 'Split heat pump and indoor hydro unit'}</div>
      <div class="pipe-link">Supply ↓</div>
      ${cfg.dhw.enabled ? html`<div class="pipe-node">Diverter valve · ${s?.diverter === 'dhw' ? 'Hot water'
        : s?.diverter === 'heating' ? 'Space heating' : 'Position unknown'}</div>` : nothing}
      <ul class="branches">
        ${branches.map(({ route, name }) => {
          const active = primary === true && s?.diverter === route;
          return html`<li class="pipe-node" ?data-active=${active}>
            <strong>${name}</strong>
            <span>${active ? 'Estimated circulation'
              : primary == null ? 'No flow data'
              : primary && s?.diverter == null ? 'Route unknown' : 'No active route indicated'}</span>
            ${route === 'heating' && cfg.zones.length ? html`<ul class="emitters">
              ${cfg.zones.map((zone, i) => html`<li>${zone.name || `Zone ${i + 1}`}
                ${s?.zones[i] ? html`<span> · ${s.zones[i].label}${s.zones[i].temp !== null ? ' · ' + formatTemp(s.zones[i].temp) : ''}</span>` : nothing}
              </li>`)}
            </ul>` : nothing}
          </li>`;
        })}
      </ul>
      <div class="pipe-link">Shared return ↓</div>
      ${cfg.inline_volumiser ? html`<div class="pipe-node">Inline volumiser</div><div class="pipe-link">↓</div>` : nothing}
      <div class="pipe-node">Back to heat pump</div>
    </section>`;
  }

  private _separatorDiagram(separator: Separator, source: HeatSource) {
    const { supply, return: returnPath, description } = SEPARATOR_PLUMBING[separator];
    const tankLabel = separator === 'header' ? 'Header' : 'Buffer';
    return html`<svg class="separator-diagram" viewBox="0 0 360 150" role="img"
      aria-label=${SEPARATOR_LABELS[separator] + '. ' + description}>
      <text x="68" y="24" text-anchor="middle">${source === 'boiler' ? 'Boiler' : source === 'hybrid' ? 'Shared source loop' : 'Heat pump'}</text>
      <text x="292" y="24" text-anchor="middle">Distribution</text>
      <path d="M 68 45 V 131 M 292 45 V 131" stroke="currentColor" fill="none" stroke-width="1.5" />
      <path class="supply-line" d=${supply} fill="none" stroke-width="2.5" />
      <path class="return-line" d=${returnPath} fill="none" stroke-width="2.5" />
      <rect class="tank" x="145" y="60" width="70" height="56" rx="8" />
      <text x="180" y="90" text-anchor="middle">${tankLabel}</text>
      <text x="76" y="61">Supply</text>
      <text x="76" y="123">Return</text>
    </svg>`;
  }

  private _separatedSchematic(cfg: HeatPumpCardConfig) {
    const s = this._state;
    const label = (flow: boolean | null | undefined) => flow === true ? 'Estimated circulation'
      : flow === false ? 'Pump inactive' : 'No pump data';
    const sourcePath = (route: 'heating' | 'dhw') =>
      s?.primaryFlow === true && s.diverter === null ? 'Route unknown'
        : s?.primaryFlow === true && s.diverter !== route ? 'Other branch selected' : label(s?.primaryFlow);
    const boiler = s?.boiler;
    const boilerActive = cfg.source === 'hybrid' && boiler?.pump === true;
    const circuits = [
      { id: 'mixed', name: cfg.mixing_valve ? 'Mixed distribution circuit' : 'Distribution circuit', flow: s?.secondaryFlow },
      { id: 'direct', name: 'Unmixed distribution circuit', flow: s?.directFlow },
    ].filter(({ id }) => cfg.zones.some((zone) => zone.circuit === id)
      || (id === 'mixed' ? cfg.secondary_pump : !!cfg.circuits.direct.pump));

    return html`<section class="schematic" aria-label="Hydraulically separated system">
      <h3>Hydraulically separated plant</h3>
      ${cfg.source !== 'boiler' ? html`<div class="pipe-node">${cfg.unit.kind === 'monobloc' ? 'Monobloc heat pump' : 'Split heat pump and indoor hydro unit'}
        ${cfg.source === 'hybrid' ? html` · ${s?.compressor === true ? 'Compressor running' : s?.compressor === false ? 'Compressor off' : 'No activity data'}` : nothing}
      </div>` : nothing}
      ${cfg.source === 'boiler' ? html`<div class="pipe-node">Boiler · ${boiler?.running === true ? 'Running'
        : boiler?.running === false ? 'Off' : 'No activity data'} · ${label(boiler?.pump)}</div>` : nothing}
      <div class="pipe-link">${cfg.source === 'hybrid' ? 'Heat-pump supply and return ↕' : 'Primary supply and return ↕'}</div>
      ${cfg.dhw.enabled ? html`<div class="pipe-node">Diverter valve · ${s?.diverter === 'dhw' ? 'Hot water'
        : s?.diverter === 'heating' ? 'Space heating' : 'Position unknown'}</div>` : nothing}
      <ul class="branches">
        <li class="pipe-node" ?data-active=${boilerActive || (s?.primaryFlow === true && s.diverter === 'heating')}>
          <strong>${SEPARATOR_LABELS[cfg.separator]}</strong>
          <span>${cfg.source === 'boiler' ? 'Boiler' : 'Heat-pump'} side · ${sourcePath('heating')}</span>
          ${cfg.source === 'hybrid' ? html`<span>Parallel boiler on heating branch · ${boiler?.running === true ? 'Running'
            : boiler?.running === false ? 'Off' : 'No activity data'} · ${label(boiler?.pump)}</span>` : nothing}
          ${this._separatorDiagram(cfg.separator, cfg.source)}
          ${cfg.separator !== 'header' && s?.temps.bufTop != null ? html`<span>Top probe · ${formatTemp(s.temps.bufTop)}</span>` : nothing}
          ${cfg.separator !== 'header' && s?.temps.bufBottom != null ? html`<span>Bottom probe · ${formatTemp(s.temps.bufBottom)}</span>` : nothing}
          <div class="pipe-link">Separate distribution supply and return ↕</div>
          <ul class="branches">
            ${circuits.map(({ id, name, flow }) => html`<li class="pipe-node" ?data-active=${flow === true}>
              <strong>${name}</strong><span>${label(flow)}</span>
              ${cfg.zones.some((zone) => zone.circuit === id) ? html`<ul class="emitters">
                ${cfg.zones.map((zone, i) => zone.circuit === id ? html`<li>${zone.name || `Zone ${i + 1}`}
                  ${s?.zones[i] ? html`<span> · ${s.zones[i].label}${s.zones[i].temp !== null ? ' · ' + formatTemp(s.zones[i].temp) : ''}</span>` : nothing}
                </li>` : nothing)}
              </ul>` : nothing}
            </li>`)}
          </ul>
        </li>
        ${cfg.dhw.enabled ? html`<li class="pipe-node" ?data-active=${s?.primaryFlow === true && s.diverter === 'dhw'}>
          <strong>Hot-water cylinder</strong>
          <span>${cfg.source === 'hybrid' ? 'Heat-pump branch' : 'Primary branch'} · ${sourcePath('dhw')}</span>
        </li>` : nothing}
      </ul>
    </section>`;
  }

  private _efficiencyView() {
    const efficiency = this._state?.efficiency;
    if (!efficiency?.periods.length) return nothing;
    const defrost = efficiency.defrost === 'included' ? 'Defrost losses included'
      : efficiency.defrost === 'excluded' ? 'Defrost losses excluded' : 'Defrost coverage unknown';

    return html`<section class="period-cop" aria-label="Energy and cost">
      <h3>Energy &amp; Cost</h3>
      <p>${efficiency.scope ?? 'Meter scope unspecified'} · ${defrost}</p>
      ${efficiency.periods.map((reading) => html`<details>
        <summary><span class="period-summary">
          <strong>${COP_PERIOD_LABELS[reading.period]}</strong>
          ${this._config?.efficiency.periods[reading.period]?.electricity ? html`<span>Electricity
            ${reading.electricityKwh === null ? 'unavailable' : formatStat(reading.electricityKwh, 'kWh')}</span>` : nothing}
          ${this._config?.efficiency.periods[reading.period]?.heat ? html`<span>Heat
            ${reading.heatKwh === null ? 'unavailable' : formatStat(reading.heatKwh, 'kWh')}</span>` : nothing}
          <span>${reading.cop === null ? 'COP unavailable' : 'COP ' + formatCop(reading.cop)}</span>
          ${reading.cost ? html`<span>${reading.cost.estimated ? 'Estimated cost' : 'Cost'}
            ${reading.cost.value === null ? 'unavailable' : new Intl.NumberFormat(undefined, {
              style: 'currency', currency: reading.cost.currency,
            }).format(reading.cost.value)}</span>` : nothing}
        </span></summary>
        <p>${reading.detail}</p>
      </details>`)}
    </section>`;
  }

  private _equipmentDetails() {
    const cfg = this._config;
    const s = this._state;
    if (!cfg || !s) return nothing;
    const e = cfg.entities;
    const boiler = s.boiler;
    const rows = [
      { title: 'Supply water', entity: e.flow_temp, value: formatTemp(s.temps.flow) },
      { title: 'Target supply', entity: e.flow_target, value: formatTemp(s.temps.target ?? null) },
      { title: 'Return water', entity: e.return_temp, value: formatTemp(s.temps.ret) },
      { title: 'Hot-water cylinder', entity: e.dhw_top, value: formatTemp(s.temps.dhwTop) },
      { title: 'Primary circulation', entity: e.primary_flow_rate ?? e.primary_pump, value: s.reasons.primary },
      { title: 'Distribution pump', entity: e.secondary_pump_running ?? e.secondary_pump_power, value: s.reasons.secondary },
      { title: 'Unmixed circuit pump', entity: cfg.circuits.direct.pump, value: s.reasons.direct },
      { title: 'Diverter valve', entity: e.diverter, value: s.reasons.diverter },
      ...(boiler ? [
        { title: 'Boiler supply', entity: e.boiler_supply, value: formatTemp(boiler.supply) },
        { title: 'Boiler return', entity: e.boiler_return, value: formatTemp(boiler.ret) },
        { title: 'Boiler electricity', entity: e.boiler_electricity, value: formatPower(boiler.electricityKw) },
        { title: 'Boiler fuel energy', entity: e.boiler_fuel_energy, value: boiler.fuelKwh === null ? 'No data' : formatStat(boiler.fuelKwh, 'kWh') },
      ] : []),
      ...cfg.zones.map((zone, i) => ({
        title: zone.name || 'Zone ' + (i + 1),
        entity: zone.control ?? zone.temperature,
        value: s.zones[i]?.label,
      })),
    ].filter(({ entity }) => !!entity);
    if (!rows.length) return nothing;

    return html`<details class="equipment">
      <summary>Equipment details</summary>
      <ul>${rows.map(({ title, entity, value }) => html`<li>
        <button type="button" class="view-button" @click=${() => this._openEntity(entity)}>${title}</button>
        <span>${value ?? 'No data'}</span>
      </li>`)}</ul>
    </details>`;
  }

  private _statusView(schematic?: HeatPumpCardConfig, bufferedFallback = false) {
    const s = this._state;
    const e = this._config?.entities;
    const source = this._config?.source ?? 'heat_pump';
    const rawMode = this._hass ? readText(this._hass, e?.duty) : null;
    const mode = s && s.mode !== 'unknown' ? MODE_LABEL[s.mode] : rawMode;
    const readings = [
      ['Supply water', s?.temps.flow, formatTemp],
      ['Return water', s?.temps.ret, formatTemp],
      ['Hot water', s?.temps.dhwTop, formatTemp],
      [source === 'hybrid' ? 'Heat pump electricity' : 'Electricity in', s?.kpi.powerKw, formatPower],
      ['Boiler electricity', s?.boiler?.electricityKw, formatPower],
      ['Boiler fuel energy', s?.boiler?.fuelKwh, (value: number | null) => formatStat(value, 'kWh')],
      [s?.kpi.copReported ? 'Reported COP' : 'Heating COP', s?.kpi.cop, formatCop],
    ] as const;
    const available = readings.filter(([, value]) => value != null);

    return html`<ha-card><section class="status">
      <h2>${source === 'boiler' ? 'Boiler status' : source === 'hybrid' ? 'Hybrid heating status' : 'Heat pump status'}</h2>
      ${bufferedFallback ? html`<div class="notice">
        ${this._error ? html`<p role="status">3D unavailable. ${this._error}</p>` : nothing}
        <button type="button" class="view-button" @click=${() => this._setSchematic(false)}>
          ${this._error ? 'Retry 3D' : 'Show 3D'}</button>
      </div>` : nothing}
      ${mode ? html`<p>${mode}</p>` : nothing}
      ${available.length ? html`<dl class="readings">
        ${available.map(([label, value, format]) => html`<div><dt>${label}</dt><dd>${format(value ?? null)}</dd></div>`)}
      </dl>` : nothing}
      ${!mode && !available.length && !s?.efficiency?.periods.length ? html`<p>${e?.duty || e?.flow_temp
        ? 'Waiting for a reading from the selected entities.'
        : source === 'boiler' ? 'Map your boiler running signal or supply temperature in the card editor.'
          : 'Pick your heat pump mode or supply water temperature in the card editor.'}</p>` : nothing}
      ${this._efficiencyView()}
      ${schematic && (schematic.template === 'separated' || (bufferedFallback && schematic.template !== 'direct')) ? this._separatedSchematic(schematic)
        : schematic ? this._directSchematic(schematic) : nothing}
      ${this._equipmentDetails()}
      ${this._overviewView()}
    </section></ha-card>`;
  }

  /** Shown over the 3D stage until the plant's main readings are mapped (the boiler's on a boiler source). */
  private _setupHint() {
    const c = this._config;
    if (!c) return nothing;
    const e = c.entities;
    if (c.source === 'boiler') return e.boiler_running || e.boiler_supply ? nothing
      : html`<div class="setup">Open the card editor and pick your boiler's readings to bring the plant room to life.</div>`;
    return e.power || e.flow_temp ? nothing
      : html`<div class="setup">Open the card editor and pick your heat pump's sensors to bring the plant room to life.</div>`;
  }

  render() {
    if (this._config?.view === 'status') return this._statusView();
    if (this._config && (this._error || this._showSchematic)) return this._statusView(this._config, true);
    return html`<ha-card>
      <div class="stage ${this._engineer ? 'eng' : ''}">
        <${hudTag} .state=${this._state} .parts=${this._config ? plantParts(this._config) : undefined} ?engineer=${this._engineer}></${hudTag}>
        ${this._setupHint()}
        <div class="view-actions">
          <button type="button" class="view-button" @click=${() => this._engine?.resetView()}>Reset view</button>
          <button type="button" class="view-button" @click=${() => this._setSchematic(true)}>Show 2D</button>
          <button type="button" class="view-button" aria-pressed=${this._engineer} @click=${() => this._toggleEngineer()}>Engineer view</button>
        </div>
      </div>
      ${this._efficiencyView()}
      ${this._equipmentDetails()}
      ${this._overviewView()}
    </ha-card>`;
  }
}

if (!customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, HeatPump3dCard);
}

declare global {
  interface Window { customCards?: Array<{ type: string; name: string; description: string }>; }
}
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TAG)) {
  window.customCards.push({
    type: CARD_TAG,
    name: CARD_NAME,
    description: 'Live 3D view of a heat-pump plant room',
  });
}
