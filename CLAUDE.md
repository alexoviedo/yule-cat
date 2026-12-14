# Yule Cat (Jólakötturinn)

A hand-painted chase game about the Icelandic Yule Cat, built as a browser game
(Three.js, WebGPU with WebGL2 fallback) and developed entirely through Claude Code
on the web. No PC is used: code is written in cloud sessions, every push to `main`
deploys to GitHub Pages, and the owner tests on phone, tablet and Xbox (Edge).

- Live build: https://alexoviedo.github.io/yule-cat/
- **Current concept (v2): https://claude.ai/artifact/UbojUdWFgxvSvMLsAukECb**
- Old concept (v1, superseded): https://claude.ai/artifact/6AkPWpWBuoLP9jz7VEZLnT

## Where the project is

Phase 0 of the v2 roadmap: the **fun prototype**. One ~90-second chase on Night 1
with rough flat shapes and real game feel. The goal is to prove the chase is fun
before any painted art is made. Don't polish visuals yet; tune feel and fairness.

The v2 design in one paragraph: painted 2D characters and scenery staged in a 3D
scene. Mostly side-on chases (Sigga small on the left, the Cat filling the right,
matching the reference art), plus later set pieces where the Cat charges toward the
camera. Loop: chase → hide-and-seek breather → chase → home to knit. Every
garment is a new ability (socks = slide, pompom = decoy, mittens = climb, scarf =
glide, sweater = survive a bite). Giving garments to other children saves them but
costs you that ability.

## Stack and commands

- TypeScript, Vite, Three.js r187 (`three/webgpu`, TSL from `three/tsl`).
- `npm run dev`, `npm run build` (typecheck + build), `npm run preview` (port 4173).
- CI typechecks and builds every branch and PR; `main` deploys to GitHub Pages.

## Layout

| Path | What it holds |
| --- | --- |
| `src/main.ts` | Entry router: the chase game by default, the old style test at `?styletest` |
| `src/game/main.ts` | Game loop, states (title, play, paused, caught, won), event wiring, camera |
| `src/game/level.ts` | **The level and the tuning knobs**: obstacles, roofs, ice, hide beat, checkpoints, phases (Cat speed, leash, attack interval, allowed attacks) |
| `src/game/player.ts` | Sigga: run, jump (coyote time, buffering, short hops), slide, brace, crawl, hide, burst |
| `src/game/cat.ts` | The Cat: leash chase, five telegraphed attacks, decoy, search beam, poses on twos |
| `src/game/controls.ts` | Keyboard, gamepad (Xbox Edge too) and touch buttons in one frame struct |
| `src/game/fx.ts` | Screen shake, hit-stop, slow motion, particles, screen flash |
| `src/game/audio.ts` | Synthesized placeholder sounds; the purr gets louder as the Cat closes in |
| `src/game/stage.ts` | Backdrop, ground, obstacle/roof/ice/hay meshes, wool, finish house |
| `src/game/ui.ts` | HUD, prompts, title/pause/end screens, touch-pad styles |
| `src/game/bot.ts` | Autopilot used for automated play-testing (`?bot`) |
| `src/styletest.ts`, `src/world/`, `src/actors/`, `src/render/` | v1 painterly 3D style test, kept for reference. `src/world/snow.ts`, `src/render/halo.ts` and `src/config/palette.ts` are reused by the game |

## Design rules

1. **Every Cat attack is telegraphed and learnable.** Eye flare → swipe (jump).
   Jaws open → bite (slide). Crouch + shadow → pounce (keep moving). Inhale → gust
   (hold slide to brace). New attacks must follow this: a visible tell, a clear
   counter, a fair window (≥ 0.75 s wind-up).
2. **Deaths must feel like the player's fault.** If a playtester blames the game,
   fix the game. Never trap the player (e.g. crawling exists so a bonked rack
   can't trap you).
3. **The Cat holds a leash** (`Phase.leash`): it sits a set distance behind Sigga
   and closes fast after mistakes. Pressure comes from mistakes, not from raw speed.
4. **Composition:** Sigga in the left third, the Cat on the right, on any screen
   shape (camera offset is aspect-aware).
5. **No gore.** Being caught cuts to black on the Cat's eye, then a checkpoint.
6. **The Cat must be an original design**, never a copy of the PBS reference cat.
7. All colours from `PALETTE`. The Cat animates on twos (12 poses/s).
8. Keep it playable on phone (touch buttons), keyboard and Xbox gamepad.

## URL switches

| Switch | Effect |
| --- | --- |
| `?bot` | Autopilot plays the night (testing) |
| `?autostart` | Skip the title screen |
| `?manual` | No game loop; tests call `window.__yule.step(dt, render)` |
| `?webgl` | Force the WebGL2 backend |
| `?styletest` | The old v1 painterly 3D style test |

## Checking your work (no GPU in the sandbox)

1. `npm run build` must pass.
2. Play the whole night with the autopilot, without rendering (fast), and read
   `window.__yule.progress` (distance, gap to Cat, hits, near misses, catches, time):
   load `http://localhost:4173/?manual&bot&webgl` in headless Chrome and loop
   `__yule.step(1/60, false)` until `__yule.state === 'won'`. A healthy night: the
   bot finishes in ~95–135 s, is rarely caught, and never gets stuck in one place.
3. Screenshots: `node scripts/screenshot.mjs "http://localhost:4173/?manual&autostart" shot.png webgpu 30`
   (setup: `npm i --no-save playwright && npx playwright install chromium`, or set
   `CHROME_PATH`). Look at them before claiming a visual change works.
4. Real feel and frame rate come only from the owner's playtests.

## Playtest questions (the Phase 0 gate)

Do testers ask to play again unprompted? When caught, do they blame themselves?
Can they say what the eye flare means after two minutes? Do they laugh or shout at
least once? Is the hiding beat tense rather than boring? If not, change the core
(Cat speed, leash, telegraph timing, more distraction toys) before any art.

## Next steps

1. Tune from the owner's first playtests (`level.ts` phases and `cat.ts` timings).
2. Knitting hub between runs (60-second rhythm minigame turning wool into garments).
3. Mittens (ledge grab) and scarf (glide on gusts) abilities, plus giving garments away.
4. A toward-camera chase set piece.
5. Phase 1 look test: replace shapes with painted layers once the fun is proven.
