import { LitElement, html, css, nothing } from 'lit';
import { HUD_TAG } from '../identity';
import type { PlantState } from '../state/derive';
import { formatCop, formatHeat, heatKpi, formatPower, formatTemp, MODE_LABEL } from './format';

/** Overlay: three headline numbers, the mode pill and (optionally) the engineer panel. */
export class Hp3dHud extends LitElement {
  static properties = { state: { attribute: false }, engineer: { type: Boolean }, parts: { attribute: false } };
  state?: PlantState;
  /** Which tanks the plant has (from plantParts); unset means both, as on a Buffered plant. */
  parts?: { buffer: boolean; cylinder: boolean };
  engineer = false;

  static styles = css`
    :host { position: absolute; inset: 0; pointer-events: none; color: #e9eef8;
      font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, system-ui, sans-serif)); }
    .top { position: absolute; left: 22px; top: 16px; display: flex; gap: 32px; }
    .n { font-weight: 200; font-size: clamp(26px, 4.2vw, 44px); letter-spacing: -0.02em; line-height: 1; }
    .n small { font-size: 0.4em; font-weight: 300; color: #9aa6bf; margin-left: 3px; }
    .heat .n { color: #ffb27a; }
    .l { font-size: 10.5px; letter-spacing: 0.16em; text-transform: uppercase; color: #7f8aa3; margin-top: 7px; }
    .pill { position: absolute; right: 20px; top: 18px; display: flex; align-items: center; gap: 9px; padding: 7px 14px 7px 11px;
      border-radius: 999px; background: rgba(16, 20, 32, 0.6); backdrop-filter: blur(10px); border: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12.5px; font-weight: 600; letter-spacing: 0.04em; }
    .pill i { width: 8px; height: 8px; border-radius: 50%; background: #ff8a3d; box-shadow: 0 0 10px #ff8a3d; }
    .pill.idle i, .pill.unknown i { background: #5d6678; box-shadow: none; }
    .pill.cooling i { background: #3fa9ff; box-shadow: 0 0 10px #3fa9ff; }
    .eng { position: absolute; right: 16px; top: 98px; max-height: calc(100% - 110px); overflow: auto; pointer-events: auto; width: min(320px, 42%); padding: 12px 14px; border-radius: 12px;
      background: rgba(10, 14, 24, 0.72); backdrop-filter: blur(10px); border: 1px solid rgba(255, 255, 255, 0.08);
      font: 11.5px/1.55 Consolas, ui-monospace, monospace; color: #b9c7e4; }
    .eng b { color: #8fb3ff; font-weight: 600; }
    .eng .row { display: flex; justify-content: space-between; gap: 10px; }
    .eng .sec { margin: 6px 0 2px; font: 600 9.5px system-ui, sans-serif; letter-spacing: 0.16em; text-transform: uppercase; color: #6f7c97; }
    .eng .sec:first-child { margin-top: 0; }
    /* Narrow cards: smaller KPIs on one line; the mode pill drops below them (the card puts its buttons under the pill). */
    @container (max-width: 520px) {
      .top { left: 14px; top: 12px; gap: 16px; }
      .n { font-size: 24px; }
      .l { font-size: 9px; letter-spacing: 0.1em; margin-top: 5px; }
      .pill { right: auto; left: 14px; top: 64px; padding: 4px 10px 4px 8px; font-size: 11px; }
      .eng { top: 140px; max-height: calc(100% - 150px); }
    }
  `;

  render() {
    const s = this.state;
    if (!s) return nothing;
    const heat = heatKpi(s.mode, s.kpi.heatKw);
    return html`
      <div class="top">
        <div class="heat"><div class="n">${formatHeat(heat.kw)}${heat.kw === null ? nothing : html`<small>kW</small>`}</div><div class="l">${s.kpi.heatEstimated ? 'Estimated ' : ''}${heat.label}</div></div>
        <div><div class="n">${formatCop(s.kpi.cop)}</div><div class="l">${s.kpi.cop !== null && s.kpi.copReported ? 'Reported COP' : 'Heating COP'}</div></div>
        <div><div class="n">${formatPower(s.kpi.powerKw)}</div><div class="l">Electricity in</div></div>
      </div>
      <div class="pill ${s.mode}"><i></i>${MODE_LABEL[s.mode] ?? s.mode}</div>
      ${this.engineer ? html`<div class="eng">
        <div class="sec">Energy</div>
        <div class="row"><b>Electricity in</b><span>${formatPower(s.kpi.powerKw)} · ${s.reasons.power ?? ''}</span></div>
        <div class="row"><b>Heat out</b><span>${s.kpi.heatKw === null ? '—' : `${s.kpi.heatKw.toFixed(2)} kW`} · ${s.reasons.heat ?? 'no source'}</span></div>
        <div class="row"><b>COP</b><span>${formatCop(s.kpi.cop)} · ${s.reasons.cop ?? ''}</span></div>
        <div class="sec">Rules</div>
        ${Object.entries(s.reasons).filter(([k]) => !['power', 'heat', 'cop', 'direct'].includes(k) && !k.startsWith('zone:'))
          .map(([k, v]) => html`<div class="row"><b>${k}</b><span>${v}</span></div>`)}
        <div class="row"><b>ΔT</b><span>${s.temps.flow !== null && s.temps.ret !== null ? `${(s.temps.flow - s.temps.ret).toFixed(1)} K` : 'no data'}</span></div>
        ${this.parts?.cylinder === false ? nothing : html`<div class="row"><b>cylinder bottom</b><span>${formatTemp(s.temps.dhwBottom)}</span></div>`}
        ${this.parts?.buffer === false ? nothing : html`<div class="row"><b>buffer bottom</b><span>${formatTemp(s.temps.bufBottom)}</span></div>`}
        ${s.reasons.direct !== undefined ? html`<div class="row"><b>unmixed circuit</b><span>${s.reasons.direct}</span></div>` : nothing}
        ${s.zones.map((z, i) => html`<div class="row"><b>${z.name}</b><span>${z.label} · ${s.reasons[`zone:${i}`] ?? ''}</span></div>`)}
      </div>` : nothing}
    `;
  }
}

if (!customElements.get(HUD_TAG)) customElements.define(HUD_TAG, Hp3dHud);
