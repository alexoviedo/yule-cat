# Jólakötturinn: The Longest Night

A painterly third-person stealth-survival game about the Icelandic Yule Cat, built
as a browser game (WebGPU with WebGL2 fallback) and developed entirely through
Claude Code on the web. No PC is used: code is written in cloud sessions, every
push to `main` deploys to GitHub Pages, and the owner tests on phone, tablet and
Xbox (Edge browser).

- Live build: https://alexoviedo.github.io/yule-cat/
- Game concept doc (design, art direction, rendering plan, roadmap):
  https://claude.ai/artifact/6AkPWpWBuoLP9jz7VEZLnT

## Stack and commands

- TypeScript, Vite, Three.js r187 (`three/webgpu` renderer, TSL shaders from `three/tsl`).
- `npm run dev`: local server. `npm run build`: typecheck + production build into `dist/`.
- `npm run preview`: serves `dist/` on port 4173 (needed for screenshots).
- CI (`.github/workflows/ci.yml`) typechecks and builds every branch and PR.
- Deploy (`.github/workflows/deploy.yml`) publishes `main` to GitHub Pages.

## Layout

| Path | What it holds |
| --- | --- |
| `src/main.ts` | Renderer start-up, scene assembly, camera rig, game loop, tier step-down |
| `src/config/palette.ts` | Every colour in the game. Add colours here, never inline hex in scene code |
| `src/config/quality.ts` | Quality tiers (Low, Medium, High, Ultra) and the starting-tier rules |
| `src/render/materials.ts` | `paintedMaterial` (stepped light, rim, strokes, fog) and `glowMaterial` |
| `src/render/post.ts` | Post pipeline: Kuwahara paint filter → palette grade → canvas finish |
| `src/render/halo.ts` | Additive glow sprites for eyes, windows, candles |
| `src/world/` | Sky, terrain height field (`heightAt`), mountains, farm, snow |
| `src/actors/` | Sigga (player) and the Cat (fur shells, animation on twos) |
| `src/input/input.ts` | Keyboard, Gamepad API and touch, merged into one move/look signal |
| `src/ui/hud.ts` | Title card, debug HUD, full-screen button, fatal-error screen |
| `scripts/screenshot.mjs` | Headless render of exact frames, for checking work without a GPU |

## Art rules (from the concept doc)

1. **The painting lives in the assets.** Painted colours, stepped light bands and
   rim light must make the frame look painted with the post filter OFF. The Kuwahara
   filter is the last 20%, not the look itself. Always check the Low tier.
2. **Blue night, rationed warmth.** ~80% of every frame is in the blue family. At most
   two warm accents per shot; Sigga's red cap is always one. Don't add warm colours
   casually (no Christmas lights: the game is set in 1884).
3. **The Cat reads by silhouette and rim light, never fill light.** Dark mass, cold
   white edges, amber lantern eyes. It animates on twos (12 poses per second) while
   camera, snow and Sigga stay at full frame rate.
4. **Small against enormous.** Camera favours low angles and keeps Sigga small and
   left of centre so the Cat and the ridge stay in frame.
5. **Original designs only.** The PBS *Monstrum* thumbnail is mood reference; never
   copy its cat. No gore: failure cuts to black on the Cat's eye.
6. All colours come from `PALETTE`. No three.js lights: lighting is computed in
   `paintedMaterial` from `MOON_DIRECTION`, so WebGPU and WebGL2 look identical.

## Rendering rules

- **Tiers only step down during play**, never up (a brush that changes size mid-scene
  is noticeable). `?tier=` in the URL locks the tier and disables step-down.
- **Keep shader sample counts fixed per tier**; scale brush size with `brushSpread`.
- Compress HDR colour (`c / (1 + c)`) before measuring variance or edges.
- Anything that should visibly animate (grain, smear) goes AFTER any temporal pass.
- Every effect must work on both backends. WebGPU-only work (compute shaders) needs
  a WebGL2 fallback or must be cosmetic and skippable on the Low tier.
- TSL typings are loose: using `any` (type `N` in `post.ts`) inside shader code is fine.
- Never let a `vec4` texture sample flow into vec3 math without `.xyz` (alpha leaks in).

## URL switches

| Switch | Effect |
| --- | --- |
| `?tier=low\|medium\|high\|ultra` | Force a quality tier |
| `?webgl` | Force the WebGL2 backend |
| `?hud=0` | Hide the debug HUD (H toggles it) |
| `?manual` | Stop the game loop and expose `window.__yule.step(dt)` for tests |

## Checking your work (no GPU in the sandbox)

1. `npm run build` must pass.
2. `npm run preview &` then render frames headlessly (software rendering, slow but faithful):
   ```
   npm i --no-save playwright && npx playwright install chromium
   node scripts/screenshot.mjs "http://localhost:4173/?manual&hud=0&tier=high&webgl" high-webgl.png
   node scripts/screenshot.mjs "http://localhost:4173/?manual&hud=0&tier=high" high-webgpu.png webgpu
   node scripts/screenshot.mjs "http://localhost:4173/?manual&hud=0&tier=low&webgl" low.png
   ```
   If Chrome is already installed, set `CHROME_PATH` instead of installing Chromium.
3. Look at the PNGs before claiming a visual change works. Check High and Low.
4. Frame rates from the sandbox mean nothing; the owner reports real performance.

## Next steps (roadmap order)

1. Footprints in deformable snow (top-down height texture) and the Cat following tracks.
2. Structure-tensor pass to make the Kuwahara filter anisotropic (strokes follow form).
3. Motion vectors + temporal reprojection so the paint filter doesn't shimmer in motion.
4. Cat state machine (Distant → Prowling → Searching → Hunting → Pounce) and AI director.
5. Wool gathering and the first crafting minigame (spinning), playable by touch and pad.
6. Fur that dissolves into blizzard toward the Cat's tail; aurora tail on clear nights.
7. Replace placeholder meshes with painted glTF assets (made on iPad, exported as `.glb`).
