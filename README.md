# Yule Cat (Jólakötturinn)

A chase game about the Icelandic Yule Cat, who eats anyone without new clothes by
Christmas Eve. Outrun a cat the size of a house, hide when it loses you, and get home.

**Play the latest build:** https://alexoviedo.github.io/yule-cat/

This is the Night 1 **fun prototype**: rough shapes, real game feel. It exists to
answer one question before any art is painted: is the chase fun?

## How to play

Run left, away from the Cat. Learn its warnings:

| The Cat... | Do this |
| --- | --- |
| Eye flares | **Jump** over the swipe |
| Jaws open | **Slide** under the bite |
| Crouches, a shadow appears | **Keep moving**: get off the shadow |
| Breathes in, snow streams toward it | **Hold slide** (no direction) to brace against the gust |

Also: jump fences, slide under fish-drying racks, slide on ice for speed, grab wool
(every 6 wool makes a pompom), throw a pompom and the Cat stops to play with it.
Dodging at the last moment fills **Courage**; when full, **Burst** away. When the
blizzard whites out, hide in the hay and hold your breath while its light passes.

| | Keyboard | Gamepad (PC, Mac, Xbox Edge) | Touch |
| --- | --- | --- | --- |
| Run | ← or A | Left stick / d-pad | Drag on the left side |
| Jump | Space, W or ↑ | A | Jump button |
| Slide, brace, hide, crawl | ↓ or S | B | Slide button |
| Throw pompom | E | X | Pompom button |
| Burst | Shift | Y or RT | Burst button |
| Pause | Esc | Start | |

## Development

TypeScript, Vite and Three.js (WebGPU renderer with WebGL2 fallback). Every push to
`main` deploys to GitHub Pages. See `CLAUDE.md` for the design rules, tuning knobs
and how to test without a GPU. The original painterly 3D style test is at `?styletest`.

```
npm install
npm run dev      # local server
npm run build    # typecheck + production build
```
