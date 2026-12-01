import { LitElement, html, css, nothing } from 'lit';
import type { HomeAssistant } from '../types';
import { MAX_STATISTICS, MAX_UNDERFLOOR } from '../config';
import {
  addStat, addZone, getPath, moveZone, PLANT_FIELDS, removeStat, removeZone, RULE_FIELDS, sensorSchema, setPath, type Path,
} from './schema';

type Raw = Record<string, any>;

/** Visual editor for the Heat Pump 3D Card. Edits the raw config so YAML-only keys survive. */
export class HeatPump3dCardEditor extends LitElement {
  static properties = { hass: { attribute: false }, _config: { state: true } };
  hass?: HomeAssistant;
  private _config: Raw = {};

  static styles = css`
    :host { display: block; }
    h3 { margin: 18px 0 6px; font-size: 14px; font-weight: 600; }
    .hint { color: var(--secondary-text-color); font-size: 12.5px; margin: 0 0 8px; }
    .row { display: grid; grid-template-columns: 1fr 1fr 1fr auto; gap: 8px; align-items: center; margin: 6px 0; }
    .row.stat { grid-template-columns: 1.4fr 1fr auto; }
    .btns { display: flex; gap: 2px; }
    button { cursor: pointer; background: none; border: 1px solid var(--divider-color, #444); color: var(--primary-text-color);
      border-radius: 6px; padding: 4px 8px; font: inherit; }
    input { width: 100%; box-sizing: border-box; padding: 6px; font: inherit; }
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

  private _sectionForm(fields: { field: { name: string; label: string; selector: Raw }; path: Path; list?: boolean }[]) {
    const data: Raw = {};
    for (const f of fields) {
      const v = getPath(this._config, f.path);
      data[f.field.name] = f.list && Array.isArray(v) ? v.join(', ') : v;
    }
    const onChange = (e: CustomEvent) => {
      let next = this._config;
      for (const f of fields) {
        const v = e.detail.value[f.field.name];
        if (v === data[f.field.name]) continue;
        next = setPath(next, f.path, f.list ? String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean) : v);
      }
      this._commit(next);
    };
    return html`<ha-form .hass=${this.hass} .data=${data} .schema=${fields.map((f) => f.field)}
      .computeLabel=${(s: { label: string }) => s.label} @value-changed=${onChange}></ha-form>`;
  }

  private _entity(value: string, domain: string[], onPick: (v: string) => void) {
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .selector=${{ entity: { domain } }} .value=${value}
        @value-changed=${(e: CustomEvent) => onPick(e.detail.value ?? '')}></ha-selector>`;
    }
    return html`<input .value=${value} placeholder=${domain[0] + '.…'} @change=${(e: Event) => onPick((e.target as HTMLInputElement).value)} />`;
  }

  render() {
    const c = this._config;
    const names: string[] = Array.isArray(c.emitters?.underfloor) ? c.emitters.underfloor : [];
    const stats: { entity: string; name?: string }[] = Array.isArray(c.statistics) ? c.statistics : [];
    const roles = sensorSchema();
    return html`
      <h3>Plant</h3>
      ${this._haForm ? this._sectionForm(PLANT_FIELDS) : nothing}

      <h3>Sensors</h3>
      <p class="hint">Pick the entity for each role you have. Anything left empty shows as "no data" — the card never guesses.</p>
      ${this._haForm
        ? html`<ha-form .hass=${this.hass} .data=${c.entities ?? {}} .schema=${roles} .computeLabel=${(s: { label: string }) => s.label}
            @value-changed=${(e: CustomEvent) => {
              let next = c;
              for (const r of roles) next = setPath(next, ['entities', r.name], e.detail.value[r.name] || undefined);
              this._commit(next);
            }}></ha-form>`
        : roles.map((r) => html`<div>${r.label}${this._entity(String(c.entities?.[r.name] ?? ''), r.selector.entity.domain, (v) => this.updateConfig(['entities', r.name], v || undefined))}</div>`)}

      <h3>Underfloor zones</h3>
      <p class="hint">Name, valve entity (open/closed), and optionally the floor's thermostat or temperature sensor.</p>
      ${names.map((n, i) => html`<div class="row">
        <input .value=${n} @change=${(e: Event) => this.updateConfig(['emitters', 'underfloor', i], (e.target as HTMLInputElement).value)} />
        ${this._entity(String(c.entities?.zones?.[i] ?? ''), ['binary_sensor', 'switch', 'sensor', 'valve'], (v) => this.updateConfig(['entities', 'zones', i], v))}
        ${this._entity(String(c.entities?.zone_temps?.[i] ?? ''), ['sensor', 'climate'], (v) => this.updateConfig(['entities', 'zone_temps', i], v))}
        <span class="btns">
          <button title="Move up" @click=${() => this._commit(moveZone(c, i, -1))}>↑</button>
          <button title="Move down" @click=${() => this._commit(moveZone(c, i, +1))}>↓</button>
          <button title="Remove" @click=${() => this._commit(removeZone(c, i))}>✕</button>
        </span></div>`)}
      <button ?disabled=${names.length >= MAX_UNDERFLOOR} @click=${() => this._commit(addZone(c))}>+ Add zone</button>

      <h3>Statistics on the floor</h3>
      <p class="hint">Up to ${MAX_STATISTICS} daily values, e.g. electricity today, heat produced today, space COP today.</p>
      ${stats.map((s, i) => html`<div class="row stat">
        ${this._entity(s.entity ?? '', ['sensor', 'input_number'], (v) => this.updateConfig(['statistics', i, 'entity'], v))}
        <input .value=${s.name ?? ''} placeholder="Name (optional)" @change=${(e: Event) => this.updateConfig(['statistics', i, 'name'], (e.target as HTMLInputElement).value || undefined)} />
        <button title="Remove" @click=${() => this._commit(removeStat(c, i))}>✕</button></div>`)}
      <button ?disabled=${stats.length >= MAX_STATISTICS} @click=${() => this._commit(addStat(c))}>+ Add statistic</button>

      <h3>Rules</h3>
      ${this._haForm ? this._sectionForm(RULE_FIELDS) : nothing}
    `;
  }
}

if (!customElements.get('heat-pump-3d-card-editor')) customElements.define('heat-pump-3d-card-editor', HeatPump3dCardEditor);
