import { Matrix4, Vector3, type MeshStandardMaterial, type Object3D, type SkinnedMesh } from "three";

/** Tailored suit: less padding than the stock puffer, and for some riders a marked waist. Metres. */
export interface SuitFit {
  /** Padding removed from the jacket. */
  shell: number;
  /** Extra taper around the waist. */
  waist: number;
  /** Padding removed from the trousers. */
  legs: number;
}

const JACKET = new Set(["suit-jacket", "suit-accent"]);

/** Geometry → world for one vertex at the current pose (same as the face softening). */
function skinMatrix(mesh: SkinnedMesh, i: number, out: Matrix4) {
  const idx = mesh.geometry.getAttribute("skinIndex");
  const wt = mesh.geometry.getAttribute("skinWeight");
  const sum = new Array<number>(16).fill(0);
  const m = new Matrix4();
  for (let k = 0; k < 4; k++) {
    const w = wt.getComponent(i, k);
    if (!w) continue;
    const j = idx.getComponent(i, k);
    m.multiplyMatrices(mesh.skeleton.bones[j].matrixWorld, mesh.skeleton.boneInverses[j]);
    for (let e = 0; e < 16; e++) sum[e] += m.elements[e] * w;
  }
  out.fromArray(sum);
  return out.premultiply(mesh.bindMatrixInverse).premultiply(mesh.matrixWorld).multiply(mesh.bindMatrix);
}

export function tailorSuit(model: Object3D, waistBone: string, fit: SuitFit) {
  model.updateMatrixWorld(true);
  const waist = model.getObjectByName(waistBone)?.getWorldPosition(new Vector3());
  if (!waist) return;
  const A = new Matrix4();
  const w = new Vector3();
  const n = new Vector3();
  const p = new Vector3();
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const name = (mesh.material as MeshStandardMaterial).name;
    const jacket = JACKET.has(name);
    if (!jacket && name !== "suit-pants") return;
    mesh.skeleton.update();
    // Shared with the loaded asset and the other clones: work on a copy.
    const geo = mesh.geometry.clone();
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      skinMatrix(mesh, i, A);
      w.fromBufferAttribute(pos, i).applyMatrix4(A);
      n.fromBufferAttribute(nor, i).transformDirection(A);
      // Trousers: thighs only, the boot shafts run inside the lower leg.
      const legs = fit.legs * Math.min(1, Math.max(0, (w.y - (waist.y - 0.45)) / 0.15));
      p.copy(w).addScaledVector(n, -(jacket ? fit.shell : legs));
      if (jacket && fit.waist) {
        // A soft band around the waist, drawn toward the body's axis.
        const band = Math.max(0, 1 - ((w.y - waist.y - 0.06) / 0.14) ** 2);
        if (band > 0) {
          const inward = new Vector3(waist.x - w.x, 0, waist.z - w.z);
          const len = inward.length();
          if (len > 1e-4) p.addScaledVector(inward.divideScalar(len), fit.waist * band);
        }
      }
      p.applyMatrix4(A.invert());
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    geo.computeBoundingSphere();
    mesh.geometry = geo;
  });
}
