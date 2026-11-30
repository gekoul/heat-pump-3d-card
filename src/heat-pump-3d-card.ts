import { LitElement, html, css } from 'lit';
import type { HomeAssistant } from './types';
import { validateConfig, type HeatPumpCardConfig } from './config';

export class HeatPump3dCard extends LitElement {
  private _config?: HeatPumpCardConfig;
  private _hass?: HomeAssistant;

  static styles = css`
    :host { display: block; }
  `;

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
  }

  set hass(h: HomeAssistant) {
    this._hass = h;
  }

  getCardSize(): number {
    return 8;
  }

  render() {
    return html`<ha-card></ha-card>`;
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
