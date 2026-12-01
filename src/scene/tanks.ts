type RGB = [number, number, number];

/**
 * Writes per-vertex water colours into `out` (3 floats per vertex) and returns it — no allocation, so it can run
 * every frame on a wall tablet. Below the thermocline the water is `bottom`, above it `top`, blended over `soft`
 * (fractions of the water height).
 */
export function layerColors(out: Float32Array, ys: ArrayLike<number>, minY: number, maxY: number,
  top: RGB, bottom: RGB, thermocline: number, soft: number): Float32Array {
  const span = maxY - minY || 1;
  const e0 = thermocline - soft / 2, e1 = thermocline + soft / 2;
  for (let i = 0; i < ys.length; i++) {
    const t = (ys[i] - minY) / span;
    const x = Math.min(1, Math.max(0, (t - e0) / (e1 - e0)));
    const k = x * x * (3 - 2 * x); // smoothstep
    out[i * 3] = bottom[0] + (top[0] - bottom[0]) * k;
    out[i * 3 + 1] = bottom[1] + (top[1] - bottom[1]) * k;
    out[i * 3 + 2] = bottom[2] + (top[2] - bottom[2]) * k;
  }
  return out;
}

/** Water column height (m) for a vertical cylinder of the given inner diameter. */
export function tankHeightForLitres(litres: number, diameterM: number): number {
  const area = (Math.PI * diameterM * diameterM) / 4;
  return litres / 1000 / area;
}
