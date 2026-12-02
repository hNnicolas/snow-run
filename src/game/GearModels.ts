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
import { assets, toFloat } from '../core/Assets';
import type { GearItem } from './Gear';

/** Matériaux d'origine des glTF CC0 (poly.pizza) et rôle de chacun. */
const BOARD_DECK = 'Material.002';
const GOGGLES_LENS = 'Material.016';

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

/** Recentre un modèle sur l'origine et l'enveloppe dans un groupe (axe long ramené sur z si besoin). */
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

/** Snowboard : planche le long de z, longueur `length`, dessous à y = 0. */
export function boardModel(item: GearItem, length: number) {
  const { group, size } = centered(assets.gear(item.model ?? 'snowboard'), true);
  const accent = item.accent && item.accent !== item.color ? item.accent : 0x1b1b1f;
  const deck = item.model === 'board-surf' ? 'Mat' : BOARD_DECK;
  recolor(group, (n) => (n === deck ? { color: item.color, roughness: 0.45 } : { color: accent, roughness: 0.7 }));
  const k = length / size.z;
  group.scale.setScalar(k);
  group.position.y = (size.y * k) / 2;
  const wrap = new Group();
  wrap.add(group);
  return wrap;
}

/** Masque : verre face à +z, largeur `width`. */
export function gogglesModel(item: GearItem, width: number) {
  const { group, size } = centered(assets.gear(item.model ?? 'goggles'));
  // Lunettes importées : couleurs d'origine ; masque de base : verre teinté selon l'objet.
  if (item.model) recolor(group, (_n, c) => ({ color: c, roughness: 0.3 }), true);
  else recolor(group, (n) => (n === GOGGLES_LENS ? { color: item.color, roughness: 0.12 } : { color: 0x1b1b1f, roughness: 0.7 }));
  group.scale.setScalar(width / size.x);
  return group;
}

/**
 * Ski importé (freeride, CC-BY) : un seul ski du modèle, couché le long de z, semelle à y = 0.
 * Blanc et orange d'origine remplacés par les couleurs de l'objet.
 */
export function skiModel(item: GearItem, length: number) {
  const src = assets.gear(item.model ?? 'freeride-skis').clone(true);
  const right: Object3D[] = [];
  src.traverse((o) => {
    if ((o as Mesh).isMesh && /Ski_R/.test(`${o.name} ${o.parent?.name ?? ''}`)) right.push(o);
  });
  for (const o of right) o.removeFromParent();
  const pivot = new Group();
  pivot.add(src);
  pivot.rotation.x = -Math.PI / 2;
  const { group, size } = centered(pivot);
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mat = (mesh.material as MeshStandardMaterial).clone();
    const n = mat.name;
    if (n === 'White') mat.color.setHex(item.color);
    else if (n === 'Orange') mat.color.setHex(item.accent ?? item.color);
    mat.map = null;
    mesh.material = mat;
    mesh.castShadow = true;
  });
  const k = length / size.z;
  group.scale.setScalar(k);
  group.position.y = (size.y * k) / 2;
  const wrap = new Group();
  wrap.add(group);
  return wrap;
}

/** Bonnet ou chapeau importé : largeur `width`, base à y = 0 (posée sur le crâne). */
/** Orientation des chapeaux importés : leur face regarde +x dans le modèle d'origine. */
const HAT_YAW: Record<string, number> = { 'hat-cat': -Math.PI / 2, 'hat-frog': -Math.PI / 2 };
/** Point du modèle posé sur le haut du crâne (le chapka enveloppe la tête, oreillettes et cordelettes dessous). */
const HAT_RIM: Record<string, number> = { 'beanie-cap': 0.7 };
/** Largeur relative : le chapka doit envelopper la tête, pas la coiffer. */
const HAT_FIT: Record<string, number> = { 'beanie-cap': 1.2 };
/** Écrasement vertical : calotte du chapka ramenée aux proportions des têtes rondes du jeu. */
const HAT_SQUASH: Record<string, number> = { 'beanie-cap': 0.6 };

export function hatModel(item: GearItem, width: number) {
  const src = assets.gear(item.model!).clone(true);
  src.rotation.y += HAT_YAW[item.model!] ?? 0;
  const pivot = new Group();
  pivot.add(src);
  const { group, size } = centered(pivot);
  recolor(group, (n, c) => ({ color: item.tint?.[n] ?? c, roughness: 0.75 }));
  const k = (width * (HAT_FIT[item.model!] ?? 1)) / Math.max(size.x, size.z);
  const ky = k * (HAT_SQUASH[item.model!] ?? 1);
  group.scale.set(k, ky, k);
  group.position.y = (size.y * ky) / 2 - (HAT_RIM[item.model!] ?? 0) * size.y * ky;
  const wrap = new Group();
  wrap.add(group);
  return wrap;
}

let vestGeometry: { geo: BufferGeometry; size: Vector3 } | null = null;

/**
 * Veste sans manches tirée du modèle « Jacket » : on garde les triangles du buste
 * (manches retirées, elles flotteraient autour des bras animés).
 */
function vest() {
  if (vestGeometry) return vestGeometry;
  const src = assets.gear('jacket');
  src.updateMatrixWorld(true);
  let mesh: Mesh | null = null;
  src.traverse((o) => {
    if (!mesh && (o as Mesh).isMesh) mesh = o as Mesh;
  });
  const geo = toFloat((mesh as unknown as Mesh).geometry.clone()).applyMatrix4((mesh as unknown as Mesh).matrixWorld);
  // Manches le long de z dans le modèle d'origine : on remet les bras sur x.
  geo.applyMatrix4(new Matrix4().makeRotationY(Math.PI / 2));
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  // Largeur du buste mesurée sur le bas de la veste, sous les manches.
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

/** Veste ajustée à une boîte (largeur, hauteur, profondeur du buste). */
export function vestModel(item: GearItem, fit: Vector3) {
  const { geo, size } = vest();
  const mat = new MeshStandardMaterial({ color: item.color, roughness: 0.6, metalness: 0.05 });
  const mesh = new Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.scale.set(fit.x / size.x, fit.y / size.y, fit.z / size.z);
  const g = new Group();
  g.add(mesh);
  // Bande de couleur au niveau de la poitrine.
  if (item.accent) {
    const band = new Mesh(geo, new MeshStandardMaterial({ color: item.accent, roughness: 0.6 }));
    band.scale.copy(mesh.scale).multiply(new Vector3(1.02, 0.14, 1.03));
    band.position.y = fit.y * 0.2;
    g.add(band);
  }
  return g;
}

/**
 * Emprise d'un os dans l'espace du modèle : sommets dont l'os dominant est `bone`,
 * percentiles pour ignorer écharpes et accessoires.
 */
export function boneBox(model: Object3D, bone: Object3D, lo = 0.06, hi = 0.94): Box3 | null {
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
