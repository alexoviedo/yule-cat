import type { InputKind } from '../input/input';

const HINTS: Record<InputKind, string> = {
  keyboard: 'WASD to walk · Q / E or drag to look',
  gamepad: 'Left stick to walk · right stick to look',
  touch: 'Drag left side to walk · drag right side to look',
};

export function createHud() {
  const hud = document.getElementById('hud')!;
  const title = document.getElementById('title')!;
  const hint = document.getElementById('controls-hint')!;
  const fullscreenBtn = document.getElementById('btn-fullscreen') as HTMLButtonElement;

  const params = new URLSearchParams(location.search);
  if (params.get('hud') === '0') hud.classList.add('hidden');
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') hud.classList.toggle('hidden');
  });

  if (!document.fullscreenEnabled) {
    fullscreenBtn.style.display = 'none';
  } else {
    fullscreenBtn.addEventListener('click', () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    });
  }

  let titleHidden = false;
  const hideTitle = () => {
    if (titleHidden) return;
    titleHidden = true;
    title.classList.add('hidden');
  };
  setTimeout(hideTitle, 6000);

  let frames = 0;
  let elapsed = 0;
  let fps = 0;

  return {
    setInputKind(kind: InputKind) {
      hint.textContent = HINTS[kind];
    },
    hideTitle,
    update(dt: number, info: { backend: string; tier: string; note?: string }) {
      frames++;
      elapsed += dt;
      if (elapsed >= 0.5) {
        fps = Math.round(frames / elapsed);
        frames = 0;
        elapsed = 0;
        hud.textContent = `${info.backend} · ${info.tier} · ${fps} fps${info.note ? `\n${info.note}` : ''}`;
      }
    },
  };
}

export function showError(message: string) {
  const el = document.getElementById('error')!;
  el.textContent = message;
  el.style.display = 'grid';
}
