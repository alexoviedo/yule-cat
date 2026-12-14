/**
 * One control scheme for every device.
 *
 * Keyboard: ←/A run (forward is LEFT), →/D back off, Space/W/↑ jump,
 *           ↓/S slide · brace · hide, E throw pompom, Shift burst, Esc pause.
 * Gamepad (incl. Xbox Edge): left stick / d-pad move, A jump, B slide, X pompom,
 *           Y or RT burst, Start pause.
 * Touch: drag on the left half to run; buttons on the right.
 */

export interface Buttons {
  jump: boolean;
  down: boolean;
  decoy: boolean;
  burst: boolean;
  pause: boolean;
}

export interface ControlFrame {
  /** -1 = run forward (left on screen), +1 = back off (right). */
  moveX: number;
  held: Buttons;
  pressed: Buttons;
  /** True on the first frame any button or key was pressed (to start the game). */
  anyPressed: boolean;
}

export type Device = 'keyboard' | 'gamepad' | 'touch';

const empty = (): Buttons => ({ jump: false, down: false, decoy: false, burst: false, pause: false });

export function createControls() {
  const keys = new Set<string>();
  let device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
  const deviceListeners: Array<(d: Device) => void> = [];
  const setDevice = (d: Device) => {
    if (d === device) return;
    device = d;
    deviceListeners.forEach((fn) => fn(d));
  };

  let anyKey = false;
  addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    anyKey = true;
    setDevice('keyboard');
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // --- Touch: left-half drag stick + right-side buttons.
  const touchHeld = empty();
  let touchMove = 0;
  let stickId = -1;
  let stickX0 = 0;

  const pad = document.createElement('div');
  pad.id = 'touch-pad';
  pad.innerHTML = `
    <div class="tp-stick"><div class="tp-nub"></div></div>
    <div class="tp-buttons">
      <button data-b="decoy">Pompom</button>
      <button data-b="burst">Burst</button>
      <button data-b="down" class="big">Slide</button>
      <button data-b="jump" class="big">Jump</button>
    </div>`;
  document.body.appendChild(pad);
  const stickEl = pad.querySelector<HTMLElement>('.tp-stick')!;
  const nubEl = pad.querySelector<HTMLElement>('.tp-nub')!;

  for (const btn of Array.from(pad.querySelectorAll<HTMLButtonElement>('button'))) {
    const b = btn.dataset.b as keyof Buttons;
    const on = (e: Event) => {
      e.preventDefault();
      touchHeld[b] = true;
      anyKey = true;
      btn.classList.add('on');
    };
    const off = (e: Event) => {
      e.preventDefault();
      touchHeld[b] = false;
      btn.classList.remove('on');
    };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('pointerleave', off);
  }

  addEventListener(
    'touchstart',
    (e) => {
      setDevice('touch');
      anyKey = true;
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < innerWidth * 0.45 && stickId < 0) {
          stickId = t.identifier;
          stickX0 = t.clientX;
          stickEl.style.display = 'block';
          stickEl.style.left = `${t.clientX}px`;
          stickEl.style.top = `${t.clientY}px`;
        }
      }
    },
    { passive: true },
  );
  addEventListener(
    'touchmove',
    (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== stickId) continue;
        const dx = Math.max(-50, Math.min(50, t.clientX - stickX0));
        touchMove = dx / 50;
        nubEl.style.transform = `translateX(${dx}px)`;
      }
    },
    { passive: true },
  );
  const endTouch = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== stickId) continue;
      stickId = -1;
      touchMove = 0;
      stickEl.style.display = 'none';
      nubEl.style.transform = '';
    }
  };
  addEventListener('touchend', endTouch);
  addEventListener('touchcancel', endTouch);

  let prev = empty();
  let override: (() => ControlFrame | null) | null = null;

  const k = (...codes: string[]) => codes.some((c) => keys.has(c));

  return {
    get device() {
      return device;
    },
    onDeviceChange(fn: (d: Device) => void) {
      deviceListeners.push(fn);
    },
    /** Lets an autopilot drive the game (used for automated testing). */
    setOverride(fn: (() => ControlFrame | null) | null) {
      override = fn;
    },
    showTouch(show: boolean) {
      pad.style.display = show ? 'block' : 'none';
    },
    poll(): ControlFrame {
      if (override) {
        const f = override();
        if (f) return f;
      }

      let moveX = 0;
      const held = empty();

      if (k('ArrowLeft', 'KeyA')) moveX -= 1;
      if (k('ArrowRight', 'KeyD')) moveX += 1;
      held.jump = k('Space', 'KeyW', 'ArrowUp');
      held.down = k('KeyS', 'ArrowDown');
      held.decoy = k('KeyE', 'KeyF');
      held.burst = k('ShiftLeft', 'ShiftRight', 'KeyQ');
      held.pause = k('Escape', 'KeyP');

      for (const gp of navigator.getGamepads ? navigator.getGamepads() : []) {
        if (!gp) continue;
        const btn = (i: number) => !!gp.buttons[i]?.pressed;
        const ax = gp.axes[0] ?? 0;
        const ay = gp.axes[1] ?? 0;
        let gx = Math.abs(ax) > 0.2 ? ax : 0;
        if (btn(14)) gx = -1;
        if (btn(15)) gx = 1;
        const any = gx !== 0 || gp.buttons.some((b) => b.pressed);
        if (any) setDevice('gamepad');
        moveX += gx;
        held.jump ||= btn(0) || btn(12);
        held.down ||= btn(1) || btn(13) || ay > 0.6;
        held.decoy ||= btn(2) || btn(4);
        held.burst ||= btn(3) || btn(7) || btn(5);
        held.pause ||= btn(9);
        if (any) anyKey = true;
      }

      moveX += touchMove;
      held.jump ||= touchHeld.jump;
      held.down ||= touchHeld.down;
      held.decoy ||= touchHeld.decoy;
      held.burst ||= touchHeld.burst;

      moveX = Math.max(-1, Math.min(1, moveX));
      const pressed: Buttons = {
        jump: held.jump && !prev.jump,
        down: held.down && !prev.down,
        decoy: held.decoy && !prev.decoy,
        burst: held.burst && !prev.burst,
        pause: held.pause && !prev.pause,
      };
      prev = held;
      const anyPressed = anyKey;
      anyKey = false;
      return { moveX, held, pressed, anyPressed };
    },
  };
}

export type Controls = ReturnType<typeof createControls>;
