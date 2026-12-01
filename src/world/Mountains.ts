import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { Ambiance } from './ambiances';
import { createNoise2D, ridged } from '../util/noise';
import { smoothstep } from '../util/math';

interface Ring {
  mesh: Mesh;
  heights: Float32Array;
  normals: Float32Array;
  depth: number; // 0 = proche, 1 = lointain
}

/**
 * Chaînes de montagnes lointaines : deux anneaux de relief « en crêtes ».
 * L'éclairage et la perspective atmosphérique sont précalculés dans les couleurs de sommets
 * (MeshBasicMaterial) : rendu très bon marché, recalculé seulement au changement d'ambiance.
 */
export class Mountains {
  readonly group = new Group();
  private rings: Ring[] = [];

  constructor(seed: number, scale = 1) {
    const noise = createNoise2D(seed);
    this.group.name = 'mountains';
    const specs = [
      { r0: 520, r1: 900, h: 260 * scale, freq: 1 / 240, depth: 0 },
      { r0: 900, r1: 1350, h: 430 * scale, freq: 1 / 330, depth: 1 },
    ];
    for (const spec of specs) this.rings.push(this.buildRing(noise, spec));
  }

  private buildRing(noise: ReturnType<typeof createNoise2D>, spec: { r0: number; r1: number; h: number; freq: number; depth: number }): Ring {
    const A = 220;
    const R = 16;
    const n = (A + 1) * R;
    const pos = new Float32Array(n * 3);
    const heights = new Float32Array(n);
    for (let a = 0; a <= A; a++) {
      const th = (a / A) * Math.PI * 2;
      for (let r = 0; r < R; r++) {
        const t = r / (R - 1);
        const rad = spec.r0 + (spec.r1 - spec.r0) * t;
        const x = Math.sin(th) * rad;
        const z = -Math.cos(th) * rad;
        // enveloppe : nul au bord intérieur, culmine au milieu, retombe au fond
        const env = smoothstep(0, 0.35, t) * (1 - smoothstep(0.75, 1, t) * 0.6);
        const hgt = ridged(noise, x * spec.freq, z * spec.freq, 5) * spec.h * env * (0.7 + 0.6 * noise(th * 2.0, spec.depth * 9));
        const k = a * R + r;
        pos.set([x, hgt - 40, z], k * 3);
        heights[k] = hgt;
      }
    }
    const idx: number[] = [];
    for (let a = 0; a < A; a++) {
      for (let r = 0; r < R - 1; r++) {
        const i = a * R + r;
        const j = (a + 1) * R + r;
        idx.push(i, j, i + 1, j, j + 1, i + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3), 3));
    const mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, fog: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    this.group.add(mesh);
    return { mesh, heights, normals: g.getAttribute('normal').array as Float32Array, depth: spec.depth };
  }

  /** Recalcule l'éclairage précuit selon l'ambiance (soleil rasant = sommets rosés). */
  apply(a: Ambiance) {
    const rock = new Color(0x4a5466);
    const snow = new Color(0xffffff);
    const lit = new Color();
    const shadowTint = a.hemiSky.clone().multiplyScalar(0.55);
    const sunTint = a.sunColor.clone().lerp(a.peakTint, 0.5);
    const L = a.sunDir.clone().normalize();
    const N = new Vector3();
    const base = new Color();
    for (const ring of this.rings) {
      const col = ring.mesh.geometry.getAttribute('color') as BufferAttribute;
      const arr = col.array as Float32Array;
      const haze = a.haze * (0.55 + ring.depth * 0.45);
      for (let k = 0; k < ring.heights.length; k++) {
        N.fromArray(ring.normals, k * 3);
        const h = ring.heights[k];
        const snowy = smoothstep(0.55, 0.75, N.y) * smoothstep(20, 70, h) + smoothstep(150, 230, h) * 0.6;
        base.copy(rock).lerp(snow, Math.min(1, snowy));
        const diff = Math.max(0, N.dot(L));
        lit.copy(shadowTint).multiplyScalar(0.9).add(sunTint.clone().multiplyScalar(diff * 1.15));
        base.multiply(lit);
        // perspective atmosphérique : plus c'est bas et lointain, plus ça se fond dans l'horizon
        const fade = Math.min(1, haze + (1 - smoothstep(0, 120, h)) * 0.35);
        base.lerp(a.fog, fade);
        arr.set([base.r, base.g, base.b], k * 3);
      }
      col.needsUpdate = true;
    }
  }

  update(camPos: Vector3) {
    this.group.position.set(camPos.x, camPos.y - 70, camPos.z);
  }
}
