import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import printVertPars from '../shaders/vertex/footprint.pars.glsl?raw';
import printVert from '../shaders/vertex/footprint.glsl?raw';
import printFragPars from '../shaders/fragment/footprint.pars.glsl?raw';
import printFrag from '../shaders/fragment/footprint.glsl?raw';
import { groundHeight } from '../world/Terrain';
import type { Track } from '../world/Track';
import { reliefMaterial } from './snowRelief';

const MAX = 48;
const right = new Vector3();
const up = new Vector3();
const back = new Vector3();
const a = new Vector3();
const b = new Vector3();
const m = new Matrix4();

/** Footprints pressed into the snow, laid on the rendered terrain and faded out after a few seconds. */
export class Footprints {
  readonly mesh: InstancedMesh;
  private print: InstancedBufferAttribute;
  private now = { value: 0 };
  private next = 0;

  constructor(private size: number) {
    const geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // x: foot side (-1 left, mirrored), y: time it was pressed.
    this.print = new InstancedBufferAttribute(new Float32Array(MAX * 2).fill(-1e4), 2).setUsage(DynamicDrawUsage);
    geo.setAttribute('aPrint', this.print);
    const mat = new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    reliefMaterial(mat, {
      key: 'footprint',
      extra: { uPrintNow: this.now },
      vertPars: printVertPars,
      vert: printVert,
      fragPars: printFragPars,
      frag: printFrag,
    });
    this.mesh = new InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'footprints';
    this.clear();
  }

  setTint(color: { r: number; g: number; b: number }) {
    (this.mesh.material as MeshBasicMaterial).color.setRGB(color.r, color.g, color.b);
  }

  /** Presses one foot at track coordinates, toes pointing down the slope, tilted like the ground. */
  press(track: Track, s: number, d: number, side: 1 | -1, time: number) {
    const h = (ds: number, dd: number) => groundHeight(track, s + ds, d + dd);
    a.set(track.cx(s + 0.4) + d, h(0.4, 0), -(s + 0.4));
    b.set(track.cx(s - 0.4) + d, h(-0.4, 0), -(s - 0.4));
    back.subVectors(b, a).normalize();
    right.set(1, (h(0, 0.4) - h(0, -0.4)) / 0.8, 0).normalize();
    up.crossVectors(back, right).normalize();
    right.crossVectors(up, back);
    m.makeBasis(right, up, back).scale(a.setScalar(this.size));
    m.setPosition(track.cx(s) + d, h(0, 0) + 0.025, -s);
    const i = this.next;
    this.next = (i + 1) % MAX;
    this.mesh.setMatrixAt(i, m);
    this.print.setXY(i, side, time);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.print.needsUpdate = true;
  }

  update(time: number) {
    this.now.value = time;
  }

  clear() {
    m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, m);
      this.print.setXY(i, 1, -1e4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.print.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
