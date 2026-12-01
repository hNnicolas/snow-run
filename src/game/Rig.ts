import { AnimationAction, AnimationMixer, Bone, Group, LoopOnce, LoopRepeat, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assets, type CharacterName } from '../core/Assets';
import { buildBeanie, buildGoggles, buildSki, buildSkiPole, buildSnowboard, propMaterialNoSnow } from '../world/props';
import { damp } from '../util/math';

export type Discipline = 'ski' | 'board';

/** Échelle des personnages Kenney (0,67 unité) → ≈ 1,6 m. */
export const CHARACTER_SCALE = 2.4;

export interface Pose {
  /** -1..1 : inclinaison dans le virage */
  lean: number;
  /** 0..1 : position recroquevillée (accroupi / schuss) */
  tuck: number;
  crouch: number;
  air: boolean;
  /** vitesse normalisée 0..1 (amplitude des mouvements) */
  speed: number;
  /** rotation de figure en l'air (rad) */
  spin: number;
}

type ClipName = 'idle' | 'jump' | 'fall' | 'crouch' | 'die' | 'emote-yes' | 'sprint' | 'drive' | 'sit' | 'static';

/**
 * Personnage riggé (Kenney Mini Characters, animations glTF) + équipement procédural.
 * Les clips glTF (idle, saut, chute, victoire…) sont joués par AnimationMixer ;
 * une couche procédurale ajoute par-dessus l'inclinaison en virage, la flexion et les bras.
 */
export class Rig {
  readonly root = new Group(); // positionné par le jeu (monde)
  readonly body = new Group(); // inclinaisons visuelles
  readonly model: Object3D;
  readonly mixer: AnimationMixer;
  readonly discipline: Discipline;
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private bones: Record<'root' | 'torso' | 'head' | 'armL' | 'armR' | 'legL' | 'legR', Bone | Object3D>;
  private skis: Object3D[] = [];
  private board: Object3D | null = null;
  private poles: Object3D[] = [];
  private t = 0;
  private rest: { o: Object3D; p: Vector3; q: Quaternion }[] = [];
  private lean = 0;
  private tuck = 0;
  private crouch = 0;
  oneShot: ClipName | null = null;

  constructor(name: CharacterName, discipline: Discipline, beanieColor: number | null = 0xc62828) {
    this.discipline = discipline;
    const asset = assets.character(name);
    this.model = cloneSkinned(asset.scene);
    this.model.scale.setScalar(CHARACTER_SCALE);
    this.model.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    const find = (n: string) => this.model.getObjectByName(n) ?? new Object3D();
    this.bones = {
      root: find('root'),
      torso: find('torso'),
      head: find('head'),
      armL: find('arm-left'),
      armR: find('arm-right'),
      legL: find('leg-left'),
      legR: find('leg-right'),
    };
    for (const bone of Object.values(this.bones)) this.rest.push({ o: bone, p: bone.position.clone(), q: bone.quaternion.clone() });
    this.mixer = new AnimationMixer(this.model);
    for (const clip of asset.clips) this.actions.set(clip.name, this.mixer.clipAction(clip));

    // Le modèle regarde +Z ; on le tourne pour qu'il descende vers -Z (dos à la caméra).
    const facing = new Group();
    facing.add(this.model);
    if (discipline === 'ski') {
      facing.rotation.y = Math.PI;
      for (const sx of [-1, 1]) {
        const ski = new Mesh(buildSki(), propMaterialNoSnow);
        ski.castShadow = true;
        ski.position.set(sx * 0.27, 0.03, 0.05);
        this.skis.push(ski);
        this.body.add(ski);
      }
      for (const arm of [this.bones.armL, this.bones.armR]) {
        const pole = new Mesh(buildSkiPole(), propMaterialNoSnow);
        pole.castShadow = true;
        pole.scale.setScalar(1 / CHARACTER_SCALE);
        pole.position.set(0, -0.13, 0.05);
        pole.rotation.x = 0.5;
        arm.add(pole);
        this.poles.push(pole);
      }
    } else {
      // position de profil (regular : pied gauche devant)
      facing.rotation.y = Math.PI / 2;
      this.board = new Mesh(buildSnowboard(), propMaterialNoSnow);
      this.board.castShadow = true;
      this.board.position.y = 0.03;
      this.body.add(this.board);
    }
    if (beanieColor !== null) {
      const beanie = new Mesh(buildBeanie(beanieColor), propMaterialNoSnow);
      beanie.position.set(0, 0.25, 0.0);
      this.bones.head.add(beanie);
    }
    const goggles = new Mesh(buildGoggles(), propMaterialNoSnow);
    goggles.position.set(0, 0.2, 0.2);
    this.bones.head.add(goggles);
    this.body.add(facing);
    this.root.add(this.body);
    this.play('idle');
  }

  play(name: ClipName, fade = 0.2, once = false) {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset();
    next.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (this.current) next.crossFadeFrom(this.current, fade, false);
    next.play();
    this.current = next;
    this.oneShot = once ? name : null;
  }

  /** Applique les clips puis la couche procédurale. */
  update(dt: number, pose: Pose, reducedMotion: boolean) {
    this.t += dt;
    // Repart de la pose de repos : la couche procédurale ne s'accumule pas d'une image à l'autre.
    for (const r of this.rest) {
      r.o.position.copy(r.p);
      r.o.quaternion.copy(r.q);
    }
    this.mixer.update(dt);
    this.lean = damp(this.lean, pose.lean, 10, dt);
    this.tuck = damp(this.tuck, pose.tuck, 6, dt);
    this.crouch = damp(this.crouch, pose.crouch, 16, dt);
    const b = this.bones;
    const wob = reducedMotion ? 0 : Math.sin(this.t * 9) * 0.03 * pose.speed;
    const flex = Math.max(this.tuck * 0.6, this.crouch);

    if (this.discipline === 'ski') {
      // flexion : le buste s'avance, le corps descend, les bâtons se plaquent sous les bras
      b.torso.rotation.x += 0.25 + flex * 0.55 + wob;
      b.root.position.y -= flex * 0.06;
      b.head.rotation.x -= 0.2 + flex * 0.35;
      const plant = pose.air ? 0.2 : Math.max(0, Math.sin(this.t * 4.5)) * 0.25 * (1 - flex) * pose.speed;
      b.armL.rotation.x += -0.5 - flex * 0.8 + plant;
      b.armR.rotation.x += -0.5 - flex * 0.8 + (pose.air ? 0.2 : Math.max(0, Math.sin(this.t * 4.5 + Math.PI)) * 0.25 * (1 - flex) * pose.speed);
      b.armL.rotation.z += 0.25;
      b.armR.rotation.z -= 0.25;
      // carving : skis parallèles décalés vers l'intérieur du virage
      for (const [i, ski] of this.skis.entries()) {
        ski.rotation.y = -this.lean * 0.12;
        ski.rotation.z = -this.lean * 0.35;
        ski.position.z = 0.05 + (i === 0 ? 1 : -1) * this.lean * 0.12;
        ski.position.y = 0.03 + (pose.air ? 0.02 : 0);
      }
      this.body.rotation.z = -this.lean * 0.38;
      this.body.rotation.y = this.lean * 0.12;
    } else {
      // snowboard : buste ouvert vers l'avant, bras écartés pour l'équilibre
      b.torso.rotation.y += -0.6;
      b.head.rotation.y += -0.75;
      b.torso.rotation.z += flex * 0.35 + wob;
      b.root.position.y -= flex * 0.07;
      b.armL.rotation.z += 0.9 + this.lean * 0.4;
      b.armR.rotation.z -= 0.9 - this.lean * 0.4;
      b.armL.rotation.x += -0.3;
      b.armR.rotation.x += 0.3;
      // carre frontside / backside : la planche bascule et le corps penche
      if (this.board) {
        this.board.rotation.z = -this.lean * 0.3;
        this.board.rotation.y = -this.lean * 0.18;
      }
      this.body.rotation.z = -this.lean * 0.42;
      this.body.rotation.y = this.lean * 0.18;
    }
    // figure en l'air
    this.body.rotation.y += pose.spin;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
