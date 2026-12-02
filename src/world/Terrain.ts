import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Vector3, type Material } from 'three';
import type { Track } from './Track';
import { createNoise2D } from '../util/noise';
import { smoothstep } from '../util/math';

export const CHUNK_LENGTH = 80;
const S_STEP = 2;

const D_SAMPLES = (() => {
  // Jusqu’au pied des montagnes lointaines : aucun bord de terrain visible, même en vue rasante.
  const half = [0, 1.5, 3, 4.5, 6, 7.5, 8.5, 9.5, 10.5, 12, 14, 17, 21, 26, 33, 42, 54, 70, 90, 115, 145, 190, 250, 330, 440, 580];
  return [...half.slice(1).reverse().map((d) => -d), ...half];
})();

/**
 * Hauteur du sol tel qu'il est affiché (triangles du maillage), et non la hauteur analytique :
 * loin de la piste les points sont espacés et la surface passe sous la courbe théorique.
 */
export function groundHeight(t: Track, s: number, d: number) {
  const r0 = Math.floor(s / S_STEP) * S_STEP;
  const v = (s - r0) / S_STEP;
  const dd = Math.max(D_SAMPLES[0], Math.min(D_SAMPLES[D_SAMPLES.length - 1], d));
  let c = 0;
  while (c < D_SAMPLES.length - 2 && D_SAMPLES[c + 1] < dd) c++;
  const d0 = D_SAMPLES[c];
  const d1 = D_SAMPLES[c + 1];
  const u = (dd - d0) / (d1 - d0);
  const h00 = t.height(r0, d0);
  const h01 = t.height(r0, d1);
  const h10 = t.height(r0 + S_STEP, d0);
  const h11 = t.height(r0 + S_STEP, d1);
  return u + v <= 1 ? h00 + u * (h01 - h00) + v * (h10 - h00) : h11 + (1 - u) * (h10 - h11) + (1 - v) * (h01 - h11);
}

const groomed = new Color(0xe6eef8);
const powder = new Color(0xffffff);
const shade = new Color(0xc9d6ea);
const rock = new Color(0x5d6675);
const tmpColor = new Color();
const tmpNormal = new Vector3();

export class Terrain {
  readonly group = new Group();
  private chunks = new Map<number, Mesh>();
  /** Tronçons libérés, réutilisés tels quels (géométrie réécrite en place). */
  private spare: Mesh[] = [];
  private index: BufferAttribute | null = null;
  private colorNoise = createNoise2D(77);

  constructor(private track: Track, private material: Material) {
    this.group.name = 'terrain';
  }

  /** Garde à jour les tronçons entre `from` et `to` (en s). */
  update(from: number, to: number) {
    const first = Math.floor(from / CHUNK_LENGTH);
    const last = Math.floor(to / CHUNK_LENGTH);
    for (const [i, mesh] of this.chunks) {
      if (i < first || i > last) {
        this.group.remove(mesh);
        this.spare.push(mesh);
        this.chunks.delete(i);
      }
    }
    for (let i = first; i <= last; i++) {
      if (!this.chunks.has(i)) {
        const mesh = this.build(i);
        this.chunks.set(i, mesh);
        this.group.add(mesh);
      }
    }
  }

  dispose() {
    for (const m of [...this.chunks.values(), ...this.spare]) m.geometry.dispose();
    this.chunks.clear();
    this.spare = [];
    this.group.clear();
  }

  private build(index: number) {
    const mesh = this.spare.pop() ?? this.createMesh();
    this.fill(mesh.geometry, index);
    mesh.name = `terrain-${index}`;
    return mesh;
  }

  private createMesh() {
    const rows = CHUNK_LENGTH / S_STEP + 1;
    const cols = D_SAMPLES.length;
    const n = rows * cols;
    if (!this.index) {
      const idx = new Uint32Array((rows - 1) * (cols - 1) * 6);
      let q = 0;
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c;
          const d = a + cols;
          idx[q++] = a;
          idx[q++] = a + 1;
          idx[q++] = d;
          idx[q++] = a + 1;
          idx[q++] = d + 1;
          idx[q++] = d;
        }
      }
      this.index = new BufferAttribute(idx, 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aTrack', new BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aPiste', new BufferAttribute(new Float32Array(n), 1));
    g.setIndex(this.index);
    const mesh = new Mesh(g, this.material);
    mesh.receiveShadow = true;
    return mesh;
  }

  private fill(g: BufferGeometry, index: number) {
    const t = this.track;
    const ph = t.def.pisteHalf;
    const s0 = index * CHUNK_LENGTH;
    const rows = CHUNK_LENGTH / S_STEP + 1;
    const cols = D_SAMPLES.length;
    const attr = (name: string) => g.getAttribute(name) as BufferAttribute;
    const pos = attr('position').array as Float32Array;
    const nor = attr('normal').array as Float32Array;
    const col = attr('color').array as Float32Array;
    const uv = attr('uv').array as Float32Array;
    const track = attr('aTrack').array as Float32Array;
    const piste = attr('aPiste').array as Float32Array;
    const tmp = tmpColor;
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const s = s0 + r * S_STEP;
      const cx = t.cx(s);
      for (let c = 0; c < cols; c++, k++) {
        const d = D_SAMPLES[c];
        const x = cx + d;
        const y = t.height(s, d);
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = -s;
        const nrm = t.normalAtWorld(x, -s, tmpNormal);
        nor[k * 3] = nrm.x;
        nor[k * 3 + 1] = nrm.y;
        nor[k * 3 + 2] = nrm.z;
        uv[k * 2] = x * 0.11;
        uv[k * 2 + 1] = -s * 0.11;
        track[k * 2] = s;
        track[k * 2 + 1] = d;
        const ad = Math.abs(d);
        const onPiste = 1 - smoothstep(ph - 0.6, ph + 0.4, ad);
        piste[k] = onPiste;
        tmp.copy(powder).lerp(groomed, onPiste);
        const n1 = this.colorNoise(s * 0.03, d * 0.03);
        tmp.lerp(shade, smoothstep(0.1, 0.9, n1) * 0.35 * (1 - onPiste));
        const steep = smoothstep(0.78, 0.6, nrm.y) * smoothstep(30, 60, ad);
        tmp.lerp(rock, steep * smoothstep(-0.2, 0.4, this.colorNoise(s * 0.08, d * 0.08)));
        col[k * 3] = tmp.r;
        col[k * 3 + 1] = tmp.g;
        col[k * 3 + 2] = tmp.b;
      }
    }
    for (const name of ['position', 'normal', 'color', 'uv', 'aTrack', 'aPiste']) attr(name).needsUpdate = true;
    g.computeBoundingSphere();
  }
}
