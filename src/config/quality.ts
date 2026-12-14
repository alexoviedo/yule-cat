/**
 * Quality tiers. All tiers share the same painted assets; only the expensive
 * filters, fur shells and particle counts change.
 *
 * Rules (see CLAUDE.md):
 * - The Low tier must still look painted with no post filter at all.
 * - Tiers only step DOWN during play, never back up, so the brush size never
 *   visibly changes mid-scene.
 */
export type TierName = 'low' | 'medium' | 'high' | 'ultra';

export interface Tier {
  name: TierName;
  /** Kuwahara sample radius in texels. 0 disables the paint filter. */
  kuwaharaRadius: number;
  /** Spreads Kuwahara samples apart: bigger brush for the same cost. */
  brushSpread: number;
  /** Maximum device pixel ratio. */
  pixelRatioCap: number;
  /** Number of fur shells drawn on the Cat. */
  furShells: number;
  /** Number of snowflakes. */
  snowCount: number;
}

export const TIERS: Record<TierName, Tier> = {
  low: { name: 'low', kuwaharaRadius: 0, brushSpread: 1, pixelRatioCap: 1, furShells: 4, snowCount: 2500 },
  medium: { name: 'medium', kuwaharaRadius: 2, brushSpread: 1.25, pixelRatioCap: 1.25, furShells: 10, snowCount: 6000 },
  high: { name: 'high', kuwaharaRadius: 3, brushSpread: 1.35, pixelRatioCap: 1.5, furShells: 16, snowCount: 12000 },
  ultra: { name: 'ultra', kuwaharaRadius: 4, brushSpread: 1.5, pixelRatioCap: 2, furShells: 24, snowCount: 20000 },
};

export const TIER_ORDER: TierName[] = ['low', 'medium', 'high', 'ultra'];

/** Highest values any tier uses, so buffers and meshes can be built once. */
export const MAX_FUR_SHELLS = TIERS.ultra.furShells;
export const MAX_SNOW = TIERS.ultra.snowCount;

export function tierBelow(name: TierName): TierName | null {
  const i = TIER_ORDER.indexOf(name);
  return i > 0 ? TIER_ORDER[i - 1] : null;
}

/** Picks a starting tier. `?tier=` in the URL always wins. */
export function pickStartTier(isWebGPU: boolean): TierName {
  const fromUrl = new URLSearchParams(location.search).get('tier');
  if (fromUrl && fromUrl in TIERS) return fromUrl as TierName;

  if (!isWebGPU) return 'low';

  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  return coarse || small ? 'medium' : 'high';
}
