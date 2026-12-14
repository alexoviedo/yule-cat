/**
 * Synthesized placeholder audio (no sound files needed). The Cat's purr gets
 * louder as it closes in, so you can hear danger before you see it.
 * Browsers only allow audio after a tap or key press, so call `start()` then.
 */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private purrGain!: GainNode;
  private windGain!: GainNode;
  private noise!: AudioBuffer;
  muted = false;

  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(ctx.destination);

    // White noise buffer, reused by every noisy sound.
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Purr: two detuned low saws, amplitude-modulated, low-passed.
    this.purrGain = ctx.createGain();
    this.purrGain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const am = ctx.createGain();
    am.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 24;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.4;
    lfo.connect(lfoGain).connect(am.gain);
    for (const f of [42, 44.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(am);
      o.start();
    }
    am.connect(lp).connect(this.purrGain).connect(this.master);
    lfo.start();

    // Wind: looping band-passed noise.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.05;
    wind.connect(bp).connect(this.windGain).connect(this.master);
    wind.start();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.7;
  }

  /** 0 = far away, 1 = right behind you. */
  setProximity(p: number) {
    if (!this.ctx) return;
    this.purrGain.gain.setTargetAtTime(0.05 + p * 0.5, this.ctx.currentTime, 0.15);
  }

  setWind(level: number) {
    if (!this.ctx) return;
    this.windGain.gain.setTargetAtTime(0.04 + level * 0.3, this.ctx.currentTime, 0.2);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private hiss(dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  step() {
    this.hiss(0.07, 0.12, 'bandpass', 1400, 700);
  }
  jump() {
    this.tone('triangle', 300, 520, 0.12, 0.12);
  }
  land() {
    this.hiss(0.12, 0.25, 'lowpass', 900, 200);
  }
  slide() {
    this.hiss(0.4, 0.2, 'highpass', 2500, 900);
  }
  bonk() {
    this.tone('square', 140, 60, 0.15, 0.15);
    this.hiss(0.1, 0.2, 'lowpass', 600, 200);
  }
  wool() {
    this.tone('sine', 880, 880, 0.12, 0.12);
    this.tone('sine', 1320, 1320, 0.18, 0.1, 0.06);
  }
  /** Rising warning sting: plays during every telegraph. */
  warn(dur: number) {
    this.tone('triangle', 260, 620, dur, 0.12);
  }
  strike() {
    this.hiss(0.25, 0.35, 'bandpass', 3000, 400);
  }
  hit() {
    this.tone('sine', 110, 40, 0.35, 0.5);
    this.hiss(0.3, 0.4, 'lowpass', 1500, 100);
  }
  nearMiss() {
    this.hiss(0.3, 0.3, 'highpass', 6000, 1500);
    this.tone('sine', 660, 990, 0.2, 0.1, 0.05);
  }
  roar() {
    this.tone('sawtooth', 90, 45, 1.2, 0.35);
    this.tone('sawtooth', 135, 60, 1.1, 0.2);
    this.hiss(1.0, 0.3, 'lowpass', 1200, 200);
  }
  pompom() {
    this.tone('sine', 500, 300, 0.2, 0.12);
  }
  burst() {
    this.tone('sawtooth', 200, 800, 0.4, 0.15);
    this.hiss(0.5, 0.2, 'highpass', 1500, 5000);
  }
  gasp() {
    this.hiss(0.35, 0.35, 'bandpass', 900, 1600);
  }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.12, i * 0.12));
  }
}
