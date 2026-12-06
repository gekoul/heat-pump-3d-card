// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('HACS packaging', () => {
  it('points to the standalone dashboard release asset', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '..', 'hacs.json'), 'utf8'));
    expect(manifest.name).toBe('Heat Pump 3D Card');
    expect(manifest.filename).toBe('heat-pump-3d-card.js');
    expect(manifest.zip_release).toBeUndefined();
  });
});
