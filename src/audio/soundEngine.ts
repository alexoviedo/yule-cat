import type { BoonId, SimEvent, SimulationSnapshot } from '../types';

/**
 * 100% Procedural Web Audio API soundscape (zero external audio files):
 * - Sub-bass Yule Cat purr scaling dynamically with leash closeness
 * - Rhythmic wooden knitting-needle clicks synced to the farm beat
 * - 4 distinct Nordic folk jingles for Hurðaskellir, Gluggagægir, Bjúgnakrækir, Stúfur
 * - Howling winter wind & muffled snow-crunch footsteps
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Continuous atmospheric & Cat purr nodes
  private purrGain: GainNode | null = null;
  private purrFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private stepAccum = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.setupContinuousLoops(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Warm pink/brown winter wind noise
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.1;
    }
    return buffer;
  }

  private setupContinuousLoops(ctx: AudioContext): void {
    if (!this.masterGain || !this.noiseBuffer) return;

    // 1. Sub-bass Yule Cat Purr (34Hz + 51Hz AM-modulated at 23Hz flutter)
    const purrOsc1 = ctx.createOscillator();
    purrOsc1.type = 'sawtooth';
    purrOsc1.frequency.value = 34;

    const purrOsc2 = ctx.createOscillator();
    purrOsc2.type = 'triangle';
    purrOsc2.frequency.value = 51;

    const purrLfo = ctx.createOscillator();
    purrLfo.type = 'sine';
    purrLfo.frequency.value = 23;

    const purrLfoGain = ctx.createGain();
    purrLfoGain.gain.value = 0.35;

    this.purrFilter = ctx.createBiquadFilter();
    this.purrFilter.type = 'lowpass';
    this.purrFilter.frequency.value = 95;

    this.purrGain = ctx.createGain();
    this.purrGain.gain.value = 0;

    purrOsc1.connect(this.purrFilter);
    purrOsc2.connect(this.purrFilter);
    this.purrFilter.connect(this.purrGain);
    this.purrGain.connect(this.masterGain);

    purrLfo.connect(purrLfoGain);
    purrLfoGain.connect(this.purrGain.gain);

    purrOsc1.start();
    purrOsc2.start();
    purrLfo.start();

    // 2. Howling Valley Wind
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 2.6;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.04;

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();
  }

  public updateContinuous(snapshot: SimulationSnapshot, dt: number): void {
    if (!this.ctx || !this.purrGain || !this.purrFilter || !this.windGain || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;

    // Scale Cat purr with leash proximity (and paw prints during Farm!)
    let closeness = 0;
    if (snapshot.phase === 'road' || snapshot.phase === 'midnight') {
      closeness = Math.max(0, Math.min(1, 1 - snapshot.cat.leash));
      if (snapshot.cat.distractedTimer > 0) closeness *= 0.35;
    } else if (snapshot.phase === 'farm' && snapshot.farm) {
      closeness = (snapshot.farm.pawPrints / snapshot.farm.maxPawPrints) * 0.92;
      if (snapshot.farm.catStallTimer > 0) closeness *= 0.25;
    } else if (snapshot.phase === 'caught') {
      closeness = 1.0;
    } else if (snapshot.phase === 'hub') {
      closeness = 0.06;
    }

    this.purrGain.gain.setTargetAtTime(closeness * 0.28, now, 0.12);
    this.purrFilter.frequency.setTargetAtTime(75 + closeness * 130, now, 0.12);

    // Wind howl scales with Gusts & Midnight blizzard
    const windLevel =
      snapshot.phase === 'hub'
        ? 0.03
        : 0.07 + snapshot.windIntensity * 0.22;
    this.windGain.gain.setTargetAtTime(windLevel, now, 0.15);
    this.windFilter.frequency.setTargetAtTime(
      260 + snapshot.windIntensity * 520 + Math.sin(now * 0.9) * 80,
      now,
      0.18
    );

    // Muffled snow-crunch footsteps synced to Sigga's grounded stride
    if (
      (snapshot.phase === 'road' || snapshot.phase === 'midnight') &&
      snapshot.player.grounded &&
      !snapshot.player.sliding
    ) {
      this.stepAccum += dt * (snapshot.player.speed * 0.28);
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        this.playSnowCrunch(0.11);
      }
    }
  }

  public handleEvents(events: SimEvent[]): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'jump':
          this.playSnowCrunch(0.18);
          this.playTone(260, 420, 0.11, 'sine', 0.09);
          break;
        case 'slide':
          this.playSnowCrunch(0.24, 900);
          break;
        case 'wool':
          this.playTone(587, 880, 0.14, 'triangle', 0.14);
          break;
        case 'decoy_throw':
          this.playTone(460, 280, 0.13, 'triangle', 0.13);
          break;
        case 'decoy_distract':
          this.playTone(210, 320, 0.18, 'sine', 0.15);
          break;
        case 'door_slam':
          this.playDoorSlam();
          break;
        case 'quick_knit_done':
          this.playWoodenClick(1.1);
          this.playTone(523, 784, 0.18, 'triangle', 0.15);
          break;
        case 'cat_telegraph':
          this.playCatTelegraph(ev.detail);
          break;
        case 'hit_obstacle':
        case 'hit_cat':
          this.playImpact(0.25);
          break;
        case 'sweater_saved':
          this.playTone(340, 520, 0.22, 'sawtooth', 0.12);
          break;
        case 'dodge_clean':
          this.playTone(440, 554, 0.08, 'sine', 0.07);
          break;
        case 'paw_step':
          this.playPawThud((ev.value ?? 1) / 10);
          break;
        case 'needle_beat':
          this.playWoodenClick(1.0);
          break;
        case 'stitch_clean':
          this.playWoodenClick(1.38);
          this.playTone(659, 880, 0.11, 'triangle', 0.14);
          break;
        case 'stitch_messy':
          this.playWoodenClick(0.76);
          break;
        case 'child_saved':
          this.playChildSavedChime();
          break;
        case 'yule_lad_appear':
          if (ev.detail) this.playYuleLadJingle(ev.detail as BoonId);
          break;
        case 'boon_chosen':
          this.playTone(523, 784, 0.22, 'triangle', 0.18);
          break;
        case 'caught':
          this.playCaughtSting();
          break;
        case 'victory':
          this.playChurchBells();
          break;
      }
    }
  }

  private playSnowCrunch(volume: number, freq = 1400): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq + Math.random() * 350;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.9, 0.12);
  }

  private playWoodenClick(pitchMult = 1.0): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180 * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(420 * pitchMult, now + 0.032);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  private playDoorSlam(): void {
    if (!this.ctx || !this.masterGain) return;
    this.playImpact(0.32);
    this.playTone(135, 52, 0.22, 'square', 0.16);
  }

  private playPawThud(closeness: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);

    const gain = this.ctx.createGain();
    const vol = 0.12 + closeness * 0.24;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  private playCatTelegraph(attack?: string): void {
    if (!this.ctx || !this.masterGain) return;
    if (attack === 'swipe') {
      this.playTone(220, 480, 0.26, 'sawtooth', 0.11);
    } else if (attack === 'bite') {
      this.playTone(160, 88, 0.28, 'sawtooth', 0.14);
    } else if (attack === 'pounce') {
      this.playTone(120, 195, 0.3, 'triangle', 0.15);
    } else if (attack === 'gust') {
      this.playSnowCrunch(0.28, 620);
      this.playTone(280, 560, 0.36, 'sine', 0.09);
    }
  }

  private playImpact(vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.18);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playChildSavedChime(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.playScheduledNote(f, i * 0.09, 0.26, 'triangle', 0.14);
    });
  }

  /**
   * 4 distinct short Nordic musical motifs — one for each Yule Lad!
   */
  public playYuleLadJingle(boon: BoonId): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (boon === 'hurdaskellir') {
      // Bold percussive door-knock + minor fifth fanfare
      this.playImpact(0.22);
      const notes = [293.66, 293.66, 440.0, 349.23, 440.0];
      notes.forEach((f, i) =>
        this.playScheduledNote(f, 0.08 + i * 0.11, 0.18, 'square', 0.08)
      );
    } else if (boon === 'gluggagaegir') {
      // Sneaky tiptoe ascending chromatic/minor mystery motif
      const notes = [392.0, 415.3, 466.16, 523.25, 622.25];
      notes.forEach((f, i) =>
        this.playScheduledNote(f, i * 0.12, 0.15, 'sine', 0.13)
      );
    } else if (boon === 'bjugnakraekir') {
      // Playful bouncy Nordic folk jig
      const notes = [440.0, 523.25, 587.33, 523.25, 659.25, 587.33];
      notes.forEach((f, i) =>
        this.playScheduledNote(f, i * 0.09, 0.14, 'triangle', 0.14)
      );
    } else if (boon === 'stufur') {
      // Tiny sparkling high-register music-box twinkle
      const notes = [880.0, 1046.5, 1174.66, 1318.5, 1046.5];
      notes.forEach((f, i) =>
        this.playScheduledNote(f, i * 0.085, 0.16, 'sine', 0.11)
      );
    }
  }

  private playCaughtSting(): void {
    this.playTone(92, 34, 0.75, 'sawtooth', 0.24);
    this.playTone(138, 48, 0.8, 'triangle', 0.18);
  }

  private playChurchBells(): void {
    const bells = [523.25, 659.25, 783.99, 523.25, 1046.5];
    bells.forEach((f, i) => {
      this.playScheduledNote(f, i * 0.24, 0.9, 'sine', 0.18);
      this.playScheduledNote(f * 2.0, i * 0.24, 0.45, 'triangle', 0.06);
    });
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playScheduledNote(
    freq: number,
    delay: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}
