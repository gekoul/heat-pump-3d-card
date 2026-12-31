import type { TemperatureUnit } from '../config';
import { LitElement, html, css, nothing } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { HINT_TAG, HUD_TAG } from '../identity';
import type { PlainStatus } from '../state/plain-status';
import type { HintTopic } from './hint';
import './hint';

const hintTag = unsafeStatic(HINT_TAG);
import type { PlantState } from '../state/derive';
import { displayTemp, formatDelta, formatCop, formatHeat, heatKpi, formatPower, formatTemp, modeLabel } from './format';
import { formatNumber, t, type Lang, type TKey } from '../i18n';

/** Engineer-view row titles for the rule explanations. */
const REASON_LABEL: Record<string, TKey> = {
  compressor: 'eng.compressor', primary: 'eng.primary', diverter: 'eng.diverter', mode: 'eng.mode', secondary: 'eng.secondary',
};

/** Overlay: three headline numbers, the mode pill and (optionally) the engineer panel. */
export class Hp3dHud extends LitElement {
  static properties = { state: { attribute: false }, status: { attribute: false }, engineer: { type: Boolean }, parts: { attribute: false },
    temperatureUnit: { attribute: false },
    boilerRows: { attribute: false }, lang: { type: String, reflect: true }, light: { type: Boolean, reflect: true },
    only: { type: String, reflect: true } };
  state?: PlantState;
  /** The plain one-line sentence (plainStatus); a shorter variant shows on narrow cards. */
  status?: PlainStatus;
  /** Which tanks the plant has (from plantParts); unset means both, as on a Buffered plant. */
  parts?: { buffer: boolean; cylinder: boolean };
  /** The boiler's mapped fuel readings and fuel use (boilerRows); none on a heat-pump plant. */
  boilerRows?: { title: string; value: string }[];
  engineer = false;
  /** On the 2D view's light background. */
  light = false;
  /** The 2D view shows the headline over the drawing and the engineer panel below it; unset shows both together. */
  only?: 'head' | 'engineer';
  lang: Lang = 'en';
  temperatureUnit: TemperatureUnit = 'C';

  static styles = css`
    :host { position: absolute; inset: 0; z-index: 1; pointer-events: none; color: #e9eef8;
      font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, system-ui, sans-serif)); }
    :host([only='engineer']) { position: static; display: block; }
    :host([only='engineer']) .eng { position: static; box-sizing: border-box; width: auto; max-height: none; margin-top: 12px; }
    :host([light]) { color: #1b2230; --hint: #56627a; --hint-strong: #1b2230; }
    :host([light]) :is(.l, .n small, .say) { color: #3c475c; text-shadow: none; }
    :host([light]) .heat .n { color: #b8420f; }
    :host([light]) .say.tone-warn { color: #8a4b00; }
    :host([light]) :is(.pill, .eng) { background: rgba(255, 255, 255, 0.92); border-color: #c6cedb; }
    :host([light]) .eng { color: #333f55; }
    :host([light]) .eng b { color: #1c4fa8; }
    :host([light]) .eng .sec { color: #5a667c; }
    .top { position: absolute; left: 22px; top: 16px; display: flex; gap: 32px; }
    .n { font-weight: 400; font-size: clamp(26px, 4.2vw, 44px); letter-spacing: -0.02em; line-height: 1; }
    .n small { font-size: 0.4em; font-weight: 400; color: #dfe6f5; margin-left: 3px; }
    .heat .n { color: #ffb27a; }
    .l { font-size: 10.5px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: #dfe6f5; margin-top: 7px; }
    .pill { position: absolute; right: 20px; top: 18px; display: flex; align-items: center; gap: 9px; padding: 7px 14px 7px 11px;
      border-radius: 999px; background: rgba(16, 20, 32, 0.6); backdrop-filter: blur(10px); border: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12.5px; font-weight: 600; letter-spacing: 0.04em; }
    .pill i, .say i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #ff8a3d; box-shadow: 0 0 10px #ff8a3d; }
    .idle i, .unknown i { background: #5d6678; box-shadow: none; }
    .cooling i { background: #3fa9ff; box-shadow: 0 0 10px #3fa9ff; }
    .pill { pointer-events: auto; }
    .say { position: absolute; left: 22px; top: 16px; margin: 0; max-width: calc(100% - 240px); font-size: 13.5px; line-height: 1.35;
      color: #e9eef8; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.6); }
    .say.below { top: 82px; }
    .say.tone-warn { color: #ffcf8a; }
    .say .short, .say i, .say .up { display: none; }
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
    /* Half a tablet and narrower: the sentence takes over the pill's dot and hint, bottom left beside the card's buttons. */
    @container (max-width: 760px) {
      .pill.said { display: none; }
      .say, .say.below { left: 14px; top: auto; bottom: 8px; max-width: calc(100% - 337px); box-sizing: border-box; display: flex;
        align-items: center; gap: 8px; padding: 5px 12px 5px 10px; border-radius: 14px; font-size: 13px; font-weight: 600;
        background: rgba(16, 20, 32, 0.8); border: 1px solid rgba(255, 255, 255, 0.14); }
      :host([light]) .say { background: rgba(255, 255, 255, 0.94); border-color: #c6cedb; }
      .say .long { display: none; }
      .say .short { display: inline; }
      .say i, .say .up { display: inline-block; }
    }
    /* Narrow cards: smaller KPIs on one line; without a sentence the mode pill drops below them. */
    @container (max-width: 520px) {
      .top { left: 14px; top: 12px; gap: 16px; }
      .n { font-size: 24px; }
      .l { font-size: 9px; letter-spacing: 0.1em; margin-top: 5px; }
      .pill { right: auto; left: 14px; top: 64px; padding: 4px 10px 4px 8px; font-size: 11px; }
      .eng { top: 64px; max-height: calc(100% - 140px); }
      .say, .say.below { max-width: calc(100% - 306px); padding: 3px 10px 3px 8px; font-size: 12px; }
    }
    /* Phones: no room beside the buttons, so the sentence sits above them. */
    @container (max-width: 460px) {
      .eng { max-height: calc(100% - 172px); }
      .say, .say.below { bottom: 42px; max-width: calc(100% - 28px); }
    }
  `;

  /** ⓘ beside a label; `end` opens the explanation leftwards (near the card's right edge), `up` above (near its bottom). */
  private _hint(topic: HintTopic, place: '' | 'end' | 'up' = '') {
    return staticHtml`<${hintTag} class=${place} .topic=${topic} .lang=${this.lang}></${hintTag}>`;
  }

  render() {
    const s = this.state;
    if (!s) return nothing;
    const l = this.lang;
    const tr = (key: TKey, vars?: Record<string, string | number>) => t(l, key, vars);
    const heat = heatKpi(s.mode, s.kpi.heatKw, l);
    /** Minimum mode: only the numbers this setup can ever show. */
    const show = s.kpi.available ?? { heat: true, cop: true, power: true };
    const b = show.boiler;
    const temp = (v: number | null | undefined) => v == null ? '—' : html`${formatNumber(displayTemp(v, this.temperatureUnit), 1, l)}<small>°${this.temperatureUnit}</small>`;
    const running = s.boiler?.running;
    const head = this.only !== 'engineer';
    return html`${head ? html`
      ${b && (b.supply || b.ret || b.running) ? html`<div class="top">
        ${b.supply ? html`<div class="heat"><div class="n">${temp(s.boiler?.supply)}</div><div class="l">${tr('kpi.boilerSupply')}</div></div>` : nothing}
        ${b.ret ? html`<div><div class="n">${temp(s.boiler?.ret)}</div><div class="l">${tr('kpi.boilerReturn')}</div></div>` : nothing}
        ${b.running ? html`<div><div class="n">${running == null ? '—' : tr(running ? 'kpi.on' : 'kpi.off')}</div><div class="l">${tr('kpi.boiler')}</div></div>` : nothing}
      </div>` : nothing}
      ${show.heat || show.cop || show.power ? html`<div class="top">
        ${show.heat ? html`<div class="heat"><div class="n">${formatHeat(heat.kw, l)}${heat.kw === null ? nothing : html`<small>kW</small>`}</div><div class="l">${s.kpi.heatEstimated ? tr('kpi.estimated', { label: heat.label }) : heat.label}</div></div>` : nothing}
        ${show.cop ? html`<div><div class="n">${formatCop(s.kpi.cop, l)}</div><div class="l">${tr(s.kpi.cop !== null && s.kpi.copReported ? 'kpi.reportedCop' : 'kpi.heatingCop')}${this._hint('cop')}</div></div>` : nothing}
        ${show.power ? html`<div><div class="n">${formatPower(s.kpi.powerKw, l)}</div><div class="l">${tr('kpi.electricityIn')}</div></div>` : nothing}
      </div>` : nothing}
      ${this.status ? html`<p class="say ${this.status.tone === 'active' && s.mode !== 'cooling' ? '' : s.mode} tone-${this.status.tone} ${b || show.heat || show.cop || show.power ? 'below' : ''}">
        <i></i><span class="long">${this.status.text}</span><span class="short">${this.status.short}</span>${s.mode === 'defrost'
          ? this._hint('defrost', 'up') : nothing}</p>` : nothing}
      <div class="pill ${s.mode} ${this.status ? 'said' : ''}"><i></i>${modeLabel(s.mode, l)}${s.mode === 'defrost' ? this._hint('defrost', 'end') : nothing}</div>` : nothing}
      ${this.engineer && this.only !== 'head' ? html`<div class="eng">
        <div class="sec">${tr('eng.energy')}</div>
        <div class="row"><b>${tr('kpi.electricityIn')}</b><span>${formatPower(s.kpi.powerKw, l)} · ${s.reasons.power ?? ''}</span></div>
        <div class="row"><b>${tr('eng.heatOut')}</b><span>${s.kpi.heatKw === null ? '—' : `${formatNumber(s.kpi.heatKw, 2, l)} kW`} · ${s.reasons.heat ?? tr('eng.noSource')}</span></div>
        <div class="row"><b>COP</b><span>${formatCop(s.kpi.cop, l)} · ${s.reasons.cop ?? ''}</span></div>
        <div class="sec">${tr('eng.rules')}</div>
        ${Object.entries(s.reasons).filter(([k]) => !['power', 'heat', 'cop', 'direct'].includes(k) && !k.startsWith('zone:'))
          .map(([k, v]) => html`<div class="row"><b>${REASON_LABEL[k] ? tr(REASON_LABEL[k]) : k}</b><span>${v}</span></div>`)}
        <div class="row"><b>ΔT${this._hint('dt')}</b><span>${s.temps.flow !== null && s.temps.ret !== null ? formatDelta(s.temps.flow - s.temps.ret, l, this.temperatureUnit) : tr('common.noData')}</span></div>
        ${this.parts?.cylinder === false ? nothing : html`<div class="row"><b>${tr('eng.cylinderBottom')}</b><span>${formatTemp(s.temps.dhwBottom, l, this.temperatureUnit)}</span></div>`}
        ${this.parts?.buffer === false ? nothing : html`<div class="row"><b>${tr('eng.bufferBottom')}${this._hint('buffer')}</b><span>${formatTemp(s.temps.bufBottom, l, this.temperatureUnit)}</span></div>`}
        ${s.reasons.direct !== undefined ? html`<div class="row"><b>${tr('eng.unmixed')}</b><span>${s.reasons.direct}</span></div>` : nothing}
        ${this.boilerRows?.length ? html`<div class="sec">${tr('eng.boiler')}</div>
          ${this.boilerRows.map((r) => html`<div class="row"><b>${r.title}</b><span>${r.value}</span></div>`)}` : nothing}
        ${s.zones.map((z, i) => html`<div class="row"><b>${z.name}</b><span>${z.label} · ${s.reasons[`zone:${i}`] ?? ''}</span></div>`)}
      </div>` : nothing}
    `;
  }
}

if (!customElements.get(HUD_TAG)) customElements.define(HUD_TAG, Hp3dHud);
