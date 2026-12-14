import { OBSTACLES, PLATFORMS, HIDE, onIce, inHideZone } from './level';
import { TELE, type Cat } from './cat';
import type { Player } from './player';
import type { Buttons, ControlFrame } from './controls';

/**
 * Autopilot (?bot). Plays the night the way the tutorial teaches: jump fences
 * and swipes, slide under racks and bites, brace against the gust, throw the
 * pompom when cornered, hide in the hay. Used for automated testing; it is
 * deliberately imperfect, so it also shows where the level is tight.
 */
export function createBot(get: () => { player: Player; cat: Cat; pompoms: number; courage: number }) {
  let prev: Buttons = { jump: false, down: false, decoy: false, burst: false, pause: false };

  return (): ControlFrame => {
    const { player: p, cat, pompoms, courage } = get();
    const held: Buttons = { jump: false, down: false, decoy: false, burst: false, pause: false };
    let moveX = -1;
    const gap = p.d - cat.d;

    // Obstacles ahead.
    const next = OBSTACLES.find((o) => o.d > p.d - 0.1);
    if (next) {
      const dist = next.d - p.d;
      if (next.kind === 'fence' && dist < 2.7 && dist > 0.1) held.jump = true;
      if (next.kind === 'rack' && dist < 3.6 && dist > 0) held.down = true;
    }
    // Hop onto rooftops for the wool.
    for (const pl of PLATFORMS) if (pl.d0 - p.d > 0 && pl.d0 - p.d < 2.2) held.jump = true;
    // Slide across ice.
    if (onIce(p.d + 1) && p.grounded && (p.sliding || p.vx > 3.5)) held.down = true;

    // Read the Cat.
    const a = cat.attack;
    if (a && cat.mode === 'tele') {
      const u = cat.modeT / TELE[a.kind];
      if (a.kind === 'swipe' && u > 0.82 && gap < 12) held.jump = true;
      if (a.kind === 'bite' && u > 0.7 && gap < 9) held.down = true;
      if (a.kind === 'gust' && u > 0.6) {
        held.down = true;
        moveX = 0;
      }
    }
    if (a && cat.mode === 'strike' && a.kind === 'gust') {
      held.down = true;
      moveX = 0;
    }
    if (a && cat.mode === 'strike' && a.kind === 'swipe' && gap < 12) held.jump = true;

    if (gap < 3.5 && pompoms > 0 && cat.mode !== 'search') held.decoy = true;
    if (courage >= 100 && gap < 9) held.burst = true;

    // Hide-and-seek.
    if (inHideZone(p.d) && (cat.mode === 'search' || cat.mode === 'leave')) {
      if (p.hidden) {
        moveX = 0;
        held.jump = false;
        const near = cat.beamD !== null && Math.abs(cat.beamD - p.hayD) < 5;
        held.down = near && p.breath > 0.05;
        if (cat.mode === 'leave') held.down = false;
      } else {
        const hay = HIDE.hay.find((h) => h > p.d - 1) ?? HIDE.hay[0];
        const dist = hay - p.d;
        moveX = Math.abs(dist) < 1 ? 0 : dist > 0 ? -0.6 : 0.6;
        held.jump = false;
        held.down = Math.abs(dist) < 1.5;
      }
    }

    // Like a person, re-press jump if a held press didn't take (e.g. after a stumble).
    if (held.jump && prev.jump && p.grounded) held.jump = false;

    const pressed: Buttons = {
      jump: held.jump && !prev.jump,
      down: held.down && !prev.down,
      decoy: held.decoy && !prev.decoy,
      burst: held.burst && !prev.burst,
      pause: false,
    };
    prev = held;
    return { moveX, held, pressed, anyPressed: false };
  };
}
