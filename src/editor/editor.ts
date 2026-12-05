import { LitElement, html, css, nothing } from 'lit';
import type { HomeAssistant } from '../types';
import { MAX_STATISTICS, MAX_ZONES } from '../config';
import {
  addStat, addZone, getPath, moveZone, removeStat, removeZone, setPath, setZoneField, TAB_FIELDS, zoneEntityDomains, zonesOf,
  type Path,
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
        next = setPath(next, f.path, f.list ? String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean) : v === '' ? undefined : v);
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
    const zones = zonesOf(c);
    const stats: { entity: string; name?: string }[] = Array.isArray(c.statistics) ? c.statistics : [];
    // Task 9 replaces this with the tabbed UI; for now every section is shown in turn.
    const sections = [...TAB_FIELDS.heat_pump, ...TAB_FIELDS.tanks, ...TAB_FIELDS.circuits];
    return html`
      ${sections.map((s) => html`<h3>${s.title ?? 'Plant'}</h3>${this._haForm ? this._sectionForm(s.fields) : nothing}`)}

      <h3>Zones</h3>
      <p class="hint">Name, control entity (valve, switch or thermostat), and optionally the room temperature.</p>
      ${zones.map((z, i) => html`<div class="row">
        <input .value=${String(z.name ?? '')} @change=${(e: Event) => this._commit(setZoneField(c, i, 'name', (e.target as HTMLInputElement).value))} />
        ${this._entity(String(z.control ?? ''), zoneEntityDomains(z.type ?? 'underfloor'), (v) => this._commit(setZoneField(c, i, 'control', v)))}
        ${this._entity(String(z.temperature ?? ''), ['sensor', 'climate'], (v) => this._commit(setZoneField(c, i, 'temperature', v)))}
        <span class="btns">
          <button title="Move up" @click=${() => this._commit(moveZone(c, i, -1))}>↑</button>
          <button title="Move down" @click=${() => this._commit(moveZone(c, i, +1))}>↓</button>
          <button title="Remove" @click=${() => this._commit(removeZone(c, i))}>✕</button>
        </span></div>`)}
      <button ?disabled=${zones.length >= MAX_ZONES} @click=${() => this._commit(addZone(c))}>+ Add zone</button>

      <h3>Statistics on the floor</h3>
      <p class="hint">Up to ${MAX_STATISTICS} daily values, e.g. electricity today, heat produced today, space COP today.</p>
      ${stats.map((s, i) => html`<div class="row stat">
        ${this._entity(s.entity ?? '', ['sensor', 'input_number'], (v) => this.updateConfig(['statistics', i, 'entity'], v))}
        <input .value=${s.name ?? ''} placeholder="Name (optional)" @change=${(e: Event) => this.updateConfig(['statistics', i, 'name'], (e.target as HTMLInputElement).value || undefined)} />
        <button title="Remove" @click=${() => this._commit(removeStat(c, i))}>✕</button></div>`)}
      <button ?disabled=${stats.length >= MAX_STATISTICS} @click=${() => this._commit(addStat(c))}>+ Add statistic</button>
    `;
  }
}

if (!customElements.get('heat-pump-3d-card-editor')) customElements.define('heat-pump-3d-card-editor', HeatPump3dCardEditor);
