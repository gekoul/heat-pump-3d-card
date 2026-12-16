import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const yml = readFileSync('.github/workflows/release.yml', 'utf8');

describe('release workflow', () => {
  it('suffixed_versions_are_prereleases', () => {
    expect(yml).toContain('flags=(--latest)');
    expect(yml).toContain('if [[ "$version" == *-* ]]; then flags=(--prerelease --latest=false); fi');
    const create = yml.slice(yml.indexOf('gh release create'));
    expect(create).toContain('dist/heat-pump-3d-card.js');
    expect(create).toContain('--target "$GITHUB_SHA"');
    expect(create).toContain('--generate-notes');
    expect(create).toContain('"${flags[@]}"');
    expect(create.split('\n')[1]).not.toMatch(/--latest\s*$/);
  });
});
