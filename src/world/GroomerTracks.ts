import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { curveMaterial } from './CurvedWorld';
import { groundHeight } from './Terrain';
import type { Track } from './Track';

/** Groomed band left by a snowcat: from `from` to `to` along the track, centred on `d`. */
export interface GroomedBand {
  from: number;
  to: number;
  d: number;
}

const MAX = 6;
const SEG = 40;
const HALF_WIDTH = 1.3;

/** Corduroy: fine ribs along the direction of travel, soft edges. */
function corduroy() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 4;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 128; x++) {
    const u = x / 127;
    const edge = Math.min(1, Math.min(u, 1 - u) * 9);
    // Sharp shadowed grooves between flat ridges.
    const rib = Math.pow(0.5 + 0.5 * Math.cos((u * 26 + 0.5) * Math.PI * 2), 3);
    const v = Math.round(255 * (1 - 0.34 * rib));
    g.fillStyle = `rgba(${v - 6},${v},${Math.min(255, v + 10)},${(0.85 * edge).toFixed(3)})`;
    g.fillRect(x, 0, 1, 4);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Snowcat tracks: one dynamic strip per groomer near the player, laid on the rendered terrain. */
export class GroomerTracks {
  readonly mesh: Mesh;
  private pos: Float32Array;
  private mat: MeshBasicMaterial;

  constructor(private track: Track) {
    const verts = MAX * (SEG + 1) * 2;
    this.pos = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const idx: number[] = [];
    for (let k = 0; k < MAX; k++) {
      for (let i = 0; i <= SEG; i++) {
        const v = (k * (SEG + 1) + i) * 2;
        uv.set([0, i / SEG, 1, i / SEG], v * 2);
        if (i < SEG) idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mat = new MeshBasicMaterial({
      map: corduroy(),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    curveMaterial(this.mat);
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'groomer-tracks';
  }

  setTint(color: Color) {
    this.mat.color.copy(color);
  }

  update(bands: GroomedBand[]) {
    const t = this.track;
    for (let k = 0; k < MAX; k++) {
      const band = bands[k];
      for (let i = 0; i <= SEG; i++) {
        const o = (k * (SEG + 1) + i) * 6;
        if (!band || band.to <= band.from) {
          this.pos.fill(0, o, o + 6);
          continue;
        }
        const s = band.from + ((band.to - band.from) * i) / SEG;
        for (const [j, side] of [-1, 1].entries()) {
          const d = band.d + side * HALF_WIDTH;
          this.pos[o + j * 3] = t.cx(s) + d;
          this.pos[o + j * 3 + 1] = groundHeight(t, s, d) + 0.03;
          this.pos[o + j * 3 + 2] = -s;
        }
      }
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.map?.dispose();
    this.mat.dispose();
  }
}
