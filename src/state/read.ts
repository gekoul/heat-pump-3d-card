import type { HomeAssistant } from '../types';

export type NumberKind = 'power_w' | 'temp_c';

/** Strict numeric parse: rejects '', 'unavailable', 'unknown', '23,5', '12abc'. */
function parseStrict(s: string): number | null {
  const t = s.trim();
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Reads an entity as a number in the card's base unit (W or °C). Null when it can't be trusted. */
export function readNumber(hass: HomeAssistant, entityId: string | undefined, kind: NumberKind): number | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  if (!e) return null;
  const n = parseStrict(e.state);
  if (n === null) return null;
  const unit = (e.attributes.unit_of_measurement ?? '').trim();
  if (kind === 'power_w') {
    if (unit === 'kW') return n * 1000;
    if (unit === 'MW') return n * 1_000_000;
    return n;
  }
  if (unit === '°F' || unit === 'F') return ((n - 32) * 5) / 9;
  if (unit === 'K') return n - 273.15;
  return n;
}

/** Reads an on/off style entity. Numeric states count as on when > 0. Null when unknown. */
export function readOnOff(hass: HomeAssistant, entityId: string | undefined): boolean | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  if (!e) return null;
  const s = e.state.trim().toLowerCase();
  if (['on', 'open', 'opening', 'true', 'heat', 'heating'].includes(s)) return true;
  if (['off', 'closed', 'closing', 'false', 'idle'].includes(s)) return false;
  const n = parseStrict(s);
  return n === null ? null : n > 0;
}

/** Raw state string, or null when unavailable/unknown/missing. */
export function readText(hass: HomeAssistant, entityId: string | undefined): string | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  if (!e) return null;
  const s = e.state.trim();
  if (s === '' || s === 'unavailable' || s === 'unknown') return null;
  return s;
}
