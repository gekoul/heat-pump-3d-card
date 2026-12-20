/** Render only when something on screen can change — an idle plant room costs the tablet nothing. */
export interface FrameInputs {
  /** any pipe/loop pulse is (still) moving */
  anyFlow: boolean;
  /** outdoor fan angular speed (rad/s), including spin-down */
  fanSpeed: number;
  /** the user is orbiting/zooming or damping is still settling */
  controlsMoving: boolean;
  /** a fan coil fan is turning (it can run with no water: fan-only mode) */
  fansSpinning: boolean;
  /** the burner flame is burning or still dying down (false under reduced motion) */
  flameAnimating: boolean;
  /** state/labels/size changed since the last frame */
  dirty: boolean;
}

const FAN_STOPPED = 0.01;

export function needsFrame(s: FrameInputs): boolean {
  return s.anyFlow || s.controlsMoving || s.dirty || s.fansSpinning || s.flameAnimating || s.fanSpeed > FAN_STOPPED;
}
