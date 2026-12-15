import type { SoundEngine } from '../audio/soundEngine';

const KEY = 'last_stitch_audio_v1';

/** Volume sliders (master / music / effects) in a small modal; saved to localStorage. */
export function installAudioSettings(sound: SoundEngine): void {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved) sound.setVolumes(saved);
  } catch {
    /* ignore a corrupt value */
  }

  const modal = document.createElement('div');
  modal.id = 'audio-modal';
  modal.className = 'audio-modal hidden';
  const rows: Array<['master' | 'music' | 'sfx', string]> = [
    ['master', 'Master'],
    ['music', 'Music'],
    ['sfx', 'Effects']
  ];
  modal.innerHTML = `
    <div class="audio-card" data-scroll>
      <h3>Sound</h3>
      ${rows.map(([k, label]) => `<label>${label}<input type="range" min="0" max="100" data-vol="${k}" /></label>`).join('')}
      <p class="audio-status" style="margin:0;font-size:.75rem;opacity:.7"></p>
      <button type="button" class="btn btn-primary" data-close>Done</button>
    </div>`;
  document.body.appendChild(modal);

  const sync = () => {
    modal.querySelector('.audio-status')!.textContent = 'Audio: ' + sound.status();
    const v = sound.getVolumes();
    modal.querySelectorAll<HTMLInputElement>('input[data-vol]').forEach((el) => {
      el.value = String(Math.round(v[el.dataset.vol as 'master'] * 100));
    });
  };
  modal.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.vol) return;
    sound.unlock();
    sound.setVolumes({ [el.dataset.vol]: Number(el.value) / 100 });
    localStorage.setItem(KEY, JSON.stringify(sound.getVolumes()));
  });
  modal.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === modal || t.closest('[data-close]')) modal.classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest?.('#btn-audio-settings')) {
      sync();
      modal.classList.remove('hidden');
    }
  });
}
