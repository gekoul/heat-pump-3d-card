import { EMS_ESP, ESPALTHERMA, HEISHAMON, MELCLOUD, MYUPLINK, NIBE_LOCAL } from './data';
import type { Preset } from './types';

/** Known heat pump integrations, tried in this order (sure presets before guess-only ones). */
export const PRESETS: Preset[] = [MELCLOUD, NIBE_LOCAL, MYUPLINK, HEISHAMON, EMS_ESP, ESPALTHERMA];

export type { Preset, Proposal, Matcher, DiverterRule } from './types';
