const MUSIC = `${import.meta.env.BASE_URL}assets/music/`;
const MUSIC_LEVEL = 0.5;
const SFX_LEVEL = 0.55;

/**
 * Musique : une piste mp3 par parcours, lue en flux (une seule chargée à la fois).
 * Effets : synthèse Web Audio douce, filtrée dans les aigus, sans onde carrée ni dent de scie.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private glide!: {
    hiss: { gain: GainNode; filter: BiquadFilterNode };
    rumble: { gain: GainNode; filter: BiquadFilterNode };
    carve: { gain: GainNode; filter: BiquadFilterNode };
  };
  private discipline: 'ski' | 'board' = 'ski';
  private musicOn = true;
  private sfxOn = true;
  private flakeChain = 0;
  private lastFlake = 0;
  private tracks = new Map<string, { el: HTMLAudioElement; gain: GainNode }>();
  private current = '';
  private wanted = 'village';

  get ready() {
    return this.ctx !== null;
  }

  /** À appeler dans un gestionnaire de clic / touche. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.resumeTrack();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? MUSIC_LEVEL : 0;
    this.musicBus.connect(this.master);
    // Effets adoucis : aigus coupés au-dessus de 6 kHz.
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? SFX_LEVEL : 0;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 6000;
    soft.Q.value = 0.5;
    this.sfxBus.connect(soft).connect(this.master);
    this.noise = this.makeNoise(2);
    this.wind = this.loopNoise('lowpass', 420, 0.5);
    this.glide = {
      hiss: this.loopNoise('lowpass', 1800, 0.4),
      rumble: this.loopNoise('lowpass', 180, 0.6),
      carve: this.loopNoise('bandpass', 2400, 1.2),
    };
    this.playTrack(this.wanted);
  }

  /** Musique du parcours (village, forest, arctic, endless, japan) avec fondu enchaîné. */
  playTrack(id: string) {
    this.wanted = id;
    if (!this.ctx || id === this.current) return;
    const t = this.ctx.currentTime;
    const old = this.tracks.get(this.current);
    if (old) {
      old.gain.gain.setTargetAtTime(0, t, 0.4);
      const el = old.el;
      window.setTimeout(() => this.current !== id || el.pause(), 1800);
    }
    let track = this.tracks.get(id);
    if (!track) {
      const el = new Audio(`${MUSIC}${id}.mp3`);
      el.loop = true;
      el.preload = 'auto';
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      this.ctx.createMediaElementSource(el).connect(gain).connect(this.musicBus);
      track = { el, gain };
      this.tracks.set(id, track);
    }
    this.current = id;
    track.gain.gain.cancelScheduledValues(t);
    track.gain.gain.setTargetAtTime(1, t + 0.2, 0.6);
    if (this.musicOn) void track.el.play().catch(() => undefined);
  }

  private resumeTrack() {
    const track = this.tracks.get(this.current);
    if (track && this.musicOn && track.el.paused) void track.el.play().catch(() => undefined);
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0, this.ctx.currentTime, 0.2);
    const track = this.tracks.get(this.current);
    if (!track) return;
    if (on) this.resumeTrack();
    else window.setTimeout(() => this.musicOn || track.el.pause(), 600);
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? SFX_LEVEL : 0, this.ctx.currentTime, 0.1);
  }

  /** Mise en sourdine pendant la pause / onglet masqué. */
  suspend(on: boolean) {
    if (!this.ctx) return;
    const track = this.tracks.get(this.current);
    if (on) {
      void this.ctx.suspend();
      track?.el.pause();
    } else {
      void this.ctx.resume();
      this.resumeTrack();
    }
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
      d[i] = (Math.random() * 2 - 1) * 0.4 + b * 4;
    }
    return buf;
  }

  private loopNoise(type: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.sfxBus);
    src.start();
    return { gain, filter };
  }

  setDiscipline(d: 'ski' | 'board') {
    this.discipline = d;
  }

  /** Glisse discrète sous la musique : souffle, grondement et carres. */
  updateMotion(speed: number, grounded: boolean, carve: number, wind: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.glide;
    const board = this.discipline === 'board';
    const on = grounded ? 1 : 0;
    g.hiss.gain.gain.setTargetAtTime(on * (0.015 + speed * (board ? 0.04 : 0.05)), t, 0.08);
    g.hiss.filter.frequency.setTargetAtTime((board ? 800 : 1200) + speed * 1400, t, 0.15);
    g.rumble.gain.gain.setTargetAtTime(on * (0.03 + speed * (board ? 0.16 : 0.1)), t, 0.1);
    g.rumble.filter.frequency.setTargetAtTime((board ? 140 : 200) + speed * 120, t, 0.2);
    g.carve.gain.gain.setTargetAtTime(on * carve * (board ? 0.08 : 0.06), t, 0.06);
    g.carve.filter.frequency.setTargetAtTime((board ? 1500 : 2200) + speed * 600, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(0.015 + speed * 0.05 + wind * 0.02, t, 0.4);
    this.wind.filter.frequency.setTargetAtTime(300 + speed * 500 + (grounded ? 0 : 200), t, 0.4);
  }

  silenceMotion() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const l of [this.glide.hiss, this.glide.rumble, this.glide.carve]) l.gain.gain.setTargetAtTime(0, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(0.01, t, 0.5);
  }

  /** Note douce : attaque de 10 ms, sinus ou triangle uniquement. */
  private tone(freq: number, dur: number, type: 'sine' | 'triangle', vol: number, when = 0, glide?: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Souffle filtré (neige, vent), jamais dans les aigus durs. */
  private whoosh(dur: number, from: number, to: number, vol: number, when = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** Flocon : petit tintement qui monte d'un ton en série, comme les pièces d'un runner. */
  flake() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFlake < 0.045) return;
    this.flakeChain = now - this.lastFlake < 0.6 ? Math.min(this.flakeChain + 1, 7) : 0;
    this.lastFlake = now;
    const scale = [0, 2, 4, 5, 7, 9, 11, 12];
    this.tone(784 * Math.pow(2, scale[this.flakeChain] / 12), 0.14, 'sine', 0.05);
  }

  present() {
    if (!this.ctx) return;
    [0, 4, 7, 12].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.25, 'sine', 0.05, i * 0.05));
  }

  star() {
    if (!this.ctx) return;
    [0, 7, 12, 16].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.35, 'sine', 0.045, i * 0.06));
  }

  boost() {
    if (!this.ctx) return;
    this.whoosh(0.6, 400, 2200, 0.1);
    this.tone(220, 0.4, 'sine', 0.04, 0, 440);
  }

  jump() {
    if (!this.ctx) return;
    this.whoosh(0.22, 600, 1400, 0.06);
  }

  land(strength: number) {
    if (!this.ctx) return;
    const k = Math.min(1, strength);
    this.tone(110, 0.2, 'sine', 0.1 * k, 0, 60);
    this.whoosh(0.3, 1200, 300, 0.08 * k);
  }

  laneChange() {
    if (!this.ctx) return;
    this.whoosh(0.2, this.discipline === 'board' ? 900 : 1300, 500, 0.05);
  }

  /** Grondement sourd qui enfle puis s'éteint. */
  avalanche() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(90, t);
    f.frequency.linearRampToValueAtTime(260, t + 1.8);
    f.frequency.linearRampToValueAtTime(110, t + 5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 1.6);
    g.gain.setTargetAtTime(0.0001, t + 3.2, 0.9);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random());
    src.stop(t + 7);
    this.tone(50, 3, 'sine', 0.1, 0.2, 36);
  }

  nearMiss() {
    if (!this.ctx) return;
    this.whoosh(0.22, 1600, 600, 0.05);
    this.tone(988, 0.12, 'sine', 0.025, 0.03);
  }

  hit() {
    if (!this.ctx) return;
    this.tone(95, 0.3, 'sine', 0.16, 0, 50);
    this.whoosh(0.35, 900, 200, 0.1);
  }

  crash() {
    if (!this.ctx) return;
    this.hit();
    [0, -3, -7].forEach((s, i) => this.tone(330 * Math.pow(2, s / 12), 0.4, 'triangle', 0.035, 0.25 + i * 0.16));
  }

  shieldBreak() {
    if (!this.ctx) return;
    this.tone(880, 0.3, 'sine', 0.04, 0, 440);
    this.whoosh(0.3, 1800, 500, 0.05);
  }

  /** Remontée mécanique : silencieuse (le cliquetis était agressif). */
  lift() {}

  countdown(final: boolean) {
    if (!this.ctx) return;
    this.tone(final ? 880 : 523, final ? 0.4 : 0.18, 'sine', 0.07);
  }

  victory() {
    if (!this.ctx) return;
    [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.35, 'sine', 0.05, i * 0.11));
  }

  ui() {
    if (!this.ctx) return;
    this.tone(880, 0.06, 'sine', 0.025);
  }
}

export const audio = new AudioEngine();
