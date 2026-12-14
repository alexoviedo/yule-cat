import * as THREE from 'three/webgpu';

/**
 * One input scheme for every device (see the controls table in the design doc):
 * - Keyboard: WASD / arrows to move, Q/E to turn the camera, mouse drag to look.
 * - Gamepad (also in Xbox Edge, via the Gamepad API): left stick moves, right stick turns.
 * - Touch: drag on the left half for a virtual stick, drag on the right half to look.
 */
export type InputKind = 'keyboard' | 'gamepad' | 'touch';

const DEADZONE = 0.18;

function deadzone(v: number): number {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

export function createInput(stickEl: HTMLElement) {
  const keys = new Set<string>();
  const move = new THREE.Vector2();
  let lookDelta = 0;
  let lastKind: InputKind = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
  const listeners: Array<(kind: InputKind) => void> = [];

  const setKind = (kind: InputKind) => {
    if (kind !== lastKind) {
      lastKind = kind;
      listeners.forEach((fn) => fn(kind));
    }
  };

  addEventListener('keydown', (e) => {
    keys.add(e.code);
    setKind('keyboard');
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // Mouse drag to look.
  let mouseDown = false;
  addEventListener('mousedown', () => (mouseDown = true));
  addEventListener('mouseup', () => (mouseDown = false));
  addEventListener('mousemove', (e) => {
    if (mouseDown) lookDelta += e.movementX * 0.004;
  });

  // Touch: left half = floating stick, right half = look.
  const touch = { stickId: -1, lookId: -1, origin: new THREE.Vector2(), stick: new THREE.Vector2(), lastLookX: 0 };
  const STICK_RADIUS = 56;
  const nub = stickEl.querySelector<HTMLElement>('.nub');

  addEventListener(
    'touchstart',
    (e) => {
      setKind('touch');
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < innerWidth / 2 && touch.stickId < 0) {
          touch.stickId = t.identifier;
          touch.origin.set(t.clientX, t.clientY);
          touch.stick.set(0, 0);
          stickEl.style.display = 'block';
          stickEl.style.left = `${t.clientX}px`;
          stickEl.style.top = `${t.clientY}px`;
        } else if (touch.lookId < 0) {
          touch.lookId = t.identifier;
          touch.lastLookX = t.clientX;
        }
      }
    },
    { passive: true },
  );

  addEventListener(
    'touchmove',
    (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === touch.stickId) {
          touch.stick.set(t.clientX - touch.origin.x, t.clientY - touch.origin.y);
          if (touch.stick.length() > STICK_RADIUS) touch.stick.setLength(STICK_RADIUS);
          if (nub) nub.style.transform = `translate(${touch.stick.x}px, ${touch.stick.y}px)`;
        } else if (t.identifier === touch.lookId) {
          lookDelta += (t.clientX - touch.lastLookX) * 0.006;
          touch.lastLookX = t.clientX;
        }
      }
    },
    { passive: true },
  );

  const endTouch = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === touch.stickId) {
        touch.stickId = -1;
        touch.stick.set(0, 0);
        stickEl.style.display = 'none';
        if (nub) nub.style.transform = '';
      } else if (t.identifier === touch.lookId) {
        touch.lookId = -1;
      }
    }
  };
  addEventListener('touchend', endTouch);
  addEventListener('touchcancel', endTouch);

  return {
    get kind() {
      return lastKind;
    },
    onKindChange(fn: (kind: InputKind) => void) {
      listeners.push(fn);
    },
    /** Reads all devices. Returns movement (x right, y forward) and camera turn for this frame. */
    poll(dt: number) {
      move.set(0, 0);
      let look = lookDelta;
      lookDelta = 0;

      // Keyboard.
      if (keys.has('KeyW') || keys.has('ArrowUp')) move.y += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) move.y -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) move.x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) move.x += 1;
      if (keys.has('KeyQ')) look -= 1.8 * dt;
      if (keys.has('KeyE')) look += 1.8 * dt;

      // Gamepad.
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        const lx = deadzone(pad.axes[0] ?? 0);
        const ly = deadzone(pad.axes[1] ?? 0);
        const rx = deadzone(pad.axes[2] ?? 0);
        if (lx || ly || rx) setKind('gamepad');
        move.x += lx;
        move.y -= ly;
        look += rx * 2.2 * dt;
      }

      // Touch stick.
      if (touch.stickId >= 0) {
        move.x += touch.stick.x / STICK_RADIUS;
        move.y -= touch.stick.y / STICK_RADIUS;
      }

      if (move.length() > 1) move.normalize();
      return { move, look };
    },
  };
}
