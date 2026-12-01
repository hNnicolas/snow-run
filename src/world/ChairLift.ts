import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Object3D,
  Vector3,
} from 'three';
import type { Track } from './Track';
import { buildChair, buildPylon, propMaterial } from './props';

const SPACING = 48;
const TOWER = 11;
const CHAIR_GAP = 16;
const RAIL = 2.1; // demi-écart entre câble montant et descendant

/**
 * Télésiège qui longe la piste : pylônes, double câble, sièges animés.
 * Tout est calculé à partir de la piste, uniquement sur la portion visible.
 */
export class ChairLift {
  readonly group = new Group();
  private pylons: InstancedMesh;
  private chairs: InstancedMesh;
  private cable: LineSegments;
  private cablePos: Float32Array;
  private readonly side: number;
  private readonly dummy = new Object3D();
  private readonly maxPylons = 14;
  private readonly maxChairs = 80;

  constructor(private track: Track, side = 1) {
    this.side = side * (track.def.pisteHalf + 26);
    this.pylons = new InstancedMesh(buildPylon(TOWER), propMaterial, this.maxPylons);
    this.pylons.castShadow = true;
    this.chairs = new InstancedMesh(buildChair(), propMaterial, this.maxChairs);
    this.chairs.castShadow = true;
    this.pylons.instanceMatrix.setUsage(DynamicDrawUsage);
    this.chairs.instanceMatrix.setUsage(DynamicDrawUsage);
    this.pylons.frustumCulled = false;
    this.chairs.frustumCulled = false;
    this.cablePos = new Float32Array(this.maxPylons * 2 * 8 * 2 * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.cablePos, 3).setUsage(DynamicDrawUsage));
    this.cable = new LineSegments(g, new LineBasicMaterial({ color: 0x2a2d33 }));
    this.cable.frustumCulled = false;
    this.group.add(this.pylons, this.chairs, this.cable);
    this.group.name = 'chairlift';
  }

  /** Sommet du pylône n (position monde). */
  private top(n: number, out: Vector3) {
    const s = n * SPACING;
    const d = this.side + Math.sin(n * 1.7) * 2;
    return this.track.toWorld(s, d, out).add(new Vector3(0, TOWER, 0));
  }

  private cableAt(u: number, rail: number, out: Vector3) {
    // u : position le long de la ligne en « pylônes » (flottant)
    const n = Math.floor(u);
    const t = u - n;
    const a = this.top(n, new Vector3());
    const b = this.top(n + 1, new Vector3());
    out.lerpVectors(a, b, t);
    out.y -= Math.sin(t * Math.PI) * 1.2; // flèche du câble
    out.x += rail;
    return out;
  }

  update(sPlayer: number, time: number) {
    const first = Math.floor((sPlayer - 60) / SPACING);
    const count = Math.min(this.maxPylons - 1, Math.ceil(420 / SPACING));
    const p = new Vector3();
    let k = 0;
    for (let i = 0; i <= count; i++) {
      const n = first + i;
      if (n < 1) continue;
      this.top(n, p);
      this.dummy.position.set(p.x, p.y - TOWER, p.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.pylons.setMatrixAt(k, this.dummy.matrix);
      k++;
    }
    this.pylons.count = k;
    this.pylons.instanceMatrix.needsUpdate = true;
    this.rebuildCable(first, count);

    // Sièges : montée côté gauche, descente côté droit, 2,5 m/s.
    let c = 0;
    const m = new Matrix4();
    const startU = Math.max(1, first);
    const endU = first + count;
    for (const dir of [1, -1]) {
      const offset = (time * 2.5 * dir) / CHAIR_GAP;
      const firstChair = Math.ceil((startU * SPACING) / CHAIR_GAP - offset);
      for (let j = firstChair; c < this.maxChairs; j++) {
        const sLine = (j + offset) * CHAIR_GAP;
        const u = sLine / SPACING;
        if (u >= endU) break;
        this.cableAt(u, dir > 0 ? -RAIL : RAIL, p);
        this.dummy.position.copy(p);
        this.dummy.rotation.set(Math.sin(time * 1.3 + j) * 0.05, dir > 0 ? Math.PI : 0, 0);
        this.dummy.updateMatrix();
        m.copy(this.dummy.matrix);
        this.chairs.setMatrixAt(c++, m);
      }
    }
    this.chairs.count = c;
    this.chairs.instanceMatrix.needsUpdate = true;
  }

  /** Le câble est redessiné en segments fins (8 par portée) pour une flèche réaliste. */
  private rebuildCable(first: number, count: number) {
    const needed = count * 2 * 8 * 2 * 3;
    if (this.cablePos.length < needed) {
      this.cablePos = new Float32Array(needed);
      this.cable.geometry.setAttribute('position', new BufferAttribute(this.cablePos, 3).setUsage(DynamicDrawUsage));
    }
    const a = new Vector3();
    const b = new Vector3();
    let w = 0;
    for (let i = 0; i < count; i++) {
      const n = first + i;
      if (n < 1) continue;
      for (const r of [-RAIL, RAIL]) {
        for (let k = 0; k < 8; k++) {
          this.cableAt(n + k / 8, r, a);
          this.cableAt(n + (k + 1) / 8 - 0.0001, r, b);
          this.cablePos.set([a.x, a.y, a.z, b.x, b.y, b.z], w);
          w += 6;
        }
      }
    }
    this.cable.geometry.setDrawRange(0, w / 3);
    (this.cable.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.pylons.dispose();
    this.chairs.dispose();
    this.cable.geometry.dispose();
    this.pylons.geometry.dispose();
  }
}
