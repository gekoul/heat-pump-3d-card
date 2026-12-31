import { LitElement, css, nothing } from 'lit';
import { html, unsafeStatic } from 'lit/static-html.js';
import { CARD_TAG, CARD_NAME, EDITOR_TAG, ENGINEER_KEY, HINT_TAG, HUD_TAG, SCHEMATIC_TAG } from './identity';
import type { HomeAssistant } from './types';
import { validateConfig, type HeatPumpCardConfig, type HeatSource, type Separator } from './config';
import { deriveState, deriveState as _derive, type PlantState } from './state/derive';
import { clearView, loadView, saveView, viewKey, type CameraView } from './camera-view';
import { createEngine, type Engine } from './scene/engine';
import { formatCop, formatPower, formatStat, formatTemp, modeLabel } from './ui/format';
import { localeOf, readStoredLanguage, resolveLanguage, storeLanguage, t, type Lang, type TKey } from './i18n';
import { readText } from './state/read';
import { attentionCount, checkSetup } from './state/check';
import { plainStatus } from './state/plain-status';
import { boilerRows, fuelUseText } from './ui/boiler-readings';
import { COP_PERIODS } from './config';
import { liveAlerts, trackCompressor, type AlertMemory } from './state/alerts';
import { fetchHistory, historyEntityIds, overviewStyles, renderOverview } from './ui/overview';
import { plantParts } from './scene/plant';
import { SEPARATOR_PLUMBING } from './scene/separator-layout';
import { roleEntity } from './schematic/model';
import './schematic/element';
import './ui/hud';
import './editor/editor';

const hudTag = unsafeStatic(HUD_TAG);
const schematicTag = unsafeStatic(SCHEMATIC_TAG);
const hintTag = unsafeStatic(HINT_TAG);
const readEngineer = (): boolean => {
  try { return localStorage.getItem(ENGINEER_KEY) === '1'; } catch { return false; }
};

/** What each layout is called in the 2D view. */
const PLANT_TEXT = {
  buffered: { title: 'sch.bufTitle', aria: 'sch.bufAria' }, heating_only: { title: 'sch.heatOnlyTitle', aria: 'sch.heatOnlyAria' },
  separated: { title: 'sch.sepTitle', aria: 'sch.sepAria' }, direct: { title: 'sch.directTitle', aria: 'sch.directAria' },
} as const satisfies Record<HeatPumpCardConfig['template'], { title: TKey; aria: TKey }>;

export class HeatPump3dCard extends LitElement {
  static properties = { _showSchematic: { state: true }, _config: { state: true }, _error: { state: true }, _state: { state: true }, _engineer: { state: true },
    _storedLang: { state: true }, _atSaved: { state: true }, _note: { state: true } };
  private _state?: PlantState;
  private _engineer = readEngineer();
  /** The language button's per-browser choice. */
  private _storedLang: Lang | null = readStoredLanguage();

  /** Language the card renders in (config override, quick switch, Home Assistant). */
  get language(): Lang {
    return resolveLanguage({ config: this._config?.language, stored: this._storedLang, hass: this._hass });
  }

  private _t(key: TKey, vars?: Record<string, string | number>): string {
    return t(this.language, key, vars);
  }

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
      }, () => void this._loadHistory(), this.language);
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
    .save-view { display: inline-flex; align-items: center; gap: 5px; }
    .save-view svg { width: 1.15em; height: 1.15em; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .save-view[aria-pressed="true"] svg { fill: currentColor; }
    .view-note { position: absolute; left: 50%; bottom: 76px; transform: translateX(-50%); z-index: 4; box-sizing: border-box; width: max-content; max-width: 86%;
      padding: 8px 14px; border-radius: 10px; background: rgba(16, 20, 32, 0.94); border: 1px solid rgba(255, 255, 255, 0.2);
      color: #f2f5fb; font: 13px/1.4 system-ui, sans-serif; text-align: center; pointer-events: none; }
    .view-note:empty { visibility: hidden; padding: 0; border: 0; }
    .lang-button { min-width: 2.4em; font-weight: 600; letter-spacing: 0.04em; }
    .status-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
    .status-head .lang-button { flex: none; padding: 2px 7px; font-size: 0.75rem; }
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
    .stage .chip span { display: block; font-size: 9px; letter-spacing: 0.14em; text-transform: uppercase; color: #c3cce0; font-weight: 500; }
    .stage .chip.hot { color: #ffb27a; } .stage .chip.cold { color: #8cc8ff; } .stage .chip.off { opacity: 0.45; }
    .stage .chip.pair b { display: block; } .stage .chip.pair b.hot { color: #ffb27a; } .stage .chip.pair b.cold { color: #8cc8ff; }
    .stage .chip.engonly { display: none; } .stage.eng .chip.engonly { display: block; }
    .stage .chip-stack { display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-end; gap: 4px; max-width: 250px; pointer-events: none; }
    /* The 2D view: the 3D view's frame around the drawing, which starts below the headline numbers and sets the height. */
    .stage2d { position: relative; background: #0b0f19; container-type: inline-size; }
    .sheet { box-sizing: border-box; min-height: 280px; padding: 128px 12px 16px; }
    .stage2d.light { background: #f7f9fc; }
    .stage2d .setup, .stage2d .notice { position: static; transform: none; box-sizing: border-box; width: fit-content; max-width: 100%; margin: 0 auto 12px; }
    .stage2d .notice { padding: 6px 12px; border-radius: 8px; font: 13px/1.4 system-ui, sans-serif; color: #f2f5fb; background: rgba(255, 166, 0, 0.16); border: 1px solid rgba(255, 166, 0, 0.4); }
    .stage2d.light .notice { color: #1b2230; }
    .as-text { padding: 12px 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color, #222); }
    .as-text summary { cursor: pointer; }
    /* The save button keeps its text only where it clears the status sentence (Greek is the longest). */
    @container (max-width: 1100px) { .save-view span { display: none; } }
    /* Medium cards: the button row would reach the KPI row, so it moves to the bottom-right corner. */
    @container (max-width: 960px) {
      .view-actions { top: auto; bottom: 8px; right: 8px; max-width: calc(100% - 16px); }
      .sheet { padding-bottom: 56px; }
    }
    /* Half a tablet and narrower: chips would cover each other, so only the main ones stay, without their names. */
    @container (max-width: 760px) {
      .stage .chip span { display: none; }
      .stage .chip.minor { display: none; }
      .sheet { padding-top: 84px; }
      .view-actions .view-button { padding: 4px 7px; font-size: 12px; }
      .stage .setup { bottom: 62px; box-sizing: border-box; width: max-content; }
    }
    /* Narrow cards (phones): value-only chips, no secondary chips, and the button row wrapped below the KPIs. */
    @container (max-width: 520px) {
      .stage .chip { padding: 2px 6px; font-size: 10px; }
      .stage .chip span { display: none; }
      .stage .chip.minor { display: none; }
      .view-actions { top: auto; bottom: 8px; right: 8px; gap: 4px; max-width: calc(100% - 16px); }
      .view-actions .view-button { padding: 3px 7px; font-size: 11px; }
      .view-actions .lang-button { padding: 3px 5px; min-width: 0; }
    }
    /* Phones: the status sentence sits above the buttons, so the setup message goes above both. */
    @container (max-width: 460px) { .stage .setup { bottom: 76px; } .sheet { padding-bottom: 92px; } }
    .setup { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 3; max-width: 80%;
      padding: 10px 16px; border-radius: 12px; background: rgba(16, 20, 32, 0.78); border: 1px solid rgba(255, 255, 255, 0.12);
      color: #e9eef8; font: 13px/1.4 system-ui, sans-serif; text-align: center; }
    .setup-banner { margin: 8px 12px; padding: 6px 10px; border-radius: 8px; font-size: 12.5px;
      color: var(--primary-text-color); background: rgba(255, 166, 0, 0.12); border: 1px solid rgba(255, 166, 0, 0.35); }
    .setup-banner.info { background: rgba(63, 169, 255, 0.1); border-color: rgba(63, 169, 255, 0.35); }
  `];

  /**
   * One quiet line: the sensor check first (configured sensors with no usable reading; never silenced), then the live
   * alerts in priority order. Only the first item shows, with "+N more".
   */
  private _attentionBanner() {
    if (!this._config || !this._hass) return nothing;
    const n = attentionCount(checkSetup(this._hass, this._config, this.language));
    const items: { text: string; tone: 'warn' | 'info' }[] = n
      ? [{ text: n === 1 ? this._t('banner.attention1') : this._t('banner.attention', { n }), tone: 'warn' }] : [];
    if (this._state) items.push(...liveAlerts(this._config, this._hass, this._state, this._alertMemory, Date.now(), this.language));
    if (!items.length) return nothing;
    const more = items.length > 1 ? ` · ${this._t('banner.more', { n: items.length - 1 })}` : '';
    return html`<div class="setup-banner ${items[0].tone === 'info' ? 'info' : ''}" role="status">${items[0].text}${more}</div>`;
  }

  /** When the compressor last started (for the low-ΔT alert); in memory only. */
  private _alertMemory: AlertMemory = { compressorSince: null };

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
    this._alertMemory = { compressorSince: null };
    this._historyRequest++;
    this._history = undefined;
    this._historyError = false;
    if (this.renderRoot?.querySelector('.overview details[open]')) void this._loadHistory();
    // A new config means a new scene — also when the previous one is still loading (HA's YAML editor calls
    // setConfig on every keystroke). Bumping the generation makes a late-arriving old engine dispose itself.
    this._reset();
    if (this._hass) this._state = _derive(this._config, this._hass, this.language);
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
    this._state = _derive(this._config, h, this.language);
    this._alertMemory = trackCompressor(this._alertMemory, this._state.compressor, Date.now(), this._state.mode);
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
        onContextLost: () => this._showFallback(this._t('err.contextLost'), gen),
        view: this._homeView(),
        onMoved: () => { this._atSaved = false; },
      });
      if (gen !== this._gen || !this.isConnected) {
        engine.dispose();
        return;
      }
      this._engine = engine;
      this._atSaved = !!loadView(viewKey(this._config));
      engine.onPick((role) => this._onPick(role));
      if (this._hass) engine.apply(deriveState(this._config, this._hass, this.language));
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

  /** The picture shows the view saved on this device (the button then forgets it). */
  private _atSaved = false;
  private _note = '';
  private _noteTimer?: ReturnType<typeof setTimeout>;

  /** Where the 3D view starts and "Reset view" returns to: this device's saved view, else the YAML default. */
  private _homeView(): CameraView | undefined {
    return this._config && (loadView(viewKey(this._config)) ?? this._config.camera);
  }

  private _goHome(): void {
    if (!this._engine || !this._config) return;
    this._engine.resetView(this._homeView());
    this._atSaved = !!loadView(viewKey(this._config));
  }

  private _toggleSavedView(): void {
    if (!this._engine || !this._config) return;
    const key = viewKey(this._config);
    if (this._atSaved) {
      clearView(key);
      this._atSaved = false;
      this._say(this._t('view.cleared'));
    } else {
      this._atSaved = saveView(key, this._engine.getView());
      this._say(this._t(this._atSaved ? 'view.saved' : 'view.blocked'));
    }
  }

  private _say(note: string): void {
    this._note = note;
    clearTimeout(this._noteTimer);
    this._noteTimer = setTimeout(() => { this._note = ''; }, 4000);
  }

  private _setSchematic(show: boolean): void {
    this._reset();
    this._showSchematic = show;
  }

  /** Tap a component → HA's more-info (history) popup for its main entity. */
  protected _onPick(role: string): void {
    if (this._config) this._openEntity(roleEntity(this._config, role));
  }

  private _openEntity(entityId?: string): void {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  private _toggleEngineer(): void {
    this._engineer = !this._engineer;
    try { localStorage.setItem(ENGINEER_KEY, this._engineer ? '1' : '0'); } catch { /* storage may be blocked */ }
  }

  /** Quick switch: flip between English and Greek for this browser and re-render in place (the 3D scene is kept). */
  private _toggleLanguage(): void {
    const next: Lang = this.language === 'el' ? 'en' : 'el';
    storeLanguage(next);
    this._storedLang = next;
    if (this._config && this._hass) {
      this._state = _derive(this._config, this._hass, next);
      this._engine?.apply(this._state);
    }
  }

  /** Saves the view on this device, or forgets it while it is showing; narrow cards show only the pin. */
  private _saveViewButton() {
    const label = this._t(this._atSaved ? 'btn.clearView' : 'btn.saveView');
    return html`<button type="button" class="view-button save-view" title=${label} aria-label=${label} aria-pressed=${this._atSaved}
      @click=${() => this._toggleSavedView()}><svg viewBox="0 0 24 24" aria-hidden="true"><path
        d="M9 3h6l-1 6 4 4v2H6v-2l4-4zM12 15v6"/></svg><span>${this._t(this._atSaved ? 'btn.clearView.short' : 'btn.saveView.short')}</span></button>`;
  }

  /** The language button (shows the other language's code); hidden when the config fixes the language. */
  private _languageButton() {
    if (this._config?.language === 'en' || this._config?.language === 'el') return nothing;
    const label = this._t('lang.switchTo');
    return html`<button type="button" class="view-button lang-button" lang=${this.language === 'el' ? 'en' : 'el'}
      aria-label=${label} title=${label} @click=${() => this._toggleLanguage()}>${this._t('lang.code')}</button>`;
  }

  private _directSchematic(cfg: HeatPumpCardConfig) {
    const s = this._state;
    const l = this.language;
    const tr = (key: TKey, vars?: Record<string, string | number>) => t(l, key, vars);
    const primary = s?.primaryFlow;
    const branches = [
      { route: 'heating', name: tr('sch.emitters') },
      ...(cfg.dhw.enabled ? [{ route: 'dhw', name: tr('sch.cylinder') }] : []),
    ];

    return html`<section class="schematic" aria-label=${tr('sch.directAria')}>
      <h3>${tr('sch.directTitle')}</h3>
      <div class="pipe-node">${tr(cfg.unit.kind === 'monobloc' ? 'sch.monobloc' : 'sch.split')}</div>
      <div class="pipe-link">${tr('sch.supplyDown')}</div>
      ${cfg.dhw.enabled ? html`<div class="pipe-node">${tr('sch.diverter')} · ${tr(s?.diverter === 'dhw' ? 'sch.hotWater'
        : s?.diverter === 'heating' ? 'sch.spaceHeating' : 'sch.positionUnknown')}</div>` : nothing}
      <ul class="branches">
        ${branches.map(({ route, name }) => {
          const active = primary === true && s?.diverter === route;
          return html`<li class="pipe-node" ?data-active=${active}>
            <strong>${name}</strong>
            <span>${tr(active ? 'sch.estimated'
              : primary == null ? 'sch.noFlowData'
              : primary && s?.diverter == null ? 'sch.routeUnknown' : 'sch.noRoute')}</span>
            ${route === 'heating' && cfg.zones.length ? html`<ul class="emitters">
              ${cfg.zones.map((zone, i) => html`<li>${zone.name || tr('common.zone', { n: i + 1 })}
                ${s?.zones[i] ? html`<span> · ${s.zones[i].label}${s.zones[i].temp !== null ? ' · ' + formatTemp(s.zones[i].temp, l, cfg.temperature_unit) : ''}</span>` : nothing}
              </li>`)}
            </ul>` : nothing}
          </li>`;
        })}
      </ul>
      <div class="pipe-link">${tr('sch.sharedReturn')}</div>
      ${cfg.inline_volumiser ? html`<div class="pipe-node">${tr('sch.volumiser')}</div><div class="pipe-link">↓</div>` : nothing}
      <div class="pipe-node">${tr('sch.backToHp')}</div>
    </section>`;
  }

  private _separatorDiagram(separator: Separator, source: HeatSource) {
    const { supply, return: returnPath } = SEPARATOR_PLUMBING[separator];
    const tr = (key: TKey) => this._t(key);
    const tankLabel = tr(separator === 'header' ? 'sch.header' : 'sch.buffer');
    return html`<svg class="separator-diagram" viewBox="0 0 360 150" role="img"
      aria-label=${tr(`sep.${separator}`) + '. ' + tr(`sepDesc.${separator}`)}>
      <text x="68" y="24" text-anchor="middle">${tr(source === 'boiler' ? 'sch.boiler' : source === 'hybrid' ? 'sch.sharedLoop' : 'sch.heatPump')}</text>
      <text x="292" y="24" text-anchor="middle">${tr('sch.distribution')}</text>
      <path d="M 68 45 V 131 M 292 45 V 131" stroke="currentColor" fill="none" stroke-width="1.5" />
      <path class="supply-line" d=${supply} fill="none" stroke-width="2.5" />
      <path class="return-line" d=${returnPath} fill="none" stroke-width="2.5" />
      <rect class="tank" x="145" y="60" width="70" height="56" rx="8" />
      <text x="180" y="90" text-anchor="middle">${tankLabel}</text>
      <text x="76" y="61">${tr('sch.supply')}</text>
      <text x="76" y="123">${tr('sch.return')}</text>
    </svg>`;
  }

  private _separatedSchematic(cfg: HeatPumpCardConfig) {
    const s = this._state;
    const l = this.language;
    const tr = (key: TKey, vars?: Record<string, string | number>) => t(l, key, vars);
    const label = (flow: boolean | null | undefined) => tr(flow === true ? 'sch.estimated'
      : flow === false ? 'sch.pumpInactive' : 'sch.noPumpData');
    const sourcePath = (route: 'heating' | 'dhw') =>
      s?.primaryFlow === true && s.diverter === null ? tr('sch.routeUnknown')
        : s?.primaryFlow === true && s.diverter !== route ? tr('sch.otherBranch') : label(s?.primaryFlow);
    const activity = (on: boolean | null | undefined) => tr(on === true ? 'sch.running' : on === false ? 'sch.off' : 'sch.noActivity');
    const boiler = s?.boiler;
    const boilerActive = cfg.source === 'hybrid' && boiler?.pump === true;
    const circuits = [
      { id: 'mixed', name: tr(cfg.mixing_valve ? 'sch.mixedCircuit' : 'sch.distCircuit'), flow: s?.secondaryFlow },
      { id: 'direct', name: tr('sch.unmixedCircuit'), flow: s?.directFlow },
    ].filter(({ id }) => cfg.zones.some((zone) => zone.circuit === id)
      || (id === 'mixed' ? cfg.secondary_pump : !!cfg.circuits.direct.pump));

    return html`<section class="schematic" aria-label=${tr(PLANT_TEXT[cfg.template].aria)}>
      <h3>${tr(PLANT_TEXT[cfg.template].title)}</h3>
      ${cfg.source !== 'boiler' ? html`<div class="pipe-node">${tr(cfg.unit.kind === 'monobloc' ? 'sch.monobloc' : 'sch.split')}
        ${cfg.source === 'hybrid' ? html` · ${tr(s?.compressor === true ? 'sch.compressorRunning' : s?.compressor === false ? 'sch.compressorOff' : 'sch.noActivity')}` : nothing}
      </div>` : nothing}
      ${cfg.source === 'boiler' ? html`<div class="pipe-node">${tr('sch.boiler')} · ${activity(boiler?.running)} · ${label(boiler?.pump)}</div>` : nothing}
      <div class="pipe-link">${tr(cfg.source === 'hybrid' ? 'sch.hybridLink' : 'sch.primaryLink')}</div>
      ${cfg.dhw.enabled ? html`<div class="pipe-node">${tr('sch.diverter')} · ${tr(s?.diverter === 'dhw' ? 'sch.hotWater'
        : s?.diverter === 'heating' ? 'sch.spaceHeating' : 'sch.positionUnknown')}</div>` : nothing}
      <ul class="branches">
        <li class="pipe-node" ?data-active=${boilerActive || (s?.primaryFlow === true && s.diverter === 'heating')}>
          <strong>${tr(`sep.${cfg.separator}`)}</strong>
          <span>${tr(cfg.source === 'boiler' ? 'sch.boilerSide' : 'sch.hpSide')} · ${sourcePath('heating')}</span>
          ${cfg.source === 'hybrid' ? html`<span>${tr('sch.parallelBoiler')} · ${activity(boiler?.running)} · ${label(boiler?.pump)}</span>` : nothing}
          ${this._separatorDiagram(cfg.separator, cfg.source)}
          ${cfg.separator !== 'header' && s?.temps.bufTop != null ? html`<span>${tr('sch.topProbe')} · ${formatTemp(s.temps.bufTop, l, cfg.temperature_unit)}</span>` : nothing}
          ${cfg.separator !== 'header' && s?.temps.bufBottom != null ? html`<span>${tr('sch.bottomProbe')} · ${formatTemp(s.temps.bufBottom, l, cfg.temperature_unit)}</span>` : nothing}
          <div class="pipe-link">${tr('sch.separateLink')}</div>
          <ul class="branches">
            ${circuits.map(({ id, name, flow }) => html`<li class="pipe-node" ?data-active=${flow === true}>
              <strong>${name}</strong><span>${label(flow)}</span>
              ${cfg.zones.some((zone) => zone.circuit === id) ? html`<ul class="emitters">
                ${cfg.zones.map((zone, i) => zone.circuit === id ? html`<li>${zone.name || tr('common.zone', { n: i + 1 })}
                  ${s?.zones[i] ? html`<span> · ${s.zones[i].label}${s.zones[i].temp !== null ? ' · ' + formatTemp(s.zones[i].temp, l, cfg.temperature_unit) : ''}</span>` : nothing}
                </li>` : nothing)}
              </ul>` : nothing}
            </li>`)}
          </ul>
        </li>
        ${cfg.dhw.enabled ? html`<li class="pipe-node" ?data-active=${s?.primaryFlow === true && s.diverter === 'dhw'}>
          <strong>${tr('sch.cylinder')}</strong>
          <span>${tr(cfg.source === 'hybrid' ? 'sch.hpBranch' : 'sch.primaryBranch')} · ${sourcePath('dhw')}</span>
        </li>` : nothing}
      </ul>
    </section>`;
  }

  private _efficiencyView() {
    const efficiency = this._state?.efficiency;
    const fuelUse = efficiency?.fuel ?? [];
    if (!efficiency || (!efficiency.periods.length && !fuelUse.length)) return nothing;
    const boilerFuel = this._state?.boiler?.fuel ?? 'gas';
    const l = this.language;
    const tr = (key: TKey) => t(l, key);
    const defrost = tr(efficiency.defrost === 'included' ? 'eff.defrostIncluded'
      : efficiency.defrost === 'excluded' ? 'eff.defrostExcluded' : 'eff.defrostUnknown');

    return html`<section class="period-cop" aria-label=${tr('eff.aria')}>
      <h3>${tr('eff.title')}</h3>
      ${efficiency.periods.length ? html`<p>${efficiency.scope ?? tr('eff.scopeUnspecified')} · ${defrost}</p>` : nothing}
      ${COP_PERIODS.flatMap((period) => {
        const reading = efficiency.periods.find((r) => r.period === period);
        const fuel = fuelUse.find((u) => u.period === period);
        const fuelSpan = fuel ? html`<span class="fuel-use">${tr(`fuelUse.${boilerFuel}`)} ${fuelUseText(fuel, l)}</span>` : nothing;
        if (!reading) return fuel ? [html`<details><summary><span class="period-summary">
          <strong>${tr(`period.${period}`)}</strong>${fuelSpan}</span></summary></details>`] : [];
        return [html`<details>
        <summary><span class="period-summary">
          <strong>${tr(`period.${reading.period}`)}</strong>
          ${this._config?.efficiency.periods[reading.period]?.electricity ? html`<span>${tr('eff.electricity')}
            ${reading.electricityKwh === null ? tr('common.unavailable') : formatStat(reading.electricityKwh, 'kWh', null, l)}</span>` : nothing}
          ${this._config?.efficiency.periods[reading.period]?.heat ? html`<span>${tr('eff.heat')}
            ${reading.heatKwh === null ? tr('common.unavailable') : formatStat(reading.heatKwh, 'kWh', null, l)}</span>` : nothing}
          <span>${reading.cop === null ? tr('eff.copUnavailable') : 'COP ' + formatCop(reading.cop, l)}</span>
          ${reading.cost ? html`<span>${tr(reading.cost.estimated ? 'eff.estimatedCost' : 'eff.cost')}
            ${reading.cost.value === null ? tr('common.unavailable') : new Intl.NumberFormat(localeOf(l), {
              style: 'currency', currency: reading.cost.currency,
            }).format(reading.cost.value)}</span>` : nothing}
          ${reading.savings ? html`<span class="savings">${t(l, reading.savings.value >= 0 ? 'eff.saved' : 'eff.costMore', {
            fuel: t(l, `fuel.${reading.savings.fuel}`),
            value: new Intl.NumberFormat(localeOf(l), { style: 'currency', currency: reading.savings.currency }).format(Math.abs(reading.savings.value)),
          })}${reading.savings.estimated ? ` ${t(l, 'eff.estimatedMark')}` : ''}</span>` : nothing}
          ${fuelSpan}
        </span></summary>
        <p>${reading.detail}</p>
      </details>`];
      })}
    </section>`;
  }

  private _equipmentDetails() {
    const cfg = this._config;
    const s = this._state;
    if (!cfg || !s) return nothing;
    const e = cfg.entities;
    const boiler = s.boiler;
    const l = this.language;
    const tr = (key: TKey, vars?: Record<string, string | number>) => t(l, key, vars);
    const rows = [
      { title: tr('eq.supply'), entity: e.flow_temp, value: formatTemp(s.temps.flow, l, cfg.temperature_unit) },
      { title: tr('eq.target'), entity: e.flow_target, value: formatTemp(s.temps.target ?? null, l, cfg.temperature_unit) },
      { title: tr('eq.return'), entity: e.return_temp, value: formatTemp(s.temps.ret, l, cfg.temperature_unit) },
      { title: tr('eq.cylinder'), entity: e.dhw_top, value: formatTemp(s.temps.dhwTop, l, cfg.temperature_unit) },
      { title: tr('eq.primary'), entity: e.primary_flow_rate ?? e.primary_pump, value: s.reasons.primary },
      { title: tr('eq.distPump'), entity: e.secondary_pump_running ?? e.secondary_pump_power, value: s.reasons.secondary },
      { title: tr('eq.unmixedPump'), entity: cfg.circuits.direct.pump, value: s.reasons.direct },
      { title: tr('eq.diverter'), entity: e.diverter, value: s.reasons.diverter },
      ...(boiler ? [
        { title: tr('eq.boilerSupply'), entity: e.boiler_supply, value: formatTemp(boiler.supply, l, cfg.temperature_unit) },
        { title: tr('eq.boilerReturn'), entity: e.boiler_return, value: formatTemp(boiler.ret, l, cfg.temperature_unit) },
        { title: tr('eq.boilerElectricity'), entity: e.boiler_electricity, value: formatPower(boiler.electricityKw, l) },
        { title: tr('eq.boilerFuel'), entity: e.boiler_fuel_energy, value: boiler.fuelKwh === null ? tr('common.NoData') : formatStat(boiler.fuelKwh, 'kWh', null, l) },
      ] : []),
      ...boilerRows(cfg, s, l),
      ...cfg.zones.map((zone, i) => ({
        title: zone.name || tr('common.zone', { n: i + 1 }),
        entity: zone.control ?? zone.temperature,
        value: s.zones[i]?.label,
      })),
    ].filter(({ entity }) => !!entity);
    if (!rows.length) return nothing;

    return html`<details class="equipment">
      <summary>${tr('eq.title')}</summary>
      <ul>${rows.map(({ title, entity, value }) => html`<li>
        <button type="button" class="view-button" @click=${() => this._openEntity(entity)}>${title}</button>
        <span>${value ?? tr('common.NoData')}</span>
      </li>`)}</ul>
    </details>`;
  }

  /** The plain status card (`view: status`). */
  private _statusView() {
    const s = this._state;
    const e = this._config?.entities;
    const source = this._config?.source ?? 'heat_pump';
    const rawMode = this._hass ? readText(this._hass, e?.duty) : null;
    const l = this.language;
    const tr = (key: TKey, vars?: Record<string, string | number>) => t(l, key, vars);
    const mode = s && s.mode !== 'unknown' ? modeLabel(s.mode, l) : rawMode;
    const temp = (v: number | null) => formatTemp(v, l, this._config?.temperature_unit);
    const readings = [
      [tr('read.supply'), s?.temps.flow, temp],
      [tr('read.return'), s?.temps.ret, temp],
      [tr('read.hotWater'), s?.temps.dhwTop, temp],
      [tr(source === 'hybrid' ? 'kpi.hpElectricity' : 'kpi.electricityIn'), s?.kpi.powerKw, formatPower],
      [tr('read.boilerElectricity'), s?.boiler?.electricityKw, formatPower],
      [tr('read.boilerFuel'), s?.boiler?.fuelKwh, (value: number | null, lang: Lang) => formatStat(value, 'kWh', null, lang)],
      [tr(s?.kpi.copReported ? 'kpi.reportedCop' : 'kpi.heatingCop'), s?.kpi.cop, formatCop],
    ] as const;
    const available = readings.filter(([, value]) => value != null);

    return html`<ha-card lang=${l}><section class="status">
      <div class="status-head"><h2>${tr(source === 'boiler' ? 'status.boiler' : source === 'hybrid' ? 'status.hybrid' : 'status.heatPump')}</h2>
        ${this._languageButton()}</div>
      ${this._attentionBanner()}
      ${s && s.mode !== 'unknown' && this._config ? html`<p class="say">${plainStatus(s, this._config, l).text}</p>`
        : mode ? html`<p>${mode}</p>` : nothing}
      ${available.length ? html`<dl class="readings">
        ${available.map(([label, value, format]) => html`<div><dt>${label}${format === formatCop
          ? html`<${hintTag} .topic=${'cop'} .lang=${l}></${hintTag}>` : nothing}</dt><dd>${format(value ?? null, l)}</dd></div>`)}
      </dl>` : nothing}
      ${!mode && !available.length && !s?.efficiency?.periods.length && !s?.efficiency?.fuel.length ? html`<p>${e?.duty || e?.flow_temp
        ? tr('status.waiting')
        : tr(source === 'boiler' ? 'status.pickBoiler' : 'status.pickHeatPump')}</p>` : nothing}
      ${this._efficiencyView()}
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
      : html`<div class="setup">${this._t('setup.boiler')}</div>`;
    return e.power || e.flow_temp ? nothing
      : html`<div class="setup">${this._t('setup.heatPump')}</div>`;
  }

  /** The headline numbers, the plain sentence and the engineer panel, over the 3D stage and the 2D drawing. */
  private _hud(light = false, only?: 'head' | 'engineer') {
    const c = this._config, s = this._state, l = this.language;
    return html`<${hudTag} .state=${s} .status=${c ? plainStatus(s, c, l) : undefined} .parts=${c ? plantParts(c) : undefined}
      .temperatureUnit=${c?.temperature_unit ?? 'C'}
      .boilerRows=${c && s ? boilerRows(c, s, l) : undefined} ?engineer=${this._engineer} ?light=${light} .only=${only} .lang=${l}></${hudTag}>`;
  }

  private _engineerButton() {
    return html`<button type="button" class="view-button" title=${this._t('btn.engineer')} aria-label=${this._t('btn.engineer')}
      aria-pressed=${this._engineer} @click=${() => this._toggleEngineer()}>${this._t('btn.engineer.short')}</button>`;
  }

  /** Home Assistant's light or dark mode; the browser's preference where Home Assistant does not say. */
  private get _light(): boolean {
    const dark = this._hass?.themes?.darkMode;
    return dark === undefined ? globalThis.matchMedia?.('(prefers-color-scheme: light)').matches === true : !dark;
  }

  /** The animated drawing in the 3D view's frame: for Show 2D and whenever 3D cannot run. */
  private _schematicView(cfg: HeatPumpCardConfig) {
    const l = this.language;
    const light = this._light;
    const back = this._error ? 'btn.retry3d' : 'btn.show3d';
    return html`<ha-card lang=${l}>
      <div class="stage2d ${light ? 'light' : ''}">
        ${this._hud(light, 'head')}
        <div class="view-actions">
          <button type="button" class="view-button" title=${this._t(back)} aria-label=${this._t(back)} @click=${() => this._setSchematic(false)}>
            ${this._t(this._error ? 'btn.retry3d' : 'btn.show3d.short')}</button>
          ${this._engineerButton()}
          ${this._languageButton()}
        </div>
        <div class="sheet">
          ${this._error ? html`<p class="notice" role="status">${this._t('status.unavailable3d', { error: this._error })}</p>` : nothing}
          ${this._setupHint()}
          <${schematicTag} .config=${cfg} .state=${this._state} .lang=${l} .label=${this._t(PLANT_TEXT[cfg.template].aria)}
            ?engineer=${this._engineer} ?light=${light} @schematic-pick=${(e: CustomEvent<{ role: string }>) => this._onPick(e.detail.role)}></${schematicTag}>
          ${this._engineer ? this._hud(light, 'engineer') : nothing}
        </div>
      </div>
      ${this._attentionBanner()}
      ${this._efficiencyView()}
      <details class="as-text"><summary>${this._t('sch.asText')}</summary>
        ${cfg.template === 'direct' ? this._directSchematic(cfg) : this._separatedSchematic(cfg)}</details>
      ${this._equipmentDetails()}
      ${this._overviewView()}
    </ha-card>`;
  }

  render() {
    if (this._config?.view === 'status') return this._statusView();
    if (this._config && (this._error || this._showSchematic)) return this._schematicView(this._config);
    const l = this.language;
    return html`<ha-card lang=${l}>
      <div class="stage ${this._engineer ? 'eng' : ''}">
        ${this._hud()}
        ${this._setupHint()}
        <div class="view-note" role="status">${this._note}</div>
        <div class="view-actions">
          <button type="button" class="view-button" title=${t(l, 'btn.resetView')} aria-label=${t(l, 'btn.resetView')}
            @click=${() => this._goHome()}>${t(l, 'btn.resetView.short')}</button>
          ${this._saveViewButton()}
          <button type="button" class="view-button" title=${t(l, 'btn.show2d')} aria-label=${t(l, 'btn.show2d')}
            @click=${() => this._setSchematic(true)}>${t(l, 'btn.show2d.short')}</button>
          ${this._engineerButton()}
          ${this._languageButton()}
        </div>
      </div>
      ${this._attentionBanner()}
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
