import { AnimationMixer, Matrix4, Vector3, type AnimationAction, type Bone, type Object3D } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterAsset } from '../core/Assets';

/** Body segments copied from an instructor: target bone is aimed from its joint to the next one. */
export type Segment = 'abdomen' | 'chest' | 'thighL' | 'shinL' | 'thighR' | 'shinR' | 'armL' | 'forearmL' | 'armR' | 'forearmR';

/** Instructor joints (Rigify names, `DEF-` prefix and numeric suffix stripped). */
const JOINTS: Record<Segment, [string, string]> = {
  abdomen: ['spine001', 'spine003'],
  chest: ['spine003', 'spine006'],
  thighL: ['thighL', 'shinL'],
  shinL: ['shinL', 'footL'],
  thighR: ['thighR', 'shinR'],
  shinR: ['shinR', 'footR'],
  armL: ['upper_armL', 'forearmL'],
  forearmL: ['forearmL', 'handL'],
  armR: ['upper_armR', 'forearmR'],
  forearmR: ['forearmR', 'handR'],
};

export const SEGMENTS = Object.keys(JOINTS) as Segment[];

const key = (name: string) => name.replace(/^DEF-/, '').replace(/_\d+$/, '');
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const up = new Vector3(0, 1, 0);

/**
 * Hidden copy of an animated instructor, driven by the rider's lean instead of looping: it gives
 * the direction of every body segment in the character frame (+x left, +y up, +z forward).
 *
 * - One carving cycle (ski): scrubbed between its full right turn and its full left turn.
 * - Idle + turn clips (snowboard): blended by weight, turn depth picked by the lean.
 */
export class PoseSource {
  private model: Object3D;
  private mixer: AnimationMixer;
  private joints = new Map<string, Bone>();
  private actions = new Map<string, AnimationAction>();
  private toChar = new Matrix4();
  private cycle: { action: AnimationAction; right: number; span: number } | null = null;
  private idleTime = 0;
  readonly dirs = new Map<Segment, Vector3>(SEGMENTS.map((s) => [s, new Vector3()]));

  constructor(asset: CharacterAsset, clip: string) {
    this.model = cloneSkinned(asset.scene);
    this.model.traverse((o) => {
      if ((o as Bone).isBone && !/_end_/.test(o.name)) this.joints.set(key(o.name), o as Bone);
    });
    this.mixer = new AnimationMixer(this.model);
    for (const cl of asset.clips) {
      const act = this.mixer.clipAction(cl);
      act.play();
      act.setEffectiveWeight(0);
      this.actions.set(cl.name, act);
    }
    const main = this.actions.get(clip);
    main?.setEffectiveWeight(1);
    this.calibrate(main);
  }

  get ready() {
    return SEGMENTS.every((s) => JOINTS[s].every((j) => this.joints.has(j)));
  }

  private pos(joint: string, out: Vector3) {
    return this.joints.get(joint)?.getWorldPosition(out) ?? out.set(0, 0, 0);
  }

  private seek(t: number) {
    for (const act of this.actions.values()) act.time = t;
    this.mixer.update(0);
    this.model.updateMatrixWorld(true);
  }

  /**
   * Facing from the hip joints, averaged over the clip. A lone carving clip also gets its full
   * turns: hips furthest left / right of the feet.
   */
  private calibrate(main?: AnimationAction) {
    const dur = main?.getClip().duration ?? 1;
    const n = 48;
    const left = new Vector3();
    const samples: { t: number; hips: Vector3; feet: Vector3 }[] = [];
    for (let i = 0; i < n; i++) {
      const t = (dur * i) / n;
      this.seek(t);
      this.pos('thighL', a);
      this.pos('thighR', b);
      left.add(c.subVectors(a, b));
      const hips = a.clone().add(b).multiplyScalar(0.5);
      const feet = this.pos('footL', a).clone().add(this.pos('footR', b)).multiplyScalar(0.5);
      samples.push({ t, hips, feet });
    }
    left.y = 0;
    left.normalize();
    const fwd = new Vector3().crossVectors(left, up).normalize();
    this.toChar.makeBasis(left, up, fwd).invert();
    const turnClips = [...this.actions.keys()].some((k) => /turn/i.test(k));
    if (main && !turnClips) {
      // Hips offset over the feet: > 0 leaning into a left turn.
      const lat = samples.map((s) => s.hips.clone().sub(s.feet).dot(left));
      const iL = lat.indexOf(Math.max(...lat));
      const iR = lat.indexOf(Math.min(...lat));
      const right = samples[iR].t;
      this.cycle = { action: main, right, span: (samples[iL].t - right + dur) % dur };
    }
    this.seek(0);
  }

  /** `lean` -1 (right turn) .. 1 (left turn); `motion` 0 holds a still, neutral body. */
  drive(lean: number, motion: number, dt: number) {
    const l = Math.max(-1, Math.min(1, lean)) * motion;
    if (this.cycle) {
      const { action, right, span } = this.cycle;
      action.time = (right + span * ((l + 1) / 2)) % action.getClip().duration;
    } else {
      const idle = this.actions.get('Idle');
      const turn = this.actions.get(l >= 0 ? 'Turn_Left' : 'Turn_Right');
      const k = Math.min(1, Math.abs(l) * 1.4);
      this.idleTime += dt * motion * 0.8;
      for (const act of this.actions.values()) act.setEffectiveWeight(0);
      if (idle) {
        idle.time = this.idleTime % idle.getClip().duration;
        idle.setEffectiveWeight(1 - k);
      }
      if (turn) {
        // Turn clips peak mid-way: the lean picks how deep into the turn.
        turn.time = turn.getClip().duration * 0.5 * k;
        turn.setEffectiveWeight(k);
      }
    }
    this.mixer.update(0);
    this.model.updateMatrixWorld(true);
    for (const s of SEGMENTS) {
      const [from, to] = JOINTS[s];
      this.dirs.get(s)!.subVectors(this.pos(to, b), this.pos(from, a)).transformDirection(this.toChar);
    }
  }
}
