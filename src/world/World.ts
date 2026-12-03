import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Matrix4,
  PointLight,
  Vector3,
  type MeshStandardMaterial,
  type Scene,
} from 'three';
import { assets } from '../core/Assets';
import type { QualityProfile } from '../core/Quality';
import type { CourseDef } from '../game/courses';
import { Spawner } from '../game/Spawner';
import { lerp } from '../util/math';
import { AMBIANCES, type Ambiance, type AmbianceId } from './ambiances';
import { ChairLift } from './ChairLift';
import { curveMaterial, curveTree } from './CurvedWorld';
import { createGroundMaterial, sharedUniforms } from './materials';
import { MonkeyTroop } from './Monkeys';
import { Mountains } from './Mountains';
import { glowMaterials } from './props';
import { setHaloOpacity } from './Scenery';
import { Scenery } from './Scenery';
import { Sky } from './Sky';
import { Snowfall } from './Snowfall';
import { CHUNK_LENGTH, Terrain } from './Terrain';
import { Track } from './Track';

const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0);

export type WeatherLevel = 'clear' | 'light' | 'moderate' | 'heavy';

const WEATHER_INTENSITY: Record<WeatherLevel, number> = { clear: 0, light: 0.25, moderate: 0.55, heavy: 1 };
const WEATHER_ODDS: Record<CourseDef['id'], Record<WeatherLevel, number>> = {
  village: { clear: 3, light: 3, moderate: 2, heavy: 1 },
  forest: { clear: 2, light: 3, moderate: 3, heavy: 2 },
  arctic: { clear: 0.5, light: 1, moderate: 3, heavy: 4 },
  endless: { clear: 2, light: 3, moderate: 3, heavy: 2 },
  japan: { clear: 2, light: 4, moderate: 3, heavy: 1 },
};

export class World {
  readonly root = new Group();
  track!: Track;
  terrain!: Terrain;
  scenery!: Scenery;
  spawner!: Spawner;
  lift: ChairLift | null = null;
  private troop: MonkeyTroop | null = null;
  readonly sky = new Sky();
  mountains!: Mountains;
  snow: Snowfall;
  ambiance: Ambiance = AMBIANCES.day;
  def!: CourseDef;
  private hemi = new HemisphereLight();
  private sun = new DirectionalLight();
  private ambient = new AmbientLight(0xffffff, 0);
  private lamp = new PointLight(0xffc47a, 0, 14, 1.6);
  private fog = new Fog(0xffffff, 60, 400);
  private tmpColor = new Color();
  private wind = new Vector3();
  private flakeColor = new Color();
  private ground!: MeshStandardMaterial;
  private chunkRange = { first: 0, last: -1 };

  private quality: QualityProfile;
  softLights = false;
  private lightRot = new Matrix4();
  private lightInv = new Matrix4();
  private tmpL = new Vector3();
  relaxed = false;
  /** Bonus de visibilité des masques (0..1). */
  clarity = 0;
  /** Météo tirée au sort pendant une descente ; null hors course (valeurs du parcours). */
  private weather: { level: WeatherLevel; target: number; value: number; timer: number; cover: number; coverTarget: number; wind: number } | null = null;

  constructor(private scene: Scene, quality: QualityProfile) {
    this.quality = quality;
    scene.fog = this.fog;
    this.sun.castShadow = quality.shadows > 0;
    this.configureShadows();
    scene.add(this.sky.mesh, this.hemi, this.sun, this.sun.target, this.ambient, this.lamp, this.root);
    this.snow = new Snowfall(6000);
    scene.add(this.snow.points);
  }

  private configureShadows() {
    const q = this.quality;
    this.sun.castShadow = q.shadows > 0;
    if (q.shadows > 0) {
      this.sun.shadow.mapSize.set(q.shadows, q.shadows);
      const cam = this.sun.shadow.camera;
      // Zone d'ombre centrée devant le joueur : plus d'ombres qui surgissent à 25 m.
      cam.left = -34;
      cam.right = 34;
      cam.top = 34;
      cam.bottom = -34;
      cam.near = 1;
      cam.far = 240;
      cam.updateProjectionMatrix();
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.04;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  /** Cale le centre de l'ombre sur la grille de texels : pas de scintillement en mouvement. */
  private snapShadow(L: Vector3) {
    const size = this.quality.shadows;
    if (!size) return;
    const cam = this.sun.shadow.camera;
    const texel = (cam.right - cam.left) / size;
    this.lightRot.lookAt(ORIGIN, this.tmpL.copy(L).negate(), UP);
    this.lightInv.copy(this.lightRot).invert();
    const t = this.sun.target.position.applyMatrix4(this.lightInv);
    t.x = Math.round(t.x / texel) * texel;
    t.y = Math.round(t.y / texel) * texel;
    t.applyMatrix4(this.lightRot);
  }

  setQuality(q: QualityProfile) {
    this.quality = q;
    this.configureShadows();
    if (this.def) this.load(this.def, this.ambiance.id);
  }

  load(def: CourseDef, ambianceId: AmbianceId) {
    this.dispose();
    this.def = def;
    this.track = new Track(def);
    this.ground = curveMaterial(createGroundMaterial(assets.textures.snowNormal, this.quality.sparkle, assets.textures.snowColor));
    this.terrain = new Terrain(this.track, this.ground);
    this.scenery = new Scenery(this.track, def, this.quality.density);
    this.spawner = new Spawner(this.track, def);
    this.spawner.relaxed = this.relaxed;
    this.root.add(this.terrain.group, this.scenery.group, this.spawner.group);
    if (def.id === 'japan') {
      this.troop = new MonkeyTroop(this.scenery.monkeys);
      this.root.add(this.troop.group);
    }
    if (def.scenery.lift) {
      this.lift = new ChairLift(this.track, def.id === 'forest' ? -1 : 1);
      this.root.add(this.lift.group);
    }
    this.mountains = new Mountains(def.seed + 11, def.id === 'arctic' ? 1.35 : def.id === 'forest' ? 1.1 : def.id === 'japan' ? 0.5 : 1);
    if (def.id === 'japan') {
      const fuji = assets.fujiModel();
      if (fuji) this.mountains.setFuji(fuji, 1900, 420, 1450);
    }
    this.root.add(this.mountains.group);
    this.chunkRange = { first: 0, last: -1 };
    curveTree(this.root);
    this.setAmbiance(ambianceId);

  }

  setAmbiance(id: AmbianceId) {
    const a = AMBIANCES[id];
    this.ambiance = a;
    this.sky.apply(a, this.softLights);
    this.mountains.apply(a);
    this.hemi.color.copy(a.hemiSky);
    this.hemi.groundColor.copy(a.hemiGround);
    this.hemi.intensity = a.hemiIntensity;
    this.sun.color.copy(a.sunColor);
    this.sun.intensity = a.sunIntensity;
    this.ambient.intensity = a.ambient;
    this.fog.color.copy(a.fog);
    sharedUniforms.uSnowColor.value.copy(a.snowTint).multiplyScalar(0.96);
    sharedUniforms.uSparkle.value = this.softLights ? 0.3 : id === 'night' ? 0.6 : 1;
    setHaloOpacity(Math.min(1, 0.12 + a.glow * 0.6) * (this.softLights ? 0.6 : 1));
    for (const m of glowMaterials) {
      const base = (m.userData.baseIntensity as number) ?? 1;
      m.emissiveIntensity = base * (m === glowMaterials[2] || m === glowMaterials[3] ? 1 : a.glow) * (this.softLights ? 0.6 : 1);
    }
    this.lamp.intensity = id === 'night' ? 18 : id === 'sunset' ? 4 : 0;
    // Éclairage d'ambiance par panorama réel (Poly Haven) : reflets et ombres propres sur les modèles PBR.
    this.scene.environment = assets.textures.env[id] ?? null;
    this.scene.environmentIntensity = id === 'night' ? 0.35 : 0.42;
    this.applyWeather(0);
  }

  /** Lance une météo aléatoire pour la descente. */
  randomizeWeather() {
    const level = this.pickWeather();
    const v = WEATHER_INTENSITY[level];
    const cover = this.randomCover(level);
    this.weather = { level, target: v, value: v, timer: 20 + Math.random() * 25, cover, coverTarget: cover, wind: 0.6 + Math.random() * 0.9 };
  }

  /** Ciel bleu presque dégagé ou voilé, au hasard. */
  private randomCover(level: WeatherLevel) {
    return level === 'clear' ? 0.15 + Math.random() * 0.7 : 0.7 + Math.random() * 0.6;
  }

  clearWeather() {
    this.weather = null;
  }

  private pickWeather(): WeatherLevel {
    const odds = Object.entries(WEATHER_ODDS[this.def.id]) as [WeatherLevel, number][];
    let x = Math.random() * odds.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of odds) if ((x -= w) <= 0) return k;
    return odds[0][0];
  }

  /** Fait évoluer la météo ; renvoie le nouveau niveau quand il change. */
  tickWeather(dt: number): WeatherLevel | null {
    const w = this.weather;
    if (!w) return null;
    w.value += Math.sign(w.target - w.value) * Math.min(Math.abs(w.target - w.value), dt * 0.08);
    w.cover += (w.coverTarget - w.cover) * Math.min(1, dt * 0.15);
    w.timer -= dt;
    if (w.timer > 0) return null;
    w.timer = 20 + Math.random() * 25;
    const next = this.pickWeather();
    if (next === w.level) return null;
    w.level = next;
    w.target = WEATHER_INTENSITY[next];
    w.coverTarget = this.randomCover(next);
    w.wind = 0.6 + Math.random() * 0.9;
    return next;
  }

  get snowIntensity() {
    return this.weather?.value ?? lerp(this.def.weather.snow[0], this.def.weather.snow[1], 0.3);
  }

  applyWeather(progress: number) {
    const w = this.def.weather;
    const a = this.ambiance;
    const snow = this.weather ? this.weather.value : lerp(w.snow[0], w.snow[1], progress);
    // Masques de qualité : la brume recule (visibilité accrue par neige et blizzard).
    const fogK = lerp(w.fog[0], w.fog[1], progress) * (this.weather ? lerp(1.15, 0.4, snow) : 1) * (1 + this.clarity * 0.8);
    this.fog.near = a.fogNear * fogK;
    this.fog.far = Math.min(a.fogFar * fogK, this.quality.viewDistance);
    const gust = w.wind * (this.weather ? (0.5 + snow * 1.1) * this.weather.wind : 1);
    const wind = this.wind.set(gust * 1.4, 0, gust * 0.6);
    this.snow.configure(this.quality.snowflakes, snow, wind, this.flakeColor.setHex(a.id === 'night' ? 0xdfe8ff : 0xffffff), a.id === 'night', this.quality.pixelRatio);
    // Ciel couvert sous la neige : moins de soleil, d'étoiles et d'aurore.
    const overcast = this.weather ? snow : 0;
    // Brouillard laiteux et gris quand il neige fort.
    const grey = a.fog.r * 0.3 + a.fog.g * 0.59 + a.fog.b * 0.11;
    this.fog.color.copy(a.fog).lerp(this.tmpColor.setScalar(Math.min(1, grey * 1.08)), overcast * 0.55);
    this.sun.intensity = a.sunIntensity * (1 - overcast * 0.45);
    this.mountains.setVeil(overcast);
    this.sky.setFog(this.fog.color);
    this.mountains.setFog(this.fog.color);
    this.sky.setWeather(overcast, this.weather?.cover ?? 1, this.weather ? Math.max(0, 1 - snow * 4) * (1 - Math.min(1, this.weather.cover)) : 0);
  }

  /** Construit / libère les tronçons autour du joueur. */
  update(dt: number, time: number, s: number, playerPos: Vector3, camPos: Vector3, speed: number) {
    const ahead = Math.min(this.quality.viewDistance, this.fog.far) + 40;
    const first = Math.max(0, Math.floor((s - 50) / CHUNK_LENGTH));
    const last = Math.floor((s + ahead) / CHUNK_LENGTH);
    if (first !== this.chunkRange.first || last !== this.chunkRange.last) {
      // Deux tronçons de neige en amont, même avant le départ : les caméras qui tournent ne voient jamais le vide.
      this.terrain.update((first - 2) * CHUNK_LENGTH, last * CHUNK_LENGTH + 1);
      for (let i = this.chunkRange.first; i < first; i++) {
        this.scenery.release(i);
        this.spawner.release(i);
      }
      for (let i = first; i <= last; i++) {
        this.scenery.build(i);
        this.spawner.build(i);
      }
      this.scenery.commit();
      this.spawner.commit();
      this.chunkRange = { first, last };
    }
    const L = this.ambiance.sunDir;
    this.sun.target.position.set(playerPos.x, playerPos.y, playerPos.z - 18);
    this.snapShadow(L);
    this.sun.position.copy(this.sun.target.position).addScaledVector(L, 110);
    this.lamp.position.set(playerPos.x, playerPos.y + 3.2, playerPos.z - 2.5);
    this.sky.update(time, camPos);
    this.mountains.update(camPos);
    this.scenery.updateBore(s);
    this.snow.update(time, camPos);
    this.lift?.update(s, time);
    this.troop?.update(dt, s);
    this.spawner.update(dt, time, s, speed, ahead, false);
    sharedUniforms.uTime.value = time;
    sharedUniforms.uCamPos.value.copy(camPos);
  }

  dispose() {
    if (!this.def) return;
    this.terrain.dispose();
    this.scenery.dispose();
    this.spawner.dispose();
    this.lift?.dispose();
    this.lift = null;
    this.troop?.dispose();
    this.troop = null;
    this.ground.dispose();
    this.root.clear();
  }
}
