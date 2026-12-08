import { Box3, BufferAttribute, Color, Matrix4, Vector3, type MeshStandardMaterial, type Object3D, type SkinnedMesh } from "three";

/**
 * Softer, rounder face for the CC riders, without touching the source models: bigger eyes,
 * fuller cheeks, a smaller nose, lifted mouth corners and blushing cheeks. Positions are edited
 * where they really are after skinning, then mapped back through each vertex's own skin matrix.
 */
export interface FaceSoftening {
  /** 0 (as modelled) to 1 (full kawaii). */
  strength: number;
}

const BLUSH = new Color(1, 0.6, 0.72);

type Bulge = { c: Vector3; r: number; k: number; lift?: Vector3 };

/** Smooth falloff: 1 at the centre, 0 at the radius. */
const falloff = (d: number, r: number) => (d >= r ? 0 : (1 - (d / r) ** 2) ** 2);

/** Least-squares sphere through points: the eye meshes only cover the front of the globe. */
function fitSphere(pts: Vector3[]) {
  // |p|² = 2c·p + d, solved by normal equations on (x, y, z, 1).
  const M = new Array<number>(16).fill(0);
  const b = [0, 0, 0, 0];
  for (const q of pts) {
    const row = [2 * q.x, 2 * q.y, 2 * q.z, 1];
    const rhs = q.lengthSq();
    for (let i = 0; i < 4; i++) {
      b[i] += row[i] * rhs;
      for (let j = 0; j < 4; j++) M[i * 4 + j] += row[i] * row[j];
    }
  }
  const inv = new Matrix4().set(...(M as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number])).invert().elements;
  // Matrix4.set takes row-major input; elements are column-major.
  const sol = [0, 1, 2, 3].map((i) => inv[i] * b[0] + inv[4 + i] * b[1] + inv[8 + i] * b[2] + inv[12 + i] * b[3]);
  return new Vector3(sol[0], sol[1], sol[2]);
}

/** Geometry → world for one vertex at the current pose: matrixWorld · bind⁻¹ · Σ wᵢ·boneᵢ·inverseᵢ · bind. */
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

export function softenFace(model: Object3D, eyes: [string, string], head: string, { strength: s }: FaceSoftening) {
  if (s <= 0) return;
  model.updateMatrixWorld(true);
  const headBone = model.getObjectByName(head);
  const eyeBone = model.getObjectByName(eyes[0]);
  if (!headBone || !eyeBone) return;

  const meshes: SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
  });
  meshes.forEach((m) => m.skeleton.update());
  const world = (mesh: SkinnedMesh, i: number, v: Vector3) => mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);

  // Eyeball centres from the eye meshes themselves: the eye bones sit off the globes.
  const eyeMeshes = meshes.filter((m) => (m.material as MeshStandardMaterial).name === "eye");
  // Eye meshes may be split in layers (globe, cornea): all their points, grouped by side.
  const pts: Vector3[] = [];
  for (const m of eyeMeshes) for (let i = 0; i < m.geometry.getAttribute("position").count; i++) pts.push(world(m, i, new Vector3()));
  if (pts.length < 8) return;
  const centre = pts.reduce((a, q) => a.add(q), new Vector3()).divideScalar(pts.length);
  const across = new Box3().setFromPoints(pts).getSize(new Vector3());
  const axis = across.x >= across.z ? "x" : "z";
  const fronts = new Vector3();
  const globes = [1, -1].map((sign) => {
    const own = pts.filter((q) => (q[axis] - centre[axis]) * sign > 0);
    const c = fitSphere(own);
    // The mesh covers the front of the globe: its box centre sits forward of the sphere's.
    fronts.add(new Box3().setFromPoints(own).getCenter(new Vector3()).sub(c));
    return c;
  });
  const lw = eyeBone.getWorldPosition(new Vector3());
  const [l, r] = globes[0].distanceTo(lw) < globes[1].distanceTo(lw) ? globes : [globes[1], globes[0]];

  const mid = l.clone().add(r).multiplyScalar(0.5);
  // Face frame: across the eyes, world up, and forward away from the skull.
  const side = l.clone().sub(r).normalize();
  const up = new Vector3(0, 1, 0);
  const fwd = fronts.clone();
  fwd.addScaledVector(up, -fwd.dot(up)).addScaledVector(side, -fwd.dot(side)).normalize();
  // Everything scales with the eye span (about 6 cm on an adult).
  const u = l.distanceTo(r) / 0.062;
  // Skin surface, to pin each feature where the face really is.
  const surface: Vector3[] = [];
  for (const m of meshes) {
    if ((m.material as MeshStandardMaterial).name !== "skin") continue;
    for (let i = 0; i < m.geometry.getAttribute("position").count; i++) {
      const v = world(m, i, new Vector3());
      if (v.distanceTo(mid) < 0.13 * u) surface.push(v);
    }
  }
  /** Point of the face seen straight on at (x, y) from the eye line, then `depth` under the skin. */
  const at = (x: number, y: number, depth = 0) => {
    const q = mid.clone().addScaledVector(side, x * u).addScaledVector(up, y * u);
    // Frontmost skin near the line of sight: the mouth's inside is part of the skin mesh too.
    let best: Vector3 | null = null;
    for (const v of surface) {
      const d = v.clone().sub(q);
      if (d.addScaledVector(fwd, -d.dot(fwd)).length() < 0.005 * u && (!best || v.dot(fwd) > best.dot(fwd))) best = v;
    }
    return (best ?? q).clone().addScaledVector(fwd, -depth * u);
  };

  const bulges: Bulge[] = [
    // Wider-open lids around the globes (the eyes themselves grow through their iris).
    { c: l, r: 0.03 * u, k: 0.22 * s },
    { c: r, r: 0.03 * u, k: 0.22 * s },
    // Fuller cheeks.
    { c: at(0.038, -0.036, 0.012), r: 0.032 * u, k: 0.12 * s },
    { c: at(-0.038, -0.036, 0.012), r: 0.032 * u, k: 0.12 * s },
    // Smaller nose.
    { c: at(0, -0.036, 0.008), r: 0.022 * u, k: -0.28 * s },
    // Mouth corners lifted into a soft smile.
    { c: at(0.023, -0.055), r: 0.009 * u, k: 0, lift: up.clone().multiplyScalar(0.004 * u * s).addScaledVector(fwd, -0.0015 * u * s) },
    { c: at(-0.023, -0.055), r: 0.009 * u, k: 0, lift: up.clone().multiplyScalar(0.004 * u * s).addScaledVector(fwd, -0.0015 * u * s) },
    // Upper lids raised: wide-open eyes.
    { c: at(0.031, 0.01), r: 0.013 * u, k: 0, lift: up.clone().multiplyScalar(0.0025 * u * s) },
    { c: at(-0.031, 0.01), r: 0.013 * u, k: 0, lift: up.clone().multiplyScalar(0.0025 * u * s) },
    // Raised, relaxed brows: an open, friendly look.
    { c: at(0.03, 0.022), r: 0.024 * u, k: 0, lift: up.clone().multiplyScalar(0.0035 * u * s) },
    { c: at(-0.03, 0.022), r: 0.024 * u, k: 0, lift: up.clone().multiplyScalar(0.0035 * u * s) },
    // Shorter, softer chin: a younger face.
    { c: at(0, -0.088, 0.012), r: 0.03 * u, k: -0.14 * s },
  ];
  const cheeks = [at(0.04, -0.034), at(-0.04, -0.034)];
  const blushR = 0.024 * u;
  const reach = Math.max(...bulges.map((b) => b.c.distanceTo(mid) + b.r));
  const w = new Vector3();
  const p = new Vector3();
  const A = new Matrix4();

  // Bigger irises: the eye texture is drawn larger around the pupil, the globes keep their shape.
  for (const mesh of eyeMeshes) {
    const geo = mesh.geometry.clone();
    const uv = geo.getAttribute("uv") as BufferAttribute;
    let front = 0;
    let best = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      const d = world(mesh, i, w).dot(fwd);
      if (d > best) (best = d), (front = i);
    }
    const cu = uv.getX(front);
    const cv = uv.getY(front);
    const k = 1 - 0.28 * s;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, cu + (uv.getX(i) - cu) * k, cv + (uv.getY(i) - cv) * k);
    uv.needsUpdate = true;
    mesh.geometry = geo;
  }

  for (const mesh of meshes) {
    if (eyeMeshes.includes(mesh)) continue;
    const count = mesh.geometry.getAttribute("position").count;
    const near: number[] = [];
    for (let i = 0; i < count; i++) if (world(mesh, i, w).distanceTo(mid) < reach) near.push(i);
    if (!near.length) continue;

    // Shared with the loaded asset and the other clones: work on copies.
    const geo = mesh.geometry.clone();
    const out = geo.getAttribute("position") as BufferAttribute;
    const skin = !Array.isArray(mesh.material) && (mesh.material as MeshStandardMaterial).name === "skin";
    const colors = skin ? new Float32Array(count * 3).fill(1) : null;
    for (const i of near) {
      world(mesh, i, w);
      p.copy(w);
      for (const g of bulges) {
        const f = falloff(w.distanceTo(g.c), g.r);
        if (!f) continue;
        p.addScaledVector(w.clone().sub(g.c), g.k * f);
        if (g.lift) p.addScaledVector(g.lift, f);
      }
      if (colors) {
        const t = Math.max(...cheeks.map((c) => falloff(w.distanceTo(c), blushR))) * 0.7 * s;
        colors[i * 3] = 1 + (BLUSH.r - 1) * t;
        colors[i * 3 + 1] = 1 + (BLUSH.g - 1) * t;
        colors[i * 3 + 2] = 1 + (BLUSH.b - 1) * t;
      }
      if (p.equals(w)) continue;
      p.applyMatrix4(skinMatrix(mesh, i, A).invert());
      out.setXYZ(i, p.x, p.y, p.z);
    }
    out.needsUpdate = true;
    geo.computeBoundingSphere();
    mesh.geometry = geo;
    if (colors) {
      geo.setAttribute("color", new BufferAttribute(colors, 3));
      const mat = (mesh.material as MeshStandardMaterial).clone();
      mat.vertexColors = true;
      // Smoother, warmer skin.
      mat.roughness = Math.min(mat.roughness, 0.5);
      mat.color.multiply(new Color(1.04, 1.0, 0.99));
      mesh.material = mat;
    }
  }
}
