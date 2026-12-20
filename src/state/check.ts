import { hasSinglePrimaryRoute, type HeatPumpCardConfig, type RoleName } from '../config';
import { t, type Lang } from '../i18n';
import type { HomeAssistant } from '../types';
import { parseStrict, readNumber, readOnOff, readTankLevel, type NumberKind } from './read';

/** How the card reads each sensor role. */
export type RoleKind = NumberKind | 'onoff' | 'text' | 'tank_level';

export const ROLE_KIND: Record<RoleName, RoleKind> = {
  outdoor_temp: 'temp_c', flow_temp: 'temp_c', flow_target: 'temp_c', return_temp: 'temp_c',
  boiler_supply: 'temp_c', boiler_return: 'temp_c', dhw_top: 'temp_c', dhw_bottom: 'temp_c',
  buffer_top: 'temp_c', buffer_bottom: 'temp_c',
  power: 'power_w', heat_output: 'power_w', boiler_electricity: 'power_w', secondary_pump_power: 'power_w',
  cop: 'unitless', boiler_fuel_energy: 'energy_kwh', primary_flow_rate: 'flow_lpm', duty: 'text',
  diverter: 'onoff', primary_pump: 'onoff', compressor_running: 'onoff', defrost: 'onoff', auxiliary_heat: 'onoff',
  secondary_pump_running: 'onoff', boiler_running: 'onoff', boiler_pump: 'onoff',
  boiler_modulation: 'percent', boiler_flue_temp: 'temp_c', boiler_status: 'text', pellet_level: 'percent', oil_tank_level: 'tank_level',
};

const HEAT_PUMP_ROLES: RoleName[] = [
  'flow_temp', 'flow_target', 'return_temp', 'power', 'heat_output', 'cop', 'duty', 'compressor_running',
  'defrost', 'auxiliary_heat', 'primary_pump', 'primary_flow_rate',
];
const BOILER_ROLES: RoleName[] = ['boiler_running', 'boiler_pump', 'boiler_supply', 'boiler_return', 'boiler_fuel_energy', 'boiler_electricity'];

/** The roles that mean something for this layout and heat source, in editor order. */
export function relevantRoles(cfg: HeatPumpCardConfig): RoleName[] {
  const roles: RoleName[] = ['outdoor_temp'];
  if (cfg.source !== 'boiler') roles.push(...HEAT_PUMP_ROLES);
  if (cfg.source === 'boiler' || cfg.source === 'hybrid') {
    roles.push(...BOILER_ROLES);
    // Fuel-specific readings: an electric boiler has no burner or flue; each level belongs to its own fuel.
    const fuel = cfg.boiler?.fuel ?? 'gas';
    if (fuel !== 'electric') roles.push('boiler_modulation', 'boiler_flue_temp');
    roles.push('boiler_status');
    if (fuel === 'pellet') roles.push('pellet_level');
    if (fuel === 'oil') roles.push('oil_tank_level');
  }
  if (cfg.dhw.enabled) {
    roles.push('dhw_top', 'dhw_bottom');
    if (!hasSinglePrimaryRoute(cfg)) roles.push('diverter');
  }
  const buffer = cfg.template === 'buffered' || cfg.template === 'heating_only'
    || (cfg.template === 'separated' && cfg.separator !== 'header');
  if (buffer) roles.push('buffer_top', 'buffer_bottom');
  if (cfg.secondary_pump) roles.push('secondary_pump_running', 'secondary_pump_power');
  return roles;
}

export type CheckStatus = 'ok' | 'offline' | 'wrong_unit' | 'missing' | 'not_set';
export interface CheckRow { role: RoleName; entity?: string; status: CheckStatus; detail: string }

function checkRole(hass: HomeAssistant, role: RoleName, entity: string | undefined, lang: Lang): CheckRow {
  if (!entity) return { role, status: 'not_set', detail: t(lang, 'check.notSet') };
  const e = hass.states[entity];
  if (!e) return { role, entity, status: 'missing', detail: t(lang, 'check.missingDetail') };
  const state = e.state.trim();
  if (state === '' || state === 'unavailable' || state === 'unknown') {
    return { role, entity, status: 'offline', detail: t(lang, 'check.offline') };
  }
  const kind = ROLE_KIND[role];
  const ok = kind === 'text' ? true
    : kind === 'onoff' ? readOnOff(hass, entity) !== null
    : kind === 'tank_level' ? readTankLevel(hass, entity) !== null
    : readNumber(hass, entity, kind) !== null;
  if (ok) return { role, entity, status: 'ok', detail: t(lang, 'check.ok') };
  const unit = (e.attributes.unit_of_measurement ?? '').trim();
  const detail = kind !== 'onoff' && parseStrict(state) !== null
    ? t(lang, 'check.wrongUnit', { unit: unit || '—' })
    : t(lang, 'check.wrongValue', { value: state });
  return { role, entity, status: 'wrong_unit', detail };
}

/** One row per relevant role: does the mapped entity give the card a usable reading? */
export function checkSetup(hass: HomeAssistant, cfg: HeatPumpCardConfig, lang: Lang): CheckRow[] {
  return relevantRoles(cfg).map((role) => checkRole(hass, role, cfg.entities[role], lang));
}

/** Configured sensors that are broken right now (not-set roles don't count). */
export function attentionCount(rows: CheckRow[]): number {
  return rows.filter((r) => r.status === 'offline' || r.status === 'wrong_unit' || r.status === 'missing').length;
}
