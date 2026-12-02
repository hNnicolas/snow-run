import { AnimationMixer, ConeGeometry, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, Vector3, type AnimationAction, type Bone, type Object3D } from 'three';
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

/** Aka-oni : peau rouge, pagne jaune tigré, kanabō de fer sombre. */
const ONI_COLORS: Record<string, number> = {
  BlueDemon_Main: 0xc4302b,
  BlueDemon_Secondary: 0xf2b705,
  Wood: 0x2c2a2e,
  Straps: 0x1c1b20,
  Eye_White: 0xfff4d0,
  Eye_Black: 0x101218,
};

type CreatureName = 'yeti' | 'oni';

/** Monstre animé (Quaternius, CC0), recoloré et mis à l'échelle. */
function buildCreature(name: CreatureName, colors: Record<string, number>, height: number, modelHeight: number) {
  const asset = assets.creature(name);
  const model = cloneSkinned(asset.scene);
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[];
    const recolored = mats.map((m) => {
      const c = m.clone();
      if (colors[m.name] !== undefined) c.color.setHex(colors[m.name]);
      c.metalness = m.name === 'Wood' && name === 'oni' ? 0.5 : 0;
      c.roughness = 0.85;
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? recolored : recolored[0];
  });
  // Hauteur mesurée hors ligne (une Box3 sur un mesh skinné fraîchement cloné renvoie une taille nulle).
  model.scale.setScalar(height / modelHeight);
  if (name === 'oni') {
    // Deux cornes d'ivoire sur le crâne, accrochées à l'os de la tête.
    let head: Object3D | null = null;
    model.traverse((o) => {
      if (!head && (o as Bone).isBone && /head/i.test(o.name)) head = o;
    });
    model.updateMatrixWorld(true);
    if (head) {
      const horn = new MeshStandardMaterial({ color: 0xf3e6c8, roughness: 0.6 });
      const k = 1 / (head as Object3D).getWorldScale(new Vector3()).y;
      for (const sx of [-1, 1]) {
        const cone = new Mesh(new ConeGeometry(0.09, 0.38, 8), horn);
        cone.scale.setScalar(k);
        cone.position.set(sx * 0.17 * k, 0.78 * k, 0.05 * k);
        cone.rotation.z = -sx * 0.35;
        cone.castShadow = true;
        (head as Object3D).add(cone);
      }
    }
  }
  // Face à l'aval, comme le joueur qu'il poursuit.
  model.rotation.y = Math.PI;
  const group = new Group();
  group.add(model);
  const mixer = new AnimationMixer(model);
  const clip = (n: string) => {
    const c = asset.clips.find((a) => a.name.endsWith(`|${n}`));
    return c ? mixer.clipAction(c) : null;
  };
  // L'oni frappe avec son kanabō, le yéti avec le poing.
  return { group, mixer, run: clip('Run'), punch: clip(name === 'oni' ? 'Weapon' : 'Punch') ?? clip('Punch'), idle: clip('Idle') };
}

type Creature = ReturnType<typeof buildCreature>;

/**
 * Poursuivant après un choc : moniteur de ski, ou yéti sur Arctic.
 * Créé une seule fois et réutilisé (aucune création pendant une descente).
 */
export class Chaser {
  readonly root = new Group();
  private instructor: Rig;
  private creatures: Partial<Record<CreatureName, Creature>> = {};
  private creature: Creature | null = null;
  private action: AnimationAction | null = null;
  private dist = 40;
  private d = 0;
  private t = 0;
  caught = false;

  constructor() {
    this.instructor = new Rig('character-male-b', 'ski', 0xd32f2f);
    this.instructor.play('idle');
    this.root.add(this.instructor.root);
    curveTree(this.root);
    this.root.visible = false;
  }

  private play(action: AnimationAction | null, once: boolean) {
    if (!action || action === this.action) return;
    action.reset();
    action.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    action.clampWhenFinished = once;
    action.play();
    if (this.action) action.crossFadeFrom(this.action, 0.15, false);
    this.action = action;
  }

  /** Yéti sur Arctic, oni sur la carte Japon (modèle chargé avec elle), moniteur ailleurs. */
  setCourse(course: string) {
    const name: CreatureName | null = course === 'arctic' ? 'yeti' : course === 'japan' ? 'oni' : null;
    for (const c of Object.values(this.creatures)) c.group.visible = false;
    this.creature = null;
    this.action = null;
    if (name) {
      let c = this.creatures[name];
      if (!c) {
        c = name === 'yeti' ? buildCreature('yeti', YETI_COLORS, 2.4, 2.64) : buildCreature('oni', ONI_COLORS, 2.6, 2.83);
        curveTree(c.group);
        this.creatures[name] = c;
        this.root.add(c.group);
      }
      this.creature = c;
    }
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
    const monster = this.creature;
    // Légèrement sur le côté pour ne pas masquer le joueur.
    const side = (p.d > 0 ? -1 : 1) * (monster ? 1.8 : 1.3);
    this.d = damp(this.d, this.caught ? p.d : p.d + side, 4, dt);
    const s = p.s - this.dist;
    track.toWorld(s, Math.max(-LANE_WIDTH * 1.2, Math.min(LANE_WIDTH * 1.2, this.d)), this.root.position);
    const yaw = -Math.atan(track.dcx(s));
    this.instructor.root.visible = !monster;
    if (monster) monster.group.visible = true;
    this.root.rotation.set(0, yaw, 0);
    if (monster) {
      // Il court derrière le joueur, puis frappe quand il l'attrape.
      this.play(this.caught ? monster.punch : monster.run, this.caught);
      monster.mixer.update(dt);
    } else {
      this.instructor.update(dt, { lean: Math.sin(this.t * 2) * 0.4, tuck: 0.6, crouch: 0, air: false, speed: 0.8, spin: 0 }, reducedMotion);
    }
  }
}
