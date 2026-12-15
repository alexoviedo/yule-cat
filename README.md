# Last Stitch — Yule Cat Roguelite

A browser-first 2.5D Icelandic Christmas Eve roguelite chase game inspired by **Jólakötturinn** (the Yule Cat) folklore. Play as **Sigga**, racing a house-sized Yule Cat across a snowy valley to knit and gift warm clothes to children at farms before midnight.

**Play live:** https://alexoviedo.github.io/yule-cat/

## Features
- **Hand-Painted 2.5D Nordic Storybook Visuals:** Three.js WebGL1/WebGL2 renderer with motivated 3D lighting (Winter Moon, Aurora Borealis `HemisphereLight`, dynamic 6-light building/lantern/wool `PointLight` pool, selective amber bloom, layered volumetric snow-fog, and 4-atlas video-extracted Yule Cat locomotion).
- **Full Christmas Eve Run Loop:** Farmhouse Kitchen Hub → 3 Valley Stops (Road Chase → Farm Rhythm Knitting → Yule Lad Boon) → Head-On Midnight Charge to the Church.
- **5 Garments & 4 Yule Lad Boons:** Equip up to 2 garments (Wool Socks, Pompom Hat, Mittens, Scarf, Lopapeysa Sweater) and stack boons from Hurðaskellir, Gluggagægir, Bjúgnakrækir, and Stúfur.
- **Cross-Device Controls:** Keyboard, mobile touch controls, and Xbox Edge gamepad support, with `localStorage` persistence and procedural Web Audio.

## Local Development
```bash
npm ci
npm run dev      # Local dev server
npm run build    # Typecheck + production bundle (dist/)
npm run balance  # Headless autopilot balance verification across all boon pairs
```
