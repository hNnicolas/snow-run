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
  EquirectangularReflectionMapping,
  SRGBColorSpace,
  Vector3,
  Box3,
  Color,
  DoubleSide,
  FrontSide,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { snowCover } from '../world/materials';

Cache.enabled = true;

const BASE = `${import.meta.env.BASE_URL}assets/`;

export interface ProtoPart {
  geometry: BufferGeometry;
  material: Material;
}
export interface Proto {
  name: string;
  parts: ProtoPart[];
  size: Vector3;
}
/** Models whose transparent cards render as cut-outs. */
const CUTOUT = new Set(['sakura']);

export interface CharacterAsset {
  scene: Group;
  clips: AnimationClip[];
}

/** Font for painted textures (letters, arches, ?, x2). Apache 2.0. */
export const DISPLAY_FONT = '"Luckiest Guy", system-ui, sans-serif';
async function loadFont() {
  try {
    const face = new FontFace('Luckiest Guy', `url(${BASE}fonts/LuckiestGuy-Regular.ttf)`);
    (document.fonts as unknown as Set<FontFace>).add(await face.load());
  } catch {
  }
}

const MODELS = {
  holiday: [
    'tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree-decorated-snow', 'tree-decorated',
    'rocks-large', 'rocks-medium', 'rocks-small', 'snowman', 'snowman-hat', 'snow-bunker', 'snow-pile',
    'sled', 'sled-long', 'present-a-cube', 'present-b-round', 'present-a-round', 'present-b-cube',
    'lantern', 'lights-colored', 'reindeer', 'snowflake-a', 'wreath-decorated',
    'bench', 'cabin-fence', 'nutcracker', 'candy-cane-red',
  ],
  nature: [
    'tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA',
    'tree_pineRoundD', 'tree_pineDefaultA', 'tree_pineDefaultB', 'tree_pineGroundA', 'rock_largeA',
    'rock_tallE', 'rock_tallH', 'rock_tallJ', 'log_large', 'log',
    'stump_old', 'fence_simple',
  ],
  resort: ['snowcat', 'chair', 'chalet-cabin', 'bridge-rope', 'xmas-bulb', 'santa-sleigh', 'igloo', 'street-lamp', 'sign', 'arch', 'gold-coin', 'magnet', 'boots', 'kicker', 'piste-flag', 'hazard-pole', 'star-coin', 'ice-block', 'net-fence', 'cottage', 'chalet-alpine', 'lift-pylon', 'tunnel-mountain', 'ski-pole', 'chevron', 'race-banner', 'mountain-peak', 'tunnel-rock', 'cave-bulb'],
  japan: [
    'torii-small', 'torii-gate', 'lantern-gate', 'stone-lamp', 'toro-red', 'pagoda', 'pagoda-dark',
    'bamboo-a', 'vending', 'fox-shrine', 'gassho', 'ryokan-room', 'machiya', 'andon', 'oke', 'hot-spring', 'chochin',
    'kadomatsu', 'matsu', 'ume', 'shiba', 'hokora', 'matsu-b', 'torii-low', 'toro-moss', 'stone-bridge', 'sakura',
  ],
  himalaya: ['stupa', 'prayer-wheel', 'yak', 'tent-a', 'tent-b'],
  characters: ['character-male-g', 'character-female-c', 'character-male-b', 'character-female-b'],
} as const;

const NATURE_PALETTE: Record<string, number> = {
  leafsDark: 0x2c5a3c,
  woodBarkDark: 0x5a3b2a,
  woodBark: 0x6b4630,
  woodInner: 0xc9a27a,
  wood: 0x8a6142,
  woodDark: 0x5e4030,
  dirt: 0x707078,
  grass: 0xf1f5fb,
  stone: 0x8a8f96,
};

export type ProtoName = (typeof MODELS.holiday)[number] | (typeof MODELS.nature)[number] | (typeof MODELS.japan)[number] | (typeof MODELS.resort)[number] | (typeof MODELS.himalaya)[number];
export type CharacterName = (typeof MODELS.characters)[number];

/** Dequantize: meshopt-quantized attributes break once transformed. */
export function toFloat(g: BufferGeometry) {
  for (const [name, attr] of Object.entries(g.attributes)) {
    const a = attr as BufferAttribute;
    if (a.array instanceof Float32Array && !a.normalized) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  return g;
}

class AssetStore {
  private protos = new Map<string, Proto>();
  private characters = new Map<string, CharacterAsset>();
  private riderJobs = new Map<string, Promise<CharacterAsset>>();
  private gearScenes = new Map<string, Group>();
  private mysteryParts: ProtoPart[] = [];
  private materials = new Map<string, Material>();
  textures: {
    snowNormal: Texture | null;
    snowColor: Texture | null;
    fireworks: Texture | null;
    ice: { color: Texture; normal: Texture } | null;
    env: Partial<Record<'day' | 'sunset' | 'night', Texture>>;
    fx: Partial<Record<'snow' | 'spark' | 'puff' | 'halo', Texture>>;
    powder: { color: Texture; normal: Texture } | null;
  } = { snowNormal: null, snowColor: null, fireworks: null, ice: null, env: {}, fx: {}, powder: null };
  private loader: GLTFLoader;
  private manager = new LoadingManager();
  private loadedAll: Promise<void> | null = null;

  constructor() {
    this.loader = new GLTFLoader(this.manager);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  proto(name: ProtoName): Proto {
    const p = this.protos.get(name);
    if (!p) throw new Error(`Modèle non chargé : ${name}`);
    return p;
  }

  has(name: string) {
    return this.protos.has(name);
  }

  hasCreature(name: string) {
    return this.characters.has(`creature:${name}`);
  }

  /** Animated ski and snowboard instructors: fetched in the background after startup (1.1 MB). */
  loadInstructors() {
    return Promise.all(
      ['snowboarder', 'ski-instructor'].map((n) => this.loadCharacter(n, 'creatures', `creature:${n}`).catch(() => undefined)),
    );
  }

  /** Riders met on the piste, fetched in the background (their own cards stay on demand). */
  loadPisteRiders(ids: string[]) {
    return Promise.all(ids.map((id) => this.loadRider(id).catch(() => undefined)));
  }

  creature(name: 'yeti' | 'macaque' | 'oni' | 'samurai-oni' | 'snowboarder' | 'ski-instructor'): CharacterAsset {
    const c = this.characters.get(`creature:${name}`);
    if (!c) throw new Error(`Créature non chargée : ${name}`);
    return c;
  }

  /** Riders: loaded on demand (about 700 KB each). */
  async loadRider(id: string): Promise<CharacterAsset> {
    const key = `rider:${id}`;
    const ready = this.characters.get(key);
    if (ready) return ready;
    let pending = this.riderJobs.get(id);
    if (!pending) {
      pending = this.loadCharacter(id, 'riders', key).then(() => this.characters.get(key)!);
      this.riderJobs.set(id, pending);
    }
    return pending;
  }

  private headwearJob: Promise<void> | null = null;

  /** Shop headwear: fetched when first worn or browsed, not at start. */
  loadHeadwear() {
    return (this.headwearJob ??= this.loadGearPack('headwear').catch((e) => {
      this.headwearJob = null;
      throw e;
    }));
  }

  hasGear(name: string) {
    return this.gearScenes.has(name);
  }

  private async loadGearPack(pack: string) {
    const g = await this.loader.loadAsync(`${BASE}models/pack-${pack}.glb`);
    for (const c of [...g.scene.children]) {
      c.position.set(0, 0, 0);
      const wrap = new Group();
      wrap.add(c);
      this.gearScenes.set(c.name.replace(/^P_/, ''), wrap);
    }
  }

  gear(name: string): Group {
    const g = this.gearScenes.get(name);
    if (!g) throw new Error(`Équipement non chargé : ${name}`);
    return g;
  }

  mystery(): ProtoPart[] {
    return this.mysteryParts;
  }

  rider(id: string): CharacterAsset | null {
    return this.characters.get(`rider:${id}`) ?? null;
  }

  character(name: CharacterName): CharacterAsset {
    const c = this.characters.get(name);
    if (!c) throw new Error(`Personnage non chargé : ${name}`);
    return c;
  }

  loadAll(onProgress: (ratio: number) => void): Promise<void> {
    if (this.loadedAll) return this.loadedAll;
    const jobs: Array<() => Promise<void>> = [];
    for (const n of MODELS.characters) jobs.push(() => this.loadCharacter(n));
    jobs.push(() => this.loadCharacter('yeti', 'creatures', 'creature:yeti'));
    jobs.push(() => this.loadPack('holiday', MODELS.holiday, true));
    jobs.push(() => this.loadPack('nature', MODELS.nature, false));
    jobs.push(() => this.loadPack('resort', MODELS.resort, false));
    jobs.push(() => this.loadTextures());
    jobs.push(() => this.loadMystery());
    jobs.push(() => this.loadGearPack('gear'));
    let done = 0;
    const total = jobs.length;
    onProgress(0);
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

  private async loadMystery() {
    const gltf = await this.loader.loadAsync(`${BASE}models/props/mystery.glb`);
    gltf.scene.updateMatrixWorld(true);
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15, emissive: 0x2a0d55, emissiveIntensity: 0.35 });
    const box = new Box3();
    gltf.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const geometry = toFloat(mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      this.mysteryParts.push({ geometry, material });
    });
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const k = 1 / Math.max(size.x, size.y, size.z);
    for (const p of this.mysteryParts) p.geometry.translate(-center.x, -center.y, -center.z).scale(k, k, k);
  }

  private async loadTextures() {
    const tex = await new TextureLoader().loadAsync(`${BASE}textures/snow/snow_nor_512.jpg`);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.anisotropy = 4;
    this.textures.snowNormal = tex;
    const fw = await new TextureLoader().loadAsync(`${BASE}textures/fireworks.png`);
    fw.generateMipmaps = true;
    this.textures.fireworks = fw;
    const load = (path: string) => new TextureLoader().loadAsync(`${BASE}textures/${path}`);
    const fxNames = ['snow', 'spark', 'puff', 'halo'] as const;
    const [fx, powderColor, powderNormal] = await Promise.all([
      Promise.all(fxNames.map((n) => load(`fx/${n}.png`))),
      load('powder/powder_color.jpg'),
      load('powder/powder_normal.jpg'),
      loadFont(),
    ]);
    fxNames.forEach((n, i) => (this.textures.fx[n] = fx[i]));
    for (const t of [powderColor, powderNormal]) t.wrapS = t.wrapT = RepeatWrapping;
    powderColor.colorSpace = SRGBColorSpace;
    this.textures.powder = { color: powderColor, normal: powderNormal };
    const [snow, iceColor, iceNormal, day, sunset, night] = await Promise.all([
      load('snow/snow_diff_512.jpg'),
      load('ice/ice_color.jpg'),
      load('ice/ice_normal.jpg'),
      load('env/day.jpg'),
      load('env/sunset.jpg'),
      load('env/night.jpg'),
    ]);
    snow.wrapS = snow.wrapT = RepeatWrapping;
    snow.colorSpace = SRGBColorSpace;
    snow.anisotropy = 4;
    this.textures.snowColor = snow;
    for (const t of [iceColor, iceNormal]) t.wrapS = t.wrapT = RepeatWrapping;
    iceColor.colorSpace = SRGBColorSpace;
    this.textures.ice = { color: iceColor, normal: iceNormal };
    for (const [k, t] of [['day', day], ['sunset', sunset], ['night', night]] as const) {
      t.mapping = EquirectangularReflectionMapping;
      t.colorSpace = SRGBColorSpace;
      this.textures.env[k] = t;
    }
  }

  /** GPU resources kept for every course: a world unloading must not free them. */
  owned() {
    const keep = new Set<object>();
    const material = (m: Material) => {
      keep.add(m);
      for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture) keep.add(v as Texture);
    };
    const part = (p: ProtoPart) => {
      keep.add(p.geometry);
      material(p.material);
    };
    const scene = (root: Object3D | null) =>
      root?.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        keep.add(mesh.geometry);
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material(m);
      });
    for (const p of this.protos.values()) p.parts.forEach(part);
    this.mysteryParts.forEach(part);
    this.materials.forEach(material);
    for (const c of this.characters.values()) scene(c.scene);
    this.gearScenes.forEach(scene);
    scene(this.fuji);
    scene(this.everest);
    const t = this.textures;
    for (const tex of [t.snowNormal, t.snowColor, t.fireworks, t.ice?.color, t.ice?.normal, t.powder?.color, t.powder?.normal, ...Object.values(t.env), ...Object.values(t.fx), ...this.skies.values()]) {
      if (tex) keep.add(tex);
    }
    return keep;
  }

  private skyJobs = new Map<string, Promise<Texture>>();
  /** Sky photos already decoded, usable in the same frame. */
  readonly skies = new Map<string, Texture>();

  sky(id: 'day' | 'sunset' | 'night') {
    let job = this.skyJobs.get(id);
    if (!job) {
      job = new TextureLoader().loadAsync(`${BASE}textures/sky/${id}.jpg`).then((t) => {
        t.colorSpace = SRGBColorSpace;
        t.wrapS = RepeatWrapping;
        t.anisotropy = 4;
        this.skies.set(id, t);
        return t;
      });
      this.skyJobs.set(id, job);
    }
    return job;
  }

  private async loadCharacter(name: string, dir = 'characters', key = name) {
    const gltf = await this.loader.loadAsync(`${BASE}models/${dir}/${name}.glb`);
    gltf.scene.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    this.characters.set(key, { scene: gltf.scene, clips: gltf.animations });
  }

  private japanJob: Promise<void> | null = null;
  private fuji: Group | null = null;
  private himalayaJob: Promise<void> | null = null;
  private everest: Group | null = null;

  /** Recenter xz, base at y=0, scale, optional quarter turn. Ready for InstancedMesh. */
  fitted(name: ProtoName, sx: number, sy: number, sz: number, quarter = false): ProtoPart[] {
    const proto = this.proto(name);
    const box = new Box3();
    for (const p of proto.parts) {
      p.geometry.computeBoundingBox();
      box.union(p.geometry.boundingBox!);
    }
    const c = box.getCenter(new Vector3());
    const m = new Matrix4().makeScale(sx, sy, sz).multiply(new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    if (quarter) m.premultiply(new Matrix4().makeRotationY(Math.PI / 2));
    return proto.parts.map((p) => ({ geometry: p.geometry.clone().applyMatrix4(m), material: p.material }));
  }

  fujiModel() {
    return this.fuji;
  }

  everestModel() {
    return this.everest;
  }

  /** Himalayan Peaks pack: loaded on demand. */
  loadHimalaya() {
    this.himalayaJob ??= Promise.all([
      this.loadPack('himalaya', MODELS.himalaya, false),
      this.loadCharacter('samurai-oni', 'creatures', 'creature:samurai-oni'),
      this.loader.loadAsync(`${BASE}models/everest.glb`).then((g) => (this.everest = g.scene)),
    ]).then(() => undefined);
    return this.himalayaJob;
  }

  /** Japan pack: loaded on demand. */
  loadJapan() {
    this.japanJob ??= Promise.all([
      this.loadPack('japan', MODELS.japan, false),
      this.loadCharacter('macaque', 'creatures', 'creature:macaque'),
      this.loadCharacter('oni', 'creatures', 'creature:oni'),
      this.loader.loadAsync(`${BASE}models/fuji.glb`).then((g) => (this.fuji = g.scene)),
    ]).then(() => undefined);
    return this.japanJob;
  }

  private async loadPack(group: keyof typeof MODELS, names: readonly string[], textured: boolean) {
    const gltf = await this.loader.loadAsync(`${BASE}models/pack-${group}.glb`);
    for (const n of names) {
      const root = gltf.scene.children.find((c) => c.name === `P_${n}`);
      if (!root) throw new Error(`Modèle absent du paquet ${group} : ${n}`);
      root.position.set(0, 0, 0);
      this.buildProto(root, n, textured, group);
    }
  }

  private buildProto(root: Object3D, name: string, textured: boolean, group: string) {
    const parts: ProtoPart[] = [];
    root.updateMatrixWorld(true);
    const box = new Box3();
    root.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const geometry = toFloat(mesh.geometry.clone()).applyMatrix4(new Matrix4().copy(mesh.matrixWorld));
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const vc = !!geometry.getAttribute('color');
      const cutout = CUTOUT.has(name);
      if (mats.length === 1) parts.push({ geometry, material: this.shareMaterial(mats[0], textured, group, vc, cutout) });
      else {
        for (const g of geometry.groups) {
          const sub = geometry.clone();
          sub.setIndex(new BufferAttribute(geometry.index!.array.slice(g.start, g.start + g.count), 1));
          sub.clearGroups();
          parts.push({ geometry: sub, material: this.shareMaterial(mats[g.materialIndex ?? 0], textured, group, vc, cutout) });
        }
      }
    });
    for (const p of parts) p.geometry.translate(0, -box.min.y, 0);
    this.protos.set(name, { name, parts, size: box.getSize(new Vector3()) });
  }

  private shareMaterial(src: Material, textured: boolean, group: string, vc = false, cutout = false): Material {
    const m = src as MeshStandardMaterial;
    const key = textured ? `tex:${group}` : `${group}:${m.color?.getHexString()}:${m.name}:${vc}:${cutout}`;
    let shared = this.materials.get(key);
    if (!shared) {
      const mat = new MeshStandardMaterial({
        map: m.map ?? null,
        color: group === 'nature' && NATURE_PALETTE[m.name] !== undefined ? new Color(NATURE_PALETTE[m.name]) : m.color,
        roughness: Math.max(m.roughness ?? 0.8, 0.65),
        metalness: 0,
        flatShading: !textured && !(group === 'himalaya' && m.map),
        vertexColors: vc,
        // Cut-out cards (blossoms): alpha test instead of blending, nothing to sort.
        transparent: m.transparent && !cutout,
        alphaTest: cutout && m.transparent ? 0.5 : 0,
        side: cutout ? DoubleSide : FrontSide,
        opacity: m.opacity,
      });
      mat.name = m.name;
      // Resort models: original colors, no snow cover.
      // Japan: light snow only, else bamboo leaves turn into white quads.
      // Yak fur stays dark: no snow.
      if (group !== 'resort' && m.name !== 'Yak') snowCover(mat, textured ? 0.25 : group === 'japan' || group === 'himalaya' ? 0.35 : 1);
      shared = mat;
      this.materials.set(key, shared);
    }
    return shared;
  }
}

export const assets = new AssetStore();
