export type TemperatureUnit = 'C' | 'F';
export type TemplateId = 'buffered' | 'direct' | 'heating_only' | 'separated';
export const TEMPLATES: TemplateId[] = ['buffered', 'direct', 'heating_only', 'separated'];
export const isSchematicTemplate = (template?: TemplateId) => template === 'separated';
export const SEPARATOR_LABELS = {
  buffer: 'Four-port buffer',
  buffer_2: 'Two-pipe buffer',
  buffer_3: 'Three-pipe buffer',
  header: 'Low-loss header',
} as const;
export type Separator = keyof typeof SEPARATOR_LABELS;
export const SEPARATORS = Object.keys(SEPARATOR_LABELS) as Separator[];
export const COP_PERIODS = ['day', 'month', 'season'] as const;
export type CopPeriod = typeof COP_PERIODS[number];
export const COP_PERIOD_LABELS: Record<CopPeriod, string> = { day: 'Today', month: 'This month', season: 'Season' };

interface EnergyPair {
  heat?: string;
  electricity?: string;
}

export const HEAT_SOURCES = ['heat_pump', 'boiler', 'hybrid'] as const;
export type HeatSource = typeof HEAT_SOURCES[number];
export const MAX_ZONES = 8;
export const MAX_STATISTICS = 8;

/** Every single-entity sensor role the card understands (the editor offers one picker per role). */
export const ROLES = [
  'outdoor_temp', 'flow_temp', 'flow_target', 'return_temp', 'power', 'heat_output', 'cop', 'duty', 'diverter', 'primary_pump',
  'compressor_running', 'defrost', 'auxiliary_heat', 'secondary_pump_running',
  'primary_flow_rate', 'boiler_running', 'boiler_pump', 'boiler_supply', 'boiler_return', 'boiler_fuel_energy', 'boiler_electricity',
  'dhw_top', 'dhw_bottom', 'buffer_top', 'buffer_bottom', 'secondary_pump_power',
  'boiler_modulation', 'boiler_flue_temp', 'boiler_status', 'pellet_level', 'oil_tank_level',
] as const;
export type RoleName = (typeof ROLES)[number];

export type ZoneType = 'underfloor' | 'radiator' | 'fan_coil';
export const ZONE_TYPES: ZoneType[] = ['underfloor', 'radiator', 'fan_coil'];
export type Circuit = 'mixed' | 'direct';
export const CIRCUITS: Circuit[] = ['mixed', 'direct'];
export const defaultCircuit = (t: ZoneType): Circuit => (t === 'underfloor' ? 'mixed' : 'direct');

export interface ZoneConfig {
  name: string;
  type: ZoneType;
  circuit: Circuit;
  control?: string;
  valve?: string;
  temperature?: string;
}

export interface ThresholdRule { entity: string; above: number }

/** Fuel of the boiler the heat pump is compared with (an electric boiler burns nothing to compare with). */
export type Fuel = 'gas' | 'oil' | 'pellet';
import { parseView, type CameraView } from './camera-view';

/** Fuel of the plant's own boiler (source 'boiler' or 'hybrid'): sets its look, readings and fuel units. */
export const BOILER_FUELS = ['gas', 'oil', 'pellet', 'electric'] as const;
export type BoilerFuel = typeof BOILER_FUELS[number];

export interface HeatPumpCardConfig {
  type?: string;
  template: TemplateId;
  view: 'status' | 'plant';
  overview?: boolean;
  /** Display only. State and configured thresholds use Celsius. */
  temperature_unit: TemperatureUnit;
  /** Card language: 'auto' follows Home Assistant (and the card's language button). */
  language: 'auto' | 'en' | 'el';
  /** Default 3D view for everyone; a view saved on a device wins there. Absent = the standard view. */
  camera?: CameraView;
  preset: string;
  unit: { kind: 'split' | 'monobloc' };
  dhw: { litres: number; immersion: boolean; enabled: boolean };
  buffer: { litres: number };
  inline_volumiser: boolean;
  separator: Separator;
  source: HeatSource;
  /** The plant's boiler: fuel (default gas), price per unit of its fuel-use sensor, currency (default: flat_rate's). */
  boiler: { fuel: BoilerFuel; price?: number; currency?: string };
  efficiency: {
    scope?: string;
    defrost: 'included' | 'excluded' | 'unknown';
    water: boolean;
    heat_pump_only: boolean;
    flat_rate?: { price: number; currency: string };
    /** Savings vs a boiler: gas price per kWh, oil price per litre, pellet price per kg. Present only with a price. */
    compare?: { fuel: Fuel; price: number; efficiency: number };
    /** Per period: heat and electricity meters, a cost sensor, and the boiler's fuel-use sensor. */
    periods: Partial<Record<CopPeriod, EnergyPair & { cost?: string; fuel?: string }>>;
  };
  /** Live alerts in the attention banner (the M1 sensor check is not affected by `enabled`). */
  alerts: { enabled: boolean; stale_minutes: number; low_dt: number; backup_heater: boolean; defrost: boolean };
  mixing_valve: boolean;
  secondary_pump: boolean;
  /** Heat emitters, one entry per zone (max 8). Legacy `emitters`/`entities.zones` lists are migrated into this. */
  zones: ZoneConfig[];
  /** Settings for the direct (unmixed) heating circuit. */
  circuits: { direct: { pump?: string; running_above: number; flow_temp?: string } };
  /** Role → entity id. */
  entities: Partial<Record<RoleName, string>>;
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

/** Legacy (pre-`zones:`) keys to a zone list: emitters.underfloor names + entities.zones/zone_temps, emitters.fan_coils names.
 *  Tolerant of ragged lists (missing entries are left out); validateConfig enforces the length checks. */
export function legacyZones(r: Raw): ZoneConfig[] {
  const em = obj(r.emitters);
  const ent = obj(r.entities);
  const underfloor: string[] = Array.isArray(em.underfloor) ? em.underfloor.map(String) : [];
  const fanCoils: string[] = Array.isArray(em.fan_coils) ? em.fan_coils.map(String) : [];
  const valves: string[] = Array.isArray(ent.zones) ? ent.zones.map(String) : [];
  const temps: string[] = Array.isArray(ent.zone_temps) ? ent.zone_temps.map(String) : [];
  // v0.1.0 allowed 8 underfloor zones plus fan coils; keep the underfloor zones and drop the fan coils that no longer
  // fit under MAX_ZONES (more than 8 underfloor zones is still an error, raised by validateConfig).
  const keep = Math.max(0, MAX_ZONES - underfloor.length);
  return [
    ...underfloor.map((name, i): ZoneConfig => ({
      name, type: 'underfloor', circuit: 'mixed',
      ...(valves[i] ? { control: valves[i] } : {}),
      ...(temps[i] ? { temperature: temps[i] } : {}),
    })),
    ...fanCoils.slice(0, keep).map((name): ZoneConfig => ({ name, type: 'fan_coil', circuit: 'direct' })),
  ];
}

/** How many legacy fan coils legacyZones() drops to stay within MAX_ZONES. */
export function legacyFanCoilsDropped(r: Raw): number {
  const em = obj(r.emitters);
  const nUfh = Array.isArray(em.underfloor) ? em.underfloor.length : 0;
  const nFc = Array.isArray(em.fan_coils) ? em.fan_coils.length : 0;
  return Math.max(0, nFc - Math.max(0, MAX_ZONES - nUfh));
}

export function validateConfig(raw: unknown): HeatPumpCardConfig {
  const r = { ...obj(raw) };
  if (r.view === 'status' && r.template === undefined) r.template = 'buffered';
  if (!r.template) throw new Error('Heat Pump 3D Card: "template" is required.');
  if (!TEMPLATES.includes(r.template)) {
    throw new Error(`Heat Pump 3D Card: unknown template "${r.template}". Use one of: ${TEMPLATES.join(', ')}.`);
  }

  const ent = obj(r.entities);
  const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

  let zones: ZoneConfig[];
  // An empty `zones: []` (the stub config) does not shadow legacy keys; the editor's zonesOf() follows the same rule.
  if (Array.isArray(r.zones) && r.zones.length > 0) {
    zones = r.zones.map((zr: unknown, i: number) => {
      const z = obj(zr);
      const name = String(z.name ?? '');
      const type = z.type ?? 'underfloor';
      if (!ZONE_TYPES.includes(type)) {
        throw new Error(`Heat Pump 3D Card: zone ${i + 1} ("${name}") has unknown type "${type}" — use underfloor, radiator or fan_coil.`);
      }
      const circuit = z.circuit ?? defaultCircuit(type);
      if (!CIRCUITS.includes(circuit)) {
        throw new Error(`Heat Pump 3D Card: zone ${i + 1} ("${name}") has unknown circuit "${circuit}" — use mixed or direct.`);
      }
      const out: ZoneConfig = { name, type, circuit };
      for (const k of ['control', 'valve', 'temperature'] as const) {
        const v = str(z[k]);
        if (v) out[k] = v;
      }
      return out;
    });
  } else {
    // Legacy shape: emitters.underfloor names + entities.zones / zone_temps lists, emitters.fan_coils names.
    const nNames = Array.isArray(obj(r.emitters).underfloor) ? obj(r.emitters).underfloor.length : 0;
    const nValves = Array.isArray(ent.zones) ? ent.zones.length : 0;
    if (nValves !== nNames) {
      throw new Error(
        `Heat Pump 3D Card: ${nNames} underfloor zone names but ${nValves} zone entities — they must match.`,
      );
    }
    const nTemps = Array.isArray(ent.zone_temps) ? ent.zone_temps.length : 0;
    if (nTemps && nTemps !== nNames) {
      throw new Error(
        `Heat Pump 3D Card: ${nNames} underfloor zones but ${nTemps} zone temperature entities — they must match.`,
      );
    }
    zones = legacyZones(r);
    const dropped = legacyFanCoilsDropped(r);
    if (dropped > 0 && zones.length <= MAX_ZONES) {
      console.warn(`Heat Pump 3D Card: at most ${MAX_ZONES} zones — dropped ${dropped} fan coil${dropped === 1 ? '' : 's'} from the legacy emitters.fan_coils list.`);
    }
  }
  if (zones.length > MAX_ZONES) {
    throw new Error(`Heat Pump 3D Card: at most ${MAX_ZONES} zones (got ${zones.length}).`);
  }

  const direct = obj(obj(r.circuits).direct);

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
  const efficiency = obj(r.efficiency);
  const rate = obj(efficiency.flat_rate);
  const currency = str(rate.currency)?.trim().toUpperCase();
  const flatRate = typeof rate.price === 'number' && Number.isFinite(rate.price) && rate.price >= 0
    && currency && /^[A-Z]{3}$/.test(currency) ? { price: rate.price, currency } : undefined;
  const periods = obj(efficiency.periods);
  const cmp = obj(efficiency.compare);
  const inRange = (v: unknown, lo: number, hi: number, loOpen = false): v is number =>
    typeof v === 'number' && Number.isFinite(v) && (loOpen ? v > lo : v >= lo) && v <= hi;
  const cmpFuel: Fuel = cmp.fuel === 'oil' || cmp.fuel === 'pellet' ? cmp.fuel : 'gas';
  const compare = typeof cmp.price === 'number' && Number.isFinite(cmp.price) && cmp.price > 0
    ? { fuel: cmpFuel, price: cmp.price,
      efficiency: inRange(cmp.efficiency, 0.3, 1.1) ? cmp.efficiency : cmpFuel === 'pellet' ? 0.85 : 0.9 }
    : undefined;
  const bo = obj(r.boiler);
  const boilerCurrency = str(bo.currency)?.trim().toUpperCase();
  const boiler: HeatPumpCardConfig['boiler'] = {
    fuel: BOILER_FUELS.includes(bo.fuel) ? bo.fuel : 'gas',
    ...(typeof bo.price === 'number' && Number.isFinite(bo.price) && bo.price > 0 ? { price: bo.price } : {}),
    ...(boilerCurrency && /^[A-Z]{3}$/.test(boilerCurrency) ? { currency: boilerCurrency } : {}),
  };
  const al = obj(r.alerts);
  const camera = parseView(r.camera);

  return {
    type: r.type,
    template: r.template,
    view: r.view === 'status' ? 'status' : 'plant',
    overview: r.overview === true,
    temperature_unit: r.temperature_unit === 'F' ? 'F' : 'C',
    language: r.language === 'en' || r.language === 'el' ? r.language : 'auto',
    ...(camera ? { camera } : {}),
    preset: typeof r.preset === 'string' ? r.preset : 'generic',
    unit: { kind: obj(r.unit).kind === 'monobloc' ? 'monobloc' : 'split' },
    dhw: {
      litres: Number(obj(r.dhw).litres) || 300,
      immersion: obj(r.dhw).immersion === true,
      enabled: r.template === 'buffered' || ((r.template === 'direct' || isSchematicTemplate(r.template)) && obj(r.dhw).enabled === true),
    },
    buffer: { litres: Number(obj(r.buffer).litres) || 500 },
    inline_volumiser: r.template === 'direct' && r.inline_volumiser === true,
    separator: r.template === 'separated' && SEPARATORS.includes(r.separator) ? r.separator : 'buffer',
    source: r.template === 'separated' && HEAT_SOURCES.includes(r.source) ? r.source : 'heat_pump',
    boiler,
    efficiency: {
      scope: str(efficiency.scope)?.trim() || undefined,
      defrost: efficiency.defrost === 'included' || efficiency.defrost === 'excluded' ? efficiency.defrost : 'unknown',
      water: efficiency.water === true,
      heat_pump_only: efficiency.heat_pump_only === true,
      ...(flatRate ? { flat_rate: flatRate } : {}),
      ...(compare ? { compare } : {}),
      periods: Object.fromEntries(COP_PERIODS.flatMap((period) => {
        const pair = obj(periods[period]);
        const heat = str(pair.heat);
        const electricity = str(pair.electricity);
        const cost = str(pair.cost)?.trim() || undefined;
        const fuel = str(pair.fuel);
        return heat || electricity || cost || fuel
          ? [[period, { heat, electricity, ...(cost ? { cost } : {}), ...(fuel ? { fuel } : {}) }]] : [];
      })),
    },
    alerts: {
      enabled: al.enabled !== false,
      stale_minutes: inRange(al.stale_minutes, 5, 1440) ? al.stale_minutes : 60,
      low_dt: inRange(al.low_dt, 0, 20, true) ? al.low_dt : 2,
      backup_heater: al.backup_heater !== false,
      defrost: al.defrost !== false,
    },
    mixing_valve: r.mixing_valve === true,
    secondary_pump: r.secondary_pump !== false && (r.template === 'buffered' || r.template === 'heating_only' || r.template === 'separated'),
    zones,
    circuits: {
      direct: {
        ...(str(direct.pump) ? { pump: str(direct.pump) } : {}),
        running_above: typeof direct.running_above === 'number' ? direct.running_above : 20,
        ...(str(direct.flow_temp) ? { flow_temp: str(direct.flow_temp) } : {}),
      },
    },
    entities: Object.fromEntries(ROLES.filter((k) => typeof ent[k] === 'string' && ent[k]).map((k) => [k, ent[k] as string])),
    statistics,
    rules: {
      compressor_on: thr(rules.compressor_on, 'power', 300),
      secondary_running: thr(rules.secondary_running, 'secondary_pump_power', 20),
      diverter: {
        entity: typeof div.entity === 'string' ? div.entity : 'duty',
        dhw_when: Array.isArray(div.dhw_when) ? div.dhw_when.map(String) : ['DHW'],
      },
      flow_rate_lpm: typeof rules.flow_rate_lpm === 'number' && Number.isFinite(rules.flow_rate_lpm) && rules.flow_rate_lpm > 0
        ? rules.flow_rate_lpm : undefined,
    },
  };
}

/** Direct/heating-only layouts have one primary route unless a cylinder adds a second. */
export const hasSinglePrimaryRoute = (cfg: Pick<HeatPumpCardConfig, 'template' | 'dhw'>) =>
  cfg.template !== 'buffered' && !cfg.dhw.enabled;

