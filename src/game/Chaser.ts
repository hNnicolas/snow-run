import { AnimationMixer, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type AnimationAction } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assets } from '../core/Assets';
import { damp } from '../util/math';
import { curveTree } from '../world/CurvedWorld';
import { LANE_WIDTH, type Track } from '../world/Track';
import type { Player } from './Player';
import { Rig } from './Rig';

/** Teintes d'hiver : le modèle d'origine est gris et métallique, éteint sans reflets. */
const YETI_COLORS: Record<string, number> = {
  Yeti_Main: 0xf1f5fb,
  Yeti_Secondary: 0x6f97c4,
  Eye_White: 0xffffff,
  Eye_Black: 0x101218,
  Yeti_Teeth: 0xfff1d6,
  Tongue: 0xb8435f,
};

/** Yéti animé (Quaternius, CC0), redimensionné à environ 2,4 m. */
function buildYeti() {
  const asset = assets.creature('yeti');
  const model = cloneSkinned(asset.scene);
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[];
    const recolored = mats.map((m) => {
      const c = m.clone();
      if (YETI_COLORS[m.name] !== undefined) c.color.setHex(YETI_COLORS[m.name]);
      c.metalness = 0;
      c.roughness = 0.9;
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? recolored : recolored[0];
  });
  // Hauteur d'origine du modèle : 2,64 (une Box3 sur un mesh skinné fraîchement cloné renvoie une taille nulle).
  model.scale.setScalar(2.4 / 2.64);
  // Face à l'aval, comme le joueur qu'il poursuit.
  model.rotation.y = Math.PI;
  const group = new Group();
  group.add(model);
  const mixer = new AnimationMixer(model);
  const clip = (name: string) => {
    const c = asset.clips.find((a) => a.name.endsWith(`|${name}`));
    return c ? mixer.clipAction(c) : null;
  };
  return { group, mixer, run: clip('Run'), punch: clip('Punch'), idle: clip('Idle') };
}

/**
 * Poursuivant après un choc : moniteur de ski, ou yéti sur Arctic.
 * Créé une seule fois et réutilisé (aucune création pendant une descente).
 */
export class Chaser {
  readonly root = new Group();
  private instructor: Rig;
  private yeti: ReturnType<typeof buildYeti>;
  private yetiAction: AnimationAction | null = null;
  private dist = 40;
  private d = 0;
  private t = 0;
  private arctic = false;
  caught = false;

  constructor() {
    this.instructor = new Rig('character-male-b', 'ski', 0xd32f2f);
    this.instructor.play('idle');
    this.yeti = buildYeti();
    this.root.add(this.instructor.root, this.yeti.group);
    curveTree(this.root);
    this.root.visible = false;
  }

  private playYeti(action: AnimationAction | null, once: boolean) {
    if (!action || action === this.yetiAction) return;
    action.reset();
    action.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    action.clampWhenFinished = once;
    action.play();
    if (this.yetiAction) action.crossFadeFrom(this.yetiAction, 0.15, false);
    this.yetiAction = action;
  }

  setCourse(arctic: boolean) {
    this.arctic = arctic;
    this.reset();
  }

  reset() {
    this.dist = 40;
    this.caught = false;
    this.root.visible = false;
  }

  /** active : le joueur vacille ; le poursuivant se rapproche. */
  update(dt: number, track: Track, p: Player, active: boolean, reducedMotion: boolean) {
    this.t += dt;
    const target = this.caught ? 0.9 : active ? 2.1 : 40;
    this.dist = damp(this.dist, target, active || this.caught ? 2.2 : 0.8, dt);
    if (this.dist > 30) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    // Légèrement sur le côté pour ne pas masquer le joueur.
    const side = (p.d > 0 ? -1 : 1) * (this.arctic ? 1.8 : 1.3);
    this.d = damp(this.d, this.caught ? p.d : p.d + side, 4, dt);
    const s = p.s - this.dist;
    track.toWorld(s, Math.max(-LANE_WIDTH * 1.2, Math.min(LANE_WIDTH * 1.2, this.d)), this.root.position);
    const yaw = -Math.atan(track.dcx(s));
    this.instructor.root.visible = !this.arctic;
    this.yeti.group.visible = this.arctic;
    this.root.rotation.set(0, yaw, 0);
    if (this.arctic) {
      // Il court derrière le joueur, puis frappe quand il l'attrape.
      this.playYeti(this.caught ? this.yeti.punch : this.yeti.run, this.caught);
      this.yeti.mixer.update(dt);
    } else {
      this.instructor.update(dt, { lean: Math.sin(this.t * 2) * 0.4, tuck: 0.6, crouch: 0, air: false, speed: 0.8, spin: 0 }, reducedMotion);
    }
  }
}
