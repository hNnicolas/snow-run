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
import { AMBIANCES, blendAmbiance, type Ambiance, type AmbianceId } from './ambiances';
import { ChairLift } from './ChairLift';
import { curveMaterial, curveTree, curveUniforms } from './CurvedWorld';
import { createGroundMaterial, sharedUniforms } from './materials';
import { MonkeyTroop } from './Monkeys';
import { Mountains } from './Mountains';
import { glowMaterials } from './props';
import { setHaloOpacity } from './Scenery';
import { Scenery } from './Scenery';
import { Sky } from './Sky';
import { Snowfall } from './Snowfall';
import { CHUNK_LENGTH, Terrain } from './Terrain';
import { setRelief } from '../fx/snowRelief';
import { GroomerTracks, type GroomedBand } from './GroomerTracks';
import { Track } from './Track';
import { freeGpu } from '../util/dispose';

const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0);

export type WeatherLevel = 'clear' | 'light' | 'moderate' | 'heavy';

const WEATHER_INTENSITY: Record<WeatherLevel, number> = { clear: 0, light: 0.25, moderate: 0.55, heavy: 1 };
const WEATHER_ODDS: Record<CourseDef['id'], Record<WeatherLevel, number>> = {
  village: { clear: 3, light: 3, moderate: 2, heavy: 1 },
  forest: { clear: 2, light: 3, moderate: 3, heavy: 2 },
  arctic: { clear: 0.5, light: 1, moderate: 3, heavy: 4 },
  couloir: { clear: 1, light: 2, moderate: 3, heavy: 3 },
  endless: { clear: 2, light: 3, moderate: 3, heavy: 2 },
  japan: { clear: 2, light: 4, moderate: 3, heavy: 1 },
};

export class World {
  readonly root = new Group();
  track!: Track;
  terrain!: Terrain;
  scenery!: Scenery;
  spawner!: Spawner;
  private groomed: GroomerTracks | null = null;
  private bands: GroomedBand[] = [];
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
  private streaming: (() => void)[] = [];

  private quality: QualityProfile;
  softLights = false;
  private lightRot = new Matrix4();
  private lightInv = new Matrix4();
  private tmpL = new Vector3();
  relaxed = false;
  clarity = 0;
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
      // Shadow box centered ahead of the player: no shadows popping at 25 m.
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

  /** Snap the shadow center to the texel grid: no shimmer. */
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
    this.groomed = new GroomerTracks(this.track);
    this.groomed.setTint(this.groomedTint());
    this.root.add(this.groomed.mesh);
    if (def.id === 'japan') {
      this.troop = new MonkeyTroop(this.scenery.monkeys);
      this.root.add(this.troop.group);
    }
    if (def.scenery.lift) {
      this.lift = new ChairLift(this.track, def.id === 'forest' ? -1 : 1);
      this.root.add(this.lift.group);
    }
    this.mountains = new Mountains(def.seed + 11, def.id === 'arctic' || def.id === 'couloir' ? 1.35 : def.id === 'forest' ? 1.1 : def.id === 'japan' ? 0.5 : 1);
    const summit = def.id === 'japan' ? assets.fujiModel() : def.id === 'couloir' ? assets.everestModel() : null;
    if (summit) {
      const fuji = def.id === 'japan';
      // Fuji: dark volcanic flanks under a snowcap; Everest: snow almost everywhere.
      const look = fuji ? { snowLine: 0.75, snowBase: 0, rock: new Color(0x434c66) } : { snowLine: 0.47, snowBase: 0.45, rock: null };
      this.mountains.setSummit(summit, fuji ? 1900 : 2600, fuji ? 420 : 720, fuji ? 1450 : 1500, look);
    }
    this.root.add(this.mountains.group);
    this.chunkRange = { first: 0, last: -1 };
    this.streaming = [];
    curveTree(this.root);
    this.setAmbiance(ambianceId);

  }

  /** Render density changed (dynamic resolution): point sprites keep their on-screen size. */
  setPixelRatio(pr: number) {
    this.quality = { ...this.quality, pixelRatio: pr };
    this.snow.setPixelRatio(pr);
  }

  setAmbiance(id: AmbianceId) {
    this.applyAmbiance(AMBIANCES[id], id, id, 0);
  }

  /** Time of day between two ambiances, `t` 0 (from) .. 1 (to). */
  setTimeOfDay(from: AmbianceId, to: AmbianceId, t: number, look: Partial<Ambiance> = {}) {
    this.applyAmbiance({ ...blendAmbiance(AMBIANCES[from], AMBIANCES[to], t), ...look }, from, to, t);
  }

  private applyAmbiance(a: Ambiance, from: AmbianceId, to: AmbianceId, t: number) {
    const id = a.id;
    const lerp = (v: Record<AmbianceId, number>) => v[from] + (v[to] - v[from]) * t;
    this.ambiance = a;
    this.sky.apply(a, this.softLights, from, to, t);
    this.mountains.apply(a);
    this.hemi.color.copy(a.hemiSky);
    this.hemi.groundColor.copy(a.hemiGround);
    this.hemi.intensity = a.hemiIntensity;
    this.sun.color.copy(a.sunColor);
    this.sun.intensity = a.sunIntensity;
    this.ambient.intensity = a.ambient;
    this.fog.color.copy(a.fog);
    sharedUniforms.uSnowColor.value.copy(a.snowTint).multiplyScalar(0.96);
    setRelief(a);
    this.groomed?.setTint(this.groomedTint());
    sharedUniforms.uSparkle.value = this.softLights ? 0.3 : lerp({ day: 1, sunset: 1, night: 0.6 });
    setHaloOpacity(Math.min(1, 0.12 + a.glow * 0.6) * (this.softLights ? 0.6 : 1));
    for (const m of glowMaterials) {
      const base = (m.userData.baseIntensity as number) ?? 1;
      m.emissiveIntensity = base * (m === glowMaterials[2] || m === glowMaterials[3] ? 1 : a.glow) * (this.softLights ? 0.6 : 1);
    }
    this.lamp.intensity = lerp({ day: 0, sunset: 4, night: 18 });
    this.scene.environment = assets.textures.env[id] ?? null;
    this.scene.environmentIntensity = lerp({ day: 0.42, sunset: 0.42, night: 0.35 });
    this.applyWeather(0);
  }

  randomizeWeather() {
    const level = this.pickWeather();
    const v = WEATHER_INTENSITY[level];
    const cover = this.randomCover(level);
    this.weather = { level, target: v, value: v, timer: 20 + Math.random() * 25, cover, coverTarget: cover, wind: 0.6 + Math.random() * 0.9 };
  }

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
    const fogK = lerp(w.fog[0], w.fog[1], progress) * (this.weather ? lerp(1.15, 0.4, snow) : 1) * (1 + this.clarity * 0.8);
    this.fog.near = a.fogNear * fogK;
    this.fog.far = Math.min(a.fogFar * fogK, this.quality.viewDistance);
    const gust = w.wind * (this.weather ? (0.5 + snow * 1.1) * this.weather.wind : 1);
    const wind = this.wind.set(gust * 1.4, 0, gust * 0.6);
    this.snow.configure(this.quality.snowflakes, snow, wind, this.flakeColor.setHex(a.id === 'night' ? 0xdfe8ff : 0xffffff), a.id === 'night', this.quality.pixelRatio);
    const overcast = this.weather ? snow : 0;
    const grey = a.fog.r * 0.3 + a.fog.g * 0.59 + a.fog.b * 0.11;
    this.fog.color.copy(a.fog).lerp(this.tmpColor.setScalar(Math.min(1, grey * 1.08)), overcast * 0.55);
    this.sun.intensity = a.sunIntensity * (1 - overcast * 0.45);
    this.mountains.setVeil(overcast);
    this.sky.setFog(this.fog.color);
    this.mountains.setFog(this.fog.color);
    this.sky.setWeather(overcast, this.weather?.cover ?? 1, this.weather ? Math.max(0, 1 - snow * 4) * (1 - Math.min(1, this.weather.cover)) : 0);
  }

  update(dt: number, time: number, s: number, playerPos: Vector3, camPos: Vector3, speed: number) {
    const ahead = Math.min(this.quality.viewDistance, this.fog.far) + 40;
    const first = Math.max(0, Math.floor((s - 50) / CHUNK_LENGTH));
    const last = Math.floor((s + ahead) / CHUNK_LENGTH);
    const prev = this.chunkRange;
    if (first !== prev.first || last !== prev.last) {
      this.chunkRange = { first, last };
      // Two snow chunks upstream: rotating cameras never see the void. Three more downstream: on
      // steep runs the eye sees past the fog line, the slope must not end on the flat valley floor.
      const steps = [
        () => this.terrain.update((first - 2) * CHUNK_LENGTH, (last + 3) * CHUNK_LENGTH + 1),
        () => {
          for (let i = prev.first; i < Math.min(first, prev.last + 1); i++) this.scenery.release(i);
          for (let i = first; i <= last; i++) this.scenery.build(i);
        },
        () => this.scenery.commit(),
        () => {
          for (let i = prev.first; i < Math.min(first, prev.last + 1); i++) this.spawner.release(i);
          for (let i = first; i <= last; i++) this.spawner.build(i);
          this.spawner.commit();
        },
      ];
      // A new chunk ahead while riding: one step per frame, built well before it comes into view.
      // A jump (start, revive) builds everything at once.
      if (prev.last >= prev.first && Math.abs(first - prev.first) <= 1 && Math.abs(last - prev.last) <= 1) this.streaming.push(...steps);
      else {
        for (const step of [...this.streaming, ...steps]) step();
        this.streaming = [];
      }
    }
    this.streaming.shift()?.();
    const L = this.ambiance.sunDir;
    this.sun.target.position.set(playerPos.x, playerPos.y, playerPos.z - 18);
    this.snapShadow(L);
    this.sun.position.copy(this.sun.target.position).addScaledVector(L, 110);
    this.lamp.position.set(playerPos.x, playerPos.y + 3.2, playerPos.z - 2.5);
    this.sky.update(time, camPos);
    // Lowest ground on screen: the far end of the built slope, bent down by the horizon curve. Taken
    // from the course's mean grade and its largest rolls, not the actual bumps or the fog distance:
    // the range (and the summit) must not bob while riding or while the light changes.
    const far = this.quality.viewDistance + 40 + 3 * CHUNK_LENGTH;
    const bend = curveUniforms.uCurve.value * Math.max(0, far - curveUniforms.uCurveStart.value) ** 2;
    const lowest = -(s + far) * this.def.grade - this.def.rolls.a * 1.45 - 25 - bend;
    this.mountains.update(camPos, lowest);
    this.scenery.updateBore(s);
    this.snow.update(time, camPos);
    this.lift?.update(s, time);
    this.troop?.update(dt, s);
    this.spawner.update(dt, time, s, speed, ahead, false);
    this.groomed?.update(this.spawner.groomedBands(s, ahead, this.bands));
    sharedUniforms.uTime.value = time;
    sharedUniforms.uCamPos.value.copy(camPos);
  }

  /** Groomed snow reads a touch brighter than the slope, bluish at night. */
  private groomedTint() {
    return this.ambiance?.id === 'night' ? new Color(0x8293c4) : new Color(0xdfe7f4);
  }

  dispose() {
    if (!this.def) return;
    // Course-only geometry and textures (fitted copies, banners, rings, pools, skiers), before the
    // groups below empty themselves.
    freeGpu(this.root);
    this.terrain.dispose();
    this.scenery.dispose();
    this.spawner.dispose();
    this.groomed?.dispose();
    this.groomed = null;
    this.lift?.dispose();
    this.lift = null;
    this.troop?.dispose();
    this.troop = null;
    this.ground.dispose();
    this.root.clear();
  }
}
