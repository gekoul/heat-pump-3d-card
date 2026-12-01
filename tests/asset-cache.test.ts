import { vi } from 'vitest';
import { loadModel, clearModelCache } from '../src/scene/assets';

const fakeGroup = () => {
  const g = { clone: vi.fn(() => ({ isClone: true })) };
  return g as unknown as import('three').Group;
};

describe('model cache', () => {
  beforeEach(() => clearModelCache());

  it('second_mount_uses_cache', async () => {
    const master = fakeGroup();
    const load = vi.fn(async () => master);
    const a = await loadModel('outdoor_split', '/assets/', load);
    const b = await loadModel('outdoor_split', '/assets/', load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith('/assets/outdoor_split.glb');
    expect(a).not.toBe(b);           // every mount gets its own deep clone
    expect(master.clone).toHaveBeenCalledWith(true);
  });

  it('failed_load_is_not_cached', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('outdoor_split.glb: 404'))
      .mockResolvedValueOnce(fakeGroup());
    await expect(loadModel('outdoor_split', '/assets/', load)).rejects.toThrow('404');
    await expect(loadModel('outdoor_split', '/assets/', load)).resolves.toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
