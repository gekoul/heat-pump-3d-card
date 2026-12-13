import type { HomeAssistant } from '../types';
import { readOnOff } from './read';
import { t, type Lang } from '../i18n';

export interface ControlReading {
  demand: boolean | null;
  /** Fan level 0..1, null when unknown. */
  fan: number | null;
  /** Room temperature in °C (climate only), null when unknown. */
  temp: number | null;
  /** Short engineer-view text. */
  detail: string;
}


function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function fanModeLevel(mode: unknown): number {
  const m = typeof mode === 'string' ? mode.trim().toLowerCase() : '';
  if (m === 'low') return 1 / 3;
  if (m === 'high') return 1;
  if (m === 'off') return 0;
  return 2 / 3; // medium, mid, or any other text
}

/** Reads a zone's control entity (thermostat, fan, switch, numeric sensor) into demand / fan level / room temp. */
export function readControl(hass: HomeAssistant, entityId: string | undefined, lang: Lang = 'en'): ControlReading {
  const NONE: ControlReading = { demand: null, fan: null, temp: null, detail: t(lang, 'common.noData') };
  if (!entityId) return { ...NONE };
  const e = hass.states[entityId];
  if (!e) return { ...NONE };
  const state = e.state.trim().toLowerCase();
  if (state === 'unavailable' || state === 'unknown' || state === '') return { ...NONE };
  const domain = entityId.split('.')[0];

  if (domain === 'climate') {
    const action = typeof e.attributes.hvac_action === 'string' ? e.attributes.hvac_action.trim().toLowerCase() : null;
    let demand: boolean | null;
    if (action !== null) {
      demand = ['heating', 'preheating', 'defrosting', 'cooling', 'fan', 'drying'].includes(action) ? true
        : ['idle', 'off'].includes(action) ? false : null;
    } else {
      demand = state === 'off' ? false : null;
    }
    // defrosting still calls for heat but the indoor fan holds still
    const running = action !== null && ['heating', 'preheating', 'cooling', 'fan'].includes(action);
    const fan = running ? fanModeLevel(e.attributes.fan_mode) : 0;
    let temp = num(e.attributes.current_temperature);
    if (temp !== null && hass.config?.unit_system?.temperature === '°F') temp = ((temp - 32) * 5) / 9;
    const detail = `climate hvac_action=${action ?? 'n/a'}, fan_mode=${e.attributes.fan_mode ?? 'n/a'}`;
    return { demand, fan, temp, detail };
  }

  if (domain === 'fan') {
    const on = readOnOff(hass, entityId);
    if (on === null) return { ...NONE };
    if (!on) return { demand: false, fan: 0, temp: null, detail: t(lang, 'ctl.fanOff') };
    const pct = num(e.attributes.percentage);
    const fan = pct === null ? 2 / 3 : Math.min(1, Math.max(0, pct / 100));
    return { demand: true, fan, temp: null, detail: pct === null ? t(lang, 'ctl.fanOn') : t(lang, 'ctl.fanOnPct', { pct }) };
  }

  if (domain === 'sensor' || domain === 'input_number') {
    const n = num(e.state);
    if (n === null) {
      // v0.1.0 read zone entities as on/off/open/closed: keep accepting those text states
      const on = readOnOff(hass, entityId);
      if (on === null) return { ...NONE };
      return { demand: on, fan: on ? 2 / 3 : 0, temp: null, detail: t(lang, 'ctl.domain', { domain, state: t(lang, on ? 'why.on' : 'why.off') }) };
    }
    return { demand: n > 0, fan: Math.min(1, Math.max(0, n / 100)), temp: null, detail: t(lang, 'ctl.sensor', { value: n }) };
  }

  // switch, binary_sensor, input_boolean, valve and anything else
  const on = readOnOff(hass, entityId);
  if (on === null) return { ...NONE };
  return { demand: on, fan: on ? 2 / 3 : 0, temp: null, detail: t(lang, 'ctl.domain', { domain, state: t(lang, on ? 'why.on' : 'why.off') }) };
}
