/** Pure helpers for the options editor: immutable updates that keep YAML-only keys, aligned list rows, form schemas. */
import { en, type TKey } from '../i18n/en';
import { COP_PERIODS, COP_PERIOD_LABELS,
  defaultCircuit, legacyZones, MAX_STATISTICS, MAX_ZONES, type BoilerFuel, type Circuit, type RoleName, type ZoneType,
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
export function withZones(c: Raw, zones: Raw[]): Raw {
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

/** `label` is the English text; `key` names its translation (the editor shows `key` in the card's language). */
export interface FormField { name: string; label: string; key?: TKey; selector: Raw }
export interface TabField { field: FormField; path: Path; list?: boolean }
export interface TabSection { title?: string; titleKey?: TKey; fields: TabField[] }

const ent = (role: RoleName, key: TKey, domain: string[]): TabField =>
  ({ field: { name: role, label: en[key], key, selector: { entity: { domain } } }, path: ['entities', role] });
const num = (name: string, key: TKey, path: Path, min: number, max: number, step: number): TabField =>
  ({ field: { name, label: en[key], key, selector: { number: { min, max, step, mode: 'box' } } }, path });
const bool = (name: string, key: TKey, path: Path): TabField =>
  ({ field: { name, label: en[key], key, selector: { boolean: {} } }, path });

/** The boiler's price (labelled per fuel: per the unit of its fuel-use sensor) and currency. */
export const boilerCostFields = (fuel: BoilerFuel): TabSection[] => [{ title: en['f.boilerCost'], titleKey: 'f.boilerCost', fields: [
  num('boiler_price', `f.boiler_price.${fuel}`, ['boiler', 'price'], 0, 100000, 0.0001),
  { field: { name: 'boiler_currency', label: en['f.boiler_currency'], key: 'f.boiler_currency', selector: { text: {} } },
    path: ['boiler', 'currency'] },
] }];

export const BOILER_FIELDS: TabSection[] = [{ title: en['f.boilerReadings'], titleKey: 'f.boilerReadings', fields: [
  ent('boiler_running', 'f.boiler_running', ['binary_sensor', 'switch', 'sensor']),
  ent('boiler_pump', 'f.boiler_pump', ['binary_sensor', 'switch', 'sensor']),
  ent('boiler_supply', 'f.boiler_supply', ['sensor']),
  ent('boiler_return', 'f.boiler_return', ['sensor']),
  ent('boiler_fuel_energy', 'f.boiler_fuel_energy', ['sensor']),
  ent('boiler_electricity', 'f.boiler_electricity', ['sensor']),
  ent('boiler_modulation', 'f.boiler_modulation', ['sensor']),
  ent('boiler_flue_temp', 'f.boiler_flue_temp', ['sensor']),
  ent('boiler_status', 'f.boiler_status', ['sensor']),
  ent('pellet_level', 'f.pellet_level', ['sensor']),
  ent('oil_tank_level', 'f.oil_tank_level', ['sensor']),
] }];

/** Live-alert settings, shown at the end of the Check tab. */
export const ALERT_FIELDS: TabSection[] = [{ title: en['f.alerts'], titleKey: 'f.alerts', fields: [
  bool('alerts_enabled', 'f.alerts_enabled', ['alerts', 'enabled']),
  num('stale_minutes', 'f.stale_minutes', ['alerts', 'stale_minutes'], 5, 1440, 5),
  num('low_dt', 'f.low_dt', ['alerts', 'low_dt'], 0.5, 20, 0.5),
  bool('alert_backup', 'f.alert_backup', ['alerts', 'backup_heater']),
  bool('alert_defrost', 'f.alert_defrost', ['alerts', 'defrost']),
] }];

export const TABS = ['heat_pump', 'tanks', 'circuits', 'zones', 'stats', 'efficiency', 'check'] as const;
export type TabId = (typeof TABS)[number];

/** Field groups for the form-driven tabs (Zones and Floor stats are list editors, built by hand). */
export const TAB_FIELDS: Record<'heat_pump' | 'tanks' | 'circuits' | 'efficiency', TabSection[]> = {
  efficiency: [
    { title: en['f.meterScope'], titleKey: 'f.meterScope', fields: [
      bool('heat_pump_only', 'f.heat_pump_only', ['efficiency', 'heat_pump_only']),
      { field: { name: 'scope', label: en['f.scope'], key: 'f.scope', selector: { text: {} } }, path: ['efficiency', 'scope'] },
      { field: { name: 'defrost', label: en['f.defrost'], key: 'f.defrost', selector: { select: { mode: 'dropdown', options: [
        { value: 'unknown', label: en['f.defrost.unknown'], key: 'f.defrost.unknown' }, { value: 'included', label: en['f.defrost.included'], key: 'f.defrost.included' }, { value: 'excluded', label: en['f.defrost.excluded'], key: 'f.defrost.excluded' },
      ] } } }, path: ['efficiency', 'defrost'] },
    ] },
    { title: en['f.liveFromFlow'], titleKey: 'f.liveFromFlow', fields: [
      ent('primary_flow_rate', 'f.primary_flow_rate', ['sensor']),
      bool('water', 'f.water', ['efficiency', 'water']),
    ] },
    { title: en['f.flatRate'], titleKey: 'f.flatRate', fields: [
      num('flat_rate_price', 'f.flat_rate_price', ['efficiency', 'flat_rate', 'price'], 0, 1000000, 0.0000001),
      { field: { name: 'flat_rate_currency', label: en['f.flat_rate_currency'], key: 'f.flat_rate_currency', selector: { text: {} } },
        path: ['efficiency', 'flat_rate', 'currency'] },
    ] },
    { title: en['f.compare'], titleKey: 'f.compare', fields: [
      { field: { name: 'compare_fuel', label: en['f.compare_fuel'], key: 'f.compare_fuel', selector: { select: { mode: 'dropdown', options: [
        { value: 'gas', label: en['f.compare_fuel.gas'], key: 'f.compare_fuel.gas' }, { value: 'oil', label: en['f.compare_fuel.oil'], key: 'f.compare_fuel.oil' },
        { value: 'pellet', label: en['f.compare_fuel.pellet'], key: 'f.compare_fuel.pellet' },
      ] } } }, path: ['efficiency', 'compare', 'fuel'] },
      num('compare_price', 'f.compare_price', ['efficiency', 'compare', 'price'], 0, 100000, 0.0001),
      num('compare_efficiency', 'f.compare_efficiency', ['efficiency', 'compare', 'efficiency'], 0.3, 1.1, 0.01),
    ] },
    ...COP_PERIODS.map((period): TabSection => ({
      title: COP_PERIOD_LABELS[period],
      titleKey: `period.${period}` as const,
      fields: [
        { field: { name: 'heat', label: en['f.heat'], key: 'f.heat', selector: { entity: { domain: ['sensor'], device_class: ['energy'] } } },
          path: ['efficiency', 'periods', period, 'heat'] },
        { field: { name: 'electricity', label: en['f.electricity'], key: 'f.electricity', selector: { entity: { domain: ['sensor'], device_class: ['energy'] } } },
          path: ['efficiency', 'periods', period, 'electricity'] },
        { field: { name: 'cost', label: en['f.cost'], key: 'f.cost', selector: { entity: { domain: ['sensor'] } } },
          path: ['efficiency', 'periods', period, 'cost'] },
        // Shown only on boiler and hybrid plants (the editor filters it out otherwise).
        { field: { name: 'fuel', label: en['f.fuel'], key: 'f.fuel', selector: { entity: { domain: ['sensor'] } } },
          path: ['efficiency', 'periods', period, 'fuel'] },
      ],
    })),
  ],
  heat_pump: [
    { fields: [
      { field: { name: 'template', label: en['f.template'], key: 'f.template', selector: { select: { mode: 'dropdown', options: [
        { value: 'buffered', label: en['f.template.buffered'], key: 'f.template.buffered' },
        { value: 'direct', label: en['f.template.direct'], key: 'f.template.direct' },
        { value: 'separated', label: en['f.template.separated'], key: 'f.template.separated' },
        { value: 'heating_only', label: en['f.template.heating_only'], key: 'f.template.heating_only' }] } } }, path: ['template'] },
      { field: { name: 'unit_kind', label: en['f.unit_kind'], key: 'f.unit_kind', selector: { select: { mode: 'dropdown', options: [
        { value: 'split', label: en['f.unit_kind.split'], key: 'f.unit_kind.split' }, { value: 'monobloc', label: en['f.unit_kind.monobloc'], key: 'f.unit_kind.monobloc' }] } } }, path: ['unit', 'kind'] },
    ] },
    { title: en['f.readings'], titleKey: 'f.readings', fields: [
      ent('outdoor_temp', 'f.outdoor_temp', ['sensor', 'weather']),
      ent('power', 'f.power', ['sensor']),
      ent('flow_temp', 'f.flow_temp', ['sensor']),
      ent('flow_target', 'f.flow_target', ['sensor', 'number', 'input_number']),
      ent('return_temp', 'f.return_temp', ['sensor']),
      ent('heat_output', 'f.heat_output', ['sensor']),
      ent('cop', 'f.cop', ['sensor']),
    ] },
    { title: en['f.whatItIsDoing'], titleKey: 'f.whatItIsDoing', fields: [
      ent('duty', 'f.duty', ['sensor', 'select', 'input_select']),
      ent('diverter', 'f.diverter', ['binary_sensor', 'switch', 'sensor', 'valve']),
      ent('compressor_running', 'f.compressor_running', ['binary_sensor', 'switch', 'sensor']),
      ent('defrost', 'f.defrostSignal', ['binary_sensor', 'switch', 'sensor']),
      ent('auxiliary_heat', 'f.auxiliary_heat', ['binary_sensor', 'switch', 'sensor']),
      ent('primary_pump', 'f.primary_pump', ['binary_sensor', 'switch', 'sensor']),
      num('compressor_w', 'f.compressor_w', ['rules', 'compressor_on', 'above'], 0, 5000, 10),
      { field: { name: 'dhw_values', label: en['f.dhw_values'], key: 'f.dhw_values', selector: { text: {} } }, path: ['rules', 'diverter', 'dhw_when'], list: true },
      num('flow_rate_lpm', 'f.flow_rate_lpm', ['rules', 'flow_rate_lpm'], 0, 200, 1),
    ] },
  ],
  tanks: [
    { title: en['f.cylinderSection'], titleKey: 'f.cylinderSection', fields: [
      num('dhw_litres', 'f.dhw_litres', ['dhw', 'litres'], 80, 1000, 10),
      bool('immersion', 'f.immersion', ['dhw', 'immersion']),
      ent('dhw_top', 'f.dhw_top', ['sensor']),
      ent('dhw_bottom', 'f.dhw_bottom', ['sensor']),
    ] },
    { title: en['f.bufferSection'], titleKey: 'f.bufferSection', fields: [
      num('buffer_litres', 'f.buffer_litres', ['buffer', 'litres'], 25, 2000, 25),
      ent('buffer_top', 'f.buffer_top', ['sensor']),
      ent('buffer_bottom', 'f.buffer_bottom', ['sensor']),
    ] },
  ],
  circuits: [
    { title: en['f.mixedSection'], titleKey: 'f.mixedSection', fields: [
      bool('mixing_valve', 'f.mixing_valve', ['mixing_valve']),
      bool('secondary_pump', 'f.secondary_pump', ['secondary_pump']),
      ent('secondary_pump_running', 'f.secondary_pump_running', ['binary_sensor', 'switch']),
      ent('secondary_pump_power', 'f.secondary_pump_power', ['sensor']),
      num('secondary_w', 'f.secondary_w', ['rules', 'secondary_running', 'above'], 0, 500, 1),
    ] },
    { title: en['f.unmixedSection'], titleKey: 'f.unmixedSection', fields: [
      { field: { name: 'direct_pump', label: en['f.direct_pump'], key: 'f.direct_pump', selector: { entity: { domain: ['sensor', 'binary_sensor', 'switch', 'input_boolean'] } } }, path: ['circuits', 'direct', 'pump'] },
      num('direct_running_above', 'f.direct_running_above', ['circuits', 'direct', 'running_above'], 0, 500, 1),
      { field: { name: 'direct_flow_temp', label: en['f.direct_flow_temp'], key: 'f.direct_flow_temp', selector: { entity: { domain: ['sensor'] } } }, path: ['circuits', 'direct', 'flow_temp'] },
    ] },
  ],
};

export function getPath(obj: unknown, path: Path): unknown {
  return path.reduce<any>((o, k) => (o == null ? undefined : o[k as string]), obj);
}
