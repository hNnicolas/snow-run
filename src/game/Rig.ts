import {
  AnimationAction,
  AnimationMixer,
  Bone,
  Box3,
  Euler,
  Group,
  LinearFilter,
  LoopOnce,
  LoopRepeat,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SkinnedMesh,
  Quaternion,
  Vector3,
  Raycaster,
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { inject } from "../shaders/inject";
import heroVertPars from "../shaders/vertex/hero.pars.glsl?raw";
import heroVert from "../shaders/vertex/hero.glsl?raw";
import heroFragPars from "../shaders/fragment/hero.pars.glsl?raw";
import heroFabric from "../shaders/fragment/hero-fabric.glsl?raw";
import heroRim from "../shaders/fragment/hero-rim.glsl?raw";
import heroQuilt from "../shaders/fragment/hero-quilt.glsl?raw";
import heroSnowPars from "../shaders/fragment/hero-snow.pars.glsl?raw";
import heroSnow from "../shaders/fragment/hero-snow.glsl?raw";
import { assets, type CharacterName } from "../core/Assets";
import { freeGpu } from "../util/dispose";
import { clamp, damp } from "../util/math";
import { curveTree } from "../world/CurvedWorld";
import { PoseSource, SEGMENTS, type Segment } from "./PoseSource";
import { KENNEY, type BoneKey, type ClipName, type RiderStyle, type RigProfile, type SuitColors } from "./Riders";
import type { CharacterAsset } from "../core/Assets";
import { defaultGear, gearItem, type GearItem } from "./Gear";
import { softenFace } from "./Kawaii";
import { tailorSuit, type SuitFit } from "./Fit";
import { boardModel, boneBox, flatten, gogglesModel, hairPiece, hatModel, skiModel, vestModel } from "./GearModels";

export interface Outfit {
  board?: GearItem;
  goggles?: GearItem;
  hat?: GearItem;
  skis?: GearItem;
  suit?: GearItem | null;
}

export interface RiderModel {
  asset: CharacterAsset;
  profile: RigProfile;
  /** Rider's own ski suit (CC rigs). */
  suit?: SuitColors;
  style?: RiderStyle;
  /** Softer, rounder face (0..1). */
  face?: number;
  /** Tailored suit. */
  fit?: SuitFit;
  shell?: boolean;
}

const BOOTS = 0x24272e;
const SUIT = { jacket: "suit-jacket", accent: "suit-accent", pants: "suit-pants", gloves: "suit-gloves" } as const;

const heights = new WeakMap<CharacterAsset, number>();

/** Measure on a clone with a computed skeleton: a skinned Box3 otherwise uses bind space. */
function naturalHeight(asset: CharacterAsset, model: Object3D) {
  const known = heights.get(asset);
  if (known !== undefined) return known;
  model.updateMatrixWorld(true);
  model.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && (o as SkinnedMesh).skeleton.update());
  const h = new Box3().setFromObject(model, true).getSize(new Vector3()).y || 1;
  heights.set(asset, h);
  return h;
}

const tmpQ = new Quaternion();
const tmpQ2 = new Quaternion();
const tmpE = new Euler();
const tmpV = new Vector3();
const tmpQ3 = new Quaternion();
const tmpQ4 = new Quaternion();
const tmpS = new Vector3();
const tmpDir = new Vector3();
const DOWN = new Vector3(0, -1, 0);
const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpH = new Vector3();
const tmpK = new Vector3();
const tmpF = new Vector3();
const tmpT = new Vector3();
const tmpN = new Vector3();
const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

export type Discipline = "ski" | "board";

export const CHARACTER_SCALE = 2.4;

export interface Pose {
  lean: number;
  tuck: number;
  crouch: number;
  air: boolean;
  speed: number;
  spin: number;
  /** Backflip angle (rad). */
  flip?: number;
  /** Grab 0..1: hand reaches for the board or skis. */
  grab?: number;
  /** Ground push from bumps, -1..1. */
  load?: number;
  /** 1 while actually riding down; 0 standing still or carried by the sleigh. */
  motion?: number;
  /** Balance still shaken after a hit, 1 .. 0. */
  stagger?: number;
}

/** Critically-ish damped spring: slight overshoot reads as a body, not a tween. */
class Spring {
  x = 0;
  v = 0;
  step(target: number, omega: number, zeta: number, dt: number) {
    const n = Math.max(1, Math.ceil(Math.min(dt, 0.5) / 0.016));
    const h = Math.min(dt, 0.5) / n;
    for (let i = 0; i < n; i++) {
      this.v += (omega * omega * (target - this.x) - 2 * zeta * omega * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/** Flip pivot height: the rider turns around the waist, not the feet. */
const FLIP_PIVOT = 0.85;

/**
 * The player's look: woven fabric, rim light, and avalanche snow caked on the suit. Built per rig
 * (after the suit colours) so each rider has its own snow level.
 */
function heroMaterial(src: MeshStandardMaterial, snow: { value: number }, snowScale: { value: number }, quilt?: { axis: Vector3; scale: number }) {
  const mat = src.clone();
  if (mat.map) {
    mat.map = mat.map.clone();
    mat.map.generateMipmaps = false;
    mat.map.minFilter = LinearFilter;
    mat.map.anisotropy = 4;
    mat.map.needsUpdate = true;
  }
  // Nylon shell: padded baffles catch the light.
  mat.roughness = quilt ? 0.42 : Math.max(mat.roughness, 0.6);
  mat.metalness = 0;
  if (quilt) mat.defines = { ...mat.defines, RIDER_QUILT: "" };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRiderSnow = snow;
    shader.uniforms.uRiderSnowScale = snowScale;
    if (quilt) {
      shader.uniforms.uQuiltAxis = { value: quilt.axis };
      shader.uniforms.uQuiltScale = { value: quilt.scale };
    }
    shader.vertexShader = inject(inject(shader.vertexShader, "common", heroVertPars), "begin_vertex", heroVert);
    let f = inject(shader.fragmentShader, "common", `${heroFragPars}\n${heroSnowPars}`);
    f = inject(f, "map_fragment", heroFabric);
    f = inject(f, "normal_fragment_maps", heroSnow);
    f = inject(f, "normal_fragment_maps", heroQuilt);
    shader.fragmentShader = inject(f, "emissivemap_fragment", heroRim);
  };
  mat.customProgramCacheKey = () => (quilt ? "hero-quilt" : "hero");
  return mat;
}

/**
 * World height per bind-space unit, at rest: quantized skinned positions carry their scale in the
 * bind matrices, not the node. Row y of bindMatrix⁻¹ · bone · boneInverse · bindMatrix.
 */
function bindUp(mesh: SkinnedMesh) {
  // The bone carrying most of the mesh: refitted garments have unrelated bones at rest.
  const idx = mesh.geometry.getAttribute("skinIndex");
  const wt = mesh.geometry.getAttribute("skinWeight");
  const sum = new Float32Array(mesh.skeleton.bones.length);
  for (let i = 0; i < idx.count; i += 7) for (let c = 0; c < 4; c++) sum[idx.getComponent(i, c)] += wt.getComponent(i, c);
  const b = sum.indexOf(Math.max(...sum));
  const m = new Matrix4()
    .copy(mesh.matrixWorld)
    .multiply(mesh.bindMatrixInverse)
    .multiply(mesh.skeleton.bones[b].matrixWorld)
    .multiply(mesh.skeleton.boneInverses[b])
    .multiply(mesh.bindMatrix);
  const e = m.elements;
  const axis = new Vector3(e[1], e[5], e[9]);
  const scale = axis.length();
  return { axis: axis.divideScalar(scale), scale };
}

function skiPole() {
  const g = new Group();
  for (const p of assets.proto("ski-pole").parts) {
    const mesh = new Mesh(p.geometry, p.material);
    mesh.castShadow = true;
    g.add(mesh);
  }
  const size = assets.proto("ski-pole").size;
  const k = 1.15 / size.y;
  g.children.forEach((m) => {
    m.scale.setScalar(k);
    m.position.y = -(size.y - 0.14) * k;
  });
  const pole = new Group();
  pole.add(flatten(g));
  return pole;
}

function withColor(item: GearItem, color: number | null, tint = false): GearItem {
  if (color === null) return item;
  return { ...item, color, ...(tint ? { tint: { material: color } } : {}) };
}

export class Rig {
  readonly root = new Group();
  readonly body = new Group();
  readonly model: Object3D;
  readonly mixer: AnimationMixer;
  readonly discipline: Discipline;
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private bones: Record<BoneKey, Bone | Object3D>;
  private profile: RigProfile;
  private skis: Object3D[] = [];
  private board: Object3D | null = null;
  /** Height of the ski / board top surface under the bindings, in body space. */
  private deck = 0.03;
  /** Binding centre relative to the ski origin, along the ski: the boot goes there. */
  private bindZ = -0.05;
  private poles: Object3D[] = [];
  private t = 0;
  private base: { o: Object3D; p: Vector3; q: Quaternion }[] = [];
  private lean = 0;
  private tuck = 0;
  private crouch = 0;
  private grab = 0;
  private leanS = new Spring();
  private comp = new Spring();
  /** Lost balance: upper-body roll and pitch, arms thrown out, knees giving. */
  private stagR = new Spring();
  private stagP = new Spring();
  private stagA = new Spring();
  private stagK = new Spring();
  private nextCatch = 0;
  private shaken = [0, 0, 0, 0];
  private snow = { value: 0 };
  private snowScale = { value: 1 };
  private chest: Object3D | null = null;
  private airT = 0;
  private wasAir = false;
  /** Instructor whose posture the rider copies (CC rigs), once its model is loaded. */
  private source: PoseSource | null = null;
  private aimed: Partial<Record<Segment, [Object3D, Object3D]>> = {};
  private feet: Object3D[] = [];
  /** Ankle bone height above the sole. */
  private sole = 0;
  private style: RiderStyle | null = null;
  /** The rider's own clock, for the personal rhythm. */
  private clock = 0;
  oneShot: ClipName | null = null;

  constructor(
    name: CharacterName | RiderModel,
    discipline: Discipline,
    beanieColor: number | null = 0xc62828,
    hero = false,
    gearColor: number | null = null,
    outfit: Outfit = {},
  ) {
    this.discipline = discipline;
    const { asset, profile, suit, style, face, fit, shell } = typeof name === "string" ? { asset: assets.character(name), profile: KENNEY, suit: undefined, style: undefined, face: undefined, fit: undefined, shell: undefined } : name;
    this.profile = profile;
    this.style = style ?? null;
    this.model = cloneSkinned(asset.scene);
    if (profile.kind === "kenney") this.model.scale.setScalar(CHARACTER_SCALE);
    else this.model.scale.setScalar(profile.height / naturalHeight(asset, this.model));
    if (fit) tailorSuit(this.model, profile.bones.torso, fit);
    if (face && profile.eyes) {
      softenFace(this.model, profile.eyes, profile.bones.head, { strength: face });
      // Slightly bigger head: the rounder, younger proportions of the kawaii look.
      this.model.getObjectByName(profile.bones.head)?.scale.multiplyScalar(1 + 0.06 * face);
    }
    this.model.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    const find = (n: string) => (n ? this.model.getObjectByName(n) : null) ?? new Object3D();
    const b = profile.bones;
    this.bones = {
      root: find(b.root),
      torso: find(b.torso),
      head: find(b.head),
      armL: find(b.armL),
      armR: find(b.armR),
      legL: find(b.legL),
      legR: find(b.legR),
      handL: find(b.handL),
      handR: find(b.handR),
      kneeL: find(b.kneeL),
      kneeR: find(b.kneeR),
    };
    for (const bone of new Set(Object.values(this.bones)))
      this.base.push({
        o: bone,
        p: bone.position.clone(),
        q: bone.quaternion.clone(),
      });
    this.mixer = new AnimationMixer(this.model);
    for (const clip of asset.clips)
      this.actions.set(clip.name, this.mixer.clipAction(clip));

    const facing = new Group();
    facing.add(this.model);
    if (discipline === "ski") {
      facing.rotation.y = Math.PI;
      for (const sx of [-1, 1]) {
        const ski = skiModel(outfit.skis ?? withColor(defaultGear('skis'), gearColor), 1.9);
        ski.castShadow = true;
        ski.position.set(sx * 0.27, 0.03, 0.05);
        this.skis.push(ski);
        this.body.add(ski);
      }
      if (profile.kind === "kenney")
        for (const arm of [this.bones.armL, this.bones.armR]) {
          const pole = skiPole();
          pole.scale.setScalar(1 / CHARACTER_SCALE);
          pole.position.set(0, -0.13, 0.03);
          arm.add(pole);
          this.poles.push(pole);
        }
      else {
        // Non-Kenney rigs: pole held in hand, oriented in world space every frame.
        this.model.updateMatrixWorld(true);
        for (const hand of [this.bones.handL, this.bones.handR]) {
          const pole = skiPole();
          // Low hands (stocky characters): shorter pole, else it digs into the snow.
          pole.scale.setScalar(0.65 / hand.getWorldScale(tmpV).x);
          hand.add(pole);
          this.poles.push(pole);
        }
      }
    } else {
      facing.rotation.y = Math.PI / 2;
      this.board = boardModel(outfit.board ?? withColor(defaultGear('board'), gearColor), 1.5);
      this.board.castShadow = true;
      this.board.position.y = 0.03;
      this.body.add(this.board);
    }
    const hatItem = outfit.hat?.model ? (assets.hasGear(outfit.hat.model) ? outfit.hat : null) : profile.hats && beanieColor !== null ? withColor(gearItem('beanie-red')!, beanieColor, true) : null;
    // CC heads: the skull alone, the hat swallowing the hair's volume.
    const skull = profile.kind === "cc" ? (m: SkinnedMesh) => (m.material as MeshStandardMaterial).name === "skin" : undefined;
    const hatHead = hatItem ? boneBox(this.model, this.bones.head, 0.1, 0.95, skull) : null;
    if (hatHead && hatItem) {
      const size = hatHead.getSize(new Vector3());
      const piece = hairPiece(hatItem);
      // Worn over the hair: as wide as the hairdo, not the skull.
      const hairdo = piece && skull ? boneBox(this.model, this.bones.head, 0.1, 0.95)?.getSize(new Vector3()).x : undefined;
      const hat = hatModel(hatItem, hairdo ? hairdo * 1.08 : Math.max(size.x, size.z) * (skull ? 1.36 : 1.15));
      hat.position.set((hatHead.min.x + hatHead.max.x) / 2, hatHead.max.y - size.y * 0.3, (hatHead.min.z + hatHead.max.z) / 2);
      // Rim on the forehead, just above the brows.
      const eyeL = skull && profile.eyes && this.model.getObjectByName(profile.eyes[0]);
      const eyeR = skull && profile.eyes && this.model.getObjectByName(profile.eyes[1]);
      if (eyeL && eyeR) {
        this.model.updateMatrixWorld(true);
        const l = this.model.worldToLocal(eyeL.getWorldPosition(new Vector3()));
        const r = this.model.worldToLocal(eyeR.getWorldPosition(new Vector3()));
        const span = l.distanceTo(r);
        hat.position.y = (l.y + r.y) / 2 + span * (0.85 + (piece?.lift ?? 0));
        hat.position.z -= span * (0.3 + (piece?.back ?? 0));
        // Hair tucked under the hat: it would poke through the crown.
        if (!piece)
          this.model.traverse((o) => {
            if ((o as Mesh).isMesh && ((o as Mesh).material as MeshStandardMaterial).name === "hair") o.visible = false;
          });
      }
      this.model.add(hat);
      this.bones.head.attach(hat);
    }
    const eyes = profile.eyes?.map((n) => this.model.getObjectByName(n));
    if (outfit.goggles && eyes?.[0] && eyes[1]) {
      // Over the eyes, resting on the nose bridge.
      this.model.updateMatrixWorld(true);
      const l = this.model.worldToLocal(eyes[0].getWorldPosition(new Vector3()));
      const r = this.model.worldToLocal(eyes[1].getWorldPosition(new Vector3()));
      const span = l.distanceTo(r);
      const g = gogglesModel(outfit.goggles, span * 2.6);
      const depth = new Box3().setFromObject(g).getSize(tmpV).z;
      const c = l.add(r).multiplyScalar(0.5);
      g.position.set(c.x, c.y + span * 0.3, c.z + span * 0.6 - depth / 2);
      this.model.add(g);
      this.bones.head.attach(g);
    } else if (outfit.goggles) {
      // Tight percentiles: ear flaps, hair and antlers must not widen the goggles.
      const head = boneBox(this.model, this.bones.head, 0.15, 0.85);
      if (head) {
        const size = head.getSize(new Vector3());
        const g = gogglesModel(outfit.goggles, size.x * (profile.hats ? 1.25 : 1.05));
        g.position.set((head.min.x + head.max.x) / 2, head.min.y + size.y * (profile.hats ? 0.42 : 0.4), (head.min.z + head.max.z) / 2 + size.z * 0.04);
        this.model.add(g);
        this.bones.head.attach(g);
      }
    }
    if (suit) this.dressSuit(outfit.suit ? { ...suit, jacket: outfit.suit.color, accent: outfit.suit.accent ?? suit.accent } : suit);
    else if (outfit.suit) {
      const torso = boneBox(this.model, this.bones.torso);
      if (torso) {
        const size = torso.getSize(new Vector3());
        const loose = profile.hats ? 1.12 : 1;
        const v = vestModel(outfit.suit, new Vector3(size.x * 1.14 * loose, size.y * 0.95, size.z * 1.22 * loose));
        v.position.copy(torso.getCenter(new Vector3()));
        this.model.add(v);
        this.bones.torso.attach(v);
      }
    }

    if (hero) {
      // Snow patches sized in metres on the body, whatever the model's own units.
      this.snowScale.value = this.model.scale.x;
      this.root.updateMatrixWorld(true);
      this.model.traverse((o) => {
        const mesh = o as Mesh;
        const mat = mesh.material as MeshStandardMaterial;
        if (!mesh.isMesh || !mat.isMeshStandardMaterial) return;
        // Baffles run across the body: world up in the mesh's own space, metres per unit.
        const padded = !shell && (mat.name === SUIT.jacket || mat.name === SUIT.accent);
        const frame = (mesh as SkinnedMesh).isSkinnedMesh ? bindUp(mesh as SkinnedMesh) : null;
        // Snow patches in metres: quantized skinned meshes need their own bind scale.
        const snowScale = frame ? { value: frame.scale } : this.snowScale;
        mesh.material = heroMaterial(mat, this.snow, snowScale, padded && frame ? frame : undefined);
      });
    }
    this.body.add(facing);
    this.root.add(this.body);
    this.deck = this.deckHeight();
    curveTree(this.root);
    if (profile.segments) this.bindTargets(profile);
    this.play("idle");
  }

  private bindTargets(profile: RigProfile) {
    const get = (n: string) => this.model.getObjectByName(n);
    this.chest = (profile.chest && get(profile.chest)) || null;
    for (const s of SEGMENTS) {
      const [from, to] = profile.segments![s].map(get);
      if (from && to) this.aimed[s] = [from, to];
    }
    this.feet = (profile.feet ?? []).map(get).filter((o): o is Object3D => !!o);
    // Ankle bones: the soles sit this far below them.
    this.root.updateMatrixWorld(true);
    this.model.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && (o as SkinnedMesh).skeleton.update());
    const floor = new Box3().setFromObject(this.model, true).min.y;
    this.sole = this.feet.length ? Math.max(0, Math.min(...this.feet.map((f) => this.body.worldToLocal(f.getWorldPosition(tmpV)).y)) - this.body.worldToLocal(tmpA.set(0, floor, 0)).y) : 0;
  }

  /** Lazily attached once the instructors have loaded in the background. */
  private poseSource() {
    if (this.source || !this.profile.segments) return this.source;
    const name = this.discipline === "ski" ? "ski-instructor" : "snowboarder";
    if (!assets.hasCreature(name)) return null;
    const src = new PoseSource(assets.creature(name), this.discipline === "ski" ? "Scene" : "Idle");
    this.source = src.ready ? src : null;
    return this.source;
  }

  /** Aims a bone so the segment to its child points along `dir` (character frame). */
  private aim(bone: Object3D, child: Object3D, dir: Vector3) {
    if (!bone.parent) return;
    bone.updateMatrixWorld(true);
    const from = bone.getWorldPosition(tmpV);
    const cur = child.getWorldPosition(tmpS).sub(from).normalize();
    const want = tmpDir.copy(dir).applyQuaternion(this.model.getWorldQuaternion(tmpQ4)).normalize();
    const delta = tmpQ.setFromUnitVectors(cur, want);
    const P = bone.parent.getWorldQuaternion(tmpQ3);
    delta.premultiply(tmpQ2.copy(P).invert()).multiply(P);
    bone.quaternion.premultiply(delta);
    bone.updateMatrixWorld(true);
  }

  /**
   * Instructor posture copied segment by segment, then the feet planted on the skis / board.
   * Lean, absorption and look-ahead are layered on top.
   */
  private poseRetarget(src: PoseSource, pose: Pose, dt: number) {
    const b = this.bones;
    const ski = this.discipline === "ski";
    const lean = this.lean;
    const motion = pose.motion ?? (pose.speed > 0.05 ? 1 : 0);
    src.drive(lean, motion, dt);
    for (const s of SEGMENTS) {
      const pair = this.aimed[s];
      if (pair) this.aim(pair[0], pair[1], src.dirs.get(s)!);
    }
    // Duck (down arrow), speed tuck and landing absorption: knees and hips go down, chest forward.
    const flex = Math.max(this.crouch, this.tuck * 0.5);
    const absorb = clamp(this.comp.x, -0.1, 0.6);
    // The rider's own stance, with its snowboard variant.
    const st = this.style && (ski ? this.style : { ...this.style, ...this.style.board });
    this.clock += dt;
    // Personal rhythm: two unrelated waves, so the motion never loops visibly.
    const phase = ((st?.phase ?? 0) + this.clock * (st?.tempo ?? 1)) * Math.PI * 2;
    const wave = Math.sin(phase) * 0.65 + Math.sin(phase * 1.618 + 1.3) * 0.35;
    const breath = Math.sin(phase * 0.5 + 0.7);
    const sway = (st?.sway ?? 0) * (0.5 + 0.5 * motion);
    const sink = flex * 0.7 + Math.max(0, absorb) + (st?.crouch ?? 0) + (breath * 0.5 + 0.5) * sway * 0.8;
    if (st) {
      // Chest, arms and head over the copied posture.
      this.turn(b.torso, "x", st.chest + breath * sway * 0.3);
      this.turn(b.torso, "y", st.twist ?? 0);
      this.turn(b.torso, "z", wave * sway);
      this.turn(b.armL, "z", st.arms + breath * sway * 0.6);
      this.turn(b.armR, "z", -st.arms - breath * sway * 0.6);
      this.turn(b.armL, "x", -st.reach - (st.lead ?? 0) + wave * sway * 0.5);
      this.turn(b.armR, "x", -st.reach + (st.lead ?? 0) - wave * sway * 0.5);
      // The head stays steady over the sway: the eyes keep the line.
      this.turn(b.head, "z", st.tilt - wave * sway * 0.7);
      this.turn(b.head, "x", -(st.look ?? 0));
    }
    if (sink > 0.01) {
      this.bend(b.legL, b.kneeL, sink);
      this.bend(b.legR, b.kneeR, sink);
      this.turn(b.torso, "x", flex * 0.45);
      this.turn(b.head, "x", -flex * 0.3);
    }
    const [roll, pitch, arms, knees] = this.shaken;
    if (Math.abs(roll) + Math.abs(pitch) + arms + Math.abs(knees) > 1e-3) {
      // Waist and chest take the sway, the head stays level, arms spread to catch the balance.
      this.bend(b.legL, b.kneeL, Math.max(0, knees + pitch * 0.15));
      this.bend(b.legR, b.kneeR, Math.max(0, knees + pitch * 0.15));
      this.turn(b.torso, "z", roll * 0.55);
      this.turn(b.torso, "x", pitch * 0.5);
      if (this.chest) {
        this.turn(this.chest, "z", roll * 0.35);
        this.turn(this.chest, "x", pitch * 0.25);
      }
      this.turn(b.head, "z", -roll * 0.7);
      this.turn(b.head, "x", -pitch * 0.5);
      this.turn(b.armL, "z", -arms * (1 - roll * 0.8));
      this.turn(b.armR, "z", arms * (1 + roll * 0.8));
    }
    const steer = clamp(this.leanS.v * 0.08, -0.35, 0.35) * motion;
    this.turn(b.head, "x", -(this.profile.lookUp ?? 0));
    this.turn(b.head, "y", steer * 0.6);
    if (ski) this.carveSki(false, st?.stance ?? 0.13);
    else {
      this.body.rotation.z = lean * 0.25;
      this.body.rotation.y = lean * 0.12;
      if (this.board) this.board.rotation.set(0, lean * 0.1, lean * 0.06);
    }
    this.body.rotation.z = this.body.rotation.z * 0.7 + roll * 0.08;
    this.plant(ski, flex);
    if (ski) {
      // Poles hang from the hands toward the snow, behind and outside the skis.
      this.body.getWorldQuaternion(tmpQ2);
      for (const [i, pole] of this.poles.entries()) {
        tmpDir.set(i === 0 ? -0.22 : 0.22, -1, 0.5).normalize().applyQuaternion(tmpQ2);
        tmpQ.setFromUnitVectors(DOWN, tmpDir);
        pole.parent!.getWorldQuaternion(pole.quaternion).invert().multiply(tmpQ);
      }
    }
  }

  /**
   * Feet on the gear: hips recentred over the skis / board (the lean stays in the legs), then
   * a two-bone solve puts each sole exactly on its ski or on the board.
   */
  private plant(ski: boolean, flex = 0) {
    const b = this.bones;
    const [fl, fr] = this.feet;
    if (!fl || !fr) return;
    this.root.updateMatrixWorld(true);
    const L = this.body.worldToLocal(fl.getWorldPosition(tmpA));
    const R = this.body.worldToLocal(fr.getWorldPosition(tmpB));
    // Soles on the ski / board top surface.
    const top = 0.02;
    const targetY = this.deck + top + this.sole;
    tmpV.set(-(L.x + R.x) / 2, targetY - Math.min(L.y, R.y), -(L.z + R.z) / 2);
    // Hips stay above 72 % of the leg (55 % ducking): crouches stay on the feet, not the knees.
    const leg = b.legL.getWorldPosition(tmpH).distanceTo(b.kneeL.getWorldPosition(tmpK)) + tmpK.distanceTo(fl.getWorldPosition(tmpF));
    const hipY = this.body.worldToLocal(b.legL.getWorldPosition(tmpH)).y + tmpV.y;
    tmpV.y += Math.max(0, targetY + leg * (0.72 - flex * 0.17) - hipY);
    this.shift(b.root, tmpV);
    L.add(tmpV);
    R.add(tmpV);
    if (ski) {
      for (const [i, foot] of [L, R].entries()) {
        const s = this.skis[i];
        if (!s) continue;
        s.position.x = foot.x;
        s.position.z = foot.z + this.bindZ;
        foot.y = targetY;
      }
    } else {
      // Bindings on the board axis, stance width kept from the instructor.
      const half = clamp(Math.abs(L.z - R.z) / 2, 0.2, 0.28);
      const lz = L.z < R.z ? -half : half;
      L.set(0, targetY, lz);
      R.set(0, targetY, -lz);
    }
    this.reach(b.legL, b.kneeL, fl, this.body.localToWorld(L));
    this.reach(b.legR, b.kneeR, fr, this.body.localToWorld(R));
  }

  /**
   * Gear top under the bindings. Shop boards differ in thickness, rocker and fins: the hull
   * rests on the snow (a fin sinks in), the soles on its top.
   */
  private deckHeight() {
    const board = this.board;
    const ray = new Raycaster();
    this.root.updateMatrixWorld(true);
    if (!board) {
      // Ski top in front of and behind the bindings, plus the binding plate under the boot.
      const ski = this.skis[0];
      if (!ski) return 0.03;
      const top = (dz: number) => {
        ray.set(this.body.localToWorld(tmpA.set(ski.position.x, 2, ski.position.z + dz)), tmpDir.set(0, -1, 0));
        const hit = ray.intersectObject(ski, true)[0];
        return hit ? this.body.worldToLocal(hit.point).y : null;
      };
      const samples: [number, number][] = [];
      for (let dz = -0.7; dz <= 0.7; dz += 0.02) {
        const y = top(dz);
        if (y !== null) samples.push([dz, y]);
      }
      if (!samples.length) return 0.03;
      // Bare ski: the lower half of the mid-section; bindings stand above it.
      const mid = samples.filter(([dz]) => Math.abs(dz) < 0.55).map(([, y]) => y).sort((a, b) => a - b);
      const bare = mid[Math.floor(mid.length * 0.25)] ?? samples[0][1];
      const raised = samples.filter(([dz, y]) => Math.abs(dz) < 0.55 && y > bare + 0.01).map(([dz]) => dz);
      if (raised.length) this.bindZ = -(Math.min(...raised) + Math.max(...raised)) / 2;
      return bare + 0.02;
    }
    const cast = (z: number, from: number) => {
      ray.set(this.body.localToWorld(tmpA.set(0, from, z)), tmpDir.set(0, -Math.sign(from), 0));
      const hit = ray.intersectObject(board, true)[0];
      return hit ? this.body.worldToLocal(hit.point).y : null;
    };
    const zs = [-0.22, 0, 0.22];
    const tops = zs.map((z) => cast(z, 2)).filter((y): y is number => y !== null);
    const hulls = zs.map((z) => cast(z, -2)).filter((y): y is number => y !== null);
    if (!tops.length || !hulls.length) return 0.03;
    const sink = Math.min(...hulls) - 0.03;
    board.position.y -= sink;
    return tops.reduce((a, b) => a + b) / tops.length - sink;
  }

  /** Moves a bone by a body-space offset. */
  private shift(bone: Object3D, bodyDelta: Vector3) {
    if (!bone.parent) return;
    tmpDir.copy(bodyDelta).applyQuaternion(this.body.getWorldQuaternion(tmpQ4));
    bone.parent.updateWorldMatrix(true, false);
    tmpDir.applyQuaternion(bone.parent.getWorldQuaternion(tmpQ3).invert()).divideScalar(bone.parent.getWorldScale(tmpS).y);
    bone.position.add(tmpDir);
    bone.updateMatrixWorld(true);
  }

  /** Two-bone leg solve: foot on `target` (world), knee bending the way it already does. */
  private reach(thigh: Object3D, shin: Object3D, foot: Object3D, target: Vector3) {
    thigh.updateMatrixWorld(true);
    const H = thigh.getWorldPosition(tmpH);
    const K = shin.getWorldPosition(tmpK);
    const A = foot.getWorldPosition(tmpF);
    const a = H.distanceTo(K);
    const c = K.distanceTo(A);
    const toT = tmpT.copy(target).sub(H);
    const d = clamp(toT.length(), Math.abs(a - c) + 1e-3, a + c - 1e-3);
    toT.normalize();
    // Bend plane: current knee offset from the hip-target line.
    const bend = tmpN.copy(K).sub(H);
    bend.addScaledVector(toT, -bend.dot(toT));
    if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).applyQuaternion(this.model.getWorldQuaternion(tmpQ4));
    bend.normalize();
    const cosA = clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1);
    const knee = tmpK.copy(H).addScaledVector(toT, a * cosA).addScaledVector(bend, a * Math.sqrt(1 - cosA * cosA));
    this.aimWorld(thigh, shin, knee.sub(H));
    this.aimWorld(shin, foot, tmpT.copy(target).sub(shin.getWorldPosition(tmpK)));
  }

  private aimWorld(bone: Object3D, child: Object3D, want: Vector3) {
    if (!bone.parent) return;
    bone.updateMatrixWorld(true);
    const cur = child.getWorldPosition(tmpS).sub(bone.getWorldPosition(tmpV)).normalize();
    const delta = tmpQ.setFromUnitVectors(cur, want.normalize());
    const P = bone.parent.getWorldQuaternion(tmpQ3);
    delta.premultiply(tmpQ2.copy(P).invert()).multiply(P);
    bone.quaternion.premultiply(delta);
    bone.updateMatrixWorld(true);
  }

  /** World positions where the gear touches the snow: each ski, or the board. */
  contacts(out: Vector3[]) {
    const gear = this.discipline === "ski" ? this.skis : this.board ? [this.board] : [];
    for (const [i, g] of gear.entries()) g.getWorldPosition(out[i] ?? (out[i] = new Vector3()));
    out.length = gear.length;
    return out;
  }

  /** Ski suit panels named by the rider build: each takes its colour over the fabric detail. */
  private dressSuit(c: SuitColors) {
    const colors: Record<string, number> = { [SUIT.jacket]: c.jacket, [SUIT.accent]: c.accent, [SUIT.pants]: c.pants, [SUIT.gloves]: c.gloves, "suit-boots": BOOTS };
    this.model.traverse((o) => {
      const mesh = o as Mesh;
      const src = mesh.material as MeshStandardMaterial;
      if (!mesh.isMesh || colors[src.name] === undefined) return;
      const mat = src.clone();
      mat.color.setHex(colors[src.name]);
      mesh.material = mat;
    });
  }

  play(name: ClipName, fade = 0.2, once = false) {
    const clip = this.profile.clips[name];
    const next = clip ? this.actions.get(clip) : undefined;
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

  /** Avalanche snow on the suit, 1 caked .. 0 clean. */
  setSnow(level: number) {
    this.snow.value = level;
  }

  /**
   * Knocked off balance: the body is thrown forward and to one side, arms fly out, knees give.
   * The springs overshoot, then `pose.stagger` keeps feeding late, uneven corrections.
   */
  stumble(power = 1) {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.stagP.v += 4.5 * power;
    this.stagR.v += side * (3.5 + Math.random() * 1.5) * power;
    this.stagK.v += 3.5 * power;
    this.stagA.v += 5 * power;
    this.nextCatch = 0.2;
  }

  /** Balance offsets for this frame: [roll, pitch, arms, knees]. */
  private balance(stagger: number, dt: number) {
    if (stagger > 0) {
      this.nextCatch -= dt;
      if (this.nextCatch <= 0) {
        // Each catch pushes back past centre: a little too late, a little too much.
        this.stagR.v += -Math.sign(this.stagR.x || 1) * (1.2 + Math.random() * 1.8) * stagger;
        if (Math.random() < 0.35) this.stagP.v += (Math.random() - 0.35) * 2.2 * stagger;
        this.nextCatch = 0.26 + Math.random() * 0.32;
      }
    }
    return [
      this.stagR.step(0, 6.5, 0.32, dt),
      this.stagP.step(0, 7.5, 0.45, dt),
      this.stagA.step(stagger * 0.55, 9, 0.5, dt),
      this.stagK.step(stagger * 0.12, 11, 0.5, dt),
    ];
  }

  update(dt: number, pose: Pose, reducedMotion: boolean) {
    this.t += dt;
    this.shaken = this.balance(reducedMotion ? 0 : (pose.stagger ?? 0), dt);
    for (const r of this.base) {
      r.o.position.copy(r.p);
      r.o.quaternion.copy(r.q);
    }
    this.mixer.update(dt);
    for (const r of this.base) {
      r.p.copy(r.o.position);
      r.q.copy(r.o.quaternion);
    }
    if (this.profile.kind !== "kenney") {
      this.lean = this.leanS.step(pose.lean, 9, 0.55, dt);
      // Landing and bumps load the knees, which spring back.
      if (pose.air) this.airT += dt;
      else if (this.wasAir) {
        this.comp.v += Math.min(1.4, 0.3 + this.airT * 1.3) * 5;
        this.airT = 0;
      }
      this.wasAir = pose.air;
      this.comp.step(Math.max(0, pose.load ?? 0) * 0.35, 13, 0.42, dt);
    } else this.lean = damp(this.lean, pose.lean, 10, dt);
    this.tuck = damp(this.tuck, pose.tuck, 6, dt);
    this.crouch = damp(this.crouch, pose.crouch, 16, dt);
    this.grab = damp(this.grab, pose.grab ?? 0, 14, dt);
    const b = this.bones;
    const wob = reducedMotion ? 0 : Math.sin(this.t * 9) * 0.03 * pose.speed;
    const flex = Math.max(this.tuck * 0.6, this.crouch);

    const src = this.poseSource();
    if (src) {
      this.poseRetarget(src, pose, dt);
    } else if (this.profile.kind !== "kenney") {
      this.poseRest(pose, flex, wob);
    } else if (this.discipline === "ski") {
      b.torso.rotation.x += 0.2 + flex * 0.4 + wob;
      b.torso.position.y -= flex * 0.04;
      b.head.rotation.x -= 0.15 + flex * 0.3;
      const arms = [b.armL, b.armR];
      for (const [i, arm] of arms.entries()) {
        const plant = pose.air
          ? 0.2
          : Math.max(0, Math.sin(this.t * 4.5 + i * Math.PI)) *
            0.25 *
            (1 - flex) *
            pose.speed;
        const raise = -0.55 - flex * 0.75 + plant;
        arm.rotation.x += raise;
        arm.rotation.z += i === 0 ? 0.15 : -0.15;
        this.poles[i].rotation.set(
          0.85 + flex * 0.5 - raise,
          0,
          i === 0 ? 0.12 : -0.12,
        );
      }
      this.carveSki();
    } else {
      b.torso.rotation.y += 0.45;
      b.head.rotation.y += 0.75;
      b.torso.rotation.z += flex * 0.3 + wob;
      b.torso.position.y -= flex * 0.045;
      b.armL.rotation.z += 0.9 - this.lean * 0.4;
      b.armR.rotation.z -= 0.9 + this.lean * 0.4;
      b.armL.rotation.x += -0.3;
      b.armR.rotation.x += 0.3;
      this.carveBoard(flex);
    }
    this.body.rotation.y += pose.spin;
    const flip = pose.flip ?? 0;
    this.body.rotation.x = flip;
    this.body.position.set(0, FLIP_PIVOT * (1 - Math.cos(flip)), -FLIP_PIVOT * Math.sin(flip));
    if (this.grab > 0.01) {
      // Leading hand down to the gear, other arm out for balance.
      b.armR.rotation.x += (this.discipline === 'ski' ? -0.9 : 0.9) * this.grab;
      b.armR.rotation.z += -0.5 * this.grab;
      b.armL.rotation.z += 0.6 * this.grab;
    }
  }

  /**
   * Rotation about an axis of the character's own frame (+x left, +y up, +z forward),
   * whatever the bone's local axes: q' = P⁻¹ · M · R · M⁻¹ · P · q.
   */
  private turn(bone: Object3D, axis: keyof typeof AXES, angle: number) {
    if (!angle || !bone.parent) return;
    bone.parent.updateWorldMatrix(true, false);
    const P = bone.parent.getWorldQuaternion(tmpQ3);
    const M = this.model.getWorldQuaternion(tmpQ4);
    const r = tmpQ.setFromAxisAngle(AXES[axis], angle);
    r.premultiply(M).multiply(tmpQ2.copy(M).invert());
    r.premultiply(tmpQ2.copy(P).invert()).multiply(P);
    bone.quaternion.premultiply(r);
  }

  /** Hip drop in the character frame, so knees can bend with the feet on the snow. */
  private drop(bone: Object3D, dy: number) {
    if (!bone.parent) return;
    bone.parent.updateWorldMatrix(true, false);
    tmpV.set(0, -dy, 0).applyQuaternion(this.model.getWorldQuaternion(tmpQ4)).multiplyScalar(this.model.getWorldScale(tmpS).y);
    tmpV.applyQuaternion(bone.parent.getWorldQuaternion(tmpQ3).invert()).divideScalar(bone.parent.getWorldScale(tmpS).y);
    bone.position.add(tmpV);
  }

  /**
   * Until the instructors load: arms lowered from the rest pose, knees and hips flexed,
   * inside knee deeper in a carve; snowboard stance spreads the feet along the board.
   */
  private poseRest(pose: Pose, flex: number, wob: number) {
    const b = this.bones;
    const ski = this.discipline === "ski";
    const lean = this.lean;
    // Lean velocity: head and chest turn into the curve before the body tips.
    const steer = clamp(this.leanS.v * 0.08, -0.35, 0.35);
    const absorb = clamp(this.comp.x, -0.1, 0.6);
    const breath = Math.sin(this.t * 1.7) * 0.018 * (1 - pose.speed * 0.6);
    const knee = 0.32 + flex * 0.45 + absorb;
    const inL = Math.max(0, lean) * 0.35;
    const inR = Math.max(0, -lean) * 0.35;
    if (ski) {
      this.bend(b.legL, b.kneeL, knee + inL);
      this.bend(b.legR, b.kneeR, knee + inR);
      this.drop(b.root, 0.9 * (1 - Math.cos(knee + (inL + inR) / 2)));
      this.turn(b.torso, "x", 0.28 + flex * 0.35 + wob + breath + absorb * 0.4);
      this.turn(b.torso, "z", -lean * 0.2);
      this.turn(b.torso, "y", steer * 0.8);
      // Head keeps the horizon level and looks into the turn.
      this.turn(b.head, "x", -0.2 - flex * 0.25 - absorb * 0.3);
      this.turn(b.head, "z", -lean * 0.22);
      this.turn(b.head, "y", steer * 0.6);
      for (const [i, arm] of [b.armL, b.armR].entries()) {
        const s = i === 0 ? 1 : -1;
        const plant = !pose.air ? Math.max(0, Math.sin(this.t * 4.5 + i * Math.PI)) * 0.2 * (1 - flex) * pose.speed : 0;
        this.turn(arm, "z", -s * (1.15 - absorb * 0.5) + steer * 0.4);
        this.turn(arm, "x", -0.75 - flex * 0.3 + plant - absorb * 0.3);
      }
      this.carveSki(false, 0.13);
      this.root.updateMatrixWorld(true);
      this.body.getWorldQuaternion(tmpQ2);
      for (const [i, pole] of this.poles.entries()) {
        tmpQ.setFromEuler(tmpE.set(-(1.2 + flex * 0.3), 0, i === 0 ? 0.15 : -0.15));
        const parent = pole.parent!;
        parent.getWorldQuaternion(pole.quaternion).invert().multiply(tmpQ2).multiply(tmpQ);
      }
    } else {
      const heel = Math.max(0, lean);
      const toe = Math.max(0, -lean);
      const k = knee + heel * 0.35 + toe * 0.25;
      this.turn(b.legL, "z", 0.24);
      this.turn(b.legR, "z", -0.24);
      this.bend(b.legL, b.kneeL, k);
      this.bend(b.legR, b.kneeR, k);
      this.drop(b.root, 0.9 * (1 - Math.cos(k)) + 0.03);
      this.turn(b.torso, "y", 0.45 + steer);
      this.turn(b.torso, "x", 0.12 + heel * 0.35 - toe * 0.1 + flex * 0.2 + wob + breath + absorb * 0.3);
      this.turn(b.head, "y", 0.7 + steer * 0.5);
      this.turn(b.head, "z", -lean * 0.25);
      // Arms balance against the edge change.
      const balance = steer * 1.2 - lean * 0.15;
      this.turn(b.armL, "z", -0.75 - heel * 0.2 + balance + absorb * 0.4);
      this.turn(b.armR, "z", 0.75 + heel * 0.2 + balance - absorb * 0.4);
      this.turn(b.armL, "x", -0.25 - heel * 0.4);
      this.turn(b.armR, "x", -0.25 - heel * 0.4);
      if (this.board) {
        this.board.rotation.z = lean * 0.08;
        this.board.rotation.y = lean * 0.12;
      }
      this.body.rotation.z = lean * 0.4;
      this.body.rotation.y = lean * 0.16;
    }
  }

  /** Thigh forward, shin back twice as much: knee bend with the foot kept under the hip. */
  private bend(thigh: Object3D, shin: Object3D, a: number) {
    this.turn(thigh, "x", -a);
    this.turn(shin, "x", 2 * a);
  }

  /**
   * Carved ski turn: body inclined into the turn, both skis kept on the snow and on edge,
   * inside leg flexed and ahead, shoulders levelled and facing downhill (angulation).
   */
  private carveSki(legs = true, stance = 0.27) {
    const b = this.bones;
    const lean = this.lean;
    const roll = lean * 0.36;
    for (const [i, ski] of this.skis.entries()) {
      const x = (i === 0 ? -1 : 1) * stance;
      const inside = (i === 0 ? 1 : -1) * Math.sign(lean) > 0;
      ski.position.x = x;
      ski.position.y = (0.03 - x * Math.sin(roll)) / Math.cos(roll);
      ski.position.z = 0.05 - (inside ? 0.16 : 0) * Math.abs(lean);
      ski.rotation.set(0, lean * 0.12, lean * 0.14);
    }
    this.body.rotation.z = roll;
    this.body.rotation.y = lean * 0.14;
    if (!legs) return;
    const legIn = lean > 0 ? b.legL : b.legR;
    const legOut = lean > 0 ? b.legR : b.legL;
    legIn.rotation.x -= 0.55 * Math.abs(lean);
    legOut.rotation.x += 0.1 * Math.abs(lean);
    b.torso.rotation.z += lean * 0.22;
    b.torso.rotation.y -= lean * 0.18;
    b.head.rotation.z += lean * 0.12;
    this.body.rotation.y = lean * 0.14;
  }

  /**
   * Snowboard carve, rider facing +x: lean > 0 is a heelside turn (sit back, arms forward),
   * lean < 0 a toeside turn (knees driven over the toes). Feet spread along the board.
   */
  private carveBoard(flex: number) {
    const b = this.bones;
    const lean = this.lean;
    const heel = Math.max(0, lean);
    const toe = Math.max(0, -lean);
    b.legL.rotation.z += (0.28 + flex * 0.1);
    b.legR.rotation.z -= (0.28 + flex * 0.1);
    for (const leg of [b.legL, b.legR]) leg.rotation.x += (toe * 0.45 - heel * 0.5);
    b.torso.rotation.x += heel * 0.45 - toe * 0.1;
    b.torso.position.y -= (heel * 0.05 + toe * 0.03);
    b.armL.rotation.x -= heel * 0.5;
    b.armR.rotation.x += heel * 0.5;
    if (this.board) {
      this.board.rotation.z = lean * 0.08;
      this.board.rotation.y = lean * 0.12;
    }
    this.body.rotation.z = lean * 0.4;
    this.body.rotation.y = lean * 0.16;
  }

  /** `keep`: shared resources, computed once when many rigs go at once. */
  dispose(keep?: Set<object>) {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    freeGpu(this.root, keep);
  }
}
