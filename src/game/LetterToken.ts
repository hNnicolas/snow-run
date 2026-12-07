import { CanvasTexture, CircleGeometry, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, type Vector3 } from 'three';
import { assets, DISPLAY_FONT } from '../core/Assets';
import { curveTree } from '../world/CurvedWorld';

const DIAMETER = 2.3;

const textures = new Map<string, CanvasTexture>();

function letterTexture(ch: string) {
  let tex = textures.get(ch);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8202f';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffffff';
  g.font = `176px ${DISPLAY_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 128, 140);
  tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  textures.set(ch, tex);
  return tex;
}

/** Every letter face drawn so far, to upload them all before a run. */
export function letterTextures() {
  return [...textures.values()];
}

export class LetterToken {
  readonly group = new Group();
  private face: MeshStandardMaterial;

  constructor(word: string) {
    for (const ch of new Set(word)) letterTexture(ch);
    const first = letterTexture(word[0]);
    this.face = new MeshStandardMaterial({ map: first, emissive: 0xffffff, emissiveMap: first, emissiveIntensity: 0.3, roughness: 0.45 });
    const gold = new MeshStandardMaterial({ color: 0xffc43a, metalness: 0.85, roughness: 0.3, emissive: 0xb8770a, emissiveIntensity: 0.35 });
    const size = assets.proto('gold-coin').size;
    const k = DIAMETER / Math.max(size.x, size.y);
    for (const p of assets.fitted('gold-coin', k, k, k)) {
      p.geometry.computeBoundingBox();
      const bb = p.geometry.boundingBox!;
      p.geometry.translate(0, -(bb.max.y + bb.min.y) / 2, 0);
      const coin = new Mesh(p.geometry, gold);
      coin.castShadow = true;
      const face = new CircleGeometry(DIAMETER * 0.36, 32);
      const front = new Mesh(face, this.face);
      front.position.z = bb.max.z + 0.01;
      const back = new Mesh(face, this.face);
      back.rotation.y = Math.PI;
      back.position.z = bb.min.z - 0.01;
      this.group.add(coin, front, back);
    }
    this.group.visible = false;
    this.group.name = 'letter';
    curveTree(this.group);
  }

  setLetter(ch: string) {
    const tex = letterTexture(ch);
    this.face.map = tex;
    this.face.emissiveMap = tex;
  }

  place(at: Vector3, yaw: number, time: number, reducedMotion: boolean) {
    this.group.visible = true;
    this.group.position.copy(at);
    this.group.position.y += 1.7 + (reducedMotion ? 0 : Math.sin(time * 2.2) * 0.15);
    this.group.rotation.set(0, yaw + (reducedMotion ? 0 : Math.sin(time * 1.6) * 0.35), 0);
  }

  hide() {
    this.group.visible = false;
  }
}
