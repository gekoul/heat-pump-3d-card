import { Vector3 } from 'three';

/** Straight lead out of / into a port before the route turns. */
export const PORT_LEAD = 0.08;

/**
 * Orthogonal route from one port to another. Leaves `from` along `fromDir`, enters `to` against `toDir`
 * (toDir points out of the target port), and joins the two leads with axis-aligned legs: X, then Z, then Y.
 * Rounding of the bends (`corner`) is applied when the tube is built, not here.
 */
export type Axis = 'x' | 'y' | 'z';

export function routePipe(from: Vector3, fromDir: Vector3, to: Vector3, toDir: Vector3, _corner: number,
  order: Axis[] = ['x', 'z', 'y']): Vector3[] {
  const a = from.clone().addScaledVector(axisAligned(fromDir), PORT_LEAD);
  const b = to.clone().addScaledVector(axisAligned(toDir), PORT_LEAD);
  const pts = [from.clone(), a];
  const cur = a.clone();
  for (const axis of order) {
    if (Math.abs(cur[axis] - b[axis]) > 1e-9) {
      cur[axis] = b[axis];
      pts.push(cur.clone());
    }
  }
  pts.push(to.clone());
  return simplify(pts);
}

/** Snaps a direction to its dominant axis (ports are axis-aligned in our models). */
function axisAligned(d: Vector3): Vector3 {
  const ax = Math.abs(d.x), ay = Math.abs(d.y), az = Math.abs(d.z);
  if (ax >= ay && ax >= az) return new Vector3(Math.sign(d.x), 0, 0);
  if (ay >= az) return new Vector3(0, Math.sign(d.y), 0);
  return new Vector3(0, 0, Math.sign(d.z));
}

/** Drops duplicate points and merges collinear legs. */
export function simplify(pts: Vector3[]): Vector3[] {
  const out: Vector3[] = [];
  for (const p of pts) {
    if (out.length && out[out.length - 1].distanceTo(p) < 1e-9) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2], b = out[out.length - 1];
      const d1 = b.clone().sub(a).normalize(), d2 = p.clone().sub(b).normalize();
      if (d1.dot(d2) > 1 - 1e-9) { out[out.length - 1] = p.clone(); continue; }
    }
    out.push(p.clone());
  }
  return out;
}
