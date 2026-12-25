import { PerspectiveCamera, Vector3 } from 'three';
import { FRAME_POINTS, FRAME_MARGIN, HOUSE_POINTS, cameraView, framedDistance, sceneDrop } from '../src/scene/framing';
import { CAMERA } from '../src/scene/layout-t1';

const baseDistance = new Vector3(...CAMERA.pos).distanceTo(new Vector3(...CAMERA.target));

/** Default camera pulled back along its view direction to `distance`, at `aspect`. */
function projectAll(aspect: number, distance: number): number[] {
  const target = new Vector3(...CAMERA.target);
  const pos = new Vector3(...CAMERA.pos).sub(target).setLength(distance).add(target);
  const cam = new PerspectiveCamera(CAMERA.fov, aspect, 0.1, 100);
  cam.position.copy(pos);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return FRAME_POINTS.map((p) => new Vector3(...p).project(cam).x);
}

describe('aspect-aware framing', () => {
  it('frame_points_span_outdoor_unit_to_eighth_tile', () => {
    const xs = FRAME_POINTS.map((p) => p[0]);
    expect(Math.min(...xs)).toBeLessThan(-5.5);   // outdoor unit's left side (x −5.1, 0.98 m wide)
    expect(Math.max(...xs)).toBeGreaterThan(6.5); // 8th tile's right edge (and the gap pipes beside it)
  });
  for (const aspect of [0.6, 1.0, 1.22, 16 / 9]) {
    it(`scene_fits_horizontally_at_aspect_${aspect.toFixed(2)}`, () => {
      for (const x of projectAll(aspect, framedDistance(aspect))) {
        expect(Math.abs(x)).toBeLessThanOrEqual(1 - FRAME_MARGIN + 1e-6);
      }
    });
  }
  it('desktop_framing_unchanged', () => {
    // 16:9 (the stage's aspect at 1280 × 800) already fits: the default camera distance is kept
    expect(framedDistance(16 / 9)).toBeCloseTo(baseDistance, 6);
  });
  it('narrow_pulls_back_monotonically', () => {
    const d = [0.6, 1.0, 1.22, 16 / 9].map((a) => framedDistance(a));
    expect(d[0]).toBeGreaterThan(d[1]);
    expect(d[1]).toBeGreaterThan(d[2]);
    expect(d[2]).toBeGreaterThan(d[3]);
  });
  it('framing_boiler_tighter', () => {
    for (const aspect of [0.6, 1.0, 16 / 9]) {
      const d = framedDistance(aspect, { outdoor: false });
      expect(d).toBeLessThan(framedDistance(aspect));
      const { pos, target } = cameraView(false);
      const t = new Vector3(...target);
      const cam = new PerspectiveCamera(CAMERA.fov, aspect, 0.1, 100);
      cam.position.copy(new Vector3(...pos).sub(t).setLength(d).add(t));
      cam.lookAt(t);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      for (const p of HOUSE_POINTS) expect(Math.abs(new Vector3(...p).project(cam).x)).toBeLessThanOrEqual(1 - FRAME_MARGIN + 1e-6);
    }
    expect(cameraView(true)).toEqual({ pos: CAMERA.pos, target: CAMERA.target });
  });
  it('narrow_cards_drop_the_scene_below_the_headline_numbers', () => {
    expect(sceneDrop(500)).toBeCloseTo(0.13, 6);
    expect(sceneDrop(760)).toBeCloseTo(0.13, 6);
    expect(sceneDrop(930)).toBeCloseTo(0.065, 6);
    expect(sceneDrop(1100)).toBe(0);
    expect(sceneDrop(1280)).toBe(0);
    expect(sceneDrop(0)).toBeCloseTo(0.13, 6);
  });
  it('degenerate_aspect_is_safe', () => {
    expect(Number.isFinite(framedDistance(0))).toBe(true);
    expect(framedDistance(Number.NaN)).toBeCloseTo(baseDistance, 6);
  });
});
