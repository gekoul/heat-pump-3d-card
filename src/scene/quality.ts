/** Adaptive quality: step rendering down on a struggling tablet, back up when there is headroom. */
export interface QualityLevel { pixelRatio: number; bloom: boolean; shadows: boolean }

/** Best first. Resolution goes first (biggest win, least visible), then glow, then shadows. */
export const QUALITY_LEVELS = (dpr: number): QualityLevel[] => [
  { pixelRatio: Math.min(dpr, 2), bloom: true, shadows: true },
  { pixelRatio: 1.5, bloom: true, shadows: true },
  { pixelRatio: 1, bloom: true, shadows: true },
  { pixelRatio: 1, bloom: false, shadows: true },
  { pixelRatio: 1, bloom: false, shadows: false },
];

const SLOW_MS = 36;      // below ~28 fps
const FAST_MS = 20;      // above 50 fps
const DOWN_AFTER = 2000; // ms of continuous slow frames
const UP_AFTER = 10000;  // ms of continuous fast frames
const HOLD = 10000;      // never change more than once per 10 s

export class QualityGovernor {
  index = 0;
  private t = 0;
  private lastChange = -Infinity;
  private slowMs = 0;
  private fastMs = 0;

  constructor(private readonly levels: QualityLevel[]) {}

  get level(): QualityLevel {
    return this.levels[this.index];
  }

  /** Feed the duration of each rendered frame; returns the new level when it changes, else null. */
  sample(frameMs: number): QualityLevel | null {
    this.t += frameMs;
    this.slowMs = frameMs > SLOW_MS ? this.slowMs + frameMs : 0;
    this.fastMs = frameMs < FAST_MS ? this.fastMs + frameMs : 0;
    const held = this.t - this.lastChange < HOLD;
    if (this.slowMs >= DOWN_AFTER && this.index < this.levels.length - 1 && !held) return this.change(+1);
    if (this.fastMs >= UP_AFTER && this.index > 0 && !held) return this.change(-1);
    return null;
  }

  private change(step: number): QualityLevel {
    this.index += step;
    this.lastChange = this.t;
    this.slowMs = 0;
    this.fastMs = 0;
    return this.level;
  }
}
