import { Vector3 } from 'three';
import { tankHeightForLitres } from '../src/scene/tanks';
import { routePipe } from '../src/scene/pipes';
import { manifoldLength, MANIFOLD_END, TILE, tileLayout, circuitsInUse, PLACE, STATS_FLOOR, ROOM } from '../src/scene/layout-t1';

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

describe('tile layout', () => {
  it('eight_tiles_fit_two_rows', () => {
    const t = tileLayout(8);
    expect(t.map((x) => x.row)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    for (const { pos } of t) {
      expect(pos[0] - TILE.w / 2).toBeGreaterThan(STATS_FLOOR.x1);
      expect(pos[0] + TILE.w / 2).toBeLessThan(ROOM.x1);
      expect(pos[2] + TILE.d / 2).toBeLessThan(ROOM.z1);
      expect(pos[2] - TILE.d / 2 - TILE.stubT).toBeGreaterThan(PLACE.manifold.pos[2] + 0.3);
    }
    for (let i = 1; i < 4; i++) expect(t[i].pos[0] - t[i - 1].pos[0]).toBeGreaterThanOrEqual(TILE.w);
  });
  it('few_tiles_one_row', () => {
    expect(tileLayout(3).every((x) => x.row === 0)).toBe(true);
    expect(tileLayout(0)).toEqual([]);
  });
  it('circuits_in_use', () => {
    expect(circuitsInUse([])).toEqual({ mixed: true, direct: false });
    expect(circuitsInUse([{ circuit: 'direct' }])).toEqual({ mixed: false, direct: true });
    expect(circuitsInUse([{ circuit: 'mixed' }, { circuit: 'direct' }])).toEqual({ mixed: true, direct: true });
  });
  it('direct_circuit_parts_inside_room', () => {
    for (const p of Object.values(PLACE.direct)) { expect(p[0]).toBeGreaterThan(ROOM.x0); expect(p[0]).toBeLessThan(ROOM.x1); expect(p[2]).toBeGreaterThan(ROOM.z0); }
  });
  it('direct_circuit_parts_clear_of_tiles', () => {
    for (const p of Object.values(PLACE.direct)) {
      for (const t of tileLayout(8)) {
        const inside = Math.abs(p[0] - t.pos[0]) < TILE.w / 2 && p[2] > t.pos[2] - TILE.d / 2 - TILE.stubT && p[2] < t.pos[2] + TILE.d / 2;
        expect(inside).toBe(false);
      }
    }
  });
});
