/** Pure helpers for the options editor: immutable updates that keep YAML-only keys, aligned list rows, form schemas. */
import { COP_PERIODS, COP_PERIOD_LABELS,
  defaultCircuit, legacyZones, MAX_STATISTICS, MAX_ZONES, type Circuit, type RoleName, type ZoneType,
} from '../config';

type Raw = Record<string, any>;
export type Path = (string | number)[];

/** Immutable deep set; untouched keys (including ones the editor doesn't know) are carried over. */
export function setPath(obj: unknown, path: Path, value: unknown): Raw {
  if (!path.length) return value as Raw;
  const [k, ...rest] = path;
  const src = (obj ?? (typeof k === 'number' ? [] : {})) as Raw;
  const copy: Raw = Array.isArray(src) ? [...src] : { ...src };
  copy[k as string] = setPath(src[k as string], rest, value);
  return copy;
}

/** Zones as the editor sees them: `zones` if non-empty, else built from the legacy keys (same mapping as validateConfig). */
export function zonesOf(c: Raw): Raw[] {
  return Array.isArray(c.zones) && c.zones.length > 0 ? c.zones : legacyZones(c);
}

/** Write `zones` and drop the legacy keys, so the editor only ever saves the new shape. */
function withZones(c: Raw, zones: Raw[]): Raw {
  const { emitters: _e, ...rest } = c;
  const { zones: _z, zone_temps: _t, ...ent } = (c.entities ?? {}) as Raw;
  return { ...rest, entities: ent, zones };
}

/** Add a zone named with the first unused "Zone n" (names stay unique; state keys reasons by name). No-op at 8. */
export function addZone(c: Raw): Raw {
  const zs = zonesOf(c);
  if (zs.length >= MAX_ZONES) return c;
  const used = new Set(zs.map((z) => z.name));
  let n = 1;
  while (used.has(`Zone ${n}`)) n++;
  return withZones(c, [...zs, { name: `Zone ${n}`, type: 'underfloor', circuit: 'mixed' }]);
}
export function removeZone(c: Raw, i: number): Raw {
  return withZones(c, zonesOf(c).filter((_, j) => j !== i));
}
export function moveZone(c: Raw, i: number, dir: -1 | 1): Raw {
  const zs = [...zonesOf(c)];
  const j = i + dir;
  if (i < 0 || i >= zs.length || j < 0 || j >= zs.length) return c;
  [zs[i], zs[j]] = [zs[j], zs[i]];
  return withZones(c, zs);
}
/** Set one field of one zone; an empty string removes it. */
export function setZoneField(c: Raw, i: number, field: string, value: unknown): Raw {
  const zs = zonesOf(c).map((z) => ({ ...z }));
  if (i < 0 || i >= zs.length) return c;
  if (value === '' || value === undefined) delete zs[i][field]; else zs[i][field] = value;
  return withZones(c, zs);
}
/** Change a zone's type: the circuit follows the new type's default only if it was still the old type's default; the valve is fan-coil only. */
export function setZoneType(c: Raw, i: number, type: ZoneType): Raw {
  const zs = zonesOf(c).map((z) => ({ ...z }));
  if (i < 0 || i >= zs.length) return c;
  const z = zs[i];
  const old = (z.type ?? 'underfloor') as ZoneType;
  if ((z.circuit ?? defaultCircuit(old)) === defaultCircuit(old)) z.circuit = defaultCircuit(type);
  z.type = type;
  if (type !== 'fan_coil') delete z.valve;
  return withZones(c, zs);
}
export const zonesOnCircuit = (c: Raw, circuit: Circuit): number =>
  zonesOf(c).filter((z) => (z.circuit ?? defaultCircuit((z.type ?? 'underfloor') as ZoneType)) === circuit).length;

/** Entity domains worth offering for a zone's control, by type. */
export const zoneEntityDomains = (type: ZoneType): string[] =>
  type === 'fan_coil'
    ? ['climate', 'fan', 'switch', 'binary_sensor', 'input_boolean', 'sensor']
    : ['binary_sensor', 'switch', 'valve', 'climate', 'input_boolean', 'sensor'];

/** Statistics rows: entity + optional name (max 8). */
export function addStat(c: Raw): Raw {
  const s = Array.isArray(c.statistics) ? c.statistics : [];
  return s.length >= MAX_STATISTICS ? c : setPath(c, ['statistics'], [...s, { entity: '' }]);
}
export function removeStat(c: Raw, i: number): Raw {
  const s: unknown[] = Array.isArray(c.statistics) ? c.statistics : [];
  return setPath(c, ['statistics'], s.filter((_, j) => j !== i));
}

export interface FormField { name: string; label: string; selector: Raw }
export interface TabField { field: FormField; path: Path; list?: boolean }
export interface TabSection { title?: string; fields: TabField[] }

const ent = (role: RoleName, label: string, domain: string[]): TabField =>
  ({ field: { name: role, label, selector: { entity: { domain } } }, path: ['entities', role] });
const num = (name: string, label: string, path: Path, min: number, max: number, step: number): TabField =>
  ({ field: { name, label, selector: { number: { min, max, step, mode: 'box' } } }, path });
const bool = (name: string, label: string, path: Path): TabField =>
  ({ field: { name, label, selector: { boolean: {} } }, path });

export const BOILER_FIELDS: TabSection[] = [{ title: 'Boiler readings', fields: [
  ent('boiler_running', 'Burner or electric heat running', ['binary_sensor', 'switch', 'sensor']),
  ent('boiler_pump', 'Boiler circulator running', ['binary_sensor', 'switch', 'sensor']),
  ent('boiler_supply', 'Boiler supply temperature', ['sensor']),
  ent('boiler_return', 'Boiler return temperature', ['sensor']),
  ent('boiler_fuel_energy', 'Boiler fuel energy (optional kWh counter)', ['sensor']),
  ent('boiler_electricity', 'Boiler electrical power (optional)', ['sensor']),
] }];

export const TABS = ['heat_pump', 'tanks', 'circuits', 'zones', 'stats', 'efficiency'] as const;
export type TabId = (typeof TABS)[number];

/** Field groups for the form-driven tabs (Zones and Floor stats are list editors, built by hand). */
export const TAB_FIELDS: Record<'heat_pump' | 'tanks' | 'circuits' | 'efficiency', TabSection[]> = {
  efficiency: [
    { title: 'Meter scope', fields: [
      bool('heat_pump_only', 'Hybrid systems: COP meters cover the heat pump alone', ['efficiency', 'heat_pump_only']),
      { field: { name: 'scope', label: 'Equipment included in the COP figures', selector: { text: {} } }, path: ['efficiency', 'scope'] },
      { field: { name: 'defrost', label: 'Defrost losses in the heat energy counters', selector: { select: { mode: 'dropdown', options: [
        { value: 'unknown', label: 'Unknown' }, { value: 'included', label: 'Included' }, { value: 'excluded', label: 'Excluded' },
      ] } } }, path: ['efficiency', 'defrost'] },
    ] },
    { title: 'Live thermal power from flow', fields: [
      ent('primary_flow_rate', 'Measured primary flow rate (optional)', ['sensor']),
      bool('water', 'Calculate thermal power with the water formula', ['efficiency', 'water']),
    ] },
    { title: 'Flat electricity rate (optional)', fields: [
      num('flat_rate_price', 'Price per kWh', ['efficiency', 'flat_rate', 'price'], 0, 1000000, 0.0000001),
      { field: { name: 'flat_rate_currency', label: 'Currency code (e.g. EUR)', selector: { text: {} } },
        path: ['efficiency', 'flat_rate', 'currency'] },
    ] },
    ...COP_PERIODS.map((period) => ({
      title: COP_PERIOD_LABELS[period],
      fields: [
        { field: { name: 'heat', label: 'Thermal energy counter', selector: { entity: { domain: ['sensor'], device_class: ['energy'] } } },
          path: ['efficiency', 'periods', period, 'heat'] },
        { field: { name: 'electricity', label: 'Electrical energy counter', selector: { entity: { domain: ['sensor'], device_class: ['energy'] } } },
          path: ['efficiency', 'periods', period, 'electricity'] },
        { field: { name: 'cost', label: 'Electricity cost for this period (optional)', selector: { entity: { domain: ['sensor'] } } },
          path: ['efficiency', 'periods', period, 'cost'] },
      ],
    })),
  ],
  heat_pump: [
    { fields: [
      { field: { name: 'template', label: 'Layout', selector: { select: { mode: 'dropdown', options: [
        { value: 'buffered', label: 'Buffer + hot water cylinder (T1)' },
        { value: 'direct', label: 'Direct to emitters (2D schematic)' },
        { value: 'separated', label: 'Hydraulically separated (2D schematic)' },
        { value: 'heating_only', label: 'Heating only (coming soon)' }] } } }, path: ['template'] },
      { field: { name: 'unit_kind', label: 'Heat pump type', selector: { select: { mode: 'dropdown', options: [
        { value: 'split', label: 'Split (outdoor + hydro unit)' }, { value: 'monobloc', label: 'Monobloc (coming soon)' }] } } }, path: ['unit', 'kind'] },
    ] },
    { title: 'Readings', fields: [
      ent('outdoor_temp', 'Outdoor temperature', ['sensor', 'weather']),
      ent('power', 'Electrical power (W or kW)', ['sensor']),
      ent('flow_temp', 'Supply water temperature', ['sensor']),
      ent('flow_target', 'Target supply temperature (optional)', ['sensor', 'number', 'input_number']),
      ent('return_temp', 'Return water temperature', ['sensor']),
      ent('heat_output', 'Heat output (optional)', ['sensor']),
      ent('cop', 'COP sensor (optional)', ['sensor']),
    ] },
    { title: 'What it is doing', fields: [
      ent('duty', 'Duty / mode sensor', ['sensor', 'select', 'input_select']),
      ent('diverter', '3-way valve feedback (optional)', ['binary_sensor', 'switch', 'sensor', 'valve']),
      ent('compressor_running', 'Compressor running signal (optional)', ['binary_sensor', 'switch', 'sensor']),
      ent('defrost', 'Defrost active (optional)', ['binary_sensor', 'switch', 'sensor']),
      ent('auxiliary_heat', 'Auxiliary heat active (optional)', ['binary_sensor', 'switch', 'sensor']),
      ent('primary_pump', 'Primary pump (optional)', ['binary_sensor', 'switch', 'sensor']),
      num('compressor_w', 'Compressor is on above (W)', ['rules', 'compressor_on', 'above'], 0, 5000, 10),
      { field: { name: 'dhw_values', label: 'Duty values that mean hot water (comma separated)', selector: { text: {} } }, path: ['rules', 'diverter', 'dhw_when'], list: true },
      num('flow_rate_lpm', 'Fixed primary flow (L/min, optional estimate)', ['rules', 'flow_rate_lpm'], 0, 200, 1),
    ] },
  ],
  tanks: [
    { title: 'Hot water cylinder', fields: [
      num('dhw_litres', 'Hot water cylinder (litres)', ['dhw', 'litres'], 80, 1000, 10),
      bool('immersion', 'Immersion heater', ['dhw', 'immersion']),
      ent('dhw_top', 'Hot water cylinder — top', ['sensor']),
      ent('dhw_bottom', 'Hot water cylinder — bottom', ['sensor']),
    ] },
    { title: 'Buffer', fields: [
      num('buffer_litres', 'Buffer (litres)', ['buffer', 'litres'], 25, 2000, 25),
      ent('buffer_top', 'Buffer — top', ['sensor']),
      ent('buffer_bottom', 'Buffer — bottom', ['sensor']),
    ] },
  ],
  circuits: [
    { title: 'Mixed circuit', fields: [
      bool('mixing_valve', 'Mixing valve', ['mixing_valve']),
      bool('secondary_pump', 'Secondary circulator', ['secondary_pump']),
      ent('secondary_pump_running', 'Secondary pump running signal (optional)', ['binary_sensor', 'switch']),
      ent('secondary_pump_power', 'Secondary pump power (W)', ['sensor']),
      num('secondary_w', 'Secondary pump is running above (W)', ['rules', 'secondary_running', 'above'], 0, 500, 1),
    ] },
    { title: 'Unmixed circuit', fields: [
      { field: { name: 'direct_pump', label: 'Unmixed circuit pump (power or on/off)', selector: { entity: { domain: ['sensor', 'binary_sensor', 'switch', 'input_boolean'] } } }, path: ['circuits', 'direct', 'pump'] },
      num('direct_running_above', 'Direct pump is running above (W)', ['circuits', 'direct', 'running_above'], 0, 500, 1),
      { field: { name: 'direct_flow_temp', label: 'Unmixed supply temperature (optional)', selector: { entity: { domain: ['sensor'] } } }, path: ['circuits', 'direct', 'flow_temp'] },
    ] },
  ],
};

export function getPath(obj: unknown, path: Path): unknown {
  return path.reduce<any>((o, k) => (o == null ? undefined : o[k as string]), obj);
}
