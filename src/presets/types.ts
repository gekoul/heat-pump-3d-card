import type { RoleName } from '../config';

/** One way to recognise an entity. Every condition given must hold. */
export interface Matcher {
  /** Entity registry `translation_key` (core integrations). */
  key?: string;
  /** Pattern on the entity_id (MQTT / ESPHome integrations have no translation keys). */
  id?: RegExp;
  domain?: string[];
  deviceClass?: string;
  unit?: string[];
}

/** What the card knows about one heat pump integration's entity names. */
export interface Preset {
  id: string;
  name: string;
  /** Entity registry platforms that identify this integration ([] when only entity ids tell it apart). */
  platforms: string[];
  /** Also look at every entity in Home Assistant, not just the chosen device's (MQTT set-ups often have no device). */
  anyEntity?: boolean;
  /** False when the names are not confirmed: every proposal is then shown as a guess. */
  sure: boolean;
  /** Matchers per role, tried in order; the first that hits exactly one entity wins. */
  roles: Partial<Record<RoleName, Matcher[]>>;
  /** A text-valued valve (e.g. "Room"/"Tank"): written as `rules.diverter` instead of the on/off role. */
  diverterRule?: { role: RoleName; dhw_when: string[] };
  /** The duty sensor's value that means hot water. */
  dhw_when?: string[];
  unit?: 'split' | 'monobloc';
  /** The integration creates its entities disabled: tell the user to enable them. */
  disabledHint?: boolean;
}

export interface Proposal { role: RoleName; entity: string; source: 'preset' | 'guess' }

export interface DiverterRule { entity: string; dhw_when: string[] }
