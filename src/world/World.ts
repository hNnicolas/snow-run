import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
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
import { createGroundMaterial, sharedUniforms } from './materials';
import { Mountains } from './Mountains';
import { glowMaterials } from './props';
import { Scenery } from './Scenery';
import { Sky } from './Sky';
import { Snowfall } from './Snowfall';
import { CHUNK_LENGTH, Terrain } from './Terrain';
import { Track } from './Track';

/**
 * Assemble un parcours : piste, terrain, décor, obstacles, ciel, lumières et météo.
 * Changer de parcours reconstruit tout (≈ quelques dizaines de ms), le ciel et la neige sont réutilisés.
 */
export class World {
  readonly root = new Group();
  track!: Track;
  terrain!: Terrain;
  scenery!: Scenery;
  spawner!: Spawner;
  lift: ChairLift | null = null;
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
  private ground!: MeshStandardMaterial;
  private chunkRange = { first: 0, last: -1 };

  private quality: QualityProfile;
  softLights = false;
  relaxed = false;

  constructor(scene: Scene, quality: QualityProfile) {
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
      cam.left = -26;
      cam.right = 26;
      cam.top = 30;
      cam.bottom = -22;
      cam.near = 1;
      cam.far = 180;
      cam.updateProjectionMatrix();
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.04;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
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
    this.ground = createGroundMaterial(assets.textures.snowNormal, this.quality.sparkle);
    this.terrain = new Terrain(this.track, this.ground);
    this.scenery = new Scenery(this.track, def, this.quality.density);
    this.spawner = new Spawner(this.track, def);
    this.spawner.relaxed = this.relaxed;
    this.root.add(this.terrain.group, this.scenery.group, this.spawner.group);
    if (def.scenery.lift) {
      this.lift = new ChairLift(this.track, def.id === 'forest' ? -1 : 1);
      this.root.add(this.lift.group);
    }
    this.mountains = new Mountains(def.seed + 11, def.id === 'arctic' ? 1.35 : def.id === 'forest' ? 1.1 : 1);
    this.root.add(this.mountains.group);
    this.chunkRange = { first: 0, last: -1 };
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
    for (const m of glowMaterials) {
      const base = (m.userData.baseIntensity as number) ?? 1;
      m.emissiveIntensity = base * (m === glowMaterials[2] || m === glowMaterials[3] ? 1 : a.glow) * (this.softLights ? 0.6 : 1);
    }
    this.lamp.intensity = id === 'night' ? 18 : id === 'sunset' ? 4 : 0;
    this.applyWeather(0);
  }

  /** Météo progressive : la neige et le brouillard évoluent au fil de la descente. */
  applyWeather(progress: number) {
    const w = this.def.weather;
    const a = this.ambiance;
    const snow = lerp(w.snow[0], w.snow[1], progress);
    const fogK = lerp(w.fog[0], w.fog[1], progress);
    const far = Math.min(a.fogFar * fogK, this.quality.viewDistance);
    this.fog.near = a.fogNear * fogK;
    this.fog.far = far;
    const wind = new Vector3(w.wind * 1.4, 0, w.wind * 0.6);
    this.snow.configure(this.quality.snowflakes, snow, wind, a.id === 'night' ? new Color(0xdfe8ff) : new Color(0xffffff), a.id === 'night', this.quality.pixelRatio);

  }

  /** Construit / libère les tronçons autour du joueur. */
  update(dt: number, time: number, s: number, playerPos: Vector3, camPos: Vector3, speed: number) {
    const ahead = Math.min(this.quality.viewDistance, this.fog.far) + 40;
    const first = Math.max(0, Math.floor((s - 50) / CHUNK_LENGTH));
    const last = Math.floor((s + ahead) / CHUNK_LENGTH);
    if (first !== this.chunkRange.first || last !== this.chunkRange.last) {
      this.terrain.update(first * CHUNK_LENGTH, last * CHUNK_LENGTH + 1);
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
    // Le soleil suit le joueur : la shadow map ne couvre que l'utile.
    const L = this.ambiance.sunDir;
    this.sun.position.copy(playerPos).addScaledVector(L, 90);
    this.sun.target.position.copy(playerPos).add(new Vector3(0, 0, -10));
    this.lamp.position.copy(playerPos).add(new Vector3(0, 3.2, -2.5));
    this.sky.update(time, camPos);
    this.mountains.update(camPos);
    this.snow.update(time, camPos);
    this.lift?.update(s, time);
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
    this.ground.dispose();
    this.root.clear();
  }
}
