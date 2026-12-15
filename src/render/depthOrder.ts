/**
 * Unified 2.5D painter's order helper for transparent sprites & effects.
 *
 * Because all painterly cutout sprites use `transparent: true` and `depthWrite: false`,
 * Three.js sorts them primarily by `renderOrder`. Mapping world Z monotonically into
 * `renderOrder` guarantees semantically accurate back-to-front occlusion across every
 * phase (Road, Farm, Yule Lad, Midnight Z-corridor, and Victory).
 *
 * Expected worldZ range: roughly -40 (sky) to +15 (near camera lens).
 */
export function zToRenderOrder(worldZ: number, bias = 0): number {
  return Math.round((worldZ + 45) * 100) + bias;
}
