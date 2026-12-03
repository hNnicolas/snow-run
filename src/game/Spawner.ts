import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  DoubleSide,
  PlaneGeometry,
  Object3D,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { assets, type ProtoName, DISPLAY_FONT } from "../core/Assets";
import { lerp, rng, type Rng } from "../util/math";
import { CHUNK_LENGTH } from "../world/Terrain";
import { LANE_WIDTH, type Track } from "../world/Track";
import { Scatter } from "../world/Scatter";
import {
  bulbGeometry,
  bulbMaterials,
  goldMaterial,
  iceMaterial,
} from "../world/props";
import { courseProgress, type CourseDef, type ObstacleKind } from "./courses";
import { FALL_BOOST, GRAVITY, JUMP_V, kickerFlightTime, kickerLaunchV, type Kicker } from "./Player";
import { Rig } from "./Rig";
import { makeFrame, surfaceY, type RampFrame } from "./Ramps";
import { curveTree } from "../world/CurvedWorld";

export type HitType = "block" | "low" | "high";

interface Pooled {
  obj: Object3D;
  rig?: Rig;
  busy: boolean;
}

type PoolKind = "sled" | "reindeer" | "skier" | "slide";
const POOL_SIZE: Record<PoolKind, number> = { sled: 4, reindeer: 4, skier: 4, slide: 6 };

/** Dameuse : rampe droite puis toit plat praticable. */
/** Dameuse importée (antonmoek) : 5,4 m de long, toit de cabine à 3 m. */
export const GROOMER_LEN = 5.4;
export const GROOMER_ROOF = 3;
const GROOMER_RAMP = 6;

let coinMaterial: MeshStandardMaterial | null = null;

/** Pièce « x2 » face caméra, texture dessinée une seule fois. */
function doubleMaterial() {
  if (coinMaterial) return coinMaterial;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1f9d55";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#ffffff";
  g.font = `64px ${DISPLAY_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("x2", 64, 70);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  coinMaterial = new MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.5 });
  return coinMaterial;
}

let boxMaterial: MeshBasicMaterial | null = null;

/** Point d'interrogation flottant au-dessus de la boîte mystère. */
function mysteryMaterial() {
  if (boxMaterial) return boxMaterial;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.font = `112px ${DISPLAY_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 14;
  g.strokeStyle = "#3a1380";
  g.strokeText("?", 64, 70);
  g.fillStyle = "#ffd24a";
  g.fillText("?", 64, 70);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  boxMaterial = new MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: DoubleSide, toneMapped: false });
  return boxMaterial;
}

function mysteryMark() {
  return new PlaneGeometry(0.75, 0.75).translate(0, 1.05, 0);
}

const POWDER_LEN = 16;

/** Nappe de neige bosselée, plus épaisse au centre, bords fondus dans la piste. */
function buildPowder(width: number, length: number) {
  const g = new PlaneGeometry(width, length, 28, 10);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const fall = Math.sin(Math.PI * (0.5 + z / length)) * Math.min(1, (width / 2 - Math.abs(x)) / 1.5);
    const lump = 0.75 + 0.25 * Math.sin(x * 1.7 + z * 0.9) * Math.cos(z * 1.3 - x * 0.6);
    pos.setY(i, Math.max(0, fall) * 0.75 * lump);
  }
  g.computeVertexNormals();
  return g;
}

/** Bonus traîneau : le traîneau du Père Noël en miniature (1,2 m). */
function sleighIcon() {
  const size = assets.proto("santa-sleigh").size;
  const k = 1.2 / size.z;
  return assets.fitted("santa-sleigh", k, k, k);
}

let groomerCache: ReturnType<typeof assets.fitted> | null = null;

/** Dameuse à l'échelle du jeu : longueur GROOMER_LEN, haut de cabine à GROOMER_ROOF. */
function groomerParts() {
  if (groomerCache) return groomerCache;
  const size = assets.proto("snowcat").size;
  const k = GROOMER_LEN / size.z;
  // Haut de cabine (94 % de la hauteur, gyrophares au-dessus) calé sur le toit praticable,
  // relevé de 40 cm pour que les chenilles ne s'enfoncent pas dans la neige.
  groomerCache = assets.fitted("snowcat", k, (GROOMER_ROOF + 0.1) / (size.y * 0.94), k);
  for (const p of groomerCache) p.geometry.translate(0, 0.4, 0);
  return groomerCache;
}

/** Blocs de glace (bilgehan.korkmaz) debout, sous la texture de glace ambientCG : largeur, hauteur, épaisseur, lacet. */
const ICE_SHAPES: [number, number, number, number][] = [
  [2.1, 2.2, 1.6, 0],
  [1.8, 2.4, 1.4, 0.6],
  [2.2, 2.0, 1.8, -0.4],
];

function iceParts([w, h, depth, yaw]: [number, number, number, number]) {
  const size = assets.proto("ice-block").size;
  return assets.fitted("ice-block", w / size.x, depth / size.y, h / size.z).map((p) => {
    p.geometry.rotateX(-Math.PI / 2);
    p.geometry.computeBoundingBox();
    const bb = p.geometry.boundingBox!;
    p.geometry.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2).rotateY(yaw);
    return { geometry: p.geometry, material: iceMaterial as Material };
  });
}

/** Bonus étoile : pièce étoilée de Quaternius (CC0), dorée et lumineuse comme les flocons. */
function starParts() {
  const size = assets.proto("star-coin").size;
  const k = 1.1 / Math.max(size.x, size.y);
  return assets.fitted("star-coin", k, k, k).map((p) => {
    p.geometry.computeBoundingBox();
    const bb = p.geometry.boundingBox!;
    p.geometry.translate(0, -(bb.max.y + bb.min.y) / 2, 0);
    return { geometry: p.geometry, material: goldMaterial as Material };
  });
}

/** Plaque d'accélération : deux chevrons importés (Dragos Circa) à plat sur la neige, lumineux. */
function chevronParts(glow: Material) {
  const size = assets.proto("chevron").size;
  return assets.fitted("chevron", 2.2 / size.x, 0.08 / size.y, 1 / size.z).map((p) => ({
    geometry: mergeGeometries([p.geometry.clone().translate(0, 0, -0.45), p.geometry.clone().translate(0, 0, 0.7)], false)!,
    material: glow,
  }));
}

/** Banderole à passer en se baissant : portique de départ importé (Zsky), toile au-dessus de BANNER_CLEAR, guirlande devant. */
const BANNER_CLEAR = 1.6;
function bannerParts(width: number) {
  const proto = assets.proto("race-banner");
  const cloth = new Box3();
  for (const p of proto.parts) {
    if ((p.material as MeshStandardMaterial).name !== "Write_BeginFlag") continue;
    p.geometry.computeBoundingBox();
    cloth.union(p.geometry.boundingBox!);
  }
  const ky = BANNER_CLEAR / cloth.min.y;
  // Modèle tourné d'un quart : sa largeur (z) devient la largeur de piste (x).
  const parts = assets.fitted("race-banner", 0.25 / proto.size.x, ky, width / proto.size.z, true).map((p) => {
    if ((p.material as MeshStandardMaterial).name !== "Write_BeginFlag") return p;
    // Toile rouge de Noël : bien visible de loin, il faut se baisser.
    const mat = (p.material as MeshStandardMaterial).clone();
    mat.color.set(0xc8202f);
    return { ...p, material: mat as Material };
  });
  const mid = ((cloth.min.y + cloth.max.y) / 2) * ky;
  const bulbs = Array.from({ length: 13 }, (_, i) => new Vector3(-width / 2 + (i * width) / 12, mid, 0.2));
  return { parts, bulbs };
}

const HAZARD_HEIGHT = 2.2;
const HAZARD_SPEED = 32;

/** Bonus bottes : bottes cartoon importées (vesty), 0,7 m de haut. */
function bootsIcon() {
  const size = assets.proto("boots").size;
  const k = 0.7 / size.y;
  return assets.fitted("boots", k, k, k);
}

/** Tremplin en bois importé (bralunit) : droit pour la rampe de la dameuse, courbé sur h = H·u² pour les kickers. */
function kickerParts(width: number, length: number, height: number, curved = true) {
  const size = assets.proto("kicker").size;
  const parts = assets.fitted("kicker", width / size.x, height / size.y, length / size.z);
  for (const p of parts) {
    p.geometry.translate(0, 0, -length / 2);
    const mat = (p.material as MeshStandardMaterial).clone();
    mat.color.setScalar(1.7);
    p.material = mat;
    if (!curved) continue;
    p.geometry = splitAlongZ(p.geometry.toNonIndexed(), length / 16);
    const pos = p.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = Math.min(1, Math.max(0, -pos.getZ(i) / length));
      pos.setY(i, pos.getY(i) * u);
    }
    p.geometry.computeVertexNormals();
  }
  return parts;
}

/** Découpe les triangles trop longs en z pour qu'une déformation le long de z reste lisse. */
function splitAlongZ(geo: BufferGeometry, maxDz: number) {
  const names = Object.keys(geo.attributes);
  const src = names.map((n) => geo.attributes[n]);
  const P = names.indexOf("position");
  type V = number[][];
  const read = (i: number): V => src.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]));
  const mid = (a: V, b: V): V => a.map((attr, j) => attr.map((v, k) => (v + b[j][k]) / 2));
  const out: V[] = [];
  const stack: V[][] = [];
  for (let i = 0; i < geo.attributes.position.count; i += 3) stack.push([read(i), read(i + 1), read(i + 2)]);
  while (stack.length) {
    const t = stack.pop()!;
    let best = -1;
    let span = maxDz;
    for (let e = 0; e < 3; e++) {
      const dz = Math.abs(t[e][P][2] - t[(e + 1) % 3][P][2]);
      if (dz > span) {
        span = dz;
        best = e;
      }
    }
    if (best < 0) {
      out.push(...t);
      continue;
    }
    const a = t[best], b = t[(best + 1) % 3], c = t[(best + 2) % 3];
    const m = mid(a, b);
    stack.push([a, m, c], [m, b, c]);
  }
  const res = new BufferGeometry();
  names.forEach((n, j) => {
    const size = src[j].itemSize;
    const arr = new Float32Array(out.length * size);
    out.forEach((v, i) => arr.set(v[j], i * size));
    res.setAttribute(n, new BufferAttribute(arr, size));
  });
  return res;
}

/** Bonus aimant : aimant en fer à cheval importé (ArchieCGD), debout, 0,9 m. */
function magnetIcon() {
  const size = assets.proto("magnet").size;
  const k = 0.9 / Math.max(size.x, size.z);
  const parts = assets.fitted("magnet", k, k, k);
  for (const p of parts) {
    p.geometry.rotateX(-Math.PI / 2);
    p.geometry.computeBoundingBox();
    p.geometry.translate(0, -p.geometry.boundingBox!.min.y, 0);
  }
  return parts;
}

/** Bonus ×2 : pièce d'or en relief importée (BillieBones), sans sa gravure, marquée « ×2 » sur les deux faces. */
function doubleIcon() {
  const size = assets.proto("gold-coin").size;
  const k = 1 / Math.max(size.x, size.y);
  const gold = new MeshStandardMaterial({ color: 0xffc43a, metalness: 0.85, roughness: 0.3, emissive: 0xb8770a, emissiveIntensity: 0.45 });
  gold.userData.baseIntensity = 0.45;
  const coin = assets.fitted("gold-coin", k, k, k).map((p) => ({ geometry: p.geometry, material: gold as Material }));
  coin[0].geometry.computeBoundingBox();
  const bb = coin[0].geometry.boundingBox!;
  const face = new CircleGeometry(0.3, 24);
  const back = face.clone().rotateY(Math.PI);
  face.translate(0, (bb.max.y + bb.min.y) / 2, bb.max.z + 0.01);
  back.translate(0, (bb.max.y + bb.min.y) / 2, bb.min.z - 0.01);
  return [...coin, { geometry: face, material: doubleMaterial() }, { geometry: back, material: doubleMaterial() }];
}


export interface Obstacle {
  kind: ObstacleKind;
  type: HitType;
  s: number;
  d: number;
  halfW: number;
  halfL: number;
  height: number;
  chunk: number;
  hit: boolean;
  passed: boolean;
  obj?: Object3D;
  rig?: Rig;
  /** Objet emprunté à un pool, rendu à la libération du tronçon. */
  pooled?: Pooled;
  /** Dameuse garée : rampe et toit praticables. */
  ramp?: Kicker;
  move?: {
    from: number;
    to: number;
    speed: number;
    started: boolean;
    t: number;
    downhill?: number;
    limit?: number;
  };
}

export type PickupKind = "flake" | "present" | "star" | "boost" | "magnet" | "sleigh" | "double" | "boots" | "mystery";

export interface Pickup {
  kind: PickupKind;
  s: number;
  d: number;
  alt: number;
  chunk: number;
  taken: boolean;
  phase: number;
}

interface StaticSpec {
  key: string;
  type: HitType;
  halfW: number;
  halfL: number;
  height: number;
  scale: Vector3;
  yawJitter: number;
}

const SKIER_START = 1.6;
const SKIER_RESERVE = SKIER_START * 1.25;

const tmpM = new Matrix4();
const tmpM2 = new Matrix4();
const tmpM3 = new Matrix4();
const tmpQ = new Quaternion();
const tmpE = new Euler();
const tmpV = new Vector3();
const tmpS = new Vector3();

export class Spawner {
  readonly scatter = new Scatter();
  readonly group = new Group();
  obstacles: Obstacle[] = [];
  /** Nappes de neige d'avalanche en travers de la piste : elles freinent, on peut les sauter. */
  powder: { s0: number; s1: number; side: number; t: number; mesh: Mesh; base: Matrix4 }[] = [];
  private powderPool: Mesh[] = [];
  pickups: Pickup[] = [];
  kickers: (Kicker & { chunk: number })[] = [];
  private nextRow = 95;
  private freeLane = 0;
  private generated = -1;
  private r: Rng;
  private pickupMeshes: Record<PickupKind, InstancedMesh[]>;
  private groomerPool: InstancedMesh[];
  private pools: Record<PoolKind, Pooled[]> = { sled: [], reindeer: [], skier: [], slide: [] };
  private specs: Partial<Record<ObstacleKind, StaticSpec[]>> = {};
  private bannerBulbs: Vector3[] = [];
  relaxed = false;

  constructor(
    private track: Track,
    private def: CourseDef,
  ) {
    this.r = rng(def.seed * 17 + 5);
    this.group.add(this.scatter.group);
    const reg = (n: ProtoName) =>
      this.scatter.register(n, assets.proto(n).parts, true);
    (
      [
        "tree-snow-a",
        "tree-snow-b",
        "tree-snow-c",
        "rocks-large",
        "rocks-medium",
        "snowman-hat",
        "snowman",
        "snow-bunker",
        "log_large",
        "cabin-fence",
        "tree_pineTallD_detailed",
      ] as ProtoName[]
    ).forEach(reg);
    // Glace réelle (ambientCG Ice002) : couleur et relief sur les blocs d'Arctic.
    const ice = assets.textures.ice;
    if (ice && !iceMaterial.map) {
      iceMaterial.map = ice.color;
      iceMaterial.normalMap = ice.normal;
      iceMaterial.normalScale.set(0.8, 0.8);
      iceMaterial.color.setHex(0xd8f0ff);
      iceMaterial.needsUpdate = true;
    }
    ICE_SHAPES.forEach((shape, i) => this.scatter.register(`ice${i}`, iceParts(shape), true));
    const banner = bannerParts(LANE_WIDTH * 3 + 1);
    this.bannerBulbs = banner.bulbs;
    this.scatter.register("banner", banner.parts, true);
    this.scatter.register("banner1", bannerParts(LANE_WIDTH - 0.2).parts, true);
    bulbMaterials.forEach((m, i) =>
      this.scatter.registerGeometry(`bulb${i}`, bulbGeometry, m),
    );
    this.scatter.register("groomer", groomerParts(), true);
    this.scatter.register("groomerRamp", kickerParts(LANE_WIDTH - 0.4, GROOMER_RAMP, GROOMER_ROOF, false), true);
    this.scatter.register("kicker", kickerParts(LANE_WIDTH - 0.3, 7, 1.7), true);
    const hazard = assets.proto("hazard-pole").size;
    const hk = HAZARD_HEIGHT / hazard.y;
    // Réfléchissant comme un vrai délinéateur : visible de loin, de nuit comme par brouillard.
    const hazardParts = assets.fitted("hazard-pole", hk, hk, hk).map((p) => {
      const mat = (p.material as MeshStandardMaterial).clone();
      mat.emissiveMap = mat.map;
      mat.emissive.set(0xffffff);
      mat.emissiveIntensity = 0.55;
      return { ...p, material: mat };
    });
    this.scatter.register("hazard", hazardParts, true);

    const v = (x: number, y = x, z = x) => new Vector3(x, y, z);
    this.specs = {
      tree: [
        {
          key: "tree-snow-a",
          type: "block",
          halfW: 0.95,
          halfL: 0.8,
          height: 4,
          scale: v(2.3),
          yawJitter: Math.PI,
        },
        {
          key: "tree-snow-b",
          type: "block",
          halfW: 0.95,
          halfL: 0.8,
          height: 4,
          scale: v(2.2),
          yawJitter: Math.PI,
        },
        {
          key: "tree_pineTallD_detailed",
          type: "block",
          halfW: 0.9,
          halfL: 0.8,
          height: 6,
          scale: v(3.8),
          yawJitter: Math.PI,
        },
      ],
      rock: [
        {
          key: "rocks-large",
          type: "block",
          halfW: 1.15,
          halfL: 1.0,
          height: 1.45,
          scale: v(0.85, 0.9, 0.8),
          yawJitter: 0.4,
        },
        {
          key: "rocks-medium",
          type: "block",
          halfW: 1.1,
          halfL: 0.9,
          height: 1.25,
          scale: v(1.3, 1.45, 1.2),
          yawJitter: 0.4,
        },
      ],
      snowman: [
        {
          key: "snowman-hat",
          type: "block",
          halfW: 0.85,
          halfL: 0.6,
          height: 2.6,
          scale: v(1.9),
          yawJitter: 0.3,
        },
        {
          key: "snowman",
          type: "block",
          halfW: 0.85,
          halfL: 0.6,
          height: 2.0,
          scale: v(1.9),
          yawJitter: 0.3,
        },
      ],
      ice: [0, 1, 2].map((i) => ({
        key: `ice${i}`,
        type: "block" as const,
        halfW: 1.0,
        halfL: 0.9,
        height: 2.2,
        scale: v(1.05, 1, 1),
        yawJitter: Math.PI,
      })),
      bunker: [
        {
          key: "snow-bunker",
          type: "low",
          halfW: 1.4,
          halfL: 0.7,
          height: 0.65,
          scale: v(1.45, 1.6, 1.2),
          yawJitter: 0.1,
        },
      ],
      log: [
        {
          key: "log_large",
          type: "low",
          halfW: 1.4,
          halfL: 0.45,
          height: 0.75,
          scale: v(2.9, 1.7, 1.5),
          yawJitter: 0,
        },
      ],
      fence: [
        {
          key: "cabin-fence",
          type: "low",
          halfW: 1.4,
          halfL: 0.25,
          height: 0.85,
          scale: v(2.65, 2.1, 2),
          yawJitter: 0,
        },
      ],
    };

    const flake = assets
      .proto("snowflake-a")
      .parts.map((p) => ({ geometry: p.geometry, material: goldMaterial }));
    const present = assets.proto("present-a-cube").parts;
    const star = starParts();
    const boostMat = new MeshStandardMaterial({
      color: 0x0b2a3a,
      emissive: 0x33d6ff,
      emissiveIntensity: 1.6,
      roughness: 0.4,
    });
    boostMat.userData.baseIntensity = 1.6;
    const boost = chevronParts(boostMat);
    const mk = (
      parts: { geometry: Mesh["geometry"]; material: Mesh["material"] }[],
      cap: number,
    ) =>
      parts.map((p) => {
        const m = new InstancedMesh(p.geometry, p.material, cap);
        m.instanceMatrix.setUsage(DynamicDrawUsage);
        m.frustumCulled = false;
        m.castShadow = false;
        m.count = 0;
        this.group.add(m);
        return m;
      });
    const powderGeo = buildPowder(this.def.pisteHalf * 2 + 4, POWDER_LEN);
    // Poudreuse d'avalanche : neige ambientCG Snow007A, répétée environ tous les 3 m.
    const powderTex = assets.textures.powder;
    const tile = (t: Texture) => {
      const c = t.clone();
      c.repeat.set((this.def.pisteHalf * 2 + 4) / 3, POWDER_LEN / 3);
      c.needsUpdate = true;
      return c;
    };
    const powderMat = new MeshStandardMaterial({
      color: 0xf2f6ff,
      roughness: 0.9,
      metalness: 0,
      map: powderTex ? tile(powderTex.color) : null,
      normalMap: powderTex ? tile(powderTex.normal) : null,
    });
    for (let i = 0; i < 2; i++) {
      const m = new Mesh(powderGeo, powderMat);
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.receiveShadow = true;
      this.powderPool.push(m);
      this.group.add(m);
    }
    this.pickupMeshes = {
      flake: mk(flake, 260),
      present: mk(present, 24),
      star: mk(star, 8),
      boost: mk(boost, 12),
      magnet: mk(magnetIcon(), 6),
      sleigh: mk(sleighIcon(), 4),
      double: mk(doubleIcon(), 6),
      boots: mk(bootsIcon(), 6),
      mystery: mk([...assets.mystery(), { geometry: mysteryMark(), material: mysteryMaterial() }], 4),
    };
    this.groomerPool = groomerParts().map((p) => {
      const m = new InstancedMesh(p.geometry, p.material, 6);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.group.add(m);
      return m;
    });
    this.buildPools();
  }

  get boostMaterial() {
    return this.pickupMeshes.boost[0].material as MeshStandardMaterial;
  }

  private expectedSpeed(s: number) {
    const p = courseProgress(this.def, s);
    return (
      lerp(this.def.speed[0], this.def.speed[1], p) * (this.relaxed ? 0.8 : 1)
    );
  }

  build(chunk: number) {
    while (this.generated < chunk) {
      this.generated++;
      this.generateChunk(this.generated);
    }
  }

  private generateChunk(chunk: number) {
    const s1 = (chunk + 1) * CHUNK_LENGTH;
    const end = this.def.length - 45;
    while (this.nextRow < s1 && this.nextRow < end) {
      const s = this.nextRow;
      const p = courseProgress(this.def, s);
      this.row(chunk, s, p);
      const gap =
        lerp(this.def.gap[0], this.def.gap[1], p) * (this.relaxed ? 1.35 : 1);
      this.nextRow += gap * this.r.range(0.85, 1.2);
    }
  }

  private pickKind(p: number): ObstacleKind {
    const entries = Object.entries(this.def.obstacles) as [
      ObstacleKind,
      number,
    ][];
    const allowed = entries.filter(([k]) => {
      if (k === "banner") return p > 0.1;
      if (k === "sled" || k === "reindeer" || k === "skier") return p > 0.2;
      return true;
    });
    const total = allowed.reduce((a, [, w]) => a + w, 0);
    let x = this.r.next() * total;
    for (const [k, w] of allowed) {
      x -= w;
      if (x <= 0) return k;
    }
    return allowed[0][0];
  }

  private nextFree() {
    const options = [-1, 0, 1].filter((l) => Math.abs(l - this.freeLane) <= 1);
    this.freeLane = this.r.pick(options);
    return this.freeLane;
  }

  private row(chunk: number, s: number, p: number) {
    const r = this.r;
    if (p > 0.08 && r.chance(this.def.ramps)) {
      const lane = this.nextFree();
      this.addKicker(chunk, s, lane);
      for (const l of [-1, 0, 1])
        if (l !== lane && r.chance(0.35 + p * 0.3))
          this.addStatic(chunk, s + 3, l, r.chance(0.5) ? "tree" : "rock");
      return;
    }
    if (p > 0.12 && r.chance(0.04 + this.def.difficulty * 0.025)) {
      this.addGroomer(chunk, s, p);
      return;
    }
    const kind = this.pickKind(p);
    if ((kind === "sled" || kind === "reindeer") && this.addCrossing(chunk, s, kind)) {
      this.flakeLine(chunk, s - 14, this.freeLane, 4);
      return;
    }
    const skierLane = r.pick([-1, 0, 1].filter((l) => l !== this.freeLane));
    if (kind === "skier" && this.addSkier(chunk, s, skierLane)) {
      this.flakeLine(chunk, s + 6, this.freeLane, 5);
      this.nextRow += SKIER_RESERVE * this.expectedSpeed(s);
      return;
    }
    const spec = this.specs[kind]?.[0];
    if (kind === "banner" || (spec && spec.type === "low")) {
      this.addHazardPoles(chunk, s);
      if (r.chance(0.4 + p * 0.2)) {
        if (kind === "banner") this.addBanner(chunk, s, null);
        else for (const l of [-1, 0, 1]) this.addStatic(chunk, s, l, kind);
        if (kind === "banner") this.flakeLine(chunk, s - 6, this.freeLane, 5);
        else this.flakeArc(chunk, s, this.freeLane);
      } else {
        const free = this.nextFree();
        for (const l of [-1, 0, 1])
          if (l !== free)
            kind === "banner"
              ? this.addBanner(chunk, s, l)
              : this.addStatic(chunk, s, l, kind);
        this.flakeLine(chunk, s - 6, free, 5);
      }
      this.bonus(chunk, s, p);
      return;
    }
    const free = this.nextFree();
    const two = r.chance(0.25 + p * 0.5);
    const blocked = [-1, 0, 1].filter((l) => l !== free);
    const lanes = two ? blocked : [r.pick(blocked)];
    for (const l of lanes)
      this.addStatic(chunk, s + r.range(-1.5, 1.5), l, this.specs[kind] ? kind : "tree");
    this.flakeLine(chunk, s + 4, free, r.int(4, 7));
    this.bonus(chunk, s, p);
  }

  private bonus(chunk: number, s: number, p: number) {
    const r = this.r;
    const lane = this.freeLane;
    if (r.chance(0.07))
      this.pickups.push({
        kind: "star",
        s: s + 12,
        d: lane * LANE_WIDTH,
        alt: 1.3,
        chunk,
        taken: false,
        phase: r.next() * 6,
      });
    else if (r.chance(0.09 + p * 0.05))
      this.pickups.push({
        kind: "boost",
        s: s + 12,
        d: lane * LANE_WIDTH,
        alt: 0,
        chunk,
        taken: false,
        phase: 0,
      });
    else if (r.chance(0.05))
      this.pickups.push({ kind: "magnet", s: s + 12, d: lane * LANE_WIDTH, alt: 1.2, chunk, taken: false, phase: r.next() * 6 });
    else if (p > 0.15 && r.chance(0.035))
      this.pickups.push({ kind: "sleigh", s: s + 12, d: lane * LANE_WIDTH, alt: 1.1, chunk, taken: false, phase: r.next() * 6 });
    else if (r.chance(0.04))
      this.pickups.push({ kind: "boots", s: s + 12, d: lane * LANE_WIDTH, alt: 1.0, chunk, taken: false, phase: r.next() * 6 });
    else if (p > 0.25 && r.chance(0.02))
      this.pickups.push({ kind: "mystery", s: s + 13, d: lane * LANE_WIDTH, alt: 1.2, chunk, taken: false, phase: r.next() * 6 });
    else if (r.chance(0.045))
      this.pickups.push({ kind: "double", s: s + 12, d: lane * LANE_WIDTH, alt: 1.3, chunk, taken: false, phase: r.next() * 6 });
    else if (r.chance(0.08))
      this.pickups.push({
        kind: "present",
        s: s + 13,
        d: lane * LANE_WIDTH,
        alt: 1.1,
        chunk,
        taken: false,
        phase: r.next() * 6,
      });
  }

  /** Dameuse garée (rampe + toit) ou qui descend lentement dans un couloir bloqué. */
  private addGroomer(chunk: number, s: number, p: number) {
    const r = this.r;
    const free = this.nextFree();
    const lane = r.pick([-1, 0, 1].filter((l) => l !== free));
    const d = lane * LANE_WIDTH;
    if (r.chance(0.35 + p * 0.25)) {
      const v = this.expectedSpeed(s);
      this.obstacles.push({
        kind: "groomer",
        type: "block",
        s,
        d,
        halfW: 1.35,
        halfL: GROOMER_LEN / 2,
        height: GROOMER_ROOF,
        chunk,
        hit: false,
        passed: false,
        move: { from: 0, to: 0, speed: 0, started: false, t: 0, downhill: v * 0.45, limit: s + SKIER_RESERVE * v },
      });
      this.flakeLine(chunk, s - 8, free, 5);
      this.nextRow += SKIER_RESERVE * v;
      return;
    }
    const s0 = s;
    const back = s0 + GROOMER_RAMP;
    const body = back + GROOMER_LEN / 2;
    const bodyM = this.chordMatrix(back, back + GROOMER_LEN, d, GROOMER_LEN, "center");
    const rampM = this.chordMatrix(s0, back, d, GROOMER_RAMP, "start");
    this.scatter.add(chunk, "groomer", bodyM);
    this.scatter.add(chunk, "groomerRamp", rampM);
    const ramp = makeFrame(rampM, (LANE_WIDTH - 0.4) / 2 + 0.1, (lz) =>
      lz > 0.05 || lz < -GROOMER_RAMP ? null : GROOMER_ROOF * Math.min(1, Math.max(0, -lz / GROOMER_RAMP)),
    );
    const roof: RampFrame = makeFrame(bodyM, 1.2, (lz) => (Math.abs(lz) > (GROOMER_LEN - 0.2) / 2 ? null : GROOMER_ROOF));
    const kicker = { s: s0, lane, length: GROOMER_RAMP, height: GROOMER_ROOF, flat: GROOMER_LEN, chunk, ramp, roof };
    this.kickers.push(kicker);
    this.obstacles.push({
      kind: "groomer",
      type: "block",
      s: body,
      d,
      halfW: 1.35,
      halfL: GROOMER_LEN / 2,
      height: GROOMER_ROOF,
      chunk,
      hit: false,
      passed: false,
      ramp: kicker,
    });
    for (let i = 0; i < 4; i++) {
      const fs = back + 0.8 + i * 1.8;
      const base = this.track.height(fs, d);
      const top = surfaceY(roof, this.track.cx(fs) + d, -fs, base + GROOMER_ROOF)?.y ?? base + GROOMER_ROOF;
      this.pickups.push({ kind: "flake", s: fs, d, alt: top - base + 0.9, chunk, taken: false, phase: i * 0.4 });
    }
    const other = [-1, 0, 1].find((l) => l !== free && l !== lane);
    if (other !== undefined && r.chance(0.5)) this.addStatic(chunk, body, other, "rock");
    this.nextRow += GROOMER_RAMP + GROOMER_LEN;
  }

  /** Ligne de flocons en altitude pour le traîneau volant, en zigzag entre les couloirs. */
  airFlakes(from: number, to: number, alt: number) {
    let lane = 0;
    for (let s = from; s < to; s += 3) {
      if (Math.floor(s / 24) % 2 === 0) lane = Math.max(-1, Math.min(1, lane + (this.r.chance(0.5) ? 1 : -1)));
      this.pickups.push({ kind: "flake", s, d: lane * LANE_WIDTH, alt, chunk: Math.floor(s / CHUNK_LENGTH), taken: false, phase: s * 0.1 });
    }
  }

  /** Couloir sans obstacle plein autour de s (pour la lettre du jour). */
  letterSpot(from: number, maxS: number): { s: number; lane: number } | null {
    for (let s = from; s < Math.min(from + 80, maxS); s += 6) {
      const lanes = this.r.chance(0.5) ? [0, -1, 1] : [1, 0, -1];
      for (const lane of lanes) {
        const d = lane * LANE_WIDTH;
        const blocked =
          this.obstacles.some((o) => o.type !== "high" && Math.abs(o.s - s) < o.halfL + 8 && Math.abs(o.d - d) < o.halfW + 1.2) ||
          this.kickers.some((k) => k.lane === lane && s > k.s - 6 && s < k.s + k.length + (k.flat ?? 0) + 25);
        if (!blocked) return { s, lane };
      }
    }
    return null;
  }

  private flakeLine(chunk: number, s: number, lane: number, n: number) {
    for (let i = 0; i < n; i++) {
      this.pickups.push({
        kind: "flake",
        s: s + i * 2.6,
        d: lane * LANE_WIDTH,
        alt: 1.0,
        chunk,
        taken: false,
        phase: i * 0.4,
      });
    }
  }

  /** Flocons sur la trajectoire d'un saut manuel (descente plus rapide), apex au-dessus de l'obstacle. */
  private flakeArc(chunk: number, s: number, lane: number) {
    const v = this.expectedSpeed(s);
    const up = JUMP_V / GRAVITY;
    const peak = (JUMP_V * JUMP_V) / (2 * GRAVITY);
    const down = Math.sqrt((2 * peak) / (GRAVITY * FALL_BOOST));
    for (let i = 0; i <= 6; i++) {
      const t = (i / 6) * (up + down) - up;
      const h = t < 0 ? peak - 0.5 * GRAVITY * t * t : peak - 0.5 * GRAVITY * FALL_BOOST * t * t;
      this.pickups.push({
        kind: "flake",
        s: s + v * t,
        d: lane * LANE_WIDTH,
        alt: 0.9 + h,
        chunk,
        taken: false,
        phase: i * 0.4,
      });
    }
  }

  private place(
    key: string,
    s: number,
    d: number,
    yaw: number,
    scale: Vector3,
    chunk: number,
    sink = 0.05,
  ) {
    const p = this.track.toWorld(s, d, tmpV);
    p.y -= sink;
    const slope = Math.atan(
      (this.track.base(s + 1) - this.track.base(s - 1)) / 2,
    );
    tmpQ.setFromEuler(tmpE.set(slope, yaw, 0, "YXZ"));
    tmpM.compose(p, tmpQ, scale);
    this.scatter.add(chunk, key, tmpM);
    return tmpM;
  }

  private yawAt(s: number) {
    return -Math.atan(this.track.dcx(s));
  }
  /**
   * Pose une pièce rigide sur la corde du terrain entre sA (amont, z local 0) et sB (aval, z local -length) :
   * ses deux bouts touchent la neige même si la piste ondule ou tourne entre les deux.
   */
  private chordMatrix(sA: number, sB: number, d: number, length: number, origin: "start" | "center", sink = 0.02) {
    const a = this.track.toWorld(sA, d, new Vector3());
    const b = this.track.toWorld(sB, d, new Vector3());
    const z = a.clone().sub(b).divideScalar(length);
    const y = new Vector3(0, 1, 0);
    const x = new Vector3(z.z, 0, -z.x).normalize();
    const o = origin === "start" ? a : a.add(b).multiplyScalar(0.5);
    o.y -= sink;
    return new Matrix4().makeBasis(x, y, z).setPosition(o);
  }


  private addStatic(
    chunk: number,
    s: number,
    lane: number,
    kind: ObstacleKind,
  ) {
    const list = this.specs[kind] ?? this.specs.tree!;
    const spec = this.r.pick(list);
    const d =
      lane * LANE_WIDTH +
      (spec.type === "block" ? this.r.range(-0.25, 0.25) : 0);
    this.place(
      spec.key,
      s,
      d,
      this.yawAt(s) + this.r.range(-spec.yawJitter, spec.yawJitter),
      spec.scale,
      chunk,
    );
    this.obstacles.push({
      kind,
      type: spec.type,
      s,
      d,
      halfW: spec.halfW,
      halfL: spec.halfL,
      height: spec.height,
      chunk,
      hit: false,
      passed: false,
    });
  }

  /** Délinéateurs en bord de piste avant un obstacle bas ou une banderole, quand la vitesse ne laisse plus le temps de le voir. */
  private addHazardPoles(chunk: number, s: number) {
    const v = this.expectedSpeed(s);
    if (v < HAZARD_SPEED) return;
    const edge = (LANE_WIDTH * 1.5 + this.def.pisteHalf) / 2;
    for (const lead of [1.8, 1])
      for (const side of [-1, 1]) this.place("hazard", s - v * lead, side * edge, this.yawAt(s), new Vector3(1, 1, 1), chunk);
  }

  private addBanner(chunk: number, s: number, lane: number | null) {
    const d = lane === null ? 0 : lane * LANE_WIDTH;
    const m = this.place(
      lane === null ? "banner" : "banner1",
      s,
      d,
      this.yawAt(s),
      new Vector3(1, 1, 1),
      chunk,
    ).clone();
    if (lane === null) {
      this.bannerBulbs.forEach((b, i) => {
        const wp = b.clone().applyMatrix4(m);
        this.scatter.add(
          chunk,
          `bulb${i % 5}`,
          new Matrix4().makeTranslation(wp.x, wp.y, wp.z),
        );
      });
    }
    this.obstacles.push({
      kind: "banner",
      type: "high",
      s,
      d,
      halfW: lane === null ? LANE_WIDTH * 1.6 : LANE_WIDTH / 2 - 0.1,
      halfL: 0.25,
      height: 1.55,
      chunk,
      hit: false,
      passed: false,
    });
  }

  private addKicker(chunk: number, s: number, lane: number) {
    const L = 7;
    const H = 1.7;
    const d = lane * LANE_WIDTH;
    const m = this.chordMatrix(s, s + L, d, L, "start");
    this.scatter.add(chunk, "kicker", m);
    const ramp = makeFrame(m, (LANE_WIDTH - 0.3) / 2 + 0.1, (lz) => {
      if (lz > 0.05 || lz < -L) return null;
      const u = Math.min(1, Math.max(0, -lz / L));
      return H * u * u;
    });
    const kicker = { s, lane, length: L, height: H, chunk, ramp };
    this.kickers.push(kicker);
    // Flocons sur la vraie trajectoire : départ du rebord, terrain réel sous la parabole.
    const v = this.expectedSpeed(s);
    const sL = s + L;
    const lipY = this.track.height(sL, d) + H;
    const vy0 = ((this.track.height(sL, d) - this.track.height(sL - 0.5, d)) / 0.5) * v + kickerLaunchV(kicker, v);
    const T = kickerFlightTime(kicker, v);
    for (let i = 1; i <= 6; i++) {
      const t = (i / 7) * T;
      const y = lipY + vy0 * t - 0.5 * GRAVITY * t * t;
      const sp = sL + v * t;
      const alt = Math.min(4, Math.max(0, y - this.track.height(sp, d))) + 0.9;
      this.pickups.push({ kind: i === 3 ? "present" : "flake", s: sp, d, alt, chunk, taken: false, phase: i });
    }
  }


  /** Objets mobiles créés au chargement de la piste, jamais pendant la descente. */
  private buildPools() {
    const protoGroup = (items: [ProtoName, number, number, number, number, number][]) => {
      const g = new Group();
      for (const [name, x, y, z, scale, rotY] of items)
        for (const p of assets.proto(name).parts) {
          const m = new Mesh(p.geometry, p.material);
          m.castShadow = true;
          m.position.set(x, y, z);
          m.scale.setScalar(scale);
          m.rotation.y = rotY;
          g.add(m);
        }
      return g;
    };
    const keep = (kind: PoolKind, obj: Object3D, rig?: Rig) => {
      obj.visible = false;
      curveTree(obj);
      this.group.add(obj);
      this.pools[kind].push({ obj, rig, busy: false });
    };
    for (let i = 0; i < POOL_SIZE.sled; i++)
      keep("sled", protoGroup([
        ["sled-long", 0, 0, 0, 2.2, Math.PI / 2],
        ["present-a-cube", -0.3, 0.75, 0, 1.1, 0],
        ["present-b-round", 0.6, 0.75, 0.1, 1, 0],
        ["reindeer", 2.4, 0, 0, 1.9, Math.PI / 2],
      ]));
    for (let i = 0; i < POOL_SIZE.reindeer; i++) keep("reindeer", protoGroup([["reindeer", 0, 0, 0, 2.2, Math.PI / 2]]));
    const looks = [
      ["character-male-b", "ski", 0x1d5fd1],
      ["character-female-b", "board", 0x2e7d32],
      ["character-male-b", "board", 0x6a1b9a],
      ["character-female-b", "ski", 0xe0a800],
    ] as const;
    for (let i = 0; i < POOL_SIZE.skier; i++) {
      const [name, discipline, beanie] = looks[i % looks.length];
      const rig = new Rig(name, discipline, beanie);
      rig.play("idle");
      keep("skier", rig.root, rig);
    }
    for (let i = 0; i < POOL_SIZE.slide; i++)
      keep("slide", protoGroup([
        ["snow-pile", 0, 0, 0, 3.1, this.r.range(0, 6)],
        ["snow-pile", this.r.range(-1.1, -0.6), 0, this.r.range(-0.8, 0.8), 2.2, this.r.range(0, 6)],
        ["snow-pile", this.r.range(0.6, 1.1), 0, this.r.range(-0.8, 0.8), 2, this.r.range(0, 6)],
        ["snow-pile", 0, 0.5, this.r.range(-0.3, 0.3), 1.6, this.r.range(0, 6)],
        ["rocks-small", this.r.range(-0.6, 0.6), 0.3, this.r.range(-0.4, 0.4), 1.5, this.r.range(0, 6)],
      ]));
  }

  private acquire(kind: PoolKind) {
    const item = this.pools[kind].find((p) => !p.busy);
    if (!item) return null;
    item.busy = true;
    item.obj.visible = true;
    return item;
  }

  private free(kind: PoolKind) {
    return this.pools[kind].filter((p) => !p.busy).length;
  }

  private addCrossing(chunk: number, s: number, kind: "sled" | "reindeer") {
    const pooled = this.acquire(kind);
    if (!pooled) return false;
    const obj = pooled.obj;
    const dir = this.r.chance(0.5) ? 1 : -1;
    obj.scale.x = dir;
    const ph = this.def.pisteHalf;
    this.obstacles.push({
      kind,
      type: "block",
      s,
      d: -dir * (ph + 4),
      halfW: kind === "sled" ? 2.2 : 1.1,
      halfL: 0.8,
      height: 1.6,
      chunk,
      hit: false,
      passed: false,
      obj,
      pooled,
      move: {
        from: -dir * (ph + 4),
        to: dir * (ph + 6),
        speed: kind === "sled" ? 7 : 9,
        started: false,
        t: 0,
      },
    });
    return true;
  }

  private addSkier(chunk: number, s: number, lane: number) {
    const pooled = this.acquire("skier");
    if (!pooled) return false;
    this.obstacles.push({
      kind: "skier",
      type: "block",
      s,
      d: lane * LANE_WIDTH,
      halfW: 0.8,
      halfL: 0.7,
      height: 1.6,
      chunk,
      hit: false,
      passed: false,
      rig: pooled.rig,
      obj: pooled.obj,
      pooled,
      move: {
        from: 0,
        to: 0,
        speed: 0,
        started: false,
        t: 0,
        downhill: this.expectedSpeed(s) * 0.55,
        limit: s + SKIER_RESERVE * this.expectedSpeed(s),
      },
    });
    return true;
  }

  addLandslide(s: number, side: 1 | -1, free: number) {
    if (
      this.obstacles.some((o) => Math.abs(o.s - s) < 12) ||
      this.kickers.some((k) => s > k.s - 6 && s < k.s + 20)
    )
      return false;
    if (this.free("slide") < 2) return false;
    const chunk = Math.floor(s / CHUNK_LENGTH);
    const ph = this.def.pisteHalf;
    const mesh = this.powderPool.find((m) => !this.powder.some((p) => p.mesh === m));
    if (mesh) {
      const s0 = s - POWDER_LEN / 2;
      const base = this.chordMatrix(s0, s0 + POWDER_LEN, 0, POWDER_LEN, "center", 0.05);
      this.powder.push({ s0, s1: s0 + POWDER_LEN, side, t: 0, mesh, base });
      mesh.visible = true;
    }
    for (const lane of [-1, 0, 1]) {
      if (lane === free) continue;
      const pooled = this.acquire("slide")!;
      const obj = pooled.obj;
      obj.visible = true;
      // Départ haut sur le versant : on voit la coulée dévaler avant qu'elle n'atteigne la piste.
      const from = side * (ph + 30 + Math.abs(lane - side) * 3);
      this.obstacles.push({
        kind: "slide",
        type: "low",
        s: s + this.r.range(-1, 1),
        d: from,
        halfW: 1.35,
        halfL: 0.9,
        height: 0.85,
        chunk,
        hit: false,
        passed: false,
        obj,
        pooled,
        move: {
          from,
          to: lane * LANE_WIDTH + this.r.range(-0.2, 0.2),
          speed: 24 + this.r.range(-2, 2),
          started: true,
          t: 0,
        },
      });
    }
    return true;
  }

  release(chunk: number) {
    this.scatter.removeChunk(chunk);
    this.obstacles = this.obstacles.filter((o) => {
      if (o.chunk !== chunk) return true;
      this.giveBack(o);
      return false;
    });
    this.pickups = this.pickups.filter((p) => p.chunk !== chunk);
    this.kickers = this.kickers.filter((k) => k.chunk !== chunk);
  }

  commit() {
    this.scatter.commit();
  }

  update(
    dt: number,
    time: number,
    ps: number,
    pSpeed: number,
    view: number,
    reducedMotion: boolean,
  ) {
    this.updatePowder(dt, ps);
    let g = 0;
    for (const o of this.obstacles) {
      if (o.kind !== "groomer" || !o.move) continue;
      const m = o.move;
      if (o.s - ps < Math.max(pSpeed, 15) * SKIER_START) m.started = true;
      if (m.started && !o.hit) o.s = Math.min(o.s + (m.downhill ?? 0) * dt, m.limit ?? Infinity);
      if (g >= this.groomerPool[0].instanceMatrix.count || o.s > ps + view || o.s < ps - 20) continue;
      const pos = this.track.toWorld(o.s, o.d, tmpV);
      tmpQ.setFromEuler(tmpE.set(Math.atan((this.track.base(o.s + 1) - this.track.base(o.s - 1)) / 2), this.yawAt(o.s), 0, "YXZ"));
      tmpM.compose(pos, tmpQ, tmpS.setScalar(1));
      for (const mesh of this.groomerPool) mesh.setMatrixAt(g, tmpM);
      g++;
    }
    for (const mesh of this.groomerPool) {
      mesh.count = g;
      mesh.instanceMatrix.needsUpdate = true;
    }

    for (const o of this.obstacles) {
      if (!o.move || !o.obj) continue;
      const m = o.move;
      if (o.kind === "skier") {
        if (o.s - ps < Math.max(pSpeed, 15) * SKIER_START) m.started = true;
        if (m.started && !o.hit)
          o.s = Math.min(o.s + (m.downhill ?? 0) * dt, m.limit ?? Infinity);
        o.rig?.update(
          dt,
          {
            lean: Math.sin(time * 1.4 + o.s) * 0.5,
            tuck: 0.3,
            crouch: 0,
            air: false,
            speed: 0.5,
            spin: 0,
          },
          reducedMotion,
        );
        const p = this.track.toWorld(
          o.s,
          o.d + Math.sin(time * 1.4 + o.s) * 0.35,
          tmpV,
        );
        o.obj.position.copy(p);
        o.obj.rotation.set(
          Math.atan(this.track.base(o.s + 1) - this.track.base(o.s)),
          this.yawAt(o.s),
          0,
          "YXZ",
        );
        continue;
      }
      const dist = o.s - ps;
      if (!m.started && dist < Math.max(pSpeed, 15) * 2.6) m.started = true;
      const moving = m.started && o.d !== m.to;
      if (moving && !o.hit) {
        const dir = Math.sign(m.to - m.from);
        o.d += dir * m.speed * dt;
        if ((dir > 0 && o.d > m.to) || (dir < 0 && o.d < m.to)) o.d = m.to;
      }
      const p = this.track.toWorld(o.s, o.d, tmpV);
      o.obj.position.copy(p);
      o.obj.rotation.y = this.yawAt(o.s);
      if (o.kind === "slide") {
        o.obj.rotation.z =
          moving && !reducedMotion ? Math.sin(o.d * 1.3) * 0.25 : 0;
        o.obj.position.y -= 0.1;
      } else if (!reducedMotion && moving)
        o.obj.position.y += Math.abs(Math.sin(time * 10)) * 0.08;
    }

    const counts: Record<PickupKind, number> = {
      flake: 0,
      present: 0,
      star: 0,
      boost: 0,
      magnet: 0,
      sleigh: 0,
      double: 0,
      boots: 0,
      mystery: 0,
    };
    for (const p of this.pickups) {
      if (p.taken || p.s < ps - 4 || p.s > ps + view) continue;
      const meshes = this.pickupMeshes[p.kind];
      const i = counts[p.kind];
      if (i >= meshes[0].instanceMatrix.count) continue;
      const pos = this.track.toWorld(p.s, p.d, tmpV);
      const bob = reducedMotion ? 0 : Math.sin(time * 3 + p.phase) * 0.12;
      pos.y += p.alt + (p.kind === "boost" ? 0.02 : bob);
      const spin =
        p.kind === "boost"
          ? this.yawAt(p.s)
          : (reducedMotion ? 0.6 : time * 2.4) + p.phase;
      const scale =
        p.kind === "flake"
          ? 2.2
          : p.kind === "present"
            ? 1.7
            : p.kind === "star"
              ? 1.4
              : p.kind === "boost"
                ? 1.1
                : 1.5;
      if (p.kind === "flake") pos.y -= 0.42;
      if (p.kind === "present") pos.y -= 0.5;
      tmpQ.setFromEuler(tmpE.set(0, spin, 0));
      tmpM.compose(pos, tmpQ, tmpS.setScalar(scale));
      for (const m of meshes) m.setMatrixAt(i, tmpM);
      counts[p.kind]++;
    }
    for (const k of Object.keys(counts) as PickupKind[]) {
      for (const m of this.pickupMeshes[k]) {
        m.count = counts[k];
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /** La nappe s'étale depuis le versant à la vitesse de la coulée, puis disparaît derrière le joueur. */
  private updatePowder(dt: number, ps: number) {
    const half = this.def.pisteHalf + 2;
    this.powder = this.powder.filter((p) => {
      if (p.s1 < ps - 30) {
        p.mesh.visible = false;
        return false;
      }
      p.t += dt;
      const grow = Math.min(1, Math.max(0.02, (p.t - 0.6) / 1.4));
      const edge = p.side * half;
      tmpM.makeTranslation(edge, 0, 0).multiply(tmpM2.makeScale(grow, 1, 1)).multiply(tmpM3.makeTranslation(-edge, 0, 0));
      p.mesh.matrix.copy(p.base).multiply(tmpM);
      p.mesh.matrixWorldNeedsUpdate = true;
      return true;
    });
  }

  /** Nappe sous le joueur (s, d), une fois étalée jusqu'à lui. */
  powderAt(s: number, d: number) {
    const half = this.def.pisteHalf + 2;
    for (const p of this.powder) {
      if (s < p.s0 || s > p.s1) continue;
      const grow = Math.min(1, Math.max(0, (p.t - 0.6) / 1.4));
      const reach = p.side * half - p.side * grow * half * 2;
      if (p.side > 0 ? d >= reach : d <= reach) return p;
    }
    return null;
  }

  private giveBack(o: Obstacle) {
    if (!o.pooled) return;
    o.pooled.busy = false;
    o.pooled.obj.visible = false;
    o.pooled.obj.rotation.set(0, 0, 0);
  }

  dispose() {
    for (const list of Object.values(this.pools)) for (const p of list) p.rig?.dispose();
    this.obstacles = [];
    this.pickups = [];
    this.kickers = [];
    this.powder = [];
    this.scatter.clear();
    this.group.clear();
  }
}
