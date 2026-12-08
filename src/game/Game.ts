import { MobileLock } from '../core/MobileLock';
import { Color, Group, Mesh, Vector3 } from 'three';
import { gearItem, NO_HAT, type GearItem, type Slot } from './Gear';
import { assets, type ProtoName } from '../core/Assets';
import { store } from '../core/Store';
import { curveTree } from '../world/CurvedWorld';
import { audio } from '../audio/Audio';
import type { Engine } from '../core/Engine';
import { Input, type Action } from '../core/Input';
import { detectTier, profileFor } from '../core/Quality';
import { saveBest, settings, type Settings } from '../core/Settings';
import { Fireworks } from '../fx/Fireworks';
import { Particles } from '../fx/Particles';
import { Trail } from '../fx/Trail';
import { UI, type Screen } from '../ui/UI';
import { clamp, lerp } from '../util/math';
import type { AmbianceId } from '../world/ambiances';
import { LANE_WIDTH } from '../world/Track';
import { World } from '../world/World';
import { booklet, WORD, type Stat } from './Booklet';
import { Chaser } from './Chaser';
import { LetterToken, letterTextures } from './LetterToken';
import { surfaceY } from './Ramps';
import { profile } from './Profile';
import { perkOf, riderDef, riderModel } from './Riders';
import { CameraRig } from './CameraRig';
import { COURSES, courseProgress, inFork, nextOffPiste, OFF_PISTE_LANE, type CourseId } from './courses';
import { FLY_HEIGHT, Player, type Tricks } from './Player';
import { t } from '../ui/i18n';
import { Rig, type Discipline } from './Rig';
import type { Obstacle } from './Spawner';

type State = 'menu' | 'rider' | 'course' | 'countdown' | 'playing' | 'paused' | 'crashed' | 'finished';

const PLAYER_HALF_W = 0.45;
/** Bloom strength per time of day, blended along the dusk. */
const BLOOM: Record<AmbianceId, number> = { day: 0, sunset: 0.4, night: 0.75 };
/** Japan Powder time of day along the run (metres): day, sunset, then night stays. */
const JAPAN_DUSK: [number, AmbianceId][] = [
  [800, 'day'],
  [2000, 'sunset'],
  [2800, 'sunset'],
  [4000, 'night'],
];
/**
 * North Pole, one 2,700 m lap of its biomes (candy canes at sunset, pines by day, glacier at night):
 * sunrise into the pines, dusk into the glacier, dawn back to the candy canes.
 */
const POLE_CYCLE = 2700;
const POLE_DAY: [number, AmbianceId][] = [
  [-150, 'night'],
  [150, 'sunset'],
  [750, 'sunset'],
  [1050, 'day'],
  [1500, 'day'],
  [1700, 'sunset'],
  [1950, 'night'],
  [2550, 'night'],
  [2850, 'sunset'],
];
/** Seconds for avalanche snow to melt off the suit. */
const SNOW_MELT = 9;
const NIGHT_TRAIL = new Color(0x6c7fb0);
const DAY_TRAIL = new Color(0xb4c2da);
const LEVEL_GEMS = 5;
const WORD_GEMS = 3;
const RESCUE_TIME = 3;
const SAVE_COSTS = [1, 2];
const PLAYER_HALF_L = 0.55;

const TUTORIAL_KEY = 'snow-run:tutorial:v1';

function tutorialSeen() {
  try {
    if (localStorage.getItem(TUTORIAL_KEY)) return true;
    localStorage.setItem(TUTORIAL_KEY, '1');
  } catch {}
  return false;
}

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
  private fw: Fireworks;
  private trail!: Trail;
  private score = 0;
  private flakes = 0;
  private presents = 0;
  private contacts: Vector3[] = [];
  private coachContacts: Vector3[] = [];
  private coachTrail = { ski: new Trail(90, 'ski'), board: new Trail(90, 'board') };
  private tricks = 0;
  private close = 0;
  private runTime = 0;
  private invuln = 0;
  private stateTime = 0;
  private countdownStep = 0;
  private weatherTimer = 0;
  private avalancheTimer = 0;
  private offPiste = false;
  private avalancheShake = 0;
  private inPowder = false;
  private avalancheCloud: { s: number; side: number; t: number } | null = null;
  private duskKey = '';
  /** Avalanche snow on the rider's suit, 1 .. 0 over SNOW_MELT seconds. */
  private snowCover = 0;
  private lastPylon = 0;
  private fireworksTimer = 0;
  private resultsShown = false;
  private tmp = new Vector3();
  private tmpV = new Vector3();
  private tmpAt = new Vector3();
  private right = new Vector3();
  private fxColor = new Color();
  private snowColor = new Color(0xffffff);
  private letterToken = new LetterToken(WORD);
  private letter: { s: number; lane: number } | null = null;
  private letterRetry = 0;
  private chaser: Chaser;
  private sleigh: { group: Group; deer: Group };
  private lock = new MobileLock();
  private powers = { magnet: 0, double: 0, sleigh: 0, boots: 0, rescue: 0 };
  private saves = 0;
  private savePending = false;
  private gifts = 0;
  private banked = false;
  private lastDt = 1 / 60;
  private bankedFlakes = 0;
  private gemsAtStart = 0;
  private headstartWindow = 0;
  private bonus = profile.bonus('ski');

  constructor(private engine: Engine) {
    this.world = new World(engine.scene, engine.quality);
    this.camera = new CameraRig(engine.camera);
    this.camera.ground = (s, d) => this.world.track.height(s, d);
    this.input = new Input(engine.canvas);
    this.input.on((a) => this.onAction(a));
    // Back gesture: pause or menu, never leave the game.
    this.lock.onBack = () => {
      if (this.state === 'playing' || this.state === 'countdown') this.pause();
      else if (this.state === 'paused') return;
      else if (document.querySelector('dialog[open]')) this.ui.closeAllDialogs();
      else if (this.state === 'rider' || this.state === 'course') this.goto('menu');
    };
    this.spray = new Particles(engine.quality.spray, { drag: 2.6, gravity: -6, growth: 1.8, pixelRatio: engine.quality.pixelRatio, map: assets.textures.fx.puff });
    this.sparks = new Particles(420, { additive: true, drag: 1.2, gravity: -5, growth: -0.4, pixelRatio: engine.quality.pixelRatio, map: assets.textures.fx.spark });
    engine.scene.add(this.spray.points, this.sparks.points);
    this.fw = new Fireworks(assets.textures.fireworks!, 900, engine.quality.pixelRatio);
    engine.scene.add(this.fw.points);
    this.chaser = new Chaser();
    this.sleigh = this.buildSleigh();
    engine.scene.add(this.letterToken.group, this.chaser.root, this.sleigh.group);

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
        audio.ui();
        void this.ensureCourse(c).then(() => this.course === c && this.loadCourse());
      },
      settingsChange: (k, v) => settings.set(k, v),
      headstart: () => this.useHeadstart(),
      action: (a) => this.input.enabled && this.input.emit(a),
      claimStreak: () => {
        const r = profile.claimStreak();
        if (r) audio.star();
        return r;
      },
      dress: (id) => this.dressRig(id),
      riderRig: async (id) => new Rig(riderModel(id, await assets.loadRider(id)), riderDef(id).ride ?? this.discipline, null, true, null, {}),
      disciplineRig: (d) => {
        const o = this.outfit(d);
        return new Rig(o.model, d, o.beanie, true, o.gear, o.outfit);
      },
      buy: (id) => {
        const ok = profile.buyGear(id);
        if (ok) {
          audio.present();
          this.spawnPlayer();
        }
        return ok;
      },
      openAdvent: () => {
        const r = profile.openAdvent();
        if (r) {
          audio.star();
          if (r.kind === 'item') this.spawnPlayer();
        }
        return r;
      },
      chooseRider: async (id) => {
        const ok = profile.chooseRider(id, riderDef(id).price);
        if (ok) {
          await this.selectRider(id);
          audio.present();
        }
        return ok;
      },
      upgrade: (p) => {
        const ok = profile.upgrade(p);
        if (ok) audio.star();
        return ok;
      },
      swapGems: () => {
        const ok = profile.swapGems();
        if (ok) audio.present();
        return ok;
      },
      buyPack: async (id) => {
        const gems = await store.buy(id);
        profile.earnGems(gems);
        return gems > 0;
      },
      buyItem: (id) => {
        const ok = id === 'rescue' ? profile.buyRescue() : profile.buyConsumable(id);
        if (!ok) return false;
        audio.present();
        if (id === 'gift') this.ui.openGifts(1, () => profile.openGift(), () => this.ui.refreshShop());
        return true;
      },
      interact: () => {
        if (this.state !== 'menu' || audio.ready) audio.unlock();
        else audio.unlock();
      },
    });
    booklet.events = {
      mission: (level, i) => {
        audio.present();
        this.ui.missionDone(level.missions[i]);
      },
      levelUp: (level, mult) => {
        this.gifts++;
        profile.earnGems(LEVEL_GEMS);
        audio.star();
        this.ui.levelUp(level, mult);
      },
    };
    document.addEventListener('snowrun:gift', () => audio.star());
    settings.subscribe((s, k) => this.applySetting(s, k));
    this.applyAll(settings.get());

    engine.onFrame((dt, time) => this.frame(dt, time));
    engine.onSlowFrames = () => this.degradeQuality();
    engine.onResize = () => {
      const pr = engine.pixelRatio;
      for (const fx of [this.spray, this.sparks, this.fw]) fx?.setPixelRatio(pr);
      this.world?.setPixelRatio(pr);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
      if (document.hidden) booklet.save();
    });
  }

  boot() {
    this.loadCourse();
    this.goto('menu');
    void this.selectRider(profile.rider);
  }

  private async selectRider(id: string) {
    const def = riderDef(id);
    const hat = profile.equipped('beanie').model;
    await Promise.all([def.kenney ? null : assets.loadRider(def.id), hat && !assets.hasGear(hat) ? assets.loadHeadwear().catch(() => {}) : null]);
    if (profile.rider === def.id) this.spawnPlayer();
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
      this.fw.setPixelRatio(q.pixelRatio);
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
    // Shadows off changes every lit shader: rebuild them all at once, not one by one in view.
    this.prewarm();
  }

  private ambianceId(): AmbianceId {
    const a = settings.get().ambiance;
    return a === 'auto' ? COURSES[this.course].ambiance : a;
  }

  private updateBloom(from = this.world.ambiance.id, to = from, t = 0) {
    const k = BLOOM[from] + (BLOOM[to] - BLOOM[from]) * t;
    this.engine.setBloom(!settings.get().softLights && k > 0.01, k);
  }

  /** Runs going through day, dusk and night. */
  private get dusk() {
    return !!COURSES[this.course].dusk && settings.get().ambiance === 'auto';
  }

  private loadCourse() {
    audio.playTrack(this.course);
    this.world.load(COURSES[this.course], this.ambianceId());
    this.afterWorldLoad();
  }

  private afterWorldLoad() {
    this.spawnPlayer();
    this.updateBloom();
  }

  private outfit(discipline: Discipline, tried?: GearItem) {
    const def = riderDef(profile.rider);
    const loaded = def.kenney ? null : assets.rider(def.id);
    const model = def.kenney ?? (loaded ? riderModel(def.id, loaded) : 'character-male-g');
    const worn = (slot: Slot) => (tried?.slot === slot ? tried : profile.equipped(slot));
    const suit = worn('suit');
    const hat = worn('beanie');
    return {
      model,
      beanie: hat.id === NO_HAT ? null : hat.color ?? def.beanie,
      gear: worn(discipline === 'ski' ? 'skis' : 'board').color,
      outfit: { board: worn('board'), goggles: worn('goggles'), suit: suit.price > 0 ? suit : null, hat, skis: worn('skis') },
    };
  }

  private dressRig(id: string) {
    const item = gearItem(id);
    const discipline: Discipline = item?.slot === 'skis' ? 'ski' : item?.slot === 'board' ? 'board' : this.discipline;
    const o = this.outfit(discipline, item);
    return new Rig(o.model, discipline, o.beanie, true, o.gear, o.outfit);
  }

  private spawnPlayer() {
    const prev = this.player;
    if (prev) {
      prev.rig.dispose();
      this.trail.mesh.removeFromParent();
    }
    const o = this.outfit(this.discipline);
    this.player = new Player(this.world.track, o.model, this.discipline, o.beanie, o.gear, o.outfit);
    this.bonus = profile.bonus(this.discipline);
    this.applyPerks();
    this.world.clarity = this.bonus.clarity;
    this.player.events = {
      jump: () => {
        audio.jump();
        this.stat('jumps');
      },
      launch: () => {
        audio.jump();
        this.camera.kick(6);
      },
      land: (air, tricks) => this.onLand(air, tricks),
      trick: () => audio.laneChange(),
      laneChange: (dir) => this.onLaneChange(dir),
      blocked: (dir) => {
        audio.blocked();
        this.ui.forkBlocked(dir);
      },
    };
    this.engine.scene.add(this.player.rig.root);
    audio.setDiscipline(this.discipline);
    this.trail = new Trail(140, this.discipline === 'ski' ? 'ski' : 'board');
    this.trail.setTint(this.world.ambiance.id === 'night' ? new Color(0x6c7fb0) : new Color(0xb4c2da));
    this.engine.scene.add(this.trail.mesh);
    for (const t of Object.values(this.coachTrail)) {
      t.setTint(this.world.ambiance.id === 'night' ? new Color(0x6c7fb0) : new Color(0xb4c2da));
      this.engine.scene.add(t.mesh);
    }
    this.chaser.prints.setTint(this.world.ambiance.id === 'night' ? NIGHT_TRAIL : DAY_TRAIL);
    this.world.spawner.setTrailTint(this.world.ambiance.id === 'night' ? NIGHT_TRAIL : DAY_TRAIL);
    this.engine.scene.add(this.chaser.prints.mesh);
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
    if (screens[s]) this.lock.exit();
    else this.lock.enter();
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
    this.lock.fullscreen();
    this.course = this.ui.selectedCourse();
    this.discipline = this.ui.selectedRider();
    const course = this.course;
    void this.ensureCourse(course).then(() => {
      if (this.course !== course) return;
      this.loadCourse();
      this.beginCountdown();
    });
  }

  /** Gear bonuses and the current rider's own perk, applied to the player. */
  private applyPerks() {
    const rider = profile.rider;
    this.bonus = profile.bonus(this.discipline);
    this.player.agility = 1 + this.bonus.agility + perkOf(rider, 'agility');
    this.player.lift = 1 + perkOf(rider, 'jump');
    this.player.float = perkOf(rider, 'float');
    this.player.startShield = perkOf(rider, 'shield') > 0;
  }

  private ensureCourse(c: CourseId) {
    const job = c === 'japan' ? assets.loadJapan() : c === 'couloir' ? assets.loadHimalaya() : null;
    if (!job) return Promise.resolve();
    this.ui.setBusy(true);
    return job.finally(() => this.ui.setBusy(false));
  }

  private beginCountdown() {
    this.ui.closeAllDialogs();
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdownStep = 0;
    this.ui.show('hud');
    this.lock.enter();
    this.ui.resetHud();
    this.score = this.flakes = this.presents = this.tricks = this.close = 0;
    booklet.save();
    booklet.startRun();
    this.runTime = 0;
    this.invuln = 0;
    this.resultsShown = false;
    this.letter = null;
    this.letterRetry = 0;
    this.powers = { magnet: 0, double: 0, sleigh: 0, boots: 0, rescue: 0 };
    this.offPiste = false;
    this.ui.offPiste(false);
    this.saves = 0;
    this.bankedFlakes = 0;
    this.gemsAtStart = profile.gems;
    this.headstartWindow = 0;
    this.ui.showHeadstart(0);
    this.savePending = false;
    this.gifts = 0;
    this.banked = false;
    this.chaser.setCourse(this.course, this.discipline);
    profile.startRun();
    this.ui.letters(booklet.lettersFound);
    this.ui.multiplier(booklet.multiplier);
    this.ui.powers(this.powers);
    this.applyPerks();
    this.player.reset(2);
    this.player.rig.play('idle');
    this.trail.reset();
    this.spray.clear();
    this.sparks.clear();
    this.fw.clear();
    this.camera.mode = 'countdown';
    this.camera.snap();
    if (!tutorialSeen()) this.ui.tutorial(7000);
    this.input.enabled = false;
    this.prewarm();
    this.world.randomizeWeather();
    this.world.applyWeather(0);
    this.avalancheTimer = this.nextAvalancheDelay();
    this.avalancheShake = 0;
    this.avalancheCloud = null;
    this.duskKey = '';
    this.snowCover = 0;
    this.player.rig.setSnow(0);
  }

  /** Shaders for every ambiance the run can switch to (endless biomes change the lighting). */
  private prewarm() {
    const start = this.world.ambiance.id;
    const ids = new Set<AmbianceId>([start]);
    this.engine.keepComposer = this.dusk;
    this.updateBloom();
    if (this.dusk) {
      for (const id of ['day', 'sunset', 'night'] as const) ids.add(id);
      // Sky photos decoded and uploaded before the run: no stall when the dusk reaches them.
      void Promise.all([...ids].map((id) => assets.sky(id))).then((skies) => {
        for (const t of skies) this.engine.renderer.initTexture(t);
      });
    }
    for (const id of ids) {
      if (id !== this.world.ambiance.id) {
        this.world.setAmbiance(id);
        this.updateBloom();
      }
      void this.engine.prewarm(letterTextures());
    }
    if (this.world.ambiance.id !== start) {
      this.world.setAmbiance(start);
      this.updateBloom();
    }
  }

  private nextAvalancheDelay() {
    return 18 + Math.random() * 30;
  }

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
    const odds = def.avalanche * (settings.get().relaxed ? 0.5 : 1) * (0.7 + this.world.snowIntensity * 0.6) * (this.offPiste ? 1.6 : 1);
    const inRange = def.endless ? this.player.s > 400 : progress >= 0.12 && progress <= 0.88;
    if (!inRange || Math.random() > odds) return;
    const side = Math.random() < 0.5 ? 1 : -1;
    const free = [-1, 0, 1][Math.floor(Math.random() * 3)];
    const lead = Math.max(p.speed, 15) * 3.4;
    for (let extra = 0; extra <= 60; extra += 6) {
      const s = p.s + lead + extra;
      if (!this.world.spawner.addLandslide(s, side, free)) continue;
      this.avalancheShake = 2.6;
      this.avalancheCloud = { s, side, t: 3.2 };
      audio.avalanche();
      this.ui.avalancheWarning(side);
      this.ui.announce('sr.avalanche', true);
      return;
    }
  }

  /** Rider on the off-piste lane of a fork: more avalanches; announced to screen readers only. */
  private tickOffPiste() {
    const def = COURSES[this.course];
    const s = this.player.s;
    // Fork sign: distance to the split, then distance to the merge while lanes are locked.
    if (def.offPiste) {
      const fork = inFork(def, s);
      const o = def.offPiste;
      const start = fork ? null : nextOffPiste(def, s);
      const ahead = start !== null && start - s <= 220 ? start - s : null;
      const left = fork ? o.length - ((s - o.start) % o.every) : null;
      this.ui.forkSign(ahead, left, this.player.lane === OFF_PISTE_LANE);
    } else this.ui.forkSign(null, null, false);
    const off = inFork(def, s) && this.player.lane === OFF_PISTE_LANE;
    if (off === this.offPiste) return;
    this.offPiste = off;
    this.ui.offPiste(off);
  }

  /** Avalanche powder: slows (~20%), never crashes; jumping avoids it. */
  private tickPowder(dt: number) {
    const p = this.player;
    const patch = p.heightAboveSnow < 0.25 && !p.flying ? this.world.spawner.powderAt(p.s, p.d) : null;
    if (!patch) {
      this.inPowder = false;
      return;
    }
    const relaxed = settings.get().relaxed;
    p.speed = Math.max(p.speed * Math.exp(-(relaxed ? 0.35 : 0.6) * dt), 12);
    if (!this.inPowder) {
      this.inPowder = true;
      audio.hit();
      this.camera.shake(0.12);
      this.ui.announce('sr.powder', true);
    }
    const n = Math.round(3 * this.engine.quality.density);
    for (let i = 0; i < n; i++) {
      const at = this.tmpAt.set(p.position.x + (Math.random() - 0.5) * 0.8, p.position.y + 0.3, p.position.z + 0.3);
      const v = this.tmpV.set((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, 2 + Math.random() * 2);
      this.spray.emit(at, v, 0.5 + Math.random() * 0.5, 0.7 + Math.random() * 0.4, this.snowColor, 0.6);
    }
  }

  private tickSteam(dt: number) {
    const onsens = this.world.scenery.onsens;
    if (!onsens.length) return;
    const ps = this.player.s;
    const rate = 5 * dt * this.engine.quality.density;
    for (const o of onsens) {
      if (o.s < ps - 15 || o.s > ps + 130) continue;
      const n = Math.floor(rate + Math.random());
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const at = this.world.track.toWorld(o.s + Math.cos(a) * 2.6 * Math.random(), o.d + Math.sin(a) * 2.6 * Math.random(), this.tmpAt);
        at.y += 0.2;
        const v = this.tmpV.set((Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4);
        this.spray.emit(at, v, 0.7 + Math.random() * 0.8, 1.8 + Math.random(), this.snowColor, 0.2);
      }
    }
  }

  private emitAvalancheCloud(dt: number) {
    const c = this.avalancheCloud!;
    c.t -= dt;
    // Riding through the powder blast on the free lane still dusts the suit.
    if (Math.abs(this.player.s - c.s) < 12 && !this.player.flying) this.snowCover = Math.max(this.snowCover, 0.75);
    const track = this.world.track;
    const ph = COURSES[this.course].pisteHalf;
    const density = this.engine.quality.density;
    const n = Math.round(60 * dt * 60 * density) / 10;
    for (let i = 0; i < n; i++) {
      const d = c.side * (ph + 4 + Math.random() * 34);
      const at = track.toWorld(c.s + (Math.random() - 0.5) * 22, d, this.tmpAt);
      at.y += Math.random() * 3;
      const v = this.tmpV.set(-c.side * (5 + Math.random() * 8), 1.5 + Math.random() * 4, (Math.random() - 0.5) * 3);
      this.spray.emit(at, v, 1.4 + Math.random() * 1.6, 1.6 + Math.random(), this.snowColor, 2.5);
    }
    for (const o of this.world.spawner.obstacles) {
      if (o.kind !== 'slide' || !o.move || Math.abs(o.s - c.s) > 6 || Math.abs(o.d - o.move.to) < 0.3) continue;
      for (let i = 0; i < 3 * density; i++) {
        const at = track.toWorld(o.s + (Math.random() - 0.5) * 3, o.d + c.side * Math.random() * 2, this.tmpAt);
        at.y += 0.4 + Math.random() * 1.5;
        const v = this.tmpV.set(-c.side * (8 + Math.random() * 8), 2 + Math.random() * 4, (Math.random() - 0.5) * 4);
        this.spray.emit(at, v, 1.2 + Math.random() * 1.4, 1.1 + Math.random() * 0.6, this.snowColor, 2.5);
      }
    }
  }

  private restart() {
    this.ui.closeAllDialogs();
    audio.suspend(false);
    this.loadCourse();
    this.beginCountdown();
  }

  private quit() {
    this.endRun();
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
    if (a === 'headstart') {
      this.useHeadstart();
      return;
    }
    if (a === 'pause') {
      if (this.state === 'playing') this.pause();
      return;
    }
    if (this.state !== 'playing') return;
    const p = this.player;
    const trick = ({ left: 'left', right: 'right', jump: 'flip', crouch: 'grab' } as const)[a as 'left' | 'right' | 'jump' | 'crouch'];
    if (trick && p.trick(trick)) return;
    if (a === 'left') p.move(-1);
    else if (a === 'right') p.move(1);
    else if (a === 'jump') p.jump();
    else if (a === 'crouch') p.crouch();
  }

  private onLaneChange(dir: number) {
    audio.laneChange();
    this.stat('lanes');
    const p = this.player;
    const n = Math.round(14 * this.engine.quality.density);
    for (let i = 0; i < n; i++) {
      this.tmp.set(p.position.x - dir * 0.4, p.position.y + 0.1, p.position.z + 0.3);
      const v = this.tmpV.set(-dir * (2 + Math.random() * 3), 1.5 + Math.random() * 2, 2 + Math.random() * 2);
      this.spray.emit(this.tmp, v, 0.16 + Math.random() * 0.12, 0.7, this.snowColor, 1.2);
    }
  }

  private onLand(air: number, tricks: Tricks) {
    audio.land(air);
    this.camera.shake(Math.min(0.25, air * 0.15));
    const p = this.player;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      this.tmp.set(p.position.x, p.position.y + 0.1, p.position.z);
      this.spray.emit(this.tmp, this.tmpV.set(Math.cos(a) * 3, 1.2, Math.sin(a) * 3 + 2), 0.2, 0.6, this.snowColor, 0.8);
    }
    if (this.state !== 'playing') return;
    const moves = tricks.spins + tricks.flips + (tricks.grab ? 1 : 0);
    if (tricks.sloppy) {
      this.ui.toast('toast.stumble');
    } else if (moves > 0) {
      // Each extra move in the same air adds 50 %.
      const base = tricks.spins * 300 + tricks.flips * 450 + (tricks.grab ? 150 : 0);
      this.tricks += moves;
      this.stat('tricks', moves);
      const name = [tricks.spins ? `${tricks.spins * 360}` : '', tricks.flips ? `${tricks.flips > 1 ? `${tricks.flips}× ` : ''}${t('trick.flip')}` : '', tricks.grab ? t('trick.grab') : ''].filter(Boolean).join(' + ');
      this.ui.toastText(name, true);
      this.addScore(Math.round(base * (1 + 0.5 * (moves - 1)) * (1 + this.bonus.tricks + perkOf(profile.rider, 'tricks'))), 'toast.trick');
      this.ui.announceText(name);
    } else if (air > 1.0) {
      this.addScore(100, 'toast.air');
    }
  }

  private frame(dt: number, time: number) {
    this.lastDt = dt;
    this.stateTime += dt;
    const p = this.player;
    const def = COURSES[this.course];
    const progress = courseProgress(def, p.s);
    const relaxed = settings.get().relaxed;
    const targetSpeed = lerp(def.speed[0], def.speed[1], progress) * (relaxed ? 0.8 : 1) * (1 + perkOf(profile.rider, 'speed'));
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
        const s0 = p.s;
        p.update(dt, targetSpeed * (p.wobble > 0 ? 0.9 : 1), false);
        this.stat('distance', p.s - s0);
        this.points(p.speed * dt * (p.boost > 0 ? 2 : 1));
        this.checkCollisions();
        this.checkPickups();
        this.tickPowder(dt);
        this.tickOffPiste();
        this.tickSteam(dt);
        this.ui.hud(this.score, this.flakes, p.s, def.endless ? -1 : progress);
        this.ui.shield(p.shield);
        this.tickAvalanche(dt, progress);
        this.tickWeather(dt, progress);
        this.tickPowers(dt);
        this.tickLetter(dt, time);
        if (def.dusk) this.tickDusk(p.s);
        if (!def.endless && p.s >= def.length) this.finish();
        break;
      case 'paused':
        break;
      case 'crashed':
        p.update(dt, 0, false);
        if (this.savePending && this.stateTime > 0.9 && !this.ui.saveMeOpen) {
          const cost = SAVE_COSTS[this.saves];
          this.ui.openSaveMe(cost, profile.rescues, (yes) => {
            this.savePending = false;
            if (yes && profile.useRescue(cost)) this.revive();
            else this.endRun();
          });
        }
        if (!this.savePending && this.stateTime > 2 && !this.resultsShown) this.showResults(false);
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
      this.updateSleigh();
      p.rig.root.visible = this.powers.rescue <= 0 || reduced || Math.floor(time * 12) % 2 === 0;
      const chasing = this.state === 'playing' && p.wobble > 0;
      if (this.state === 'menu' || this.state === 'rider' || this.state === 'course') this.chaser.reset();
      else this.chaser.update(dt, this.world.track, p, chasing, reduced);
      this.coachTracks();
      if (this.state !== 'playing') this.letterToken.hide();
      this.effects(dt, def.speed[1]);
      this.spray.update(dt);
      this.sparks.update(dt);
      this.fw.update(dt);
    }
    const speedRatio = clamp((p.speed - def.speed[0] * 0.6) / (def.speed[1] - def.speed[0] * 0.6), 0, 1);
    if (this.state !== 'paused') this.camera.update(dt, p, speedRatio);
    this.world.update(this.state === 'paused' ? 0 : dt, time, p.s, p.position, this.engine.camera.position, p.speed);
  }

  /** The light follows the distance: Japan Powder sinks into nightfall, North Pole cycles with its biomes. */
  private tickDusk(s: number) {
    if (settings.get().ambiance !== 'auto') return;
    const pole = this.course === 'endless';
    const frames = pole ? POLE_DAY : JAPAN_DUSK;
    // First lap of North Pole starts at sunset, not mid-dawn.
    const at = pole ? (s < 150 ? 150 : s % POLE_CYCLE) : s;
    let from: AmbianceId = frames[0][1];
    let to = from;
    let t = 0;
    for (let i = 0; i < frames.length - 1; i++) {
      const [s0, a] = frames[i];
      const [s1, b] = frames[i + 1];
      if (at < s0) break;
      from = a;
      to = b;
      t = Math.min(1, (at - s0) / (s1 - s0));
    }
    if (t >= 1) {
      from = to;
      t = 0;
    }
    // Steps of 1 %: unnoticeable, and the scene is not relit every frame.
    t = Math.round(t * 100) / 100;
    const key = `${from}>${to}:${t}`;
    if (key === this.duskKey) return;
    const before = this.world.ambiance.id;
    this.duskKey = key;
    // No aurora over Japan: a clear starry sky.
    this.world.setTimeOfDay(from, to, t, pole ? {} : { aurora: 0 });
    this.updateBloom(from, to, t);
    if (this.world.ambiance.id === before) return;
    const tint = this.world.ambiance.id === 'night' ? NIGHT_TRAIL : DAY_TRAIL;
    for (const tr of [this.trail, ...Object.values(this.coachTrail), this.chaser.prints]) tr.setTint(tint);
    this.world.spawner.setTrailTint(tint);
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
        if (profile.headstarts > 0) {
          this.headstartWindow = 4;
          this.ui.showHeadstart(profile.headstarts);
        }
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

  /** The chasing instructor leaves tracks too; they fade out with it. */
  private coachTracks() {
    const c = this.chaser.contacts(this.coachContacts);
    const trail = this.chaser.ridesBoard ? this.coachTrail.board : this.coachTrail.ski;
    const idle = this.chaser.ridesBoard ? this.coachTrail.ski : this.coachTrail.board;
    idle.reset();
    if (!c.length) {
      trail.reset();
      return;
    }
    trail.push(c, this.right, true);
  }

  /** Caked snow melts and shakes off patch by patch, shedding clumps behind the rider. */
  private tickSnowCover(dt: number) {
    if (this.snowCover <= 0) return;
    this.snowCover = Math.max(0, this.snowCover - dt / SNOW_MELT);
    this.player.rig.setSnow(this.snowCover);
    const p = this.player;
    if (this.snowCover < 0.15 || settings.get().reducedMotion) return;
    const n = Math.floor(this.snowCover * 14 * dt * this.engine.quality.density + Math.random());
    for (let i = 0; i < n; i++) {
      const at = this.tmpAt.set(p.position.x + (Math.random() - 0.5) * 0.5, p.position.y + 0.6 + Math.random() * 0.9, p.position.z + (Math.random() - 0.5) * 0.4);
      const v = this.tmpV.set((Math.random() - 0.5) * 1.5, -0.5 - Math.random(), p.speed * 0.15);
      this.spray.emit(at, v, 0.08 + Math.random() * 0.08, 0.6 + Math.random() * 0.4, this.snowColor, 1);
    }
  }

  private effects(dt: number, maxSpeed: number) {
    const p = this.player;
    this.tickSnowCover(dt);
    const ratio = clamp(p.speed / maxSpeed, 0, 1);
    this.snowColor.copy(this.world.ambiance.snowTint);
    const right = this.right.set(Math.cos(p.heading), 0, -Math.sin(p.heading));
    // Tracks and spray start where each ski (or the board) actually touches the snow.
    const contacts = p.rig.contacts(this.contacts);
    for (const c of contacts) c.y = p.position.y;
    this.trail.push(contacts, right, p.grounded && p.speed > 1);
    if (p.grounded && p.speed > 3) {
      const carve = clamp(Math.abs(p.lateralVelocity) / 10, 0, 1);
      const rate = (6 + ratio * 22 + carve * 40) * this.engine.quality.density;
      const n = Math.floor(rate * dt + Math.random());
      for (let i = 0; i < n; i++) {
        const at = contacts[Math.floor(Math.random() * contacts.length)] ?? p.position;
        const side = this.discipline === 'ski' ? 0 : (Math.random() - 0.5) * 0.5;
        const pos = this.tmpAt.set(at.x + right.x * side, p.position.y + 0.08, at.z + 0.7);
        const v = this.tmpV.set(right.x * (Math.random() - 0.5) * 2 - p.lateralVelocity * 0.25, 0.6 + Math.random() * 1.4 + carve * 1.5, p.speed * 0.12);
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
    if (p.flying) return;
    const alt = p.heightAboveSnow;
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
      // Parked groomer: ride on the roof, not inside.
      if (o.ramp?.roof) {
        const top = surfaceY(o.ramp.roof, p.position.x, p.position.z, p.y);
        if (top && p.y >= top.y - 0.5) continue;
      }
      let hit = false;
      if (o.type === 'block') hit = alt < o.height * 0.85;
      else if (o.type === 'low') hit = alt < o.height * 0.9;
      else hit = !p.crouching && alt < o.height + 0.8;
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
      this.stat('close');
      audio.nearMiss();
      this.addScore(50, 'toast.close');
    }
  }

  private onHit(o: Obstacle) {
    o.hit = true;
    const p = this.player;
    // Through a landslide: shield, boost or stumble, the rider comes out caked in snow.
    if (o.kind === 'slide') this.snowCover = 1;
    this.burstAt(this.tmpAt.set(p.position.x, p.position.y + 0.8, p.position.z - 1), 30, this.fxColor.setHex(0xffffff), false);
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
    if (this.powers.rescue > 0) return;
    if (p.wobble > 0) {
      this.chaser.caught = true;
      this.crash();
      return;
    }
    audio.hit();
    this.camera.shake(0.45);
    // A rider who recovers fast keeps more speed and steadies sooner.
    const recover = perkOf(profile.rider, 'recover');
    p.speed *= 1 - 0.45 * (1 - recover);
    p.wobble = (settings.get().relaxed ? 2.5 : COURSES[this.course].wobble) * (1 - recover * 0.5);
    if (!settings.get().reducedMotion) p.rig.stumble();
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
    const cost = SAVE_COSTS[this.saves];
    this.savePending = cost !== undefined && profile.rescues >= cost;
    if (!this.savePending) this.endRun();
    else booklet.save();
    audio.crash();
    audio.silenceMotion();
    this.camera.mode = 'crash';
    this.camera.shake(0.6);
    for (let i = 0; i < 60; i++) {
      this.tmp.set(p.position.x, p.position.y + 0.5, p.position.z);
      this.spray.emit(this.tmp, this.tmpV.set((Math.random() - 0.5) * 6, 2 + Math.random() * 4, -p.speed * 0.15), 0.25, 1.2, this.snowColor, 2);
    }
    this.ui.announce('sr.crash', true);
  }

  private finish() {
    const p = this.player;
    this.stat('finish');
    this.points(500);
    booklet.save();
    this.state = 'finished';
    this.stateTime = 0;
    this.input.enabled = false;
    p.state = 'finish';
    p.lane = 0;
    audio.victory();
    audio.silenceMotion();
    this.camera.mode = 'finish';
    this.ui.announce('sr.finish', true);
  }

  private showResults(finished: boolean) {
    this.resultsShown = true;
    if (this.gifts > 0) {
      const n = this.gifts;
      this.gifts = 0;
      this.ui.openGifts(n, () => profile.openGift(), () => this.showResults(finished));
      this.resultsShown = true;
      return;
    }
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
      earnedFlakes: this.bankedFlakes,
      earnedGems: Math.max(0, profile.gems - this.gemsAtStart),
    });
  }

  private checkPickups() {
    const p = this.player;
    const alt = p.heightAboveSnow;
    if (this.powers.sleigh > 0) this.pullFlakes(alt, 32, 14);
    else if (this.powers.magnet > 0) this.pullFlakes(alt, 18, 10);
    else if (perkOf(profile.rider, 'magnet')) this.pullFlakes(alt, perkOf(profile.rider, 'magnet'), 6);
    for (const k of this.world.spawner.pickups) {
      if (k.taken) continue;
      const ds = Math.abs(k.s - p.s);
      if (ds > 1.3) continue;
      if (Math.abs(k.d - p.d) > (k.kind === 'boost' ? 1.4 : 1.25)) continue;
      if (k.kind !== 'boost' && Math.abs(k.alt - (alt + 0.9)) > 1.5) continue;
      if (k.kind === 'boost' && alt > 0.6) continue;
      k.taken = true;
      const at = this.world.track.toWorld(k.s, k.d, this.tmpAt);
      at.y += k.alt;
      switch (k.kind) {
        case 'flake':
          this.flakes++;
          this.stat('flakes');
          this.points(10);
          audio.flake();
          this.burstAt(at, 10, this.fxColor.setHex(0xffd24a), true);
          break;
        case 'present':
          this.presents++;
          this.stat('presents');
          audio.present();
          this.addScore(250, 'toast.present');
          this.burstAt(at, 26, this.fxColor.setHex(0xff5a5a), true);
          break;
        case 'star':
          p.shield = true;
          this.stat('shields');
          audio.star();
          this.ui.toast('toast.shield');
          this.ui.announce('hud.shield');
          this.burstAt(at, 30, this.fxColor.setHex(0x9fe0ff), true);
          break;
        case 'boost':
          p.boost = 3 * (1 + perkOf(profile.rider, 'boost'));
          this.stat('boosts');
          audio.boost();
          this.camera.kick(9);
          this.ui.toast('toast.boost');
          this.burstAt(at, 20, this.fxColor.setHex(0x33d6ff), true);
          break;
        case 'mystery':
          this.gifts++;
          audio.present();
          this.ui.toast('toast.mystery');
          this.ui.announce('toast.mystery');
          this.burstAt(at, 30, this.fxColor.setHex(0xffd24a), true);
          break;
        case 'magnet':
        case 'double':
        case 'sleigh':
        case 'boots':
          this.startPower(k.kind);
          this.burstAt(at, 24, this.fxColor.setHex(k.kind === 'magnet' ? 0xff5a5a : k.kind === 'double' ? 0x3dff8b : 0xffd24a), true);
          break;
      }
    }
  }

  private endRun() {
    booklet.save();
    if (this.banked || this.state === 'menu') return;
    this.banked = true;
    this.bankedFlakes = Math.round(this.flakes * (1 + this.bonus.flakes + perkOf(profile.rider, 'flakes')));
    profile.deposit(this.bankedFlakes);
  }

  private revive() {
    const p = this.player;
    this.saves++;
    this.state = 'playing';
    this.stateTime = 0;
    this.input.enabled = true;
    p.state = 'ride';
    p.rig.play('idle', 0.2);
    p.speed = Math.max(p.speed, 12);
    this.chaser.caught = false;
    this.camera.mode = 'ride';
    this.powers.rescue = RESCUE_TIME;
    this.invuln = RESCUE_TIME;
    p.wobble = 0;
    audio.shieldBreak();
    audio.star();
    this.camera.shake(0.3);
    this.ui.toast('toast.rescue');
    this.ui.announce('sr.rescue', true);
  }

  private startPower(kind: 'magnet' | 'double' | 'sleigh' | 'boots', extra = 0) {
    const p = this.player;
    const last = 1 + perkOf(profile.rider, 'powers');
    if (kind === 'boots') this.powers.boots = profile.duration('boots') * last;
    if (kind === 'magnet') this.powers.magnet = profile.duration('magnet') * last;
    if (kind === 'double') this.powers.double = profile.duration('double') * last;
    if (kind === 'sleigh') {
      const t = profile.duration('sleigh') * last + extra;
      this.powers.sleigh = t;
      p.fly(t);
      this.world.spawner.airFlakes(p.s + 18, p.s + 18 + p.speed * (t - 1.2), FLY_HEIGHT + 0.9);
      this.camera.kick(8);
    }
    audio.boost();
    this.ui.toast(`toast.${kind}`);
    this.ui.announce(`toast.${kind}`);
    this.ui.powers(this.powers);
  }

  private useHeadstart() {
    if (this.state !== 'playing' || this.headstartWindow <= 0 || !profile.useHeadstart()) return;
    this.headstartWindow = 0;
    this.ui.showHeadstart(0);
    this.ui.toast('toast.headstart');
    this.startPower('sleigh', 4);
  }

  private tickPowers(dt: number) {
    if (this.headstartWindow > 0) {
      this.headstartWindow -= dt;
      if (this.headstartWindow <= 0) this.ui.showHeadstart(0);
    }
    const w = this.powers;
    const sum = () => Math.ceil(w.magnet) + Math.ceil(w.double) + Math.ceil(w.sleigh) + Math.ceil(w.boots);
    const before = sum();
    w.magnet = Math.max(0, w.magnet - dt);
    w.double = Math.max(0, w.double - dt);
    w.sleigh = Math.max(0, w.sleigh - dt);
    w.boots = Math.max(0, w.boots - dt);
    w.rescue = Math.max(0, w.rescue - dt);
    this.player.jumpScale = w.boots > 0 ? 1.25 : 1;
    if (sum() !== before) this.ui.powers(w);
  }

  private pullFlakes(alt: number, range: number, rate: number) {
    const p = this.player;
    const k = 1 - Math.exp(-rate * this.lastDt);
    for (const f of this.world.spawner.pickups) {
      if (f.taken || f.kind !== 'flake') continue;
      const ahead = f.s - p.s;
      if (ahead < -1 || ahead > range) continue;
      f.d += (p.d - f.d) * k;
      f.alt += (alt + 0.9 - f.alt) * k;
    }
  }

  private tickLetter(dt: number, time: number) {
    const found = booklet.lettersFound;
    const p = this.player;
    if (found >= WORD.length) {
      this.letterToken.hide();
      this.letter = null;
      return;
    }
    if (this.letter && this.letter.s < p.s - 4) this.letter = null;
    if (!this.letter) {
      this.letterToken.hide();
      this.letterRetry -= dt;
      if (this.letterRetry > 0) return;
      this.letterRetry = 0.5;
      this.letter = this.world.spawner.letterSpot(p.s + 150, COURSES[this.course].length - 60);
      if (!this.letter) return;
      this.letterToken.setLetter(WORD[found]);
    }
    const L = this.letter;
    const d = L.lane * LANE_WIDTH;
    const track = this.world.track;
    this.letterToken.place(track.toWorld(L.s, d, this.tmpAt), -Math.atan(track.dcx(L.s)), time, settings.get().reducedMotion);
    if (Math.abs(L.s - p.s) > 1.5 || Math.abs(d - p.d) > 1.4 || p.heightAboveSnow > 3.8) return;
    this.letter = null;
    this.letterToken.hide();
    const letter = WORD[found];
    const complete = booklet.foundLetter();
    this.ui.letters(booklet.lettersFound);
    audio.present();
    this.burstAt(this.tmpAt.set(p.position.x, p.position.y + 1.8, p.position.z - 0.5), 30, this.fxColor.setHex(0xff4a3d), true);
    if (complete) {
      audio.victory();
      profile.earnGems(WORD_GEMS);
      this.ui.wordDone(this.points(2500));
    } else this.ui.letterFound(letter);
  }

  private buildSleigh() {
    const group = new Group();
    const deer = new Group();
    const add = (target: Group, name: ProtoName, x: number, z: number, scale: number, rotY = 0) => {
      for (const part of assets.proto(name).parts) {
        const m = new Mesh(part.geometry, part.material);
        m.position.set(x, 0, z);
        m.scale.setScalar(scale);
        m.rotation.y = rotY;
        m.castShadow = true;
        target.add(m);
      }
    };
    const size = assets.proto('santa-sleigh').size;
    const k = 2.8 / size.z;
    for (const part of assets.fitted('santa-sleigh', k, k, k)) {
      const m = new Mesh(part.geometry, part.material);
      m.rotation.y = Math.PI;
      m.castShadow = true;
      group.add(m);
    }
    add(deer, 'reindeer', -0.7, -3.2, 1.6, Math.PI);
    add(deer, 'reindeer', 0.7, -3.2, 1.6, Math.PI);
    group.add(deer);
    group.visible = false;
    curveTree(group);
    return { group, deer };
  }

  private updateSleigh() {
    const p = this.player;
    const show = p.flying || this.powers.rescue > 0;
    this.sleigh.group.visible = show;
    if (!show) return;
    this.sleigh.deer.visible = p.flying;
    this.sleigh.group.position.copy(p.position);
    this.sleigh.group.position.y -= 0.15;
    this.sleigh.group.rotation.set(0, p.heading, 0);
  }

  private addScore(points: number, toast: Parameters<UI['toast']>[0]) {
    this.ui.toast(toast, this.points(points));
  }

  private points(n: number) {
    const gain = n * booklet.multiplier * (this.powers.double > 0 ? 2 : 1) * (1 + this.bonus.score + perkOf(profile.rider, 'score'));
    this.score += gain;
    this.stat('score', gain);
    return Math.round(gain);
  }

  /** Missions only count in real runs, not under menu autopilot. */
  private stat(s: Stat, n = 1) {
    if (this.state !== 'playing') return;
    booklet.track(s, n, this.course);
    if (profile.trackDaily(s, n)) {
      audio.star();
      this.ui.dailyDone();
    }
  }

  private burstAt(at: Vector3, n: number, color: Color, glow: boolean) {
    const target = glow && !settings.get().softLights ? this.sparks : this.spray;
    for (let i = 0; i < n; i++) {
      const v = this.tmpV.set((Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5 - this.player.speed * 0.4);
      target.emit(at, v, glow ? 0.12 : 0.22, 0.6 + Math.random() * 0.4, color, 0.5);
    }
  }

  private fireworks(dt: number) {
    if (settings.get().softLights) return;
    this.fireworksTimer -= dt;
    if (this.fireworksTimer > 0) return;
    this.fireworksTimer = 0.45 + Math.random() * 0.35;
    const p = this.player;
    const cam = this.engine.camera.position;
    const dx = p.position.x - cam.x;
    const dz = p.position.z - cam.z;
    const len = Math.hypot(dx, dz) || 1;
    const far = 26 + Math.random() * 10;
    const side = (Math.random() - 0.5) * 24;
    const x = p.position.x + (dx / len) * far - (dz / len) * side;
    const z = p.position.z + (dz / len) * far + (dx / len) * side;
    const ground = this.world.track.heightAtWorld(x, z);
    this.fw.launch(this.tmpAt.set(x, ground, z), Math.max(4, p.position.y - ground) + 5 + Math.random() * 3);
    if (Math.random() < 0.3) this.fw.launch(this.tmpAt.set(x + (dz / len) * 8, ground, z - (dx / len) * 8), Math.max(4, p.position.y - ground) + 6 + Math.random() * 3);
  }

}
