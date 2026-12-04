import { ShaderChunk, type Material, type Mesh, type Object3D } from 'three';
import curvePars from '../shaders/vertex/curve.pars.glsl?raw';
import curve from '../shaders/vertex/curve.glsl?raw';
import { inject } from '../shaders/inject';

const params = new URLSearchParams(location.search);
const urlCurve = params.has('curve') ? Number(params.get('curve')) : NaN;

/** Horizon curvature, tweak without rebuild via ?curve=0.001. */
export const curveUniforms = {
  uCurve: { value: Number.isFinite(urlCurve) ? urlCurve : 0.00075 },
  uCurveStart: { value: 18 },
};

// Available to every shader as #include <curve_pars_vertex> / <curve_vertex> (after mvPosition).
Object.assign(ShaderChunk as Record<string, string>, { curve_pars_vertex: curvePars, curve_vertex: curve });

const CURVABLE = new Set([
  'MeshStandardMaterial',
  'MeshBasicMaterial',
  'MeshLambertMaterial',
  'MeshPhongMaterial',
  'MeshToonMaterial',
  'MeshPhysicalMaterial',
]);
const curved = new WeakSet<Material>();

/** Chains the existing patch (snowCover, ground, hero). */
export function curveMaterial<T extends Material>(mat: T): T {
  if (curved.has(mat) || !CURVABLE.has(mat.type) || mat.userData.noCurve) return mat;
  curved.add(mat);
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uCurve = curveUniforms.uCurve;
    shader.uniforms.uCurveStart = curveUniforms.uCurveStart;
    shader.vertexShader = inject(inject(shader.vertexShader, 'common', '#include <curve_pars_vertex>'), 'project_vertex', '#include <curve_vertex>');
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
