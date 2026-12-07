import { AdditiveBlending, Box3, BoxGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Raycaster, Vector2, type Material, Quaternion, Vector3, Euler, Group } from 'three';
import { inject } from '../shaders/inject';
import tunnelBorePars from '../shaders/fragment/tunnel-bore.pars.glsl?raw';
import tunnelBore from '../shaders/fragment/tunnel-bore.glsl?raw';
import lampHaloBegin from '../shaders/vertex/lamp-halo-begin.glsl?raw';
import lampHaloVert from '../shaders/vertex/lamp-halo.glsl?raw';
import pisteFlagPars from '../shaders/fragment/piste-flag.pars.glsl?raw';
import pisteFlagFrag from '../shaders/fragment/piste-flag.glsl?raw';
import { assets, type ProtoName, type ProtoPart } from '../core/Assets';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inFork, offPisteAt, PISTE_COLOR, type CourseDef } from '../game/courses';
import { rng, type Rng } from '../util/math';
import { CHUNK_LENGTH, groundHeight } from './Terrain';
import { LANE_WIDTH } from './Track';
import { snowCover } from './materials';

function safetyNet(length: number, sections: number) {
  const size = assets.proto('net-fence').size;
  const step = length / sections;
  const parts = assets.fitted('net-fence', step / size.x, 1.8 / size.y, 1, true);
  return parts.map((p) => {
    const tiles = Array.from({ length: sections }, (_, i) => p.geometry.clone().translate(0, 0, -length / 2 + step * (i + 0.5)));
    const mat = (p.material as MeshStandardMaterial).clone();
    mat.map = null;
    mat.color.set(0xff6a1a);
    return { geometry: mergeGeometries(tiles, false)!, material: mat as Material };
  });
}

function bridgePiers(span: number, height: number) {
  const size = assets.proto('rock_tallE').size;
  return assets.fitted('rock_tallE', 2.6 / size.x, (height + 4) / size.y, 4.4 / size.z).map((p) => {
    const piers = [-1, 1].map((sx) => p.geometry.clone().rotateY(sx > 0 ? Math.PI : 0).translate((sx * span) / 2, -4, 0));
    return { geometry: mergeGeometries(piers, false)!, material: p.material };
  });
}

function bridgeBulbs(span: number, height: number) {
  return Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return new Vector3(-span / 2 + t * span, height - 0.7 - Math.sin(t * Math.PI) * 0.6, 1.6);
  });
}

const TUNNEL_LENGTH = 72;
/** Divider between piste and off-piste lanes. */
const FORK_D = LANE_WIDTH * 0.5;
/** Model units: placed width, stage top, water surface, pool center. */
const ONSEN_WIDTH = 14;
/** Height of the chochin lantern posts. */
const CHOCHIN_POST = 2.4;
const ONSEN_STAGE = 0.96;
const ONSEN_SURFACE = 0.82;
const ONSEN_WATER = [2.15, 1.78];
const bore = {
  uBore: { value: Array.from({ length: 6 }, () => new Vector3()) },
  uBoreCount: { value: 0 },
  uBoreSize: { value: new Vector2() },
};

const TUNNEL_HEIGHT = 11;
const TUNNEL_STEP = 8;
function tunnelRock(pisteHalf: number) {
  const size = assets.proto('tunnel-rock').size;
  return assets.fitted('tunnel-rock', (pisteHalf * 2 + 4) / size.x, TUNNEL_HEIGHT / size.y, TUNNEL_STEP / size.z).map((p) => {
    const mat = (p.material as MeshStandardMaterial).clone();
    mat.side = DoubleSide;
    return { geometry: p.geometry, material: mat as Material };
  });
}

/** Lowest point of the vault above the piste axis, in section units. */
function vaultHeight(parts: ProtoPart[]) {
  const rock = parts.map((p) => new Mesh(p.geometry, new MeshBasicMaterial({ side: DoubleSide })));
  const ray = new Raycaster();
  let low = TUNNEL_HEIGHT;
  for (let z = -TUNNEL_STEP / 2; z <= TUNNEL_STEP / 2; z += 1) {
    ray.set(new Vector3(0, 1, z), UP);
    const hit = ray.intersectObjects(rock, false)[0];
    if (hit) low = Math.min(low, hit.point.y);
  }
  for (const m of rock) (m.material as Material).dispose();
  return low;
}

/** Bare bulb hanging from the vault on its cord. */
const CAVE_BULB = 0.2;
function caveBulb() {
  const parts = assets.fitted('cave-bulb', CAVE_BULB, CAVE_BULB, CAVE_BULB).map((p) => ({
    geometry: p.geometry,
    material: p.material.name === 'light' ? (caveBulbGlass as Material) : p.material,
  }));
  const glass = new Box3();
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    if (p.material === caveBulbGlass) glass.union(p.geometry.boundingBox!);
  }
  return { parts, top: assets.proto('cave-bulb').size.y * CAVE_BULB, glass: glass.getCenter(new Vector3()).y };
}

/** Rock hollowed in the shader around the tube (half-ellipse). */
function tunnelMountain(boreWidth: number) {
  bore.uBoreSize.value.set(boreWidth, boreWidth * 1.15);
  return assets.fitted('tunnel-mountain', 1, 1, 1).map((p) => {
    const mat = snowCover((p.material as MeshStandardMaterial).clone(), 0.7);
    const snow = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      snow.call(mat, shader, renderer);
      Object.assign(shader.uniforms, bore);
      shader.fragmentShader = inject(inject(shader.fragmentShader, 'common', tunnelBorePars), 'clipping_planes_fragment', tunnelBore);
    };
    mat.customProgramCacheKey = () => 'tunnel-mountain';
    return { geometry: p.geometry, material: mat as Material };
  });
}

export const lampHalo = { opacity: 1 };
const haloMaterials = new Set<MeshBasicMaterial>();
export function setHaloOpacity(v: number) {
  lampHalo.opacity = v;
  for (const m of haloMaterials) m.opacity = v;
}
function haloMaterial(daylight = true) {
  const mat = new MeshBasicMaterial({
    opacity: daylight ? lampHalo.opacity : 1,
    map: assets.textures.fx.halo ?? null,
    color: new Color(0xffc46b).multiplyScalar(1.6),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = inject(shader.vertexShader.replace('#include <begin_vertex>', lampHaloBegin), 'project_vertex', lampHaloVert);
  };
  mat.customProgramCacheKey = () => 'lamp-halo';
  if (daylight) haloMaterials.add(mat);
  return mat;
}

function pisteFlag(color: number) {
  const size = assets.proto('piste-flag').size;
  const k = 2 / size.y;
  const parts = assets.fitted('piste-flag', k, k, k);
  const tint = new Color(color);
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    p.geometry.translate(-p.geometry.boundingBox!.min.x - 0.05, 0, 0);
    const mat = (p.material as MeshStandardMaterial).clone();
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFlag = { value: tint };
      shader.fragmentShader = inject(inject(shader.fragmentShader, 'common', pisteFlagPars), 'map_fragment', pisteFlagFrag);
    };
    mat.customProgramCacheKey = () => `piste-flag-${color}`;
    p.material = mat;
  }
  return parts;
}

function archFrame(width: number, color: number) {
  const size = assets.proto('arch').size;
  const parts = assets.fitted('arch', 0.9 / size.x, 6.8 / size.y, (width + 1.4) / size.z, true);
  const mat = new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0 });
  return parts.map((p) => ({ geometry: p.geometry, material: mat }));
}

const LAMP_HEIGHT = 3.4;

const UP = new Vector3(0, 1, 0);
/** First `period * k + offset` at or after `s0`: a chunk never skips a spot of the grid. */
const gridFrom = (s0: number, period: number, offset: number) => Math.ceil((s0 - offset) / period) * period + offset;
const FOOT = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]];
import type { Track } from './Track';
import { Scatter } from './Scatter';
import { MACAQUE_HEIGHT, type MonkeySlot } from './Monkeys';
import {
  buildArch,
  onsenMaterial,
  chochinPaper,
  bulbGeometry,
  bulbMaterials,
  lampMaterial,
  windowMaterial,
  caveBulbGlass,
  iceMaterial,
} from './props';

const TREE_SETS: Record<CourseDef['id'], ProtoName[]> = {
  village: ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree_pineTallD_detailed', 'tree_pineRoundA'],
  forest: ['tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA', 'tree_pineRoundD', 'tree_pineDefaultA', 'tree_pineDefaultB', 'tree-snow-b'],
  arctic: ['tree-snow-a', 'tree-snow-c', 'tree_pineTallA_detailed', 'tree_pineGroundA'],
  couloir: ['tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineGroundA', 'tree-snow-c'],
  endless: ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree_pineTallA_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA'],
  japan: ['tree_pineRoundA', 'tree_pineRoundD', 'tree-snow-c'],
};

export type Biome = 'candy' | 'pines' | 'glacier' | 'shrine' | 'onsen' | 'bamboo';
const BIOME_LENGTH = 900;
const ZONES: Partial<Record<CourseDef['id'], Biome[]>> = {
  endless: ['candy', 'pines', 'glacier'],
  japan: ['shrine', 'onsen', 'bamboo'],
};
const BIOME_TREES: Record<Biome, ProtoName[]> = {
  candy: ['tree-decorated-snow', 'tree-decorated', 'tree-snow-a', 'tree-snow-b'],
  pines: ['tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundD', 'tree_pineDefaultB'],
  glacier: ['tree-snow-c', 'tree_pineGroundA', 'tree-snow-a'],
  shrine: ['matsu', 'matsu-b', 'ume', 'tree_pineRoundD', 'tree-snow-c', 'tree_pineTallD_detailed'],
  onsen: ['matsu', 'matsu-b', 'ume', 'ume', 'tree_pineRoundA', 'tree-snow-a'],
  bamboo: ['bamboo-a', 'bamboo-a', 'bamboo-a', 'tree_pineRoundD'],
};
const BIOME_DECOR: Record<Biome, ProtoName[]> = {
  candy: ['candy-cane-red', 'nutcracker', 'present-a-cube', 'present-b-round', 'present-a-round', 'snowman-hat', 'wreath-decorated', 'reindeer', 'sled'],
  pines: ['log_large', 'stump_old', 'reindeer', 'snow-pile', 'bench', 'log'],
  glacier: ['snow-pile', 'snowman', 'sled', 'lantern'],
  shrine: ['stone-lamp', 'toro-red', 'snow-pile'],
  onsen: ['vending', 'stone-lamp', 'snow-pile', 'bench'],
  bamboo: ['toro-red', 'stone-lamp', 'snow-pile'],
};
const BIOME_MIX: Record<Biome, { forest: number; chalets: number; decor: number; rocks: number }> = {
  candy: { forest: 0.55, chalets: 2.2, decor: 2.4, rocks: 0.2 },
  pines: { forest: 1.6, chalets: 0.3, decor: 0.6, rocks: 0.7 },
  glacier: { forest: 0.35, chalets: 0, decor: 0.3, rocks: 2.2 },
  shrine: { forest: 0.8, chalets: 0, decor: 1, rocks: 0.5 },
  onsen: { forest: 1, chalets: 0, decor: 1.4, rocks: 1 },
  bamboo: { forest: 1.7, chalets: 0, decor: 0.8, rocks: 0.3 },
};
const BIOME_ARCH: Partial<Record<Biome, [string, string]>> = {
  candy: ['CANDY LANE', '#c8202f'],
  pines: ['PINE VALLEY', '#1f7a3a'],
  glacier: ['ICE RIDGE', '#2a7bd6'],
};
const HOUSES: [ProtoName, number, number][] = [
  ['gassho', 10, 14],
  ['machiya', 7.5, 16],
  ['ryokan-room', 6.4, 5],
];

const JAPAN_MODELS: ProtoName[] = [
  'rocks-small',
  'torii-small', 'torii-gate', 'lantern-gate', 'stone-lamp', 'toro-red', 'pagoda', 'pagoda-dark',
  'bamboo-a', 'vending', 'fox-shrine', 'gassho', 'ryokan-room', 'machiya', 'andon', 'oke',
  'kadomatsu', 'matsu', 'ume', 'shiba', 'hokora', 'matsu-b', 'torii-low', 'toro-moss', 'stone-bridge', 'sakura',
];
/** Japanese trees from miniature models: height in metres, sink as a share of it. */
const TREE_SIZE: Partial<Record<ProtoName, { height: number; sink: number }>> = {
  matsu: { height: 7, sink: 0.03 },
  'matsu-b': { height: 6.5, sink: 0.02 },
  ume: { height: 5.5, sink: 0.02 },
};

export function biomeAt(id: CourseDef['id'], s: number): Biome | null {
  const zones = ZONES[id];
  return zones ? zones[Math.floor(Math.max(0, s) / BIOME_LENGTH) % zones.length] : null;
}

export interface Onsen {
  s: number;
  d: number;
}

const HIMALAYA_DECOR: ProtoName[] = ['snow-pile', 'log_large', 'stump_old', 'snow-pile'];
/** Tibetan prayer flag order: blue, white, red, green, yellow. */
const PRAYER_COLORS = [0x2f6fd0, 0xf4f4f0, 0xd8322e, 0x2f9a4c, 0xf2c230];

const CHALETS: [ProtoName, number][] = [
  ['chalet-alpine', 12],
  ['cottage', 8],
  ['chalet-cabin', 9],
];

const ROCKS: ProtoName[] = ['rocks-large', 'rocks-medium', 'rock_tallH', 'rock_tallJ', 'rock_largeA', 'rock_tallE'];
const DECOR: ProtoName[] = ['snowman', 'snowman-hat', 'present-a-cube', 'present-b-round', 'tree-decorated-snow', 'bench', 'reindeer', 'sled', 'nutcracker', 'lantern'];

interface Zone {
  s: number;
  d: number;
  r: number;
}

export interface Landmark {
  kind: 'bridge' | 'tunnel';
  s0: number;
  s1: number;
}

export class Scenery {
  readonly scatter = new Scatter();
  readonly landmarks: Landmark[] = [];
  readonly group = new Group();
  readonly onsens: Onsen[] = [];
  readonly monkeys: MonkeySlot[] = [];
  private built = new Set<number>();
  private bridgeBulbs: Vector3[] = [];
  private caveLamp = { vault: TUNNEL_HEIGHT, top: 0, glass: 0 };
  private tmp = new Matrix4();
  private q = new Quaternion();
  private e = new Euler();
  private v = new Vector3();
  private qa = new Quaternion();
  private n = new Vector3();
  private sc = new Vector3();
  private sc2 = new Vector3();

  constructor(private track: Track, private def: CourseDef, private density: number) {
    this.group.add(this.scatter.group);
    const reg = (name: ProtoName, shadow = false) => this.scatter.register(name, assets.proto(name).parts, shadow);
    const zones = ZONES[def.id] ?? [];
    const extra: ProtoName[] = [
      ...zones.flatMap((z) => [...BIOME_TREES[z], ...BIOME_DECOR[z]]),
      ...(def.id === 'endless' ? (['lights-colored', 'fence_simple'] as ProtoName[]) : []),
      ...(def.id === 'japan' ? JAPAN_MODELS : []),
    ];
    // Its source scene sits 52 m (scaled) off its origin: recentred, else it hangs over the piste.
    if (def.id === 'japan') this.scatter.register('pagoda-dark', assets.fitted('pagoda-dark', 1, 1, 1));
    for (const n of new Set([...TREE_SETS[def.id], ...ROCKS, ...DECOR, ...extra, 'lantern', 'tree-decorated', 'present-a-round', 'present-b-cube', 'wreath-decorated', 'snow-pile', 'log_large', 'stump_old'] as ProtoName[])) {
      reg(n, n.startsWith('tree') || n.startsWith('rocks'));
    }
    reg('chalet-cabin', true);
    if (!bulbGeometry.userData.imported) {
      const bulb = assets.proto('xmas-bulb');
      const kb = 0.22 / bulb.size.y;
      const g = assets.fitted('xmas-bulb', kb, kb, kb)[0].geometry;
      g.translate(0, -0.11, 0);
      bulbGeometry.copy(g);
      bulbGeometry.userData.imported = true;
    }
    reg('chalet-alpine', true);
    this.scatter.register('cottage', assets.proto('cottage').parts.map((p) => ({
      geometry: p.geometry,
      material: (p.material as MeshStandardMaterial).color.b > 0.7 ? windowMaterial : p.material,
    })), true);
    bulbMaterials.forEach((m, i) => this.scatter.registerGeometry(`bulb${i}`, bulbGeometry, m));
    this.scatter.registerGeometry('lampGlow', new PlaneGeometry(1.7, 1.7), haloMaterial());
    if (def.id === 'japan') {
      this.scatter.register('chochin', assets.proto('chochin').parts.map((p) => (p.material.name === 'mat8' ? { geometry: p.geometry, material: chochinPaper } : p)), true);
      this.scatter.registerGeometry('pond', new CircleGeometry(1, 28).rotateX(-Math.PI / 2), iceMaterial);
      this.scatter.registerGeometry('chochin-post', new CylinderGeometry(0.045, 0.06, CHOCHIN_POST, 6).translate(0, CHOCHIN_POST / 2, 0), new MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.9 }), true);
    }
    // Dry-stone foundation, top face at the origin.
    this.scatter.registerGeometry('plinth', new BoxGeometry(1, 1, 1).translate(0, -0.5, 0), new MeshStandardMaterial({ color: 0x6a6f79, roughness: 0.95 }), true);
    const poleColor = PISTE_COLOR[def.difficulty];
    this.scatter.register('pole', pisteFlag(poleColor), true);
    this.scatter.register('net', safetyNet(12, 7), true);
    const signSize = assets.proto('sign').size;
    this.scatter.register('sign', assets.fitted('sign', 1.9 / signSize.y, 1.9 / signSize.y, 1.9 / signSize.y), true);
    const lampSize = assets.proto('street-lamp').size;
    const klamp = LAMP_HEIGHT / lampSize.y;
    this.scatter.register('street-lamp', assets.fitted('street-lamp', klamp, klamp, klamp), true);
    // Igloo model is offset 100 units in its file: recentered.
    this.scatter.register('igloo', assets.fitted('igloo', 1, 1, 1), true);
    this.scatter.register('start', buildArch('START', def.pisteHalf * 2 + 2, '#c8202f', archFrame(def.pisteHalf * 2 + 2, 0xc8202f)), true);
    this.scatter.register('finish', buildArch('FINISH', def.pisteHalf * 2 + 2, '#1d5fd1', archFrame(def.pisteHalf * 2 + 2, 0x1d5fd1)), true);
    for (const b of zones) {
      const arch = BIOME_ARCH[b];
      if (arch) this.scatter.register(`arch-${b}`, buildArch(arch[0], def.pisteHalf * 2 + 2, arch[1], archFrame(def.pisteHalf * 2 + 2, new Color(arch[1]).getHex())), true);
    }
    if (def.id === 'couloir') this.registerHimalaya();
    if (def.id === 'japan') {
      this.scatter.register('hot-spring', assets.proto('hot-spring').parts.map((p) => {
        const name = (p.material as MeshStandardMaterial).name;
        return { geometry: p.geometry, material: name === 'Water' ? onsenMaterial : name === 'LightBox' ? lampMaterial : p.material };
      }), true);
    }
    const span = def.pisteHalf * 2 + 9;
    this.bridgeBulbs = bridgeBulbs(span, 6.8);
    this.scatter.register('bridge', bridgePiers(span, 6.8), true);
    const rope = assets.proto('bridge-rope').size;
    const kl = (span + 3) / rope.z;
    const deck = assets.fitted('bridge-rope', kl, 0.75, kl * 0.8, true);
    for (const p of deck) p.geometry.translate(0, 6.6, 0);
    this.scatter.register('bridge-deck', deck, true);
    this.scatter.register('tunnel-mountain', tunnelMountain(def.pisteHalf + 4.3), true);
    const rock = tunnelRock(def.pisteHalf);
    this.scatter.register('tunnel', rock, true);
    const bulb = caveBulb();
    this.scatter.register('cave-bulb', bulb.parts);
    this.caveLamp = { vault: vaultHeight(rock), top: bulb.top, glass: bulb.glass };
    this.scatter.registerGeometry('tunnelGlow', new PlaneGeometry(1.7, 1.7), haloMaterial(false));
    this.planLandmarks();
  }

  private planLandmarks() {
    const r = rng(this.def.seed * 7 + 3);
    // Endless: bridges and tunnels only in the first 30 km.
    const len = Math.min(this.def.length, 30_000);
    const km = len / 1000;
    const place = (kind: Landmark['kind'], count: number, len: number) => {
      for (let k = 0; k < count; k++) {
        const s = Math.round(((k + 0.5) / count) * (len - 300) + 150 + r.range(-60, 60));
        if (this.landmarks.some((l) => Math.abs(l.s0 - s) < 90)) continue;
        this.landmarks.push({ kind, s0: s, s1: s + len });
      }
    };
    place('tunnel', Math.round(this.def.scenery.tunnels * km), TUNNEL_LENGTH);
    place('bridge', Math.round(this.def.scenery.bridges * km), 4);
  }

  /** Axes of the two nearest tunnels, to hollow their mountain. */
  updateBore(s: number) {
    const near = this.landmarks
      .filter((l) => l.kind === 'tunnel')
      .sort((a, b) => Math.abs((a.s0 + a.s1) / 2 - s) - Math.abs((b.s0 + b.s1) / 2 - s))
      .slice(0, 2);
    near.forEach((l, i) => {
      [l.s0 - 2, (l.s0 + l.s1) / 2, l.s1 + 2].forEach((ss, k) => this.track.toWorld(ss, 0, bore.uBore.value[i * 3 + k]));
    });
    bore.uBoreCount.value = near.length;
  }

  private put(chunk: number, key: string, s: number, d: number, yaw: number, scale: number | Vector3, sink = 0.05, tilt = 0, conform = false, building = false) {
    const p = this.track.toWorld(s, d, this.v);
    // Sits on the lowest rendered ground under its footprint: no gap at any camera angle.
    const k = typeof scale === 'number' ? scale : Math.max(scale.x, scale.z);
    const size = assets.has(key) ? assets.proto(key as ProtoName).size : null;
    const rad = size ? (Math.max(size.x, size.z) / 2) * k * (conform ? 1 : 0.7) : 0.4;
    const h0 = groundHeight(this.track, s, d);
    // Conform: laid along the slope plane, so wide rocks never overhang a steep side.
    const gd = conform ? (groundHeight(this.track, s, d + rad) - groundHeight(this.track, s, d - rad)) / (2 * rad) : 0;
    const gs = conform ? (groundHeight(this.track, s + rad, d) - groundHeight(this.track, s - rad, d)) / (2 * rad) : 0;
    let low = 0;
    for (const [ds, dd] of FOOT) low = Math.min(low, groundHeight(this.track, s + ds * rad, d + dd * rad) - (h0 + gs * ds * rad + gd * dd * rad));
    p.y = h0 + low - sink;
    this.q.setFromEuler(this.e.set(tilt, yaw, 0, 'YXZ'));
    if (conform) this.q.premultiply(this.qa.setFromUnitVectors(UP, this.n.set(-gd, 1, gs).normalize()));
    if (typeof scale === 'number') this.sc.set(scale, scale, scale);
    else this.sc.copy(scale);
    let base: { low: number; at: number; box: Box3 } | null = null;
    if (building) {
      base = this.seat(key as ProtoName, s, d, this.q, this.sc, 0.35);
      this.track.toWorld(s, d, p).setY(base.at - sink);
    }
    this.tmp.compose(p, this.q, this.sc);
    this.scatter.add(chunk, key, this.tmp);
    if (base) this.plinth(chunk, p.clone(), this.q, this.sc.clone(), base.box, base.at - base.low);
  }

  private boxes = new Map<string, Box3>();

  /**
   * Height for a building whose whole base (7 x 7 points of its real, rotated footprint) stays on
   * or under the rendered ground: no corner or edge hangs over a dip.
   */
  private seat(key: ProtoName, s: number, d: number, q: Quaternion, scale: Vector3, level = 0) {
    let box = this.boxes.get(key);
    if (!box) {
      box = new Box3();
      for (const part of assets.proto(key).parts) {
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox!);
      }
      this.boxes.set(key, box);
    }
    const m = this.tmp.compose(this.track.toWorld(s, d, this.v).setY(0), q, scale);
    const ys: number[] = [];
    for (let i = 0; i <= 6; i++)
      for (let j = 0; j <= 6; j++) {
        const p = this.n.set(box.min.x + ((box.max.x - box.min.x) * i) / 6, box.min.y, box.min.z + ((box.max.z - box.min.z) * j) / 6).applyMatrix4(m);
        const ps = -p.z;
        ys.push(groundHeight(this.track, ps, p.x - this.track.cx(ps)) - p.y);
      }
    ys.sort((a, b) => a - b);
    // `level` 0: lowest point (nothing hangs); higher: part of the base stands on a foundation.
    return { low: ys[0], at: ys[Math.round(level * (ys.length - 1))], box };
  }

  /** Stone foundation under a building raised above the lowest ground of its footprint. */
  private plinth(chunk: number, p: Vector3, q: Quaternion, scale: Vector3, box: Box3, depth: number) {
    if (depth < 0.15) return;
    const c = box.getCenter(this.n).setY(0).multiply(scale).applyQuaternion(q);
    const top = p.y + box.min.y * scale.y + 0.05;
    this.tmp.compose(
      this.v.set(p.x + c.x, top, p.z + c.z),
      q,
      this.sc2.set((box.max.x - box.min.x) * scale.x * 0.96, depth + 0.4, (box.max.z - box.min.z) * scale.z * 0.96),
    );
    this.scatter.add(chunk, 'plinth', this.tmp);
  }

  private r0(s: number) {
    return (Math.sin(s * 12.9898) * 43758.5453) % (Math.PI * 2);
  }

  private yawAlong(s: number) {
    return -Math.atan(this.track.dcx(s));
  }

  build(chunk: number) {
    if (this.built.has(chunk)) return;
    this.built.add(chunk);
    const def = this.def;
    const r = rng(def.seed * 131 + chunk * 977);
    const s0 = chunk * CHUNK_LENGTH;
    const s1 = s0 + CHUNK_LENGTH;
    const ph = def.pisteHalf;
    const zones: Zone[] = [];
    const free = (s: number, d: number, rad: number) => !zones.some((z) => Math.hypot(z.s - s, z.d - d) < z.r + rad);
    const dens = this.density;
    const biome = biomeAt(def.id, s0 + CHUNK_LENGTH / 2);
    const mix = biome ? BIOME_MIX[biome] : { forest: 1, chalets: 1, decor: 1, rocks: 1 };
    const decorSet = biome ? BIOME_DECOR[biome] : def.id === 'couloir' ? HIMALAYA_DECOR : DECOR;
    if (biome) this.buildBiome(chunk, biome, s0, s1, r, zones);
    if (def.id === 'couloir') this.buildHimalaya(chunk, s0, s1, r, zones);

    if (s0 <= 8 && 8 < s1) {
      this.put(chunk, 'start', 8, 0, this.yawAlong(8), 1);
    }
    if (!def.endless && s0 <= def.length && def.length < s1) {
      const s = def.length;
      this.put(chunk, 'finish', s, 0, this.yawAlong(s), 1);
      for (const side of [-1, 1]) {
        this.put(chunk, 'tree-decorated', s + 4, side * (ph + 4), 0, 3.2);
        this.put(chunk, 'present-a-round', s + 2, side * (ph + 2.5), r.range(0, 6), 2);
        this.put(chunk, 'present-b-cube', s + 6, side * (ph + 3), r.range(0, 6), 2.2);
      }
    }

    for (const l of this.landmarks) {
      if (l.s0 < s0 || l.s0 >= s1) continue;
      if (l.kind === 'bridge') {
        const yaw = this.yawAlong(l.s0);
        const p = this.track.toWorld(l.s0, 0, new Vector3());
        this.q.setFromEuler(this.e.set(0, yaw, 0));
        this.tmp.compose(p, this.q, this.sc.set(1, 1, 1));
        this.scatter.add(chunk, 'bridge', this.tmp);
        this.scatter.add(chunk, 'bridge-deck', this.tmp);
        this.bridgeBulbs.forEach((b, i) => {
          const wp = b.clone().applyMatrix4(this.tmp);
          this.scatter.add(chunk, `bulb${i % 5}`, new Matrix4().makeTranslation(wp.x, wp.y, wp.z));
        });
        zones.push({ s: l.s0, d: ph + 6, r: 6 }, { s: l.s0, d: -ph - 6, r: 6 });
      } else {
        // Tilted, overlapping sections: continuous vault.
        for (let s = l.s0; s < l.s1; s += TUNNEL_STEP) {
          const c = s + TUNNEL_STEP / 2;
          const slope = Math.atan((this.track.base(c + 1) - this.track.base(c - 1)) / 2);
          const stretch = new Vector3(1, 1, 1.7);
          const yaw = this.yawAlong(c);
          this.put(chunk, 'tunnel', c, 0, yaw, stretch, 0.4, slope);
          // Cord tucked 15 cm into the rock, hanging plumb under the vault.
          const { vault, top, glass } = this.caveLamp;
          const hook = this.v.set(0, vault, 0).applyMatrix4(this.tmp);
          hook.y -= top - 0.15;
          this.q.setFromEuler(this.e.set(0, yaw, 0));
          this.scatter.add(chunk, 'cave-bulb', this.tmp.compose(hook, this.q, this.sc.set(1, 1, 1)));
          hook.y += glass;
          this.scatter.add(chunk, 'tunnelGlow', this.tmp.compose(hook, this.q.identity(), this.sc.setScalar(1.1)));
        }
        const mid = (l.s0 + l.s1) / 2;
        const size = assets.proto('tunnel-mountain').size;
        const slope = Math.atan((this.track.base(mid + 1) - this.track.base(mid - 1)) / 2);
        const p = this.track.toWorld(mid, 0, new Vector3());
        p.y -= 3;
        this.q.setFromEuler(this.e.set(slope, this.yawAlong(mid), 0, 'YXZ'));
        this.tmp.compose(p, this.q, this.sc.set(64 / size.x, 48 / size.y, (TUNNEL_LENGTH - 2) / size.z));
        this.scatter.add(chunk, 'tunnel-mountain', this.tmp);
        zones.push({ s: mid, d: 0, r: 40 });
      }
    }

    for (let s = Math.ceil(s0 / 14) * 14; s < s1; s += 14) {
      if (this.inTunnel(s)) continue;
      for (const side of [-1, 1]) if (side < 0 || offPisteAt(def, s) === 0) this.put(chunk, 'pole', s, side * (ph + 0.9), side > 0 ? 0 : Math.PI, 1);
    }
    for (let s = Math.ceil(s0 / 12) * 12; s < s1; s += 12) {
      if (s < 120 || this.inTunnel(s)) continue;
      const curv = this.track.dcx(s + 6) - this.track.dcx(s - 6);
      if (Math.abs(curv) > 0.045) {
        const side = curv > 0 ? -1 : 1;
        if (side > 0 && offPisteAt(def, s) > 0) continue;
        this.put(chunk, 'net', s + 6, side * (ph + 2.4), this.yawAlong(s + 6), 1);
        zones.push({ s: s + 6, d: side * (ph + 2.4), r: 6 });
      }
    }
    // Fork divider between the marked piste and the off-piste lane: rocks and piste markers.
    for (let s = Math.ceil(s0 / 9) * 9; s < s1; s += 9) {
      if (!inFork(def, s) || this.inTunnel(s)) continue;
      if (Math.round(s / 9) % 2) this.put(chunk, 'pole', s, FORK_D, 0, 1);
      else this.put(chunk, 'rocks-medium', s, FORK_D, r.range(0, 6.28), r.range(0.7, 1), 0.15);
    }
    for (let s = gridFrom(s0, 300, 40); s < s1; s += 300) {
      const side = (Math.floor(s / 300) % 2) * 2 - 1;
      this.put(chunk, 'sign', s, side * (ph + 3.2), this.yawAlong(s) + side * 0.35, 1);
      zones.push({ s, d: side * (ph + 3.2), r: 2 });
    }
    if (def.scenery.lanterns && biome !== 'pines') {
      for (let s = Math.ceil(s0 / 22) * 22; s < s1; s += 22) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const ss = s + (side > 0 ? 11 : 0);
          const d = side * (ph + 2.1);
          this.put(chunk, 'street-lamp', ss, d, this.r0(ss), 1, 0.1);
          this.put(chunk, 'lampGlow', ss, d, 0, 1.5, -LAMP_HEIGHT * 0.86);
          zones.push({ s: ss, d, r: 1.2 });
        }
      }
    }

    for (let s = s0 + 6; s < s1; s += 24) {
      if (s < 30 || this.inTunnel(s)) continue;
      for (const side of [-1, 1]) {
        if (!r.chance(Math.min(0.95, def.scenery.chalets * mix.chalets) * (0.55 + dens * 0.45))) continue;
        const [house, width] = CHALETS[r.int(0, CHALETS.length - 1)];
        const size = assets.proto(house).size;
        const k = width / Math.max(size.x, size.z);
        const d = side * (ph + 10 + r.range(0, 14) + width / 2);
        const ss = s + r.range(-5, 5);
        if (!free(ss, d, width * 0.7)) continue;
        this.put(chunk, house, ss, d, (side > 0 ? -Math.PI / 2 + 0.5 : Math.PI / 2 - 0.5) + r.range(-0.12, 0.12), k, 0.25, 0, false, true);
        zones.push({ s: ss, d, r: width * 0.75 });
        if (r.chance(Math.min(1, def.scenery.decor * mix.decor))) {
          const n = r.int(1, 3);
          for (let k = 0; k < n; k++) {
            const name = r.pick(decorSet);
            const ds = ss + r.range(-6, 6);
            const dd = d - side * (width / 2 + r.range(1.5, 4));
            if (!free(ds, dd, 1.2)) continue;
            this.put(chunk, name, ds, dd, r.range(0, Math.PI * 2), name.startsWith('present') ? 2 : 1.8);
            zones.push({ s: ds, d: dd, r: 1.2 });
          }
        }
      }
    }

    if (def.id === 'arctic') {
      for (let s = Math.ceil((s0 - 60) / 170) * 170 + 60; s < s1; s += 170) {
        const side = Math.round(s / 170) % 2 ? 1 : -1;
        const d = side * (ph + 16 + r.range(0, 12));
        if (this.inTunnel(s) || !free(s, d, 9)) continue;
        this.put(chunk, 'igloo', s, d, this.yawAlong(s) + Math.PI / 2 + r.range(-0.3, 0.3), 1.1, 0.3);
        zones.push({ s, d, r: 9 });
      }
    }

    const decorCount = Math.round(def.scenery.decor * mix.decor * 4 * dens);
    for (let k = 0; k < decorCount; k++) {
      const s = r.range(s0, s1);
      const side = r.chance(0.5) ? 1 : -1;
      const d = side * (ph + r.range(3.5, 9));
      if (!free(s, d, 1.5) || this.inTunnel(s) || s < 20) continue;
      const name = r.pick(decorSet);
      this.put(chunk, name, s, d, r.range(0, Math.PI * 2), name.startsWith('present') ? 2.2 : name.startsWith('log') || name === 'stump_old' ? 3.5 : 2);
      zones.push({ s, d, r: 1.5 });
    }

    const rockCount = Math.round(def.scenery.rocks * mix.rocks * 10 * dens);
    for (let k = 0; k < rockCount; k++) {
      const s = r.range(s0, s1);
      const side = r.chance(0.5) ? 1 : -1;
      const far = r.next();
      const d = side * (ph + 4 + far * far * 110);
      if (!free(s, d, 3)) continue;
      if (Math.abs(d) > 40 && r.chance(0.35)) {
        this.put(chunk, 'rocks-large', s, d, r.range(0, 6.28), new Vector3(r.range(3, 5.5), r.range(2.5, 5), r.range(3, 5)), 0.6, 0, true);
      } else {
        const name = r.pick(ROCKS);
        const base = name.startsWith('rocks') ? 1 : 4;
        this.put(chunk, name, s, d, r.range(0, 6.28), base * r.range(0.9, 2.2) * (1 + Math.abs(d) / 60), 0.3, 0, true);
      }
      zones.push({ s, d, r: 3 });
    }

    const trees = biome ? BIOME_TREES[biome] : TREE_SETS[def.id];
    const attempts = Math.round(170 * def.scenery.forest * mix.forest * dens);
    for (let k = 0; k < attempts; k++) {
      const s = r.range(s0, s1);
      const side = r.chance(0.5) ? 1 : -1;
      const u = r.next();
      const d = side * (ph + 3.2 + u * u * 140);
      const cluster = this.track.noiseAt(s * 0.012, d * 0.015) * 0.5 + 0.5;
      const near = Math.abs(d) < ph + 10;
      if (cluster < (near ? 0.62 : 0.38)) continue;
      if (this.inTunnel(s) && Math.abs(d) < ph + 8) continue;
      if (!free(s, d, 1.4)) continue;
      this.placeTree(chunk, r, trees, s, d);
    }
  }

  private buildBiome(chunk: number, biome: Biome, s0: number, s1: number, r: Rng, zones: Zone[]) {
    const ph = this.def.pisteHalf;
    const gate = Math.ceil(s0 / BIOME_LENGTH) * BIOME_LENGTH;
    if (gate >= s0 && gate < s1 && gate > 0) {
      if (this.def.id === 'japan') {
        this.spanGate(chunk, 'torii-gate', gate, ph * 2 + 5);
        for (const side of [-1, 1]) this.kadomatsu(chunk, gate - 4, side * (ph + 1.6), side > 0 ? -Math.PI / 2 : Math.PI / 2, zones);
      }
      else this.put(chunk, `arch-${biomeAt(this.def.id, gate)}`, gate, 0, this.yawAlong(gate), 1);
      zones.push({ s: gate, d: ph + 2, r: 4 }, { s: gate, d: -ph - 2, r: 4 });
    }
    if (biome === 'shrine' || biome === 'onsen' || biome === 'bamboo') {
      this.buildJapan(chunk, biome, s0, s1, r, zones);
      return;
    }
    if (biome === 'candy') {
      for (let s = Math.ceil(s0 / 9) * 9; s < s1; s += 9) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 1.8);
          this.put(chunk, 'candy-cane-red', s, d, side > 0 ? Math.PI : 0, 2.4);
          zones.push({ s, d, r: 1 });
        }
        if (Math.round(s / 9) % 4 === 0) {
          for (const side of [-1, 1]) {
            const d = side * (ph + 4.5);
            this.put(chunk, 'nutcracker', s + 4, d, side > 0 ? -Math.PI / 2 : Math.PI / 2, 2.6);
            zones.push({ s: s + 4, d, r: 1.2 });
          }
        }
      }
      for (let s = gridFrom(s0, 30, 15); s < s1; s += 30) {
        const side = Math.round(s / 30) % 2 ? 1 : -1;
        const d = side * (ph + 7);
        if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 2)) continue;
        this.put(chunk, 'lights-colored', s, d, this.yawAlong(s) + Math.PI / 2, 2.4);
        zones.push({ s, d, r: 2 });
      }
    } else if (biome === 'pines') {
      for (let s = Math.ceil(s0 / 3) * 3; s < s1; s += 3) {
        if (this.inTunnel(s) || Math.round(s / 3) % 9 < 2) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 2.6);
          this.put(chunk, 'fence_simple', s, d, this.yawAlong(s) + Math.PI / 2, 3);
          zones.push({ s, d, r: 0.8 });
        }
      }
    } else {
      for (let s = Math.ceil(s0 / 26) * 26; s < s1; s += 26) {
        for (const side of [-1, 1]) {
          const d = side * (ph + r.range(14, 30));
          if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 6)) continue;
          this.put(chunk, 'rocks-large', s + r.range(-6, 6), d, r.range(0, 6.28), new Vector3(r.range(4, 7), r.range(4, 8), r.range(4, 7)), 0.8, 0, true);
          zones.push({ s, d, r: 7 });
        }
      }
    }
  }

  

  private registerHimalaya() {
    const reg = (name: ProtoName, recolor: Record<string, number> = {}) =>
      this.scatter.register(name, assets.fitted(name, 1, 1, 1).map((p) => {
        const c = recolor[p.material.name];
        if (c === undefined) return p;
        const m = (p.material as MeshStandardMaterial).clone();
        m.color.setHex(c);
        return { geometry: p.geometry, material: m };
      }), true);
    reg('stupa');
    reg('prayer-wheel');
    reg('yak');
    reg('tent-a', { TentBedding: 0xe8641c });
    reg('tent-b', { Green: 0xf0b428 });
    PRAYER_COLORS.forEach((c, i) => this.scatter.register(`prayer-flag-${i}`, pisteFlag(c), true));
  }

  /** Mani shrines (stupa, prayer wheels, flag poles), yak herds and expedition base camps. */
  private buildHimalaya(chunk: number, s0: number, s1: number, r: Rng, zones: Zone[]) {
    const ph = this.def.pisteHalf;
    const flag = (s: number, d: number, i: number) => this.put(chunk, `prayer-flag-${i % PRAYER_COLORS.length}`, s, d, this.yawAlong(s) + Math.PI / 2, 2.1, 0.2);
    for (let s = Math.ceil((s0 - 70) / 240) * 240 + 70; s < s1; s += 240) {
      const side = Math.round(s / 240) % 2 ? 1 : -1;
      const d = side * (ph + 9);
      if (this.inTunnel(s) || !zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 6)) continue;
      this.putModel(chunk, 'stupa', s, d, this.yawAlong(s) + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 5.5, 0.2);
      for (let k = 0; k < 4; k++) this.putModel(chunk, 'prayer-wheel', s - 9 - k * 1.3, side * (ph + 4.2), this.yawAlong(s) + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 1.5, 0.1);
      flag(s + 5, side * (ph + 5.5), r.int(0, 4));
      flag(s + 6.5, side * (ph + 12), r.int(0, 4));
      zones.push({ s, d, r: 5 }, { s: s - 11, d: side * (ph + 4.2), r: 3.5 });
    }
    for (let s = gridFrom(s0, 56, 28); s < s1; s += 56) {
      if (this.inTunnel(s) || s < 40) continue;
      const side = r.chance(0.5) ? 1 : -1;
      const d = side * (ph + r.range(3, 6));
      if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 1)) continue;
      flag(s, d, Math.round(s / 56));
      zones.push({ s, d, r: 1 });
    }
    if (r.chance(0.55)) {
      const s = r.range(s0 + 10, s1 - 10);
      const side = r.chance(0.5) ? 1 : -1;
      const d = side * (ph + r.range(14, 28));
      if (!this.inTunnel(s) && zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 8)) {
        const n = r.int(2, 4);
        for (let k = 0; k < n; k++) this.putModel(chunk, 'yak', s + r.range(-6, 6), d + r.range(-5, 5), r.range(0, Math.PI * 2), r.range(1.5, 1.8), 0.05);
        zones.push({ s, d, r: 9 });
      }
    }
    for (let s = Math.ceil((s0 - 380) / 600) * 600 + 380; s < s1; s += 600) {
      const side = Math.round(s / 600) % 2 ? -1 : 1;
      const d = side * (ph + 15);
      if (this.inTunnel(s) || !zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 12)) continue;
      for (let k = 0; k < 5; k++) {
        const ts = s + (k - 2) * 5.5 + r.range(-1, 1);
        const td = d + side * r.range(-1, 3);
        this.putModel(chunk, k % 2 ? 'tent-b' : 'tent-a', ts, td, this.yawAlong(ts) + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + r.range(-0.4, 0.4), 2.1, 0.15);
      }
      flag(s - 15, d - side * 6, 0);
      flag(s + 15, d - side * 6, 2);
      zones.push({ s, d, r: 16 });
    }
  }

  private putModel(chunk: number, name: ProtoName, s: number, d: number, yaw: number, height: number, sink = 0.1) {
    this.put(chunk, name, s, d, yaw, height / assets.proto(name).size.y, sink);
  }

  private spanGate(chunk: number, name: ProtoName, s: number, posts: number) {
    // Big torii is rotated 45 deg in its model: posts 0.255 units apart diagonally.
    const diag = name === 'torii-gate';
    const k = diag ? posts / 0.255 : posts / 0.66 / assets.proto(name).size.x;
    const p = this.track.toWorld(s, 0, new Vector3());
    let low = p.y;
    for (const d of [-posts / 2, posts / 2]) for (const ds of [-1.5, 0, 1.5]) for (const dd of [-1.5, 0, 1.5]) low = Math.min(low, groundHeight(this.track, s + ds, d + dd));
    // Terrain mesh is coarser than the analytic height: feet sunk 1 m.
    p.y = low - 1.2;
    this.q.setFromEuler(this.e.set(0, this.yawAlong(s) + (diag ? Math.PI / 4 : 0), 0));
    this.scatter.add(chunk, name, this.tmp.compose(p, this.q, this.sc.setScalar(k)));
  }

  private buildJapan(chunk: number, biome: Biome, s0: number, s1: number, r: Rng, zones: Zone[]) {
    const ph = this.def.pisteHalf;
    const free = (s: number, d: number, rad: number) => zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + rad);
    const face = (side: number) => (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    if (biome === 'shrine') {
      const start = Math.floor(s0 / BIOME_LENGTH) * BIOME_LENGTH;
      for (let s = Math.ceil(s0 / 4) * 4; s < s1; s += 4) {
        const t = (s - start) % 300;
        if (this.inTunnel(s) || s < 40 || t > 120) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 7);
          this.put(chunk, 'torii-small', s, d, this.yawAlong(s), 3.2 / assets.proto('torii-small').size.x, 0.2);
          zones.push({ s, d, r: 1.8 });
        }
      }
      for (let s = gridFrom(s0, 14, 6); s < s1; s += 14) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 3);
          this.putModel(chunk, 'stone-lamp', s, d, face(side), 2.2);
          zones.push({ s, d, r: 1 });
        }
      }
      // Between the torii rows: a garden. Once per zone a hillside shrine, in every garden a frozen
      // pond under a stone bridge, macaques sitting by them.
      const hs = start + 180;
      if (hs >= s0 && hs < s1 && !this.inTunnel(hs)) {
        const side = Math.round(start / BIOME_LENGTH) % 2 ? 1 : -1;
        const d = side * (ph + 34);
        if (free(hs, d, 12)) {
          this.putModel(chunk, 'hokora', hs, d, face(side), 13, 0.6);
          zones.push({ s: hs, d, r: 12 });
          // The one cherry tree of the run, in bloom beside the shrine.
          const cd = side * (ph + 20);
          if (start === 0 && free(hs + 13, cd, 4)) {
            this.putModel(chunk, 'sakura', hs + 13, cd, r.range(0, 6.28), 9, 0.2);
            zones.push({ s: hs + 13, d: cd, r: 4 });
          }
          this.sittingMacaque(hs - 9, d - side * 8, zones);
        }
      }
      for (let s = gridFrom(s0, 300, 225); s < s1; s += 300) {
        if (this.inTunnel(s)) continue;
        const side = Math.round((s - start) / 300) % 2 ? -1 : 1;
        const d = side * (ph + 22);
        if (!free(s, d, 9)) continue;
        this.gardenPond(chunk, s, d);
        zones.push({ s, d, r: 9 });
        this.sittingMacaque(s - 7, d - side * 5, zones);
      }
      for (let s = gridFrom(s0, 300, 128); s < s1; s += 300) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          this.kadomatsu(chunk, s, side * (ph + 4.5), face(side), zones);
          // Garden gate, its opening towards the piste.
          const gd = side * (ph + 10);
          if (free(s + 4, gd, 3)) {
            this.putModel(chunk, 'torii-low', s + 4, gd, this.yawAlong(s + 4) + Math.PI / 2, 5.5, 0.25);
            zones.push({ s: s + 4, d: gd, r: 3 });
          }
        }
      }
      for (let s = Math.ceil(s0 / 11) * 11; s < s1; s += 11) {
        const t = (s - start) % 300;
        if (this.inTunnel(s) || t <= 124 || t > 296) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 7 + r.range(0, 5));
          if (!free(s, d, 2)) continue;
          this.placeTree(chunk, r, r.chance(0.6) ? ['matsu', 'matsu-b'] : ['ume'], s + r.range(-3, 3), d);
          zones.push({ s, d, r: 2 });
        }
      }
      for (let s = gridFrom(s0, 150, 70); s < s1; s += 150) {
        const side = Math.round(s / 150) % 2 ? 1 : -1;
        const d = side * (ph + 13);
        if (!free(s, d, 5)) continue;
        this.putModel(chunk, 'fox-shrine', s, d, face(side) + side * 0.3, 6);
        zones.push({ s, d, r: 5 });
      }
      for (let s = gridFrom(s0, 260, 130); s < s1; s += 260) {
        const side = Math.round(s / 260) % 2 ? -1 : 1;
        const d = side * (ph + 40 + r.range(0, 20));
        this.putModel(chunk, 'pagoda', s, d, r.range(0, 6.28), 32, 0.5);
        zones.push({ s, d, r: 14 });
        const gd = side * (ph + 18);
        if (free(s - 20, gd, 5)) {
          this.putModel(chunk, 'lantern-gate', s - 20, gd, face(side), 7);
          zones.push({ s: s - 20, d: gd, r: 5 });
        }
      }
    } else if (biome === 'onsen') {
      for (let s = gridFrom(s0, 90, 25); s < s1; s += 90) {
        for (const side of [-1, 1]) {
          if (this.inTunnel(s) || !r.chance(0.85)) continue;
          const [name, height, gap] = r.pick(HOUSES);
          const size = assets.proto(name).size;
          const k = height / size.y;
          const half = (Math.max(size.x, size.z) * k) / 2;
          const d = side * (ph + gap + (size.x * k) / 2);
          const ss = s + r.range(-10, 10);
          if (!free(ss, d, half * 0.6)) continue;
          const yaw = this.yawAlong(ss) + (name === 'ryokan-room' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : 0);
          this.q.setFromEuler(this.e.set(0, yaw, 0));
          const p = this.track.toWorld(ss, d, new Vector3());
          p.y = this.seat(name, ss, d, this.q, this.sc.setScalar(k)).low - 0.15;
          this.scatter.add(chunk, name, new Matrix4().compose(p, this.q, this.sc.setScalar(k)));
          zones.push({ s: ss, d, r: half });
          const vd = side * (ph + gap - 1.5);
          if (free(ss + 6, vd, 1) && r.chance(0.6)) {
            this.putModel(chunk, 'vending', ss + 6, vd, face(side), 1.9, 0.05);
            zones.push({ s: ss + 6, d: vd, r: 1 });
          }
          this.kadomatsu(chunk, ss - 5, vd, face(side), zones);
          const dd = side * (ph + gap - 3.5);
          if (r.chance(0.4) && free(ss + 2, dd, 1)) {
            this.putModel(chunk, 'shiba', ss + 2, dd, face(side) + r.range(-0.8, 0.8), 0.75, 0.02);
            zones.push({ s: ss + 2, d: dd, r: 1 });
          }
        }
      }
      for (let s = gridFrom(s0, 110, 55); s < s1; s += 110) {
        const side = Math.round(s / 110) % 2 ? 1 : -1;
        const d = side * (ph + 9.5);
        if (this.inTunnel(s) || !free(s, d, 8)) continue;
        this.buildOnsen(chunk, s, d, r);
        zones.push({ s, d, r: 9 });
        // A macaque at the piste edge, just before the bath, watching the riders come.
        const gs = s - 14;
        const gd = side * (ph + 1.7);
        if (free(gs, gd, 1)) {
          const pos = this.track.toWorld(gs, gd, new Vector3());
          pos.y = groundHeight(this.track, gs, gd);
          const toRider = this.track.toWorld(gs - 25, 0, new Vector3()).sub(pos);
          this.monkeys.push({ s: gs, pos, yaw: Math.atan2(toRider.x, toRider.z), pose: 'Idling' });
          zones.push({ s: gs, d: gd, r: 1 });
        }
      }
      for (let s = Math.ceil(s0 / 20) * 20; s < s1; s += 20) {
        for (const side of [-1, 1]) {
          const d = side * (ph + 2.6);
          if (!free(s, d, 1)) continue;
          if (Math.round(s / 20) % 2) this.putModel(chunk, 'toro-moss', s, d, face(side), 2.4);
          else this.putModel(chunk, 'stone-lamp', s, d, face(side), 2);
          zones.push({ s, d, r: 1 });
        }
      }
    } else {
      // Bamboo grove: denser on stronger devices.
      for (let s = s0; s < s1; s += 2.4 / Math.max(this.density, 0.45)) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 6 + r.range(0, 10));
          if (!free(s, d, 0.6)) continue;
          const name: ProtoName = 'bamboo-a';
          const size = assets.proto(name).size;
          const k = r.range(14, 20) / size.y;
          const thin = 0.16;
          this.put(chunk, name, s + r.range(-1, 1), d, r.range(0, 6.28), new Vector3(k * thin, k, k * thin), 0.2);
        }
      }
      for (let s = Math.ceil(s0 / 16) * 16; s < s1; s += 16) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 2.2);
          this.putModel(chunk, 'toro-red', s + (side > 0 ? 8 : 0), d, face(side), 1.9);
          this.put(chunk, 'lampGlow', s + (side > 0 ? 8 : 0), d, 0, 1.6, -1.45);
          zones.push({ s: s + (side > 0 ? 8 : 0), d, r: 1 });
        }
      }
      for (let s = gridFrom(s0, 400, 200); s < s1; s += 400) {
        const side = Math.round(s / 400) % 2 ? 1 : -1;
        this.putModel(chunk, 'pagoda-dark', s, side * (ph + 45), r.range(0, 6.28), 28, 0.5);
      }
    }
    // Paper lanterns on posts along the piste: dim by day, they light up as the night falls.
    for (let s = gridFrom(s0, 24, 12); s < s1; s += 24) {
      if (this.inTunnel(s)) continue;
      const side = Math.round(s / 24) % 2 ? 1 : -1;
      const d = side * (ph + 3.8);
      if (!free(s, d, 0.8)) continue;
      this.put(chunk, 'chochin-post', s, d, 0, 1, 0.05);
      this.putModel(chunk, 'chochin', s, d, r.range(0, 6.28), 0.7, -CHOCHIN_POST);
      this.put(chunk, 'lampGlow', s, d, 0, 1.4, -(CHOCHIN_POST + 0.35));
      zones.push({ s, d, r: 0.8 });
    }
  }

  private buildOnsen(chunk: number, s: number, d: number, r: Rng) {
    const size = assets.proto('hot-spring').size;
    const k = ONSEN_WIDTH / size.x;
    const R = ONSEN_WIDTH / 2;
    let low = Infinity;
    let high = -Infinity;
    for (let a = 0; a < 8; a++) {
      const h = groundHeight(this.track, s + Math.cos(a * 0.785) * R, d + Math.sin(a * 0.785) * R);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    const c = this.track.toWorld(s, d, new Vector3());
    c.y = (low + high) / 2 + 0.2;
    const toPiste = this.track.toWorld(s, 0, new Vector3()).sub(c);
    const yaw = Math.atan2(toPiste.x, toPiste.z) - Math.PI / 4;
    this.q.setFromEuler(this.e.set(0, yaw, 0, 'YXZ'));
    const base = new Vector3(c.x, c.y - ONSEN_STAGE * k, c.z);
    this.scatter.add(chunk, 'hot-spring', new Matrix4().compose(base, this.q, this.sc.setScalar(k)));
    const water = new Vector3(ONSEN_WATER[0] * k, 0, ONSEN_WATER[1] * k).applyQuaternion(this.q).add(c);
    const surface = c.y - (ONSEN_STAGE - ONSEN_SURFACE) * k;
    const f = ONSEN_WIDTH / 7.5;
    const spots = [[-0.6, 0.5, true], [0.8, -0.6, true], [0.4, 1.2, true], [1.5, 0.5, true], [-1.9, -1.4, false]] as const;
    for (const [dx, dz, inWater] of spots) {
      const pos = new Vector3(dx * f, 0, dz * f).applyQuaternion(this.q).add(water);
      // Bathers: only head and shoulders above the water.
      pos.y = inWater ? surface - MACAQUE_HEIGHT * 0.5 : c.y - 0.05;
      const toCenter = water.clone().sub(pos);
      this.monkeys.push({ s, pos, yaw: Math.atan2(toCenter.x, toCenter.z) + (inWater ? Math.PI + r.range(-0.5, 0.5) : 0), pose: inWater ? 'Sitting' : 'Freezing' });
    }
    this.onsens.push({ s, d });
  }

  private placeTree(chunk: number, r: Rng, set: ProtoName[], s: number, d: number) {
    const name = r.pick(set);
    const kenneyHoliday = name.startsWith('tree-');
    const h = r.range(0.75, 1.35) * (1 + Math.min(Math.abs(d), 120) / 200);
    const sized = TREE_SIZE[name];
    const scale = sized ? (sized.height * h) / assets.proto(name).size.y : (kenneyHoliday ? 3.2 : 4.6) * h;
    const sink = sized ? sized.sink * sized.height * h : 0.2;
    this.put(chunk, name, s, d, r.range(0, Math.PI * 2), new Vector3(scale * r.range(0.9, 1.1), scale, scale * r.range(0.9, 1.1)), sink, r.range(-0.05, 0.05));
  }

  /** Frozen pond laid along the slope, crossed by a stone bridge. */
  private gardenPond(chunk: number, s: number, d: number) {
    const yaw = this.yawAlong(s);
    this.put(chunk, 'pond', s, d, yaw, new Vector3(3.2, 1, 5.5), -0.04, 0, true);
    const size = assets.proto('stone-bridge').size;
    this.put(chunk, 'stone-bridge', s, d, yaw, 13 / Math.max(size.x, size.z), 0.3, 0, true);
  }

  private sittingMacaque(s: number, d: number, zones: Zone[]) {
    if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 1)) return;
    const pos = this.track.toWorld(s, d, new Vector3());
    pos.y = groundHeight(this.track, s, d);
    const toRider = this.track.toWorld(s - 20, 0, new Vector3()).sub(pos);
    this.monkeys.push({ s, pos, yaw: Math.atan2(toRider.x, toRider.z), pose: 'Sitting' });
    zones.push({ s, d, r: 1 });
  }

  /** New Year pine and bamboo arrangement. */
  private kadomatsu(chunk: number, s: number, d: number, yaw: number, zones: Zone[]) {
    if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 0.8)) return;
    this.putModel(chunk, 'kadomatsu', s, d, yaw, 1.7, 0.05);
    zones.push({ s, d, r: 0.8 });
  }

  inTunnel(s: number) {
    return this.landmarks.some((l) => l.kind === 'tunnel' && s > l.s0 - 4 && s < l.s1 + 4);
  }

  isUnderBridge(s: number) {
    return this.landmarks.some((l) => l.kind === 'bridge' && Math.abs(s - l.s0) < 4);
  }

  release(chunk: number) {
    if (!this.built.delete(chunk)) return;
    this.scatter.removeChunk(chunk);
  }

  commit() {
    this.scatter.commit();
  }

  dispose() {
    this.scatter.clear();
    this.group.clear();
  }
}

