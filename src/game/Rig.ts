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
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { assets, type CharacterName } from "../core/Assets";
import {
  buildBeanie,
  buildBackBib,
  buildVest,
  buildGoggles,
  buildSki,
  buildSkiPole,
  buildSnowboard,
  propMaterialNoSnow,
} from "../world/props";
import { damp } from "../util/math";
import { curveTree } from "../world/CurvedWorld";
import { KENNEY, type BoneKey, type ClipName, type RigProfile } from "./Riders";
import type { CharacterAsset } from "../core/Assets";

/** Modèle de rider hors Kenney : asset chargé et profil de squelette. */
/** Équipement visible acheté en boutique. */
export interface Outfit {
  suit?: { color: number; accent: number } | null;
  lens?: number;
}

export interface RiderModel {
  asset: CharacterAsset;
  profile: RigProfile;
}

const heights = new WeakMap<CharacterAsset, number>();

/**
 * Hauteur d'origine, mesurée une fois sur un clone dont le squelette est calculé :
 * sans cela, la boîte d'un mesh skinné reprend l'espace de liaison et fausse l'échelle.
 */
function naturalHeight(asset: CharacterAsset, model: Object3D) {
  const known = heights.get(asset);
  if (known !== undefined) return known;
  model.updateMatrixWorld(true);
  model.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && (o as SkinnedMesh).skeleton.update());
  const h = new Box3().setFromObject(model, true).getSize(new Vector3()).y || 1;
  heights.set(asset, h);
  return h;
}

const torsoCache = new WeakMap<CharacterAsset, Box3 | null>();

/**
 * Emprise du buste dans le repère du torse : sommets dont l'os dominant est le torse.
 * Calculée une fois par modèle, sur un clone au squelette mis à jour.
 */
function torsoBounds(asset: CharacterAsset, model: Object3D, torso: Object3D): Box3 | null {
  if (torsoCache.has(asset)) return torsoCache.get(asset)!;
  model.updateMatrixWorld(true);
  const toLocal = new Matrix4().copy(torso.matrixWorld).invert();
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const v = new Vector3();
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    const bone = mesh.skeleton.bones.indexOf(torso as Bone);
    if (bone < 0) return;
    const idx = mesh.geometry.getAttribute("skinIndex");
    const wt = mesh.geometry.getAttribute("skinWeight");
    for (let i = 0; i < idx.count; i++) {
      let best = -1;
      let bestW = 0;
      for (let c = 0; c < 4; c++) {
        const w = wt.getComponent(i, c);
        if (w > bestW) {
          bestW = w;
          best = idx.getComponent(i, c);
        }
      }
      if (best !== bone) continue;
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld).applyMatrix4(toLocal);
      xs.push(v.x);
      ys.push(v.y);
      zs.push(v.z);
    }
  });
  // Percentiles plutôt que min / max : une écharpe ou un accessoire ne doit pas élargir la veste.
  const range = (a: number[], lo: number, hi: number) => {
    a.sort((p, q) => p - q);
    return [a[Math.floor(a.length * lo)], a[Math.min(a.length - 1, Math.floor(a.length * hi))]];
  };
  let result: Box3 | null = null;
  if (xs.length > 8) {
    const [x0, x1] = range(xs, 0.08, 0.92);
    const [y0, y1] = range(ys, 0.04, 0.96);
    const [z0, z1] = range(zs, 0.08, 0.92);
    result = new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));
  }
  torsoCache.set(asset, result);
  return result;
}

/**
 * Point du milieu du dos, en espace modèle (le modèle regarde +z) :
 * sommets dominés par le torse, profondeur au 4e percentile vers l'arrière.
 */
function backSpot(model: Object3D, torso: Object3D) {
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const v = new Vector3();
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    const bone = mesh.skeleton.bones.indexOf(torso as Bone);
    if (bone < 0) return;
    const idx = mesh.geometry.getAttribute("skinIndex");
    const wt = mesh.geometry.getAttribute("skinWeight");
    for (let i = 0; i < idx.count; i++) {
      let best = -1;
      let bestW = 0;
      for (let c = 0; c < 4; c++) {
        const w = wt.getComponent(i, c);
        if (w > bestW) {
          bestW = w;
          best = idx.getComponent(i, c);
        }
      }
      if (best !== bone) continue;
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld).applyMatrix4(toModel);
      xs.push(v.x);
      ys.push(v.y);
      zs.push(v.z);
    }
  });
  if (xs.length < 8) return null;
  const at = (a: number[], q: number) => [...a].sort((p, r) => p - r)[Math.floor((a.length - 1) * q)];
  const scale = model.getWorldScale(new Vector3()).x;
  const width = (at(xs, 0.9) - at(xs, 0.1)) * scale;
  return { point: new Vector3((at(xs, 0.1) + at(xs, 0.9)) / 2, (at(ys, 0.2) + at(ys, 0.8)) / 2, at(zs, 0.04) - 0.02 / scale), span: Math.max(0.16, width * 0.6) };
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
}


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
        const ski = new Mesh(buildSki(gearColor ?? undefined), propMaterialNoSnow);
        ski.castShadow = true;
        ski.position.set(sx * 0.27, 0.03, 0.05);
        this.skis.push(ski);
        this.body.add(ski);
      }
      if (profile.kind === "kenney")
        for (const arm of [this.bones.armL, this.bones.armR]) {
          const pole = new Mesh(buildSkiPole(), propMaterialNoSnow);
          pole.castShadow = true;
          pole.scale.setScalar(1 / CHARACTER_SCALE);
          pole.position.set(0, -0.13, 0.03);
          arm.add(pole);
          this.poles.push(pole);
        }
      else {
        // Autres squelettes : bâton tenu en main, orienté en espace monde à chaque frame.
        this.model.updateMatrixWorld(true);
        for (const hand of [this.bones.handL, this.bones.handR]) {
          const pole = new Mesh(buildSkiPole(), propMaterialNoSnow);
          pole.castShadow = true;
          // Mains basses (personnages trapus) : bâton plus court, sinon il plonge dans la neige.
          pole.scale.setScalar(0.65 / hand.getWorldScale(tmpV).x);
          hand.add(pole);
          this.poles.push(pole);
        }
      }
    } else {
      facing.rotation.y = Math.PI / 2;
      this.board = new Mesh(buildSnowboard(gearColor ?? undefined), propMaterialNoSnow);
      this.board.castShadow = true;
      this.board.position.y = 0.03;
      this.body.add(this.board);
    }
    if (profile.hats && beanieColor !== null) {
      const beanie = new Mesh(buildBeanie(beanieColor), propMaterialNoSnow);
      beanie.position.set(0, 0.25, 0.0);
      this.bones.head.add(beanie);
    }
    if (profile.hats) {
      const goggles = new Mesh(buildGoggles(outfit.lens), propMaterialNoSnow);
      goggles.position.set(0, 0.2, 0.2);
      this.bones.head.add(goggles);
    }
    if (outfit.suit) {
      // Veste de course ajustée au buste mesuré de ce rider (repère local du torse).
      const box = torsoBounds(asset, this.model, this.bones.torso);
      if (box && profile.kind === "kenney") {
        const vest = new Mesh(buildVest(box, outfit.suit.color, outfit.suit.accent), propMaterialNoSnow);
        vest.castShadow = true;
        this.bones.torso.add(vest);
      } else {
        // Bustes arrondis : dossard plaqué au milieu du dos (côté caméra de poursuite).
        const spot = backSpot(this.model, this.bones.torso);
        if (spot) {
          const torso = this.bones.torso;
          const bib = new Mesh(buildBackBib(spot.span, outfit.suit.color, outfit.suit.accent), propMaterialNoSnow);
          const inv = torso.getWorldQuaternion(new Quaternion()).invert();
          const modelQ = this.model.getWorldQuaternion(new Quaternion());
          const back = new Vector3(0, 0, -1).applyQuaternion(modelQ).applyQuaternion(inv).normalize();
          bib.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), back);
          bib.position.copy(torso.worldToLocal(this.model.localToWorld(spot.point)));
          bib.scale.setScalar(1 / torso.getWorldScale(new Vector3()).x);
          torso.add(bib);
        }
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

  /**
   * Pose des riders Gobkit : bras en T au repos, donc on les abaisse vers l'avant ;
   * le reste (inclinaison, skis, planche) suit les mêmes réglages que les riders Kenney.
   */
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
      for (const [i, ski] of this.skis.entries()) {
        ski.rotation.y = this.lean * 0.1;
        ski.rotation.z = this.lean * 0.35;
        ski.position.z = 0.05 + (i === 0 ? -1 : 1) * this.lean * 0.12;
        ski.position.y = 0.03;
      }
      this.body.rotation.z = this.lean * 0.38;
      this.body.rotation.y = this.lean * 0.12;
      // Bâtons : pointe vers l'arrière et le bas dans le repère du corps, quelle que soit la main.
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
      if (this.board) {
        this.board.rotation.z = this.lean * 0.3;
        this.board.rotation.y = this.lean * 0.18;
      }
      this.body.rotation.z = this.lean * 0.42;
      this.body.rotation.y = this.lean * 0.18;
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
