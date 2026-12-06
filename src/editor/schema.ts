/** Pure helpers for the options editor: immutable updates that keep YAML-only keys, aligned list rows, form schemas. */
import { MAX_STATISTICS, MAX_UNDERFLOOR, ROLES, type RoleName } from '../config';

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

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (x == null ? '' : String(x))) : []);
const pad = (a: string[], n: number) => [...a.slice(0, n), ...Array(Math.max(0, n - a.length)).fill('')];

function zoneLists(c: Raw) {
  const names = list(c.emitters?.underfloor);
  return { names, valves: pad(list(c.entities?.zones), names.length), temps: pad(list(c.entities?.zone_temps), names.length) };
}
function withZones(c: Raw, names: string[], valves: string[], temps: string[]): Raw {
  let o = setPath(c, ['emitters', 'underfloor'], names);
  o = setPath(o, ['entities', 'zones'], valves);
  return setPath(o, ['entities', 'zone_temps'], temps);
}

/** Zone rows: name + valve entity + optional temperature entity, always the same length. */
export function addZone(c: Raw): Raw {
  const { names, valves, temps } = zoneLists(c);
  if (names.length >= MAX_UNDERFLOOR) return c;
  return withZones(c, [...names, `Zone ${names.length + 1}`], [...valves, ''], [...temps, '']);
}
export function removeZone(c: Raw, i: number): Raw {
  const { names, valves, temps } = zoneLists(c);
  const drop = <T,>(a: T[]) => a.filter((_, j) => j !== i);
  return withZones(c, drop(names), drop(valves), drop(temps));
}
export function moveZone(c: Raw, i: number, dir: -1 | 1): Raw {
  const j = i + dir;
  const { names, valves, temps } = zoneLists(c);
  if (j < 0 || j >= names.length) return c;
  const swap = <T,>(a: T[]) => { const b = [...a]; [b[i], b[j]] = [b[j], b[i]]; return b; };
  return withZones(c, swap(names), swap(valves), swap(temps));
}

/** Statistics rows: entity + optional name (max 8). */
export function addStat(c: Raw): Raw {
  const s = Array.isArray(c.statistics) ? c.statistics : [];
  return s.length >= MAX_STATISTICS ? c : setPath(c, ['statistics'], [...s, { entity: '' }]);
}
export function removeStat(c: Raw, i: number): Raw {
  const s: unknown[] = Array.isArray(c.statistics) ? c.statistics : [];
  return setPath(c, ['statistics'], s.filter((_, j) => j !== i));
}

/** Labels and sensible entity domains per sensor role (the editor shows one picker per role). */
export const ROLE_META: Record<RoleName, { label: string; domain: string[] }> = {
  outdoor_temp: { label: 'Outdoor temperature', domain: ['sensor', 'weather'] },
  flow_temp: { label: 'Flow temperature', domain: ['sensor'] },
  return_temp: { label: 'Return temperature', domain: ['sensor'] },
  power: { label: 'Electrical power (W or kW)', domain: ['sensor'] },
  heat_output: { label: 'Heat output (optional)', domain: ['sensor'] },
  cop: { label: 'COP sensor (optional)', domain: ['sensor'] },
  duty: { label: 'Duty / mode sensor', domain: ['sensor', 'select', 'input_select'] },
  diverter: { label: '3-way valve state (if no duty sensor)', domain: ['binary_sensor', 'switch', 'sensor'] },
  primary_pump: { label: 'Primary pump (optional)', domain: ['binary_sensor', 'switch', 'sensor'] },
  dhw_top: { label: 'Hot water cylinder — top', domain: ['sensor'] },
  dhw_bottom: { label: 'Hot water cylinder — bottom', domain: ['sensor'] },
  buffer_top: { label: 'Buffer — top', domain: ['sensor'] },
  buffer_bottom: { label: 'Buffer — bottom', domain: ['sensor'] },
  secondary_pump_power: { label: 'Secondary pump power (W)', domain: ['sensor'] },
};

export interface FormField { name: string; label: string; selector: Raw }

export const sensorSchema = (): FormField[] =>
  ROLES.map((r) => ({ name: r, label: ROLE_META[r].label, selector: { entity: { domain: ROLE_META[r].domain } } }));

/** Plant section: form field name → config path. */
export const PLANT_FIELDS: { field: FormField; path: Path }[] = [
  { field: { name: 'template', label: 'Layout', selector: { select: { mode: 'dropdown', options: [
    { value: 'buffered', label: 'Buffer + hot water cylinder (T1)' },
    { value: 'direct', label: 'Direct, no buffer (coming soon)' },
    { value: 'heating_only', label: 'Heating only (coming soon)' }] } } }, path: ['template'] },
  { field: { name: 'unit_kind', label: 'Heat pump type', selector: { select: { mode: 'dropdown', options: [
    { value: 'split', label: 'Split (outdoor + hydro unit)' }, { value: 'monobloc', label: 'Monobloc (coming soon)' }] } } }, path: ['unit', 'kind'] },
  { field: { name: 'dhw_litres', label: 'Hot water cylinder (litres)', selector: { number: { min: 80, max: 1000, step: 10, mode: 'box' } } }, path: ['dhw', 'litres'] },
  { field: { name: 'immersion', label: 'Immersion heater', selector: { boolean: {} } }, path: ['dhw', 'immersion'] },
  { field: { name: 'buffer_litres', label: 'Buffer (litres)', selector: { number: { min: 25, max: 2000, step: 25, mode: 'box' } } }, path: ['buffer', 'litres'] },
  { field: { name: 'mixing_valve', label: 'Mixing valve', selector: { boolean: {} } }, path: ['mixing_valve'] },
  { field: { name: 'secondary_pump', label: 'Secondary circulator', selector: { boolean: {} } }, path: ['secondary_pump'] },
];

export const RULE_FIELDS: { field: FormField; path: Path; list?: boolean }[] = [
  { field: { name: 'compressor_w', label: 'Compressor is on above (W)', selector: { number: { min: 0, max: 5000, step: 10, mode: 'box' } } }, path: ['rules', 'compressor_on', 'above'] },
  { field: { name: 'secondary_w', label: 'Secondary pump is running above (W)', selector: { number: { min: 0, max: 500, step: 1, mode: 'box' } } }, path: ['rules', 'secondary_running', 'above'] },
  { field: { name: 'dhw_values', label: 'Duty values that mean hot water (comma separated)', selector: { text: {} } }, path: ['rules', 'diverter', 'dhw_when'], list: true },
  { field: { name: 'flow_rate_lpm', label: 'Primary flow rate (L/min, optional — for heat output)', selector: { number: { min: 0, max: 200, step: 1, mode: 'box' } } }, path: ['rules', 'flow_rate_lpm'] },
];

export function getPath(obj: unknown, path: Path): unknown {
  return path.reduce<any>((o, k) => (o == null ? undefined : o[k as string]), obj);
}
