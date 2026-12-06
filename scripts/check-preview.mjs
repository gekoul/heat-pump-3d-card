import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('', { url: 'https://home-assistant.example/' });
for (const bind of ['document', 'HTMLElement', 'customElements', 'Document', 'CSSStyleSheet', 'localStorage']) {
  Object.defineProperty(globalThis, bind, { configurable: true, value: window[bind] });
}
globalThis.window = window;
globalThis.self = window;

const stable = process.argv[2] ?? 'dist/heat-pump-3d-card.js';
await import(pathToFileURL(resolve(stable)).href);
const production = customElements.get('heat-pump-3d-card');
assert.ok(production, 'production element registered');
const productionEditor = production.getConfigElement().localName;
const productionHud = customElements.get('hp3d-hud');
assert.ok(productionHud, 'production HUD registered');

await import(pathToFileURL(resolve('dist/preview/heat-pump-3d-card-preview.js')).href);
const preview = customElements.get('heat-pump-3d-card-preview');
assert.ok(preview, 'preview element registered');
assert.equal(customElements.get('heat-pump-3d-card'), production);
assert.equal(customElements.get('hp3d-hud'), productionHud);
assert.notEqual(preview.getConfigElement().localName, productionEditor);
assert.ok(customElements.get('hp3d-preview-hud'), 'preview HUD registered');
assert.equal(preview.getStubConfig().type, 'custom:heat-pump-3d-card-preview');
assert.equal(production.getStubConfig().type, 'custom:heat-pump-3d-card');
assert.ok(window.customCards.some(({ type }) => type === 'heat-pump-3d-card-preview'));
assert.ok(window.customCards.some(({ type }) => type === 'heat-pump-3d-card'));

const card = document.createElement('heat-pump-3d-card-preview');
card.setConfig({ view: 'status', entities: { flow_temp: 'sensor.test_flow' } });
card.hass = { states: { 'sensor.test_flow': {
  entity_id: 'sensor.test_flow', state: '35', attributes: { unit_of_measurement: '°C' },
} } };
document.body.appendChild(card);
await card.updateComplete;
assert.match(card.shadowRoot.textContent, /35\.0 °C/);
card.remove();
window.close();
console.log('Production and preview register together, and the preview shows a mapped temperature.');
