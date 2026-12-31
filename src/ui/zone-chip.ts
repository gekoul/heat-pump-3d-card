/** What a zone's floor chip shows, decided per zone. */
import type { ZoneConfig, TemperatureUnit } from '../config';
import type { ZoneState } from '../state/derive';
import { formatTemp } from './format';
import { t, type Lang } from '../i18n';

/** Room temperature when the zone has a temperature entity or a thermostat (climate control); else its state label. */
export function zoneChipText(c: ZoneConfig, z: ZoneState | undefined, lang: Lang = 'en', unit: TemperatureUnit = 'C'): string {
  if (!z) return t(lang, 'zone.off');
  const hasTemp = !!c.temperature || !!c.control?.startsWith('climate.');
  return hasTemp ? formatTemp(z.temp, lang, unit) : z.label;
}

/** Whether the zone is really delivering: water moving, and for a fan coil its fan turning too. */
export function zoneChipActive(z: ZoneState | undefined): boolean {
  if (!z?.flowing) return false;
  return z.type !== 'fan_coil' || (z.fan !== null && z.fan > 0);
}
