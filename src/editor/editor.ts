import { LitElement, html, css, nothing } from 'lit';
import type { HomeAssistant } from '../types';
import { EDITOR_TAG } from '../identity';
import { ENTITY_HELP, EXTRA_ENTITY_HELP } from './entity-help';
import {
  CIRCUITS, defaultCircuit, HEAT_SOURCES, isSchematicTemplate, MAX_STATISTICS, MAX_ZONES, SEPARATORS, SEPARATOR_LABELS,
  TEMPLATES, validateConfig, ZONE_TYPES, type Circuit, type RoleName, type ZoneType,
} from '../config';
import {
  addStat, addZone, BOILER_FIELDS, getPath, moveZone, removeStat, removeZone, setPath, setZoneField, setZoneType, TAB_FIELDS, TABS,
  zoneEntityDomains, zonesOf, zonesOnCircuit, type Path, type TabField, type TabId, type TabSection,
} from './schema';

type Raw = Record<string, any>;

const TAB_LABELS: Record<TabId, string> = {
  heat_pump: 'Heat pump', tanks: 'Tanks', circuits: 'Circuits', zones: 'Zones', stats: 'Floor stats', efficiency: 'Efficiency',
};
const TYPE_LABELS: Record<ZoneType, string> = { underfloor: 'Underfloor', radiator: 'Radiator', fan_coil: 'Fan coil' };
const TYPE_ICONS: Record<ZoneType, { mdi: string; glyph: string }> = {
  underfloor: { mdi: 'mdi:heating-coil', glyph: '≋' },
  radiator: { mdi: 'mdi:radiator', glyph: '▥' },
  fan_coil: { mdi: 'mdi:fan', glyph: '✣' },
};
const CIRCUIT_LABELS: Record<Circuit, string> = { mixed: 'Mixed', direct: 'Unmixed' };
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
  };
  hass?: HomeAssistant;
  private _config: Raw = {};
  /** Selected tab; kept while the dialog is open (HA re-sends the config after every change). */
  private _tab: TabId = 'heat_pump';
  /** Index of the expanded zone card, if any. */
  private _open: number | null = null;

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
    return html`<ha-form .hass=${this.hass} .data=${data} .schema=${fields.map((f) => f.field)}
      .computeLabel=${(s: { label: string }) => s.label} @value-changed=${onChange}></ha-form>`;
  }

  /** Plain-input fallback for one TAB_FIELDS field when ha-form is not available. */
  private _plainField(f: TabField) {
    const v = this._value(f);
    const sel = f.field.selector;
    let control;
    if (sel.entity) {
      control = this._entity(String(v ?? ''), sel.entity.domain, (x) => this.updateConfig(f.path, x || undefined));
    } else if (sel.boolean) {
      return html`<label class="field check" data-field=${f.path.join('.')}>${f.field.label}<input type="checkbox" .checked=${v === true}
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
    return html`<label class="field" data-field=${f.path.join('.')}>${f.field.label}${control}</label>`;
  }

  private _entity(value: string, domain: string[], onPick: (v: string) => void) {
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .selector=${{ entity: { domain } }} .value=${value}
        @value-changed=${(e: CustomEvent) => onPick(e.detail.value ?? '')}></ha-selector>`;
    }
    return html`<input .value=${value} placeholder=${domain[0] + '.…'} @change=${(e: Event) => onPick((e.target as HTMLInputElement).value)} />`;
  }

  private _help(label: string, explanation?: string, compact = false) {
    if (!explanation) return nothing;
    return html`<details class="entity-help">
      <summary aria-label=${'Help: ' + label}><span class="help-icon" aria-hidden="true">?</span>
        ${compact ? nothing : html`<span>${label} help</span>`}</summary>
      <p class="help-box">${explanation}</p>
    </details>`;
  }

  private _fieldWithHelp(f: TabField) {
    const explanation = !f.field.selector.entity ? undefined
      : f.path[0] === 'entities' ? ENTITY_HELP[f.path[1] as RoleName]
        : EXTRA_ENTITY_HELP[f.path.join('.')] ?? EXTRA_ENTITY_HELP[f.field.name];
    const control = this._haForm ? this._sectionForm([f]) : this._plainField(f);
    return explanation ? html`<div class="form-with-help">${control}${this._help(f.field.label, explanation, true)}</div>` : control;
  }

  private _sections(sections: TabSection[]) {
    return sections.map((s) => {
      const circuit = s.title ? SECTION_CIRCUIT[s.title] : undefined;
      const n = circuit ? zonesOnCircuit(this._config, circuit) : 0;
      return html`
        ${s.title ? html`<h4><span>${s.title}</span>${circuit ? html`<span class="usage">used by ${n} ${n === 1 ? 'zone' : 'zones'}</span>` : nothing}</h4>` : nothing}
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
    return html`<div role="tablist" aria-label="Card options" @keydown=${this._tabKey}>
      ${TABS.map((t) => html`<button role="tab" id="tab-${t}" aria-selected=${t === this._tab ? 'true' : 'false'}
        aria-controls="panel" tabindex=${t === this._tab ? 0 : -1} @click=${() => this._selectTab(t)}>${TAB_LABELS[t]}</button>`)}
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
    // The header is a plain container: the expand toggle and the move/remove buttons are sibling <button>s, so none of
    // them is hidden inside another interactive element. Clicking the rest of the row also toggles (mouse convenience).
    return html`<div class="zone">
      <div class="zone-head" @click=${toggle}>
        <button type="button" class="zone-toggle" id="zone-toggle-${i}" aria-expanded=${open ? 'true' : 'false'}
          aria-controls=${open ? `zone-body-${i}` : nothing} @click=${stop(toggle)}>
          <span class="icon" aria-hidden="true">${this._icon(type)}</span>
          <span class="text"><span class="name">${z.name || `Zone ${i + 1}`}</span>
            <span class="sub">${TYPE_LABELS[type]} · ${this._config.template === 'direct' ? 'Primary' : CIRCUIT_LABELS[circuit]} circuit</span></span>
          <span class="chev" aria-hidden="true">${open ? '▾' : '▸'}</span>
        </button>
        <span class="btns">
          <button type="button" title="Move up" aria-label="Move up" ?disabled=${i === 0} @click=${stop(() => this._move(i, -1))}>↑</button>
          <button type="button" title="Move down" aria-label="Move down" ?disabled=${i === count - 1} @click=${stop(() => this._move(i, 1))}>↓</button>
          <button type="button" title="Remove" aria-label="Remove" @click=${stop(() => this._remove(i))}>✕</button>
        </span>
      </div>
      ${open ? html`<div class="zone-body" id="zone-body-${i}" role="region" aria-labelledby="zone-toggle-${i}">
        <label class="field" data-zone-field="name">Name<input .value=${String(z.name ?? '')}
          @change=${(e: Event) => this._commit(setZoneField(this._config, i, 'name', (e.target as HTMLInputElement).value))} /></label>
        <div class="field" data-zone-field="type">Type
          ${this._segment(ZONE_TYPES, TYPE_LABELS, type, (t) => this._commit(setZoneType(this._config, i, t)))}</div>
        ${this._config.template === 'direct' ? nothing : html`<div class="field" data-zone-field="circuit">Circuit
          ${this._segment(CIRCUITS, CIRCUIT_LABELS, circuit, (v) => this._commit(setZoneField(this._config, i, 'circuit', v)))}</div>`}
        <div class="field" data-zone-field="control">Control (valve, switch or thermostat)
          ${this._help('Zone control', EXTRA_ENTITY_HELP.zone_control, true)}
          ${this._entity(control, zoneEntityDomains(type), (v) => this._commit(setZoneField(this._config, i, 'control', v)))}</div>
        ${type === 'fan_coil' ? html`<div class="field" data-zone-field="valve">Valve (optional)
          ${this._help('Fan coil valve', EXTRA_ENTITY_HELP.zone_valve, true)}
          ${this._entity(String(z.valve ?? ''), ['switch', 'valve', 'binary_sensor', 'input_boolean'], (v) => this._commit(setZoneField(this._config, i, 'valve', v)))}</div>` : nothing}
        <div class="field" data-zone-field="temperature">Room temperature
          ${this._help('Room temperature', EXTRA_ENTITY_HELP.zone_temperature, true)}
          ${this._entity(String(z.temperature ?? ''), ['sensor', 'climate'], (v) => this._commit(setZoneField(this._config, i, 'temperature', v)))}
          ${control.startsWith('climate.') ? html`<p class="hint">Optional — taken from the thermostat</p>` : nothing}</div>
      </div>` : nothing}
    </div>`;
  }

  private _zonesTab() {
    const zones = zonesOf(this._config);
    return html`
      <p class="hint">One card per underfloor loop, radiator or fan coil. Tap a card to edit it.</p>
      ${zones.map((z, i) => this._zoneCard(z, i, zones.length))}
      <button class="add" ?disabled=${zones.length >= MAX_ZONES} @click=${() => this._add()}>+ Add zone (${zones.length} of ${MAX_ZONES})</button>`;
  }

  private _statsTab() {
    const c = this._config;
    const stats: { entity: string; name?: string }[] = Array.isArray(c.statistics) ? c.statistics : [];
    return html`
      <p class="hint">Up to ${MAX_STATISTICS} daily values, e.g. electricity today, heat produced today, space COP today.</p>
      ${this._help('Statistic entity', EXTRA_ENTITY_HELP.statistic)}
      ${stats.map((s, i) => html`<div class="row stat">
        ${this._entity(s.entity ?? '', ['sensor', 'input_number'], (v) => this.updateConfig(['statistics', i, 'entity'], v))}
        <input .value=${s.name ?? ''} placeholder="Name (optional)" @change=${(e: Event) => this.updateConfig(['statistics', i, 'name'], (e.target as HTMLInputElement).value || undefined)} />
        <button title="Remove" aria-label="Remove" @click=${() => this._commit(removeStat(this._config, i))}>✕</button></div>`)}
      <button class="add" ?disabled=${stats.length >= MAX_STATISTICS} @click=${() => this._commit(addStat(this._config))}>+ Add statistic</button>`;
  }

  private _sourceFields() {
    const source = this._config.source ?? 'heat_pump';
    return html`<div class="field">Heat source
      ${this._segment(HEAT_SOURCES, { heat_pump: 'Heat pump', boiler: 'Boiler', hybrid: 'Parallel hybrid' }, source,
        (value) => this.updateConfig(['source'], value))}
      ${source === 'boiler' ? html`<p class="hint">The wall-hung boiler feeds the separator's source side. With a cylinder, the boiler diverter sends its flow to the cylinder or the separator.</p>` : nothing}
      ${source === 'hybrid' ? html`<p class="hint">The boiler feeds the space-heating loop alongside the heat pump. The optional cylinder is on the heat-pump branch.</p>` : nothing}
    </div>
    ${source === 'heat_pump' ? nothing : this._sections(BOILER_FIELDS)}`;
  }

  private _schematicEquipment() {
    return html`
      ${this._config.template === 'direct' ? html`<label class="field"><input type="checkbox" .checked=${this._config.inline_volumiser === true}
        @change=${(e: Event) => this.updateConfig(['inline_volumiser'], (e.target as HTMLInputElement).checked)} />
        Inline volumiser on the shared return</label>` : html`<div class="field">Hydraulic separator
        ${this._segment(SEPARATORS, SEPARATOR_LABELS,
          SEPARATORS.includes(this._config.separator) ? this._config.separator : 'buffer',
          (value) => this.updateConfig(['separator'], value))}</div>`}
      ${this._config.template === 'separated' && this._config.separator !== 'header'
        ? this._sections(TAB_FIELDS.tanks.slice(1)) : nothing}
      <label class="field"><input type="checkbox" .checked=${this._config.dhw?.enabled === true}
        @change=${(e: Event) => this.updateConfig(['dhw', 'enabled'], (e.target as HTMLInputElement).checked)} />
        Hot-water cylinder with a diverter valve</label>
      ${this._config.dhw?.enabled === true ? this._sections(TAB_FIELDS.tanks.slice(0, 1)) : nothing}`;
  }

  private _quickSetup() {
    const entities = this._config.entities ?? {};
    const device = this.hass?.entities?.[entities.duty]?.device_id
      ?? this.hass?.entities?.[entities.flow_temp]?.device_id;
    const siblings = device ? Object.entries(this.hass?.entities ?? {})
      .filter(([, entry]) => entry.device_id === device) : [];
    const fields = [
      { role: 'duty', label: 'Operating mode', domains: ['sensor', 'select', 'input_select'],
        keys: ['operating_mode', 'operating_state', 'heat_pump_mode', 'duty'] },
      { role: 'flow_temp', label: 'Supply water temperature', domains: ['sensor'],
        keys: ['flow_temperature', 'leaving_water_temperature', 'supply_temperature', 'supply_water_temperature'] },
    ] as const;

    return html`<section class="quick-setup">
      <p class="hint">Pick either reading to get started. Add the other when it’s available.</p>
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
          ? [reading.state, reading.attributes.unit_of_measurement].filter(Boolean).join(' ') : 'No reading';
        return html`<div class="field" data-quick-field=${role}>
          <div class="form-with-help">
            <div>${label}
              ${this._entity(value, [...domains], (next) => this.updateConfig(['entities', role], next || undefined))}
            </div>
            ${this._help(label, ENTITY_HELP[role], true)}
          </div>
          ${value ? html`<p class="hint">${shown}</p>` : nothing}
          ${suggestion ? html`<button type="button" class="add"
            @click=${() => this.updateConfig(['entities', role], suggestion)}>
            Use ${this.hass?.states[suggestion]?.attributes.friendly_name ?? suggestion}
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
        ${t === 'zones' ? this._zonesTab() : t === 'stats' ? this._statsTab()
          : t === 'efficiency' ? html`<p class="hint">Choose heat and electricity counters for the same period and equipment. Use the water formula only for a water loop with paired supply and return probes.</p>${this._sections(TAB_FIELDS.efficiency)}`
          : (this._config.template === 'direct' || isSchematicTemplate(this._config.template)) && t === 'tanks' ? this._schematicEquipment()
          : this._config.template === 'heating_only' && t === 'tanks'
            ? this._sections(TAB_FIELDS.tanks.filter((s) => s.title !== 'Hot water cylinder'))
          : this._config.template === 'direct' && t === 'circuits'
            ? html`<p class="hint">All emitters use the primary circuit. Map its pump in the Heat pump tab.</p>`
            : html`${t === 'heat_pump' && this._config.template === 'separated' ? this._sourceFields() : nothing}
              ${this._sections(TAB_FIELDS[t])}`}
      </div>`;
    return html`
      <div class="field">Display
        ${this._segment(['status', 'plant'] as const, { status: 'Simple status', plant: 'Plant layout' }, view,
          (next) => this.updateConfig(['view'], next))}
      </div>
      <label class="field">
        <input type="checkbox" .checked=${this._config.overview === true}
          @change=${(event: Event) => this.updateConfig(['overview'], (event.currentTarget as HTMLInputElement).checked)}>
        Show Overview and 24-hour history
      </label>
      ${view === 'status'
        ? html`${this._quickSetup()}<details><summary>Additional readings and 3D options</summary>${tabs}</details>`
        : tabs}`;
  }
}

if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, HeatPump3dCardEditor);
