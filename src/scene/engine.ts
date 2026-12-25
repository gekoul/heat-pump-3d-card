import type { HeatPumpCardConfig } from '../config';
import type { CameraView } from '../camera-view';
import type { PlantState } from '../state/derive';

export interface Engine {
  apply(s: PlantState): void;
  dispose(): void;
  /** Go to `view` (the standard view without one). */
  resetView(view?: CameraView): void;
  /** The view shown now. */
  getView(): CameraView;
  onPick(cb: (role: string) => void): void;
}

export interface EngineOptions {
  /** Base URL for the GLB files (defaults to the bundled models). */
  assetBase?: string;
  onContextLost?: () => void;
  /** View to start from. */
  view?: CameraView;
  /** The user turned, zoomed or moved the picture. */
  onMoved?: () => void;
}

/** Loads the Three.js runtime and builds the scene into `host`. */
export async function createEngine(host: HTMLElement, cfg: HeatPumpCardConfig, opts: EngineOptions = {}): Promise<Engine> {
  const runtime = await import('./runtime');
  return runtime.createRuntime(host, cfg, opts);
}
