import type { AmbianceId } from '../world/ambiances';

export type CourseId = 'village' | 'forest' | 'arctic';

export type ObstacleKind =
  | 'tree' // bloquant : changer de couloir
  | 'rock'
  | 'snowman'
  | 'ice'
  | 'bunker' // bas : sauter
  | 'log'
  | 'fence'
  | 'banner' // haut : se baisser
  | 'sled' // mobile latéral
  | 'reindeer'
  | 'skier'; // autre skieur, plus lent

export interface CourseDef {
  id: CourseId;
  difficulty: 1 | 2 | 3;
  ambiance: AmbianceId;
  /** Longueur de la descente (m). */
  length: number;
  /** Vitesse de départ et de fin (m/s). */
  speed: [number, number];
  /** Pente moyenne (dénivelé par mètre). */
  grade: number;
  curve: { a1: number; w1: number; a2: number; w2: number };
  rolls: { a: number; w: number };
  pisteHalf: number;
  seed: number;
  /** Espacement entre deux rangées d'obstacles, début → fin (m). */
  gap: [number, number];
  obstacles: Partial<Record<ObstacleKind, number>>;
  /** Probabilité qu'une rangée soit une rampe de saut. */
  ramps: number;
  scenery: {
    forest: number; // densité de sapins hors-piste
    chalets: number; // probabilité d'un chalet par tranche
    lift: boolean;
    lanterns: boolean;
    bridges: number; // passerelles par km
    tunnels: number; // tunnels par km
    decor: number; // bonshommes, cadeaux, sapins décorés
    rocks: number;
  };
  weather: { snow: [number, number]; wind: number; fog: [number, number] };
  /** Temps (s) pendant lequel un second choc est fatal après une glissade. */
  wobble: number;
}

export const COURSES: Record<CourseId, CourseDef> = {
  village: {
    id: 'village',
    difficulty: 1,
    ambiance: 'sunset',
    length: 1900,
    speed: [17, 27],
    grade: 0.16,
    curve: { a1: 14, w1: 1 / 420, a2: 5, w2: 1 / 170 },
    rolls: { a: 2.2, w: 1 / 95 },
    pisteHalf: 9.5,
    seed: 1225,
    gap: [36, 24],
    obstacles: { tree: 2, snowman: 3, bunker: 3, fence: 2, banner: 2, sled: 1.5, skier: 1, rock: 1 },
    ramps: 0.1,
    scenery: { forest: 0.55, chalets: 0.85, lift: true, lanterns: true, bridges: 0.6, tunnels: 0, decor: 1, rocks: 0.3 },
    weather: { snow: [0.35, 0.55], wind: 0.6, fog: [1, 1.05] },
    wobble: 4,
  },
  forest: {
    id: 'forest',
    difficulty: 2,
    ambiance: 'day',
    length: 2500,
    speed: [21, 33],
    grade: 0.21,
    curve: { a1: 22, w1: 1 / 360, a2: 7, w2: 1 / 140 },
    rolls: { a: 3.4, w: 1 / 75 },
    pisteHalf: 8.5,
    seed: 2412,
    gap: [30, 19],
    obstacles: { tree: 4, rock: 3, log: 3, fence: 1.5, banner: 1.5, reindeer: 1.5, skier: 1.5, bunker: 1 },
    ramps: 0.16,
    scenery: { forest: 1, chalets: 0.15, lift: true, lanterns: false, bridges: 1.4, tunnels: 0, decor: 0.25, rocks: 0.8 },
    weather: { snow: [0.2, 0.6], wind: 1, fog: [1, 0.85] },
    wobble: 5,
  },
  arctic: {
    id: 'arctic',
    difficulty: 3,
    ambiance: 'night',
    length: 3000,
    speed: [25, 41],
    grade: 0.28,
    curve: { a1: 28, w1: 1 / 330, a2: 9, w2: 1 / 120 },
    rolls: { a: 4.6, w: 1 / 62 },
    pisteHalf: 8,
    seed: 3112,
    gap: [26, 16],
    obstacles: { ice: 4, rock: 3, tree: 2, banner: 1.5, sled: 1.5, skier: 2, bunker: 1.5, log: 1 },
    ramps: 0.2,
    scenery: { forest: 0.45, chalets: 0.08, lift: false, lanterns: true, bridges: 0.3, tunnels: 1.2, decor: 0.15, rocks: 1.6 },
    weather: { snow: [0.7, 1], wind: 2.4, fog: [0.85, 0.6] },
    wobble: 6,
  },
};

export const COURSE_ORDER: CourseId[] = ['village', 'forest', 'arctic'];
