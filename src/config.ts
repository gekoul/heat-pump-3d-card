export type TemplateId = 'buffered' | 'direct' | 'heating_only';
export const TEMPLATES: TemplateId[] = ['buffered', 'direct', 'heating_only'];
export const MAX_UNDERFLOOR = 8;
export const MAX_FAN_COILS = 6;
export const MAX_STATISTICS = 8;

/** Every single-entity sensor role the card understands (the editor offers one picker per role). */
export const ROLES = [
  'outdoor_temp', 'flow_temp', 'return_temp', 'power', 'heat_output', 'cop', 'duty', 'diverter', 'primary_pump',
  'dhw_top', 'dhw_bottom', 'buffer_top', 'buffer_bottom', 'secondary_pump_power',
] as const;
export type RoleName = (typeof ROLES)[number];

export interface ThresholdRule { entity: string; above: number }

export interface HeatPumpCardConfig {
  type?: string;
  template: TemplateId;
  preset: string;
  unit: { kind: 'split' | 'monobloc' };
  dhw: { litres: number; immersion: boolean };
  buffer: { litres: number };
  mixing_valve: boolean;
  secondary_pump: boolean;
  emitters: { underfloor: string[]; fan_coils: string[] };
  /** Role → entity id. `zones` lists one valve entity per underfloor zone, in order; `zone_temps` (optional)
   *  one room/floor temperature per zone, same order. */
  entities: Partial<Record<RoleName, string>> & { zones: string[]; zone_temps: string[] };
  /** Up to 8 HA entities shown as statistics tiles on the plant-room floor (e.g. energy today, COP today). */
  statistics: { entity: string; name?: string }[];
  rules: {
    compressor_on: ThresholdRule;
    secondary_running: ThresholdRule;
    diverter: { entity: string; dhw_when: string[] };
    /** Primary flow rate, used to compute heat output when there is no heat sensor. */
    flow_rate_lpm?: number;
  };
}

type Raw = Record<string, any>;

const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});

export function validateConfig(raw: unknown): HeatPumpCardConfig {
  const r = obj(raw);
  if (!r.template) throw new Error('Heat Pump 3D Card: "template" is required.');
  if (!TEMPLATES.includes(r.template)) {
    throw new Error(`Heat Pump 3D Card: unknown template "${r.template}". Use one of: ${TEMPLATES.join(', ')}.`);
  }

  const em = obj(r.emitters);
  const underfloor: string[] = Array.isArray(em.underfloor) ? em.underfloor.map(String) : [];
  const fan_coils: string[] = Array.isArray(em.fan_coils) ? em.fan_coils.map(String) : [];
  if (underfloor.length > MAX_UNDERFLOOR) {
    throw new Error(`Heat Pump 3D Card: at most ${MAX_UNDERFLOOR} underfloor zones (got ${underfloor.length}).`);
  }
  if (fan_coils.length > MAX_FAN_COILS) {
    throw new Error(`Heat Pump 3D Card: at most ${MAX_FAN_COILS} fan coils (got ${fan_coils.length}).`);
  }

  const ent = obj(r.entities);
  const zones: string[] = Array.isArray(ent.zones) ? ent.zones.map(String) : [];
  if (zones.length !== underfloor.length) {
    throw new Error(
      `Heat Pump 3D Card: ${underfloor.length} underfloor zone names but ${zones.length} zone entities — they must match.`,
    );
  }

  const zone_temps: string[] = Array.isArray(ent.zone_temps) ? ent.zone_temps.map(String) : [];
  if (zone_temps.length && zone_temps.length !== underfloor.length) {
    throw new Error(
      `Heat Pump 3D Card: ${underfloor.length} underfloor zones but ${zone_temps.length} zone temperature entities — they must match.`,
    );
  }

  const rawStats: unknown[] = Array.isArray(r.statistics) ? r.statistics : [];
  if (rawStats.length > MAX_STATISTICS) {
    throw new Error(`Heat Pump 3D Card: at most ${MAX_STATISTICS} statistics (got ${rawStats.length}).`);
  }
  const statistics = rawStats
    .map((s) => (typeof s === 'string' ? { entity: s } : { entity: String(obj(s).entity ?? ''), ...(obj(s).name ? { name: String(obj(s).name) } : {}) }))
    .filter((s) => s.entity);

  const rules = obj(r.rules);
  const thr = (v: unknown, entity: string, above: number): ThresholdRule => {
    const o = obj(v);
    return { entity: typeof o.entity === 'string' ? o.entity : entity, above: typeof o.above === 'number' ? o.above : above };
  };
  const div = obj(rules.diverter);

  return {
    type: r.type,
    template: r.template,
    preset: typeof r.preset === 'string' ? r.preset : 'generic',
    unit: { kind: obj(r.unit).kind === 'monobloc' ? 'monobloc' : 'split' },
    dhw: { litres: Number(obj(r.dhw).litres) || 300, immersion: obj(r.dhw).immersion === true },
    buffer: { litres: Number(obj(r.buffer).litres) || 500 },
    mixing_valve: r.mixing_valve === true,
    secondary_pump: r.secondary_pump !== false && r.template === 'buffered',
    emitters: { underfloor, fan_coils },
    entities: {
      ...Object.fromEntries(ROLES.filter((k) => typeof ent[k] === 'string' && ent[k]).map((k) => [k, ent[k] as string])),
      zones, zone_temps,
    },
    statistics,
    rules: {
      compressor_on: thr(rules.compressor_on, 'power', 300),
      secondary_running: thr(rules.secondary_running, 'secondary_pump_power', 20),
      diverter: {
        entity: typeof div.entity === 'string' ? div.entity : 'duty',
        dhw_when: Array.isArray(div.dhw_when) ? div.dhw_when.map(String) : ['DHW'],
      },
      flow_rate_lpm: typeof rules.flow_rate_lpm === 'number' ? rules.flow_rate_lpm : undefined,
    },
  };
}
