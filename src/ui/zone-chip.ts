/** What a zone's floor chip shows, decided per zone. */
import type { ZoneConfig } from '../config';
import type { ZoneState } from '../state/derive';
import { formatTemp } from './format';

/** Room temperature when the zone has a temperature entity or a thermostat (climate control); else its state label. */
export function zoneChipText(c: ZoneConfig, z: ZoneState | undefined): string {
  if (!z) return 'off';
  const hasTemp = !!c.temperature || !!c.control?.startsWith('climate.');
  return hasTemp ? formatTemp(z.temp) : z.label;
}

/** Whether the zone is really delivering: water moving, and for a fan coil its fan turning too. */
export function zoneChipActive(z: ZoneState | undefined): boolean {
  if (!z?.flowing) return false;
  return z.type !== 'fan_coil' || (z.fan !== null && z.fan > 0);
}
