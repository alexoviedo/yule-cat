# Jólakötturinn: The Longest Night

A painterly browser game about the Icelandic Yule Cat, who eats anyone without new
clothes by Christmas Eve. Thirteen nights, one child, one cat the size of a house.

**Play the latest build:** https://alexoviedo.github.io/yule-cat/

This is the Night 1 style test: walk Sigga around the farm while the Cat watches
from the ridge.

## Controls

| Device | Walk | Look |
| --- | --- | --- |
| Keyboard and mouse | WASD or arrow keys | Q / E, or drag with the mouse |
| Gamepad (PC, Mac, Xbox Edge) | Left stick | Right stick |
| Touch | Drag on the left half of the screen | Drag on the right half |

## Testing on different devices

- The game picks a quality tier automatically and steps down if frames run slow.
  Add `?tier=low`, `medium`, `high` or `ultra` to the address to force one.
- The top-left line shows the graphics backend (WebGPU or WebGL2), tier and frame rate.
- On Xbox, open Microsoft Edge, go to the play link and press **Full screen**.

## Development

Built with TypeScript, Vite and Three.js (WebGPU renderer with WebGL2 fallback).
Every push to `main` deploys to GitHub Pages. See `CLAUDE.md` for the art and
rendering rules and how to check visual changes without a GPU.

```
npm install
npm run dev      # local server
npm run build    # typecheck + production build
```
