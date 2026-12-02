import { Matrix4, Quaternion, Vector3, Euler, Group, SphereGeometry } from 'three';
import { assets, type ProtoName } from '../core/Assets';
import type { CourseDef } from '../game/courses';
import { rng, type Rng } from '../util/math';
import { CHUNK_LENGTH } from './Terrain';
import type { Track } from './Track';
import { Scatter } from './Scatter';
import {
  buildArch,
  buildBridge,
  buildChalet,
  buildMarkerPole,
  buildSafetyNet,
  buildSign,
  buildTunnelSegment,
  bulbGeometry,
  bulbMaterials,
  glassMaterial,
  interiorMaterial,
  lampMaterial,
  type ChaletModel,
  propMaterial,
  windowMaterial,
} from './props';

const TREE_SETS: Record<CourseDef['id'], ProtoName[]> = {
  village: ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree_pineTallD_detailed', 'tree_pineRoundA'],
  forest: ['tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA', 'tree_pineRoundD', 'tree_pineDefaultA', 'tree_pineDefaultB', 'tree-snow-b'],
  arctic: ['tree-snow-a', 'tree-snow-c', 'tree_pineTallA_detailed', 'tree_pineGroundA'],
  endless: ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree_pineTallA_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA'],
};

/**
 * Pôle Nord (mode infini) : la piste traverse en boucle trois zones au décor propre,
 * séparées par une arche.
 */
type Biome = 'candy' | 'pines' | 'glacier';
const BIOME_LENGTH = 900;
const BIOMES: Biome[] = ['candy', 'pines', 'glacier'];
const BIOME_TREES: Record<Biome, ProtoName[]> = {
  candy: ['tree-decorated-snow', 'tree-decorated', 'tree-snow-a', 'tree-snow-b'],
  pines: ['tree_pineTallA_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundD', 'tree_pineDefaultB'],
  glacier: ['tree-snow-c', 'tree_pineGroundA', 'tree-snow-a'],
};
const BIOME_DECOR: Record<Biome, ProtoName[]> = {
  candy: ['candy-cane-red', 'nutcracker', 'present-a-cube', 'present-b-round', 'present-a-round', 'snowman-hat', 'wreath-decorated', 'reindeer', 'sled'],
  pines: ['log_large', 'stump_old', 'reindeer', 'snow-pile', 'bench', 'log'],
  glacier: ['snow-pile', 'snowman', 'sled', 'lantern'],
};
/** Densités relatives à `def.scenery` selon la zone. */
const BIOME_MIX: Record<Biome, { forest: number; chalets: number; decor: number; rocks: number }> = {
  candy: { forest: 0.55, chalets: 2.2, decor: 2.4, rocks: 0.2 },
  pines: { forest: 1.6, chalets: 0.3, decor: 0.6, rocks: 0.7 },
  glacier: { forest: 0.35, chalets: 0, decor: 0.3, rocks: 2.2 },
};
const BIOME_ARCH: Record<Biome, [string, string]> = {
  candy: ['CANDY LANE', '#c8202f'],
  pines: ['PINE VALLEY', '#1f7a3a'],
  glacier: ['ICE RIDGE', '#2a7bd6'],
};

export const biomeAt = (s: number): Biome => BIOMES[Math.floor(Math.max(0, s) / BIOME_LENGTH) % BIOMES.length];
const FURNITURE: ProtoName[] = [
  'loungeSofa', 'lampRoundFloor', 'bookcaseOpen', 'tableCloth', 'chairCushion', 'loungeChair', 'rugRound',
  'pottedPlant', 'bear', 'lampRoundTable', 'sideTable',
];
/** [modèle, x et z relatifs dans la pièce (-1..1, z+ vers la vitre), rotation, taille max en m]. */
type Piece = [ProtoName, number, number, number, number];
const ROOMS: Piece[][] = [
  [['rugRound', 0, -0.1, 0, 1.3], ['loungeSofa', 0, -0.55, 0, 1.5], ['lampRoundFloor', 0.75, -0.6, 0, 1.4], ['bear', -0.2, 0.3, 0.4, 0.45]],
  [['tree-decorated', -0.15, -0.3, 0, 1.6], ['present-a-round', 0.45, 0.1, 0.5, 0.35], ['present-b-cube', 0.2, 0.35, 0.2, 0.3], ['lampRoundTable', 0.7, -0.5, 0, 0.6]],
  [['bookcaseOpen', 0, -0.75, 0, 1.4], ['loungeChair', 0.35, 0, Math.PI * 0.85, 0.9], ['pottedPlant', -0.7, -0.3, 0, 0.8], ['sideTable', -0.2, 0.1, 0, 0.5]],
  [['tableCloth', 0, -0.2, 0, 1.1], ['chairCushion', -0.55, -0.2, Math.PI / 2, 0.85], ['chairCushion', 0.55, -0.2, -Math.PI / 2, 0.85], ['lampRoundFloor', -0.75, -0.65, 0, 1.4]],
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
  private chalets: { key: string; bulbs: Vector3[]; size: Vector3; rooms: ChaletModel['rooms'] }[] = [];
  private furnished: boolean;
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
    const extra: ProtoName[] = def.endless
      ? [...Object.values(BIOME_TREES).flat(), ...Object.values(BIOME_DECOR).flat(), 'lights-colored', 'fence_simple']
      : [];
    for (const n of new Set([...TREE_SETS[def.id], ...ROCKS, ...DECOR, ...extra, 'lantern', 'tree-decorated', 'present-a-round', 'present-b-cube', 'wreath-decorated', 'snow-pile', 'log_large', 'stump_old'] as ProtoName[])) {
      reg(n, n.startsWith('tree') || n.startsWith('rocks'));
    }
    // Meubles glTF dans les pièces visibles derrière les vitres (pas en qualité basse).
    this.furnished = density >= 0.6;
    if (this.furnished) for (const n of FURNITURE) reg(n);
    for (let v = 0; v < 3; v++) {
      const c = buildChalet(7 + v * 1.6, 7 + (v % 2) * 1.5, v === 2 ? 2 : 1 + (v % 2), v);
      const key = `chalet${v}`;
      this.scatter.registerGeometry(key, c.body, propMaterial, true);
      this.scatter.registerGeometry(`${key}-win`, c.windows, windowMaterial);
      this.scatter.registerGeometry(`${key}-in`, c.interior, interiorMaterial);
      this.scatter.registerGeometry(`${key}-glass`, c.glass, glassMaterial);
      this.chalets.push({ key, bulbs: c.bulbs, size: c.size, rooms: c.rooms });
    }
    bulbMaterials.forEach((m, i) => this.scatter.registerGeometry(`bulb${i}`, bulbGeometry, m));
    this.scatter.registerGeometry('lampGlow', new SphereGeometry(0.16, 8, 6), lampMaterial);
    const poleColor = def.difficulty === 1 ? 0x1f9d55 : def.difficulty === 2 ? 0x1d5fd1 : 0xff7a1a;
    this.scatter.registerGeometry('pole', buildMarkerPole(poleColor), propMaterial);
    this.scatter.registerGeometry('net', buildSafetyNet(12), propMaterial);
    this.scatter.register('sign', buildSign(def.endless ? '∞' : `${(def.length / 1000).toFixed(1)} km`, def.difficulty));
    this.scatter.register('start', buildArch('START', def.pisteHalf * 2 + 2, '#c8202f'), true);
    this.scatter.register('finish', buildArch('FINISH', def.pisteHalf * 2 + 2, '#1d5fd1'), true);
    if (def.endless) for (const b of BIOMES) this.scatter.register(`arch-${b}`, buildArch(BIOME_ARCH[b][0], def.pisteHalf * 2 + 2, BIOME_ARCH[b][1]), true);
    const bridge = buildBridge(def.pisteHalf * 2 + 9, 6.8);
    this.bridgeBulbs = bridge.bulbs;
    this.scatter.registerGeometry('bridge', bridge.body, propMaterial, true);
    const tunnel = buildTunnelSegment(def.pisteHalf * 2 + 2, 10.4, def.seed);
    this.scatter.registerGeometry('tunnel', tunnel.body, propMaterial, true);
    this.scatter.registerGeometry('tunnel-light', tunnel.lights, lampMaterial);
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
    place('tunnel', Math.round(this.def.scenery.tunnels * km), 52);
    place('bridge', Math.round(this.def.scenery.bridges * km), 4);
  }

  /** Place un modèle sur la neige en coordonnées piste. */
  private put(chunk: number, key: string, s: number, d: number, yaw: number, scale: number | Vector3, sink = 0.05, tilt = 0) {
    const p = this.track.toWorld(s, d, this.v);
    p.y -= sink;
    this.q.setFromEuler(this.e.set(tilt, yaw, 0));
    if (typeof scale === 'number') this.sc.set(scale, scale, scale);
    else this.sc.copy(scale);
    this.tmp.compose(p, this.q, this.sc);
    this.scatter.add(chunk, key, this.tmp);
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
    const biome = def.endless ? biomeAt(s0 + CHUNK_LENGTH / 2) : null;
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
        this.bridgeBulbs.forEach((b, i) => {
          const wp = b.clone().applyMatrix4(this.tmp);
          this.scatter.add(chunk, `bulb${i % 5}`, new Matrix4().makeTranslation(wp.x, wp.y, wp.z));
        });
        zones.push({ s: l.s0, d: ph + 6, r: 6 }, { s: l.s0, d: -ph - 6, r: 6 });
      } else {
        for (let s = l.s0; s < l.s1; s += 10.4) {
          this.put(chunk, 'tunnel', s + 5.2, 0, this.yawAlong(s + 5.2), 1, 0.4);
          this.put(chunk, 'tunnel-light', s + 5.2, 0, this.yawAlong(s + 5.2), 1, 0.4);
        }
        zones.push({ s: (l.s0 + l.s1) / 2, d: 0, r: 40 });
      }
    }

    for (let s = Math.ceil(s0 / 14) * 14; s < s1; s += 14) {
      if (this.inTunnel(s)) continue;
      for (const side of [-1, 1]) this.put(chunk, 'pole', s, side * (ph + 0.9), 0, 1);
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
          this.put(chunk, 'lantern', ss, d, 0, 1.5);
          this.put(chunk, 'lampGlow', ss, d, 0, 1.3, -2.25);
          zones.push({ s: ss, d, r: 1.2 });
        }
      }
    }

    for (let s = s0 + 6; s < s1; s += 24) {
      if (s < 30 || this.inTunnel(s)) continue;
      for (const side of [-1, 1]) {
        if (!r.chance(Math.min(0.95, def.scenery.chalets * mix.chalets) * (0.55 + dens * 0.45))) continue;
        const v = r.int(0, 2);
        const c = this.chalets[v];
        const d = side * (ph + 9 + r.range(0, 12) + c.size.x / 2);
        const ss = s + r.range(-5, 5);
        if (!free(ss, d, c.size.x * 0.7)) continue;
        const yaw = side > 0 ? -Math.PI / 2 + 0.55 : Math.PI / 2 - 0.55;
        let low = Infinity;
        for (const [ds, dd] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) low = Math.min(low, this.track.height(ss + ds, d + dd));
        const p = this.track.toWorld(ss, d, new Vector3());
        p.y = low - 0.3;
        this.q.setFromEuler(this.e.set(0, yaw + r.range(-0.12, 0.12), 0));
        const m = new Matrix4().compose(p, this.q, this.sc.set(1, 1, 1));
        this.scatter.add(chunk, c.key, m);
        this.scatter.add(chunk, `${c.key}-win`, m);
        this.scatter.add(chunk, `${c.key}-in`, m);
        this.scatter.add(chunk, `${c.key}-glass`, m);
        if (this.furnished) this.furnish(chunk, c.rooms, m, r);
        if (def.id === 'village' || biome === 'candy' || r.chance(0.5)) {
          c.bulbs.forEach((b, i) => {
            const wp = b.clone().applyMatrix4(m);
            this.scatter.add(chunk, `bulb${(i + v) % 5}`, new Matrix4().makeTranslation(wp.x, wp.y, wp.z));
          });
        }
        zones.push({ s: ss, d, r: c.size.x * 0.75 });
        if (r.chance(Math.min(1, def.scenery.decor * mix.decor))) {
          const n = r.int(1, 3);
          for (let k = 0; k < n; k++) {
            const name = r.pick(decorSet);
            const ds = ss + r.range(-6, 6);
            const dd = d - side * (c.size.x / 2 + r.range(1.5, 4));
            if (!free(ds, dd, 1.2)) continue;
            this.put(chunk, name, ds, dd, r.range(0, Math.PI * 2), name.startsWith('present') ? 2 : 1.8);
            zones.push({ s: ds, d: dd, r: 1.2 });
          }
        }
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
      this.put(chunk, `arch-${biomeAt(gate)}`, gate, 0, this.yawAlong(gate), 1);
      zones.push({ s: gate, d: ph + 2, r: 4 }, { s: gate, d: -ph - 2, r: 4 });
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

  /** Une composition de meubles par pièce : salon, sapin, bibliothèque ou salle à manger. */
  private furnish(chunk: number, rooms: ChaletModel['rooms'], house: Matrix4, r: Rng) {
    for (const room of rooms) {
      const set = ROOMS[r.int(0, ROOMS.length - 1)];
      for (const [name, fx, fz, yaw, size] of set) {
        const proto = assets.proto(name);
        const k = size / Math.max(proto.size.x, proto.size.z, proto.size.y * 0.8);
        const local = this.tmp.compose(
          this.v.set(room.x + fx * room.w * 0.5, room.y, room.z + fz * room.d * 0.5),
          this.q.setFromEuler(this.e.set(0, yaw, 0)),
          this.sc.set(k, k, k),
        );
        this.scatter.add(chunk, name, new Matrix4().multiplyMatrices(house, local));
      }
    }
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

