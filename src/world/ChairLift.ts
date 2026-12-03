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
import { assets } from '../core/Assets';

const SPACING = 48;
const TOWER = 11;
const CHAIR_GAP = 16;
const RAIL = 2.1;
const RAILS = [-RAIL, RAIL];
const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpTopA = new Vector3();
const tmpTopB = new Vector3();
const tmpP = new Vector3();
const tmpM = new Matrix4();

export class ChairLift {
  private cableFirst = NaN;
  readonly group = new Group();
  private pylons: InstancedMesh[];
  private chairs: InstancedMesh;
  private cable: LineSegments;
  private cablePos: Float32Array;
  private readonly side: number;
  private readonly dummy = new Object3D();
  private readonly maxPylons = 14;
  private readonly maxChairs = 80;

  constructor(private track: Track, side = 1) {
    this.side = side * (track.def.pisteHalf + 26);
    // Pylône de ligne extrait du télésiège de Kagelok : bras de 5 m, mât à la hauteur du câble.
    const tower = assets.proto('lift-pylon').size;
    this.pylons = assets.fitted('lift-pylon', 5 / tower.x, (TOWER + 0.6) / tower.y, 5 / tower.x).map((p) => {
      const m = new InstancedMesh(p.geometry, p.material, this.maxPylons);
      m.castShadow = true;
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      return m;
    });
    // Siège importé (jaimerog) : suspente comprise, 3 m de haut, accroché au câble par le haut.
    const size = assets.proto('chair').size;
    const k = 3 / size.y;
    const chair = assets.fitted('chair', k, k, k)[0];
    chair.geometry.translate(0, -3, 0);
    this.chairs = new InstancedMesh(chair.geometry, chair.material, this.maxChairs);
    this.chairs.castShadow = true;
    this.chairs.instanceMatrix.setUsage(DynamicDrawUsage);
    this.chairs.frustumCulled = false;
    this.cablePos = new Float32Array(this.maxPylons * 2 * 8 * 2 * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.cablePos, 3).setUsage(DynamicDrawUsage));
    this.cable = new LineSegments(g, new LineBasicMaterial({ color: 0x2a2d33 }));
    this.cable.frustumCulled = false;
    this.group.add(...this.pylons, this.chairs, this.cable);
    this.group.name = 'chairlift';
  }

  /** Sommet du pylône n (position monde). */
  private top(n: number, out: Vector3) {
    const s = n * SPACING;
    const d = this.side + Math.sin(n * 1.7) * 2;
    this.track.toWorld(s, d, out);
    out.y += TOWER;
    return out;
  }

  private cableAt(u: number, rail: number, out: Vector3) {
    const n = Math.floor(u);
    const t = u - n;
    const a = this.top(n, tmpTopA);
    const b = this.top(n + 1, tmpTopB);
    out.lerpVectors(a, b, t);
    out.y -= Math.sin(t * Math.PI) * 1.2;
    out.x += rail;
    return out;
  }

  update(sPlayer: number, time: number) {
    const first = Math.floor((sPlayer - 60) / SPACING);
    const count = Math.min(this.maxPylons - 1, Math.ceil(420 / SPACING));
    const p = tmpP;
    let k = 0;
    for (let i = 0; i <= count; i++) {
      const n = first + i;
      if (n < 1) continue;
      this.top(n, p);
      // Pied enfoncé de 60 cm : le mât ne flotte pas sur la pente.
      this.dummy.position.set(p.x, p.y - TOWER - 0.6, p.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      for (const m of this.pylons) m.setMatrixAt(k, this.dummy.matrix);
      k++;
    }
    for (const m of this.pylons) {
      m.count = k;
      m.instanceMatrix.needsUpdate = true;
    }
    if (first !== this.cableFirst) {
      this.cableFirst = first;
      this.rebuildCable(first, count);
    }

    let c = 0;
    const m = tmpM;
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

  private rebuildCable(first: number, count: number) {
    const needed = count * 2 * 8 * 2 * 3;
    if (this.cablePos.length < needed) {
      this.cablePos = new Float32Array(needed);
      this.cable.geometry.setAttribute('position', new BufferAttribute(this.cablePos, 3).setUsage(DynamicDrawUsage));
    }
    const a = tmpA;
    const b = tmpB;
    let w = 0;
    for (let i = 0; i < count; i++) {
      const n = first + i;
      if (n < 1) continue;
      for (const r of RAILS) {
        for (let k = 0; k < 8; k++) {
          this.cableAt(n + k / 8, r, a);
          this.cableAt(n + (k + 1) / 8 - 0.0001, r, b);
          const cp = this.cablePos;
          cp[w] = a.x; cp[w + 1] = a.y; cp[w + 2] = a.z;
          cp[w + 3] = b.x; cp[w + 4] = b.y; cp[w + 5] = b.z;
          w += 6;
        }
      }
    }
    this.cable.geometry.setDrawRange(0, w / 3);
    (this.cable.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  dispose() {
    for (const m of this.pylons) {
      m.dispose();
      m.geometry.dispose();
    }
    this.chairs.dispose();
    this.cable.geometry.dispose();
  }
}
