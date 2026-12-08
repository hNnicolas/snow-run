import {
  Bone,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Object3D,
  type SkinnedMesh,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assets, toFloat } from '../core/Assets';
import type { GearItem } from './Gear';

const BOARD_DECK = 'Material.002';
const GOGGLES_LENS = 'Material.016';
const PRO_BOARD_DECK = 'blinn2SG';
/** Pro skis: top sheet takes the gear colour, base and bindings the accent. */
const PRO_SKI_TOP = '0136_Charcoal';
const PRO_SKI_BASE = ['0137_Black', '0131_Silver', 'default_material'];

function recolor(root: Object3D, pick: (name: string, current: number) => { color: number; roughness: number }, keepMap = false) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material as MeshStandardMaterial;
    const mat = src.clone();
    const { color, roughness } = pick(src.name, src.color.getHex());
    if (!keepMap) mat.map = null;
    mat.metalness = 0.05;
    mat.roughness = roughness;
    mat.color.setHex(color);
    mesh.material = mat;
    mesh.castShadow = true;
  });
}

function centered(src: Object3D, longZ = false) {
  const obj = src.clone(true);
  if (longZ) {
    const b0 = new Box3().setFromObject(obj).getSize(new Vector3());
    if (b0.x > b0.z) obj.rotation.y += Math.PI / 2;
    obj.updateMatrixWorld(true);
  }
  const box = new Box3().setFromObject(obj);
  obj.position.sub(box.getCenter(new Vector3()));
  const g = new Group();
  g.add(obj);
  return { group: g, size: box.getSize(new Vector3()) };
}

export function boardModel(item: GearItem, length: number) {
  const { group, size } = centered(assets.gear(item.model ?? 'pro-snowboard'), true);
  const accent = item.accent && item.accent !== item.color ? item.accent : 0x1b1b1f;
  const deck = item.model ? BOARD_DECK : PRO_BOARD_DECK;
  recolor(group, (n) => (n === deck ? { color: item.color, roughness: 0.45 } : { color: accent, roughness: 0.7 }));
  const k = length / size.z;
  group.scale.setScalar(k);
  group.position.y = (size.y * k) / 2;
  const wrap = new Group();
  wrap.add(group);
  return wrap;
}

export function gogglesModel(item: GearItem, width: number) {
  const { group, size } = centered(assets.gear(item.model ?? 'goggles'));
  if (item.model) recolor(group, (_n, c) => ({ color: c, roughness: 0.3 }), true);
  else recolor(group, (n) => (n === GOGGLES_LENS ? { color: item.color, roughness: 0.12 } : { color: 0x1b1b1f, roughness: 0.7 }));
  group.scale.setScalar(width / size.x);
  return group;
}

/** Some ski models come pitched: lays the base flat (lowest points of the front and back thirds level). */
function levelBase(obj: Object3D) {
  obj.updateMatrixWorld(true);
  const pts: Vector3[] = [];
  obj.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const n = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < n; i++) pts.push(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
  });
  if (!pts.length) return obj;
  const zs = pts.map((p) => p.z);
  const z0 = Math.min(...zs);
  const len = Math.max(...zs) - z0;
  const low = (from: number, to: number) =>
    pts.filter((p) => p.z >= z0 + len * from && p.z <= z0 + len * to).reduce((a, p) => (p.y < a.y ? p : a), new Vector3(0, Infinity, 0));
  const back = low(0.2, 0.4);
  const front = low(0.6, 0.8);
  const level = new Group();
  level.add(obj);
  level.rotation.x = Math.atan2(front.y - back.y, front.z - back.z);
  return level;
}

export function skiModel(item: GearItem, length: number) {
  const src = assets.gear(item.model ?? 'pro-skis').clone(true);
  const right: Object3D[] = [];
  src.traverse((o) => {
    if ((o as Mesh).isMesh && /Ski_R/.test(`${o.name} ${o.parent?.name ?? ''}`)) right.push(o);
  });
  for (const o of right) o.removeFromParent();
  const pivot = new Group();
  pivot.add(src);
  pivot.rotation.x = -Math.PI / 2;
  const { group, size } = centered(levelBase(pivot));
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mat = (mesh.material as MeshStandardMaterial).clone();
    const n = mat.name;
    if (n === 'White' || n === PRO_SKI_TOP) mat.color.setHex(item.color);
    else if (n === 'Orange') mat.color.setHex(item.accent ?? item.color);
    else if (!item.model) mat.color.setHex(PRO_SKI_BASE.includes(n) ? 0x1b1d22 : (item.accent ?? 0x2a2d33));
    mat.metalness = 0.05;
    mat.roughness = n === PRO_SKI_TOP ? 0.4 : 0.6;
    mat.map = null;
    mesh.material = mat;
    mesh.castShadow = true;
  });
  const k = length / size.z;
  // Real ski proportions read too thin next to the chunky riders.
  const wide = item.model ? 1 : 1.7;
  group.scale.set(k * wide, k * wide, k);
  group.position.y = (size.y * k * wide) / 2;
  const wrap = new Group();
  wrap.add(flatten(group));
  return wrap;
}

/**
 * One mesh for a whole piece of gear: parts differ only by colour, kept per vertex. The pro skis
 * go from 24 draw calls (and 24 shadow casts) to one.
 */
export function flatten(group: Object3D) {
  let textured = false;
  group.traverse((o) => (o as Mesh).isMesh && ((o as Mesh).material as MeshStandardMaterial).map && (textured = true));
  if (textured) return group;
  group.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  let roughness = 0;
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as MeshStandardMaterial;
    const src = toFloat(mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
    const g = src.index ? src.toNonIndexed() : src;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([mat.color.r, mat.color.g, mat.color.b], i * 3);
    g.setAttribute('color', new BufferAttribute(colors, 3));
    parts.push(g);
    roughness += mat.roughness;
  });
  const merged = mergeGeometries(parts, false);
  if (!merged) return group;
  const mesh = new Mesh(merged, new MeshStandardMaterial({ vertexColors: true, metalness: 0.05, roughness: roughness / parts.length }));
  mesh.castShadow = true;
  return mesh;
}

/** Imported hats face +x in their source model. */
const HAT_YAW: Record<string, number> = { 'hat-cat': -Math.PI / 2, 'hat-frog': -Math.PI / 2 };
/** Model point resting on top of the skull. */
const HAT_RIM: Record<string, number> = { 'beanie-cap': 0.7, helmet: 0.45, ushanka: 0.45, 'beanie-docker': 0.3, 'beanie-peru': 0.55, 'beanie-nordic': 0.25, 'muffs-knit': 0.15, 'muffs-fur': 0.15, 'band-reindeer': 0, 'hair-bow': 0.5 };
/** Relative width: the chapka wraps the head. */
const HAT_FIT: Record<string, number> = { 'beanie-cap': 1.2, helmet: 1.25, ushanka: 1.25, 'beanie-docker': 1.15, 'beanie-peru': 1.15, 'beanie-nordic': 1.15, 'muffs-knit': 1.45, 'muffs-fur': 1.45, 'band-reindeer': 1.3, 'hair-bow': 0.8 };
/** Vertical squash to fit the game's round heads. */
const HAT_SQUASH: Record<string, number> = { 'beanie-cap': 0.6, 'beanie-docker': 0.8, 'beanie-nordic': 0.85 };
/** Textured knits and furs: the tint multiplies the texture instead of replacing it. */
const HAT_TEXTURED = new Set(['ushanka', 'beanie-docker', 'beanie-nordic', 'muffs-knit', 'muffs-fur']);
/** Worn over the hair, which stays visible; offsets in eye spans (down, back) from the forehead. */
const HAIR_PIECES: Record<string, { lift: number; back: number }> = {
  'muffs-knit': { lift: -0.95, back: 0.3 },
  'muffs-fur': { lift: -0.95, back: 0.3 },
  'band-reindeer': { lift: -0.3, back: 0.5 },
  'hair-bow': { lift: -0.2, back: 1.9 },
};

export const hairPiece = (item: GearItem) => (item.model ? HAIR_PIECES[item.model] : undefined);

export function hatModel(item: GearItem, width: number) {
  const src = assets.gear(item.model!).clone(true);
  src.rotation.y += HAT_YAW[item.model!] ?? 0;
  const pivot = new Group();
  pivot.add(src);
  const { group, size } = centered(pivot);
  recolor(group, (n, c) => ({ color: item.tint?.[n] ?? c, roughness: 0.75 }), HAT_TEXTURED.has(item.model!));
  const k = (width * (HAT_FIT[item.model!] ?? 1)) / Math.max(size.x, size.z);
  const ky = k * (HAT_SQUASH[item.model!] ?? 1);
  group.scale.set(k, ky, k);
  group.position.y = (size.y * ky) / 2 - (HAT_RIM[item.model!] ?? 0) * size.y * ky;
  const wrap = new Group();
  wrap.add(group);
  return wrap;
}

let vestGeometry: { geo: BufferGeometry; size: Vector3 } | null = null;

/** Sleeveless vest from 'Jacket': sleeves removed (would float around animated arms). */
function vest() {
  if (vestGeometry) return vestGeometry;
  const src = assets.gear('jacket');
  src.updateMatrixWorld(true);
  let mesh: Mesh | null = null;
  src.traverse((o) => {
    if (!mesh && (o as Mesh).isMesh) mesh = o as Mesh;
  });
  const geo = toFloat((mesh as unknown as Mesh).geometry.clone()).applyMatrix4((mesh as unknown as Mesh).matrixWorld);
  geo.applyMatrix4(new Matrix4().makeRotationY(Math.PI / 2));
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  const bandTop = bb.min.y + (bb.max.y - bb.min.y) * 0.3;
  let body = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < bandTop) body = Math.max(body, Math.abs(pos.getX(i)));
  const limit = body * 1.12;
  const index = geo.index;
  const keep: number[] = [];
  const tri = index ? index.count / 3 : pos.count / 3;
  for (let t = 0; t < tri; t++) {
    const ids = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k));
    if (ids.every((i) => Math.abs(pos.getX(i)) <= limit)) keep.push(...ids);
  }
  geo.setIndex(new BufferAttribute(new Uint32Array(keep), 1));
  const box = new Box3();
  for (const i of keep) box.expandByPoint(new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
  geo.translate(...box.getCenter(new Vector3()).negate().toArray());
  vestGeometry = { geo, size: box.getSize(new Vector3()) };
  return vestGeometry;
}

export function vestModel(item: GearItem, fit: Vector3) {
  const { geo, size } = vest();
  const mat = new MeshStandardMaterial({ color: item.color, roughness: 0.6, metalness: 0.05 });
  const mesh = new Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.scale.set(fit.x / size.x, fit.y / size.y, fit.z / size.z);
  const g = new Group();
  g.add(mesh);
  if (item.accent) {
    const band = new Mesh(geo, new MeshStandardMaterial({ color: item.accent, roughness: 0.6 }));
    band.scale.copy(mesh.scale).multiply(new Vector3(1.02, 0.14, 1.03));
    band.position.y = fit.y * 0.2;
    g.add(band);
  }
  return g;
}

/** Bone bounds in model space: vertices dominated by `bone`, percentiles skip scarves and props. */
export function boneBox(model: Object3D, bone: Object3D, lo = 0.06, hi = 0.94, only?: (mesh: SkinnedMesh) => boolean): Box3 | null {
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const v = new Vector3();
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || (only && !only(mesh))) return;
    mesh.skeleton.update();
    const b = mesh.skeleton.bones.indexOf(bone as Bone);
    if (b < 0) return;
    const idx = mesh.geometry.getAttribute('skinIndex');
    const wt = mesh.geometry.getAttribute('skinWeight');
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
      if (best !== b) continue;
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld).applyMatrix4(toModel);
      xs.push(v.x);
      ys.push(v.y);
      zs.push(v.z);
    }
  });
  if (xs.length < 8) return null;
  const at = (a: number[], q: number) => a[Math.floor((a.length - 1) * q)];
  for (const a of [xs, ys, zs]) a.sort((p, q) => p - q);
  return new Box3(new Vector3(at(xs, lo), at(ys, lo), at(zs, lo)), new Vector3(at(xs, hi), at(ys, hi), at(zs, hi)));
}
