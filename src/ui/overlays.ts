import type { SoundEngine } from '../audio/soundEngine';
import { fullscreenSupported, isFullscreen, toggleFullscreen } from '../mobile';
import { settings, updateSettings, type Quality } from '../settings';
import type { Difficulty } from '../types';

const AUDIO_KEY = 'last_stitch_audio_v1';

/** True while any modal overlay (settings, pause, loading) is on screen: game input is ignored. */
export const overlayOpen = (): boolean =>
  !!document.querySelector('.overlay-modal:not(.hidden), #loading-screen:not(.gone)');

/** Volume sliders + toggles + quality. Opened from the hub and the pause menu. */
export function createSettingsPanel(sound: SoundEngine) {
  try {
    const saved = JSON.parse(localStorage.getItem(AUDIO_KEY) ?? 'null');
    if (saved) sound.setVolumes(saved);
  } catch {
    /* ignore a corrupt value */
  }

  const el = document.createElement('div');
  el.id = 'settings-modal';
  el.className = 'overlay-modal hidden';
  const slider = (k: string, label: string) =>
    `<label class="row">${label}<input type="range" min="0" max="100" data-vol="${k}" /></label>`;
  const toggle = (k: string, label: string, hint: string) =>
    `<label class="row toggle"><span>${label}<small>${hint}</small></span><input type="checkbox" data-set="${k}" /></label>`;
  el.innerHTML = `
    <div class="overlay-card" data-scroll>
      <h3>Settings</h3>
      <h4>Gameplay</h4>
      <label class="row">Difficulty
        <select data-difficulty>
          <option value="cozy">Cozy (gentle pace, 4 hearts, cues, Surge)</option>
          <option value="classic">Classic (3 hearts, Surge, 2 retries)</option>
          <option value="hard">Hard (fast, no Surge, no retries)</option>
        </select>
      </label>
      <label class="row">Game speed
        <select data-gamespeed>
          <option value="1">100% (normal)</option>
          <option value="0.85">85% (relaxed)</option>
          <option value="0.7">70% (slow)</option>
          <option value="0.55">55% (very slow)</option>
        </select>
      </label>
      ${toggle('actionPrompts', 'Action timing cues', 'Shows JUMP NOW / SLIDE NOW prompts for obstacles and farms')}
      <h4>Sound</h4>
      ${slider('master', 'Master')}${slider('music', 'Music')}${slider('sfx', 'Effects')}
      <h4>Comfort</h4>
      ${toggle('vibration', 'Vibration', 'Haptic buzz on hits (phones)')}
      ${toggle('reduceMotion', 'Reduce shake &amp; flashes', 'Gentler screen shake and light flashes')}
      ${toggle('bigTouch', 'Large touch buttons', 'Bigger jump, slide and decoy buttons')}
      ${toggle('leftHanded', 'Left-handed layout', 'Swap the left and right button groups')}
      <h4>Graphics</h4>
      <label class="row">Quality
        <select data-quality>
          <option value="auto">Auto (recommended)</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low (fastest)</option>
        </select>
      </label>
      ${fullscreenSupported() ? '<button type="button" class="btn btn-ghost interactive" data-fs>Toggle fullscreen</button>' : ''}
      <p class="status"></p>
      <button type="button" class="btn btn-primary interactive" data-close>Done</button>
    </div>`;
  document.body.appendChild(el);

  const sync = () => {
    const v = sound.getVolumes();
    el.querySelectorAll<HTMLInputElement>('input[data-vol]').forEach((i) => {
      i.value = String(Math.round(v[i.dataset.vol as 'master'] * 100));
    });
    el.querySelectorAll<HTMLInputElement>('input[data-set]').forEach((i) => {
      i.checked = Boolean(settings[i.dataset.set as 'vibration']);
    });
    el.querySelector<HTMLSelectElement>('[data-difficulty]')!.value = settings.difficulty;
    el.querySelector<HTMLSelectElement>('[data-gamespeed]')!.value = String(settings.gameSpeed);
    el.querySelector<HTMLSelectElement>('[data-quality]')!.value = settings.quality;
    el.querySelector('.status')!.textContent = `Audio: ${sound.status()}${isFullscreen() ? ' · fullscreen' : ''}`;
  };

  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.vol) {
      sound.unlock();
      sound.setVolumes({ [t.dataset.vol]: Number(t.value) / 100 });
      localStorage.setItem(AUDIO_KEY, JSON.stringify(sound.getVolumes()));
    } else if (t.dataset.set) {
      updateSettings({ [t.dataset.set]: t.checked } as never);
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.matches('[data-quality]')) updateSettings({ quality: t.value as Quality });
    else if (t.matches('[data-difficulty]')) updateSettings({ difficulty: t.value as Difficulty });
    else if (t.matches('[data-gamespeed]')) updateSettings({ gameSpeed: Number(t.value) });
  });
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === el || t.closest('[data-close]')) api.close();
    else if (t.closest('[data-fs]')) toggleFullscreen();
  });

  const api = {
    open() {
      sync();
      el.classList.remove('hidden');
    },
    close() {
      el.classList.add('hidden');
      api.onClose?.();
    },
    isOpen: () => !el.classList.contains('hidden'),
    onClose: undefined as undefined | (() => void)
  };
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest?.('#btn-audio-settings')) api.open();
  });
  return api;
}

export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onHub: () => void;
}

/** The pause menu. */
export function createPauseMenu(cb: PauseCallbacks) {
  const el = document.createElement('div');
  el.id = 'pause-modal';
  el.className = 'overlay-modal hidden';
  el.innerHTML = `
    <div class="overlay-card">
      <h3>Paused</h3>
      <button type="button" class="btn btn-primary interactive" data-act="resume">Resume</button>
      <button type="button" class="btn btn-ghost interactive" data-act="restart">Restart this night</button>
      <button type="button" class="btn btn-ghost interactive" data-act="settings">Settings</button>
      <button type="button" class="btn btn-ghost interactive" data-act="hub">Return to the hearth</button>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'resume') cb.onResume();
    else if (act === 'restart') cb.onRestart();
    else if (act === 'settings') cb.onSettings();
    else if (act === 'hub') cb.onHub();
  });
  return {
    show: () => el.classList.remove('hidden'),
    hide: () => el.classList.add('hidden'),
    isOpen: () => !el.classList.contains('hidden')
  };
}
