import { Vector3 } from 'three';
import { tankHeightForLitres } from '../src/scene/tanks';
import { routePipe } from '../src/scene/pipes';
import { manifoldLength, MANIFOLD_END } from '../src/scene/layout-t1';

describe('scene geometry', () => {
  it('tank_height_300l', () => {
    expect(tankHeightForLitres(300, 0.66)).toBeCloseTo(0.877, 2);
    expect(tankHeightForLitres(500, 0.86)).toBeCloseTo(0.861, 2);
  });

  it('manifold_length', () => {
    expect(manifoldLength(4)).toBeCloseTo(0.4 + 2 * MANIFOLD_END, 6);
    expect(manifoldLength(8)).toBeCloseTo(0.8 + 2 * MANIFOLD_END, 6);
  });

  it('route_is_orthogonal', () => {
    const from = new Vector3(0, 1, 0), to = new Vector3(1.2, 0.3, -0.5);
    const pts = routePipe(from, new Vector3(0, -1, 0), to, new Vector3(-1, 0, 0), 0.08);
    expect(pts[0].equals(from)).toBe(true);
    expect(pts[pts.length - 1].equals(to)).toBe(true);
    for (let i = 1; i < pts.length; i++) {
      const d = pts[i].clone().sub(pts[i - 1]);
      const nonZero = [d.x, d.y, d.z].filter((v) => Math.abs(v) > 1e-9).length;
      expect(nonZero, `segment ${i} is not axis-aligned`).toBe(1);
    }
  });

  it('route_drops_first_when_order_starts_with_y', () => {
    const from = new Vector3(0, 0.5, -2), to = new Vector3(1, 0.07, 0.5);
    const pts = routePipe(from, new Vector3(0, -1, 0), to, new Vector3(0, 0, -1), 0.08, ['y', 'x', 'z']);
    // after the port lead the pipe reaches floor height before moving sideways
    const firstSideways = pts.findIndex((p, i) => i > 0 && Math.abs(p.x - pts[i - 1].x) > 1e-9);
    expect(pts[firstSideways - 1].y).toBeCloseTo(to.y, 6);
  });

  it('route_leaves_and_enters_along_port_directions', () => {
    const from = new Vector3(0, 1, 0), to = new Vector3(1, 1, 0);
    const pts = routePipe(from, new Vector3(0, -1, 0), to, new Vector3(0, -1, 0), 0.08);
    expect(pts[1].y).toBeLessThan(from.y);            // first leg goes down out of the port
    expect(pts[pts.length - 2].y).toBeLessThan(to.y);  // last leg comes up into the port
  });
});
