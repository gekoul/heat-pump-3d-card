import type { HomeAssistant } from '../src/types';

export interface Ent { state?: string; unit?: string; dc?: string; name?: string; platform?: string; key?: string; device?: string }

/** Synthetic hass for preset tests: entity registry display entries + states. */
export function makeHass(ents: Record<string, Ent>, devices: HomeAssistant['devices'] = {}): HomeAssistant {
  const states: HomeAssistant['states'] = {};
  const entities: NonNullable<HomeAssistant['entities']> = {};
  for (const [id, e] of Object.entries(ents)) {
    states[id] = { entity_id: id, state: e.state ?? '1', attributes: {
      ...(e.unit ? { unit_of_measurement: e.unit } : {}), ...(e.dc ? { device_class: e.dc } : {}), ...(e.name ? { friendly_name: e.name } : {}) } };
    entities[id] = { device_id: e.device ?? null, platform: e.platform ?? null, translation_key: e.key ?? null };
  }
  return { states, entities, devices };
}
