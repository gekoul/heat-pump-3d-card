/** Friendly alerts from live readings only (no history requests). Better silent than wrong. */
import { formatDelta } from '../ui/format';
import type { HeatPumpCardConfig, RoleName } from '../config';
import { t, type Lang, type TKey } from '../i18n';
import type { HomeAssistant } from '../types';
import { relevantRoles, ROLE_KIND } from './check';
import type { Mode, PlantState } from './derive';
import { readNumber, readOnOff, type NumberKind } from './read';

export type AlertId = 'stale' | 'backup_heater' | 'defrost' | 'low_dt';
export interface Alert { id: AlertId; tone: 'warn' | 'info'; text: string }
/** Kept by the card between updates; reset when the card reloads. */
export interface AlertMemory { compressorSince: number | null }

/** Low ΔT is only trusted after the compressor has run this long without a break (start-up is noisy). */
export const LOW_DT_SETTLE_MS = 10 * 60 * 1000;

/**
 * Numeric readings that change while the heat source runs. Checked only then: report-on-change sensors (a 0 W meter at
 * night, a coarse outdoor probe) legitimately sit silent for hours, so outdoor temperature is not checked at all.
 */
const STALE_ROLES: RoleName[] = ['flow_temp', 'return_temp', 'power', 'boiler_supply', 'boiler_return'];
/** Modes after which supply and return need time to settle again; the low-ΔT wait restarts. */
const UNSETTLED: ReadonlySet<Mode> = new Set(['defrost', 'dhw', 'auxiliary', 'cooling']);

export function trackCompressor(prev: AlertMemory, compressor: boolean | null, now: number, mode: Mode = 'heating'): AlertMemory {
  if (compressor !== true || UNSETTLED.has(mode)) return { compressorSince: null };
  return { compressorSince: prev.compressorSince ?? now };
}

export function liveAlerts(cfg: HeatPumpCardConfig, hass: HomeAssistant, state: PlantState, memory: AlertMemory,
  now: number, lang: Lang): Alert[] {
  const a = cfg.alerts;
  if (!a.enabled) return [];
  const tr = (key: TKey, vars?: Record<string, string | number>) => t(lang, key, vars);
  const out: Alert[] = [];

  // Stale: only `last_reported` (updated on every report, even with an unchanged value); never `last_updated`.
  const relevant = new Set(relevantRoles(cfg));
  const running = state.compressor === true || state.boiler?.running === true;
  const stale = !running ? [] : STALE_ROLES.filter((role) => {
    const id = cfg.entities[role];
    if (!id || !relevant.has(role)) return false;
    if (readNumber(hass, id, ROLE_KIND[role] as NumberKind) === null) return false;   // offline/unusable: the sensor check's job
    const reported = Date.parse(hass.states[id]?.last_reported ?? '');
    return Number.isFinite(reported) && now - reported > a.stale_minutes * 60_000;
  });
  if (stale.length === 1) out.push({ id: 'stale', tone: 'warn', text: tr('alert.stale1', { name: tr(`f.${stale[0]}` as TKey), min: a.stale_minutes }) });
  else if (stale.length > 1) out.push({ id: 'stale', tone: 'warn', text: tr('alert.stale', { n: stale.length, min: a.stale_minutes }) });

  if (a.backup_heater && (state.mode === 'auxiliary' || readOnOff(hass, cfg.entities.auxiliary_heat) === true)) {
    out.push({ id: 'backup_heater', tone: 'warn', text: tr('alert.backupHeater') });
  }
  if (a.defrost && state.mode === 'defrost') out.push({ id: 'defrost', tone: 'info', text: tr('alert.defrost') });

  const { flow, ret } = state.temps;
  if (state.mode === 'heating' && state.compressor === true && memory.compressorSince !== null
    && now - memory.compressorSince >= LOW_DT_SETTLE_MS && flow !== null && ret !== null && flow - ret < a.low_dt) {
    out.push({ id: 'low_dt', tone: 'warn', text: tr('alert.lowDt', { dt: formatDelta(flow - ret, lang, cfg.temperature_unit, '°C') }) });
  }
  return out;
}
