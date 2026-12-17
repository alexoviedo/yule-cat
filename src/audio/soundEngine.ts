import type { BoonId, SimEvent, SimulationSnapshot } from '../types';

/**
 * Web Audio soundscape: CC0 recorded samples and music (see public/audio/CREDITS.md) on
 * separate music / sfx / ambience buses with ducking and a limiter, with procedural
 * synthesis as a fallback until a sample has loaded. The procedural voices:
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

  // Buses: sfx / music (with a ducker) / ambience -> limiter -> master.
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private readonly volumes = { master: 0.72, music: 0.7, sfx: 0.9 };
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();
  private music: { name: string; gain: GainNode; src: AudioBufferSourceNode } | null = null;
  private musicWanted = '';
  private ambience: Record<string, { gain: GainNode; filter: BiquadFilterNode } | undefined> = {};
  private heartAccum = 0;
  private lastPhase = '';
  private stepFlip = 0;
  private silentEl: HTMLAudioElement | null = null;

  private get sfx(): AudioNode {
    return this.sfxBus ?? this.masterGain!;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volumes.master, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public status(): string {
    return this.ctx ? `${this.ctx.state}, ${this.buffers.size} sounds loaded` : 'not started (tap anywhere)';
  }

  public isRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  /** iPhone: route Web Audio to the media channel so the silent switch doesn't mute it. */
  private unlockMediaChannel(): void {
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {
      /* not supported */
    }
    if (this.silentEl) return;
    // A looping silent <audio> element flips older iOS into the playback audio category.
    const wav = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAA=';
    const el = document.createElement('audio');
    el.src = wav;
    el.loop = true;
    el.setAttribute('playsinline', '');
    el.volume = 0.01;
    this.silentEl = el;
    void el.play().catch(() => {
      this.silentEl = null;
    });
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (this.ctx?.state === 'running') return;
    this.unlockMediaChannel();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      const ctx = this.ctx;
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volumes.master;
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -9;
      this.limiter.knee.value = 8;
      this.limiter.ratio.value = 6;
      this.limiter.attack.value = 0.004;
      this.limiter.release.value = 0.22;
      this.limiter.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.volumes.sfx;
      this.sfxBus.connect(this.limiter);
      this.ambBus = ctx.createGain();
      this.ambBus.gain.value = 0.9;
      this.ambBus.connect(this.limiter);
      this.duckGain = ctx.createGain();
      this.duckGain.connect(this.limiter);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.volumes.music;
      this.musicBus.connect(this.duckGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.setupContinuousLoops(this.ctx);
      this.preloadSamples();
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend();
        else void this.ctx.resume();
      });
    }
    if (this.ctx.state !== 'running') {
      // A one-sample silent buffer inside the gesture fully unlocks older iOS.
      try {
        const b = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = b;
        src.connect(this.ctx.destination);
        src.start(0);
      } catch {
        /* ignore */
      }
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
    this.purrGain.connect(this.ambBus!);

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
    this.windGain.connect(this.ambBus!);
    windSrc.start();
  }


  // ------------------------------------------------------------------ samples
  private url(path: string): string {
    return new URL(`audio/${path}.mp3`, document.baseURI).toString();
  }

  private load(path: string): Promise<AudioBuffer | null> {
    const hit = this.buffers.get(path);
    if (hit) return Promise.resolve(hit);
    const pending = this.loading.get(path);
    if (pending) return pending;
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const p = fetch(this.url(path))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((ab) => ctx.decodeAudioData(ab))
      .then((buf) => {
        this.buffers.set(path, buf);
        return buf;
      })
      .catch(() => null);
    this.loading.set(path, p);
    return p;
  }

  private preloadSamples(): void {
    const sfx = ['step1', 'step2', 'growl1', 'growl2', 'growl3', 'roar', 'hit1', 'hit2', 'swish1', 'swish2', 'swish3', 'click1', 'click2', 'tick', 'thud', 'door1', 'door2', 'door3', 'jingle'];
    for (const n of sfx) void this.load(`sfx/${n}`);
    for (const n of ['purr', 'wind', 'fire']) void this.load(`amb/${n}`);
  }

  /** One-shot sample. Returns false when the sample isn't decoded yet (so a caller can fall back). */
  private play(name: string, o: { vol?: number; rate?: number; jitter?: number; lowpass?: number; delay?: number; bus?: AudioNode } = {}): boolean {
    const ctx = this.ctx;
    const buf = this.buffers.get(`sfx/${name}`) ?? this.buffers.get(name);
    if (!ctx || !buf || this.muted) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const j = o.jitter ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * j);
    const gain = ctx.createGain();
    gain.gain.value = o.vol ?? 0.8;
    let node: AudioNode = src;
    if (o.lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lowpass;
      node.connect(f);
      node = f;
    }
    node.connect(gain);
    gain.connect(o.bus ?? this.sfx);
    src.start(ctx.currentTime + (o.delay ?? 0));
    return true;
  }

  private pick(prefix: string, n: number): string {
    return `${prefix}${1 + Math.floor(Math.random() * n)}`;
  }

  // -------------------------------------------------------------------- mix
  public setVolumes(v: Partial<{ master: number; music: number; sfx: number }>): void {
    Object.assign(this.volumes, v);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (v.master !== undefined && !this.muted) this.masterGain?.gain.setTargetAtTime(this.volumes.master, t, 0.05);
    if (v.music !== undefined) this.musicBus?.gain.setTargetAtTime(this.volumes.music, t, 0.05);
    if (v.sfx !== undefined) this.sfxBus?.gain.setTargetAtTime(this.volumes.sfx, t, 0.05);
  }

  public getVolumes(): { master: number; music: number; sfx: number } {
    return { ...this.volumes };
  }

  /** Dips the music for `seconds` so an important cue reads over it. */
  private duck(amount: number, seconds: number): void {
    if (!this.ctx || !this.duckGain) return;
    const g = this.duckGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(amount, now, 0.04);
    g.setTargetAtTime(1, now + seconds, 0.5);
  }

  /** Pause: duck everything to a muffled murmur (the context stays running so resume is instant). */
  public setPaused(paused: boolean): void {
    if (!this.ctx || !this.ambBus || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    this.ambBus.gain.setTargetAtTime(paused ? 0.15 : 0.9, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(paused ? 0.3 : this.volumes.sfx, t, 0.1);
    if (this.duckGain) this.duckGain.gain.setTargetAtTime(paused ? 0.3 : 1, t, 0.2);
  }

  /** Plays a clean UI click (called from a document-level button listener). */
  public ui(kind: 'click' | 'soft' = 'click'): void {
    if (!this.ctx) return;
    if (!this.play(kind === 'click' ? 'click1' : 'click2', { vol: 0.5, jitter: 0.04 })) this.playWoodenClick(1.2);
  }

  private trackFor(snapshot: SimulationSnapshot): string {
    switch (snapshot.phase) {
      case 'hub':
      case 'yule_lad':
        return 'hub';
      case 'road':
      case 'midnight':
        return 'road';
      case 'farm':
        return 'tension';
      case 'victory':
        return 'dawn';
      default:
        return '';
    }
  }

  private async startMusic(name: string): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    this.musicWanted = name;
    const prev = this.music;
    if (prev && prev.name === name) return;
    const buf = name ? await this.load(`music/${name}`) : null;
    if (this.musicWanted !== name) return; // the phase moved on while it loaded
    const now = ctx.currentTime;
    if (prev) {
      prev.gain.gain.cancelScheduledValues(now);
      prev.gain.gain.setTargetAtTime(0, now, name ? 0.8 : 0.4);
      prev.src.stop(now + 4);
      this.music = null;
    }
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(name === 'dawn' ? 1 : 0.9, now, 0.9);
    src.connect(gain);
    gain.connect(this.musicBus);
    src.start();
    this.music = { name, gain, src };
  }

  /** A looped ambience bed (sample) with its own filter and level. */
  private bed(name: string, buf: AudioBuffer): { gain: GainNode; filter: BiquadFilterNode } | undefined {
    const ctx = this.ctx;
    if (!ctx || !this.ambBus) return undefined;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 6000;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambBus);
    src.start(0, Math.random() * Math.max(0.1, buf.duration - 0.5));
    return (this.ambience[name] = { gain, filter });
  }

  private updateBeds(snapshot: SimulationSnapshot, closeness: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const hub = snapshot.phase === 'hub';
    const farm = snapshot.phase === 'farm' || snapshot.phase === 'yule_lad';
    for (const [name, path] of [['wind', 'amb/wind'], ['purr', 'amb/purr'], ['fire', 'amb/fire']] as const) {
      if (!this.ambience[name]) {
        const buf = this.buffers.get(path);
        if (buf) this.bed(name, buf);
      }
    }
    const wind = this.ambience.wind;
    if (wind) {
      const level = hub ? 0.12 : 0.28 + snapshot.windIntensity * 0.5;
      wind.gain.gain.setTargetAtTime(level, now, 0.3);
      wind.filter.frequency.setTargetAtTime(hub ? 900 : 1400 + snapshot.windIntensity * 3500, now, 0.3);
    }
    const fire = this.ambience.fire;
    if (fire) fire.gain.gain.setTargetAtTime(hub ? 0.55 : farm ? 0.12 : 0, now, 0.5);
    const purr = this.ambience.purr;
    if (purr) {
      // The giant cat's purr, pitched down; audible on any speaker (mid-range), swells as it closes in.
      purr.gain.gain.setTargetAtTime(closeness * 0.9, now, 0.2);
      purr.filter.frequency.setTargetAtTime(500 + closeness * 2200, now, 0.2);
    }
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

    this.purrGain.gain.setTargetAtTime(closeness * 0.16, now, 0.12);
    this.purrFilter.frequency.setTargetAtTime(75 + closeness * 130, now, 0.12);

    // Music follows the phase; ambience beds follow the world.
    if (snapshot.phase !== this.lastPhase) {
      this.lastPhase = snapshot.phase;
      void this.startMusic(this.trackFor(snapshot));
    }
    this.updateBeds(snapshot, closeness);

    // A heartbeat that quickens as the Cat closes in.
    if ((snapshot.phase === 'road' || snapshot.phase === 'midnight' || snapshot.phase === 'farm') && closeness > 0.5) {
      this.heartAccum += dt * (1.1 + closeness * 1.6);
      if (this.heartAccum >= 1) {
        this.heartAccum -= 1;
        const v = (closeness - 0.4) * 0.55;
        this.play('thud', { vol: v, rate: 0.55, lowpass: 220, jitter: 0.02 });
        this.play('thud', { vol: v * 0.6, rate: 0.5, lowpass: 200, jitter: 0.02, delay: 0.17 });
      }
    }

    // Wind howl scales with Gusts & Midnight blizzard (procedural layer under the sample)
    const windLevel =
      snapshot.phase === 'hub'
        ? 0.02
        : 0.04 + snapshot.windIntensity * 0.14;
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
        this.playSnowCrunch(0.05);
        this.stepFlip ^= 1;
        if (!this.play(this.stepFlip ? 'step1' : 'step2', { vol: 0.5, jitter: 0.12 })) this.playSnowCrunch(0.11);
      }
    }
  }

  public handleEvents(events: SimEvent[]): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'jump':
          if (!this.play('swish1', { vol: 0.45, rate: 1.1 })) this.playTone(260, 420, 0.11, 'sine', 0.09);
          this.play('step1', { vol: 0.35, rate: 1.2 });
          break;
        case 'slide':
          if (!this.play('swish2', { vol: 0.6, rate: 0.8 })) this.playSnowCrunch(0.24, 900);
          this.play('step2', { vol: 0.4, rate: 0.7, delay: 0.05 });
          break;
        case 'wool':
          this.playTone(587, 880, 0.14, 'triangle', 0.14);
          this.playScheduledNote(1174.7, 0.05, 0.2, 'sine', 0.05);
          break;
        case 'decoy_throw':
          if (!this.play('swish3', { vol: 0.6, rate: 0.9 })) this.playTone(460, 280, 0.13, 'triangle', 0.13);
          break;
        case 'decoy_distract':
          this.playTone(210, 320, 0.18, 'sine', 0.15);
          this.play('growl3', { vol: 0.35, rate: 1.3 });
          break;
        case 'sprint':
          if (!this.play('swish3', { vol: 0.65, rate: 1.35 })) {
            this.playTone(330, 660, 0.16, 'triangle', 0.14);
          }
          this.playScheduledNote(659.25, 0.04, 0.18, 'sine', 0.07);
          break;
        case 'door_slam':
          if (!this.play(this.pick('door', 3), { vol: 1, rate: 0.85 })) this.playDoorSlam();
          this.play('thud', { vol: 0.9, rate: 0.7, lowpass: 600 });
          this.duck(0.6, 0.6);
          break;
        case 'quick_knit_done':
          this.play('tick', { vol: 0.7, rate: 1.1 });
          this.playTone(523, 784, 0.18, 'triangle', 0.15);
          break;
        case 'cat_telegraph':
          this.playCatTelegraph(ev.detail);
          this.duck(0.55, 1.0);
          break;
        case 'cat_now':
          this.playNowCue(ev.detail);
          break;
        case 'cat_strike':
          if (!this.play('swish1', { vol: 0.9, rate: 0.55 })) this.playImpact(0.18);
          break;
        case 'hit_obstacle':
          if (!this.play('hit1', { vol: 0.9 })) this.playImpact(0.25);
          this.play('thud', { vol: 0.7, rate: 0.9 });
          break;
        case 'hit_cat':
          if (!this.play('hit2', { vol: 1 })) this.playImpact(0.3);
          this.play('roar', { vol: 0.8, rate: 0.75 });
          this.duck(0.3, 1.3);
          break;
        case 'sweater_saved':
          this.playTone(340, 520, 0.22, 'sawtooth', 0.12);
          this.play('hit1', { vol: 0.6, rate: 1.4 });
          break;
        case 'heart_refill':
          this.playScheduledNote(523.25, 0, 0.22, 'triangle', 0.13);
          this.playScheduledNote(659.25, 0.09, 0.26, 'triangle', 0.14);
          break;
        case 'streak_up': {
          // Rising bell chime per streak tier (x2, x3, x4)
          const tier = Math.max(2, Math.min(4, ev.value ?? 2));
          const base = [0, 0, 659.25, 783.99, 987.77][tier];
          this.playScheduledNote(base, 0, 0.3, 'sine', 0.13);
          this.playScheduledNote(base * 1.5, 0.07, 0.34, 'triangle', 0.09);
          if (tier >= 4) this.playScheduledNote(base * 2, 0.14, 0.4, 'sine', 0.08);
          break;
        }
        case 'streak_break':
          this.playTone(330, 196, 0.18, 'triangle', 0.08);
          break;
        case 'air_jump':
          this.playTone(420, 780, 0.12, 'sine', 0.1);
          this.play('swish1', { vol: 0.35, rate: 1.6 });
          break;
        case 'cat_skid':
          this.play('swish2', { vol: 0.7, rate: 0.6 });
          this.play('growl2', { vol: 0.35, rate: 1.4, delay: 0.1 });
          this.playTone(520, 140, 0.4, 'sawtooth', 0.05);
          break;
        case 'sausage_block':
          this.play('hit2', { vol: 0.35, rate: 1.5 });
          this.playScheduledNote(698.46, 0, 0.16, 'triangle', 0.13);
          this.playScheduledNote(880, 0.07, 0.2, 'triangle', 0.12);
          break;
        case 'set_piece_start':
          this.playScheduledNote(392, 0, 0.3, 'triangle', 0.1);
          this.playScheduledNote(587.33, 0.12, 0.4, 'triangle', 0.1);
          break;
        case 'set_piece_end':
          this.playScheduledNote(659.25, 0, 0.3, 'sine', 0.1);
          this.playScheduledNote(987.77, 0.1, 0.4, 'sine', 0.1);
          break;
        case 'plank_collapse':
          this.play('thud', { vol: 0.8, rate: 0.5, lowpass: 700 });
          this.play('hit1', { vol: 0.4, rate: 0.7, delay: 0.12 });
          break;
        case 'challenge_step':
          this.playTone(660, 880, 0.1, 'triangle', 0.1);
          break;
        case 'challenge_miss':
          this.playTone(250, 180, 0.16, 'triangle', 0.09);
          break;
        case 'dodge_clean':
          this.playTone(440, 554, 0.08, 'sine', 0.07);
          this.play('swish3', { vol: 0.35, rate: 1.4 });
          break;
        case 'paw_step': {
          const c = (ev.value ?? 1) / 10;
          if (!this.play('thud', { vol: 0.5 + c * 0.6, rate: 0.5, lowpass: 500 })) this.playPawThud(c);
          break;
        }
        case 'needle_beat':
          if (!this.play('tick', { vol: 0.55 })) this.playWoodenClick(1.0);
          break;
        case 'stitch_clean':
          this.play('tick', { vol: 0.8, rate: 1.35, jitter: 0.02 });
          this.playTone(659, 880, 0.11, 'triangle', 0.14);
          break;
        case 'stitch_messy':
          this.play('tick', { vol: 0.6, rate: 0.75 });
          break;
        case 'child_saved':
          this.playChildSavedChime();
          this.play('jingle', { vol: 0.5, jitter: 0 });
          break;
        case 'yule_lad_appear':
          if (ev.detail) this.playYuleLadJingle(ev.detail as BoonId);
          this.play(this.pick('door', 3), { vol: 0.5, rate: 1.1 });
          break;
        case 'boon_chosen':
          this.playTone(523, 784, 0.22, 'triangle', 0.18);
          break;
        case 'caught':
          this.playCaughtSting();
          this.play('roar', { vol: 1, rate: 0.6 });
          this.duck(0.15, 3);
          break;
        case 'victory':
          this.playChurchBells();
          this.play('jingle', { vol: 0.6, jitter: 0 });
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
    gain.connect(this.sfx);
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
    gain.connect(this.sfx);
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
    gain.connect(this.sfx);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Short, bright "press now" cue, one per input: rising chime = JUMP, falling = SLIDE, held fifth = BRACE. */
  private playNowCue(attack?: string): void {
    if (attack === 'swipe') {
      this.playScheduledNote(783.99, 0, 0.14, 'sine', 0.16);
      this.playScheduledNote(1174.66, 0.07, 0.2, 'sine', 0.15);
    } else if (attack === 'bite') {
      this.playScheduledNote(587.33, 0, 0.14, 'triangle', 0.17);
      this.playScheduledNote(392.0, 0.08, 0.22, 'triangle', 0.17);
    } else if (attack === 'gust') {
      this.playScheduledNote(440.0, 0, 0.4, 'sine', 0.12);
      this.playScheduledNote(659.25, 0, 0.4, 'sine', 0.1);
    }
  }

  private playCatTelegraph(attack?: string): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (attack === 'swipe') {
      // Rising bright claw whistle -> JUMP
      this.play('growl2', { vol: 0.72, rate: 0.92 });
      this.play('swish1', { vol: 0.55, rate: 1.35 });
      this.playTone(330, 740, 0.34, 'triangle', 0.12);
      this.playTone(220, 520, 0.30, 'sawtooth', 0.045);
    } else if (attack === 'bite') {
      // Falling jaw snap + double-click -> SLIDE
      this.play('growl1', { vol: 0.85, rate: 0.82 });
      this.play('click1', { vol: 0.65, rate: 0.65, delay: 0.02 });
      this.play('click1', { vol: 0.75, rate: 0.58, delay: 0.14 });
      this.playTone(420, 105, 0.32, 'sawtooth', 0.085);
    } else if (attack === 'gust') {
      // Sweeping filtered winter gale + hollow icy fifth -> BRACE / GLIDE
      this.play('roar', { vol: 0.58, rate: 0.52 });
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(320, now);
        filter.frequency.exponentialRampToValueAtTime(1450, now + 0.55);
        filter.Q.value = 3.2;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfx);
        src.start(now, 0, 0.65);
      }
      this.playScheduledNote(587.33, 0.04, 0.32, 'sine', 0.075);
      this.playScheduledNote(880.0, 0.08, 0.30, 'sine', 0.055);
    } else if (attack === 'pounce') {
      // Urgent double-heartbeat + staccato warning -> KEEP RUNNING
      this.play('growl3', { vol: 0.78, rate: 0.74 });
      this.play('thud', { vol: 0.8, rate: 0.68, delay: 0 });
      this.play('thud', { vol: 0.85, rate: 0.74, delay: 0.18 });
      this.playScheduledNote(293.66, 0.02, 0.11, 'triangle', 0.09);
      this.playScheduledNote(329.63, 0.14, 0.11, 'triangle', 0.09);
      this.playScheduledNote(293.66, 0.26, 0.14, 'triangle', 0.08);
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
    gain.connect(this.sfx);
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
    } else if (boon === 'stekkjarstaur') {
      // Two stiff springy hops, a stiff-legged little march
      const notes = [329.63, 329.63, 493.88, 493.88, 659.25];
      notes.forEach((f, i) =>
        this.playScheduledNote(f, i * 0.1, 0.1, 'square', 0.07)
      );
    } else if (boon === 'thvorusleikir') {
      // Slow, slippery glide: a sliding, wobbling lullaby
      const notes = [523.25, 466.16, 392.0, 349.23, 392.0];
      notes.forEach((f, i) =>
        this.playScheduledNote(f, i * 0.16, 0.3, 'sine', 0.12)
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
    gain.connect(this.sfx);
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
    gain.connect(this.sfx);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}
