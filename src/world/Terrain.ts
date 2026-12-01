import { BufferAttribute, BufferGeometry, Color, Group, Mesh, type Material } from 'three';
import type { Track } from './Track';
import { createNoise2D } from '../util/noise';
import { smoothstep } from '../util/math';

export const CHUNK_LENGTH = 80;
const S_STEP = 2;

/** Échantillons transversaux : serrés sur la piste et ses bords, larges sur les versants. */
const D_SAMPLES = (() => {
  const half = [0, 1.5, 3, 4.5, 6, 7.5, 8.5, 9.5, 10.5, 12, 14, 17, 21, 26, 33, 42, 54, 70, 90, 115, 145];
  return [...half.slice(1).reverse().map((d) => -d), ...half];
})();

/**
 * Terrain découpé en tronçons de 80 m, construits dans l'espace piste (s, d) :
 * les bords de piste restent nets même dans les virages, et deux tronçons voisins
 * partagent exactement les mêmes sommets à leur jonction (normales analytiques).
 */
export class Terrain {
  readonly group = new Group();
  private chunks = new Map<number, Mesh>();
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
        mesh.geometry.dispose();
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
    for (const m of this.chunks.values()) m.geometry.dispose();
    this.chunks.clear();
    this.group.clear();
  }

  private build(index: number) {
    const t = this.track;
    const ph = t.def.pisteHalf;
    const s0 = index * CHUNK_LENGTH;
    const rows = CHUNK_LENGTH / S_STEP + 1;
    const cols = D_SAMPLES.length;
    const n = rows * cols;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const track = new Float32Array(n * 2);
    const piste = new Float32Array(n);
    const groomed = new Color(0xe6eef8);
    const powder = new Color(0xffffff);
    const shade = new Color(0xc9d6ea);
    const rock = new Color(0x5d6675);
    const tmp = new Color();
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const s = s0 + r * S_STEP;
      const cx = t.cx(s);
      for (let c = 0; c < cols; c++, k++) {
        const d = D_SAMPLES[c];
        const x = cx + d;
        const y = t.height(s, d);
        pos.set([x, y, -s], k * 3);
        const nrm = t.normalAtWorld(x, -s);
        nor.set([nrm.x, nrm.y, nrm.z], k * 3);
        uv.set([x * 0.11, -s * 0.11], k * 2);
        track.set([s, d], k * 2);
        const ad = Math.abs(d);
        const onPiste = 1 - smoothstep(ph - 0.6, ph + 0.4, ad);
        piste[k] = onPiste;
        // Couleur : damé légèrement bleuté → poudreuse → ombres de creux → rochers sur les pentes raides.
        tmp.copy(powder).lerp(groomed, onPiste);
        const n1 = this.colorNoise(s * 0.03, d * 0.03);
        tmp.lerp(shade, smoothstep(0.1, 0.9, n1) * 0.35 * (1 - onPiste));
        const steep = smoothstep(0.78, 0.6, nrm.y) * smoothstep(30, 60, ad);
        tmp.lerp(rock, steep * smoothstep(-0.2, 0.4, this.colorNoise(s * 0.08, d * 0.08)));
        col.set([tmp.r, tmp.g, tmp.b], k * 3);
      }
    }
    const idx = new Uint32Array((rows - 1) * (cols - 1) * 6);
    let q = 0;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        // La piste descend vers -Z : ordre des sommets choisi pour des faces orientées vers le haut.
        idx.set([a, b, d, b, e, d], q);
        q += 6;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('aTrack', new BufferAttribute(track, 2));
    g.setAttribute('aPiste', new BufferAttribute(piste, 1));
    g.setIndex(new BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, this.material);
    mesh.receiveShadow = true;
    mesh.name = `terrain-${index}`;
    return mesh;
  }
}
