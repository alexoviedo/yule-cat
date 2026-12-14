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

  // Gouache night (the painted look, matched to the "YULE CAT" reference)
  skyTop: 0x040a1c,
  skyMid: 0x0e2f66,
  skyLow: 0x2a63a8,
  horizonRose: 0xe59a86,
  mountainFar: 0x1b3c74,
  mountainLit: 0x7d9fd2,
  hillDark: 0x0c2552,
  bush: 0x163b74,
  houseDark: 0x0a1630,
  snowWhite: 0xeef3fb,
  fairyRed: 0xe0453a,
  fairyGreen: 0x4fae6a,

  // The Cat's painted fur
  furWhite: 0xf5f7fc,
  furCream: 0xebe2cd,
  furBlue: 0xa3b9dc,
  furShade: 0x5b79aa,
  furDeep: 0x26457a,
  catStreak: 0x0a1736,
  mouthRed: 0xa02532,
  mouthDeep: 0x420d1c,
  tooth: 0xf6f1e4,
  nose: 0xd8877f,

  // Sigga and props
  tunic: 0x9a2834,
  trousers: 0x262244,
  boots: 0x2e1f24,
  pompom: 0xf6f4ee,
  hay: 0x8a7a62,
  hayLit: 0xcdb78c,
  fish: 0x8a97ab,
  ice: 0xbfe8ff,
  woolBall: 0xf1ece0,
} as const;
