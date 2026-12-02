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
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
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
export const onsenMaterial = new MeshStandardMaterial({ color: 0x7fd3cf, roughness: 0.1, metalness: 0.1, emissive: 0x1f6f73, emissiveIntensity: 0.35 });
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

const WOOD_DARK = 0x4f2f1c;
const STONE = 0x8d8f96;
const SNOW = 0xf6f9ff;
const METAL = 0x5f6670;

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

/** Banderole de départ / d'arrivée en arche. */
/** Arche de départ / d'arrivée : cadre importé (gonflable) si fourni, banderole de texte dessous. */
export function buildArch(label: string, width: number, accent: string, frameParts?: ProtoPart[]) {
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
  banner.translate(0, H - 0.9, frameParts ? 0 : 0.2);
  const bannerMat = new MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 });
  bannerMat.side = DoubleSide;
  return [
    ...(frameParts ?? [{ geometry: frame, material: propMaterial as Material }]),
    { geometry: banner, material: bannerMat as Material },
  ] satisfies ProtoPart[];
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

export function buildSkiPole() {
  return merge([
    part(new CylinderGeometry(0.012, 0.012, 1.05, 5), 0xc9ccd2, [0, -0.5, 0]),
    part(new CylinderGeometry(0.022, 0.022, 0.16, 6), 0x1b1b1f, [0, 0.04, 0]),
    part(new CylinderGeometry(0.07, 0.07, 0.01, 8), 0x1b1b1f, [0, -0.92, 0]),
  ]);
}

/** Ampoule de guirlande. */
export const bulbGeometry = new SphereGeometry(0.09, 6, 4);

/** Rampe de neige droite qui mène sur le toit d'une dameuse. */

/** Plaque d'accélération : deux chevrons lumineux au ras de la neige. */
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
