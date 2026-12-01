import {
  AnimationClip,
  BufferAttribute,
  BufferGeometry,
  Cache,
  Group,
  LoadingManager,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  TextureLoader,
  RepeatWrapping,
  Vector3,
  Box3,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { snowCover } from '../world/materials';

Cache.enabled = true;

const BASE = `${import.meta.env.BASE_URL}assets/`;

/** Une pièce instanciable : géométrie (transformations déjà appliquées) + matériau partagé. */
export interface ProtoPart {
  geometry: BufferGeometry;
  material: Material;
}
export interface Proto {
  name: string;
  parts: ProtoPart[];
  size: Vector3;
}
export interface CharacterAsset {
  scene: Group;
  clips: AnimationClip[];
}

/** Manifeste : chaque modèle est déclaré une fois, avec les groupes qui en ont besoin. */
const MODELS = {
  holiday: [
    'tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree-decorated-snow', 'tree-decorated',
    'rocks-large', 'rocks-medium', 'rocks-small', 'snowman', 'snowman-hat', 'snow-bunker', 'snow-pile',
    'sled', 'sled-long', 'present-a-cube', 'present-b-round', 'present-a-round', 'present-b-cube',
    'lantern', 'lantern-hanging', 'lights-colored', 'reindeer', 'snowflake-a', 'wreath-decorated',
    'bench', 'cabin-fence', 'nutcracker', 'candy-cane-red',
  ],
  nature: [
    'tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA',
    'tree_pineRoundD', 'tree_pineDefaultA', 'tree_pineDefaultB', 'tree_pineGroundA', 'rock_largeA',
    'rock_tallE', 'rock_tallH', 'rock_tallJ', 'cliff_large_rock', 'cliff_block_rock', 'log_large', 'log',
    'stump_old', 'fence_planks', 'fence_simple', 'bridge_wood',
  ],
  characters: ['character-male-g', 'character-female-c', 'character-male-b', 'character-female-b'],
} as const;

export type ProtoName = (typeof MODELS.holiday)[number] | (typeof MODELS.nature)[number];
export type CharacterName = (typeof MODELS.characters)[number];

class AssetStore {
  private protos = new Map<string, Proto>();
  private characters = new Map<string, CharacterAsset>();
  private materials = new Map<string, Material>();
  textures: { snowNormal: Texture | null } = { snowNormal: null };
  private loader: GLTFLoader;
  private manager = new LoadingManager();
  private loadedAll: Promise<void> | null = null;

  constructor() {
    this.loader = new GLTFLoader(this.manager);
  }

  proto(name: ProtoName): Proto {
    const p = this.protos.get(name);
    if (!p) throw new Error(`Modèle non chargé : ${name}`);
    return p;
  }

  has(name: string) {
    return this.protos.has(name);
  }

  character(name: CharacterName): CharacterAsset {
    const c = this.characters.get(name);
    if (!c) throw new Error(`Personnage non chargé : ${name}`);
    return c;
  }

  /**
   * Charge tout (≈ 2,4 Mo, fichiers de 5 à 260 Ko). La progression est réelle :
   * elle compte les fichiers effectivement reçus, textures comprises.
   */
  loadAll(onProgress: (ratio: number) => void): Promise<void> {
    if (this.loadedAll) return this.loadedAll;
    const jobs: Array<() => Promise<void>> = [];
    for (const n of MODELS.characters) jobs.push(() => this.loadCharacter(n));
    for (const n of MODELS.holiday) jobs.push(() => this.loadProto(`models/holiday/${n}.glb`, n, true));
    for (const n of MODELS.nature) jobs.push(() => this.loadProto(`models/nature/${n}.glb`, n, false));
    jobs.push(() => this.loadTextures());
    let done = 0;
    const total = jobs.length;
    onProgress(0);
    // Concurrence limitée : évite d'ouvrir 50 requêtes d'un coup sur mobile.
    const queue = [...jobs];
    const worker = async () => {
      while (queue.length) {
        const job = queue.shift()!;
        await job();
        done++;
        onProgress(done / total);
      }
    };
    this.loadedAll = Promise.all(Array.from({ length: 6 }, worker)).then(() => undefined);
    return this.loadedAll;
  }

  private async loadTextures() {
    const tex = await new TextureLoader().loadAsync(`${BASE}textures/snow/snow_nor_512.jpg`);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.anisotropy = 4;
    this.textures.snowNormal = tex;
  }

  private async loadCharacter(name: string) {
    const gltf = await this.loader.loadAsync(`${BASE}models/characters/${name}.glb`);
    gltf.scene.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    this.characters.set(name, { scene: gltf.scene, clips: gltf.animations });
  }

  private async loadProto(path: string, name: string, textured: boolean) {
    const gltf = await this.loader.loadAsync(BASE + path);
    const group = path.split('/')[1];
    const parts: ProtoPart[] = [];
    gltf.scene.updateMatrixWorld(true);
    const box = new Box3();
    gltf.scene.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone().applyMatrix4(new Matrix4().copy(mesh.matrixWorld));
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.length === 1) parts.push({ geometry, material: this.shareMaterial(mats[0], textured, group) });
      else {
        // Géométrie multi-matériaux : une pièce par groupe.
        for (const g of geometry.groups) {
          const sub = geometry.clone();
          sub.setIndex(new BufferAttribute(geometry.index!.array.slice(g.start, g.start + g.count), 1));
          sub.clearGroups();
          parts.push({ geometry: sub, material: this.shareMaterial(mats[g.materialIndex ?? 0], textured, group) });
        }
      }
    });
    // Le pied du modèle est posé à y = 0.
    for (const p of parts) p.geometry.translate(0, -box.min.y, 0);
    this.protos.set(name, { name, parts, size: box.getSize(new Vector3()) });
  }

  /** Un matériau par apparence : moins de changements d'état GPU et de programmes. */
  private shareMaterial(src: Material, textured: boolean, group: string): Material {
    const m = src as MeshStandardMaterial;
    const key = textured ? `tex:${group}` : `col:${m.color?.getHexString()}:${m.name}`;
    let shared = this.materials.get(key);
    if (!shared) {
      const mat = new MeshStandardMaterial({
        map: m.map ?? null,
        color: m.color,
        roughness: Math.max(m.roughness ?? 0.8, 0.65),
        metalness: 0,
        flatShading: !textured,
      });
      snowCover(mat, textured ? 0.25 : 1);
      shared = mat;
      this.materials.set(key, shared);
    }
    return shared;
  }
}

export const assets = new AssetStore();
