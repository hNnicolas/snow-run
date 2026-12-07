import type { InstancedMesh, Object3D, SkinnedMesh, Texture } from 'three';
import { assets } from '../core/Assets';

/** Frees the GPU copies of the geometry and textures under `root` that the shared assets do not own. */
export function freeGpu(root: Object3D, keep: Set<object> = assets.owned()) {
  root.traverse((o) => {
    const mesh = o as InstancedMesh;
    if (!mesh.isMesh) return;
    if (!keep.has(mesh.geometry)) mesh.geometry.dispose();
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture && !keep.has(v)) (v as Texture).dispose();
    }
    if (mesh.isInstancedMesh) mesh.dispose();
    // Skinned clones own their skeleton and its bone texture.
    if ((o as SkinnedMesh).isSkinnedMesh) (o as SkinnedMesh).skeleton.dispose();
  });
}
