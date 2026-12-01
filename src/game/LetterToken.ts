import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, TorusGeometry, type Vector3 } from 'three';
import { curveTree } from '../world/CurvedWorld';
import { goldMaterial } from '../world/props';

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
  g.font = '900 176px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 128, 140);
  tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  textures.set(ch, tex);
  return tex;
}

/** Jeton de lettre du mot du jour : disque rouge, lettre blanche, anneau doré. */
export class LetterToken {
  readonly group = new Group();
  private face: MeshStandardMaterial;

  constructor(word: string) {
    for (const ch of new Set(word)) letterTexture(ch);
    const first = letterTexture(word[0]);
    this.face = new MeshStandardMaterial({ map: first, emissive: 0xffffff, emissiveMap: first, emissiveIntensity: 0.3, roughness: 0.45 });
    const side = new MeshStandardMaterial({ color: 0x9e1622, roughness: 0.5 });
    const disc = new CylinderGeometry(0.72, 0.72, 0.16, 36);
    disc.rotateX(Math.PI / 2);
    const mesh = new Mesh(disc, [side, this.face, this.face]);
    mesh.castShadow = true;
    const ring = new Mesh(new TorusGeometry(0.78, 0.08, 10, 40), goldMaterial);
    this.group.add(mesh, ring);
    this.group.scale.setScalar(1.6);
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
