import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  IcosahedronGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ProtoPart } from '../core/Assets';
import { createGlowMaterial, snowCover } from './materials';

export const propMaterial = snowCover(new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 }), 0.6);
export const propMaterialNoSnow = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
export const windowMaterial = createGlowMaterial(0xffb45a, 1.4);
export const bulbMaterials = [0xff4a3d, 0xffd24a, 0x3dff8b, 0x4ab6ff, 0xffffff].map((c) => createGlowMaterial(c, 2.2));
export const lampMaterial = createGlowMaterial(0xffc46b, 2.4);
/** Pièces éclairées derrière les vitres : non éclairées par la scène, toujours chaudes. */
export const interiorMaterial = new MeshBasicMaterial({ vertexColors: true });
export const shojiMaterial = createGlowMaterial(0xffe2b0, 0.9);
export const onsenMaterial = new MeshStandardMaterial({ color: 0x7fd3cf, roughness: 0.1, metalness: 0.1, emissive: 0x1f6f73, emissiveIntensity: 0.35 });
export const glassMaterial = new MeshStandardMaterial({ color: 0xfff0d8, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.18, depthWrite: false });
export const iceMaterial = new MeshStandardMaterial({
  color: 0x9fdcff,
  roughness: 0.12,
  metalness: 0.1,
  transparent: true,
  opacity: 0.82,
  emissive: 0x1d6fb0,
  emissiveIntensity: 0.35,
});
iceMaterial.userData.baseIntensity = 0.35;
export const goldMaterial = new MeshStandardMaterial({ color: 0xffc43a, metalness: 0.85, roughness: 0.25, emissive: 0xb8770a, emissiveIntensity: 0.6 });
goldMaterial.userData.baseIntensity = 0.6;
export const glowMaterials = [windowMaterial, lampMaterial, iceMaterial, goldMaterial, ...bulbMaterials];

const tmpM = new Matrix4();
const tmpQ = new Quaternion();
const tmpS = new Vector3();
const tmpP = new Vector3();
const tmpE = new Euler();

function part(
  g: BufferGeometry,
  color: number | Color,
  p: [number, number, number] = [0, 0, 0],
  r: [number, number, number] = [0, 0, 0],
  s: [number, number, number] = [1, 1, 1],
) {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const c = color instanceof Color ? color : new Color(color);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new BufferAttribute(col, 3));
  tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2]));
  tmpM.compose(tmpP.set(...p), tmpQ, tmpS.set(...s));
  geo.applyMatrix4(tmpM);
  return geo;
}

function merge(parts: BufferGeometry[]) {
  const g = mergeGeometries(parts, false)!;
  g.computeBoundingSphere();
  return g;
}

const WOOD = 0x7a4a2b;
const WOOD_DARK = 0x4f2f1c;
const WOOD_LIGHT = 0x9a6438;
const STONE = 0x8d8f96;
const SNOW = 0xf6f9ff;
const METAL = 0x5f6670;

export interface ChaletModel {
  body: BufferGeometry;
  windows: BufferGeometry;
  /** Vitres de façade et pièces éclairées derrière (murs, sol, plafond). */
  glass: BufferGeometry;
  interior: BufferGeometry;
  /** Emplacement de chaque pièce visible : centre du sol, largeur, profondeur. */
  rooms: { x: number; y: number; z: number; w: number; d: number }[];
  bulbs: Vector3[];
  size: Vector3;
}

export function buildChalet(w: number, depth: number, floors: number, variant: number): ChaletModel {
  const parts: BufferGeometry[] = [];
  const win: BufferGeometry[] = [];
  const glass: BufferGeometry[] = [];
  const inside: BufferGeometry[] = [];
  const rooms: ChaletModel['rooms'] = [];
  const bulbs: Vector3[] = [];
  // Façade avant en retrait : une pièce de RECESS mètres derrière chaque rangée de fenêtres.
  const RECESS = 1.6;
  const FACADE = 0.22;
  const baseH = 1.6;
  const floorH = 2.7;
  const wallH = baseH + floors * floorH;
  const wood = [WOOD, WOOD_LIGHT, 0x6b3f25][variant % 3];
  parts.push(part(new BoxGeometry(w + 0.3, baseH + 3, depth + 0.3), STONE, [0, (baseH - 3) / 2, 0]));
  const perRow = Math.max(2, Math.floor(w / 2.4));
  const winX = Array.from({ length: perRow }, (_, i) => -w / 2 + ((i + 0.5) * w) / perRow);
  const winY = Array.from({ length: floors }, (_, f) => baseH + f * floorH + floorH * 0.52);
  const HW = 0.5;
  const HH = 0.62;
  const logs = Math.round((floors * floorH) / 0.45);
  const logH = (floors * floorH) / logs;
  const coreD = depth - RECESS;
  const coreZ = -RECESS / 2;
  const frontZ = depth / 2 - FACADE / 2;
  for (let i = 0; i < logs; i++) {
    const y = baseH + (i + 0.5) * logH;
    const shade = new Color(wood).multiplyScalar(i % 2 ? 0.92 : 1.04);
    // Cœur plein, puis façade percée là où une rangée de rondins croise une fenêtre.
    parts.push(part(new BoxGeometry(w, logH + 0.01, coreD), shade, [0, y, coreZ]));
    for (const sx of [-1, 1]) parts.push(part(new BoxGeometry(FACADE, logH + 0.01, RECESS), shade, [sx * (w / 2 - FACADE / 2), y, depth / 2 - RECESS / 2]));
    const holed = winY.some((wy) => Math.abs(y - wy) < HH + logH / 2 - 0.02);
    const cuts = holed ? winX.map((x) => [x - HW, x + HW]) : [];
    let from = -w / 2;
    for (const [a, b] of [...cuts, [w / 2, w / 2]]) {
      if (a - from > 0.01) parts.push(part(new BoxGeometry(a - from, logH + 0.01, FACADE), shade, [(from + a) / 2, y, frontZ]));
      from = b;
    }
  }
  // Ouvertures alignées sur les rondins percés.
  const holeY = winY.map((wy) => {
    const rows = Array.from({ length: logs }, (_, i) => baseH + (i + 0.5) * logH).filter((y) => Math.abs(y - wy) < HH + logH / 2 - 0.02);
    return { lo: rows[0] - logH / 2, hi: rows[rows.length - 1] + logH / 2 };
  });
  const roomBack = depth / 2 - RECESS;
  const warm = 0xf2bd84;
  for (let f = 0; f < floors; f++) {
    const floorY = baseH + f * floorH;
    const ceil = floorY + floorH;
    const mid = (floorY + ceil) / 2;
    const inner = w - FACADE * 2;
    const zc = (roomBack + depth / 2 - FACADE) / 2;
    const rd = depth / 2 - FACADE - roomBack;
    inside.push(part(new BoxGeometry(inner, floorH, 0.04), warm, [0, mid, roomBack + 0.02]));
    inside.push(part(new BoxGeometry(inner, 0.95, 0.05), 0xa8683c, [0, floorY + 0.48, roomBack + 0.05]));
    for (const x of winX) inside.push(part(new BoxGeometry(0.7, 0.5, 0.03), 0x8a3a2a, [x - 0.2, floorY + 1.75, roomBack + 0.06]));
    inside.push(part(new BoxGeometry(inner, 0.06, rd), 0x9a6a44, [0, floorY + 0.03, zc]));
    inside.push(part(new BoxGeometry(inner, 0.06, rd), 0xf2e2c8, [0, ceil - 0.03, zc]));
    for (const sx of [-1, 1]) inside.push(part(new BoxGeometry(0.04, floorH, rd), warm, [sx * (inner / 2 - 0.02), mid, zc]));
    // Cloisons entre fenêtres : une pièce par fenêtre.
    for (let i = 1; i < perRow; i++) {
      const x = -w / 2 + (i * w) / perRow;
      inside.push(part(new BoxGeometry(0.06, floorH, rd), 0xf3cfa0, [x, mid, zc]));
    }
    for (const x of winX) rooms.push({ x, y: floorY + 0.06, z: zc, w: w / perRow - 0.2, d: rd });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(part(new BoxGeometry(0.35, wallH, 0.35), WOOD_DARK, [(sx * w) / 2, wallH / 2, (sz * depth) / 2]));
  }
  for (let f = 0; f < floors; f++) {
    const y = winY[f];
    const { lo, hi } = holeY[f];
    const hy = (lo + hi) / 2;
    const hh = hi - lo;
    for (const x of winX) {
      // Cadre, croisillons, vitre et volets autour de la vraie ouverture.
      const fz = depth / 2 + 0.02;
      parts.push(part(new BoxGeometry(HW * 2 + 0.24, 0.12, 0.1), WOOD_DARK, [x, hi + 0.06, fz]));
      parts.push(part(new BoxGeometry(HW * 2 + 0.34, 0.14, 0.24), WOOD_DARK, [x, lo - 0.07, fz + 0.06]));
      for (const sx of [-1, 1]) parts.push(part(new BoxGeometry(0.12, hh + 0.24, 0.1), WOOD_DARK, [x + sx * (HW + 0.06), hy, fz]));
      parts.push(part(new BoxGeometry(0.05, hh, 0.05), WOOD_DARK, [x, hy, depth / 2 - FACADE / 2]));
      parts.push(part(new BoxGeometry(HW * 2, 0.05, 0.05), WOOD_DARK, [x, hy + hh * 0.12, depth / 2 - FACADE / 2]));
      glass.push(part(new BoxGeometry(HW * 2, hh, 0.02), 0xffffff, [x, hy, depth / 2 - FACADE / 2 - 0.03]));
      parts.push(part(new BoxGeometry(0.42, hh + 0.05, 0.07), 0x2e5a3c, [x - HW - 0.34, hy, fz + 0.03]));
      parts.push(part(new BoxGeometry(0.42, hh + 0.05, 0.07), 0x2e5a3c, [x + HW + 0.34, hy, fz + 0.03]));
    }
    for (const sx of [-1, 1]) {
      win.push(part(new BoxGeometry(0.08, 1.0, 0.85), 0xffffff, [(sx * (w / 2 + 0.03)), y, 0]));
    }
  }
  parts.push(part(new BoxGeometry(1.1, 2.0, 0.1), WOOD_DARK, [0, 1.0, depth / 2 + 0.2]));
  if (floors >= 1) {
    const by = baseH + floorH - 0.1;
    parts.push(part(new BoxGeometry(w + 0.4, 0.18, 1.3), WOOD_DARK, [0, by, depth / 2 + 0.65]));
    const n = Math.floor(w / 0.32);
    for (let i = 0; i <= n; i++) {
      parts.push(part(new BoxGeometry(0.1, 0.9, 0.06), WOOD_LIGHT, [-w / 2 - 0.1 + (i * (w + 0.2)) / n, by + 0.5, depth / 2 + 1.27]));
    }
    parts.push(part(new BoxGeometry(w + 0.4, 0.12, 0.12), WOOD_DARK, [0, by + 0.98, depth / 2 + 1.27]));
    parts.push(part(new BoxGeometry(w + 0.45, 0.1, 0.2), SNOW, [0, by + 1.08, depth / 2 + 1.27]));
    for (let i = 0; i < n; i += 2) bulbs.push(new Vector3(-w / 2 + (i * (w + 0.2)) / n, by + 0.9, depth / 2 + 1.36));
  }
  const pitch = 0.5 + (variant % 2) * 0.08;
  const roofHalf = w / 2 + 1.0;
  const roofLen = depth + 2.2;
  const rise = Math.tan(pitch) * roofHalf;
  const slab = Math.hypot(roofHalf, rise);
  for (const sx of [-1, 1]) {
    const cx = (sx * roofHalf) / 2;
    const cy = wallH + rise / 2;
    parts.push(part(new BoxGeometry(slab + 0.1, 0.3, roofLen), WOOD_DARK, [cx, cy, 0], [0, 0, -sx * pitch]));
    parts.push(part(new BoxGeometry(slab + 0.05, 0.42, roofLen + 0.15), SNOW, [cx - sx * 0.02, cy + 0.33, 0], [0, 0, -sx * pitch]));
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      bulbs.push(new Vector3(sx * roofHalf * (1 - t), wallH - 0.15 + rise * t, roofLen / 2 + 0.05));
    }
  }
  const gable = new Shape();
  gable.moveTo(-w / 2, 0);
  gable.lineTo(w / 2, 0);
  gable.lineTo(0, Math.tan(pitch) * (w / 2));
  gable.closePath();
  const gableGeo = new ExtrudeGeometry(gable, { depth: depth, bevelEnabled: false });
  parts.push(part(gableGeo, new Color(wood).multiplyScalar(0.95), [0, wallH, -depth / 2]));
  win.push(part(new BoxGeometry(0.8, 0.8, 0.08), 0xffffff, [0, wallH + 0.9, depth / 2 + 0.03]));
  parts.push(part(new BoxGeometry(0.8, 2.4, 0.8), STONE, [w * 0.22, wallH + rise * 0.7, -depth * 0.2]));
  parts.push(part(new BoxGeometry(0.95, 0.25, 0.95), SNOW, [w * 0.22, wallH + rise * 0.7 + 1.25, -depth * 0.2]));
  return {
    body: merge(parts),
    windows: merge(win),
    glass: merge(glass),
    interior: merge(inside),
    rooms,
    bulbs,
    size: new Vector3(w + 2, wallH + rise + 1, depth + 3),
  };
}

/**
 * Maison japonaise (minka / ryokan) : poteaux sombres, soubassement de pierre, murs blancs,
 * panneaux shoji éclairés et toit de tuiles à quatre pans aux rives relevées, couvert de neige.
 */
export function buildMinka(w: number, d: number, variant: number) {
  const parts: BufferGeometry[] = [];
  const shoji: BufferGeometry[] = [];
  const WALL_H = 3.1;
  const DARK = [0x3a2418, 0x2b1d14, 0x4a2e1c][variant % 3];
  const TILE = [0x3d4450, 0x4b3a33, 0x333a44][variant % 3];
  parts.push(part(new BoxGeometry(w + 0.6, 0.7, d + 0.6), 0x8b8680, [0, 0.0, 0]));
  parts.push(part(new BoxGeometry(w, WALL_H, d), 0xf1ece2, [0, 0.35 + WALL_H / 2, 0]));
  // Engawa : coursive de bois devant la façade.
  parts.push(part(new BoxGeometry(w + 0.4, 0.14, 1.2), 0x7a5232, [0, 0.62, d / 2 + 0.6]));
  const posts = Math.max(3, Math.round(w / 1.8));
  for (let i = 0; i <= posts; i++) {
    const x = -w / 2 + (i * w) / posts;
    for (const z of [-d / 2, d / 2]) parts.push(part(new BoxGeometry(0.22, WALL_H, 0.22), DARK, [x, 0.35 + WALL_H / 2, z]));
    if (i < posts) {
      const cx = x + w / posts / 2;
      const pw = w / posts - 0.3;
      // Shoji : papier éclairé de l'intérieur, croisillons sombres.
      shoji.push(part(new BoxGeometry(pw, 2.1, 0.05), 0xffffff, [cx, 1.55, d / 2 + 0.02]));
      for (let k = 1; k < 4; k++) parts.push(part(new BoxGeometry(0.04, 2.1, 0.07), DARK, [cx - pw / 2 + (k * pw) / 4, 1.55, d / 2 + 0.04]));
      for (let k = 1; k < 4; k++) parts.push(part(new BoxGeometry(pw, 0.04, 0.07), DARK, [cx, 0.5 + (k * 2.1) / 4, d / 2 + 0.04]));
    }
  }
  for (const z of [-d / 2, d / 2]) parts.push(part(new BoxGeometry(w + 0.2, 0.22, 0.24), DARK, [0, 0.35 + WALL_H, z]));
  for (const x of [-w / 2, w / 2]) parts.push(part(new BoxGeometry(0.24, 0.22, d + 0.2), DARK, [x, 0.35 + WALL_H, 0]));
  // Toit à quatre pans : quatre couches qui rétrécissent, rives relevées aux angles.
  const base = 0.35 + WALL_H + 0.1;
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const lw = (w + 2.4) * (1 - t * 0.78);
    const ld = (d + 2.4) * (1 - t * 0.78);
    const y = base + i * 0.55;
    parts.push(part(new BoxGeometry(lw, 0.32, ld), TILE, [0, y, 0]));
    parts.push(part(new BoxGeometry(lw - 0.3, 0.2, ld - 0.3), SNOW, [0, y + 0.24, 0]));
  }
  parts.push(part(new BoxGeometry((w + 2.4) * 0.3, 0.35, 0.4), TILE, [0, base + layers * 0.55, 0]));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(part(new BoxGeometry(0.5, 0.18, 0.5), TILE, [sx * (w / 2 + 1.25), base + 0.22, sz * (d / 2 + 1.25)], [sz * 0.35, 0, -sx * 0.35]));
  }
  // Noren rouge à l'entrée.
  parts.push(part(new BoxGeometry(1.4, 0.7, 0.03), 0xb3262e, [0, 2.75, d / 2 + 0.25]));
  return { body: merge(parts), shoji: merge(shoji), size: new Vector3(w + 2.4, base + 2.6, d + 2.4) };
}

/** Bassin d'onsen : cylindre de pierre unitaire, son sommet forme la margelle sous l'eau. */
export function buildOnsenWall() {
  return merge([part(new CylinderGeometry(1, 1.05, 1, 14), 0x77736d)]);
}

export function buildPylon(height: number) {
  const parts = [
    part(new CylinderGeometry(0.35, 0.55, height, 10), METAL, [0, height / 2, 0]),
    part(new BoxGeometry(4.6, 0.35, 0.5), METAL, [0, height, 0]),
    part(new BoxGeometry(1.2, 0.6, 1.2), STONE, [0, 0.3, 0]),
    part(new CylinderGeometry(0.4, 0.4, 0.2, 12), 0x30343a, [-2.1, height - 0.1, 0], [Math.PI / 2, 0, 0]),
    part(new CylinderGeometry(0.4, 0.4, 0.2, 12), 0x30343a, [2.1, height - 0.1, 0], [Math.PI / 2, 0, 0]),
    part(new BoxGeometry(0.2, 0.3, 0.2), 0xd63a2e, [0, height + 0.3, 0]),
  ];
  return merge(parts);
}

export function buildChair() {
  const red = 0xc8352b;
  return merge([
    part(new CylinderGeometry(0.05, 0.05, 2.2, 6), METAL, [0, -1.1, 0]),
    part(new BoxGeometry(1.6, 0.12, 0.6), red, [0, -2.2, 0.15]),
    part(new BoxGeometry(1.6, 0.7, 0.1), red, [0, -1.85, -0.12]),
    part(new BoxGeometry(1.7, 0.06, 0.06), METAL, [0, -1.5, 0.35]),
  ]);
}

export function buildMarkerPole(color: number) {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    parts.push(part(new CylinderGeometry(0.06, 0.06, 0.4, 6), i % 2 ? 0x1b1b1f : color, [0, 0.2 + i * 0.4, 0]));
  }
  return merge(parts);
}

/** Filet de sécurité orange (poteaux + bandes). */
export function buildSafetyNet(len: number) {
  const parts: BufferGeometry[] = [];
  const n = Math.max(2, Math.round(len / 3));
  for (let i = 0; i <= n; i++) parts.push(part(new CylinderGeometry(0.05, 0.05, 1.8, 5), 0x2a2a2a, [0, 0.9, -len / 2 + (i * len) / n]));
  for (let k = 0; k < 4; k++) parts.push(part(new BoxGeometry(0.03, 0.12, len), 0xff6a1a, [0, 0.45 + k * 0.38, 0]));
  return merge(parts);
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function drawDifficulty(ctx: CanvasRenderingContext2D, level: 1 | 2 | 3, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = level === 1 ? '#1f9d55' : level === 2 ? '#1d5fd1' : '#111';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = r * 0.14;
  ctx.beginPath();
  if (level === 1) ctx.arc(0, 0, r, 0, Math.PI * 2);
  else if (level === 2) ctx.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
  else {
    ctx.moveTo(0, -r * 1.1);
    ctx.lineTo(r * 1.1, 0);
    ctx.lineTo(0, r * 1.1);
    ctx.lineTo(-r * 1.1, 0);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function buildSign(title: string, level: 1 | 2 | 3) {
  const tex = canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = '#f4efe6';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 242);
    drawDifficulty(ctx, level, 100, 128, 58);
    ctx.fillStyle = '#1c1c22';
    ctx.font = '700 64px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 190, 128, 300);
  });
  const board = new MeshStandardMaterial({ map: tex, roughness: 0.7 });
  const post = part(new BoxGeometry(0.16, 2.6, 0.16), WOOD_DARK, [0, 1.3, -0.08]);
  const back = part(new BoxGeometry(2.05, 1.05, 0.08), WOOD, [0, 2.35, -0.05]);
  const front = new BoxGeometry(2, 1, 0.02);
  front.translate(0, 2.35, 0.01);
  const snowCap = part(new BoxGeometry(2.1, 0.12, 0.2), SNOW, [0, 2.92, -0.04]);
  return [
    { geometry: merge([post, back, snowCap]), material: propMaterial as Material },
    { geometry: front, material: board as Material },
  ] satisfies ProtoPart[];
}

/** Banderole de départ / d'arrivée en arche. */
export function buildArch(label: string, width: number, accent: string) {
  const tex = canvasTexture(1024, 160, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 1024, 0);
    g.addColorStop(0, accent);
    g.addColorStop(1, '#7a1020');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 160);
    for (let x = 0; x < 1024; x += 64) {
      ctx.fillStyle = (x / 64) % 2 ? '#fff' : '#111';
      ctx.fillRect(x, 0, 64, 16);
      ctx.fillStyle = (x / 64) % 2 ? '#111' : '#fff';
      ctx.fillRect(x, 144, 64, 16);
    }
    ctx.fillStyle = '#fff';
    ctx.font = '800 92px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 512, 84);
  });
  const H = 6;
  const frame = merge([
    part(new BoxGeometry(0.5, H, 0.5), WOOD_DARK, [-width / 2, H / 2, 0]),
    part(new BoxGeometry(0.5, H, 0.5), WOOD_DARK, [width / 2, H / 2, 0]),
    part(new BoxGeometry(width + 0.8, 0.3, 0.6), WOOD_DARK, [0, H + 0.15, 0]),
    part(new BoxGeometry(width + 0.9, 0.25, 0.7), SNOW, [0, H + 0.42, 0]),
    part(new ConeGeometry(0.5, 1.2, 6), 0x1e5e3a, [-width / 2, H + 0.9, 0]),
    part(new ConeGeometry(0.5, 1.2, 6), 0x1e5e3a, [width / 2, H + 0.9, 0]),
  ]);
  const banner = new BoxGeometry(width - 0.6, (width - 0.6) * (160 / 1024), 0.05);
  banner.translate(0, H - 0.9, 0.2);
  const bannerMat = new MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 });
  return [
    { geometry: frame, material: propMaterial as Material },
    { geometry: banner, material: bannerMat as Material },
  ] satisfies ProtoPart[];
}

export function buildBridge(span: number, height: number) {
  const parts: BufferGeometry[] = [];
  const deckW = 3;
  for (const sx of [-1, 1]) {
    parts.push(part(new BoxGeometry(2.2, height + 4, deckW + 1), STONE, [(sx * span) / 2, (height - 4) / 2, 0]));
  }
  const planks = Math.round(span / 0.5);
  for (let i = 0; i < planks; i++) {
    const x = -span / 2 + (i + 0.5) * (span / planks);
    parts.push(part(new BoxGeometry(span / planks - 0.04, 0.18, deckW), i % 2 ? WOOD : WOOD_LIGHT, [x, height, 0]));
  }
  parts.push(part(new BoxGeometry(span + 2, 0.5, 0.35), WOOD_DARK, [0, height - 0.35, -deckW / 2 + 0.2]));
  parts.push(part(new BoxGeometry(span + 2, 0.5, 0.35), WOOD_DARK, [0, height - 0.35, deckW / 2 - 0.2]));
  for (const sz of [-1, 1]) {
    parts.push(part(new BoxGeometry(span + 2, 0.12, 0.12), WOOD_DARK, [0, height + 1.1, (sz * deckW) / 2]));
    for (let i = 0; i <= span / 1.5; i++) {
      parts.push(part(new BoxGeometry(0.12, 1.1, 0.12), WOOD_DARK, [-span / 2 + i * 1.5, height + 0.55, (sz * deckW) / 2]));
    }
  }
  parts.push(part(new BoxGeometry(span, 0.15, deckW - 0.4), SNOW, [0, height + 0.16, 0]));
  const bulbs: Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const x = -span / 2 + t * span;
    bulbs.push(new Vector3(x, height - 0.7 - Math.sin(t * Math.PI) * 0.6, deckW / 2 + 0.1));
  }
  return { body: merge(parts), bulbs };
}

export function buildTunnelSegment(width: number, length: number, seed: number) {
  const g = new CylinderGeometry(width / 2 + 1.6, width / 2 + 1.6, length, 18, 6, true, -Math.PI / 2, Math.PI);
  g.rotateX(Math.PI / 2);
  g.rotateZ(0);
  const pos = g.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 0.9 + seed) * Math.cos(v.z * 0.7 + seed * 2) * 0.6 + Math.sin(v.y * 1.7 + v.z) * 0.3;
    const r = Math.hypot(v.x, v.y);
    const k = (r + n) / r;
    pos.setXYZ(i, v.x * k, Math.max(-0.4, v.y * k * 1.12), v.z);
  }
  g.computeVertexNormals();
  const rock = part(g, 0x6c7a8f);
  const outer = new CylinderGeometry(width / 2 + 3.2, width / 2 + 3.6, length + 0.4, 14, 1, true, -Math.PI / 2, Math.PI);
  outer.rotateX(Math.PI / 2);
  const snow = part(outer, SNOW, [0, 0.2, 0], [0, 0, 0], [1, 1.1, 1]);
  const body = merge([rock, snow]);
  const lights: BufferGeometry[] = [];
  for (let z = -length / 2 + 2; z < length / 2; z += 4) {
    lights.push(part(new BoxGeometry(0.5, 0.12, 1.4), 0xffffff, [0, (width / 2 + 1.1) * 1.08, z]));
  }
  return { body, lights: merge(lights) };
}

export const doubleSideProp = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide });

export function buildIceBlock(seed: number) {
  const g = new IcosahedronGeometry(1, 0);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const k = 0.75 + 0.35 * Math.abs(Math.sin(i * 12.9898 + seed * 78.233));
    pos.setXYZ(i, pos.getX(i) * 1.1 * k, Math.max(0, pos.getY(i) + 0.9) * 1.25 * k, pos.getZ(i) * 0.9 * k);
  }
  g.computeVertexNormals();
  return g;
}

export function buildBanner(width: number) {
  const H = 1.55;
  const frame = merge([
    part(new CylinderGeometry(0.12, 0.12, H + 1.2, 8), 0xb52a2a, [-width / 2, (H + 1.2) / 2, 0]),
    part(new CylinderGeometry(0.12, 0.12, H + 1.2, 8), 0xb52a2a, [width / 2, (H + 1.2) / 2, 0]),
    part(new BoxGeometry(width, 0.5, 0.12), 0xf4f1ea, [0, H + 0.3, 0]),
    part(new BoxGeometry(width, 0.1, 0.14), 0xb52a2a, [0, H + 0.04, 0]),
    part(new BoxGeometry(width, 0.1, 0.14), 0xb52a2a, [0, H + 0.56, 0]),
  ]);
  const bulbs: Vector3[] = [];
  for (let i = 0; i <= 12; i++) bulbs.push(new Vector3(-width / 2 + (i * width) / 12, H + 0.3, 0.1));
  return { frame, bulbs, height: H };
}

/** Tremplin de neige (kicker). */
export function buildKicker(width: number, length: number, height: number) {
  // Même profil que la physique du joueur : h = height · u².
  const s = new Shape();
  s.moveTo(0, -0.3);
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    s.lineTo(u * length, height * u * u);
  }
  s.lineTo(length + 0.6, height);
  s.lineTo(length + 1.2, -0.3);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.15, bevelSegments: 1 });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2);
  const snow = part(g, 0xf7fbff);
  const lip = part(new BoxGeometry(width, 0.08, 0.25), 0xff6a1a, [0, height + 0.05, -length - 0.1]);
  return merge([snow, lip]);
}

export function buildStar() {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.22 : 0.55;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  g.translate(0, 0, -0.07);
  g.computeVertexNormals();
  return g;
}

/** Chevron de vitesse posé sur la neige. */
export function buildBoostPad() {
  const s = new Shape();
  s.moveTo(-1.1, 0);
  s.lineTo(0, -1.1);
  s.lineTo(1.1, 0);
  s.lineTo(1.1, 0.5);
  s.lineTo(0, -0.6);
  s.lineTo(-1.1, 0.5);
  s.closePath();
  const one = new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
  one.rotateX(-Math.PI / 2);
  const parts = [0, 1].map((i) => one.clone().translate(0, 0.04, i * 1.1 - 0.4));
  return merge(parts);
}

export function buildSki(color = 0xd8282f) {
  const g = new BoxGeometry(0.15, 0.05, 1.9, 1, 1, 10);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z < -0.55) pos.setY(i, pos.getY(i) + Math.pow((-z - 0.55) / 0.33, 2) * 0.09);
    if (z > 0.75) pos.setY(i, pos.getY(i) + (z - 0.75) * 0.12);
  }
  g.computeVertexNormals();
  return merge([
    part(g, color),
    part(new BoxGeometry(0.1, 0.07, 0.3), 0x222428, [0, 0.05, 0.05]),
  ]);
}

export function buildSnowboard(color = 0x1b8fd6) {
  const s = new Shape();
  const L = 0.72;
  const W = 0.14;
  s.moveTo(-W, -L);
  s.quadraticCurveTo(0, -L - 0.12, W, -L);
  s.lineTo(W * 0.92, L);
  s.quadraticCurveTo(0, L + 0.12, -W * 0.92, L);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 });
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return merge([
    part(g, color),
    part(new BoxGeometry(0.24, 0.06, 0.16), 0x202226, [0, 0.04, -0.24]),
    part(new BoxGeometry(0.24, 0.06, 0.16), 0x202226, [0, 0.04, 0.24]),
    part(new BoxGeometry(0.06, 0.012, 1.2), 0xffffff, [0, 0.005, 0]),
  ]);
}

export function buildSkiPole() {
  return merge([
    part(new CylinderGeometry(0.012, 0.012, 1.05, 5), 0xc9ccd2, [0, -0.5, 0]),
    part(new CylinderGeometry(0.022, 0.022, 0.16, 6), 0x1b1b1f, [0, 0.04, 0]),
    part(new CylinderGeometry(0.07, 0.07, 0.01, 8), 0x1b1b1f, [0, -0.92, 0]),
  ]);
}

export function buildBeanie(color: number) {
  const dome = new SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  return merge([
    part(dome, color, [0, 0, 0], [0, 0, 0], [1.18, 1.05, 1.15]),
    part(new CylinderGeometry(0.225, 0.225, 0.08, 14), 0xf4f1ea, [0, 0.01, 0]),
    part(new SphereGeometry(0.075, 8, 6), 0xf4f1ea, [0, 0.21, 0]),
  ]);
}


/** Ampoule de guirlande. */
export const bulbGeometry = new SphereGeometry(0.09, 6, 4);

/** Rampe de neige droite qui mène sur le toit d'une dameuse. */
export function buildRamp(width: number, length: number, height: number) {
  const s = new Shape();
  s.moveTo(0, -0.3);
  s.lineTo(0, 0);
  s.lineTo(length, height);
  s.lineTo(length, -0.3);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.15, bevelSegments: 1 });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2);
  return merge([part(g, 0xf7fbff)]);
}

/** Chenille : bande arrondie, galets, barbotin et crampons. */
function groomerTrack(x: number, L: number) {
  const h = 0.95;
  const r = h / 2;
  const shape = new Shape();
  shape.absarc(-(L / 2 - r), r, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  shape.absarc(L / 2 - r, r, r, -Math.PI / 2, Math.PI / 2, false);
  const belt = new ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false, curveSegments: 8 });
  belt.translate(0, 0, -0.3);
  belt.rotateY(Math.PI / 2);
  const parts = [part(belt, 0x1d1f24, [x, 0, 0])];
  const side = Math.sign(x);
  for (let i = 0; i < 5; i++) {
    const z = -L / 2 + r + (i * (L - 2 * r)) / 4;
    parts.push(part(new CylinderGeometry(0.3, 0.3, 0.08, 12), 0x8e959e, [x + side * 0.31, r, z], [0, 0, Math.PI / 2]));
    parts.push(part(new CylinderGeometry(0.1, 0.1, 0.1, 8), 0xd6342c, [x + side * 0.35, r, z], [0, 0, Math.PI / 2]));
  }
  for (let z = -L / 2 + r; z <= L / 2 - r + 0.01; z += 0.38) {
    parts.push(part(new BoxGeometry(0.66, 0.06, 0.1), 0x3a3d44, [x, 0.02, z]));
    parts.push(part(new BoxGeometry(0.66, 0.06, 0.1), 0x3a3d44, [x, h - 0.02, z]));
  }
  return parts;
}

/**
 * Dameuse (modèle maison) : chenilles, cabine vitrée, lame à l'avant, fraise et peigne à l'arrière.
 * Le toit plat (hauteur `roof`) se parcourt à ski, l'avant pointe vers l'aval (-z).
 */
export function buildGroomer(length: number, roof: number) {
  const L = length;
  const RED = 0xd6342c;
  const GLASS = 0x1b2a3a;
  const deck = roof - 0.16;
  const hullTop = 1.35;
  const cabL = L * 0.42;
  const cabZ = -L / 2 + 0.35 + cabL / 2;
  const blade = new Shape();
  blade.moveTo(0, 0);
  blade.quadraticCurveTo(0.45, 0.55, 0.12, 1.25);
  blade.lineTo(0.02, 1.25);
  blade.quadraticCurveTo(0.3, 0.6, -0.1, 0.05);
  blade.closePath();
  const bladeGeo = new ExtrudeGeometry(blade, { depth: 3.3, bevelEnabled: false, curveSegments: 6 });
  bladeGeo.translate(0, 0, -1.65);
  bladeGeo.rotateY(Math.PI / 2);
  bladeGeo.rotateY(Math.PI);
  return merge([
    ...groomerTrack(-0.95, L - 0.6),
    ...groomerTrack(0.95, L - 0.6),
    // Caisse et capot.
    part(new BoxGeometry(2.0, hullTop - 0.75, L - 0.5), RED, [0, 0.75 + (hullTop - 0.75) / 2, 0]),
    part(new BoxGeometry(2.36, 0.12, L - 0.3), 0x2b2e35, [0, hullTop, 0]),
    // Cabine vitrée à l'avant, caisson moteur à l'arrière.
    part(new BoxGeometry(2.2, deck - hullTop, cabL), GLASS, [0, (deck + hullTop) / 2, cabZ]),
    ...[-1.08, 1.08].flatMap((x) => [
      part(new BoxGeometry(0.08, deck - hullTop, 0.12), 0xf1f3f6, [x, (deck + hullTop) / 2, cabZ - cabL / 2]),
      part(new BoxGeometry(0.08, deck - hullTop, 0.12), 0xf1f3f6, [x, (deck + hullTop) / 2, cabZ]),
      part(new BoxGeometry(0.08, deck - hullTop, 0.12), 0xf1f3f6, [x, (deck + hullTop) / 2, cabZ + cabL / 2]),
    ]),
    part(new BoxGeometry(2.22, 0.1, cabL + 0.05), 0xf1f3f6, [0, hullTop + 0.08, cabZ]),
    part(new BoxGeometry(2.2, deck - hullTop, L - cabL - 0.9), RED, [0, (deck + hullTop) / 2, cabZ + cabL / 2 + (L - cabL - 0.9) / 2]),
    ...[0, 1, 2, 3].map((i) => part(new BoxGeometry(2.22, 0.05, 0.5), 0x9a2520, [0, hullTop + 0.3 + i * 0.22, L / 2 - 1.1])),
    part(new BoxGeometry(2.24, 0.1, L - 0.6), 0xf1f3f6, [0, hullTop + 0.55, cabZ + cabL / 2 + (L - cabL - 0.9) / 2 - 0.2], [0, 0, 0], [1, 1, 0.01 + (L - cabL - 0.9) / (L - 0.6)]),
    // Toit praticable et rampe de phares.
    part(new BoxGeometry(2.4, 0.16, L - 0.2), 0xe9edf3, [0, roof - 0.08, 0]),
    part(new BoxGeometry(1.9, 0.14, 0.14), 0x2b2e35, [0, roof - 0.26, -L / 2 + 0.2]),
    ...[-0.75, -0.25, 0.25, 0.75].map((x) => part(new BoxGeometry(0.28, 0.16, 0.08), 0xfff3c4, [x, roof - 0.26, -L / 2 + 0.12])),
    ...[-1.12, 1.12].map((x) => part(new CylinderGeometry(0.09, 0.11, 0.16, 8), 0xff8a1a, [x, roof + 0.06, -L / 2 + 0.25])),
    part(new CylinderGeometry(0.07, 0.07, 0.9, 8), 0x55595f, [0.8, roof - 0.1, L / 2 - 0.9]),
    // Phares bas, lame et vérins.
    ...[-0.75, 0.75].map((x) => part(new BoxGeometry(0.34, 0.2, 0.08), 0xfff3c4, [x, hullTop - 0.2, -L / 2 + 0.22])),
    part(bladeGeo, 0xf2c230, [0, 0.02, -L / 2 - 0.55]),
    ...[-0.6, 0.6].map((x) => part(new BoxGeometry(0.14, 0.14, 0.9), 0x55595f, [x, 0.75, -L / 2 - 0.05], [-0.35, 0, 0])),
    // Fraise et peigne à l'arrière.
    part(new CylinderGeometry(0.42, 0.42, 2.6, 14), 0x8e959e, [0, 0.42, L / 2 + 0.25], [0, 0, Math.PI / 2]),
    part(new BoxGeometry(2.7, 0.5, 0.75), RED, [0, 0.72, L / 2 + 0.25]),
    part(new BoxGeometry(2.6, 0.05, 0.7), 0x2b2e35, [0, 0.08, L / 2 + 0.85], [0.35, 0, 0]),
  ]);
}

/** Aimant à flocons (bonus). */
export function buildMagnet() {
  const arc = new TorusGeometry(0.34, 0.12, 8, 16, Math.PI);
  arc.rotateZ(Math.PI);
  return merge([
    part(arc, 0xd8282f),
    part(new BoxGeometry(0.24, 0.26, 0.24), 0xe6e9ef, [-0.34, 0.12, 0]),
    part(new BoxGeometry(0.24, 0.26, 0.24), 0xe6e9ef, [0.34, 0.12, 0]),
  ]);
}

/** Traîneau volant (bonus). */
export function buildSleighIcon() {
  return merge([
    part(new BoxGeometry(0.7, 0.32, 0.9), 0xc8202f, [0, 0.3, 0]),
    part(new BoxGeometry(0.72, 0.4, 0.2), 0xc8202f, [0, 0.5, 0.36]),
    part(new BoxGeometry(0.06, 0.06, 1.1), 0xf2c230, [-0.3, 0.06, -0.05]),
    part(new BoxGeometry(0.06, 0.06, 1.1), 0xf2c230, [0.3, 0.06, -0.05]),
    part(new BoxGeometry(0.06, 0.24, 0.06), 0xf2c230, [-0.3, 0.16, -0.3]),
    part(new BoxGeometry(0.06, 0.24, 0.06), 0xf2c230, [0.3, 0.16, -0.3]),
  ]);
}

/** Bottes à ressort (bonus). */
export function buildBoots() {
  const boot = (x: number) => [
    part(new BoxGeometry(0.26, 0.42, 0.3), 0x2e9e5b, [x, 0.42, 0.04]),
    part(new BoxGeometry(0.28, 0.16, 0.52), 0x2e9e5b, [x, 0.22, -0.06]),
    part(new CylinderGeometry(0.1, 0.1, 0.16, 8), 0xf2c230, [x, 0.08, -0.04]),
    part(new BoxGeometry(0.3, 0.05, 0.54), 0xf2c230, [x, 0.0, -0.06]),
  ];
  return merge([...boot(-0.18), ...boot(0.18)]);
}



