import {
  AnimationAction,
  AnimationMixer,
  Bone,
  Group,
  LinearFilter,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { assets, type CharacterName } from "../core/Assets";
import {
  buildBeanie,
  buildGoggles,
  buildSki,
  buildSkiPole,
  buildSnowboard,
  propMaterialNoSnow,
} from "../world/props";
import { damp } from "../util/math";
import { curveTree } from "../world/CurvedWorld";

export type Discipline = "ski" | "board";

export const CHARACTER_SCALE = 2.4;

export interface Pose {
  lean: number;
  tuck: number;
  crouch: number;
  air: boolean;
  speed: number;
  spin: number;
}

type ClipName =
  | "idle"
  | "jump"
  | "fall"
  | "crouch"
  | "die"
  | "emote-yes"
  | "sprint"
  | "drive"
  | "sit"
  | "static";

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

export class Rig {
  readonly root = new Group();
  readonly body = new Group();
  readonly model: Object3D;
  readonly mixer: AnimationMixer;
  readonly discipline: Discipline;
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private bones: Record<
    "root" | "torso" | "head" | "armL" | "armR" | "legL" | "legR",
    Bone | Object3D
  >;
  private skis: Object3D[] = [];
  private board: Object3D | null = null;
  private poles: Object3D[] = [];
  private t = 0;
  private base: { o: Object3D; p: Vector3; q: Quaternion }[] = [];
  private lean = 0;
  private tuck = 0;
  private crouch = 0;
  oneShot: ClipName | null = null;

  constructor(
    name: CharacterName,
    discipline: Discipline,
    beanieColor: number | null = 0xc62828,
    hero = false,
    gearColor: number | null = null,
  ) {
    this.discipline = discipline;
    const asset = assets.character(name);
    this.model = cloneSkinned(asset.scene);
    this.model.scale.setScalar(CHARACTER_SCALE);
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
    this.bones = {
      root: find("root"),
      torso: find("torso"),
      head: find("head"),
      armL: find("arm-left"),
      armR: find("arm-right"),
      legL: find("leg-left"),
      legR: find("leg-right"),
    };
    for (const bone of Object.values(this.bones))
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
        const ski = new Mesh(buildSki(gearColor ?? undefined), propMaterialNoSnow);
        ski.castShadow = true;
        ski.position.set(sx * 0.27, 0.03, 0.05);
        this.skis.push(ski);
        this.body.add(ski);
      }
      for (const arm of [this.bones.armL, this.bones.armR]) {
        const pole = new Mesh(buildSkiPole(), propMaterialNoSnow);
        pole.castShadow = true;
        pole.scale.setScalar(1 / CHARACTER_SCALE);
        pole.position.set(0, -0.13, 0.03);
        arm.add(pole);
        this.poles.push(pole);
      }
    } else {
      facing.rotation.y = Math.PI / 2;
      this.board = new Mesh(buildSnowboard(gearColor ?? undefined), propMaterialNoSnow);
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
    curveTree(this.root);
    this.play("idle");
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
    const b = this.bones;
    const wob = reducedMotion ? 0 : Math.sin(this.t * 9) * 0.03 * pose.speed;
    const flex = Math.max(this.tuck * 0.6, this.crouch);

    if (this.discipline === "ski") {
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
      for (const [i, ski] of this.skis.entries()) {
        ski.rotation.y = this.lean * 0.1;
        ski.rotation.z = this.lean * 0.35;
        ski.position.z = 0.05 + (i === 0 ? -1 : 1) * this.lean * 0.12;
        ski.position.y = 0.03;
      }
      this.body.rotation.z = this.lean * 0.38;
      this.body.rotation.y = this.lean * 0.12;
    } else {
      b.torso.rotation.y += 0.45;
      b.head.rotation.y += 0.75;
      b.torso.rotation.z += flex * 0.3 + wob;
      b.torso.position.y -= flex * 0.045;
      b.armL.rotation.z += 0.9 - this.lean * 0.4;
      b.armR.rotation.z -= 0.9 + this.lean * 0.4;
      b.armL.rotation.x += -0.3;
      b.armR.rotation.x += 0.3;
      if (this.board) {
        this.board.rotation.z = this.lean * 0.3;
        this.board.rotation.y = this.lean * 0.18;
      }
      this.body.rotation.z = this.lean * 0.42;
      this.body.rotation.y = this.lean * 0.18;
    }
    this.body.rotation.y += pose.spin;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
