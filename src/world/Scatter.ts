import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, type BufferGeometry, type Material } from 'three';
import type { ProtoPart } from '../core/Assets';

interface Batch {
  parts: ProtoPart[];
  meshes: InstancedMesh[];
  capacity: number;
  chunks: Map<number, Matrix4[]>;
  dirty: boolean;
  castShadow: boolean;
}

/**
 * Regroupe tous les objets répétés (sapins, rochers, chalets…) en InstancedMesh :
 * un draw call par pièce de modèle, quel que soit le nombre d'exemplaires.
 * Les instances sont rattachées à un tronçon et libérées avec lui.
 */
export class Scatter {
  readonly group = new Group();
  private batches = new Map<string, Batch>();

  register(key: string, parts: ProtoPart[], castShadow = false) {
    if (this.batches.has(key)) return;
    this.batches.set(key, { parts, meshes: [], capacity: 0, chunks: new Map(), dirty: false, castShadow });
  }

  registerGeometry(key: string, geometry: BufferGeometry, material: Material, castShadow = false) {
    this.register(key, [{ geometry, material }], castShadow);
  }

  has(key: string) {
    return this.batches.has(key);
  }

  add(chunk: number, key: string, m: Matrix4) {
    const b = this.batches.get(key);
    if (!b) throw new Error(`Scatter : clé inconnue ${key}`);
    let list = b.chunks.get(chunk);
    if (!list) b.chunks.set(chunk, (list = []));
    list.push(m.clone());
    b.dirty = true;
  }

  removeChunk(chunk: number) {
    for (const b of this.batches.values()) {
      if (b.chunks.delete(chunk)) b.dirty = true;
    }
  }

  clear() {
    for (const b of this.batches.values()) {
      b.chunks.clear();
      b.dirty = true;
    }
    this.commit();
  }

  /** Réécrit les matrices des lots modifiés (seulement lors d'un changement de tronçon). */
  commit() {
    for (const b of this.batches.values()) {
      if (!b.dirty) continue;
      b.dirty = false;
      let total = 0;
      for (const l of b.chunks.values()) total += l.length;
      if (total > b.capacity) this.grow(b, Math.max(16, Math.ceil(total * 1.5)));
      let i = 0;
      for (const l of b.chunks.values()) for (const m of l) {
        for (const mesh of b.meshes) mesh.setMatrixAt(i, m);
        i++;
      }
      for (const mesh of b.meshes) {
        mesh.count = total;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = total > 0;
        if (total > 0) mesh.computeBoundingSphere();
      }
    }
  }

  private grow(b: Batch, capacity: number) {
    for (const m of b.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    b.meshes = b.parts.map((p) => {
      const mesh = new InstancedMesh(p.geometry, p.material, capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    });
    b.capacity = capacity;
  }

  setShadows(keys: (key: string) => boolean) {
    for (const [k, b] of this.batches) {
      b.castShadow = keys(k);
      for (const m of b.meshes) m.castShadow = b.castShadow;
    }
  }
}
