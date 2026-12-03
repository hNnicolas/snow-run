import { Box3, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, RingGeometry, Vector2, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assets } from '../core/Assets';
import { rng } from '../util/math';
import type { Ambiance } from './ambiances';

/** Rings: [radius, min height, max height, count]. */
const RANGES: [number, number, number, number][] = [
  [820, 280, 380, 10],
  [1250, 410, 560, 10],
];

export class Mountains {
  readonly group = new Group();
  private peaks: InstancedMesh;
  private peakMaterial: MeshLambertMaterial;
  private haze = { value: new Color() };
  private hazeAmount = { value: 0 };
  private summit: {
    holder: Group;
    tint: { value: Color };
    haze: { value: Color };
    center: { value: Vector2 };
    top: { value: number };
    bottom: { value: number };
    rise: number;
  } | null = null;

  constructor(seed: number, scale = 1) {
    this.group.name = 'mountains';
    const r = rng(seed);
    const size = assets.proto('mountain-peak').size;
    const geometry = mergeGeometries(assets.fitted('mountain-peak', 1, 1, 1).map((p) => p.geometry), false)!;
    geometry.computeVertexNormals();
    const mat = new MeshLambertMaterial({ color: 0xffffff, fog: false, side: DoubleSide });
    mat.userData.noCurve = true;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uMaxY = { value: size.y };
      shader.uniforms.uHaze = this.haze;
      shader.uniforms.uHazeAmount = this.hazeAmount;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vH;\nvarying float vUp;\nvarying vec2 vXZ;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vH = position.y;
          vXZ = position.xz;
          mat3 toWorld = mat3(modelMatrix);
          #ifdef USE_INSTANCING
            toWorld = toWorld * mat3(instanceMatrix);
          #endif
          vUp = normalize(toWorld * objectNormal).y;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uMaxY;\nuniform vec3 uHaze;\nuniform float uHazeAmount;\nvarying float vH;\nvarying float vUp;\nvarying vec2 vXZ;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float h01 = clamp(vH / uMaxY, 0.0, 1.0);
          float edge = sin(vXZ.x * 9.0) * sin(vXZ.y * 7.0) * 0.06;
          float snow = clamp(smoothstep(0.55, 0.8, h01 + edge) + smoothstep(0.62, 0.85, vUp + edge) * smoothstep(0.1, 0.3, h01), 0.0, 1.0);
          diffuseColor.rgb = mix(vec3(0.33, 0.35, 0.4), vec3(0.94, 0.96, 1.0), snow);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `float foot = 1.0 - smoothstep(0.02, 0.45, clamp(vH / uMaxY, 0.0, 1.0));
          outgoingLight = mix(outgoingLight, uHaze, clamp(uHazeAmount + foot * 0.97, 0.0, 1.0));
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'mountain-peak';
    this.peakMaterial = mat;
    const total = RANGES.reduce((n, [, , , c]) => n + c, 0);
    this.peaks = new InstancedMesh(geometry, mat, total);
    this.peaks.frustumCulled = false;
    this.peaks.renderOrder = -5;
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    let i = 0;
    for (const [radius, hMin, hMax, count] of RANGES) {
      const offset = r.next() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const th = offset + ((k + r.range(-0.25, 0.25)) / count) * Math.PI * 2;
        const ky = (r.range(hMin, hMax) * scale) / size.y;
        const kx = ky * r.range(0.9, 1.25);
        const rad = radius + r.range(-90, 90);
        // Summit sits on the tile's -z edge: cut side faces outward.
        q.setFromAxisAngle(up, -th + r.range(-0.35, 0.35));
        // Base 140 m below the camera: never visible over a valley.
        m.compose(new Vector3(Math.sin(th) * rad, -140, -Math.cos(th) * rad), q, new Vector3(kx, ky, kx));
        this.peaks.setMatrixAt(i++, m);
      }
    }
    this.group.add(this.peaks);
    this.group.add(this.valleyFloor());
  }

  /** Valley floor: no sky below the horizon, even from above. */
  private valleyFloor() {
    const geo = new RingGeometry(520, 2400, 64, 1).rotateX(-Math.PI / 2);
    const mat = new MeshLambertMaterial({ color: 0xf2f5fb, fog: false });
    mat.userData.noCurve = true;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHaze = this.haze;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vDist;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDist = length(position.xz);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHaze;\nvarying float vDist;')
        .replace(
          '#include <opaque_fragment>',
          `outgoingLight = uHaze;
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'valley-floor';
    const floor = new Mesh(geo, mat);
    floor.position.y = -135;
    floor.frustumCulled = false;
    floor.renderOrder = -6;
    floor.name = 'valley-floor';
    return floor;
  }

  /**
   * `snowLine`: height (0..1) where the cap starts, broken into streaks by the texture.
   * `snowBase`: snow cover below it. `rock`: colour of the bare flanks (null keeps the texture).
   */
  setSummit(model: Object3D, span: number, height: number, distance: number, look: { snowLine: number; snowBase: number; rock: Color | null }) {
    const root = model.clone(true);
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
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
    // Model sits on a square terrain tile: rounded, hazed foot.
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
        shader.uniforms.uSnowLine = { value: look.snowLine };
        shader.uniforms.uSnowBase = { value: look.snowBase };
        shader.uniforms.uRock = { value: look.rock ?? new Color(1, 1, 1) };
        shader.uniforms.uRockMix = { value: look.rock ? 0.75 : 0 };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uTint;\nuniform vec3 uHaze;\nuniform vec2 uCenter;\nuniform float uRadius;\nuniform float uTop;\nuniform float uBottom;\nuniform float uSnowLine;\nuniform float uSnowBase;\nuniform vec3 uRock;\nuniform float uRockMix;\nvarying vec3 vWorld;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float r01 = length(vWorld.xz - uCenter) / uRadius;
            if (r01 > 1.0) discard;
            float h01 = clamp((vWorld.y - uBottom) / (uTop - uBottom), 0.0, 1.0);
            float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            float line = uSnowLine + (0.5 - lum) * 0.16;
            float cover = mix(uSnowBase, 1.0, smoothstep(line - 0.12, line + 0.06, h01));
            vec3 rock = mix(diffuseColor.rgb, uRock * (0.7 + 0.6 * lum), uRockMix);
            diffuseColor.rgb = mix(rock, vec3(0.92, 0.95, 1.0) * (0.72 + 0.28 * lum), cover) * uTint;
            float foot = max(1.0 - smoothstep(0.04, 0.24, h01), smoothstep(0.6, 1.0, r01));
            diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, foot);`,
          );
      };
      mat.customProgramCacheKey = () => 'summit-snow';
      mesh.material = mat;
      mesh.frustumCulled = false;
      mesh.renderOrder = -6;
    });
    const holder = new Group();
    root.position.set(-peak.x, -box.min.y, -peak.z);
    holder.add(root);
    holder.scale.set(kh, kv, kh);
    holder.position.set(0, -70, -distance);
    // Recomputed every frame (ranges follow the camera).
    top.value = (peak.y - box.min.y) * kv;
    this.group.add(holder);
    this.summit = { holder, tint, haze, center, top, bottom, rise: top.value };
  }

  apply(a: Ambiance) {
    if (this.summit) {
      this.summit.tint.value.copy(a.sunColor).lerp(a.peakTint, 0.5).lerp(new Color(1, 1, 1), 0.45).lerp(a.fog, a.haze * 0.45);
      this.summit.haze.value.copy(a.fog);
    }
    this.haze.value.copy(a.fog);
    this.hazeAmount.value = a.haze * 0.45;
  }

  setFog(color: Color) {
    this.haze.value.copy(color);
    this.summit?.haze.value.copy(color);
  }

  setVeil(v: number) {
    this.summit?.holder.traverse((o) => {
      const m = (o as Mesh).material as MeshBasicMaterial | undefined;
      if (!m || !(o as Mesh).isMesh) return;
      m.transparent = v > 0.01;
      m.opacity = 1 - v * 0.6;
    });
    const m = this.peakMaterial;
    m.transparent = v > 0.01;
    m.opacity = 1 - v * 0.7;
    m.depthWrite = !m.transparent;
  }

  update(camPos: Vector3) {
    this.group.position.set(camPos.x, camPos.y - 70, camPos.z);
    if (this.summit) {
      this.summit.bottom.value = this.group.position.y + this.summit.holder.position.y;
      this.summit.top.value = this.summit.bottom.value + this.summit.rise;
      this.summit.center.value.set(camPos.x + this.summit.holder.position.x, camPos.z + this.summit.holder.position.z);
    }
  }
}
