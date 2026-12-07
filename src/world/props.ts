import { DISPLAY_FONT } from '../core/Assets';
import {
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Material,
} from 'three';
import type { ProtoPart } from '../core/Assets';
import { createGlowMaterial } from './materials';

export const windowMaterial = createGlowMaterial(0xffb45a, 1.4);
export const bulbMaterials = [0xff4a3d, 0xffd24a, 0x3dff8b, 0x4ab6ff, 0xffffff].map((c) => createGlowMaterial(c, 2.2));
export const lampMaterial = createGlowMaterial(0xffc46b, 2.4);
/** Tunnel bulbs stay lit at any hour: not in `glowMaterials`. */
export const caveBulbGlass = createGlowMaterial(0xffd08a, 3.2);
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
/** Paper of the chochin lanterns: barely lit by day, glowing once the night falls. */
export const chochinPaper = new MeshStandardMaterial({ color: 0xd8361f, emissive: 0xff6a2a, roughness: 0.85 });
chochinPaper.userData.baseIntensity = 0.9;

export const glowMaterials = [windowMaterial, lampMaterial, iceMaterial, goldMaterial, ...bulbMaterials, chochinPaper];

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

export function buildArch(label: string, width: number, accent: string, frameParts: ProtoPart[]) {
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
    ctx.font = `92px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 512, 84);
  });
  const H = 6;
  const banner = new BoxGeometry(width - 0.6, (width - 0.6) * (160 / 1024), 0.05);
  banner.translate(0, H - 0.9, 0);
  const bannerMat = new MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 });
  bannerMat.side = DoubleSide;
  return [
    ...frameParts,
    { geometry: banner, material: bannerMat as Material },
  ] satisfies ProtoPart[];
}

export const bulbGeometry = new SphereGeometry(0.09, 6, 4);

