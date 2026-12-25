import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  clearView, loadView, parseView, poseOf, readPose, saveView, viewKey, withinPan, PAN_LIMIT, type CameraView,
} from '../src/camera-view';
import { validateConfig } from '../src/config';
import { cameraView } from '../src/scene/framing';

const VIEW: CameraView = { turn: 25, tilt: -8, zoom: 1.4, x: 0.5, y: 1.2, z: -0.3 };
const base = cameraView(true);

describe('camera view values', () => {
  it('fills_missing_values_with_the_standard_view', () => {
    expect(parseView({ y: 1.5 })).toEqual({ turn: 0, tilt: 0, zoom: 1, x: 0, y: 1.5, z: 0 });
  });
  it('standard_or_unusable_values_mean_no_view', () => {
    for (const raw of [undefined, null, 'x', [], {}, { zoom: 'big' }, { zoom: 1, turn: 0 }, { y: NaN }]) expect(parseView(raw)).toBeUndefined();
  });
  it('limits_values_so_the_model_cannot_be_lost', () => {
    const v = parseView({ turn: 9999, tilt: 500, zoom: 100, x: 99, y: -99, z: 99 })!;
    expect(v).toEqual({ turn: 180, tilt: 90, zoom: 4, x: PAN_LIMIT.x, y: -PAN_LIMIT.y, z: PAN_LIMIT.z });
  });
  it('a_pose_reads_back_as_the_same_view_at_any_card_width', () => {
    for (const fit of [12, 19.5]) {
      const pose = poseOf(VIEW, base, fit);
      const back = readPose(pose, base, fit);
      for (const k of Object.keys(VIEW) as (keyof CameraView)[]) expect(back[k]).toBeCloseTo(VIEW[k], 1);
    }
  });
  it('no_view_is_the_standard_direction_at_the_framed_distance', () => {
    const { pos, target } = poseOf(undefined, base, 15);
    expect(target).toEqual(base.target);
    expect(Math.hypot(...pos.map((p, i) => p - target[i]))).toBeCloseTo(15, 6);
    const dir = base.pos.map((p, i) => p - base.target[i]), len = Math.hypot(...dir);
    pos.forEach((p, i) => expect(p - target[i]).toBeCloseTo((dir[i] / len) * 15, 6));
  });
  it('turning_past_the_back_stays_within_half_a_turn', () => {
    const back = readPose(poseOf({ ...VIEW, turn: 179 }, base, 12), base, 12);
    expect(Math.abs(back.turn)).toBeLessThanOrEqual(180);
    expect(back.turn).toBeCloseTo(179, 1);
  });
  it('moving_stops_at_the_limits', () => {
    const t = base.target;
    expect(withinPan([t[0] + 50, t[1] - 50, t[2]], t)).toEqual([t[0] + PAN_LIMIT.x, t[1] - PAN_LIMIT.y, t[2]]);
    expect(withinPan([t[0] + 1, t[1], t[2]], t)).toEqual([t[0] + 1, t[1], t[2]]);
  });
});

describe('saved view storage', () => {
  beforeEach(() => localStorage.clear());
  const key = viewKey({ template: 'buffered', source: 'heat_pump' }, '/lovelace/heating');

  it('remembers_and_clears', () => {
    expect(loadView(key)).toBeUndefined();
    expect(saveView(key, VIEW)).toBe(true);
    expect(loadView(key)).toEqual(VIEW);
    clearView(key);
    expect(loadView(key)).toBeUndefined();
  });
  it('pages_and_layouts_keep_their_own_view', () => {
    saveView(key, VIEW);
    expect(loadView(viewKey({ template: 'buffered', source: 'heat_pump' }, '/lovelace/other'))).toBeUndefined();
    expect(loadView(viewKey({ template: 'separated', source: 'boiler' }, '/lovelace/heating'))).toBeUndefined();
  });
  it('broken_or_blocked_storage_is_harmless', () => {
    localStorage.setItem(key, '{oops');
    expect(loadView(key)).toBeUndefined();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(saveView(key, VIEW)).toBe(false);
    spy.mockRestore();
  });
  it('the_standard_view_can_be_saved_over_a_yaml_default', () => {
    const standard: CameraView = { turn: 0, tilt: 0, zoom: 1, x: 0, y: 0, z: 0 };
    saveView(key, standard);
    expect(loadView(key)).toEqual(standard);
  });
});

describe('camera config', () => {
  it('is_validated_and_absent_by_default', () => {
    expect(validateConfig({ template: 'buffered' }).camera).toBeUndefined();
    expect(validateConfig({ template: 'buffered', camera: { y: 1, zoom: 50 } }).camera).toEqual({ turn: 0, tilt: 0, zoom: 4, x: 0, y: 1, z: 0 });
  });
});
