import { LitElement, html, css, nothing } from 'lit';
import type { HomeAssistant } from '../types';
import { EDITOR_TAG } from '../identity';
import { loadView, viewKey } from '../camera-view';
import { helpKey } from './entity-help';
import {
  BOILER_FUELS, CIRCUITS, defaultCircuit, HEAT_SOURCES, isSchematicTemplate, MAX_STATISTICS, MAX_ZONES, SEPARATORS,
  TEMPLATES, validateConfig, ZONE_TYPES, type Circuit, type ZoneType,
} from '../config';
import { resolveLanguage, t, type Lang, type TKey } from '../i18n';
import { checkSetup, relevantRoles, type CheckRow } from '../state/check';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { WIZARD_TAG } from '../identity';
import './wizard';

const wizardTag = unsafeStatic(WIZARD_TAG);
import {
  addStat, addZone, ALERT_FIELDS, BOILER_FIELDS, boilerCostFields, getPath, moveZone, removeStat, removeZone, setPath, setZoneField, setZoneType, TAB_FIELDS, TABS,
  zoneEntityDomains, zonesOf, zonesOnCircuit, type FormField, type Path, type TabField, type TabId, type TabSection,
} from './schema';

type Raw = Record<string, any>;

const TYPE_ICONS: Record<ZoneType, { mdi: string; glyph: string }> = {
  underfloor: { mdi: 'mdi:heating-coil', glyph: '≋' },
  radiator: { mdi: 'mdi:radiator', glyph: '▥' },
  fan_coil: { mdi: 'mdi:fan', glyph: '✣' },
};
/** Circuits-tab section title → the circuit whose zone count it shows. */
const SECTION_CIRCUIT: Record<string, Circuit> = { 'Mixed circuit': 'mixed', 'Unmixed circuit': 'direct' };

/**
 * What the card would use for a boolean the config leaves out (e.g. `secondary_pump` is on for the buffered template),
 * so the editor shows it without writing it into the config.
 */
function effectiveDefault(c: Raw, path: Path): unknown {
  const read = (cfg: Raw) => getPath(validateConfig(cfg), path);
  try {
    return read(c);
  } catch {
    try {
      const template = TEMPLATES.includes(c.template) ? c.template : 'buffered';
      return read({ template, secondary_pump: c.secondary_pump, mixing_valve: c.mixing_valve, dhw: c.dhw });
    } catch {
      return undefined;
    }
  }
}

/** Visual editor for the Heat Pump 3D Card: five tabs, collapsible zone cards. Edits the raw config so YAML-only keys survive. */
export class HeatPump3dCardEditor extends LitElement {
  static properties = {
    hass: { attribute: false }, _config: { state: true }, _tab: { state: true }, _open: { state: true },
    _cameraNone: { state: true }, _wizardOpen: { state: true }, _wizardSkipped: { state: true }, _switched: { state: true },
  };
  /** The card was just switched from Buffered to Separated because a boiler source was picked (shows a note). */
  private _switched = false;
  /** Quick setup opened by the user ("Run quick setup"). */
  private _wizardOpen = false;
  /** The user skipped the first-run quick setup in this editor session. */
  private _wizardSkipped = false;

  /** First run (no sensors mapped, inside Home Assistant) or asked for. */
  private get _showWizard(): boolean {
    if (this._wizardOpen) return true;
    return !this._wizardSkipped && !!this.hass?.entities && Object.keys(this._config.entities ?? {}).length === 0;
  }

  private _wizard() {
    return staticHtml`<${wizardTag} data-wizard .hass=${this.hass} .config=${this._config} .lang=${this._lang}
      @setup-apply=${(e: CustomEvent) => { this._wizardOpen = false; this._wizardSkipped = true; this._commit(e.detail.config); }}
      @setup-skip=${() => { this._wizardOpen = false; this._wizardSkipped = true; }}></${wizardTag}>`;
  }
  hass?: HomeAssistant;
  private _config: Raw = {};
  /** Selected tab; kept while the dialog is open (HA re-sends the config after every change). */
  private _tab: TabId = 'heat_pump';
  /** Index of the expanded zone card, if any. */
  private _open: number | null = null;

  /** Editor language: the config's `language`, else Home Assistant's (the card's quick switch does not apply here). */
  private get _lang(): Lang {
    return resolveLanguage({ config: this._config.language, hass: this.hass });
  }

  private _t(key: TKey, vars?: Record<string, string | number>): string {
    return t(this._lang, key, vars);
  }

  /** A schema field with its label and option labels in the editor's language. */
  private _field(f: FormField): FormField {
    const options = f.selector.select?.options as { value: string; label: string; key?: TKey }[] | undefined;
    return {
      ...f,
      label: f.key ? this._t(f.key) : f.label,
      ...(options ? { selector: { ...f.selector, select: { ...f.selector.select,
        options: options.map((o) => ({ value: o.value, label: o.key ? this._t(o.key) : o.label })) } } } : {}),
    };
  }

  private _labels<T extends string>(values: readonly T[], prefix: string): Record<T, string> {
    return Object.fromEntries(values.map((v) => [v, this._t(`${prefix}${v}` as TKey)])) as Record<T, string>;
  }

  static styles = css`
    :host { display: block; max-width: 100%; overflow-x: hidden; }
    * { box-sizing: border-box; }
    [role='tablist'] { display: flex; border-bottom: 1px solid var(--divider-color, #444); margin-bottom: 8px; }
    [role='tab'] { flex: 1 1 0; min-width: 0; background: none; border: none; border-bottom: 2px solid transparent;
      border-radius: 0; padding: 10px 4px 8px; margin-bottom: -1px; font: inherit; font-size: 13.5px; font-weight: 500;
      color: var(--secondary-text-color); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    [role='tab'][aria-selected='true'] { color: var(--primary-color); border-bottom-color: var(--primary-color); }
    [role='tab']:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
    h4 { margin: 16px 0 6px; font-size: 11.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--secondary-text-color); display: flex; justify-content: space-between; gap: 8px; }
    h4 .usage { text-transform: none; letter-spacing: 0; font-weight: 400; }
    .hint { color: var(--secondary-text-color); font-size: 12.5px; margin: 2px 0 8px; }
    .field { display: block; margin: 8px 0; font-size: 13px; color: var(--primary-text-color); }
    .field > input, .field > select, .field > ha-selector { display: block; width: 100%; margin-top: 3px; }
    .field.check { display: flex; align-items: center; gap: 8px; }
    .field.check > input { width: auto; margin: 0; order: -1; }
    input, select { width: 100%; max-width: 100%; padding: 6px; font: inherit; }
    button { cursor: pointer; background: none; border: 1px solid var(--divider-color, #444); color: var(--primary-text-color);
      border-radius: 6px; padding: 4px 8px; font: inherit; }
    button:disabled { opacity: 0.5; cursor: default; }
    .add { margin-top: 8px; }
    .check-row { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; padding: 6px 0;
      border-bottom: 1px solid var(--divider-color, #444); font-size: 13px; }
    .check-row .entity, .check-row .detail { grid-column: 1 / -1; font-size: 12px; color: var(--secondary-text-color);
      overflow-wrap: anywhere; }
    .check-row .chip { border-radius: 10px; padding: 0 8px; font-size: 11.5px; align-self: start;
      background: var(--secondary-background-color, #333); }
    .check-row.ok .chip { color: var(--success-color, #43a047); }
    .check-row.offline .chip, .check-row.wrong_unit .chip, .check-row.missing .chip { color: var(--warning-color, #ffa600); }
    .zone { border: 1px solid var(--divider-color, #444); border-radius: 10px; margin: 8px 0; overflow: hidden; }
    .zone-head { display: flex; align-items: center; gap: 10px; padding: 8px 10px; cursor: pointer; min-width: 0; }
    .zone-toggle { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 10px; border: none; padding: 0;
      background: none; text-align: left; color: inherit; border-radius: 6px; }
    .zone-toggle:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .zone-head .icon { flex: none; width: 24px; text-align: center; color: var(--primary-color); font-size: 18px; }
    .zone-head .text { flex: 1 1 auto; min-width: 0; }
    .zone-head .name, .zone-head .sub { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .zone-head .name { font-weight: 500; }
    .zone-head .sub { font-size: 12.5px; color: var(--secondary-text-color); }
    .zone-head .btns { flex: none; display: flex; gap: 2px; }
    .zone-head .btns button { padding: 2px 7px; }
    .zone-head .chev { flex: none; color: var(--secondary-text-color); width: 14px; text-align: center; }
    .zone-body { padding: 2px 12px 12px; border-top: 1px solid var(--divider-color, #444); }
    .seg { display: flex; margin-top: 3px; }
    .seg button { flex: 1 1 0; min-width: 0; border-radius: 0; margin-left: -1px; padding: 6px 4px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .seg button:first-child { border-radius: 6px 0 0 6px; margin-left: 0; }
    .seg button:last-child { border-radius: 0 6px 6px 0; }
    .seg button[aria-pressed='true'] { background: var(--primary-color); border-color: var(--primary-color);
      color: var(--text-primary-color, #fff); }
    .entity-help { margin: 0 0 8px; }
    .entity-help summary { display: inline-flex; cursor: pointer; align-items: center; gap: 6px; color: var(--primary-text-color); }
    .entity-help summary::marker { content: ''; }
    .entity-help summary::-webkit-details-marker { display: none; }
    .entity-help summary:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 3px; }
    .help-icon { border: 1px solid currentColor; border-radius: 50%; width: 1.15em; height: 1.15em; display: inline-grid; place-items: center; font-size: .85em; }
    .help-box { margin: 6px 0; padding: 8px 10px; border-inline-start: 2px solid var(--primary-color); background: var(--secondary-background-color); line-height: 1.45; }
    .form-with-help { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 6px; }
    .form-with-help:has(details[open]) { grid-template-columns: minmax(0, 1fr); }
    .form-with-help .entity-help { margin-top: 6px; }
    .row.stat { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto; gap: 8px; align-items: center; margin: 6px 0; }
  `;

  private _cameraNone = false;

  /** Copies the view saved on this device into the card's YAML, where it becomes everyone's starting view. */
  private _useSavedView(): void {
    let saved;
    try { saved = loadView(viewKey(validateConfig(this._config))); } catch { /* incomplete config: nothing saved for it */ }
    this._cameraNone = !saved;
    if (saved) this.updateConfig(['camera'], saved);
  }

  private _cameraField() {
    return html`<div class="field camera-field">${this._t('ed.camera')}
      <p class="hint">${this._t('ed.camera.hint')}</p>
      <div><button type="button" class="camera-use" @click=${() => this._useSavedView()}>${this._t('ed.camera.use')}</button>
      ${this._config.camera !== undefined ? html`<button type="button" class="camera-clear"
        @click=${() => this.updateConfig(['camera'], undefined)}>${this._t('ed.camera.clear')}</button>` : nothing}</div>
      ${this._cameraNone ? html`<p class="hint" role="status">${this._t('ed.camera.none')}</p>` : nothing}
    </div>`;
  }

  /** Greek upper-case headings drop their accents only when the element knows its language. */
  protected willUpdate(): void {
    this.lang = this._lang;
  }

  setConfig(config: unknown): void {
    this._config = (config && typeof config === 'object' ? config : {}) as Raw;
  }

  /** Apply one change and tell HA (also used by tests and the plain-input fallback). */
  updateConfig(path: Path, value: unknown): void {
    this._commit(setPath(this._config, path, value));
  }

  private _commit(next: Raw): void {
    this._config = next;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: next }, bubbles: true, composed: true }));
  }

  private get _haForm(): boolean {
    return !!customElements.get('ha-form');
  }

  /** The value a field shows: the config's, or for a missing boolean the card's effective default. */
  private _value(f: TabField): unknown {
    const v = getPath(this._config, f.path);
    if (v === undefined && f.field.selector.boolean) return effectiveDefault(this._config, f.path) === true;
    return v;
  }

  private _sectionForm(fields: TabField[]) {
    const data: Raw = {};
    for (const f of fields) {
      const v = this._value(f);
      data[f.field.name] = f.list && Array.isArray(v) ? v.join(', ') : v;
    }
    const onChange = (e: CustomEvent) => {
      let next = this._config;
      for (const f of fields) {
        const v = e.detail.value[f.field.name];
        if (v === data[f.field.name]) continue;   // untouched (incl. a shown default) is never written
        next = setPath(next, f.path, f.list ? String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean) : v === '' ? undefined : v);
      }
      this._commit(next);
    };
    return html`<ha-form .hass=${this.hass} .data=${data} .schema=${fields.map((f) => this._field(f.field))}
      .computeLabel=${(s: { label: string }) => s.label} @value-changed=${onChange}></ha-form>`;
  }

  /** Plain-input fallback for one TAB_FIELDS field when ha-form is not available. */
  private _plainField(f: TabField) {
    const v = this._value(f);
    const field = this._field(f.field);
    const sel = field.selector;
    let control;
    if (sel.entity) {
      control = this._entity(String(v ?? ''), sel.entity.domain, (x) => this.updateConfig(f.path, x || undefined));
    } else if (sel.boolean) {
      return html`<label class="field check" data-field=${f.path.join('.')}>${field.label}<input type="checkbox" .checked=${v === true}
        @change=${(e: Event) => this.updateConfig(f.path, (e.target as HTMLInputElement).checked)} /></label>`;
    } else if (sel.number) {
      control = html`<input type="number" .value=${v == null ? '' : String(v)} @change=${(e: Event) => {
        const s = (e.target as HTMLInputElement).value; this.updateConfig(f.path, s === '' ? undefined : Number(s)); }} />`;
    } else if (sel.select) {
      control = html`<select .value=${String(v ?? '')} @change=${(e: Event) => this.updateConfig(f.path, (e.target as HTMLSelectElement).value)}>
        ${sel.select.options.map((o: { value: string; label: string }) => html`<option value=${o.value} ?selected=${o.value === v}>${o.label}</option>`)}</select>`;
    } else {
      const text = f.list && Array.isArray(v) ? v.join(', ') : String(v ?? '');
      control = html`<input .value=${text} @change=${(e: Event) => {
        const s = (e.target as HTMLInputElement).value;
        this.updateConfig(f.path, f.list ? s.split(',').map((x) => x.trim()).filter(Boolean) : s || undefined); }} />`;
    }
    return html`<label class="field" data-field=${f.path.join('.')}>${field.label}${control}</label>`;
  }

  private _entity(value: string, domain: string[], onPick: (v: string) => void) {
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .selector=${{ entity: { domain } }} .value=${value}
        @value-changed=${(e: CustomEvent) => onPick(e.detail.value ?? '')}></ha-selector>`;
    }
    return html`<input .value=${value} placeholder=${domain[0] + '.…'} @change=${(e: Event) => onPick((e.target as HTMLInputElement).value)} />`;
  }

  private _help(label: string, explanation?: TKey, compact = false) {
    if (!explanation) return nothing;
    return html`<details class="entity-help">
      <summary aria-label=${this._t('ed.helpAria', { label })}><span class="help-icon" aria-hidden="true">?</span>
        ${compact ? nothing : html`<span>${this._t('ed.help', { label })}</span>`}</summary>
      <p class="help-box">${this._t(explanation)}</p>
    </details>`;
  }

  private _fieldWithHelp(f: TabField) {
    const explanation = !f.field.selector.entity ? undefined
      : f.path[0] === 'entities' ? helpKey(String(f.path[1]))
        : helpKey(f.path.join('.')) ?? helpKey(f.field.name);
    const control = this._haForm ? this._sectionForm([f]) : this._plainField(f);
    return explanation ? html`<div class="form-with-help">${control}${this._help(this._field(f.field).label, explanation, true)}</div>` : control;
  }

  private _sections(sections: TabSection[]) {
    return sections.map((s) => {
      const circuit = s.title ? SECTION_CIRCUIT[s.title] : undefined;
      const n = circuit ? zonesOnCircuit(this._config, circuit) : 0;
      return html`
        ${s.title ? html`<h4><span>${s.titleKey ? this._t(s.titleKey) : s.title}</span>${circuit ? html`<span class="usage">${this._t(n === 1 ? 'ed.usedBy.one' : 'ed.usedBy.many', { n })}</span>` : nothing}</h4>` : nothing}
        ${s.fields.map((f) => this._fieldWithHelp(f))}`;
    });
  }

  private _selectTab(t: TabId): void {
    this._tab = t;
  }

  private _tabKey(e: KeyboardEvent): void {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const i = (TABS.indexOf(this._tab) + d + TABS.length) % TABS.length;
    this._selectTab(TABS[i]);
    this.updateComplete.then(() => (this.shadowRoot?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus());
  }

  private _tabBar() {
    return html`<div role="tablist" aria-label=${this._t('ed.tabs')} @keydown=${this._tabKey}>
      ${TABS.map((t) => html`<button role="tab" id="tab-${t}" aria-selected=${t === this._tab ? 'true' : 'false'}
        aria-controls="panel" tabindex=${t === this._tab ? 0 : -1} @click=${() => this._selectTab(t)}>${this._t(`ed.tab.${t}`)}</button>`)}
    </div>`;
  }

  // ---------- Zones ----------

  private _move(i: number, dir: -1 | 1): void {
    const n = zonesOf(this._config).length;
    const j = i + dir;
    if (j < 0 || j >= n) return;
    if (this._open === i) this._open = j; else if (this._open === j) this._open = i;
    this._commit(moveZone(this._config, i, dir));
  }

  private _remove(i: number): void {
    if (this._open === i) this._open = null; else if (this._open !== null && this._open > i) this._open--;
    this._commit(removeZone(this._config, i));
  }

  private _add(): void {
    const n = zonesOf(this._config).length;
    if (n >= MAX_ZONES) return;
    this._open = n;
    this._commit(addZone(this._config));
  }

  private _icon(type: ZoneType) {
    const ic = TYPE_ICONS[type];
    return customElements.get('ha-icon') ? html`<ha-icon .icon=${ic.mdi}></ha-icon>` : ic.glyph;
  }

  private _segment<T extends string>(options: readonly T[], labels: Record<T, string>, value: T, onPick: (v: T) => void) {
    return html`<div class="seg" role="group">${options.map((o) => html`<button type="button" aria-pressed=${o === value ? 'true' : 'false'}
      @click=${() => { if (o !== value) onPick(o); }}>${labels[o]}</button>`)}</div>`;
  }

  private _zoneCard(z: Raw, i: number, count: number) {
    const type = (ZONE_TYPES.includes(z.type) ? z.type : 'underfloor') as ZoneType;
    const circuit = (z.circuit ?? defaultCircuit(type)) as Circuit;
    const open = this._open === i;
    const toggle = () => { this._open = open ? null : i; };
    const stop = (fn: () => void) => (e: Event) => { e.stopPropagation(); fn(); };
    const control = String(z.control ?? '');
    const typeLabels = this._labels(ZONE_TYPES, 'ed.type.');
    // The header is a plain container: the expand toggle and the move/remove buttons are sibling <button>s, so none of
    // them is hidden inside another interactive element. Clicking the rest of the row also toggles (mouse convenience).
    return html`<div class="zone">
      <div class="zone-head" @click=${toggle}>
        <button type="button" class="zone-toggle" id="zone-toggle-${i}" aria-expanded=${open ? 'true' : 'false'}
          aria-controls=${open ? `zone-body-${i}` : nothing} @click=${stop(toggle)}>
          <span class="icon" aria-hidden="true">${this._icon(type)}</span>
          <span class="text"><span class="name">${z.name || this._t('common.zone', { n: i + 1 })}</span>
            <span class="sub">${typeLabels[type]} · ${this._t(this._config.template === 'direct' ? 'ed.sub.primary' : `ed.sub.${circuit}`)}</span></span>
          <span class="chev" aria-hidden="true">${open ? '▾' : '▸'}</span>
        </button>
        <span class="btns">
          <button type="button" title=${this._t('ed.moveUp')} aria-label=${this._t('ed.moveUp')} ?disabled=${i === 0} @click=${stop(() => this._move(i, -1))}>↑</button>
          <button type="button" title=${this._t('ed.moveDown')} aria-label=${this._t('ed.moveDown')} ?disabled=${i === count - 1} @click=${stop(() => this._move(i, 1))}>↓</button>
          <button type="button" title=${this._t('ed.remove')} aria-label=${this._t('ed.remove')} @click=${stop(() => this._remove(i))}>✕</button>
        </span>
      </div>
      ${open ? html`<div class="zone-body" id="zone-body-${i}" role="region" aria-labelledby="zone-toggle-${i}">
        <label class="field" data-zone-field="name">${this._t('ed.name')}<input .value=${String(z.name ?? '')}
          @change=${(e: Event) => this._commit(setZoneField(this._config, i, 'name', (e.target as HTMLInputElement).value))} /></label>
        <div class="field" data-zone-field="type">${this._t('ed.type')}
          ${this._segment(ZONE_TYPES, typeLabels, type, (t) => this._commit(setZoneType(this._config, i, t)))}</div>
        ${this._config.template === 'direct' ? nothing : html`<div class="field" data-zone-field="circuit">${this._t('ed.circuit')}
          ${this._segment(CIRCUITS, this._labels(CIRCUITS, 'ed.circuit.'), circuit, (v) => this._commit(setZoneField(this._config, i, 'circuit', v)))}</div>`}
        <div class="field" data-zone-field="control">${this._t('ed.control')}
          ${this._help(this._t('ed.zoneControl'), 'help.zone_control', true)}
          ${this._entity(control, zoneEntityDomains(type), (v) => this._commit(setZoneField(this._config, i, 'control', v)))}</div>
        ${type === 'fan_coil' ? html`<div class="field" data-zone-field="valve">${this._t('ed.valve')}
          ${this._help(this._t('ed.fanCoilValve'), 'help.zone_valve', true)}
          ${this._entity(String(z.valve ?? ''), ['switch', 'valve', 'binary_sensor', 'input_boolean'], (v) => this._commit(setZoneField(this._config, i, 'valve', v)))}</div>` : nothing}
        <div class="field" data-zone-field="temperature">${this._t('ed.roomTemp')}
          ${this._help(this._t('ed.roomTemp'), 'help.zone_temperature', true)}
          ${this._entity(String(z.temperature ?? ''), ['sensor', 'climate'], (v) => this._commit(setZoneField(this._config, i, 'temperature', v)))}
          ${control.startsWith('climate.') ? html`<p class="hint">${this._t('ed.fromThermostat')}</p>` : nothing}</div>
      </div>` : nothing}
    </div>`;
  }

  private _zonesTab() {
    const zones = zonesOf(this._config);
    return html`
      <p class="hint">${this._t('ed.zonesHint')}</p>
      ${zones.map((z, i) => this._zoneCard(z, i, zones.length))}
      <button class="add" ?disabled=${zones.length >= MAX_ZONES} @click=${() => this._add()}>${this._t('ed.addZone', { n: zones.length, max: MAX_ZONES })}</button>`;
  }

  private _statsTab() {
    const c = this._config;
    const stats: { entity: string; name?: string }[] = Array.isArray(c.statistics) ? c.statistics : [];
    return html`
      <p class="hint">${this._t('ed.statsHint', { max: MAX_STATISTICS })}</p>
      ${this._help(this._t('ed.statEntity'), 'help.statistic')}
      ${stats.map((s, i) => html`<div class="row stat">
        ${this._entity(s.entity ?? '', ['sensor', 'input_number'], (v) => this.updateConfig(['statistics', i, 'entity'], v))}
        <input .value=${s.name ?? ''} placeholder=${this._t('ed.statName')} @change=${(e: Event) => this.updateConfig(['statistics', i, 'name'], (e.target as HTMLInputElement).value || undefined)} />
        <button title=${this._t('ed.remove')} aria-label=${this._t('ed.remove')} @click=${() => this._commit(removeStat(this._config, i))}>✕</button></div>`)}
      <button class="add" ?disabled=${stats.length >= MAX_STATISTICS} @click=${() => this._commit(addStat(this._config))}>${this._t('ed.addStat')}</button>`;
  }

  /** Boiler and hybrid plants use Separated + four-port buffer: picking one in Buffered switches the layout. */
  private _pickSource(value: string) {
    if (this._config.template === 'buffered' && value !== 'heat_pump') {
      this._switched = true;
      // Buffered always has a cylinder; Separated keeps one only when dhw.enabled says so
      const dhw = { ...(this._config.dhw as object | undefined), enabled: true };
      this._commit({ ...this._config, template: 'separated', separator: 'buffer', source: value, dhw });
      return;
    }
    this.updateConfig(['source'], value);
  }

  /** Fuel-specific reading pickers the chosen fuel can't have (e.g. the hopper on an oil boiler) are left out. */
  private _boilerFields(): TabSection[] {
    let relevant: Set<string>;
    try {
      relevant = new Set(relevantRoles(validateConfig(this._config)));
    } catch {
      return BOILER_FIELDS;
    }
    return BOILER_FIELDS.map((s) => ({ ...s, fields: s.fields.filter((f) => f.path[0] !== 'entities' || relevant.has(String(f.path[1]))) }));
  }

  /** The period fuel-use pickers only on boiler and hybrid plants. */
  private _efficiencyFields(): TabSection[] {
    const boiler = this._config.template === 'separated' && (this._config.source === 'boiler' || this._config.source === 'hybrid');
    return boiler ? TAB_FIELDS.efficiency
      : TAB_FIELDS.efficiency.map((s) => ({ ...s, fields: s.fields.filter((f) => !(f.path[1] === 'periods' && f.path[3] === 'fuel')) }));
  }

  private _sourceFields() {
    const source = this._config.template === 'separated' ? this._config.source ?? 'heat_pump' : 'heat_pump';
    const fuel = BOILER_FUELS.includes(this._config.boiler?.fuel) ? this._config.boiler.fuel : 'gas';
    return html`<div class="field">${this._t('ed.source')}
      ${this._segment(HEAT_SOURCES, this._labels(HEAT_SOURCES, 'ed.source.'), source, (value) => this._pickSource(value))}
      ${this._switched && this._config.template === 'separated' ? html`<p class="hint switched">${this._t('ed.source.switched')}</p>` : nothing}
      ${source === 'boiler' ? html`<p class="hint">${this._t('ed.source.boilerHint')}</p>` : nothing}
      ${source === 'hybrid' ? html`<p class="hint">${this._t('ed.source.hybridHint')}</p>` : nothing}
    </div>
    ${source === 'heat_pump' ? nothing : html`<div class="field">${this._t('ed.fuel')}
      ${this._segment(BOILER_FUELS, this._labels(BOILER_FUELS, 'ed.fuel.'), fuel, (value) => this.updateConfig(['boiler', 'fuel'], value))}</div>
      ${this._sections(boilerCostFields(fuel))}
      ${this._sections(this._boilerFields())}`}`;
  }

  private _schematicEquipment() {
    return html`
      ${this._config.template === 'direct' ? html`<label class="field"><input type="checkbox" .checked=${this._config.inline_volumiser === true}
        @change=${(e: Event) => this.updateConfig(['inline_volumiser'], (e.target as HTMLInputElement).checked)} />
        ${this._t('ed.volumiser')}</label>` : html`<div class="field">${this._t('ed.separator')}
        ${this._segment(SEPARATORS, this._labels(SEPARATORS, 'sep.'),
          SEPARATORS.includes(this._config.separator) ? this._config.separator : 'buffer',
          (value) => this.updateConfig(['separator'], value))}</div>`}
      ${this._config.template === 'separated' && this._config.separator !== 'header'
        ? this._sections(TAB_FIELDS.tanks.slice(1)) : nothing}
      <label class="field"><input type="checkbox" .checked=${this._config.dhw?.enabled === true}
        @change=${(e: Event) => this.updateConfig(['dhw', 'enabled'], (e.target as HTMLInputElement).checked)} />
        ${this._t('ed.cylinder')}</label>
      ${this._config.dhw?.enabled === true ? this._sections(TAB_FIELDS.tanks.slice(0, 1)) : nothing}`;
  }

  /** Check tab: how each relevant sensor looks to the card right now. */
  private _checkTab() {
    let rows: CheckRow[] = [];
    try {
      if (this.hass) rows = checkSetup(this.hass, validateConfig(this._config), this._lang);
    } catch {
      rows = [];
    }
    return html`<p class="hint">${this._t('check.hint')}</p>
      ${rows.map((r) => html`<div class="check-row ${r.status}" data-role=${r.role}>
        <span>${this._t(`f.${r.role}` as TKey)}</span>
        <span class="chip">${this._t(`check.status.${r.status}`)}</span>
        ${r.entity ? html`<span class="entity">${r.entity}</span>` : nothing}
        ${r.status === 'ok' || r.status === 'not_set' ? nothing : html`<span class="detail">${r.detail}</span>`}
      </div>`)}
      ${this._sections(ALERT_FIELDS)}`;
  }

  private _quickSetup() {
    const entities = this._config.entities ?? {};
    const device = this.hass?.entities?.[entities.duty]?.device_id
      ?? this.hass?.entities?.[entities.flow_temp]?.device_id;
    const siblings = device ? Object.entries(this.hass?.entities ?? {})
      .filter(([, entry]) => entry.device_id === device) : [];
    const fields = [
      { role: 'duty', label: this._t('ed.quick.duty'), domains: ['sensor', 'select', 'input_select'],
        keys: ['operating_mode', 'operating_state', 'heat_pump_mode', 'duty'] },
      { role: 'flow_temp', label: this._t('ed.quick.flow'), domains: ['sensor'],
        keys: ['flow_temperature', 'leaving_water_temperature', 'supply_temperature', 'supply_water_temperature'] },
    ] as const;

    return html`<section class="quick-setup">
      <p class="hint">${this._t('ed.quick.hint')}</p>
      ${fields.map(({ role, label, domains, keys }) => {
        const value = typeof entities[role] === 'string' ? entities[role] : '';
        const candidates = value ? [] : siblings.filter(([id, entry]) => {
          const state = this.hass?.states[id];
          return state != null && keys.some((key) => key === entry.translation_key)
            && (role === 'flow_temp' ? state.attributes.device_class === 'temperature'
              : id.startsWith('select.') || state.attributes.device_class === 'enum');
        });
        const suggestion = candidates.length === 1 ? candidates[0][0] : undefined;
        const reading = this.hass?.states[value];
        const shown = reading && !['unknown', 'unavailable'].includes(reading.state)
          ? [reading.state, reading.attributes.unit_of_measurement].filter(Boolean).join(' ') : this._t('ed.quick.noReading');
        return html`<div class="field" data-quick-field=${role}>
          <div class="form-with-help">
            <div>${label}
              ${this._entity(value, [...domains], (next) => this.updateConfig(['entities', role], next || undefined))}
            </div>
            ${this._help(label, helpKey(role), true)}
          </div>
          ${value ? html`<p class="hint">${shown}</p>` : nothing}
          ${suggestion ? html`<button type="button" class="add"
            @click=${() => this.updateConfig(['entities', role], suggestion)}>
            ${this._t('ed.quick.use', { name: String(this.hass?.states[suggestion]?.attributes.friendly_name ?? suggestion) })}
          </button>` : nothing}
        </div>`;
      })}
    </section>`;
  }

  render() {
    const t = this._tab;
    const view = this._config.view === 'status' ? 'status' : 'plant';
    const tabs = html`
      ${this._tabBar()}
      <div id="panel" role="tabpanel" aria-labelledby="tab-${t}">
        ${t === 'check' ? this._checkTab() : t === 'zones' ? this._zonesTab() : t === 'stats' ? this._statsTab()
          : t === 'efficiency' ? html`<p class="hint">${this._t('ed.efficiencyHint')}</p>${this._sections(this._efficiencyFields())}`
          : (this._config.template === 'direct' || isSchematicTemplate(this._config.template)) && t === 'tanks' ? this._schematicEquipment()
          : this._config.template === 'heating_only' && t === 'tanks'
            ? this._sections(TAB_FIELDS.tanks.filter((s) => s.title !== 'Hot water cylinder'))
          : this._config.template === 'direct' && t === 'circuits'
            ? html`<p class="hint">${this._t('ed.directCircuitsHint')}</p>`
            : html`${t === 'heat_pump' && (this._config.template === 'separated' || this._config.template === 'buffered') ? this._sourceFields() : nothing}
              ${this._sections(TAB_FIELDS[t])}`}
      </div>`;
    if (this._showWizard) return this._wizard();
    const language = this._config.language === 'en' || this._config.language === 'el' ? this._config.language : 'auto';
    return html`
      ${this.hass?.entities ? html`<button type="button" class="rerun add" @click=${() => { this._wizardOpen = true; }}>
        ${this._t('wiz.rerun')}</button>` : nothing}
      <div class="field">${this._t('ed.display')}
        ${this._segment(['status', 'plant'] as const, this._labels(['status', 'plant'] as const, 'ed.view.'), view,
          (next) => this.updateConfig(['view'], next))}
      </div>
      <div class="field temperature-unit">${this._t('ed.temperatureUnit')}
        ${this._segment(['C', 'F'] as const, { C: '°C', F: '°F' }, this._config.temperature_unit === 'F' ? 'F' : 'C',
          (next) => this.updateConfig(['temperature_unit'], next))}
      </div>
      <label class="field language">${this._t('ed.language')}
        <select .value=${language} @change=${(e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          this.updateConfig(['language'], v === 'auto' ? undefined : v);
        }}>
          ${(['auto', 'en', 'el'] as const).map((o) => html`<option value=${o} ?selected=${o === language}
            lang=${o === 'el' ? 'el' : o === 'en' ? 'en' : nothing}>${this._t(`ed.language.${o}`)}</option>`)}
        </select>
      </label>
      <label class="field">
        <input type="checkbox" .checked=${this._config.overview === true}
          @change=${(event: Event) => this.updateConfig(['overview'], (event.currentTarget as HTMLInputElement).checked)}>
        ${this._t('ed.overview')}
      </label>
      ${view === 'plant' ? this._cameraField() : nothing}
      ${view === 'status'
        ? html`${this._quickSetup()}<details><summary>${this._t('ed.more')}</summary>${tabs}</details>`
        : tabs}`;
  }
}

if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, HeatPump3dCardEditor);
