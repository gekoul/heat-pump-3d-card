// Compress raw Blender exports (blender/out/*.glb) into the shipped assets (assets/*.glb).
// Usage: node scripts/compress.mjs [name ...]
import { readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'blender', 'out');
const dst = join(root, 'assets');
mkdirSync(dst, { recursive: true });

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const only = process.argv.slice(2);
const files = readdirSync(src).filter((f) => f.endsWith('.glb') && (only.length === 0 || only.includes(basename(f, '.glb'))));
for (const f of files) {
  const doc = await io.read(join(src, f));
  // keepAttributes/keepLeaves: named empties (ports, animated parts) must survive pruning.
  await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(join(dst, f), doc);
  console.log(`${f}: ${(statSync(join(src, f)).size / 1024).toFixed(0)} KB → ${(statSync(join(dst, f)).size / 1024).toFixed(0)} KB`);
}
