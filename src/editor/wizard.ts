import { LitElement, css, html, nothing } from 'lit';
import { BOILER_FUELS, HEAT_SOURCES, TEMPLATES, validateConfig, ZONE_TYPES, MAX_ZONES, type BoilerFuel, type HeatSource, type RoleName,
  type TemplateId, type ZoneType } from '../config';
import { t, type Lang, type TKey } from '../i18n';
import { WIZARD_TAG } from '../identity';
import { applySetup } from '../presets/apply';
import { PRESETS } from '../presets';
import { detectPreset, proposeRoles } from '../presets/match';
import type { Preset } from '../presets/types';
import { relevantRoles } from '../state/check';
import type { HomeAssistant } from '../types';
import { layoutPicture } from './layout-pictures';
import { zonesOf } from './schema';

type Raw = Record<string, any>;
type RowStatus = 'found' | 'guessed' | 'missing';
interface Row { role: RoleName; value: string; status: RowStatus; source: 'preset' | 'guess' }

/** First-run setup: heat pump device → layout picture → zones → review. Emits `setup-apply` / `setup-skip`. */
export class SetupWizard extends LitElement {
  static properties = {
    hass: { attribute: false }, config: { attribute: false }, lang: {},
    _step: { state: true }, _device: { state: true }, _presetId: { state: true }, _template: { state: true },
    _source: { state: true }, _fuel: { state: true }, _switched: { state: true }, _dhw: { state: true }, _zones: { state: true }, _replace: { state: true }, _edits: { state: true },
  };
  hass?: HomeAssistant;
  config: Raw = {};
  lang: Lang = 'en';
  private _step = 0;
  private _device = '';
  /** '' = detect, 'generic' = no preset, else a preset id. */
  private _presetId = '';
  private _template: TemplateId = 'buffered';
  private _source: HeatSource = 'heat_pump';
  private _fuel: BoilerFuel = 'gas';
  /** Boiler or hybrid was picked on the Buffered layout, so the layout switched to Separated (shows a note). */
  private _switched = false;
  private _dhw = true;
  private _zones: ZoneType[] = [];
  private _replace = false;
  private _edits: Partial<Record<RoleName, string>> = {};
  private _seeded = false;

  static styles = css`
    :host { display: block; }
    h3 { margin: 4px 0 2px; font-size: 16px; }
    .step { color: var(--secondary-text-color); font-size: 12px; }
    .hint { color: var(--secondary-text-color); font-size: 12.5px; margin: 4px 0 8px; }
    .detected { margin: 8px 0; font-size: 13px; }
    select, input[type='text'] { width: 100%; padding: 6px; font: inherit; margin: 4px 0; }
    .layouts { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin: 8px 0; }
    button { cursor: pointer; background: none; border: 1px solid var(--divider-color, #444); color: var(--primary-text-color);
      border-radius: 8px; padding: 6px 10px; font: inherit; }
    button.layout { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px; font-size: 12.5px; text-align: center; }
    button.layout[aria-pressed='true'], .sources button[aria-pressed='true'] { border-color: var(--primary-color); color: var(--primary-color);
      background: rgba(3, 169, 244, 0.08); }
    .sources { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
    .zone { display: flex; gap: 8px; align-items: center; }
    .zone span { flex: none; min-width: 64px; font-size: 13px; }
    .row { border-bottom: 1px solid var(--divider-color, #444); padding: 6px 0; font-size: 13px; }
    .row .head { display: flex; justify-content: space-between; gap: 8px; }
    .row .badge { font-size: 11.5px; border-radius: 10px; padding: 0 8px; background: var(--secondary-background-color, #333); }
    .row.found .badge { color: var(--success-color, #43a047); }
    .row.guessed .badge { color: var(--warning-color, #ffa600); }
    .row.missing .badge { color: var(--secondary-text-color); }
    .mode { display: flex; flex-wrap: wrap; gap: 12px; margin: 8px 0; font-size: 13px; }
    .nav { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
    .nav .spacer { flex: 1; }
    button.primary { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
  `;

  private _t(key: TKey, vars?: Record<string, string | number>) { return t(this.lang, key, vars); }

  willUpdate(): void {
    if (this._seeded || !this.config) return;
    this._seeded = true;
    const c = this.config;
    this._template = TEMPLATES.includes(c.template) ? c.template : 'buffered';
    this._source = HEAT_SOURCES.includes(c.source) ? c.source : 'heat_pump';
    this._fuel = BOILER_FUELS.includes(c.boiler?.fuel) ? c.boiler.fuel : 'gas';
    this._dhw = c.dhw?.enabled ?? this._template === 'buffered';
    this._zones = zonesOf(c).map((z) => (ZONE_TYPES.includes(z.type) ? z.type : 'underfloor'));
  }

  private get _preset(): Preset | undefined {
    if (this._presetId === 'generic' || !this.hass) return undefined;
    if (this._presetId) return PRESETS.find((p) => p.id === this._presetId);
    return detectPreset(this.hass, this._device || undefined, PRESETS);
  }

  private _devices(): [string, string][] {
    const h = this.hass;
    if (!h) return [];
    const owners = new Set(Object.entries(h.entities ?? {})
      .filter(([id, e]) => e.device_id && id.startsWith('sensor.') && h.states[id]).map(([, e]) => e.device_id as string));
    return [...owners].map((id): [string, string] => {
      const d = h.devices?.[id];
      return [id, d?.name_by_user || d?.name || id];
    }).sort((a, b) => a[1].localeCompare(b[1]));
  }

  /** The config the wizard would write before sensors: decides which roles matter. */
  private _draft(): Raw {
    return applySetup(this.config, { proposals: [], template: this._template, source: this._template === 'separated' ? this._source : undefined,
      fuel: this._boilerFuel(), dhwEnabled: this._dhw, zones: this._zones.map((type) => ({ type })), replace: false });
  }

  /** The fuel to write: only when the plant has a boiler. */
  private _boilerFuel(): BoilerFuel | undefined {
    return this._template === 'separated' && this._source !== 'heat_pump' ? this._fuel : undefined;
  }

  /** Boiler and hybrid plants use Separated + four-port buffer: picking one on Buffered switches the layout. */
  private _pickSource(s: HeatSource) {
    this._source = s;
    if (this._template === 'buffered' && s !== 'heat_pump') {
      this._template = 'separated';
      this._switched = true;
    }
  }

  private _review(): { rows: Row[]; rules?: { diverter: { entity: string; dhw_when: string[] } } } {
    if (!this.hass) return { rows: [] };
    let roles: RoleName[] = [];
    try { roles = relevantRoles(validateConfig(this._draft())); } catch { roles = []; }
    const { proposals, rules } = proposeRoles(this.hass, this._device || undefined, this._preset, roles);
    const existing = (this.config.entities ?? {}) as Partial<Record<RoleName, string>>;
    const rows = roles.map((role): Row => {
      const p = proposals.find((x) => x.role === role);
      if (role in this._edits) {
        const value = this._edits[role] ?? '';
        return { role, value, status: value ? 'found' : 'missing', source: 'preset' };
      }
      if (!this._replace && existing[role]) return { role, value: existing[role]!, status: 'found', source: 'preset' };
      if (p) return { role, value: p.entity, status: p.source === 'preset' ? 'found' : 'guessed', source: p.source };
      return { role, value: existing[role] ?? '', status: existing[role] ? 'found' : 'missing', source: 'preset' };
    });
    return { rows, ...(rules ? { rules } : {}) };
  }

  private _apply() {
    const { rows, rules } = this._review();
    const preset = this._preset;
    let c = applySetup(this.config, { proposals: rows.filter((r) => r.value).map((r) => ({ role: r.role, entity: r.value, source: r.source })),
      replace: true });
    const cleared = rows.filter((r) => !r.value && r.role in this._edits).map((r) => r.role);
    if (cleared.length) {
      const entities = { ...(c.entities ?? {}) };
      for (const role of cleared) delete entities[role];
      c = { ...c, entities };
    }
    c = applySetup(c, {
      proposals: [], rules, dhwWhen: preset?.dhw_when, presetId: preset?.id, template: this._template,
      source: this._template === 'separated' ? this._source : undefined, fuel: this._boilerFuel(), dhwEnabled: this._dhw,
      zones: this._zones.map((type) => ({ type })), unitKind: preset?.unit, replace: this._replace,
    });
    this.dispatchEvent(new CustomEvent('setup-apply', { detail: { config: c } }));
  }

  private _entityPicker(role: RoleName, value: string) {
    const set = (v: string) => { this._edits = { ...this._edits, [role]: v }; };
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .selector=${{ entity: {} }} .value=${value}
        @value-changed=${(e: CustomEvent) => set(e.detail.value ?? '')}></ha-selector>`;
    }
    return html`<input type="text" .value=${value} @change=${(e: Event) => set((e.target as HTMLInputElement).value.trim())}>`;
  }

  private _deviceStep() {
    const preset = this._preset;
    const picker = customElements.get('ha-selector')
      ? html`<ha-selector .hass=${this.hass} .selector=${{ device: {} }} .value=${this._device}
          @value-changed=${(e: CustomEvent) => { this._device = e.detail.value ?? ''; this._edits = {}; }}></ha-selector>`
      : html`<select class="device" @change=${(e: Event) => { this._device = (e.target as HTMLSelectElement).value; this._edits = {}; }}>
          <option value="" ?selected=${!this._device}>${this._t('wiz.device.none')}</option>
          ${this._devices().map(([id, name]) => html`<option value=${id} ?selected=${id === this._device}>${name}</option>`)}
        </select>`;
    return html`<h3>${this._t('wiz.device.title')}</h3><p class="hint">${this._t('wiz.device.hint')}</p>${picker}
      <p class="detected">${preset ? this._t('wiz.detected', { name: preset.name }) : this._t('wiz.noPreset')}</p>
      ${preset?.disabledHint ? html`<p class="hint">${this._t('wiz.disabledHint')}</p>` : nothing}
      <label class="hint">${this._t('wiz.preset')}
        <select class="preset" @change=${(e: Event) => { this._presetId = (e.target as HTMLSelectElement).value; this._edits = {}; }}>
          <option value="" ?selected=${!this._presetId}>${this._t('wiz.preset.auto')}</option>
          ${PRESETS.map((p) => html`<option value=${p.id} ?selected=${p.id === this._presetId}>${p.name}</option>`)}
          <option value="generic" ?selected=${this._presetId === 'generic'}>${this._t('wiz.preset.generic')}</option>
        </select></label>`;
  }

  private _systemStep() {
    return html`<h3>${this._t('wiz.system.title')}</h3>
      <div class="layouts">${TEMPLATES.map((tpl) => html`<button type="button" class="layout" data-template=${tpl}
        aria-pressed=${tpl === this._template ? 'true' : 'false'}
        @click=${() => { this._template = tpl; if (tpl === 'buffered') this._dhw = true; }}>
        ${layoutPicture(tpl)}<span>${this._t(`wiz.layout.${tpl}`)}</span></button>`)}</div>
      ${this._template === 'separated' || this._template === 'buffered' ? html`<div class="hint">${this._t('wiz.source')}</div><div class="sources">
        ${HEAT_SOURCES.map((s) => html`<button type="button" aria-pressed=${s === (this._template === 'separated' ? this._source : 'heat_pump') ? 'true' : 'false'}
          @click=${() => this._pickSource(s)}>${this._t(`ed.source.${s}`)}</button>`)}</div>` : nothing}
      ${this._switched && this._template === 'separated' ? html`<p class="hint switched">${this._t('ed.source.switched')}</p>` : nothing}
      ${this._boilerFuel() ? html`<div class="hint">${this._t('wiz.fuel')}</div><div class="sources fuels">
        ${BOILER_FUELS.map((f) => html`<button type="button" aria-pressed=${f === this._fuel ? 'true' : 'false'}
          @click=${() => { this._fuel = f; }}>${this._t(`ed.fuel.${f}`)}</button>`)}</div>` : nothing}
      ${this._template === 'buffered' ? nothing : html`<label class="mode"><input type="checkbox" .checked=${this._dhw}
        @change=${(e: Event) => { this._dhw = (e.target as HTMLInputElement).checked; }}>${this._t('wiz.dhw')}</label>`}`;
  }

  private _zonesStep() {
    return html`<h3>${this._t('wiz.zones.title')}</h3><p class="hint">${this._t('wiz.zones.hint')}</p>
      <select class="zone-count" @change=${(e: Event) => {
        const n = Number((e.target as HTMLSelectElement).value);
        this._zones = Array.from({ length: n }, (_, i) => this._zones[i] ?? 'underfloor');
      }}>${Array.from({ length: MAX_ZONES + 1 }, (_, n) => html`<option value=${n} ?selected=${n === this._zones.length}>${n}</option>`)}</select>
      ${this._zones.map((type, i) => html`<div class="zone"><span>${this._t('wiz.zone', { n: i + 1 })}</span>
        <select class="zone-type" @change=${(e: Event) => {
          const next = [...this._zones]; next[i] = (e.target as HTMLSelectElement).value as ZoneType; this._zones = next;
        }}>${ZONE_TYPES.map((zt) => html`<option value=${zt} ?selected=${zt === type}>${this._t(`ed.type.${zt}`)}</option>`)}</select></div>`)}`;
  }

  private _reviewStep() {
    const { rows, rules } = this._review();
    return html`<h3>${this._t('wiz.review.title')}</h3><p class="hint">${this._t('wiz.review.hint')}</p>
      ${rows.map((r) => html`<div class="row ${r.status}" data-role=${r.role}>
        <div class="head"><span>${this._t(`f.${r.role}` as TKey)}</span><span class="badge">${this._t(`wiz.${r.status}`)}</span></div>
        ${this._entityPicker(r.role, r.value)}</div>`)}
      ${rules ? html`<p class="hint">${this._t('wiz.valveRule', { entity: rules.diverter.entity })}</p>` : nothing}
      <div class="mode">
        <label><input type="radio" name="mode" .checked=${!this._replace} @change=${() => { this._replace = false; }}>${this._t('wiz.fillEmpty')}</label>
        <label><input type="radio" name="mode" .checked=${this._replace} @change=${() => { this._replace = true; }}>${this._t('wiz.replaceAll')}</label>
      </div>`;
  }

  render() {
    const steps = [() => this._deviceStep(), () => this._systemStep(), () => this._zonesStep(), () => this._reviewStep()];
    const last = this._step === steps.length - 1;
    return html`<div class="step">${this._t('wiz.title')} · ${this._t('wiz.step', { n: this._step + 1 })}</div>
      ${steps[this._step]()}
      <div class="nav">
        <button type="button" class="skip" @click=${() => this.dispatchEvent(new CustomEvent('setup-skip'))}>${this._t('wiz.skip')}</button>
        <span class="spacer"></span>
        ${this._step > 0 ? html`<button type="button" class="back" @click=${() => { this._step--; }}>${this._t('wiz.back')}</button>` : nothing}
        ${last ? html`<button type="button" class="apply primary" @click=${() => this._apply()}>${this._t('wiz.apply')}</button>`
          : html`<button type="button" class="next primary" @click=${() => { this._step++; }}>${this._t('wiz.next')}</button>`}
      </div>`;
  }
}

if (!customElements.get(WIZARD_TAG)) customElements.define(WIZARD_TAG, SetupWizard);
