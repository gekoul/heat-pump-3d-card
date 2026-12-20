import { defaultCircuit, type BoilerFuel, type HeatSource, type TemplateId, type ZoneType } from '../config';
import { setPath, withZones, zonesOf } from '../editor/schema';
import type { DiverterRule, Proposal } from './types';

type Raw = Record<string, any>;

export interface SetupInput {
  proposals: Proposal[];
  rules?: { diverter: DiverterRule };
  /** The duty sensor's hot-water value(s); keeps the diverter rule's entity. */
  dhwWhen?: string[];
  presetId?: string;
  template?: TemplateId;
  source?: HeatSource;
  /** The boiler's fuel (boiler and hybrid sources); its price and currency are kept. */
  fuel?: BoilerFuel;
  dhwEnabled?: boolean;
  zones?: { type: ZoneType }[];
  unitKind?: 'split' | 'monobloc';
  /** Overwrite roles the user already mapped (default: fill empty ones only). */
  replace: boolean;
}

/** The wizard's result written into the raw card config; keys the wizard doesn't know are kept. */
export function applySetup(config: Raw, input: SetupInput): Raw {
  let c: Raw = { ...config };
  for (const p of input.proposals) {
    if (input.replace || !c.entities?.[p.role]) c = setPath(c, ['entities', p.role], p.entity);
  }
  if (input.rules?.diverter && (input.replace || !c.rules?.diverter?.entity || c.rules.diverter.entity === 'duty')) {
    c = setPath(c, ['rules', 'diverter'], { ...input.rules.diverter });
  } else if (input.dhwWhen?.length && (input.replace || !c.rules?.diverter?.dhw_when?.length)) {
    c = setPath(c, ['rules', 'diverter', 'dhw_when'], [...input.dhwWhen]);
  }
  if (input.presetId) c.preset = input.presetId;
  if (input.template) c.template = input.template;
  if (input.source) c.source = input.source;
  if (input.fuel) c = setPath(c, ['boiler', 'fuel'], input.fuel);
  if (input.dhwEnabled !== undefined) c = setPath(c, ['dhw', 'enabled'], input.dhwEnabled);
  if (input.unitKind && (input.replace || !c.unit?.kind)) c = setPath(c, ['unit', 'kind'], input.unitKind);
  if (input.zones) {
    const existing = zonesOf(c);
    const names = new Set<string>(existing.slice(0, input.zones.length).map((z) => z.name));
    const zones = input.zones.map((z, i) => {
      if (existing[i]) return existing[i];
      let n = i + 1;
      while (names.has(`Zone ${n}`)) n++;
      names.add(`Zone ${n}`);
      return { name: `Zone ${n}`, type: z.type, circuit: defaultCircuit(z.type) };
    });
    c = withZones(c, zones);
  }
  return c;
}
