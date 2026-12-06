import type { HeatPumpCardConfig } from '../config';
import type { PlantState } from '../state/derive';

export interface Engine {
  apply(s: PlantState): void;
  dispose(): void;
  resetView(): void;
  onPick(cb: (role: string) => void): void;
}

export interface EngineOptions {
  /** Base URL for the GLB files (defaults to the bundled models). */
  assetBase?: string;
  onContextLost?: () => void;
}

/** Loads the Three.js runtime and builds the scene into `host`. */
export async function createEngine(host: HTMLElement, cfg: HeatPumpCardConfig, opts: EngineOptions = {}): Promise<Engine> {
  const runtime = await import('./runtime');
  return runtime.createRuntime(host, cfg, opts);
}
