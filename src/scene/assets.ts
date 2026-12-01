import type { Group, Object3D } from 'three';

/**
 * Model cache shared by every card on the page: each GLB is fetched and decoded once; every mount gets a deep
 * clone (own transforms; geometry/materials shared with the cached master — a mount must never dispose them).
 * A failed load is evicted so the next mount retries.
 */
const cache = new Map<string, Promise<Group>>();

export function loadModel(name: string, base: string, load: (url: string) => Promise<Group>): Promise<Group> {
  const url = `${base}${name}.glb`;
  let p = cache.get(url);
  if (!p) {
    p = load(url);
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p.then((master) => master.clone(true) as Group);
}

export function clearModelCache(): void {
  cache.clear();
}

/** Named node of a loaded model; a stale or hand-edited GLB fails with a message that says what is wrong. */
export function requireNode(root: Object3D, node: string, model: string): Object3D {
  const o = root.getObjectByName(node);
  if (!o) throw new Error(`${model}.glb is missing node "${node}"`);
  return o;
}
