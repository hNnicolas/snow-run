import { Color, Vector3 } from 'three';
import { audio } from '../audio/Audio';
import type { Engine } from '../core/Engine';
import { Input, type Action } from '../core/Input';
import { detectTier, profileFor } from '../core/Quality';
import { saveBest, settings, type Settings } from '../core/Settings';
import { Particles } from '../fx/Particles';
import { Trail } from '../fx/Trail';
import { UI, type Screen } from '../ui/UI';
import { clamp, lerp } from '../util/math';
import type { AmbianceId } from '../world/ambiances';
import { LANE_WIDTH } from '../world/Track';
import { World } from '../world/World';
import { CameraRig } from './CameraRig';
import { COURSES, type CourseId } from './courses';
import { Player } from './Player';
import type { Discipline } from './Rig';
import type { Obstacle } from './Spawner';

type State = 'menu' | 'rider' | 'course' | 'countdown' | 'playing' | 'paused' | 'crashed' | 'finished';

const RIDERS: Record<Discipline, { character: 'character-male-g' | 'character-female-c'; beanie: number | null }> = {
  ski: { character: 'character-male-g', beanie: 0xc62828 },
  board: { character: 'character-female-c', beanie: null },
};

const PLAYER_HALF_W = 0.45;
const PLAYER_HALF_L = 0.55;

export class Game {
  private world: World;
  private player!: Player;
  private camera: CameraRig;
  private ui: UI;
  private input: Input;
  private state: State = 'menu';
  private course: CourseId = 'village';
  private discipline: Discipline = 'ski';
  private spray: Particles;
  private sparks: Particles;
  private trail!: Trail;
  private score = 0;
  private flakes = 0;
  private presents = 0;
  private tricks = 0;
  private close = 0;
  private runTime = 0;
  private invuln = 0;
  private stateTime = 0;
  private countdownStep = 0;
  private weatherTimer = 0;
  private avalancheTimer = 0;
  private avalancheShake = 0;
  private avalancheCloud: { s: number; side: number; t: number } | null = null;
  private lastPylon = 0;
  private fireworksTimer = 0;
  private resultsShown = false;
  private tmp = new Vector3();
  private snowColor = new Color(0xffffff);

  constructor(private engine: Engine) {
    this.world = new World(engine.scene, engine.quality);
    this.camera = new CameraRig(engine.camera);
    this.input = new Input(engine.canvas);
    this.input.bindButtons(document.getElementById('touch')!);
    this.input.on((a) => this.onAction(a));
    this.spray = new Particles(engine.quality.spray, { drag: 2.6, gravity: -6, growth: 1.8, pixelRatio: engine.quality.pixelRatio });
    this.sparks = new Particles(260, { additive: true, drag: 1.2, gravity: -5, growth: -0.4, pixelRatio: engine.quality.pixelRatio });
    engine.scene.add(this.spray.points, this.sparks.points);

    this.ui = new UI({
      play: () => this.goto('rider'),
      nav: (s) => this.goto(s === 'home' ? 'menu' : (s as State)),
      start: () => this.startRun(),
      pause: () => this.pause(),
      resume: () => this.resume(),
      restart: () => this.restart(),
      quit: () => this.quit(),
      other: () => {
        this.ui.closeResults();
        this.goto('course');
      },
      riderChange: (r) => {
        this.discipline = r;
        this.spawnPlayer();
        audio.ui();
      },
      courseChange: (c) => {
        this.course = c;
        this.loadCourse();
        audio.ui();
      },
      settingsChange: (k, v) => settings.set(k, v),
      interact: () => {
        if (this.state !== 'menu' || audio.ready) audio.unlock();
        else audio.unlock();
      },
    });
    settings.subscribe((s, k) => this.applySetting(s, k));
    this.applyAll(settings.get());

    engine.onFrame((dt, time) => this.frame(dt, time));
    engine.onSlowFrames = () => this.degradeQuality();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
  }

  /** Premier affichage, une fois les assets chargés. */
  boot() {
    this.loadCourse();
    this.goto('menu');
  }

  private applyAll(s: Settings) {
    audio.setMusic(s.music);
    audio.setSfx(s.sfx);
    this.camera.reducedMotion = s.reducedMotion;
    this.world.softLights = s.softLights;
    this.world.relaxed = s.relaxed;
  }

  private applySetting(s: Settings, k: keyof Settings) {
    this.applyAll(s);
    this.ui.syncSettings(s);
    if (k === 'quality') {
      const tier = s.quality === 'auto' ? detectTier() : s.quality;
      const q = profileFor(tier);
      this.engine.applyQuality(q);
      this.world.setQuality(q);
      this.spray.setPixelRatio(q.pixelRatio);
      this.sparks.setPixelRatio(q.pixelRatio);
      this.afterWorldLoad();
    }
    if (k === 'ambiance' || k === 'softLights') {
      this.world.setAmbiance(this.ambianceId());
      this.updateBloom();
    }
    if (k === 'relaxed' && this.world.spawner) this.world.spawner.relaxed = s.relaxed;
  }

  private degradeQuality() {
    if (settings.get().quality !== 'auto') return;
    const cur = this.engine.quality.tier;
    const next = cur === 'high' ? 'medium' : cur === 'medium' ? 'low' : null;
    if (!next) return;
    const q = profileFor(next);
    this.engine.applyQuality(q);
    this.updateBloom();
  }

  private ambianceId(): AmbianceId {
    const a = settings.get().ambiance;
    return a === 'auto' ? COURSES[this.course].ambiance : a;
  }

  private updateBloom() {
    const id = this.world.ambiance.id;
    const soft = settings.get().softLights;
    this.engine.setBloom(!soft && id !== 'day', id === 'night' ? 0.75 : 0.4);
  }

  private loadCourse() {
    this.world.load(COURSES[this.course], this.ambianceId());
    this.afterWorldLoad();
  }

  private afterWorldLoad() {
    this.spawnPlayer();
    this.updateBloom();
  }

  private spawnPlayer() {
    const prev = this.player;
    const r = RIDERS[this.discipline];
    if (prev) {
      prev.rig.dispose();
      this.trail.mesh.removeFromParent();
    }
    this.player = new Player(this.world.track, r.character, this.discipline, r.beanie);
    this.player.events = {
      jump: () => audio.jump(),
      launch: () => {
        audio.jump();
        this.camera.kick(6);
      },
      land: (air, spin) => this.onLand(air, spin),
      laneChange: (dir) => this.onLaneChange(dir),
    };
    this.engine.scene.add(this.player.rig.root);
    audio.setDiscipline(this.discipline);
    this.trail = new Trail(140, this.discipline === 'ski' ? 'ski' : 'board');
    this.trail.setTint(this.world.ambiance.id === 'night' ? new Color(0x6c7fb0) : new Color(0xb4c2da));
    this.engine.scene.add(this.trail.mesh);
    const s = this.state === 'menu' ? 30 : 4;
    this.player.reset(s);
    if (this.state === 'menu') this.startAutopilot();
    this.camera.snap();
  }

  private startAutopilot() {
    this.player.reset(30);
    this.player.state = 'ride';
    this.player.speed = 14;
    this.player.rig.play('idle');
  }

  private goto(s: State) {
    this.ui.closeAllDialogs();
    this.world.clearWeather();
    const prev = this.state;
    this.state = s;
    this.stateTime = 0;
    this.input.enabled = false;
    const screens: Partial<Record<State, Screen>> = { menu: 'home', rider: 'rider', course: 'course' };
    this.ui.show(screens[s] ?? 'hud');
    if (s === 'menu') {
      this.camera.mode = 'menu';
      if (prev !== 'menu') {
        if (this.course !== 'village' || prev === 'crashed' || prev === 'finished' || prev === 'paused') {
          this.course = this.ui.selectedCourse();
          this.loadCourse();
        }
        this.startAutopilot();
      }
      this.camera.snap();
    }
    if (s === 'rider' || s === 'course') {
      if (prev === 'menu' || prev === 'crashed' || prev === 'finished') {
        if (s === 'course' || prev !== 'menu') this.course = this.ui.selectedCourse();
        if (prev !== 'menu' || this.course !== 'village') this.loadCourse();
      }
      this.discipline = this.ui.selectedRider();
      if (this.player.rig.discipline !== this.discipline) this.spawnPlayer();
      this.player.reset(14);
      this.player.rig.play('idle');
      this.camera.mode = s === 'rider' ? 'select' : 'menu';
      this.camera.snap();
    }
  }

  private startRun() {
    audio.unlock();
    this.course = this.ui.selectedCourse();
    this.discipline = this.ui.selectedRider();
    this.loadCourse();
    this.beginCountdown();
  }

  private beginCountdown() {
    this.ui.closeAllDialogs();
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdownStep = 0;
    this.ui.show('hud');
    this.ui.resetHud();
    this.score = this.flakes = this.presents = this.tricks = this.close = 0;
    this.runTime = 0;
    this.invuln = 0;
    this.resultsShown = false;
    this.player.reset(2);
    this.player.rig.play('idle');
    this.trail.reset();
    this.spray.clear();
    this.sparks.clear();
    this.camera.mode = 'countdown';
    this.camera.snap();
    this.input.enabled = false;
    this.world.randomizeWeather();
    this.world.applyWeather(0);
    this.avalancheTimer = this.nextAvalancheDelay();
    this.avalancheShake = 0;
    this.avalancheCloud = null;
  }

  private nextAvalancheDelay() {
    return 18 + Math.random() * 30;
  }

  /** Avalanche : alerte, puis coulée qui se pose sur la piste devant le joueur. */
  private tickAvalanche(dt: number, progress: number) {
    const p = this.player;
    this.avalancheShake = Math.max(0, this.avalancheShake - dt);
    if (this.avalancheShake > 0) this.camera.shake(0.06 + 0.12 * Math.min(1, this.avalancheShake / 2));
    this.avalancheCloud = this.avalancheCloud && this.avalancheCloud.t > 0 ? this.avalancheCloud : null;
    if (this.avalancheCloud) this.emitAvalancheCloud(dt);
    this.avalancheTimer -= dt;
    if (this.avalancheTimer > 0) return;
    this.avalancheTimer = this.nextAvalancheDelay();
    const def = COURSES[this.course];
    const odds = def.avalanche * (settings.get().relaxed ? 0.5 : 1) * (0.7 + this.world.snowIntensity * 0.6);
    if (progress < 0.12 || progress > 0.88 || Math.random() > odds) return;
    const side = Math.random() < 0.5 ? 1 : -1;
    const free = [-1, 0, 1][Math.floor(Math.random() * 3)];
    const lead = Math.max(p.speed, 15) * 3.4;
    for (let extra = 0; extra <= 60; extra += 6) {
      const s = p.s + lead + extra;
      if (!this.world.spawner.addLandslide(s, side, free)) continue;
      this.avalancheShake = 2.6;
      this.avalancheCloud = { s, side, t: 2.4 };
      audio.avalanche();
      this.ui.toast('toast.avalanche');
      this.ui.announce('sr.avalanche', true);
      return;
    }
  }

  private emitAvalancheCloud(dt: number) {
    const c = this.avalancheCloud!;
    c.t -= dt;
    const track = this.world.track;
    const ph = COURSES[this.course].pisteHalf;
    const n = Math.round(40 * dt * 60 * this.engine.quality.density) / 10;
    for (let i = 0; i < n; i++) {
      const d = c.side * (ph + 4 + Math.random() * 22);
      const at = track.toWorld(c.s + (Math.random() - 0.5) * 16, d, new Vector3());
      at.y += Math.random() * 2;
      const v = new Vector3(-c.side * (4 + Math.random() * 6), 1 + Math.random() * 3, (Math.random() - 0.5) * 3);
      this.spray.emit(at, v, 0.9 + Math.random() * 0.9, 1.4 + Math.random(), this.snowColor, 2.5);
    }
  }

  private restart() {
    this.ui.closeAllDialogs();
    audio.suspend(false);
    this.loadCourse();
    this.beginCountdown();
  }

  private quit() {
    this.ui.closeAllDialogs();
    audio.suspend(false);
    audio.silenceMotion();
    this.goto('menu');
  }

  private pause() {
    if (this.state !== 'playing' && this.state !== 'countdown') return;
    this.state = 'paused';
    this.input.enabled = false;
    audio.silenceMotion();
    this.ui.openPause();
  }

  private resume() {
    if (this.state !== 'paused') return;
    this.ui.closePause();
    this.state = 'countdown';
    this.stateTime = 1.4;
    this.countdownStep = 2;
  }

  private onAction(a: Action) {
    if (a === 'pause') {
      if (this.state === 'playing') this.pause();
      return;
    }
    if (this.state !== 'playing') return;
    const p = this.player;
    if (a === 'left') p.move(-1);
    else if (a === 'right') p.move(1);
    else if (a === 'jump') p.jump();
    else if (a === 'crouch') p.crouch();
  }

  private onLaneChange(dir: number) {
    audio.laneChange();
    const p = this.player;
    const n = Math.round(14 * this.engine.quality.density);
    for (let i = 0; i < n; i++) {
      this.tmp.set(p.position.x - dir * 0.4, p.position.y + 0.1, p.position.z + 0.3);
      const v = new Vector3(-dir * (2 + Math.random() * 3), 1.5 + Math.random() * 2, 2 + Math.random() * 2);
      this.spray.emit(this.tmp, v, 0.16 + Math.random() * 0.12, 0.7, this.snowColor, 1.2);
    }
  }

  private onLand(air: number, spin: number) {
    audio.land(air);
    this.camera.shake(Math.min(0.25, air * 0.15));
    const p = this.player;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      this.tmp.set(p.position.x, p.position.y + 0.1, p.position.z);
      this.spray.emit(this.tmp, new Vector3(Math.cos(a) * 3, 1.2, Math.sin(a) * 3 + 2), 0.2, 0.6, this.snowColor, 0.8);
    }
    if (this.state !== 'playing') return;
    if (spin >= Math.PI * 1.9) {
      this.tricks++;
      this.addScore(300, 'toast.trick');
    } else if (air > 1.0) {
      this.addScore(100, 'toast.air');
    }
  }

  private frame(dt: number, time: number) {
    this.stateTime += dt;
    const p = this.player;
    const def = COURSES[this.course];
    const progress = clamp(p.s / def.length, 0, 1);
    const relaxed = settings.get().relaxed;
    const targetSpeed = lerp(def.speed[0], def.speed[1], progress) * (relaxed ? 0.8 : 1);
    const reduced = settings.get().reducedMotion;
    p.setKickers(this.world.spawner.kickers);

    switch (this.state) {
      case 'menu':
        this.autopilot();
        p.update(dt, 15, true);
        if (p.s > def.length - 80) this.startAutopilot();
        break;
      case 'rider':
      case 'course':
        p.update(dt, 0, true);
        break;
      case 'countdown':
        this.tickCountdown();
        p.update(dt, 0, false);
        break;
      case 'playing':
        this.runTime += dt;
        this.invuln = Math.max(0, this.invuln - dt);
        p.update(dt, targetSpeed * (p.wobble > 0 ? 0.9 : 1), false);
        this.score += p.speed * dt * (p.boost > 0 ? 2 : 1);
        this.checkCollisions();
        this.checkPickups();
        this.ui.hud(this.score, this.flakes, p.s, progress);
        this.ui.shield(p.shield);
        this.tickAvalanche(dt, progress);
        this.tickWeather(dt, progress);
        if (p.s >= def.length) this.finish();
        break;
      case 'paused':
        break;
      case 'crashed':
        p.update(dt, 0, false);
        if (this.stateTime > 2 && !this.resultsShown) this.showResults(false);
        break;
      case 'finished':
        p.update(dt, 0, false);
        if (p.speed < 2 && p.rig.oneShot !== 'emote-yes') p.rig.play('emote-yes', 0.3);
        this.fireworks(dt);
        if (this.stateTime > 3.2 && !this.resultsShown) this.showResults(true);
        break;
    }

    if (this.state !== 'paused') {
      p.animate(dt, reduced, def.speed[1]);
      this.effects(dt, def.speed[1]);
      this.spray.update(dt);
      this.sparks.update(dt);
    }
    const speedRatio = clamp((p.speed - def.speed[0] * 0.6) / (def.speed[1] - def.speed[0] * 0.6), 0, 1);
    if (this.state !== 'paused') this.camera.update(dt, p, speedRatio);
    this.world.update(this.state === 'paused' ? 0 : dt, time, p.s, p.position, this.engine.camera.position, p.speed);
  }

  private tickWeather(dt: number, progress: number) {
    const changed = this.world.tickWeather(dt);
    if (changed) {
      this.ui.toast(`weather.${changed}`);
      this.ui.announce(`weather.${changed}`);
    }
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.world.applyWeather(progress);
      this.weatherTimer = 0.2;
    }
  }

  private tickCountdown() {
    const steps = ['3', '2', '1', 'GO'];
    const k = Math.floor(this.stateTime / 0.75);
    if (k > this.countdownStep - 1 && this.countdownStep < steps.length) {
      const label = steps[this.countdownStep];
      this.ui.countdown(label === 'GO' ? 'GO!' : label);
      audio.countdown(label === 'GO');
      this.countdownStep++;
    }
    if (this.stateTime >= 0.75 * 3 + 0.05) {
      this.state = 'playing';
      this.stateTime = 0;
      this.input.enabled = true;
      this.camera.mode = 'ride';
      if (this.player.state !== 'ride') {
        this.player.state = 'ride';
        this.player.speed = Math.max(this.player.speed, 8);
        this.ui.announce('sr.start', true);
      }
      setTimeout(() => this.ui.countdown(''), 700);
    }
  }

  private autopilot() {
    const p = this.player;
    const look = Math.max(p.speed, 10) * 1.3;
    const lanes = [-1, 0, 1];
    const danger = (lane: number, from: number, to: number) =>
      this.world.spawner.obstacles.find(
        (o) => o.s > from && o.s < to && Math.abs(o.d - lane * LANE_WIDTH) < o.halfW + 0.9 && (o.type === 'block' || o.kind === 'sled'),
      );
    const ahead = danger(p.lane, p.s, p.s + look);
    if (ahead) {
      const options = lanes.filter((l) => Math.abs(l - p.lane) === 1 && !danger(l, p.s - 2, p.s + look));
      if (options.length) p.lane = options[0];
    }
    for (const o of this.world.spawner.obstacles) {
      const dist = o.s - p.s;
      if (dist < 0 || dist > 14) continue;
      if (Math.abs(o.d - p.d) > o.halfW + 0.6) continue;
      if (o.type === 'low' && dist < p.speed * 0.32 && p.grounded) {
        p.vy += 10;
        p.grounded = false;
      }
      if (o.type === 'high' && dist < 8) p.crouchTimer = 0.6;
    }
  }

  private effects(dt: number, maxSpeed: number) {
    const p = this.player;
    const ratio = clamp(p.speed / maxSpeed, 0, 1);
    this.snowColor.copy(this.world.ambiance.snowTint);
    const right = this.tmp.set(Math.cos(p.heading), 0, -Math.sin(p.heading)).clone();
    this.trail.push(p.position, right, p.grounded && p.speed > 1);
    if (p.grounded && p.speed > 3) {
      const carve = clamp(Math.abs(p.lateralVelocity) / 10, 0, 1);
      const rate = (6 + ratio * 22 + carve * 40) * this.engine.quality.density;
      const n = Math.floor(rate * dt + Math.random());
      for (let i = 0; i < n; i++) {
        const side = this.discipline === 'ski' ? (Math.random() < 0.5 ? -0.2 : 0.2) : (Math.random() - 0.5) * 0.5;
        const pos = new Vector3(p.position.x + right.x * side, p.position.y + 0.08, p.position.z + 0.7);
        const v = new Vector3(right.x * (Math.random() - 0.5) * 2 - p.lateralVelocity * 0.25, 0.6 + Math.random() * 1.4 + carve * 1.5, p.speed * 0.12);
        this.spray.emit(pos, v, 0.09 + Math.random() * 0.1 + carve * 0.08, 0.55 + Math.random() * 0.3, this.snowColor, 0.6);
      }
    }
    if (this.state === 'playing' || this.state === 'menu') {
      const carve = clamp(Math.abs(p.lateralVelocity) / 10, 0, 1);
      if (this.state === 'playing') audio.updateMotion(ratio, p.grounded, carve, (this.world.def.weather.wind / 2.4) * (0.5 + this.world.snowIntensity));
      if (this.world.lift && this.state === 'playing') {
        const pylon = Math.floor(p.s / 48);
        if (pylon !== this.lastPylon) {
          this.lastPylon = pylon;
          audio.lift();
        }
      }
    }
  }

  private checkCollisions() {
    const p = this.player;
    const alt = p.altitude;
    for (const o of this.world.spawner.obstacles) {
      if (o.hit) continue;
      const ds = Math.abs(o.s - p.s);
      if (ds > o.halfL + PLAYER_HALF_L + 0.5) {
        if (!o.passed && o.s < p.s - o.halfL - PLAYER_HALF_L) this.passObstacle(o);
        continue;
      }
      if (ds > o.halfL + PLAYER_HALF_L) continue;
      const dd = Math.abs(o.d - p.d);
      if (dd > o.halfW + PLAYER_HALF_W) continue;
      let hit = false;
      if (o.type === 'block') hit = alt < o.height * 0.85;
      else if (o.type === 'low') hit = alt < o.height * 0.9;
      else hit = !p.crouching;
      if (hit) this.onHit(o);
    }
  }

  private passObstacle(o: Obstacle) {
    o.passed = true;
    if (o.type !== 'block') return;
    const p = this.player;
    const gap = Math.abs(o.d - p.d) - o.halfW - PLAYER_HALF_W;
    if (gap < 1.3 && gap > 0) {
      this.close++;
      audio.nearMiss();
      this.addScore(50, 'toast.close');
    }
  }

  private onHit(o: Obstacle) {
    o.hit = true;
    const p = this.player;
    this.burstAt(new Vector3(p.position.x, p.position.y + 0.8, p.position.z - 1), 30, new Color(0xffffff), false);
    if (p.boost > 0) {
      audio.hit();
      this.camera.shake(0.25);
      this.addScore(80, 'toast.smash');
      if (o.obj) o.obj.visible = false;
      return;
    }
    if (this.invuln > 0) return;
    if (p.shield) {
      p.shield = false;
      this.invuln = 1;
      audio.shieldBreak();
      this.camera.shake(0.3);
      this.ui.toast('toast.shieldBreak');
      return;
    }
    if (p.wobble > 0) {
      this.crash();
      return;
    }
    audio.hit();
    this.camera.shake(0.45);
    p.speed *= 0.55;
    p.wobble = settings.get().relaxed ? 2.5 : COURSES[this.course].wobble;
    this.invuln = 0.9;
    this.ui.toast('toast.stumble');
    this.ui.announce('sr.stumble', true);
  }

  private crash() {
    const p = this.player;
    this.state = 'crashed';
    this.stateTime = 0;
    this.input.enabled = false;
    p.state = 'crash';
    p.rig.play('die', 0.1, true);
    audio.crash();
    audio.silenceMotion();
    this.camera.mode = 'crash';
    this.camera.shake(0.6);
    for (let i = 0; i < 60; i++) {
      this.tmp.set(p.position.x, p.position.y + 0.5, p.position.z);
      this.spray.emit(this.tmp, new Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 4, -p.speed * 0.15), 0.25, 1.2, this.snowColor, 2);
    }
    this.ui.announce('sr.crash', true);
  }

  private finish() {
    const p = this.player;
    this.state = 'finished';
    this.stateTime = 0;
    this.input.enabled = false;
    p.state = 'finish';
    p.lane = 0;
    audio.victory();
    audio.silenceMotion();
    this.camera.mode = 'finish';
    this.score += 500;
    this.ui.announce('sr.finish', true);
  }

  private showResults(finished: boolean) {
    this.resultsShown = true;
    const best = saveBest(this.course, Math.floor(this.score));
    this.ui.results({
      finished,
      course: this.course,
      score: this.score,
      distance: Math.min(this.player.s, COURSES[this.course].length),
      flakes: this.flakes,
      presents: this.presents,
      tricks: this.tricks,
      close: this.close,
      time: this.runTime,
      best,
    });
  }

  private checkPickups() {
    const p = this.player;
    const alt = p.altitude;
    for (const k of this.world.spawner.pickups) {
      if (k.taken) continue;
      const ds = Math.abs(k.s - p.s);
      if (ds > 1.3) continue;
      if (Math.abs(k.d - p.d) > (k.kind === 'boost' ? 1.4 : 1.25)) continue;
      if (k.kind !== 'boost' && Math.abs(k.alt - (alt + 0.9)) > 1.5) continue;
      if (k.kind === 'boost' && alt > 0.6) continue;
      k.taken = true;
      const at = this.world.track.toWorld(k.s, k.d, new Vector3());
      at.y += k.alt;
      switch (k.kind) {
        case 'flake':
          this.flakes++;
          this.score += 10;
          audio.flake();
          this.burstAt(at, 10, new Color(0xffd24a), true);
          break;
        case 'present':
          this.presents++;
          audio.present();
          this.addScore(250, 'toast.present');
          this.burstAt(at, 26, new Color(0xff5a5a), true);
          break;
        case 'star':
          p.shield = true;
          audio.star();
          this.ui.toast('toast.shield');
          this.ui.announce('hud.shield');
          this.burstAt(at, 30, new Color(0x9fe0ff), true);
          break;
        case 'boost':
          p.boost = 3;
          audio.boost();
          this.camera.kick(9);
          this.ui.toast('toast.boost');
          this.burstAt(at, 20, new Color(0x33d6ff), true);
          break;
      }
    }
  }

  private addScore(points: number, toast: Parameters<UI['toast']>[0]) {
    this.score += points;
    this.ui.toast(toast, points);
  }

  private burstAt(at: Vector3, n: number, color: Color, glow: boolean) {
    const target = glow && !settings.get().softLights ? this.sparks : this.spray;
    for (let i = 0; i < n; i++) {
      const v = new Vector3((Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5 - this.player.speed * 0.4);
      target.emit(at, v, glow ? 0.12 : 0.22, 0.6 + Math.random() * 0.4, color, 0.5);
    }
  }

  private fireworks(dt: number) {
    if (settings.get().softLights) return;
    this.fireworksTimer -= dt;
    if (this.fireworksTimer > 0) return;
    this.fireworksTimer = 0.45;
    const p = this.player;
    const colors = [0xff4a3d, 0xffd24a, 0x3dff8b, 0x4ab6ff, 0xff7ad9];
    const c = new Color(colors[Math.floor(Math.random() * colors.length)]);
    const at = new Vector3(p.position.x + (Math.random() - 0.5) * 30, p.position.y + 14 + Math.random() * 8, p.position.z - 25 - Math.random() * 15);
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.acos(Math.random() * 2 - 1);
      const sp = 6 + Math.random() * 2;
      this.sparks.emit(at, new Vector3(Math.sin(e) * Math.cos(a) * sp, Math.cos(e) * sp, Math.sin(e) * Math.sin(a) * sp), 0.35, 1.4, c, 0);
    }
  }
}
