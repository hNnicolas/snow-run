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
const left = new Vector3();
const up = new Vector3(0, 1, 0);
const fwd = new Vector3();
const toChar = new Matrix4();

/**
 * Hidden copy of an animated instructor: each frame it gives the direction of every body
 * segment in the character frame (+x left, +y up, +z forward), ready to aim another skeleton.
 */
export class PoseSource {
  private model: Object3D;
  private mixer: AnimationMixer;
  private joints = new Map<string, Bone>();
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  readonly dirs = new Map<Segment, Vector3>(SEGMENTS.map((s) => [s, new Vector3()]));

  /** `turn`: the source's L/R bones face backwards in its file (half-turn of the frame). */
  constructor(asset: CharacterAsset, clip: string, private turn = false) {
    this.model = cloneSkinned(asset.scene);
    this.model.traverse((o) => {
      if ((o as Bone).isBone && !/_end_/.test(o.name)) this.joints.set(key(o.name), o as Bone);
    });
    this.mixer = new AnimationMixer(this.model);
    for (const c of asset.clips) this.actions.set(c.name, this.mixer.clipAction(c));
    this.play(clip);
    this.calibrate();
  }

  get ready() {
    return SEGMENTS.every((s) => JOINTS[s].every((j) => this.joints.has(j)));
  }

  play(clip: string, fade = 0.25) {
    const next = this.actions.get(clip);
    if (!next || next === this.current) return;
    next.reset().play();
    if (this.current) next.crossFadeFrom(this.current, fade, false);
    this.current = next;
  }

  /** Character frame from the hip joints, averaged over the clip: the instructor's own facing. */
  private calibrate() {
    const clip = this.current?.getClip();
    const n = 12;
    left.set(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.mixer.setTime(((clip?.duration ?? 1) * i) / n);
      this.model.updateMatrixWorld(true);
      this.pos('thighL', a);
      this.pos('thighR', b);
      left.add(a.sub(b));
    }
    left.y = 0;
    left.normalize();
    if (this.turn) left.negate();
    fwd.crossVectors(left, up).normalize();
    toChar.makeBasis(left, up, fwd).invert();
    this.mixer.setTime(0);
  }

  private pos(joint: string, out: Vector3) {
    return this.joints.get(joint)?.getWorldPosition(out) ?? out.set(0, 0, 0);
  }

  update(dt: number) {
    this.mixer.update(dt);
    this.model.updateMatrixWorld(true);
    for (const s of SEGMENTS) {
      const [from, to] = JOINTS[s];
      this.dirs.get(s)!.subVectors(this.pos(to, b), this.pos(from, a)).transformDirection(toChar);
    }
  }

  set timeScale(v: number) {
    this.mixer.timeScale = v;
  }
}
