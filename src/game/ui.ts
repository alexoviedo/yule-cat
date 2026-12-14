import type { Device } from './controls';
import { enterFullscreen, exitFullscreen, fullscreenSupported, isFullscreen, onTap } from './mobile';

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
#ui .hud .garments, #ui .hud .boons { font-size: 14px; opacity: .9; }
#ui .hud .garments s { opacity: .45; }
#ui .stop { position: absolute; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); font-size: 15px; font-style: italic; opacity: .85; text-shadow: 0 2px 8px #000a; white-space: nowrap; }
#ui .tracks { position: absolute; left: 50%; top: calc(max(12px, env(safe-area-inset-top)) + 26px); width: min(340px, 60vw); transform: translateX(-50%); display: none; text-align: center; font-size: 14px; }
#ui .tracks.show { display: block; }
#ui .tracks .bar { height: 12px; margin-top: 4px; border-radius: 7px; background: #ffffff22; border: 1px solid #ffffff55; overflow: hidden; }
#ui .tracks .bar i { display: block; height: 100%; background: linear-gradient(90deg, #ffc21f, #d2302a); }
#ui .panel { position: absolute; left: 50%; bottom: max(14px, env(safe-area-inset-bottom)); transform: translateX(-50%); width: min(720px, 94vw); display: none; pointer-events: auto; text-align: center; background: #050d22e6; border: 1px solid #a9c6ea55; border-radius: 16px; padding: 12px 14px 14px; z-index: 8; }
#ui .panel.show { display: block; }
#ui .panel h3 { margin: 0 0 2px; font-weight: 400; font-size: clamp(18px, 3.4vw, 26px); }
#ui .panel .sub { margin: 0 0 10px; font-size: 14px; opacity: .85; font-style: italic; }
#ui .opts { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
#ui .opts button { flex: 1 1 140px; max-width: 220px; min-height: 72px; font: 16px Georgia, serif; color: #e8f0fb; background: #1d4a8a66; border: 2px solid #a9c6ea77; border-radius: 14px; padding: 8px 10px; cursor: pointer; touch-action: manipulation; }
#ui .opts button small { display: block; font-size: 12.5px; opacity: .85; margin-top: 3px; font-style: italic; }
#ui .opts button.focus { border-color: #ffc21f; box-shadow: 0 0 14px #ffc21f66; }
#ui .opts button.cost { border-color: #d2302aaa; }
#ui .opts button:disabled { opacity: .35; }
#ui .knit .track { position: relative; height: 34px; margin: 6px auto 10px; width: 86%; border-radius: 17px; background: #ffffff14; border: 1px solid #ffffff44; }
#ui .knit .ring { position: absolute; top: 50%; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; border: 3px solid #ffc21f; left: 70%; }
#ui .knit .marker { position: absolute; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: #f1ece0; box-shadow: 0 0 10px #fff8; }
#ui .knit .stitches { display: flex; gap: 10px; justify-content: center; margin-bottom: 8px; font-size: 22px; }
#ui .knit .stitches span { opacity: .3; }
#ui .knit .stitches span.clean { opacity: 1; color: #ffe08a; }
#ui .knit .stitches span.messy { opacity: 1; color: #a9c6ea; }
#ui .knit .stitches span.miss { opacity: .7; color: #d2302a; }
#ui .knit .tap { width: 150px; height: 84px; border-radius: 42px; font: 22px Georgia, serif; color: #050d22; background: #f1ece0; border: 0; touch-action: none; }
#ui .knit .tap.on { background: #ffc21f; }
#ui .boon .opts button { min-height: 92px; }
#ui .rotate { display: none; position: absolute; left: 50%; top: 38%; transform: translate(-50%, -50%); padding: 16px 22px; border-radius: 14px; background: #050d22dd; border: 1px solid #a9c6ea55; font-size: 18px; text-align: center; z-index: 9; }
#ui .rotate b { display: block; font-size: 40px; font-weight: 400; animation: spin 2.4s ease-in-out infinite; }
@keyframes spin { 0%, 30% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }
@media (orientation: portrait) and (pointer: coarse) { #ui .hud .garments, #ui .hud .boons { font-size: 14px; opacity: .9; }
#ui .hud .garments s { opacity: .45; }
#ui .stop { position: absolute; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); font-size: 15px; font-style: italic; opacity: .85; text-shadow: 0 2px 8px #000a; white-space: nowrap; }
#ui .tracks { position: absolute; left: 50%; top: calc(max(12px, env(safe-area-inset-top)) + 26px); width: min(340px, 60vw); transform: translateX(-50%); display: none; text-align: center; font-size: 14px; }
#ui .tracks.show { display: block; }
#ui .tracks .bar { height: 12px; margin-top: 4px; border-radius: 7px; background: #ffffff22; border: 1px solid #ffffff55; overflow: hidden; }
#ui .tracks .bar i { display: block; height: 100%; background: linear-gradient(90deg, #ffc21f, #d2302a); }
#ui .panel { position: absolute; left: 50%; bottom: max(14px, env(safe-area-inset-bottom)); transform: translateX(-50%); width: min(720px, 94vw); display: none; pointer-events: auto; text-align: center; background: #050d22e6; border: 1px solid #a9c6ea55; border-radius: 16px; padding: 12px 14px 14px; z-index: 8; }
#ui .panel.show { display: block; }
#ui .panel h3 { margin: 0 0 2px; font-weight: 400; font-size: clamp(18px, 3.4vw, 26px); }
#ui .panel .sub { margin: 0 0 10px; font-size: 14px; opacity: .85; font-style: italic; }
#ui .opts { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
#ui .opts button { flex: 1 1 140px; max-width: 220px; min-height: 72px; font: 16px Georgia, serif; color: #e8f0fb; background: #1d4a8a66; border: 2px solid #a9c6ea77; border-radius: 14px; padding: 8px 10px; cursor: pointer; touch-action: manipulation; }
#ui .opts button small { display: block; font-size: 12.5px; opacity: .85; margin-top: 3px; font-style: italic; }
#ui .opts button.focus { border-color: #ffc21f; box-shadow: 0 0 14px #ffc21f66; }
#ui .opts button.cost { border-color: #d2302aaa; }
#ui .opts button:disabled { opacity: .35; }
#ui .knit .track { position: relative; height: 34px; margin: 6px auto 10px; width: 86%; border-radius: 17px; background: #ffffff14; border: 1px solid #ffffff44; }
#ui .knit .ring { position: absolute; top: 50%; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; border: 3px solid #ffc21f; left: 70%; }
#ui .knit .marker { position: absolute; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: #f1ece0; box-shadow: 0 0 10px #fff8; }
#ui .knit .stitches { display: flex; gap: 10px; justify-content: center; margin-bottom: 8px; font-size: 22px; }
#ui .knit .stitches span { opacity: .3; }
#ui .knit .stitches span.clean { opacity: 1; color: #ffe08a; }
#ui .knit .stitches span.messy { opacity: 1; color: #a9c6ea; }
#ui .knit .stitches span.miss { opacity: .7; color: #d2302a; }
#ui .knit .tap { width: 150px; height: 84px; border-radius: 42px; font: 22px Georgia, serif; color: #050d22; background: #f1ece0; border: 0; touch-action: none; }
#ui .knit .tap.on { background: #ffc21f; }
#ui .boon .opts button { min-height: 92px; }
#ui .rotate { display: block; } }
#ui .top-right { position: absolute; right: max(12px, env(safe-area-inset-right)); top: max(10px, env(safe-area-inset-top)); display: flex; gap: 8px; pointer-events: auto; }
#ui .top-right button { font: 14px Georgia, serif; color: #e8f0fb; background: #050d2299; border: 1px solid #a9c6ea55; border-radius: 10px; min-height: 44px; padding: 6px 12px; cursor: pointer; }
.flash { position: fixed; inset: 0; pointer-events: none; opacity: 0; z-index: 5; }
#touch-pad { position: fixed; inset: 0; pointer-events: none; display: none; z-index: 6; }
#touch-pad button, #touch-pad .tp-run { touch-action: none; -webkit-user-select: none; user-select: none; pointer-events: auto; }
#touch-pad .tp-run { position: fixed; left: max(16px, calc(env(safe-area-inset-left) + 8px)); bottom: max(16px, env(safe-area-inset-bottom)); width: 132px; height: 92px; border-radius: 46px; border: 2px solid #dce8f766; background: #050d2266; }
#touch-pad .tp-run.on { background: #dce8f733; }
#touch-pad .tp-arrow { position: absolute; left: 0; right: 0; top: 6px; text-align: center; font: 13px Georgia, serif; color: #e8f0fbaa; pointer-events: none; }
#touch-pad .tp-nub { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -18px 0 0 -23px; border-radius: 50%; background: #dce8f766; pointer-events: none; }
#touch-pad .tp-buttons { position: fixed; right: max(16px, calc(env(safe-area-inset-right) + 8px)); bottom: max(16px, env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(2, 88px); gap: 10px; justify-items: center; align-items: end; }
#touch-pad button { border-radius: 16px; border: 2px solid #dce8f777; background: #050d2277; color: #e8f0fb; font: 14px Georgia, serif; padding: 0; }
#touch-pad button.small { width: 72px; height: 64px; }
#touch-pad button.big { width: 88px; height: 88px; border-radius: 50%; font-size: 16px; }
#touch-pad button.on { background: #dce8f755; }
#touch-pad .tp-pause { position: fixed; right: max(12px, env(safe-area-inset-right)); top: calc(max(10px, env(safe-area-inset-top)) + 54px); width: 56px; height: 48px; }
.a2hs { position: fixed; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); z-index: 20; max-width: 86vw; padding: 12px 16px; border-radius: 12px; background: #050d22ee; border: 1px solid #ffc21f88; color: #e8f0fb; font: 15px/1.4 Georgia, serif; text-align: center; }
.a2hs span { display: inline-block; margin-left: 12px; padding: 4px 12px; border-radius: 8px; background: #e8f0fb; color: #050d22; }
`;

const KEYS: Record<Device, string> = {
  keyboard: '← / A run · Space jump · ↓ slide, brace, hide · E throw pompom · Shift burst · Esc pause',
  gamepad: 'Stick run · A jump · B slide, brace, hide · X throw pompom · Y burst · Start pause',
  touch: 'Hold the run pad (left thumb) to run, drag it right to back off · Jump and Slide on the right',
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
      <div class="courage"><i></i></div>
      <div class="garments"></div>
      <div class="boons"></div>
    </div>
    <div class="stop"></div>
    <div class="tracks"><span class="tlabel">The Cat's tracks are coming</span><div class="bar"><i></i></div></div>
    <div class="panel gift"><h3></h3><p class="sub"></p><div class="opts"></div></div>
    <div class="panel knit"><h3>Knit!</h3><p class="sub">Tap as the yarn crosses the ring</p><div class="stitches"></div><div class="track"><div class="ring"></div><div class="marker"></div></div><button class="tap">KNIT</button></div>
    <div class="panel boon"><h3>A Yule Lad steps out of the dark</h3><p class="sub">"Pick one, little one. It lasts the night."</p><div class="opts"></div></div>
    <div class="top-right"><button class="mute">Sound on</button><button class="fs">Full screen</button></div>
    <div class="prompt"></div>
    <div class="breath"><i></i></div>
    <div class="rotate"><b>↻</b>Turn your phone sideways</div>
    <div class="screen title show">
      <div>
        <h1>YULE CAT</h1>
        <p>Last Stitch · Run the Yule Cat's road to three farms. Knit something warm for each child before the Cat arrives, then reach home by dawn.</p>
        <p class="keys"></p>
        <div class="go">Tap or press any button to start</div>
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
  if (!fullscreenSupported()) fsBtn.style.display = 'none';
  onTap(fsBtn, () => {
    if (isFullscreen()) exitFullscreen();
    else void enterFullscreen();
  });

  return {
    muteButton: $<HTMLButtonElement>('.mute'),
    againButton: $<HTMLButtonElement>('.again'),
    titleScreen: $('.screen.title'),
    setDevice(d: Device) {
      $('.keys').textContent = KEYS[d];
    },
    showScreen(name: 'title' | 'pause' | 'end' | null) {
      if (name) for (const n of ['gift', 'boon', 'knit']) $(`.panel.${n}`).classList.remove('show');
      for (const n of ['title', 'pause', 'end']) $(`.screen.${n}`).classList.toggle('show', n === name);
    },
    showEnd(title: string, text: string) {
      $('.end-title').textContent = title;
      $('.end-text').innerHTML = text;
      this.showScreen('end');
    },
    hud(s: { health: number; wool: number; courage: number; socks: boolean; pompom: boolean; pompomReady: boolean; boons: string[] }) {
      hearts.forEach((h, i) => h.classList.toggle('lost', i >= s.health));
      $('.wool b').textContent = String(s.wool);
      const g = `${s.socks ? 'Socks' : '<s>Socks</s>'} · ${s.pompom ? (s.pompomReady ? 'Pompom' : 'Pompom…') : '<s>Pompom</s>'}`;
      if ($('.garments').innerHTML !== g) $('.garments').innerHTML = g;
      const b = s.boons.join(' · ');
      if ($('.boons').textContent !== b) $('.boons').textContent = b;
      $<HTMLElement>('.courage i').style.width = `${Math.round(s.courage)}%`;
      $('.courage').classList.toggle('full', s.courage >= 100);
    },
    stop(text: string) {
      $('.stop').textContent = text;
    },
    tracks(show: boolean, frac = 0, label = '') {
      $('.tracks').classList.toggle('show', show);
      $<HTMLElement>('.tracks i').style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
      if (label) $('.tlabel').textContent = label;
    },
    /** Shows a row of option buttons in a panel. Returns the buttons (for focus by keys/gamepad). */
    options(panel: 'gift' | 'boon', title: string | null, sub: string | null, items: Array<{ id: string; label: string; sub: string; enabled?: boolean; cost?: boolean }>, onPick: (id: string) => void) {
      const el = $(`.panel.${panel}`);
      if (title !== null) el.querySelector('h3')!.textContent = title;
      if (sub !== null) el.querySelector('.sub')!.textContent = sub;
      const box = el.querySelector('.opts')!;
      box.innerHTML = '';
      const buttons = items.map((it) => {
        const b = document.createElement('button');
        b.innerHTML = `${it.label}<small>${it.sub}</small>`;
        b.disabled = it.enabled === false;
        if (it.cost) b.classList.add('cost');
        onTap(b, () => {
          if (!b.disabled) onPick(it.id);
        });
        box.appendChild(b);
        return { id: it.id, el: b };
      });
      el.classList.add('show');
      return buttons;
    },
    hidePanel(panel: 'gift' | 'boon' | 'knit') {
      $(`.panel.${panel}`).classList.remove('show');
    },
    knit(show: boolean, marker = 0, ring = 0.7, stitches: Array<string | null> = []) {
      const el = $('.panel.knit');
      el.classList.toggle('show', show);
      if (!show) return;
      $<HTMLElement>('.knit .marker').style.left = `${marker * 100}%`;
      $<HTMLElement>('.knit .ring').style.left = `${ring * 100}%`;
      const html = stitches.map((s) => `<span class="${s ?? ''}">${s === 'miss' ? '✕' : '✿'}</span>`).join('');
      if ($('.knit .stitches').innerHTML !== html) $('.knit .stitches').innerHTML = html;
    },
    knitButton: root.querySelector<HTMLButtonElement>('.knit .tap')!,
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
