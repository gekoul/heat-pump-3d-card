/**
 * What the 2D schematic shows for a config and state, as pure data. Which equipment exists and which pipes carry water
 * come from the 3D scene's own rules (plantParts, primaryFlowOn, circuitFlowOn), so the two views always agree.
 */
import type { BoilerFuel, HeatPumpCardConfig, ZoneType } from '../config';
import { circuitFlowOn } from '../scene/circuits';
import { flameTarget } from '../scene/flame';
import { plantParts, primaryFlowOn, type PlantParts } from '../scene/plant';
import type { PlantState } from '../state/derive';
import { boilerReadings, boilerReadingText } from '../ui/boiler-readings';
import { formatTemp } from '../ui/format';
import { zoneChipActive, zoneChipText } from '../ui/zone-chip';
import { t, type Lang } from '../i18n';

export interface SchematicZone {
  /** Position in the configuration (the zone's role is `zone_<index>`), whatever order the zones are drawn in. */
  index: number;
  name: string;
  type: ZoneType;
  circuit: 'mixed' | 'direct' | 'primary';
  value: string;
  flowing: boolean;
  /** Really heating or cooling the room: a fan coil also needs its fan. */
  active: boolean;
  fanOn: boolean;
}
export interface SchematicReading { id: string; label: string; value: string; tone: 'hot' | 'cold' | 'plain' }
export interface SchematicModel {
  parts: PlantParts;
  mixingValve: boolean;
  fuel: BoilerFuel | null;
  cooling: boolean;
  /** Every primary pipe, circuit main and zone pipe (`zone_<i>_flow` / `_return`): water or refrigerant moving. */
  on: Record<string, boolean>;
  compressor: boolean;
  mixedPump: boolean;
  directPump: boolean;
  /** 0 (off or unknown) to 1. */
  flame: number;
  diverter: 'dhw' | 'heating' | null;
  temps: { outdoor: string; flow: string; ret: string; dhwTop: string; dhwBottom: string; bufTop: string; bufBottom: string };
  /** Measured water at the top and bottom of each tank (°C). */
  water: { dhw: [number | null, number | null]; buffer: [number | null, number | null] };
  /** The unmixed circuit's supply label; null without such a circuit. */
  directFlow: string | null;
  boilerReadings: SchematicReading[];
  pelletLevel: number | null;
  zones: SchematicZone[];
  /** Role → tapping it opens an entity. */
  roles: Record<string, boolean>;
}

const ROLES = ['outdoor', 'hydro', 'dhw', 'buffer', 'circulator', 'boiler'] as const;

/** The entity a tapped component opens (2D and 3D). */
export function roleEntity(cfg: HeatPumpCardConfig, role: string): string | undefined {
  const e = cfg.entities;
  const zone = /^zone_(\d+)$/.exec(role);
  if (zone) {
    const z = cfg.zones[Number(zone[1])];
    return z?.control ?? z?.temperature;
  }
  const entity: Record<string, string | undefined> = {
    outdoor: e.outdoor_temp, dhw: e.dhw_top, buffer: e.buffer_top, hydro: e.flow_temp, circulator: e.secondary_pump_power,
    boiler: e.boiler_running ?? e.boiler_supply,
  };
  return entity[role];
}

/** Before the first state arrives: the whole plant, nothing moving. */
const NO_FLOW = { compressor: null, primaryFlow: null, diverter: null, secondaryFlow: null, directFlow: null } as const;

export function buildModel(cfg: HeatPumpCardConfig, state: PlantState | undefined, lang: Lang): SchematicModel {
  const parts = plantParts(cfg);
  const s = state ?? NO_FLOW;
  const temps = state?.temps;
  const boiler = state?.boiler;
  const temp = (v: number | null | undefined) => (v == null ? '—' : formatTemp(v, lang, cfg.temperature_unit));
  const dash = (text: string) => (text === t(lang, 'common.noData') ? '—' : text);
  const zones = cfg.zones.map((z, index): SchematicZone => {
    const live = state?.zones[index];
    return {
      index, type: z.type, circuit: parts.ports[index].manifold,
      name: z.name.trim() || t(lang, 'common.zone', { n: index + 1 }),
      value: live ? dash(zoneChipText(z, live, lang, cfg.temperature_unit)) : '—',
      flowing: live?.flowing === true,
      active: zoneChipActive(live),
      fanOn: z.type === 'fan_coil' && (live?.fan ?? 0) > 0,
    };
  });
  const on: Record<string, boolean> = { ...circuitFlowOn(s), ...primaryFlowOn(parts, { ...s, boiler }) };
  for (const z of zones) on[`zone_${z.index}_flow`] = on[`zone_${z.index}_return`] = z.flowing;

  // A boiler source's supply and return are the plant's own Flow and Return; a hybrid's boiler shows them itself.
  const lines: SchematicReading[] = !parts.boiler || !parts.heatPump ? [] : [
    ...(cfg.entities.boiler_supply ? [{ id: 'boiler_supply', label: t(lang, 'chip.flow'), value: temp(boiler?.supply), tone: 'hot' as const }] : []),
    ...(cfg.entities.boiler_return ? [{ id: 'boiler_return', label: t(lang, 'chip.return'), value: temp(boiler?.ret), tone: 'cold' as const }] : []),
  ];
  const readings = !parts.boiler ? [] : boilerReadings(cfg).map((r): SchematicReading => ({
    id: r.role, label: t(lang, r.key), value: boiler ? dash(boilerReadingText(r.role, boiler, lang, cfg.temperature_unit)) : '—', tone: 'plain' }));

  return {
    parts, zones, on,
    mixingValve: cfg.mixing_valve && parts.mains.mixed.length > 0,
    fuel: parts.boiler ? cfg.boiler.fuel : null,
    cooling: state?.mode === 'cooling',
    compressor: s.compressor === true,
    mixedPump: s.secondaryFlow === true,
    directPump: s.directFlow === true,
    flame: flameTarget(boiler),
    diverter: s.diverter,
    temps: { outdoor: temp(temps?.outdoor), flow: temp(temps?.flow), ret: temp(temps?.ret), dhwTop: temp(temps?.dhwTop),
      dhwBottom: temp(temps?.dhwBottom), bufTop: temp(temps?.bufTop), bufBottom: temp(temps?.bufBottom) },
    water: { dhw: [temps?.dhwTop ?? null, temps?.dhwBottom ?? null], buffer: [temps?.bufTop ?? null, temps?.bufBottom ?? null] },
    // never guessed: no pump reading = "no data"
    directFlow: !parts.mains.direct.length ? null : s.directFlow === null ? t(lang, 'common.noData')
      : cfg.circuits.direct.flow_temp ? temp(temps?.direct) : t(lang, s.directFlow ? 'chip.running' : 'chip.off'),
    boilerReadings: [...lines, ...readings],
    pelletLevel: boiler?.pelletLevel ?? null,
    roles: Object.fromEntries([...ROLES, ...zones.map((z) => `zone_${z.index}`)].map((r) => [r, !!roleEntity(cfg, r)])),
  };
}
