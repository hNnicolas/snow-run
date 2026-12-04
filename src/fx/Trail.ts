import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { curveMaterial } from '../world/CurvedWorld';

export class Trail {
  readonly mesh: Mesh;
  private pos: Float32Array;
  private last = new Vector3(Infinity, 0, 0);
  private empty = true;
  private pair = new Float32Array(6);
  private readonly strips: number;
  private readonly width: number;
  private readonly mat: MeshBasicMaterial;

  constructor(private segments: number, tracks: 'ski' | 'board') {
    this.strips = tracks === 'ski' ? 2 : 1;
    this.width = tracks === 'ski' ? 0.1 : 0.28;
    const strips = this.strips;
    this.pos = new Float32Array(segments * 2 * strips * 3);
    const idx: number[] = [];
    for (let k = 0; k < strips; k++) {
      for (let i = 0; i < segments - 1; i++) {
        const a = (k * segments + i) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setIndex(idx);
    this.mat = new MeshBasicMaterial({
      color: new Color(0xaab8d0),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    curveMaterial(this.mat);
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
  }

  setTint(c: Color) {
    this.mat.color.copy(c);
  }

  reset() {
    this.empty = true;
    this.last.set(Infinity, 0, 0);
    this.mesh.visible = false;
  }

  /** `points`: one contact per strip (each ski, or the board), on the snow. */
  push(points: Vector3[], right: Vector3, grounded: boolean) {
    const center = points[0];
    if (!grounded) {
      this.last.set(Infinity, 0, 0);
      return;
    }
    if (!center) return;
    const dist2 = this.last.distanceToSquared(center);
    if (dist2 < 0.16) return;
    const restart = dist2 > 9;
    this.last.copy(center);
    const seg = this.segments;
    const hw = this.width / 2;
    for (let k = 0; k < this.strips; k++) {
      const base = k * seg * 6;
      const p = points[k] ?? center;
      const cx = p.x;
      const cy = p.y + 0.03;
      const cz = p.z;
      const pair = this.pair;
      pair[0] = cx - right.x * hw;
      pair[1] = cy;
      pair[2] = cz - right.z * hw;
      pair[3] = cx + right.x * hw;
      pair[4] = cy;
      pair[5] = cz + right.z * hw;
      if (this.empty) {
        for (let i = 0; i < seg; i++) this.pos.set(pair, base + i * 6);
        continue;
      }
      this.pos.copyWithin(base + 6, base, base + (seg - 1) * 6);
      this.pos.set(pair, base);
      if (restart) this.pos.set(pair, base + 6);
    }
    this.empty = false;
    this.mesh.visible = true;
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
  }
}
