import type * as THREE from 'three/webgpu';
import type { Painter } from './brush';

const cache = new Map<string, THREE.CanvasTexture>();

/** Paints a texture once and reuses it (nights are rebuilt, textures are not). */
export function tex(key: string, make: () => Painter, repeat = false): THREE.CanvasTexture {
  let t = cache.get(key);
  if (!t) {
    t = make().texture(repeat);
    cache.set(key, t);
  }
  return t;
}
