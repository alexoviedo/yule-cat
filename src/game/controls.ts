/**
 * One control scheme for every device.
 *
 * Keyboard: ←/A run (forward is LEFT), →/D back off, Space/W/↑ jump,
 *           ↓/S slide · brace · hide, E throw pompom, Shift burst, Esc pause.
 * Gamepad (incl. Xbox Edge): left stick / d-pad move, A jump, B slide, X pompom,
 *           Y or RT burst, Start pause.
 * Touch: hold the run pad (left thumb) to run, drag it right to back off;
 *        Jump / Slide / Pompom / Burst on the right; every finger tracked.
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

  // --- Touch: a run pad for the left thumb, action buttons for the right.
  // Every finger is tracked by pointerId, so run + jump + slide work together.
  // Touches anywhere else (the canvas) do nothing.
  const touchHeld = empty();
  const holders = new Map<number, keyof Buttons>();
  let touchMove = 0;
  let padId = -1;

  const pad = document.createElement('div');
  pad.id = 'touch-pad';
  pad.innerHTML = `
    <div class="tp-run"><span class="tp-arrow">◀ run</span><div class="tp-nub"></div></div>
    <div class="tp-buttons">
      <button data-b="decoy" class="small">Pompom</button>
      <button data-b="burst" class="small">Burst</button>
      <button data-b="down" class="big">Slide</button>
      <button data-b="jump" class="big">Jump</button>
    </div>
    <button class="tp-pause" data-b="pause">II</button>`;
  document.body.appendChild(pad);
  const runEl = pad.querySelector<HTMLElement>('.tp-run')!;
  const nubEl = pad.querySelector<HTMLElement>('.tp-nub')!;

  const refresh = () => {
    for (const key of Object.keys(touchHeld) as Array<keyof Buttons>) touchHeld[key] = false;
    for (const key of holders.values()) touchHeld[key] = true;
  };
  for (const btn of Array.from(pad.querySelectorAll<HTMLButtonElement>('button'))) {
    const b = btn.dataset.b as keyof Buttons;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture?.(e.pointerId);
      holders.set(e.pointerId, b);
      refresh();
      anyKey = true;
      btn.classList.add('on');
      if (e.pointerType === 'touch') setDevice('touch');
    });
    const off = (e: PointerEvent) => {
      if (holders.get(e.pointerId) !== b) return;
      holders.delete(e.pointerId);
      refresh();
      if (![...holders.values()].includes(b)) btn.classList.remove('on');
    };
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
  }

  // Run pad: a thumb resting on it runs forward; drag it right to stop or back off.
  const padMove = (e: PointerEvent) => {
    const r = runEl.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    touchMove = dx > 18 ? Math.min(1, (dx - 18) / 36) : -1;
    nubEl.style.transform = `translateX(${Math.max(-40, Math.min(40, dx))}px)`;
  };
  runEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (padId >= 0) return;
    padId = e.pointerId;
    runEl.setPointerCapture?.(e.pointerId);
    runEl.classList.add('on');
    anyKey = true;
    if (e.pointerType === 'touch') setDevice('touch');
    padMove(e);
  });
  runEl.addEventListener('pointermove', (e) => {
    if (e.pointerId === padId) padMove(e);
  });
  const padUp = (e: PointerEvent) => {
    if (e.pointerId !== padId) return;
    padId = -1;
    touchMove = 0;
    runEl.classList.remove('on');
    nubEl.style.transform = '';
  };
  runEl.addEventListener('pointerup', padUp);
  runEl.addEventListener('pointercancel', padUp);
  runEl.addEventListener('lostpointercapture', padUp);
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') setDevice('touch');
  });

  let prev = empty();
  let override: (() => ControlFrame | null) | null = null;
  let last: ControlFrame = { moveX: 0, held: empty(), pressed: empty(), anyPressed: false };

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
    /** The last polled frame (for tests). */
    get last() {
      return last;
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
      held.pause ||= touchHeld.pause;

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
      last = { moveX, held, pressed, anyPressed };
      return last;
    },
  };
}

export type Controls = ReturnType<typeof createControls>;
