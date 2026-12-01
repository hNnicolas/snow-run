import type { Material, Mesh, Object3D } from 'three';

const params = new URLSearchParams(location.search);
const urlCurve = params.has('curve') ? Number(params.get('curve')) : NaN;

/** Courbure de l'horizon, réglable sans recompiler via ?curve=0.001. */
export const curveUniforms = {
  uCurve: { value: Number.isFinite(urlCurve) ? urlCurve : 0.00075 },
  uCurveStart: { value: 18 },
};

export const CURVE_DECL = 'uniform float uCurve;\nuniform float uCurveStart;';

/** À insérer après le calcul de mvPosition (espace caméra). */
export const CURVE_APPLY = `{
  float curveD = max(0.0, -mvPosition.z - uCurveStart);
  mvPosition.y -= uCurve * curveD * curveD;
  gl_Position = projectionMatrix * mvPosition;
}`;

const CURVABLE = new Set([
  'MeshStandardMaterial',
  'MeshBasicMaterial',
  'MeshLambertMaterial',
  'MeshPhongMaterial',
  'MeshToonMaterial',
  'MeshPhysicalMaterial',
]);
const curved = new WeakSet<Material>();

/** Ajoute la courbure en chaînant le patch existant (snowCover, sol, héros). */
export function curveMaterial<T extends Material>(mat: T): T {
  if (curved.has(mat) || !CURVABLE.has(mat.type) || mat.userData.noCurve) return mat;
  curved.add(mat);
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uCurve = curveUniforms.uCurve;
    shader.uniforms.uCurveStart = curveUniforms.uCurveStart;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CURVE_DECL}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${CURVE_APPLY}`);
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|curve`;
  mat.needsUpdate = true;
  return mat;
}

export function curveTree(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || o.userData.noCurve) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) curveMaterial(m);
  });
}
