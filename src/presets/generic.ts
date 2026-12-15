import type { RoleName } from '../config';
import { parseStrict } from '../state/read';
import type { HomeAssistant } from '../types';
import type { Proposal } from './types';

type Kind = 'temp' | 'power' | 'cop' | 'onoff_or_freq' | 'onoff' | 'text' | 'flow';

/** Keywords (on entity_id + friendly name, lowercase), words that rule an entity out, and what reading it must give. */
const RULES: Partial<Record<RoleName, { words: string[]; not?: string[]; kind: Kind }>> = {
  outdoor_temp: { words: ['outdoor', 'outside', 'ambient'], kind: 'temp' },
  flow_temp: { words: ['flow', 'outlet', 'leaving', 'supply', 'forward'], not: ['return', 'inlet', 'target', 'setpoint', 'dhw', 'tank', 'cylinder', 'room'], kind: 'temp' },
  return_temp: { words: ['return', 'inlet'], not: ['flow', 'outlet', 'target', 'setpoint'], kind: 'temp' },
  flow_target: { words: ['target', 'setpoint', 'selected flow'], not: ['dhw', 'tank', 'room'], kind: 'temp' },
  dhw_top: { words: ['dhw', 'tank', 'cylinder', 'hot_water', 'hotwater', 'hot water'], not: ['target', 'setpoint'], kind: 'temp' },
  power: { words: ['power', 'consumption'], not: ['production', 'produced', 'output', 'thermal'], kind: 'power' },
  heat_output: { words: ['production', 'produced', 'output', 'thermal'], kind: 'power' },
  cop: { words: ['cop'], kind: 'cop' },
  compressor_running: { words: ['compressor'], kind: 'onoff_or_freq' },
  defrost: { words: ['defrost'], kind: 'onoff' },
  duty: { words: ['operating', 'mode', 'activity', 'priority'], kind: 'text' },
  primary_flow_rate: { words: ['flow_rate', 'flow rate', 'pump_flow', 'lpm', 'flow'], kind: 'flow' },
};

const TEMP_UNITS = ['°C', '°F', 'K', 'C', 'F'];
const POWER_UNITS = ['W', 'kW'];
const FLOW_UNITS = ['L/min', 'l/min', 'L/h', 'l/h', 'm³/h', 'L/s'];

function fits(hass: HomeAssistant, id: string, kind: Kind): boolean {
  const e = hass.states[id];
  if (!e) return false;
  const unit = String(e.attributes.unit_of_measurement ?? '').trim();
  const dc = String(e.attributes.device_class ?? '');
  const domain = id.split('.')[0];
  switch (kind) {
    case 'temp': return dc === 'temperature' || TEMP_UNITS.includes(unit);
    case 'power': return dc === 'power' || POWER_UNITS.includes(unit);
    case 'cop': return unit === '' && domain === 'sensor';
    case 'flow': return dc === 'volume_flow_rate' || FLOW_UNITS.includes(unit);
    case 'onoff': return domain === 'binary_sensor' || domain === 'switch';
    case 'onoff_or_freq': return domain === 'binary_sensor' || domain === 'switch' || unit === 'Hz' || unit === 'rps';
    case 'text': return (domain === 'sensor' || domain === 'select') && unit === '' && parseStrict(e.state) === null;
  }
}

/** Best guess per role from names, device class and unit; only a single clear winner is proposed. */
export function guessRoles(hass: HomeAssistant, entityIds: string[], roles: RoleName[]): Proposal[] {
  const used = new Set<string>();
  const out: Proposal[] = [];
  for (const role of roles) {
    const rule = RULES[role];
    if (!rule) continue;
    let best = 0;
    let winners: string[] = [];
    for (const id of entityIds) {
      if (used.has(id) || !fits(hass, id, rule.kind)) continue;
      const text = `${id} ${String(hass.states[id]?.attributes.friendly_name ?? '')}`.toLowerCase();
      if (rule.not?.some((w) => text.includes(w))) continue;
      const score = rule.words.filter((w) => text.includes(w)).length;
      if (score === 0) continue;
      if (score > best) { best = score; winners = [id]; } else if (score === best) winners.push(id);
    }
    if (winners.length === 1) {
      used.add(winners[0]);
      out.push({ role, entity: winners[0], source: 'guess' });
    }
  }
  return out;
}
