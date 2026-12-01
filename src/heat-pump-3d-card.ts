import { LitElement, html, css, nothing } from 'lit';
import type { HomeAssistant } from './types';
import { validateConfig, type HeatPumpCardConfig } from './config';
import { deriveState } from './state/derive';
import { createEngine, type Engine } from './scene/engine';

export class HeatPump3dCard extends LitElement {
  static properties = { _error: { state: true } };

  private _config?: HeatPumpCardConfig;
  private _hass?: HomeAssistant;
  private _engine?: Engine;
  private _mounting = false;
  /** Bumped on every disconnect so a mount that resolves late knows it is stale. */
  private _gen = 0;
  private _error?: string;

  static styles = css`
    :host { display: block; }
    ha-card { overflow: hidden; background: #070a12; }
    .stage { position: relative; width: 100%; aspect-ratio: 16 / 9; min-height: 280px; }
    .error { padding: 16px; color: #ffb39f; font: 14px/1.5 var(--paper-font-body1_-_font-family, system-ui, sans-serif); }
  `;

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
    if (this._engine) {            // a new config means a new scene
      this._engine.dispose();
      this._engine = undefined;
      this._gen++;
      this._mounting = false;
      this.updateComplete.then(() => this._maybeMount());
    }
  }

  set hass(h: HomeAssistant) {
    this._hass = h;
    if (this._engine && this._config) this._engine.apply(deriveState(this._config, h));
  }

  getCardSize(): number {
    return 8;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.updateComplete.then(() => this._maybeMount());
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._gen++;
    this._mounting = false;
    this._engine?.dispose();
    this._engine = undefined;
  }

  protected updated(): void {
    this._maybeMount();
  }

  private async _maybeMount(): Promise<void> {
    if (this._engine || this._mounting || this._error || !this.isConnected || !this._config) return;
    const host = this.renderRoot.querySelector<HTMLElement>('.stage');
    if (!host) return;
    this._mounting = true;
    const gen = this._gen;
    try {
      const engine = await createEngine(host, this._config);
      if (gen !== this._gen || !this.isConnected) {
        engine.dispose();
        return;
      }
      this._engine = engine;
      engine.onPick((role) => this._onPick(role));
      if (this._hass) engine.apply(deriveState(this._config, this._hass));
    } catch (e) {
      if (gen === this._gen) this._error = (e as Error)?.message ?? String(e);
    } finally {
      if (gen === this._gen) this._mounting = false;
    }
  }

  /** Overridden in Task 9 (tap a component → HA history popup). */
  protected _onPick(_role: string): void {}

  render() {
    return html`<ha-card>
      ${this._error ? html`<div class="error">Heat Pump 3D Card could not load: ${this._error}</div>` : nothing}
      <div class="stage" ?hidden=${!!this._error}></div>
    </ha-card>`;
  }
}

if (!customElements.get('heat-pump-3d-card')) {
  customElements.define('heat-pump-3d-card', HeatPump3dCard);
}

declare global {
  interface Window { customCards?: Array<{ type: string; name: string; description: string }>; }
}
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'heat-pump-3d-card')) {
  window.customCards.push({
    type: 'heat-pump-3d-card',
    name: 'Heat Pump 3D Card',
    description: 'Live 3D view of a heat-pump plant room',
  });
}
