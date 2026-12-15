# Handoff: Last Stitch — difficulty and variety upgrade

You are taking over development of **Last Stitch — Yule Cat Roguelite**, a browser 2.5D chase game. You can generate images. For animation, you will hand the owner a still image plus a video prompt; the owner generates the video or GIF with an external tool and gives it back to you, and you extract the frames. Read this whole document before changing anything.

## 1. The game and the problem

- **Repo:** `alexoviedo/yule-cat`, branch `main`. Every push to `main` deploys to GitHub Pages: https://alexoviedo.github.io/yule-cat/ (workflow `.github/workflows/deploy.yml`). The owner tests on a phone, a tablet and an Xbox (Edge browser) after every push.
- **Stack:** TypeScript, Three.js 0.170 (WebGL2 with WebGL1 fallback, GLSL ES 1.00 shaders), Vite 6. `npm run build` = `tsc --noEmit && vite build`. `npm run balance` runs the headless autopilot balance suite (`scripts/run-balance.ts`).
- **Concept:** Icelandic Christmas Eve. Sigga, a small girl in a red cap, runs through a snowy valley ahead of the house-sized Yule Cat (Jólakötturinn), stops at 3 farms to knit or gift warm clothes to children, picks a boon from a Yule Lad after each farm, and ends with a head-on midnight charge to the church. Tone: warm, spooky picture book. Not horror, no gore: being caught cuts to black on the Cat's eye.
- **The problem:** the owner only plays in auto mode because the game is too hard, and it is not fun because it is repetitive. Your job is to fix both, using the 12 changes in section 4.

### Why it is hard (from the code)
- The leash (Cat distance, 1 = far, 0 = caught) drifts toward a per-stop target that shrinks: `stopTargetLeash = [0.72, 0.56, 0.46, 0.35]` (`src/game/config.ts`). Even perfect play gets crowded.
- A clean dodge gives back only `cleanDodgeLeashRelief = 0.042`. A Cat hit costs `0.28`, an obstacle stumble `0.17`. At midnight one hit plus one stumble is roughly a catch (`leash <= 0.01` in `src/game/simulation.ts`).
- 4 attacks, each needing a different answer: swipe = jump, bite = slide, gust = slide or brace, pounce = keep running and do not quick-knit (`evaluateAttackResolution` in `src/game/catAI.ts`). Warning time is 0.95 s at stop 1 down to 0.76 s (`stopTelegraphBase`), while obstacles also need jump and slide.
- Attacks repeat every 1.85 to 3.5 s plus jitter (recover branch in `catAI.ts`): no breathing room.
- Getting caught restarts the whole 3 to 4 minute night. No health buffer unless the sweater garment is worn.

### Why it is repetitive
- About 7 hand-built road chunks (`src/game/chunks.ts`), shuffled; the same 4 obstacle kinds and the same attacks at every stop.
- All 3 farms play the same rhythm-knit minigame against the same paw-print timer (`src/game/knitting.ts`, farm part of `simulation.ts`).
- Fixed structure: 3 roads, 3 farms, midnight. Boons (`BOONS` in `config.ts`) are mostly number tweaks.

## 2. Things that must not regress

These were fixed recently after real-device testing. Keep them working.

- **Touch input.**
  - Hold buttons (jump, slide, quick-knit) are delegated by `data-hold` with per-pointerId tracking (`bindHoldDelegate` in `src/mobile.ts`).
  - UI buttons on touch activate on pointer-up and swallow the browser's duplicate click (`installTapRescue` in `src/ui/UIManager.ts`). This exists because the UI is rebuilt by a structure key and taps were being dropped.
  - The touchend double-tap guard in `installTouchGuards` must never cancel a touch that ends on a control.
  - Buttons are at least 64 px (HUD corner buttons 48 px) and sit in the thumb zones, never over Sigga's lane.
- **Phone shell.** Viewport meta, `touch-action`, fullscreen plus landscape lock, the manifest, the iOS Add-to-Home-Screen hint, the portrait rotate hint, and audio unlock on touchend or click (iOS).
- **Batch A features.**
  - pause menu (Esc, P, controller Start, HUD button; auto-pause when the tab is hidden)
  - settings panel: volumes, vibration, reduce motion, large touch buttons, left-handed layout, quality
  - loading screen
  - device-aware prompts (`src/device.ts`)
  - gamepad menu navigation (`src/ui/gamepadNav.ts`)
  - the auto-quality governor in `src/main.ts`
- **Rendering.**
  - `src/render/Atmosphere.ts` draws the painted shadows, light pools, weather, ice glints, wool threads and the eye light.
  - `src/render/PostProcessor.ts` has the finish pass: grading, fake depth of field, eye halo, impact effect, lens ice.
  - Every new effect must respect the quality tiers (high, medium, low) and `motionScale` (reduce motion).
- **Visual defects the owner rejected. Do not reintroduce them:**
  - foreground silhouettes
  - thin vertical light shafts and moonbeams
  - per-pixel `fract()` on texture coordinates in scrolling shaders (it draws a sweeping 1 px seam line)
  - canvas textures that do not tile seamlessly
- **Performance.** 60 fps target on a mid-range phone; DPR capped at 2; WebGL1-safe shaders; atlases at most 2048x2048.

## 3. Working rules

- Work in small batches. After each batch: `npm run build`, `npm run balance`, then commit and push to `main` so the owner can test on the phone. Keep a short note of what changed and what is unverified.
- The owner judges feel, frame rate and looks on real devices. Show screenshots of new art in context before moving on.
- Keep chat output short. Ask before anything large that is not listed here.

## 4. The changes to make

Do batch 1 first, then batch 2, then batch 3. Each item has acceptance criteria.

### Batch 1: make it fair and readable

**1. Rebalance the numbers** (`src/game/config.ts`, `src/game/catAI.ts`)
- `stopTargetLeash` to about `[0.80, 0.70, 0.60, 0.50]`.
- `cleanDodgeLeashRelief` to about `0.08`.
- `catAttackLeashHit` to about `0.18`, `obstacleLeashHit` to about `0.10`.
- `stopTelegraphBase` to about `[1.2, 1.1, 1.0, 0.9]`; keep `minTelegraphSeconds` at 0.75 or higher.
- Add 1 to 1.5 s to every attack cooldown.
- Tune from there with the autopilot. Done when a "human-like" bot profile (section 6) wins Classic most of the time without boons.

**2. Warmth hearts instead of instant loss**
- Sigga has 3 hearts, shown in the HUD next to wool.
- A Cat hit costs 1 heart plus a smaller leash push; obstacles cost leash only.
- Being caught happens at 0 hearts, or if the leash still reaches 0.
- Hearts refill at each farm (or 1 per farm on Hard).
- The sweater garment becomes "a 4th heart that shreds".
- Done when the HUD, simulation, autopilot and balance script all use hearts, and a single mistake can never end a night.

**3. Checkpoints**
- Getting caught on a road or farm restarts that stop, not the whole night.
- Limit: 2 retries per night on Classic, unlimited on Cozy, none on Hard.
- Show "Try this stop again (n left)" and "Return to the Hearth" on the caught screen, keeping the cut to black on the eye first.
- Done when a retry restores wool, garments, boons and hearts to their values at the start of that stop.

**4. Fewer, clearer attacks early**
- Introduce attacks one stop at a time: stop 1 swipe only; stop 2 adds bite; stop 3 adds gust and pounce; midnight uses all four.
- Every attack gets a big readable telegraph that works on a small phone:
  - a symbol above Sigga (up arrow = jump, down arrow = slide, a "hold" shield = brace, a "don't knit" crossed needle = pounce)
  - a colour-coded glow on the Cat
  - a distinct sound cue per attack in `src/audio/soundEngine.ts`
- The Cat never starts an attack whose strike window overlaps an obstacle; widen the fairness check in `pickFairAttack`.
- The first time each attack appears in a night, the game slows to 50% for the telegraph and shows a one-line hint. That counts as the tutorial.
- Done when, at stop 1, the only thing the player must react to besides obstacles is the swipe.

**5. Difficulty setting: Cozy, Classic, Hard**
- Chosen in the hub (default Classic) and in settings; saved in localStorage.
- **Cozy:** road 10% slower, longer telegraphs (+0.3 s), wider knit timing window, hearts refill fully at every farm, unlimited checkpoints.
- **Classic:** the batch 1 numbers above.
- **Hard:** close to the old numbers, no checkpoints, 1 heart refill per farm.
- Done when the balance script reports win rates per difficulty.

**6. Adaptive help**
- After 2 catches in a row on the same stop, quietly add +0.15 s of warning time and a gentler leash on that stop until the player clears it.
- No UI beyond an optional small "The Cat seems tired" line.

### Batch 2: make each stop feel different

**7. A bigger road library** (`src/game/chunks.ts`, `src/types.ts`, `syncRoadEntities` in `src/render/SceneManager.ts`)
- About 3 times as many chunks: at least 20, tagged by theme and difficulty.
- New obstacle kinds, each with one clear answer:
  - frozen stream: slide across, or you stumble
  - rolling snowball: jump
  - sheep crossing: wait or jump, never instant death
  - log or sled on the road: jump
  - low pine branch: slide
  - collapsing plank bridge: keep running, used in set pieces
- Each new kind needs sim collision rules, autopilot handling and painted art (section 5).
- Done when no chunk repeats within a stop and the autopilot handles every kind.

**8. A distinct theme for each stop.** Each stop gets its own background set, palette accent, chunk pool and weather, reusing the existing per-stop grading in `PostProcessor.ts`:
- Stop 1, village at dusk: fences, eaves, turf roofs; gentle.
- Stop 2, birch forest at night: logs, low branches, the Cat weaving between trunks.
- Stop 3, open fell in a blizzard: whiteouts, gusts, a short wind-glide section.
- Midnight: keep the head-on charge to the church.
- Done when screenshots of the 3 stops are instantly distinguishable.

**11. Boons that change play.** Rework the 4 Yule Lad boons so each changes what you do; keep the lads and their personalities.
- **Hurðaskellir:** doors slam and leave a wall the Cat must climb.
- **Gluggagægir:** a lantern that reveals the next attack's symbol early.
- **Bjúgnakrækir:** decoys that orbit Sigga and auto-intercept one swipe.
- **Stúfur:** small, and can slide under pounces.
- Add new verbs where they fit: a double jump, an air dash, a slide that leaves a slippery wool trail the Cat skids on.
- Offer 2 of a pool of at least 6. Done when each boon has a visible, testable behaviour, not only a number change.

**12. Warm Streak combo**
- Consecutive clean dodges and clean obstacle clears build a streak multiplier (x1 to x4) shown near the wool counter.
- The streak multiplies wool from pickups, and at x3 or higher pushes the Cat back a little.
- A hit resets it. Add a satisfying sound and glow per level.
- Done when a good run visibly earns more and feels rewarded.

### Batch 3: bigger content

**9. Different farm challenges.** Rotate the farm minigame per stop; each about 20 to 30 s, playable with one thumb and with a controller:
- **Knit:** the current rhythm game, kept and polished.
- **Untangle:** swipe or trace a path through a tangled skein.
- **Shutters:** close the farmhouse shutters in time as the Cat's eye passes each window.
- **Candle relay:** light the windows in the order shown.
- Keep the core decision: knit a gift for 3 wool, or hand over a garment you are wearing and lose its ability for the night.
- Done when 3 farms in one night use 3 different challenges.

**10. Set-piece moments.** 1 or 2 per night, chosen per stop:
- the Cat leaps onto the rooftops and runs alongside
- a sled ride downhill
- a plank bridge that collapses behind Sigga
- a short hide-in-the-barn beat (stay still while the Cat's eye sweeps)

Each needs telegraphing, fairness (no unseen deaths) and an autopilot path.

Items 13 (run modifiers) and 14 (meta-progression) are **out of scope**.

## 5. Art: style, perspective and fit

All new art must look as if it came from the same painter as the existing assets in `public/assets/`. Study them first: `sigga_run_*.png`, `prop_fence.png`, `prop_eaves.png`, `prop_snowdrift.png`, `farmhouse.png`, `valley/*.png`, `cat_video/*.png`, `hub_kitchen.jpg`.

### Style
- Hand-painted gouache and dry-brush storybook.
- Deep blue night, peach horizon glow, snow with visible brush strokes.
- No outlines, no photorealism, no 3D-render look.
- The Cat's amber eye is the brightest thing on screen; Sigga's red cap is second.
- Keep the existing palette: navy and indigo shadows, cold blue-white snow, warm amber window and lantern light.

### Perspective: match the in-game camera
- **Road camera.** Side view. Camera at about 3.1 m height, about 16.6 m from the action plane (z = 0), looking almost level (under 1 degree down), FOV about 46 degrees vertical (`src/render/CameraRig.ts`).
  - Road props, obstacles and characters must be drawn as a **flat side elevation at eye height**, with at most a hint of the top surface.
  - No three-quarter views, no top-down, no wide-angle distortion, no vanishing-point perspective inside a single sprite.
- **Facing.** Sigga runs toward screen-left; the Cat chases from the right, facing left. Check the existing source sprites before drawing (the runtime flips Sigga's card), and match their facing.
- **Midnight camera.** Head-on corridor, camera at about 3.85 m height behind and above, looking down the road toward the church (`targetPos (0, 3.85, 11.6)`, `targetLook (0, 1.05, -6)`, FOV about 50).
  - Midnight sprites are front or back views, slightly from above, matching `public/assets/sigga_front/` and `cat_video/cat_charge_atlas.png`.
- **Farm camera.** Same side view as the road, framed on the farmhouse door. New farm art must match `farmhouse.png`'s angle.
- **Backgrounds by theme.** Use wide parallax layers: sky, far mountains, midground, ground strip. Each is seamless horizontally (left edge matches right edge exactly), with the horizon at the same height as the existing `valley_*` layers.

### Scale and file conventions
- 1 world unit is about 1 metre.
- Sigga's card is 2.55 units (her art is 384x384 px, about 150 px per unit). The Cat is house-sized; obstacles match the width and height in their chunk definitions (for example, a fence is 1.75 by 1.25).
- Keep a consistent pixel density, about 150 to 200 px per unit.
- **Props are bottom-trimmed:** the ground contact line is the bottom row of the PNG, with a small snow skirt. They sit on z = 0 and get a contact shadow from `Atmosphere.ts`.
- PNG with real alpha (RGBA), soft painted edges, no halos, no baked drop shadows, no baked lighting direction that fights the moon (moonlight comes from the upper right, warm light from windows and lanterns).
- Atlases at most 2048x2048, power-of-two friendly. Put files under `public/assets/<theme>/`, load them in `src/art/assetLoader.ts` with subpath-safe URLs (`import.meta.env.BASE_URL`), and keep total new art reasonable for phones (target under 8 MB added).

## 6. Animation pipeline (video or GIF to sprite frames)

You cannot make video yourself. For each animation:

1. Generate a **reference still**: the character or prop in the exact pose, view and style above, on a flat key background.
2. Give the owner that still plus a **video prompt** written to the spec below. The owner generates the clip with an image-to-video tool and returns an MP4, GIF or a zip of them.
3. Extract and key the frames with a script, pack an atlas, and write metadata the renderer reads.

### Video prompt spec (include all of these in every prompt)
- **Background:** a perfectly flat, evenly lit, pure chroma green (#00FF00) backdrop filling the whole frame. No gradient, no floor, no horizon, no shadows or reflections on the backdrop, no vignette, no snow or particles in the background.
- If the subject contains green (pine needles, green aurora light), use pure magenta (#FF00FF) instead and say so.
- **Camera:** locked off. No pan, zoom, dolly, shake, rotation or depth-of-field change. Orthographic-looking side view at eye level (or the exact head-on view for midnight clips). Subject fully in frame on every frame with margin on all sides; it must not leave the frame.
- **Motion:** the subject animates **in place** (treadmill style, no travelling across the frame), as a seamless loop where possible. State the cycle (for example "one full run cycle, 2 strides, loops back to the first pose").
- **Look:** the same painted gouache style as the reference still; no motion blur, no cuts, no text, no extra characters. Consistent scale and lighting across all frames, with the light direction matching the game (cool moonlight from the upper right).
- **Format:** 2 to 4 seconds, 24 fps or higher, at least 1024 px on the short side.

### Extraction
- Reuse and generalise `scripts/process_cat_videos.py`. It already does:
  - corner green-screen sampling, smoothstep chroma key and despill
  - mask cleanup
  - stride-loop detection
  - scale and ground-line registration across clips
  - atlas packing
  - per-frame eye anchors
  - writing the metadata files `src/art/catVideoMeta.ts` and `public/assets/cat_video/cat_clips_meta.json`
- Its paths are hard-coded to a previous machine: make them arguments.
- After keying, check for green or magenta fringe on dark fur and wool; despill, and erode by 1 px if needed.
- Keep the ground line stable across frames (feet planted at the same pixel row when planted) so nothing slides in game.
- Show the owner a contact sheet of keyed frames before wiring them in.

## 7. Autopilot and verification

- **Bot profiles.** Extend `src/game/autopilot.ts` with a "human-like" profile alongside the perfect one:
  - reaction delay 0.25 to 0.4 s
  - about 10% wrong answers to attacks
  - occasional late jumps
  - it plays farms and picks boons
- **Balance output.** Extend `scripts/run-balance.ts` to report, per difficulty and per boon set: win rate, average hearts lost, checkpoint retries used, night length and children saved.
- **Targets (human-like bot):**

  | Difficulty | Win rate |
  |---|---|
  | Cozy | 85% or higher |
  | Classic | 50 to 70% |
  | Hard | 15 to 35% |

  The perfect bot should win Classic and Hard nearly always. A night should last 3 to 5 minutes. Fix the game's balance, not the test.
- **After every batch:** `npm run build`, `npm run balance`, screenshots at 844x390 landscape of each stop and any new farm challenge, a headless phone check that two simultaneous touches still work and buttons still respond, then push to `main` and confirm the Pages deploy succeeded.

## 8. When you finish each batch, report

- the live URL
- what changed
- the balance numbers
- what is unverified (real-device feel, fps, Xbox)
- any video prompts the owner needs to run next
