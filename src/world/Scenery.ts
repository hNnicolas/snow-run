import { AdditiveBlending, Color, DoubleSide, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector2, type Material, Quaternion, Vector3, Euler, Group } from 'three';
import { assets, type ProtoName } from '../core/Assets';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PISTE_COLOR, type CourseDef } from '../game/courses';
import { rng, type Rng } from '../util/math';
import { CHUNK_LENGTH, groundHeight } from './Terrain';
import { snowCover } from './materials';

/** Filet de sécurité : tronçons de barrière importée (okystik) bout à bout le long de z, orange signalisation. */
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

/** Guirlande sous le tablier de la passerelle. */
function bridgeBulbs(span: number, height: number) {
  return Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return new Vector3(-span / 2 + t * span, height - 0.7 - Math.sin(t * Math.PI) * 0.6, 1.6);
  });
}

const TUNNEL_LENGTH = 72;
/** Onsen importé : largeur posée, dessus du socle, surface de l'eau et centre du bassin (unités du modèle). */
const ONSEN_WIDTH = 7.5;
const ONSEN_STAGE = 0.96;
const ONSEN_SURFACE = 0.82;
const ONSEN_WATER = [2.15, 1.78];
const bore = {
  uBore: { value: Array.from({ length: 6 }, () => new Vector3()) },
  uBoreCount: { value: 0 },
  uBoreSize: { value: new Vector2() },
};

/** Voûte de galerie : section de mine importée (3dAssetsForGames), à la largeur de la piste, visible de l'intérieur. */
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

/** Montagne au-dessus d'un tunnel : neige sur les replats, roche évidée dans l'enveloppe du tube (demi-ellipse). */
function tunnelMountain(boreWidth: number) {
  bore.uBoreSize.value.set(boreWidth, boreWidth * 1.15);
  return assets.fitted('tunnel-mountain', 1, 1, 1).map((p) => {
    const mat = snowCover((p.material as MeshStandardMaterial).clone(), 0.7);
    const snow = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      snow.call(mat, shader, renderer);
      Object.assign(shader.uniforms, bore);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uBore[6];
          uniform float uBoreCount;
          uniform vec2 uBoreSize;
          bool inBore(vec3 p) {
            for (int i = 0; i < 2; i++) {
              if (float(i) >= uBoreCount) break;
              for (int k = 0; k < 2; k++) {
                vec3 a = uBore[i * 3 + k];
                vec3 b = uBore[i * 3 + k + 1];
                vec2 ab = b.xz - a.xz;
                float t = clamp(dot(p.xz - a.xz, ab) / dot(ab, ab), 0.0, 1.0);
                float lat = length(p.xz - (a.xz + ab * t)) / uBoreSize.x;
                float up = (p.y - mix(a.y, b.y, t)) / uBoreSize.y;
                if (up > -0.3 && lat * lat + max(up, 0.0) * max(up, 0.0) < 1.0) return true;
              }
            }
            return false;
          }`,
        )
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (inBore(vSnowP)) discard;');
    };
    mat.customProgramCacheKey = () => 'tunnel-mountain';
    return { geometry: p.geometry, material: mat as Material };
  });
}

/** Halo de lampe : masque de lumière Kenney sur un carré toujours tourné vers la caméra ; discret le jour. */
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
    shader.vertexShader = shader.vertexShader
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(0.0);\nvec2 haloOffset = position.xy;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        float haloScale = 1.0;
        #ifdef USE_INSTANCING
          haloScale = length(instanceMatrix[0].xyz);
        #endif
        // Rétréci tout près de la caméra : pas d'éblouissement en frôlant un lampadaire.
        haloScale *= smoothstep(2.0, 10.0, -mvPosition.z);
        mvPosition.xy += haloOffset * haloScale;
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  mat.customProgramCacheKey = () => 'lamp-halo';
  if (daylight) haloMaterials.add(mat);
  return mat;
}

/** Fanion de piste importé (marishka1611), mât à l'origine, tissu teinté à la couleur de difficulté. */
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
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uFlag;\nvoid main() {')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n  if (diffuseColor.r - max(diffuseColor.g, diffuseColor.b) > 0.15) diffuseColor.rgb = uFlag * (0.45 + diffuseColor.r);',
        );
    };
    mat.customProgramCacheKey = () => `piste-flag-${color}`;
    p.material = mat;
  }
  return parts;
}

/**
 * Arche gonflable importée (One Up Game Assets), sans sa texture publicitaire, à la couleur de l'arche.
 * Largeur intérieure `width`, 6,8 m de haut.
 */
function archFrame(width: number, color: number) {
  const size = assets.proto('arch').size;
  const parts = assets.fitted('arch', 0.9 / size.x, 6.8 / size.y, (width + 1.4) / size.z, true);
  const mat = new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0 });
  return parts.map((p) => ({ geometry: p.geometry, material: mat }));
}

/** Hauteur du lampadaire importé ; la lueur se place dans sa lanterne. */
const LAMP_HEIGHT = 3.4;

const FOOT = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]];
import type { Track } from './Track';
import { Scatter } from './Scatter';
import type { MonkeySlot } from './Monkeys';
import {
  buildArch,
  onsenMaterial,
  bulbGeometry,
  bulbMaterials,
  lampMaterial,
  windowMaterial,
} from './props';

const TREE_SETS: Record<CourseDef['id'], ProtoName[]> = {
  village: ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree_pineTallD_detailed', 'tree_pineRoundA'],
  forest: ['tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA', 'tree_pineRoundD', 'tree_pineDefaultA', 'tree_pineDefaultB', 'tree-snow-b'],
  arctic: ['tree-snow-a', 'tree-snow-c', 'tree_pineTallA_detailed', 'tree_pineGroundA'],
  endless: ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree_pineTallA_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA'],
  japan: ['tree_pineRoundA', 'tree_pineRoundD', 'tree-snow-c'],
};

/**
 * Cartes infinies à zones : la piste traverse en boucle trois zones au décor propre.
 * Pôle Nord : sucres d'orge, pinède, crête glacée. Japon : sanctuaire, village d'onsen, bambouseraie.
 */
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
  shrine: ['tree_pineRoundA', 'tree_pineRoundD', 'tree-snow-c', 'tree_pineTallD_detailed'],
  onsen: ['tree_pineRoundA', 'tree-snow-a', 'tree_pineDefaultB'],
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
/** Densités relatives à `def.scenery` selon la zone. */
const BIOME_MIX: Record<Biome, { forest: number; chalets: number; decor: number; rocks: number }> = {
  candy: { forest: 0.55, chalets: 2.2, decor: 2.4, rocks: 0.2 },
  pines: { forest: 1.6, chalets: 0.3, decor: 0.6, rocks: 0.7 },
  glacier: { forest: 0.35, chalets: 0, decor: 0.3, rocks: 2.2 },
  shrine: { forest: 0.8, chalets: 0, decor: 1, rocks: 0.5 },
  onsen: { forest: 0.5, chalets: 0, decor: 1.4, rocks: 1 },
  bamboo: { forest: 1.7, chalets: 0, decor: 0.8, rocks: 0.3 },
};
const BIOME_ARCH: Partial<Record<Biome, [string, string]>> = {
  candy: ['CANDY LANE', '#c8202f'],
  pines: ['PINE VALLEY', '#1f7a3a'],
  glacier: ['ICE RIDGE', '#2a7bd6'],
};
/** Maisons japonaises importées : [modèle, hauteur réelle en m, distance au bord de piste]. */
const HOUSES: [ProtoName, number, number][] = [
  ['gassho', 10, 14],
  ['machiya', 7.5, 16],
  ['ryokan-room', 6.4, 5],
];

const JAPAN_MODELS: ProtoName[] = [
  'rocks-small',
  'torii-small', 'torii-gate', 'lantern-gate', 'stone-lamp', 'toro-red', 'pagoda', 'pagoda-dark',
  'bamboo-a', 'vending', 'fox-shrine', 'gassho', 'ryokan-room', 'machiya', 'andon', 'oke',
];

export function biomeAt(id: CourseDef['id'], s: number): Biome | null {
  const zones = ZONES[id];
  return zones ? zones[Math.floor(Math.max(0, s) / BIOME_LENGTH) % zones.length] : null;
}

/** Bassins d'onsen placés sur la carte (pour la vapeur). */
export interface Onsen {
  s: number;
  d: number;
}

/** Chalets importés et leur largeur en mètres : chalet alpin (Gerhald), cottage (rkmorello), cabane (artel_3D). */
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
  private tmp = new Matrix4();
  private q = new Quaternion();
  private e = new Euler();
  private v = new Vector3();
  private sc = new Vector3();

  constructor(private track: Track, private def: CourseDef, private density: number) {
    this.group.add(this.scatter.group);
    const reg = (name: ProtoName, shadow = false) => this.scatter.register(name, assets.proto(name).parts, shadow);
    const zones = ZONES[def.id] ?? [];
    const extra: ProtoName[] = [
      ...zones.flatMap((z) => [...BIOME_TREES[z], ...BIOME_DECOR[z]]),
      ...(def.id === 'endless' ? (['lights-colored', 'fence_simple'] as ProtoName[]) : []),
      ...(def.id === 'japan' ? JAPAN_MODELS : []),
    ];
    for (const n of new Set([...TREE_SETS[def.id], ...ROCKS, ...DECOR, ...extra, 'lantern', 'tree-decorated', 'present-a-round', 'present-b-cube', 'wreath-decorated', 'snow-pile', 'log_large', 'stump_old'] as ProtoName[])) {
      reg(n, n.startsWith('tree') || n.startsWith('rocks'));
    }
    reg('chalet-cabin', true);
    // Ampoules de guirlande : vraie ampoule C9 importée (BehleCaleb) à la place des sphères.
    if (!bulbGeometry.userData.imported) {
      const bulb = assets.proto('xmas-bulb');
      const kb = 0.22 / bulb.size.y;
      const g = assets.fitted('xmas-bulb', kb, kb, kb)[0].geometry;
      g.translate(0, -0.11, 0);
      bulbGeometry.copy(g);
      bulbGeometry.userData.imported = true;
    }
    // Meubles glTF dans les pièces visibles derrière les vitres (pas en qualité basse).
    reg('chalet-alpine', true);
    // Vitres du cottage : même verre que les fenêtres éclairées la nuit.
    this.scatter.register('cottage', assets.proto('cottage').parts.map((p) => ({
      geometry: p.geometry,
      material: (p.material as MeshStandardMaterial).color.b > 0.7 ? windowMaterial : p.material,
    })), true);
    bulbMaterials.forEach((m, i) => this.scatter.registerGeometry(`bulb${i}`, bulbGeometry, m));
    this.scatter.registerGeometry('lampGlow', new PlaneGeometry(1.7, 1.7), haloMaterial());
    const poleColor = PISTE_COLOR[def.difficulty];
    this.scatter.register('pole', pisteFlag(poleColor), true);
    this.scatter.register('net', safetyNet(12, 7), true);
    // Panneau de bois sur rochers (ForevereQ) et lampadaire enneigé (stefanorivera), importés.
    const signSize = assets.proto('sign').size;
    this.scatter.register('sign', assets.fitted('sign', 1.9 / signSize.y, 1.9 / signSize.y, 1.9 / signSize.y), true);
    const lampSize = assets.proto('street-lamp').size;
    const klamp = LAMP_HEIGHT / lampSize.y;
    this.scatter.register('street-lamp', assets.fitted('street-lamp', klamp, klamp, klamp), true);
    // Igloos : modèle décalé de 100 unités dans son fichier, recentré.
    this.scatter.register('igloo', assets.fitted('igloo', 1, 1, 1), true);
    this.scatter.register('start', buildArch('START', def.pisteHalf * 2 + 2, '#c8202f', archFrame(def.pisteHalf * 2 + 2, 0xc8202f)), true);
    this.scatter.register('finish', buildArch('FINISH', def.pisteHalf * 2 + 2, '#1d5fd1', archFrame(def.pisteHalf * 2 + 2, 0x1d5fd1)), true);
    for (const b of zones) {
      const arch = BIOME_ARCH[b];
      if (arch) this.scatter.register(`arch-${b}`, buildArch(arch[0], def.pisteHalf * 2 + 2, arch[1], archFrame(def.pisteHalf * 2 + 2, new Color(arch[1]).getHex())), true);
    }
    if (def.id === 'japan') {
      // Onsen importé (horse_water), sans son érable d'automne : eau et lanterne aux matériaux du jeu.
      this.scatter.register('hot-spring', assets.proto('hot-spring').parts.map((p) => {
        const name = (p.material as MeshStandardMaterial).name;
        return { geometry: p.geometry, material: name === 'Water' ? onsenMaterial : name === 'LightBox' ? lampMaterial : p.material };
      }), true);
    }
    // Passerelle de cordes importée (Arigura) posée sur deux grands rochers (Kenney) de part et d'autre de la piste.
    const span = def.pisteHalf * 2 + 9;
    this.bridgeBulbs = bridgeBulbs(span, 6.8);
    this.scatter.register('bridge', bridgePiers(span, 6.8), true);
    const rope = assets.proto('bridge-rope').size;
    const kl = (span + 3) / rope.z;
    const deck = assets.fitted('bridge-rope', kl, 0.75, kl * 0.8, true);
    for (const p of deck) p.geometry.translate(0, 6.6, 0);
    this.scatter.register('bridge-deck', deck, true);
    // Galerie qui traverse une montagne importée (adventurer) : la roche est évidée dans le shader autour du tube.
    this.scatter.register('tunnel-mountain', tunnelMountain(def.pisteHalf + 4.3), true);
    this.scatter.register('tunnel', tunnelRock(def.pisteHalf), true);
    this.scatter.registerGeometry('tunnelGlow', new PlaneGeometry(1.7, 1.7), haloMaterial(false));
    this.planLandmarks();
  }

  private planLandmarks() {
    const r = rng(this.def.seed * 7 + 3);
    // Mode infini : ponts et tunnels sur les 30 premiers kilomètres seulement.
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

  /** Axes des deux tunnels les plus proches, pour évider la montagne qui les recouvre. */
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

  /** Place un modèle sur la neige en coordonnées piste. */
  private put(chunk: number, key: string, s: number, d: number, yaw: number, scale: number | Vector3, sink = 0.05, tilt = 0) {
    const p = this.track.toWorld(s, d, this.v);
    // Posé sur le point le plus bas du sol affiché sous son emprise : aucun vide visible, quel que soit l'angle.
    const k = typeof scale === 'number' ? scale : Math.max(scale.x, scale.z);
    const size = assets.has(key) ? assets.proto(key as ProtoName).size : null;
    const rad = size ? (Math.max(size.x, size.z) / 2) * k * 0.7 : 0.4;
    let low = groundHeight(this.track, s, d);
    for (const [ds, dd] of FOOT) low = Math.min(low, groundHeight(this.track, s + ds * rad, d + dd * rad));
    p.y = low - sink;
    this.q.setFromEuler(this.e.set(tilt, yaw, 0, 'YXZ'));
    if (typeof scale === 'number') this.sc.set(scale, scale, scale);
    else this.sc.copy(scale);
    this.tmp.compose(p, this.q, this.sc);
    this.scatter.add(chunk, key, this.tmp);
  }

  /** Orientation pseudo-aléatoire stable pour un objet posé à l'abscisse s. */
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
    const decorSet = biome ? BIOME_DECOR[biome] : DECOR;
    if (biome) this.buildBiome(chunk, biome, s0, s1, r, zones);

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
        // Tronçons inclinés selon la pente et qui se chevauchent : voûte continue, sans marche ni jour.
        for (let s = l.s0; s < l.s1; s += TUNNEL_STEP) {
          const c = s + TUNNEL_STEP / 2;
          const slope = Math.atan((this.track.base(c + 1) - this.track.base(c - 1)) / 2);
          const stretch = new Vector3(1, 1, 1.7);
          this.put(chunk, 'tunnel', c, 0, this.yawAlong(c), stretch, 0.4, slope);
          // Éclairage de galerie : halos au plafond, un tous les 10 m.
          this.put(chunk, 'tunnelGlow', c, 0, 0, 1.6, -TUNNEL_HEIGHT * 0.86);
        }
        const mid = (l.s0 + l.s1) / 2;
        // Montagne inclinée selon la pente de la piste, pied 3 m sous la neige au milieu du tunnel.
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
      for (const side of [-1, 1]) this.put(chunk, 'pole', s, side * (ph + 0.9), side > 0 ? 0 : Math.PI, 1);
    }
    for (let s = Math.ceil(s0 / 12) * 12; s < s1; s += 12) {
      if (s < 120 || this.inTunnel(s)) continue;
      const curv = this.track.dcx(s + 6) - this.track.dcx(s - 6);
      if (Math.abs(curv) > 0.045) {
        const side = curv > 0 ? -1 : 1;
        this.put(chunk, 'net', s + 6, side * (ph + 2.4), this.yawAlong(s + 6), 1);
        zones.push({ s: s + 6, d: side * (ph + 2.4), r: 6 });
      }
    }
    for (let s = Math.ceil(s0 / 300) * 300 + 40; s < s1; s += 300) {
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
        this.put(chunk, house, ss, d, (side > 0 ? -Math.PI / 2 + 0.5 : Math.PI / 2 - 0.5) + r.range(-0.12, 0.12), k, 0.25);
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

    // Arctic : villages d'igloos importés (Pixel_Monster) sur les replats du versant.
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
        this.put(chunk, 'rocks-large', s, d, r.range(0, 6.28), new Vector3(r.range(3, 5.5), r.range(2.5, 5), r.range(3, 5)), 0.6);
      } else {
        const name = r.pick(ROCKS);
        const base = name.startsWith('rocks') ? 1 : 4;
        this.put(chunk, name, s, d, r.range(0, 6.28), base * r.range(0.9, 2.2) * (1 + Math.abs(d) / 60), 0.3);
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

  /** Décor signature de chaque zone du Pôle Nord. */
  private buildBiome(chunk: number, biome: Biome, s0: number, s1: number, r: Rng, zones: Zone[]) {
    const ph = this.def.pisteHalf;
    const gate = Math.ceil(s0 / BIOME_LENGTH) * BIOME_LENGTH;
    if (gate >= s0 && gate < s1 && gate > 0) {
      if (this.def.id === 'japan') this.spanGate(chunk, 'torii-gate', gate, ph * 2 + 5);
      else this.put(chunk, `arch-${biomeAt(this.def.id, gate)}`, gate, 0, this.yawAlong(gate), 1);
      zones.push({ s: gate, d: ph + 2, r: 4 }, { s: gate, d: -ph - 2, r: 4 });
    }
    if (biome === 'shrine' || biome === 'onsen' || biome === 'bamboo') {
      this.buildJapan(chunk, biome, s0, s1, r, zones);
      return;
    }
    if (biome === 'candy') {
      // Bordure de sucres d'orge et guirlandes, casse-noisettes en sentinelles.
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
      for (let s = Math.ceil(s0 / 30) * 30 + 15; s < s1; s += 30) {
        const side = Math.round(s / 30) % 2 ? 1 : -1;
        const d = side * (ph + 7);
        if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 2)) continue;
        this.put(chunk, 'lights-colored', s, d, this.yawAlong(s) + Math.PI / 2, 2.4);
        zones.push({ s, d, r: 2 });
      }
    } else if (biome === 'pines') {
      // Clôtures de bois le long de la piste et lisière dense.
      for (let s = Math.ceil(s0 / 3) * 3; s < s1; s += 3) {
        if (this.inTunnel(s) || Math.round(s / 3) % 9 < 2) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 2.6);
          this.put(chunk, 'fence_simple', s, d, this.yawAlong(s) + Math.PI / 2, 3);
          zones.push({ s, d, r: 0.8 });
        }
      }
    } else {
      // Blocs rocheux enneigés qui encadrent la crête.
      for (let s = Math.ceil(s0 / 26) * 26; s < s1; s += 26) {
        for (const side of [-1, 1]) {
          const d = side * (ph + r.range(14, 30));
          if (!zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + 6)) continue;
          this.put(chunk, 'rocks-large', s + r.range(-6, 6), d, r.range(0, 6.28), new Vector3(r.range(4, 7), r.range(4, 8), r.range(4, 7)), 0.8);
          zones.push({ s, d, r: 7 });
        }
      }
    }
  }

  

  /** Modèle posé à une hauteur donnée (échelle uniforme d'après sa taille réelle). */
  private putModel(chunk: number, name: ProtoName, s: number, d: number, yaw: number, height: number, sink = 0.1) {
    this.put(chunk, name, s, d, yaw, height / assets.proto(name).size.y, sink);
  }

  /** Portique qui enjambe toute la piste (torii) : piliers hors piste, linteau qui déborde. */
  private spanGate(chunk: number, name: ProtoName, s: number, posts: number) {
    // Le grand torii est tourné de 45° dans son modèle : piliers à 0,255 unité l'un de l'autre en diagonale.
    const diag = name === 'torii-gate';
    const k = diag ? posts / 0.255 : posts / 0.66 / assets.proto(name).size.x;
    // Posé sur le point le plus bas sous ses piliers : aucun pilier ne flotte au-dessus de la neige.
    const p = this.track.toWorld(s, 0, new Vector3());
    let low = p.y;
    for (const d of [-posts / 2, posts / 2]) for (const ds of [-1.5, 0, 1.5]) for (const dd of [-1.5, 0, 1.5]) low = Math.min(low, groundHeight(this.track, s + ds, d + dd));
    // Maillage du terrain plus grossier que la hauteur analytique : pieds enfoncés d'un mètre.
    p.y = low - 1.2;
    this.q.setFromEuler(this.e.set(0, this.yawAlong(s) + (diag ? Math.PI / 4 : 0), 0));
    this.scatter.add(chunk, name, this.tmp.compose(p, this.q, this.sc.setScalar(k)));
  }

  /** Japon : sanctuaire shinto, village d'onsen ou bambouseraie de nuit. */
  private buildJapan(chunk: number, biome: Biome, s0: number, s1: number, r: Rng, zones: Zone[]) {
    const ph = this.def.pisteHalf;
    const free = (s: number, d: number, rad: number) => zones.every((z) => Math.hypot(z.s - s, z.d - d) > z.r + rad);
    const face = (side: number) => (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    if (biome === 'shrine') {
      // Senbon torii : allées de portiques rouges serrés le long des deux bords de la piste.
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
      for (let s = Math.ceil(s0 / 14) * 14 + 6; s < s1; s += 14) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 3);
          this.putModel(chunk, 'stone-lamp', s, d, face(side), 2.2);
          zones.push({ s, d, r: 1 });
        }
      }
      for (let s = Math.ceil(s0 / 150) * 150 + 70; s < s1; s += 150) {
        const side = Math.round(s / 150) % 2 ? 1 : -1;
        const d = side * (ph + 13);
        if (!free(s, d, 5)) continue;
        this.putModel(chunk, 'fox-shrine', s, d, face(side) + side * 0.3, 6);
        zones.push({ s, d, r: 5 });
      }
      for (let s = Math.ceil(s0 / 260) * 260 + 130; s < s1; s += 260) {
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
      // Village thermal : fermes gassho au toit de chaume, rangées de machiya, ryokan ouvert sur sa pièce à tatamis.
      for (let s = Math.ceil(s0 / 90) * 90 + 25; s < s1; s += 90) {
        for (const side of [-1, 1]) {
          if (this.inTunnel(s) || !r.chance(0.85)) continue;
          const [name, height, gap] = r.pick(HOUSES);
          const size = assets.proto(name).size;
          const k = height / size.y;
          const half = (Math.max(size.x, size.z) * k) / 2;
          const d = side * (ph + gap + (size.x * k) / 2);
          const ss = s + r.range(-10, 10);
          if (!free(ss, d, half * 0.6)) continue;
          let low = Infinity;
          const hx = (size.x * k) / 2;
          const hz = (size.z * k) / 2;
          for (const [ds, dd] of [[-hz, -hx], [hz, -hx], [-hz, hx], [hz, hx], [0, 0]]) low = Math.min(low, groundHeight(this.track, ss + ds, d + dd));
          const p = this.track.toWorld(ss, d, new Vector3());
          p.y = low - 0.15;
          // Long côté le long de la piste ; le ryokan ouvre sa pièce vers les skieurs.
          const yaw = this.yawAlong(ss) + (name === 'ryokan-room' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : 0);
          this.q.setFromEuler(this.e.set(0, yaw, 0));
          this.scatter.add(chunk, name, new Matrix4().compose(p, this.q, this.sc.setScalar(k)));
          zones.push({ s: ss, d, r: half });
          const vd = side * (ph + gap - 1.5);
          if (free(ss + 6, vd, 1) && r.chance(0.6)) {
            this.putModel(chunk, 'vending', ss + 6, vd, face(side), 1.9, 0.05);
            zones.push({ s: ss + 6, d: vd, r: 1 });
          }
        }
      }
      for (let s = Math.ceil(s0 / 110) * 110 + 55; s < s1; s += 110) {
        const side = Math.round(s / 110) % 2 ? 1 : -1;
        const d = side * (ph + 6.5);
        if (this.inTunnel(s) || !free(s, d, 4.5)) continue;
        this.buildOnsen(chunk, s, d, r);
        zones.push({ s, d, r: 5.5 });
      }
      for (let s = Math.ceil(s0 / 20) * 20; s < s1; s += 20) {
        for (const side of [-1, 1]) {
          const d = side * (ph + 2.6);
          if (!free(s, d, 1)) continue;
          this.putModel(chunk, 'stone-lamp', s, d, face(side), 2);
          zones.push({ s, d, r: 1 });
        }
      }
    } else {
      // Bambouseraie : murs de bambous, lanternes rouges allumées, pagode sombre au loin.
      for (let s = s0; s < s1; s += 1.6) {
        if (this.inTunnel(s)) continue;
        for (const side of [-1, 1]) {
          const d = side * (ph + 6 + r.range(0, 10));
          if (!free(s, d, 0.6)) continue;
          // Bambous moso : 14 à 20 m comme à Arashiyama, tiges fines.
          const name: ProtoName = 'bamboo-a';
          const size = assets.proto(name).size;
          const k = r.range(14, 20) / size.y;
          const thin = 0.16;
          this.put(chunk, name, s + r.range(-0.7, 0.7), d, r.range(0, 6.28), new Vector3(k * thin, k, k * thin), 0.2);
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
      for (let s = Math.ceil(s0 / 400) * 400 + 200; s < s1; s += 400) {
        const side = Math.round(s / 400) % 2 ? 1 : -1;
        this.putModel(chunk, 'pagoda-dark', s, side * (ph + 45), r.range(0, 6.28), 28, 0.5);
      }
    }
  }

  /** Rotenburo : bassin d'eau chaude cerné de rochers, macaques des neiges au bord et dans l'eau. */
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
    // Socle de pierre au niveau, creusé à mi-pente ; bassin tourné vers la piste.
    const c = this.track.toWorld(s, d, new Vector3());
    c.y = (low + high) / 2 + 0.2;
    const toPiste = this.track.toWorld(s, 0, new Vector3()).sub(c);
    const yaw = Math.atan2(toPiste.x, toPiste.z) - Math.PI / 4;
    this.q.setFromEuler(this.e.set(0, yaw, 0, 'YXZ'));
    const base = new Vector3(c.x, c.y - ONSEN_STAGE * k, c.z);
    this.scatter.add(chunk, 'hot-spring', new Matrix4().compose(base, this.q, this.sc.setScalar(k)));
    const water = new Vector3(ONSEN_WATER[0] * k, 0, ONSEN_WATER[1] * k).applyQuaternion(this.q).add(c);
    const surface = c.y - (ONSEN_STAGE - ONSEN_SURFACE) * k;
    // Macaques animés : deux qui se prélassent dans l'eau, un qui grelotte sur la margelle.
    for (const [dx, dz, inWater] of [[-0.6, 0.5, true], [0.8, -0.6, true], [-1.9, -1.4, false]] as const) {
      const pos = new Vector3(dx, 0, dz).applyQuaternion(this.q).add(water);
      pos.y = inWater ? surface - 0.22 : c.y - 0.05;
      const toCenter = water.clone().sub(pos);
      this.monkeys.push({ s, pos, yaw: Math.atan2(toCenter.x, toCenter.z) + (inWater ? Math.PI + r.range(-0.5, 0.5) : 0), pose: inWater ? 'Sitting' : 'Freezing' });
    }
    this.onsens.push({ s, d });
  }

  private placeTree(chunk: number, r: Rng, set: ProtoName[], s: number, d: number) {
    const name = r.pick(set);
    const kenneyHoliday = name.startsWith('tree-');
    const h = r.range(0.75, 1.35) * (1 + Math.min(Math.abs(d), 120) / 200);
    const scale = (kenneyHoliday ? 3.2 : 4.6) * h;
    this.put(chunk, name, s, d, r.range(0, Math.PI * 2), new Vector3(scale * r.range(0.9, 1.1), scale, scale * r.range(0.9, 1.1)), 0.2, r.range(-0.05, 0.05));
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

