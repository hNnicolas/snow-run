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
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SkinnedMesh,
  Quaternion,
  Vector3,
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { assets, type CharacterName } from "../core/Assets";
import { damp } from "../util/math";
import { curveTree } from "../world/CurvedWorld";
import { KENNEY, type BoneKey, type ClipName, type RigProfile } from "./Riders";
import type { CharacterAsset } from "../core/Assets";
import { defaultGear, type GearItem } from "./Gear";
import { boardModel, boneBox, gogglesModel, hatModel, skiModel, vestModel } from "./GearModels";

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
}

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
}

/** Flip pivot height: the rider turns around the waist, not the feet. */
const FLIP_PIVOT = 0.85;

const heroMaterials = new Map<MeshStandardMaterial, MeshStandardMaterial>();

function heroMaterial(src: MeshStandardMaterial) {
  let mat = heroMaterials.get(src);
  if (mat) return mat;
  mat = src.clone();
  if (mat.map) {
    mat.map = mat.map.clone();
    mat.map.generateMipmaps = false;
    mat.map.minFilter = LinearFilter;
    mat.map.anisotropy = 4;
    mat.map.needsUpdate = true;
  }
  mat.roughness = 0.72;
  mat.metalness = 0;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFabric;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFabric = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFabric;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec3 fp = vFabric * 140.0;
        float weave = sin(fp.x + sin(fp.y * 0.5)) * sin(fp.y + sin(fp.z * 0.5)) * sin(fp.z);
        diffuseColor.rgb *= 0.965 + 0.035 * weave;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float rim = pow(1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * rim * 0.45;`,
      );
  };
  mat.customProgramCacheKey = () => "hero";
  heroMaterials.set(src, mat);
  return mat;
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
  return g;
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
  private poles: Object3D[] = [];
  private t = 0;
  private base: { o: Object3D; p: Vector3; q: Quaternion }[] = [];
  private lean = 0;
  private tuck = 0;
  private crouch = 0;
  private grab = 0;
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
    const { asset, profile } = typeof name === "string" ? { asset: assets.character(name), profile: KENNEY } : name;
    this.profile = profile;
    this.model = cloneSkinned(asset.scene);
    if (profile.kind === "kenney") this.model.scale.setScalar(CHARACTER_SCALE);
    else this.model.scale.setScalar(profile.height / naturalHeight(asset, this.model));
    this.model.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        if (hero)
          (o as Mesh).material = heroMaterial(
            (o as Mesh).material as MeshStandardMaterial,
          );
      }
    });
    const find = (n: string) => this.model.getObjectByName(n) ?? new Object3D();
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
    const hatItem = outfit.hat?.model ? outfit.hat : profile.hats && beanieColor !== null ? withColor(defaultGear('beanie'), beanieColor, true) : null;
    const hatHead = hatItem ? boneBox(this.model, this.bones.head, 0.1, 0.95) : null;
    if (hatHead && hatItem) {
      const size = hatHead.getSize(new Vector3());
      const hat = hatModel(hatItem, Math.max(size.x, size.z) * 1.15);
      hat.position.set((hatHead.min.x + hatHead.max.x) / 2, hatHead.max.y - size.y * 0.3, (hatHead.min.z + hatHead.max.z) / 2);
      this.model.add(hat);
      this.bones.head.attach(hat);
    }
    if (outfit.goggles) {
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
    if (outfit.suit) {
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

    this.body.add(facing);
    this.root.add(this.body);
    curveTree(this.root);
    this.play("idle");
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

  update(dt: number, pose: Pose, reducedMotion: boolean) {
    this.t += dt;
    for (const r of this.base) {
      r.o.position.copy(r.p);
      r.o.quaternion.copy(r.q);
    }
    this.mixer.update(dt);
    for (const r of this.base) {
      r.p.copy(r.o.position);
      r.q.copy(r.o.quaternion);
    }
    this.lean = damp(this.lean, pose.lean, 10, dt);
    this.tuck = damp(this.tuck, pose.tuck, 6, dt);
    this.crouch = damp(this.crouch, pose.crouch, 16, dt);
    this.grab = damp(this.grab, pose.grab ?? 0, 14, dt);
    const b = this.bones;
    const wob = reducedMotion ? 0 : Math.sin(this.t * 9) * 0.03 * pose.speed;
    const flex = Math.max(this.tuck * 0.6, this.crouch);

    if (this.profile.kind !== "kenney") {
      this.poseGobkit(pose, flex, wob);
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
      this.carveSki(1);
    } else {
      b.torso.rotation.y += 0.45;
      b.head.rotation.y += 0.75;
      b.torso.rotation.z += flex * 0.3 + wob;
      b.torso.position.y -= flex * 0.045;
      b.armL.rotation.z += 0.9 - this.lean * 0.4;
      b.armR.rotation.z -= 0.9 + this.lean * 0.4;
      b.armL.rotation.x += -0.3;
      b.armR.rotation.x += 0.3;
      this.carveBoard(1, flex);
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

  /** Gobkit idle is a T-pose: arms lowered forward. */
  private poseGobkit(pose: Pose, flex: number, wob: number) {
    const b = this.bones;
    const ski = this.discipline === "ski";
    b.torso.rotation.x += (ski ? 0.25 : 0.1) + flex * 0.35 + wob;
    b.head.rotation.x -= 0.15 + flex * 0.25;
    b.root.position.y -= flex * 0.02;
    for (const [i, arm] of [b.armL, b.armR].entries()) {
      const s = i === 0 ? 1 : -1;
      const plant = ski && !pose.air ? Math.max(0, Math.sin(this.t * 4.5 + i * Math.PI)) * 0.2 * (1 - flex) * pose.speed : 0;
      arm.rotation.z += -s * (ski ? 0.25 : 0.55);
      arm.rotation.y += s * (ski ? 0.6 + flex * 0.3 - plant : 0.2);
    }
    if (ski) {
      b.legL.rotation.x += flex * 0.3;
      b.legR.rotation.x += flex * 0.3;
      this.carveSki(-1);
      this.root.updateMatrixWorld(true);
      this.body.getWorldQuaternion(tmpQ2);
      for (const [i, pole] of this.poles.entries()) {
        tmpQ.setFromEuler(tmpE.set(-(1.2 + flex * 0.3), 0, i === 0 ? 0.15 : -0.15));
        const parent = pole.parent!;
        parent.getWorldQuaternion(pole.quaternion).invert().multiply(tmpQ2).multiply(tmpQ);
      }
    } else {
      b.torso.rotation.y += 0.45;
      b.head.rotation.y += 0.75;
      this.carveBoard(-1, flex);
    }
  }

  /**
   * Carved ski turn: body inclined into the turn, both skis kept on the snow and on edge,
   * inside leg flexed and ahead, shoulders levelled and facing downhill (angulation).
   * `axis` flips leg rotations for rigs whose leg bones point the other way.
   */
  private carveSki(axis: 1 | -1) {
    const b = this.bones;
    const lean = this.lean;
    const roll = lean * 0.36;
    for (const [i, ski] of this.skis.entries()) {
      const x = (i === 0 ? -1 : 1) * 0.27;
      const inside = (i === 0 ? 1 : -1) * Math.sign(lean) > 0;
      ski.position.x = x;
      ski.position.y = (0.03 - x * Math.sin(roll)) / Math.cos(roll);
      ski.position.z = 0.05 - (inside ? 0.16 : 0) * Math.abs(lean);
      ski.rotation.set(0, lean * 0.12, lean * 0.14);
    }
    const legIn = lean > 0 ? b.legL : b.legR;
    const legOut = lean > 0 ? b.legR : b.legL;
    legIn.rotation.x -= axis * 0.55 * Math.abs(lean);
    legOut.rotation.x += axis * 0.1 * Math.abs(lean);
    b.torso.rotation.z += lean * 0.22;
    b.torso.rotation.y -= lean * 0.18;
    b.head.rotation.z += lean * 0.12;
    this.body.rotation.z = roll;
    this.body.rotation.y = lean * 0.14;
  }

  /**
   * Snowboard carve, rider facing +x: lean > 0 is a heelside turn (sit back, arms forward),
   * lean < 0 a toeside turn (knees driven over the toes). Feet spread along the board.
   */
  private carveBoard(axis: 1 | -1, flex: number) {
    const b = this.bones;
    const lean = this.lean;
    const heel = Math.max(0, lean);
    const toe = Math.max(0, -lean);
    b.legL.rotation.z += axis * (0.28 + flex * 0.1);
    b.legR.rotation.z -= axis * (0.28 + flex * 0.1);
    for (const leg of [b.legL, b.legR]) leg.rotation.x += axis * (toe * 0.45 - heel * 0.5);
    b.torso.rotation.x += heel * 0.45 - toe * 0.1;
    b.torso.position.y -= (heel * 0.05 + toe * 0.03) * (axis > 0 ? 1 : 0.4);
    b.armL.rotation.x -= heel * 0.5;
    b.armR.rotation.x += heel * 0.5;
    if (this.board) {
      this.board.rotation.z = lean * 0.08;
      this.board.rotation.y = lean * 0.12;
    }
    this.body.rotation.z = lean * 0.4;
    this.body.rotation.y = lean * 0.16;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
