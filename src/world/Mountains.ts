import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { Ambiance } from './ambiances';
import { createNoise2D, ridged } from '../util/noise';
import { smoothstep } from '../util/math';

interface Ring {
  mesh: Mesh;
  heights: Float32Array;
  normals: Float32Array;
  depth: number;
}

export class Mountains {
  readonly group = new Group();
  private rings: Ring[] = [];
  private fuji: { mesh: Mesh; elev: Float32Array; normals: Float32Array; noise: ReturnType<typeof createNoise2D>; N: number } | null = null;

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
    const mat = new MeshBasicMaterial({ vertexColors: true, fog: false });
    mat.userData.noCurve = true;
    const mesh = new Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    this.group.add(mesh);
    return { mesh, heights, normals: g.getAttribute('normal').array as Float32Array, depth: spec.depth };
  }

  /**
   * Mont Fuji reconstruit depuis de vraies altitudes (SRTM, tuiles Terrain AWS) :
   * grille N×N en mètres, relief exagéré ×2 pour la silhouette, couleurs calculées par ambiance.
   */
  setFuji(data: ArrayBuffer, span: number, height: number, distance: number) {
    const head = new Float32Array(data, 0, 4);
    const N = head[0];
    const realSpan = head[1];
    const h = new Uint16Array(data, 16, N * N);
    let peak = 0;
    for (const v of h) peak = Math.max(peak, v);
    const kh = span / realSpan;
    const kv = height / peak;
    const pos = new Float32Array(N * N * 3);
    const elev = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        const x = (i / (N - 1) - 0.5) * realSpan;
        const z = (j / (N - 1) - 0.5) * realSpan;
        // Bords fondus vers le bas : le massif sort du sol au lieu d'être découpé en carré.
        const r = Math.hypot(x, z) / (realSpan / 2);
        const fade = 1 - smoothstep(0.72, 1, r);
        elev[k] = h[k];
        pos.set([x * kh, h[k] * kv * fade - (1 - fade) * 80, z * kh - distance], k * 3);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i;
        idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute('color', new BufferAttribute(new Float32Array(N * N * 3), 3));
    const mat = new MeshBasicMaterial({ vertexColors: true, fog: false });
    mat.userData.noCurve = true;
    const mesh = new Mesh(g, mat);
    mesh.position.y = -40;
    mesh.frustumCulled = false;
    mesh.renderOrder = -6;
    this.group.add(mesh);
    this.fuji = { mesh, elev, normals: g.getAttribute('normal').array as Float32Array, noise: createNoise2D(3776), N };
  }

  apply(a: Ambiance) {
    if (this.fuji) this.colorFuji(a);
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
        const fade = Math.min(1, haze + (1 - smoothstep(0, 120, h)) * 0.35);
        base.lerp(a.fog, fade);
        arr.set([base.r, base.g, base.b], k * 3);
      }
      col.needsUpdate = true;
    }
  }

  /**
   * Neige au-dessus de 2 300 m, couloirs rocheux sur les pentes raides (Ōsawa-kuzure),
   * forêt sombre poudrée au pied, ombrage par la direction du soleil.
   */
  private colorFuji(a: Ambiance) {
    const f = this.fuji!;
    const col = f.mesh.geometry.getAttribute('color') as BufferAttribute;
    const arr = col.array as Float32Array;
    const snow = new Color(0xf6f9ff);
    const rock = new Color(0x4b4446);
    const scree = new Color(0x7a6f6c);
    const forest = new Color(0x26332f);
    const base = new Color();
    const lit = new Color();
    const shadowTint = a.hemiSky.clone().multiplyScalar(0.6);
    const sunTint = a.sunColor.clone().lerp(a.peakTint, 0.5);
    const L = a.sunDir.clone().normalize();
    const n = new Vector3();
    for (let k = 0; k < f.elev.length; k++) {
      const e = f.elev[k];
      n.fromArray(f.normals, k * 3);
      const i = k % f.N;
      const j = Math.floor(k / f.N);
      const grain = f.noise(i * 0.35, j * 0.35) * 0.5 + 0.5;
      const steep = 1 - n.y;
      // Couloirs : pentes raides et bruit, dégagés de neige par le vent.
      const gully = smoothstep(0.32, 0.55, steep + (grain - 0.5) * 0.25) * smoothstep(1800, 2600, e);
      const snowy = smoothstep(1500 + grain * 500, 2300 + grain * 300, e);
      base.copy(forest).lerp(snow, snowy * 0.85 + 0.1);
      base.lerp(grain > 0.55 ? rock : scree, gully * 0.85);
      if (e > 3550) base.lerp(rock, smoothstep(0.2, 0.45, steep) * 0.6);
      const diff = Math.max(0, n.dot(L));
      lit.copy(shadowTint).add(sunTint.clone().multiplyScalar(diff * 1.2));
      base.multiply(lit);
      base.lerp(a.fog, a.haze * 0.5 + (1 - smoothstep(300, 1500, e)) * 0.3);
      arr.set([base.r, base.g, base.b], k * 3);
    }
    col.needsUpdate = true;
  }

  /** Estompe les sommets dans le ciel quand il neige. */
  setVeil(v: number) {
    if (this.fuji) {
      const m = this.fuji.mesh.material as MeshBasicMaterial;
      m.transparent = v > 0.01;
      m.opacity = 1 - v * 0.6;
    }
    for (const r of this.rings) {
      const m = r.mesh.material as MeshBasicMaterial;
      m.transparent = v > 0.01;
      m.opacity = 1 - v * (0.55 + r.depth * 0.3);
      m.depthWrite = !m.transparent;
    }
  }

  update(camPos: Vector3) {
    this.group.position.set(camPos.x, camPos.y - 70, camPos.z);
  }
}
