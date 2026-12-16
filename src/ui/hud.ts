import { LitElement, html, css, nothing } from 'lit';
import { HUD_TAG } from '../identity';
import type { PlantState } from '../state/derive';
import { formatCop, formatHeat, heatKpi, formatPower, formatTemp, modeLabel } from './format';
import { formatNumber, t, type Lang, type TKey } from '../i18n';

/** Engineer-view row titles for the rule explanations. */
const REASON_LABEL: Record<string, TKey> = {
  compressor: 'eng.compressor', primary: 'eng.primary', diverter: 'eng.diverter', mode: 'eng.mode', secondary: 'eng.secondary',
};

/** Overlay: three headline numbers, the mode pill and (optionally) the engineer panel. */
export class Hp3dHud extends LitElement {
  static properties = { state: { attribute: false }, engineer: { type: Boolean }, parts: { attribute: false }, lang: { type: String, reflect: true } };
  state?: PlantState;
  /** Which tanks the plant has (from plantParts); unset means both, as on a Buffered plant. */
  parts?: { buffer: boolean; cylinder: boolean };
  engineer = false;
  lang: Lang = 'en';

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
    /* Medium cards: the card's buttons sit in the bottom-right corner; keep the engineer panel clear of them. */
    @container (max-width: 960px) {
      .eng { max-height: calc(100% - 150px); }
    }
    /* Narrow cards: smaller KPIs on one line; the mode pill drops below them (the card puts its buttons under the pill). */
    @container (max-width: 520px) {
      .top { left: 14px; top: 12px; gap: 16px; }
      .n { font-size: 24px; }
      .l { font-size: 9px; letter-spacing: 0.1em; margin-top: 5px; }
      .pill { right: auto; left: 14px; top: 64px; padding: 4px 10px 4px 8px; font-size: 11px; }
      .eng { top: 100px; max-height: calc(100% - 150px); }
    }
  `;

  render() {
    const s = this.state;
    if (!s) return nothing;
    const l = this.lang;
    const tr = (key: TKey, vars?: Record<string, string | number>) => t(l, key, vars);
    const heat = heatKpi(s.mode, s.kpi.heatKw, l);
    /** Minimum mode: only the numbers this setup can ever show. */
    const show = s.kpi.available ?? { heat: true, cop: true, power: true };
    const b = show.boiler;
    const temp = (v: number | null | undefined) => v == null ? '—' : html`${formatNumber(v, 1, l)}<small>°C</small>`;
    const running = s.boiler?.running;
    return html`
      ${b && (b.supply || b.ret || b.running) ? html`<div class="top">
        ${b.supply ? html`<div class="heat"><div class="n">${temp(s.boiler?.supply)}</div><div class="l">${tr('kpi.boilerSupply')}</div></div>` : nothing}
        ${b.ret ? html`<div><div class="n">${temp(s.boiler?.ret)}</div><div class="l">${tr('kpi.boilerReturn')}</div></div>` : nothing}
        ${b.running ? html`<div><div class="n">${running == null ? '—' : tr(running ? 'kpi.on' : 'kpi.off')}</div><div class="l">${tr('kpi.boiler')}</div></div>` : nothing}
      </div>` : nothing}
      ${show.heat || show.cop || show.power ? html`<div class="top">
        ${show.heat ? html`<div class="heat"><div class="n">${formatHeat(heat.kw, l)}${heat.kw === null ? nothing : html`<small>kW</small>`}</div><div class="l">${s.kpi.heatEstimated ? tr('kpi.estimated', { label: heat.label }) : heat.label}</div></div>` : nothing}
        ${show.cop ? html`<div><div class="n">${formatCop(s.kpi.cop, l)}</div><div class="l">${tr(s.kpi.cop !== null && s.kpi.copReported ? 'kpi.reportedCop' : 'kpi.heatingCop')}</div></div>` : nothing}
        ${show.power ? html`<div><div class="n">${formatPower(s.kpi.powerKw, l)}</div><div class="l">${tr('kpi.electricityIn')}</div></div>` : nothing}
      </div>` : nothing}
      <div class="pill ${s.mode}"><i></i>${modeLabel(s.mode, l)}</div>
      ${this.engineer ? html`<div class="eng">
        <div class="sec">${tr('eng.energy')}</div>
        <div class="row"><b>${tr('kpi.electricityIn')}</b><span>${formatPower(s.kpi.powerKw, l)} · ${s.reasons.power ?? ''}</span></div>
        <div class="row"><b>${tr('eng.heatOut')}</b><span>${s.kpi.heatKw === null ? '—' : `${formatNumber(s.kpi.heatKw, 2, l)} kW`} · ${s.reasons.heat ?? tr('eng.noSource')}</span></div>
        <div class="row"><b>COP</b><span>${formatCop(s.kpi.cop, l)} · ${s.reasons.cop ?? ''}</span></div>
        <div class="sec">${tr('eng.rules')}</div>
        ${Object.entries(s.reasons).filter(([k]) => !['power', 'heat', 'cop', 'direct'].includes(k) && !k.startsWith('zone:'))
          .map(([k, v]) => html`<div class="row"><b>${REASON_LABEL[k] ? tr(REASON_LABEL[k]) : k}</b><span>${v}</span></div>`)}
        <div class="row"><b>ΔT</b><span>${s.temps.flow !== null && s.temps.ret !== null ? `${formatNumber(s.temps.flow - s.temps.ret, 1, l)} K` : tr('common.noData')}</span></div>
        ${this.parts?.cylinder === false ? nothing : html`<div class="row"><b>${tr('eng.cylinderBottom')}</b><span>${formatTemp(s.temps.dhwBottom, l)}</span></div>`}
        ${this.parts?.buffer === false ? nothing : html`<div class="row"><b>${tr('eng.bufferBottom')}</b><span>${formatTemp(s.temps.bufBottom, l)}</span></div>`}
        ${s.reasons.direct !== undefined ? html`<div class="row"><b>${tr('eng.unmixed')}</b><span>${s.reasons.direct}</span></div>` : nothing}
        ${s.zones.map((z, i) => html`<div class="row"><b>${z.name}</b><span>${z.label} · ${s.reasons[`zone:${i}`] ?? ''}</span></div>`)}
      </div>` : nothing}
    `;
  }
}

if (!customElements.get(HUD_TAG)) customElements.define(HUD_TAG, Hp3dHud);
