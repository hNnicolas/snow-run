import { Box3, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, RingGeometry, Vector2, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { inject } from '../shaders/inject';
import peakVertPars from '../shaders/vertex/mountain-peak.pars.glsl?raw';
import peakVert from '../shaders/vertex/mountain-peak.glsl?raw';
import peakFragPars from '../shaders/fragment/mountain-peak.pars.glsl?raw';
import peakFrag from '../shaders/fragment/mountain-peak.glsl?raw';
import peakHaze from '../shaders/fragment/mountain-peak-haze.glsl?raw';
import floorFragPars from '../shaders/fragment/valley-floor.pars.glsl?raw';
import floorFrag from '../shaders/fragment/valley-floor.glsl?raw';
import summitVertPars from '../shaders/vertex/summit.pars.glsl?raw';
import summitVert from '../shaders/vertex/summit.glsl?raw';
import summitFragPars from '../shaders/fragment/summit.pars.glsl?raw';
import summitFrag from '../shaders/fragment/summit.glsl?raw';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assets } from '../core/Assets';
import { rng } from '../util/math';
import type { Ambiance } from './ambiances';

/** Rings: [radius, min height, max height, count]. */
const RANGES: [number, number, number, number][] = [
  [820, 280, 380, 10],
  [1250, 410, 560, 10],
];

/** Valley floor depth under the range's origin. */
const FLOOR_DEPTH = 135;

export class Mountains {
  readonly group = new Group();
  private peaks: InstancedMesh;
  private peakMaterial: MeshLambertMaterial;
  private haze = { value: new Color() };
  private floor!: Mesh;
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
      shader.vertexShader = inject(inject(shader.vertexShader, 'common', peakVertPars), 'begin_vertex', peakVert);
      shader.fragmentShader = inject(inject(inject(shader.fragmentShader, 'common', peakFragPars), 'map_fragment', peakFrag), 'opaque_fragment', peakHaze, true);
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
    this.floor = this.valleyFloor();
    this.group.add(this.floor);
  }

  /** Valley floor: no sky below the horizon, even from above. */
  private valleyFloor() {
    const geo = new RingGeometry(520, 2400, 64, 1).rotateX(-Math.PI / 2);
    const mat = new MeshLambertMaterial({ color: 0xf2f5fb, fog: false });
    mat.userData.noCurve = true;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHaze = this.haze;
      shader.fragmentShader = inject(inject(shader.fragmentShader, 'common', floorFragPars), 'opaque_fragment', floorFrag, true);
    };
    mat.customProgramCacheKey = () => 'valley-floor';
    const floor = new Mesh(geo, mat);
    floor.position.y = -FLOOR_DEPTH;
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
        shader.vertexShader = inject(inject(shader.vertexShader, 'common', summitVertPars), 'begin_vertex', summitVert);
        shader.fragmentShader = inject(inject(shader.fragmentShader, 'common', summitFragPars), 'map_fragment', summitFrag);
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

  /**
   * `lowest`: lowest terrain in view. Only the valley floor goes under it on steep runs (no flat
   * plane over the slope); the range and the summit keep their place on the horizon.
   */
  update(camPos: Vector3, lowest = Infinity) {
    this.group.position.set(camPos.x, camPos.y - 70, camPos.z);
    this.floor.position.y = Math.min(-FLOOR_DEPTH, lowest - 40 - this.group.position.y);
    if (this.summit) {
      this.summit.bottom.value = this.group.position.y + this.summit.holder.position.y;
      this.summit.top.value = this.summit.bottom.value + this.summit.rise;
      this.summit.center.value.set(camPos.x + this.summit.holder.position.x, camPos.z + this.summit.holder.position.z);
    }
  }
}
