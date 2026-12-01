// Copy the shipped models (assets/*.glb + manifest.json) next to the built bundle (dist/assets/), so the card
// finds them at ./assets/ relative to its own JS — under /hacsfiles/<repo>/ or /local/<folder>/ alike.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function copyAssets(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  const files = readdirSync(srcDir).filter((f) => f.endsWith('.glb') || f === 'manifest.json');
  for (const f of files) copyFileSync(join(srcDir, f), join(dstDir, f));
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const files = copyAssets(join(root, 'assets'), join(root, 'dist', 'assets'));
  console.log(`copied ${files.length} asset files to dist/assets/`);
}
