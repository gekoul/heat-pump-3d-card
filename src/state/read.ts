import type { HomeAssistant } from '../types';

export type NumberKind = 'power_w' | 'temp_c' | 'unitless' | 'energy_kwh' | 'flow_lpm' | 'percent';

/** Strict numeric parse: rejects '', 'unavailable', 'unknown', '23,5', '12abc'. */
export function parseStrict(s: string): number | null {
  const t = s.trim();
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Reads an entity as a number in the card's base unit for the selected measurement. Null when it can't be trusted. */
export function readNumber(hass: HomeAssistant, entityId: string | undefined, kind: NumberKind): number | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  if (!e) return null;
  const n = parseStrict(e.state);
  if (n === null) return null;
  const unit = (e.attributes.unit_of_measurement ?? '').trim();
  if (kind === 'energy_kwh') {
    if (unit === 'Wh') return n / 1000;
    if (unit === 'MWh') return n * 1000;
    return unit === 'kWh' ? n : null;
  }
  if (kind === 'flow_lpm') {
    if (unit === 'L/s') return n * 60;
    if (unit === 'L/h') return n / 60;
    if (unit === 'm³/h') return n * 1000 / 60;
    return unit === 'L/min' || unit === 'l/min' || unit === 'l/m' ? n : null;
  }
  if (kind === 'unitless') return unit === '' ? n : null;
  if (kind === 'percent') return unit === '' || unit === '%' ? n : null;
  if (kind === 'power_w') {
    if (unit === 'kW') return n * 1000;
    if (unit === 'MW') return n * 1_000_000;
    return unit === '' || unit === 'W' ? n : null;
  }
  if (unit === '°F' || unit === 'F') return ((n - 32) * 5) / 9;
  if (unit === 'K') return n - 273.15;
  return unit === '' || unit === '°C' || unit === 'C' ? n : null;
}

/** Reads an on/off style entity. Numeric states count as on when > 0. Null when unknown. */
export function readOnOff(hass: HomeAssistant, entityId: string | undefined): boolean | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  if (!e) return null;
  const s = e.state.trim().toLowerCase();
  // Valve/pump positions only. HVAC modes like "heat"/"heating" (climate entities) say nothing about a valve.
  if (['on', 'open', 'true'].includes(s)) return true;
  if (['off', 'closed', 'false'].includes(s)) return false;
  const n = parseStrict(s);
  return n === null ? null : n > 0;
}

/** A statistics tile value: number + unit as HA reports it (no conversion), or text for non-numeric states. */
export function readStat(hass: HomeAssistant, entityId: string): { value: number | null; unit: string; text: string | null; name: string | null } {
  const e = hass.states[entityId];
  if (!e) return { value: null, unit: '', text: null, name: null };
  const unit = (e.attributes.unit_of_measurement ?? '').trim();
  const value = parseStrict(e.state);
  const s = e.state.trim();
  const text = value === null && s !== '' && s !== 'unavailable' && s !== 'unknown' ? s : null;
  return { value, unit, text, name: (e.attributes.friendly_name as string | undefined) ?? null };
}

/** A tank level in percent or litres, as reported (never converted between them); null for any other unit. */
export function readTankLevel(hass: HomeAssistant, entityId: string | undefined): { value: number; unit: '%' | 'L' } | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  if (!e) return null;
  const n = parseStrict(e.state);
  if (n === null) return null;
  const unit = (e.attributes.unit_of_measurement ?? '').trim();
  if (unit === '%') return { value: n, unit: '%' };
  return unit === 'L' || unit === 'l' ? { value: n, unit: 'L' } : null;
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
