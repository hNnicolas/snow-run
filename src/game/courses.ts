import type { AmbianceId } from "../world/ambiances";

export type Difficulty = 1 | 2 | 3 | 4;
export const PISTE_COLOR: Record<Difficulty, number> = { 1: 0x1f9d55, 2: 0x1d5fd1, 3: 0xd8262f, 4: 0x16171b };

export type CourseId = "village" | "forest" | "arctic" | "couloir" | "endless" | "japan";

export type ObstacleKind =
  | "tree"
  | "rock"
  | "snowman"
  | "ice"
  | "bunker"
  | "log"
  | "fence"
  | "banner"
  | "sled"
  | "reindeer"
  | "skier"
  | "slide"
  | "groomer";

export interface CourseDef {
  id: CourseId;
  difficulty: Difficulty;
  ambiance: AmbianceId;
  length: number;
  speed: [number, number];
  grade: number;
  curve: { a1: number; w1: number; a2: number; w2: number };
  rolls: { a: number; w: number };
  /** Fork sections: marked piste on lanes -1/0, ungroomed off-piste corridor on lane 1. First at `start`, then every `every` m. */
  offPiste?: { start: number; every: number; length: number };
  pisteHalf: number;
  seed: number;
  gap: [number, number];
  obstacles: Partial<Record<ObstacleKind, number>>;
  ramps: number;
  scenery: {
    forest: number;
    chalets: number;
    lift: boolean;
    lanterns: boolean;
    bridges: number;
    tunnels: number;
    decor: number;
    rocks: number;
  };
  weather: { snow: [number, number]; wind: number; fog: [number, number] };
  wobble: number;
  avalanche: number;
  endless?: boolean;
  /** Light runs from day to night along the course. */
  dusk?: boolean;
}

export const COURSES: Record<CourseId, CourseDef> = {
  village: {
    id: "village",
    difficulty: 1,
    ambiance: "sunset",
    length: 1900,
    speed: [15, 24],
    grade: 0.16,
    curve: { a1: 14, w1: 1 / 420, a2: 5, w2: 1 / 170 },
    rolls: { a: 2.2, w: 1 / 95 },
    pisteHalf: 9.5,
    seed: 1225,
    gap: [36, 24],
    obstacles: {
      tree: 2,
      snowman: 3,
      bunker: 3,
      fence: 2,
      banner: 2,
      sled: 1.5,
      skier: 1,
      rock: 1,
    },
    ramps: 0.1,
    scenery: {
      forest: 0.55,
      chalets: 0.85,
      lift: true,
      lanterns: true,
      bridges: 0.6,
      tunnels: 0,
      decor: 1,
      rocks: 0.3,
    },
    weather: { snow: [0.35, 0.55], wind: 0.6, fog: [1, 1.05] },
    wobble: 4,
    avalanche: 0.35,
  },
  forest: {
    id: "forest",
    difficulty: 2,
    ambiance: "day",
    length: 2500,
    speed: [18, 29],
    grade: 0.21,
    curve: { a1: 22, w1: 1 / 360, a2: 7, w2: 1 / 140 },
    rolls: { a: 3.4, w: 1 / 75 },
    pisteHalf: 8.5,
    seed: 2412,
    gap: [30, 19],
    obstacles: {
      tree: 4,
      rock: 3,
      log: 3,
      fence: 1.5,
      banner: 1.5,
      reindeer: 1.5,
      skier: 1.5,
      bunker: 1,
    },
    ramps: 0.16,
    scenery: {
      forest: 1,
      chalets: 0.15,
      lift: true,
      lanterns: false,
      bridges: 1.4,
      tunnels: 0,
      decor: 0.25,
      rocks: 0.8,
    },
    weather: { snow: [0.2, 0.6], wind: 1, fog: [1, 0.85] },
    wobble: 5,
    avalanche: 0.55,
  },
  arctic: {
    id: "arctic",
    difficulty: 3,
    ambiance: "night",
    length: 3000,
    speed: [18, 29],
    grade: 0.28,
    curve: { a1: 28, w1: 1 / 330, a2: 9, w2: 1 / 120 },
    rolls: { a: 4.6, w: 1 / 62 },
    pisteHalf: 8,
    seed: 3112,
    gap: [26, 16],
    obstacles: {
      ice: 4,
      rock: 3,
      tree: 2,
      banner: 1.5,
      sled: 1.5,
      skier: 2,
      bunker: 1.5,
      log: 1,
    },
    ramps: 0.2,
    scenery: {
      forest: 0.45,
      chalets: 0.08,
      lift: false,
      lanterns: true,
      bridges: 0.3,
      tunnels: 1.2,
      decor: 0.15,
      rocks: 1.6,
    },
    weather: { snow: [0.7, 1], wind: 2.4, fog: [0.85, 0.6] },
    wobble: 6,
    avalanche: 0.8,
  },
  couloir: {
    id: "couloir",
    difficulty: 4,
    ambiance: "day",
    length: 3400,
    speed: [20, 32],
    grade: 0.34,
    curve: { a1: 26, w1: 1 / 320, a2: 8, w2: 1 / 130 },
    rolls: { a: 4, w: 1 / 70 },
    pisteHalf: 6.5,
    seed: 4807,
    offPiste: { start: 520, every: 900, length: 170 },
    gap: [22, 13],
    obstacles: {
      rock: 4,
      ice: 2,
      tree: 3,
      log: 2,
      bunker: 2,
      banner: 1,
      skier: 1,
    },
    ramps: 0.25,
    scenery: {
      forest: 0.3,
      chalets: 0,
      lift: false,
      lanterns: false,
      bridges: 0.4,
      tunnels: 0.9,
      decor: 0.05,
      rocks: 2.2,
    },
    weather: { snow: [0.5, 1], wind: 2.8, fog: [0.8, 0.55] },
    wobble: 7,
    avalanche: 1,
  },
  endless: {
    id: "endless",
    difficulty: 3,
    ambiance: "sunset",
    length: 1_000_000,
    speed: [18, 31],
    grade: 0.22,
    curve: { a1: 22, w1: 1 / 380, a2: 8, w2: 1 / 150 },
    rolls: { a: 3.6, w: 1 / 72 },
    pisteHalf: 8.5,
    seed: 4242,
    gap: [30, 16],
    obstacles: { tree: 3, rock: 3, log: 2, fence: 1.5, bunker: 2, snowman: 2, ice: 2, banner: 1.5, sled: 1.5, reindeer: 1, skier: 1.5 },
    ramps: 0.18,
    scenery: { forest: 0.8, chalets: 0.35, lift: true, lanterns: true, bridges: 0.8, tunnels: 0.5, decor: 0.5, rocks: 1 },
    weather: { snow: [0.3, 0.8], wind: 1.4, fog: [1, 0.8] },
    wobble: 5,
    avalanche: 0.6,
    endless: true,
    dusk: true,
  },
  japan: {
    id: "japan",
    difficulty: 2,
    ambiance: "day",
    // Night falls at 3 km: finish line 500 m into the dark.
    length: 3500,
    speed: [18, 35],
    grade: 0.2,
    curve: { a1: 20, w1: 1 / 400, a2: 7, w2: 1 / 160 },
    rolls: { a: 3.2, w: 1 / 80 },
    pisteHalf: 8.5,
    seed: 3776,
    gap: [30, 17],
    obstacles: { tree: 3, rock: 3, log: 2, fence: 2, bunker: 2, banner: 1.5, sled: 1.5, skier: 2 },
    ramps: 0.18,
    scenery: { forest: 0.8, chalets: 0, lift: true, lanterns: false, bridges: 0.5, tunnels: 0.25, decor: 0.3, rocks: 0.8 },
    weather: { snow: [0.35, 0.85], wind: 0.8, fog: [1, 0.85] },
    wobble: 5,
    avalanche: 0.5,
    dusk: true,
  },
};

/** Distance at which endless mode reaches max difficulty. */
export const ENDLESS_RAMP = 4000;
export const ENDLESS_LENGTH = 1_000_000;

/** Progress 0..1 driving speed and difficulty (fixed ramp in endless). */
export function courseProgress(def: CourseDef, s: number) {
  return Math.max(0, Math.min(1, s / (def.endless ? ENDLESS_RAMP : def.length)));
}

export const COURSE_ORDER: CourseId[] = ["village", "forest", "japan", "arctic", "endless", "couloir"];

export const OFF_PISTE_LANE = 1;

/** True inside a fork section: the divider separates the piste from the off-piste lane. */
export function inFork(def: CourseDef, s: number) {
  const o = def.offPiste;
  if (!o || s < o.start || s > def.length - 120) return false;
  return (s - o.start) % o.every < o.length;
}

/** Off-piste blend 0..1 at s (eased over 20 m at both ends). */
export function offPisteAt(def: CourseDef, s: number) {
  const o = def.offPiste;
  if (!o || s < o.start - 20 || s > def.length - 120) return 0;
  const u = (s - o.start) % o.every;
  const ramp = (x: number) => Math.min(1, Math.max(0, x / 20));
  return Math.min(ramp(u + 20), ramp(o.length - u));
}

/** Start of the off-piste section at or after s, or null. */
export function nextOffPiste(def: CourseDef, s: number) {
  const o = def.offPiste;
  if (!o) return null;
  const k = Math.max(0, Math.ceil((s - o.start) / o.every));
  const start = o.start + k * o.every;
  return start > def.length - 120 ? null : start;
}
