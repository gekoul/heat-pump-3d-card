import { en, type TKey } from '../i18n/en';

/** Key of the help text for a sensor role or another entity field (zone_control, heat, circuits.direct.pump…), if any.
 *  The texts live in the i18n tables (help.*). */
export function helpKey(name: string): TKey | undefined {
  const key = `help.${name}`;
  return key in en ? (key as TKey) : undefined;
}
