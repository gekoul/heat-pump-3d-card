/** Water column height (m) for a vertical cylinder of the given inner diameter. */
export function tankHeightForLitres(litres: number, diameterM: number): number {
  const area = (Math.PI * diameterM * diameterM) / 4;
  return litres / 1000 / area;
}
