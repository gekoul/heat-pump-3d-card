// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error — plain ESM script without type declarations
import { copyAssets } from '../scripts/copy-assets.mjs';

const ROOT = join(__dirname, '..');

describe('packaging', () => {
  it('assets_copied_next_to_bundle', () => {
    const dst = mkdtempSync(join(tmpdir(), 'hp3d-'));
    copyAssets(join(ROOT, 'assets'), dst);
    const manifest = JSON.parse(readFileSync(join(ROOT, 'assets', 'manifest.json'), 'utf8')) as Record<string, unknown>;
    expect(existsSync(join(dst, 'manifest.json'))).toBe(true);
    for (const name of Object.keys(manifest)) expect(existsSync(join(dst, `${name}.glb`)), name).toBe(true);
  });

  it('hacs_json_valid', () => {
    const h = JSON.parse(readFileSync(join(ROOT, 'hacs.json'), 'utf8'));
    expect(h.filename).toBe('heat-pump-3d-card.js');
    expect(h.zip_release).toBe(true);
    expect(h.name).toBe('Heat Pump 3D Card');
  });
});
