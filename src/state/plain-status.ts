/** One plain sentence saying what the plant is doing, without jargon (no COP, ΔT or DHW in the text). */
import type { HeatPumpCardConfig } from '../config';
import { formatNumber, t, type Lang, type TKey } from '../i18n';
import type { Mode, PlantState } from './derive';

export type StatusTone = 'active' | 'idle' | 'info' | 'warn' | 'none';
export interface PlainStatus { text: string; short: string; tone: StatusTone }

const WHAT: Record<Mode, { key: TKey; tone: StatusTone }> = {
  heating: { key: 'say.heating', tone: 'active' },
  dhw: { key: 'say.dhw', tone: 'active' },
  cooling: { key: 'say.cooling', tone: 'active' },
  defrost: { key: 'say.defrost', tone: 'info' },
  auxiliary: { key: 'say.auxiliary', tone: 'warn' },
  circulating: { key: 'say.circulating', tone: 'idle' },
  idle: { key: 'say.idle', tone: 'idle' },
  unknown: { key: 'say.waiting', tone: 'none' },
};

export function plainStatus(state: PlantState | undefined, cfg: HeatPumpCardConfig, lang: Lang): PlainStatus {
  if (!state) return { text: t(lang, 'say.waiting'), short: t(lang, 'say.waiting'), tone: 'none' };
  const mode = state.mode;
  // A boiler source speaks of the boiler; on a hybrid the boiler takes over the sentence while the heat pump rests.
  const boilerSpeaks = cfg.source === 'boiler' ? mode === 'heating' || mode === 'dhw'
    : cfg.source === 'hybrid' && state.boiler?.running === true && (mode === 'idle' || mode === 'circulating' || mode === 'unknown');
  const what = boilerSpeaks
    ? { key: (mode === 'dhw' || state.diverter === 'dhw' ? 'say.boilerDhw' : 'say.boilerHeating') as TKey, tone: 'active' as const }
    : WHAT[mode];
  const short = t(lang, what.key);
  const cop = state.kpi.cop;
  const text = !boilerSpeaks && cfg.source !== 'boiler' && cop !== null && (mode === 'heating' || mode === 'dhw')
    ? `${short} · ${t(lang, 'say.how', { cop: formatNumber(cop, 1, lang) })}`
    : short;
  return { text, short, tone: what.tone };
}
