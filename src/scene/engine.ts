import type { HeatPumpCardConfig } from '../config';
import type { PlantState } from '../state/derive';

export interface Engine {
  apply(s: PlantState): void;
  dispose(): void;
  onPick(cb: (role: string) => void): void;
}

export interface EngineOptions {
  /** Base URL for the GLB files (default: `assets/` next to the card's JS). */
  assetBase?: string;
}

/** Lazily loads the three.js runtime (a separate chunk) and builds the scene into `host`. */
export async function createEngine(host: HTMLElement, cfg: HeatPumpCardConfig, opts: EngineOptions = {}): Promise<Engine> {
  const runtime = await import('./runtime');
  return runtime.createRuntime(host, cfg, opts);
}
