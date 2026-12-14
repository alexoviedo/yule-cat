/**
 * The game's colour palette. Every colour in the scene should come from here.
 *
 * Style rule (see CLAUDE.md): about 80% of every frame sits in the blue family.
 * Warm colours are rationed: at most two warm accents per shot, and Sigga's red
 * cap is always one of them.
 */
export const PALETTE = {
  // Night blues
  nightDeep: 0x050d22,
  nightBlue: 0x0f2650,
  cobalt: 0x1d4a8a,
  dusk: 0x2c5f9e,
  frost: 0xa9c6ea,
  snowLit: 0x9ab6df,
  snowShadow: 0x22457f,
  snowNear: 0xc9daf2,
  fog: 0x18386c,

  // Warm accents (rationed)
  horizonPeach: 0xf2ad80,
  horizonGold: 0xffcf8a,
  windowWarm: 0xffb056,
  catEye: 0xffc21f,
  capRed: 0xd2302a,

  // Materials
  wool: 0x6e2c2c,
  woolShadow: 0x2a1530,
  skin: 0xe6b496,
  skinShadow: 0x6a4a6a,
  turf: 0x3c4a44,
  turfShadow: 0x141e30,
  wood: 0x3a2222,
  woodShadow: 0x120c1c,
  rock: 0x2a3a58,
  rockShadow: 0x0b1430,

  // The Cat
  catFur: 0x0a1226,
  catFurLit: 0x24375e,
  catRim: 0xdcebff,
} as const;
