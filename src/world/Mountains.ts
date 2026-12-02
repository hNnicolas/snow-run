import { Box3, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Vector2, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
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
  private fuji: {
    holder: Group;
    tint: { value: Color };
    haze: { value: Color };
    center: { value: Vector2 };
    top: { value: number };
    bottom: { value: number };
    rise: number;
  } | null = null;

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
   * Mont Fuji importé (relief et photo satellite réels) : agrandi à l'échelle d'une montagne lointaine,
   * enneigé dans le shader (plus c'est haut, plus c'est blanc) et teinté par l'ambiance.
   */
  setFuji(model: Object3D, span: number, height: number, distance: number) {
    const root = model.clone(true);
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
    // Sommet : point le plus haut du relief, centré droit devant la piste.
    const peak = new Vector3(0, -Infinity, 0);
    const v = new Vector3();
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        if (v.y > peak.y) peak.copy(v);
      }
    });
    const kh = span / Math.max(size.x, size.z);
    const kv = height / (peak.y - box.min.y);
    const tint = { value: new Color(1, 1, 1) };
    const haze = { value: new Color(1, 1, 1) };
    const center = { value: new Vector2() };
    // Le modèle repose sur une dalle de terrain carrée : pied arrondi et noyé dans la brume de l'horizon.
    const radius = span * 0.42;
    const top = { value: peak.y };
    const bottom = { value: box.min.y };
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as MeshStandardMaterial;
      const mat = new MeshBasicMaterial({ map: src.map, fog: false });
      mat.userData.noCurve = true;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTint = tint;
        shader.uniforms.uTop = top;
        shader.uniforms.uBottom = bottom;
        shader.uniforms.uHaze = haze;
        shader.uniforms.uCenter = center;
        shader.uniforms.uRadius = { value: radius };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uTint;\nuniform vec3 uHaze;\nuniform vec2 uCenter;\nuniform float uRadius;\nuniform float uTop;\nuniform float uBottom;\nvarying vec3 vWorld;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float r01 = length(vWorld.xz - uCenter) / uRadius;
            if (r01 > 1.0) discard;
            float h01 = clamp((vWorld.y - uBottom) / (uTop - uBottom), 0.0, 1.0);
            float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            float cover = 0.45 + 0.55 * smoothstep(0.32, 0.62, h01);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0) * (0.72 + 0.28 * lum), cover) * uTint;
            float foot = max(1.0 - smoothstep(0.04, 0.3, h01), smoothstep(0.6, 1.0, r01));
            diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, foot);`,
          );
      };
      mat.customProgramCacheKey = () => 'fuji-snow';
      mesh.material = mat;
      mesh.frustumCulled = false;
      mesh.renderOrder = -6;
    });
    // Le sommet devant la piste ; le relief s'enfonce sous l'horizon des crêtes.
    const holder = new Group();
    root.position.set(-peak.x, -box.min.y, -peak.z);
    holder.add(root);
    holder.scale.set(kh, kv, kh);
    holder.position.set(0, -70, -distance);
    // Hauteur monde du pied et du sommet, recalées à chaque image (les crêtes suivent la caméra).
    top.value = (peak.y - box.min.y) * kv;
    this.group.add(holder);
    this.fuji = { holder, tint, haze, center, top, bottom, rise: top.value };
  }

  apply(a: Ambiance) {
    // Teinte du Fuji : lumière du soleil et brume de l'ambiance.
    if (this.fuji) {
      this.fuji.tint.value.copy(a.sunColor).lerp(a.peakTint, 0.5).lerp(new Color(1, 1, 1), 0.45).lerp(a.fog, a.haze * 0.45);
      this.fuji.haze.value.copy(a.fog);
    }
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

  /** Estompe les sommets dans le ciel quand il neige. */
  setVeil(v: number) {
    this.fuji?.holder.traverse((o) => {
      const m = (o as Mesh).material as MeshBasicMaterial | undefined;
      if (!m || !(o as Mesh).isMesh) return;
      m.transparent = v > 0.01;
      m.opacity = 1 - v * 0.6;
    });
    for (const r of this.rings) {
      const m = r.mesh.material as MeshBasicMaterial;
      m.transparent = v > 0.01;
      m.opacity = 1 - v * (0.55 + r.depth * 0.3);
      m.depthWrite = !m.transparent;
    }
  }

  update(camPos: Vector3) {
    this.group.position.set(camPos.x, camPos.y - 70, camPos.z);
    if (this.fuji) {
      this.fuji.bottom.value = this.group.position.y + this.fuji.holder.position.y;
      this.fuji.top.value = this.fuji.bottom.value + this.fuji.rise;
      this.fuji.center.value.set(camPos.x + this.fuji.holder.position.x, camPos.z + this.fuji.holder.position.z);
    }
  }
}
