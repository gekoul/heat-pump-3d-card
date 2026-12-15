import type { RoleName } from '../config';
import type { HomeAssistant } from '../types';
import { guessRoles } from './generic';
import type { DiverterRule, Matcher, Preset, Proposal } from './types';

/** Entities of the chosen device (only those Home Assistant has a state for). */
function deviceEntities(hass: HomeAssistant, deviceId: string | undefined): string[] {
  if (!deviceId) return [];
  return Object.entries(hass.entities ?? {})
    .filter(([id, e]) => e.device_id === deviceId && hass.states[id])
    .map(([id]) => id);
}

/** Where a preset may look: the device's entities, plus every entity for presets that need it. */
export function candidates(hass: HomeAssistant, deviceId: string | undefined, preset?: Preset): string[] {
  const own = deviceEntities(hass, deviceId);
  if (!preset?.anyEntity) return own;
  return [...new Set([...own, ...Object.keys(hass.states)])];
}

function matches(hass: HomeAssistant, id: string, m: Matcher): boolean {
  const e = hass.states[id];
  if (!e) return false;
  if (m.key !== undefined && hass.entities?.[id]?.translation_key !== m.key) return false;
  if (m.id && !m.id.test(id)) return false;
  if (m.domain && !m.domain.includes(id.split('.')[0])) return false;
  if (m.deviceClass && e.attributes.device_class !== m.deviceClass) return false;
  if (m.unit && !m.unit.includes(String(e.attributes.unit_of_measurement ?? '').trim())) return false;
  return true;
}

const idHits = (p: Preset, ids: string[]) => ids.filter((id) =>
  Object.values(p.roles).some((ms) => ms?.some((m) => m.id && m.id.test(id)))).length;

/** Which integration this is: by the device's registry platform, else by how many entity ids a preset recognises. */
export function detectPreset(hass: HomeAssistant, deviceId: string | undefined, presets: Preset[]): Preset | undefined {
  const own = deviceEntities(hass, deviceId);
  const platforms = new Set(own.map((id) => hass.entities?.[id]?.platform).filter(Boolean));
  const byPlatform = presets.find((p) => p.platforms.some((pl) => platforms.has(pl)));
  if (byPlatform) return byPlatform;
  const scope = own.length ? own : Object.keys(hass.states);
  let best: Preset | undefined;
  let bestHits = 2;
  for (const p of presets.filter((x) => x.anyEntity)) {
    const hits = idHits(p, scope);
    if (hits > bestHits) { best = p; bestHits = hits; }
  }
  return best;
}

/** Fill roles from the preset first, then guess the rest from the device's entities. */
export function proposeRoles(hass: HomeAssistant, deviceId: string | undefined, preset: Preset | undefined, roles: RoleName[]):
  { proposals: Proposal[]; rules?: { diverter: DiverterRule } } {
  const pool = candidates(hass, deviceId, preset);
  const used = new Set<string>();
  const proposals: Proposal[] = [];
  let rules: { diverter: DiverterRule } | undefined;
  const found = new Set<RoleName>();
  for (const role of roles) {
    for (const m of preset?.roles[role] ?? []) {
      const hits = pool.filter((id) => !used.has(id) && matches(hass, id, m));
      if (hits.length !== 1) continue;
      used.add(hits[0]);
      found.add(role);
      if (preset?.diverterRule?.role === role) rules = { diverter: { entity: hits[0], dhw_when: preset.diverterRule.dhw_when } };
      else proposals.push({ role, entity: hits[0], source: preset?.sure ? 'preset' : 'guess' });
      break;
    }
  }
  const own = deviceEntities(hass, deviceId).filter((id) => !used.has(id));
  const guesses = guessRoles(hass, own, roles.filter((r) => !found.has(r)));
  const all = [...proposals, ...guesses];
  return { proposals: roles.flatMap((r) => all.filter((p) => p.role === r)), ...(rules ? { rules } : {}) };
}
