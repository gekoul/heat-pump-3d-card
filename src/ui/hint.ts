import { LitElement, html, css, nothing } from 'lit';
import { HINT_TAG } from '../identity';
import { t, type Lang } from '../i18n';

export type HintTopic = 'cop' | 'dt' | 'defrost' | 'buffer';

/** Small ⓘ button that opens a two-line plain explanation; closes on Esc, an outside tap or another hint opening. */
export class Hp3dHint extends LitElement {
  static properties = { topic: { type: String }, lang: { type: String }, open: { type: Boolean, reflect: true } };
  topic: HintTopic = 'cop';
  lang: Lang = 'en';
  open = false;

  static styles = css`
    :host { position: relative; display: inline-block; pointer-events: auto; vertical-align: middle; text-transform: none;
      letter-spacing: normal; }
    .i { all: unset; cursor: pointer; display: inline-grid; place-items: center; width: 16px; height: 16px; margin-left: 4px;
      border-radius: 50%; font: 600 11px/1 system-ui, sans-serif; color: #9aa6bf; border: 1px solid rgba(154, 166, 191, 0.5); }
    .i:hover, .i:focus-visible, :host([open]) .i { color: #e9eef8; border-color: #e9eef8; }
    .i:focus-visible { outline: 2px solid var(--primary-color, #8fb3ff); outline-offset: 2px; }
    .tip { position: absolute; z-index: 5; top: calc(100% + 6px); left: 0; width: max-content; max-width: min(240px, 70vw);
      padding: 8px 10px; border-radius: 8px; background: rgba(10, 14, 24, 0.94); border: 1px solid rgba(255, 255, 255, 0.12);
      color: #e9eef8; font: 400 12px/1.45 system-ui, sans-serif; white-space: normal; text-align: left; }
    :host(.end) .tip { left: auto; right: 0; }
    /* Positioned against the status line, not the button, so it starts at the line's left edge and stays inside the card. */
    :host(.up) { position: static; }
    :host(.up) .tip { top: auto; bottom: calc(100% + 6px); }
  `;

  private readonly _onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.open = false; };
  private readonly _onPointer = (e: Event) => { if (!e.composedPath().includes(this)) this.open = false; };
  private readonly _onOtherOpen = (e: Event) => { if (e.composedPath()[0] !== this) this.open = false; };

  connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('keydown', this._onKey);
    document.addEventListener('pointerdown', this._onPointer);
    document.addEventListener('hint-open', this._onOtherOpen);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('keydown', this._onKey);
    document.removeEventListener('pointerdown', this._onPointer);
    document.removeEventListener('hint-open', this._onOtherOpen);
  }

  private _toggle(e: Event): void {
    e.stopPropagation();
    this.open = !this.open;
    if (this.open) this.dispatchEvent(new Event('hint-open', { bubbles: true, composed: true }));
  }

  render() {
    return html`<button type="button" class="i" aria-label=${t(this.lang, 'hint.button')} aria-expanded=${this.open ? 'true' : 'false'}
      aria-describedby="tip" @click=${this._toggle}>i</button>${this.open
      ? html`<span id="tip" role="tooltip" class="tip">${t(this.lang, `hint.${this.topic}`)}</span>` : nothing}`;
  }
}

if (!customElements.get(HINT_TAG)) customElements.define(HINT_TAG, Hp3dHint);
