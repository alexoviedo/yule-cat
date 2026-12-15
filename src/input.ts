import type { InputFrame } from './types';
import { markDevice } from './device';

/**
 * Unified input handler supporting:
 * - Desktop Keyboard (WASD / Arrows / Space / Shift / E / Q / D / 1 / 2)
 * - Mobile Touch buttons & canvas swipe gestures
 * - Xbox Edge / Standard W3C Gamepad API
 */
export class InputManager {
  private keysDown = new Set<string>();
  private queuedJump = false;
  private queuedSlide = false;
  private queuedDecoy = false;
  private queuedSprint = false;
  private queuedKnitTap = false;
  private queuedFarmDoor = false;
  private queuedFlee = false;
  private queuedGiveGarment: number | null = null;
  private queuedBoonIndex: number | null = null;

  // Touch virtual holds
  private touchJumpHeld = false;
  private touchSlideHeld = false;
  private touchQuickKnitHeld = false;

  // Previous gamepad button states for edge detection
  private prevGamepadButtons: boolean[] = [];

  /** Called for Esc / P / the controller's Start button. */
  public onPause: (() => void) | null = null;

  // Swipe tracking on canvas
  private touchStartX = 0;
  private touchStartY = 0;
  private touchActive = false;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    }
  }

  public attachCanvasTouch(el: HTMLElement): void {
    el.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 0) return;
        const t = e.touches[0];
        this.touchStartX = t.clientX;
        this.touchStartY = t.clientY;
        this.touchActive = true;
      },
      { passive: true }
    );

    el.addEventListener(
      'touchmove',
      (e) => {
        if (!this.touchActive || e.touches.length === 0) return;
        const t = e.touches[0];
        const dx = t.clientX - this.touchStartX;
        const dy = t.clientY - this.touchStartY;
        if (dy < -32) {
          this.queuedJump = true;
          this.touchActive = false;
        } else if (dy > 32) {
          this.queuedSlide = true;
          this.touchSlideHeld = true;
          this.touchActive = false;
        } else if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          this.queuedSprint = true;
          this.touchActive = false;
        }
      },
      { passive: true }
    );

    el.addEventListener(
      'touchend',
      () => {
        this.touchActive = false;
        this.touchSlideHeld = false;
      },
      { passive: true }
    );
  }

  public triggerJump(held?: boolean): void {
    this.queuedJump = true;
    this.queuedKnitTap = true;
    if (held !== undefined) this.touchJumpHeld = held;
  }

  public setTouchJumpHeld(held: boolean): void {
    if (held && !this.touchJumpHeld) {
      this.queuedJump = true;
      this.queuedKnitTap = true;
    }
    this.touchJumpHeld = held;
  }

  public setTouchSlideHeld(held: boolean): void {
    if (held && !this.touchSlideHeld) {
      this.queuedSlide = true;
    }
    this.touchSlideHeld = held;
  }

  public triggerDecoy(): void {
    this.queuedDecoy = true;
  }

  public triggerSprint(): void {
    this.queuedSprint = true;
  }

  public setTouchQuickKnitHeld(held: boolean): void {
    this.touchQuickKnitHeld = held;
  }

  public triggerKnitTap(): void {
    this.queuedKnitTap = true;
  }

  public triggerFarmDoor(): void {
    this.queuedFarmDoor = true;
  }

  public triggerGiveGarment(index: number): void {
    this.queuedGiveGarment = index;
  }

  public triggerFleeFarm(): void {
    this.queuedFlee = true;
  }

  public triggerChooseBoon(index: number): void {
    this.queuedBoonIndex = index;
  }

  public pollFrame(): InputFrame {
    this.pollGamepad();

    const jumpHeld =
      this.touchJumpHeld ||
      this.keysDown.has('Space') ||
      this.keysDown.has('ArrowUp') ||
      this.keysDown.has('KeyW') ||
      this.isGamepadButtonHeld(0);

    const slideHeld =
      this.touchSlideHeld ||
      this.keysDown.has('ArrowDown') ||
      this.keysDown.has('KeyS') ||
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('ShiftRight') ||
      this.isGamepadButtonHeld(1) ||
      this.isGamepadButtonHeld(6);

    const quickKnitHeld =
      this.touchQuickKnitHeld ||
      this.keysDown.has('KeyQ') ||
      this.keysDown.has('KeyK') ||
      this.isGamepadButtonHeld(3) ||
      this.isGamepadButtonHeld(4);

    const frame: InputFrame = {
      jumpPressed: this.queuedJump,
      jumpHeld,
      slideHeld,
      slidePressed: this.queuedSlide,
      decoyPressed: this.queuedDecoy,
      sprintPressed: this.queuedSprint,
      quickKnitHeld,
      knitTapPressed: this.queuedKnitTap,
      farmDoorPressed: this.queuedFarmDoor,
      giveGarmentIndex: this.queuedGiveGarment,
      fleeFarmPressed: this.queuedFlee,
      chooseBoonIndex: this.queuedBoonIndex
    };

    this.queuedJump = false;
    this.queuedSlide = false;
    this.queuedDecoy = false;
    this.queuedSprint = false;
    this.queuedKnitTap = false;
    this.queuedFarmDoor = false;
    this.queuedFlee = false;
    this.queuedGiveGarment = null;
    this.queuedBoonIndex = null;

    return frame;
  }

  private pollGamepad(): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const pad = pads?.[0];
    if (!pad) return;

    const buttons = pad.buttons.map((b) => b.pressed || b.value > 0.45);
    const justPressed = (idx: number) =>
      Boolean(buttons[idx]) && !Boolean(this.prevGamepadButtons[idx]);

    // Xbox layout: 0=A (Jump/Knit), 1=B (Slide/Brace), 2=X (Decoy), 3=Y (Quick-Knit/Door),
    // 4=LB (Give Garment 1 / Boon 1), 5=RB (Surge / Give Garment 2 / Boon 2), 14=Left, 15=Right
    if (justPressed(0) || justPressed(12)) {
      this.queuedJump = true;
      this.queuedKnitTap = true;
    }
    if (justPressed(1) || justPressed(6) || justPressed(13)) {
      this.queuedSlide = true;
    }
    if (justPressed(2) || justPressed(7)) {
      this.queuedDecoy = true;
    }
    if (justPressed(3)) {
      this.queuedFarmDoor = true;
    }
    if (justPressed(4) || justPressed(14)) {
      this.queuedGiveGarment = 0;
      this.queuedBoonIndex = 0;
    }
    if (justPressed(5) || justPressed(15)) {
      this.queuedSprint = true;
      this.queuedGiveGarment = 1;
      this.queuedBoonIndex = 1;
    }
    if (justPressed(8)) {
      this.queuedFlee = true;
    }
    if (justPressed(9)) this.onPause?.();
    if (buttons.some((v, i) => v && !this.prevGamepadButtons[i])) markDevice('gamepad');

    this.prevGamepadButtons = buttons;
  }

  private isGamepadButtonHeld(index: number): boolean {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
    const pad = navigator.getGamepads()?.[0];
    if (!pad || !pad.buttons[index]) return false;
    return pad.buttons[index].pressed || pad.buttons[index].value > 0.45;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    const isRepeat = this.keysDown.has(code);
    this.keysDown.add(code);
    if (isRepeat) return;

    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      this.queuedJump = true;
      this.queuedKnitTap = true;
    }
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.queuedSlide = true;
    }
    if (code === 'KeyE' || code === 'KeyF' || code === 'KeyJ') {
      this.queuedDecoy = true;
    }
    if (code === 'KeyD') {
      this.queuedSprint = true;
      this.queuedFarmDoor = true;
    }
    if (code === 'KeyA') {
      this.queuedSprint = true;
    }
    if (code === 'Digit1' || code === 'ArrowLeft') {
      if (code === 'ArrowLeft') this.queuedSprint = true;
      this.queuedGiveGarment = 0;
      this.queuedBoonIndex = 0;
    }
    if (code === 'Digit2' || code === 'ArrowRight') {
      if (code === 'ArrowRight') this.queuedSprint = true;
      this.queuedGiveGarment = 1;
      this.queuedBoonIndex = 1;
    }
    if (code === 'KeyX') {
      this.queuedFlee = true;
    }
    if (code === 'Escape' || code === 'KeyP') {
      this.onPause?.();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.touchJumpHeld = false;
    this.touchSlideHeld = false;
    this.touchQuickKnitHeld = false;
  };
}
