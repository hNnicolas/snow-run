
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
    chatter: GainNode;
    chatterOsc: OscillatorNode;
  };
  private discipline: 'ski' | 'board' = 'ski';
  private musicOn = true;
  private sfxOn = true;
  private nextNote = 0;
  private step = 0;
  private timer: number | null = null;
  private intensity = 0;
  private flakeChain = 0;
  private lastFlake = 0;

  get ready() {
    return this.ctx !== null;
  }

  /** À appeler dans un gestionnaire de clic / touche. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
    this.sfxBus.gain.value = this.sfxOn ? 0.9 : 0;
    const verb = ctx.createConvolver();
    verb.buffer = this.makeImpulse(2.4);
    const verbGain = ctx.createGain();
    verbGain.gain.value = 0.28;
    this.musicBus.connect(this.master);
    this.musicBus.connect(verb);
    this.sfxBus.connect(this.master);
    verb.connect(verbGain).connect(this.master);
    this.noise = this.makeNoise(2);
    this.wind = this.loopNoise('bandpass', 420, 0.6);
    this.glide = this.makeGlide();
    this.startMusic();
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.2);
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.1);
  }

  /** Mise en sourdine pendant la pause / onglet masqué. */
  suspend(on: boolean) {
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
      d[i] = (Math.random() * 2 - 1) * 0.6 + b * 4;
    }
    return buf;
  }

  private makeImpulse(seconds: number) {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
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

  /** Glisse en trois couches : souffle de la semelle, grondement de la neige, crissement des carres. */
  private makeGlide() {
    const ctx = this.ctx!;
    const hiss = this.loopNoise('lowpass', 2200, 0.5);
    const rumble = this.loopNoise('lowpass', 180, 0.8);
    const carve = this.loopNoise('bandpass', 3200, 2.2);
    // Vibration de la carre sur la neige dure : modulation d'amplitude rapide.
    const chatterOsc = ctx.createOscillator();
    chatterOsc.type = 'triangle';
    chatterOsc.frequency.value = 26;
    const chatter = ctx.createGain();
    chatter.gain.value = 0;
    chatterOsc.connect(chatter).connect(carve.gain.gain);
    chatterOsc.start();
    return { hiss, rumble, carve, chatter, chatterOsc };
  }

  setDiscipline(d: 'ski' | 'board') {
    this.discipline = d;
  }

  updateMotion(speed: number, grounded: boolean, carve: number, wind: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.glide;
    const board = this.discipline === 'board';
    const on = grounded ? 1 : 0;
    const grain = 0.75 + 0.25 * Math.sin(t * 7.3) * Math.sin(t * 2.9);
    g.hiss.gain.gain.setTargetAtTime(on * (0.03 + speed * (board ? 0.1 : 0.13)) * grain, t, 0.05);
    g.hiss.filter.frequency.setTargetAtTime((board ? 900 : 1600) + speed * (board ? 1600 : 2800), t, 0.1);
    g.rumble.gain.gain.setTargetAtTime(on * (0.04 + speed * (board ? 0.32 : 0.18)) * grain, t, 0.08);
    g.rumble.filter.frequency.setTargetAtTime((board ? 140 : 220) + speed * 160, t, 0.2);
    const edge = on * carve * (board ? 0.3 : 0.22);
    g.carve.gain.gain.setTargetAtTime(edge * 0.6, t, 0.04);
    g.carve.filter.frequency.setTargetAtTime((board ? 1900 : 3400) + speed * 1200, t, 0.08);
    g.chatter.gain.setTargetAtTime(edge * 0.5, t, 0.04);
    g.chatterOsc.frequency.setTargetAtTime((board ? 18 : 30) + speed * 22, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(0.04 + speed * 0.12 + wind * 0.05, t, 0.3);
    this.wind.filter.frequency.setTargetAtTime(300 + speed * 700 + (grounded ? 0 : 300), t, 0.3);
    this.intensity = speed;
  }

  silenceMotion() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const l of [this.glide.hiss, this.glide.rumble, this.glide.carve]) l.gain.gain.setTargetAtTime(0, t, 0.1);
    this.glide.chatter.gain.setTargetAtTime(0, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(0.03, t, 0.5);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, bus = this.sfxBus, glide?: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, freq: number, vol: number, type: BiquadFilterType = 'bandpass', sweepTo?: number, when = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  flake() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.flakeChain = now - this.lastFlake < 0.6 ? Math.min(this.flakeChain + 1, 9) : 0;
    this.lastFlake = now;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
    const f = 880 * Math.pow(2, scale[this.flakeChain] / 12);
    this.tone(f, 0.35, 'sine', 0.18);
    this.tone(f * 2.01, 0.2, 'sine', 0.06);
  }

  present() {
    if (!this.ctx) return;
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(660 * Math.pow(2, s / 12), 0.4, 'triangle', 0.14, i * 0.05));
  }

  star() {
    if (!this.ctx) return;
    [0, 7, 12, 19, 24].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.6, 'sine', 0.13, i * 0.07));
    this.burst(0.8, 6000, 0.08, 'highpass');
  }

  boost() {
    if (!this.ctx) return;
    this.tone(180, 0.6, 'sawtooth', 0.06, 0, this.sfxBus, 900);
    this.burst(0.7, 800, 0.25, 'bandpass', 5000);
  }

  jump() {
    if (!this.ctx) return;
    this.burst(0.28, 900, 0.22, 'bandpass', 2600);
  }

  land(strength: number) {
    if (!this.ctx) return;
    this.tone(110, 0.25, 'sine', 0.25 * Math.min(1, strength), 0, this.sfxBus, 45);
    this.burst(0.35, 1800, 0.3 * Math.min(1, strength), 'lowpass', 400);
  }

  laneChange() {
    if (!this.ctx) return;
    const board = this.discipline === 'board';
    this.burst(0.26, board ? 2200 : 3600, 0.14 + this.intensity * 0.12, 'bandpass', board ? 900 : 1600);
    if (!board) this.burst(0.18, 3000, 0.08 + this.intensity * 0.06, 'bandpass', 1400, 0.06);
  }

  /** Grondement qui enfle puis craquement de la plaque. */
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
    f.frequency.linearRampToValueAtTime(320, t + 1.8);
    f.frequency.linearRampToValueAtTime(120, t + 5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 1.6);
    g.gain.setTargetAtTime(0.0001, t + 3.2, 0.9);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random());
    src.stop(t + 7);
    this.tone(48, 3.5, 'sine', 0.3, 0.2, this.sfxBus, 32);
    this.burst(0.5, 600, 0.35, 'lowpass', 120, 0.05);
  }

  nearMiss() {
    if (!this.ctx) return;
    this.burst(0.25, 2000, 0.18, 'bandpass', 6000);
    this.tone(1320, 0.15, 'triangle', 0.06, 0.03);
  }

  hit() {
    if (!this.ctx) return;
    this.tone(90, 0.4, 'sine', 0.4, 0, this.sfxBus, 40);
    this.burst(0.5, 700, 0.45, 'lowpass', 200);
  }

  crash() {
    if (!this.ctx) return;
    this.hit();
    this.burst(1.2, 1500, 0.35, 'lowpass', 150, 0.1);
    [0, -3, -7].forEach((s, i) => this.tone(330 * Math.pow(2, s / 12), 0.5, 'triangle', 0.08, 0.3 + i * 0.18));
  }

  shieldBreak() {
    if (!this.ctx) return;
    this.burst(0.4, 5000, 0.25, 'highpass');
    this.tone(1046, 0.3, 'square', 0.04, 0, this.sfxBus, 520);
  }

  lift() {
    if (!this.ctx) return;
    this.tone(220, 0.08, 'square', 0.025);
    this.tone(196, 0.08, 'square', 0.025, 0.11);
  }

  countdown(final: boolean) {
    if (!this.ctx) return;
    this.tone(final ? 1046 : 523, final ? 0.5 : 0.2, 'triangle', 0.18);
  }

  victory() {
    if (!this.ctx) return;
    const seq = [0, 4, 7, 12, 7, 12, 16, 19];
    seq.forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.45, 'triangle', 0.13, i * 0.11, this.musicBus));
    for (let i = 0; i < 10; i++) this.bells(i * 0.12);
  }

  ui() {
    if (!this.ctx) return;
    this.tone(1200, 0.08, 'sine', 0.06);
  }

  private bells(when: number) {
    this.burst(0.09, 7500, 0.05, 'highpass', undefined, when);
  }

  private startMusic() {
    if (this.timer !== null) return;
    this.nextNote = this.ctx!.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const spb = 60 / 108 / 2;
    while (this.nextNote < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextNote - ctx.currentTime);
      this.step = (this.step + 1) % 128;
      this.nextNote += spb;
    }
  }

  private playStep(step: number, when: number) {
    if (!this.musicOn) return;
    const D = 293.66;
    const hz = (semi: number) => D * Math.pow(2, semi / 12);
    const bar = Math.floor(step / 8) % 16;
    const chords = [
      [0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2],
      [0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2],
      [-7, -3, 0], [-5, -1, 2], [0, 4, 7], [-3, 0, 4],
      [-7, -3, 0], [-5, -1, 2], [-3, 0, 4], [-5, -1, 2],
    ];
    const chord = chords[bar];
    const s = step % 8;
    if (s === 0) chord.forEach((n) => this.tone(hz(n - 12), 1.9, 'triangle', 0.03, when, this.musicBus));
    if (s === 0 || s === 4) this.tone(hz(chord[0] - 24), 0.7, 'sine', 0.09, when, this.musicBus);
    const arp = [0, 1, 2, 1, 0, 2, 1, 2];
    this.tone(hz(chord[arp[s]] + 12), 0.45, 'sine', 0.035, when, this.musicBus);
    const melody = [
      12, -1, 14, 16, 19, -1, 16, 14, 12, -1, 9, 12, 11, -1, -1, -1,
      12, -1, 14, 16, 19, -1, 21, 19, 16, -1, 14, 12, 14, -1, -1, -1,
      9, -1, 12, 14, 16, -1, 14, 12, 11, -1, 12, 14, 12, -1, -1, -1,
      9, -1, 12, 14, 16, -1, 19, 21, 19, -1, 16, 14, 14, -1, -1, -1,
    ];
    if (s % 2 === 0) {
      const idx = (Math.floor(step / 2) + 0) % melody.length;
      const n = melody[idx];
      if (n >= 0) {
        this.tone(hz(n + 12), 0.6, 'sine', 0.06, when, this.musicBus);
        this.tone(hz(n + 24), 0.25, 'sine', 0.015, when, this.musicBus);
      }
    }
    if (s % 2 === 1 && this.intensity > 0.3) this.bells(when);
  }
}

export const audio = new AudioEngine();
