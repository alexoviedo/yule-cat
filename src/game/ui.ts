import type { Device } from './controls';

const CSS = `
#ui { position: fixed; inset: 0; pointer-events: none; font-family: Georgia, 'Iowan Old Style', serif; color: #e8f0fb; }
#ui .hud { position: absolute; left: max(14px, env(safe-area-inset-left)); top: max(12px, env(safe-area-inset-top)); display: flex; gap: 18px; align-items: center; font-size: 18px; text-shadow: 0 2px 8px #0009; }
#ui .hearts span { display: inline-block; width: 22px; text-align: center; color: #dcebff; }
#ui .hearts span.lost { opacity: 0.2; }
#ui .wool b, #ui .poms b { font-weight: 600; }
#ui .courage { width: 140px; height: 10px; border-radius: 6px; background: #ffffff22; overflow: hidden; border: 1px solid #ffffff44; }
#ui .courage i { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, #ffc21f, #ffe08a); transition: width .15s; }
#ui .courage.full { box-shadow: 0 0 14px #ffc21f; }
#ui .prompt { position: absolute; left: 50%; top: 24%; transform: translate(-50%, -50%); font-size: clamp(22px, 4.4vw, 46px); letter-spacing: .03em; text-align: center; text-shadow: 0 3px 18px #000c; opacity: 0; transition: opacity .2s; white-space: nowrap; }
#ui .prompt small { display: block; font-size: .45em; opacity: .85; margin-top: .3em; font-style: italic; }
#ui .prompt.show { opacity: 1; }
#ui .breath { position: absolute; left: 50%; top: 62%; width: 160px; height: 8px; margin-left: -80px; border-radius: 6px; background: #ffffff22; overflow: hidden; opacity: 0; }
#ui .breath i { display: block; height: 100%; background: #a9c6ea; }
#ui .breath.show { opacity: 1; }
#ui .screen { position: absolute; inset: 0; display: none; place-content: center; text-align: center; background: radial-gradient(ellipse at center, #07122acc, #07122af5); pointer-events: auto; padding: 24px; }
#ui .screen.show { display: grid; }
#ui .screen h1 { margin: 0; font-weight: 400; font-size: clamp(40px, 9vw, 96px); letter-spacing: .06em; }
#ui .screen h2 { margin: 0; font-weight: 400; font-size: clamp(28px, 5vw, 52px); }
#ui .screen p { margin: .5em auto 0; max-width: 560px; font-size: clamp(14px, 2vw, 18px); line-height: 1.5; opacity: .9; }
#ui .screen .keys { font-size: 14px; opacity: .75; margin-top: 1.6em; line-height: 1.8; }
#ui .screen .go { margin-top: 1.8em; font-size: 18px; animation: pulse 1.4s infinite; }
#ui .screen button { pointer-events: auto; margin-top: 1.4em; font: 18px Georgia, serif; color: #07122a; background: #e8f0fb; border: 0; border-radius: 10px; padding: 10px 22px; cursor: pointer; }
@keyframes pulse { 50% { opacity: .45; } }
#ui .rotate { display: none; position: absolute; left: 50%; bottom: 18%; transform: translateX(-50%); font-size: 14px; opacity: .8; font-style: italic; }
@media (orientation: portrait) and (pointer: coarse) { #ui .rotate { display: block; } }
#ui .top-right { position: absolute; right: max(12px, env(safe-area-inset-right)); top: max(10px, env(safe-area-inset-top)); display: flex; gap: 8px; pointer-events: auto; }
#ui .top-right button { font: 13px Georgia, serif; color: #e8f0fb; background: #07122a99; border: 1px solid #a9c6ea55; border-radius: 8px; padding: 6px 10px; cursor: pointer; }
.flash { position: fixed; inset: 0; pointer-events: none; opacity: 0; z-index: 5; }
#touch-pad { position: fixed; inset: 0; pointer-events: none; display: none; z-index: 6; }
#touch-pad .tp-stick { position: fixed; width: 110px; height: 56px; margin: -28px 0 0 -55px; border-radius: 28px; border: 1.5px solid #dce8f766; background: #07122a40; display: none; }
#touch-pad .tp-nub { position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; background: #dce8f766; }
#touch-pad .tp-buttons { position: fixed; right: max(14px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(2, auto); gap: 10px; pointer-events: auto; }
#touch-pad button { width: 68px; height: 48px; border-radius: 14px; border: 1.5px solid #dce8f777; background: #07122a77; color: #e8f0fb; font: 13px Georgia, serif; touch-action: none; }
#touch-pad button.big { width: 84px; height: 84px; border-radius: 50%; font-size: 15px; }
#touch-pad button.on { background: #dce8f744; }
`;

const KEYS: Record<Device, string> = {
  keyboard: '← / A run · Space jump · ↓ slide, brace, hide · E throw pompom · Shift burst · Esc pause',
  gamepad: 'Stick run · A jump · B slide, brace, hide · X throw pompom · Y burst · Start pause',
  touch: 'Drag left side to run · Jump and Slide buttons on the right',
};

export function createUI() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'ui';
  root.innerHTML = `
    <div class="hud">
      <div class="hearts"><span>❄</span><span>❄</span><span>❄</span></div>
      <div class="wool">Wool <b>0</b></div>
      <div class="poms">Pompoms <b>1</b></div>
      <div class="courage"><i></i></div>
    </div>
    <div class="top-right"><button class="mute">Sound on</button><button class="fs">Full screen</button></div>
    <div class="prompt"></div>
    <div class="breath"><i></i></div>
    <div class="rotate">Turn your phone sideways for the best view</div>
    <div class="screen title show">
      <div>
        <h1>YULE CAT</h1>
        <p>Night 1 · chase prototype. Run from the Cat, hide when it loses you, and get home.</p>
        <p class="keys"></p>
        <div class="go">Press any button or tap to start</div>
      </div>
    </div>
    <div class="screen pause"><div><h2>Paused</h2><p>Press pause again to keep running.</p></div></div>
    <div class="screen end"><div><h2 class="end-title"></h2><p class="end-text"></p><button class="again">Run it again</button></div></div>`;
  document.body.appendChild(root);

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const hearts = Array.from(root.querySelectorAll<HTMLSpanElement>('.hearts span'));
  const prompt = $('.prompt');
  let promptT = 0;

  const fsBtn = $<HTMLButtonElement>('.fs');
  if (!document.fullscreenEnabled) fsBtn.style.display = 'none';
  fsBtn.addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  });

  return {
    muteButton: $<HTMLButtonElement>('.mute'),
    againButton: $<HTMLButtonElement>('.again'),
    setDevice(d: Device) {
      $('.keys').textContent = KEYS[d];
    },
    showScreen(name: 'title' | 'pause' | 'end' | null) {
      for (const n of ['title', 'pause', 'end']) $(`.screen.${n}`).classList.toggle('show', n === name);
    },
    showEnd(title: string, text: string) {
      $('.end-title').textContent = title;
      $('.end-text').innerHTML = text;
      this.showScreen('end');
    },
    hud(s: { health: number; wool: number; pompoms: number; courage: number }) {
      hearts.forEach((h, i) => h.classList.toggle('lost', i >= s.health));
      $('.wool b').textContent = String(s.wool);
      $('.poms b').textContent = String(s.pompoms);
      $<HTMLElement>('.courage i').style.width = `${Math.round(s.courage)}%`;
      $('.courage').classList.toggle('full', s.courage >= 100);
    },
    breath(show: boolean, value: number) {
      $('.breath').classList.toggle('show', show);
      $<HTMLElement>('.breath i').style.width = `${Math.round(value * 100)}%`;
    },
    /** Shows a big centred message for `seconds`. `sub` is a smaller hint line. */
    say(text: string, seconds = 1.2, sub = '') {
      prompt.innerHTML = sub ? `${text}<small>${sub}</small>` : text;
      prompt.classList.add('show');
      promptT = seconds;
    },
    update(dt: number) {
      if (promptT > 0) {
        promptT -= dt;
        if (promptT <= 0) prompt.classList.remove('show');
      }
    },
  };
}

export type UI = ReturnType<typeof createUI>;
