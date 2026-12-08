export type Slot = 'skis' | 'board' | 'suit' | 'goggles' | 'beanie';
export type BonusStat = 'score' | 'flakes' | 'agility' | 'tricks' | 'clarity';
export type Bonus = Partial<Record<BonusStat, number>>;
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type Currency = 'flakes' | 'gems';

export interface GearItem {
  id: string;
  slot: Slot;
  rarity: Rarity;
  price: number;
  currency: Currency;
  color: number;
  accent?: number;
  /** Advent exclusive: not purchasable. */
  advent?: boolean;
  /** December only. */
  december?: boolean;
  /** glTF from pack-gear.glb (else slot default). */
  model?: string;
  /** Recolor by material name. */
  tint?: Record<string, number>;
  bonus: Bonus;
}

/** Bare head: the hair shows. Default beanie slot. */
export const NO_HAT = 'beanie-none';

export const GEAR: GearItem[] = [
  { id: 'skis-classic', slot: 'skis', rarity: 'common', price: 0, currency: 'flakes', color: 0xd8282f, bonus: {} },
  { id: 'skis-carver', slot: 'skis', rarity: 'rare', price: 1200, currency: 'flakes', color: 0x1d5fd1, bonus: { agility: 0.15 } },
  { id: 'skis-racer', slot: 'skis', rarity: 'epic', price: 3500, currency: 'flakes', color: 0x111418, accent: 0xf2c230, bonus: { agility: 0.2, score: 0.05 } },
  { id: 'skis-aurora', slot: 'skis', rarity: 'legendary', price: 40, currency: 'gems', color: 0x36f0a0, accent: 0x6a5cff, bonus: { agility: 0.3, score: 0.1 } },

  { id: 'board-classic', slot: 'board', rarity: 'common', price: 0, currency: 'flakes', color: 0x1b8fd6, bonus: {} },
  { id: 'board-freestyle', slot: 'board', rarity: 'rare', price: 1200, currency: 'flakes', color: 0xff5aa5, bonus: { tricks: 0.25 } },
  { id: 'board-powder', slot: 'board', rarity: 'epic', price: 3500, currency: 'flakes', color: 0xf2f6fb, accent: 0x1d5fd1, bonus: { tricks: 0.4, score: 0.05 } },
  { id: 'board-comet', slot: 'board', rarity: 'legendary', price: 40, currency: 'gems', color: 0xff7a1a, accent: 0xffe08a, bonus: { tricks: 0.6, score: 0.1 } },

  { id: 'suit-classic', slot: 'suit', rarity: 'common', price: 0, currency: 'flakes', color: 0x000000, bonus: {} },
  { id: 'suit-thermo', slot: 'suit', rarity: 'rare', price: 1500, currency: 'flakes', color: 0x2e7d32, accent: 0xffffff, bonus: { flakes: 0.1 } },
  { id: 'suit-pro', slot: 'suit', rarity: 'epic', price: 4000, currency: 'flakes', color: 0x1d5fd1, accent: 0xf2c230, bonus: { flakes: 0.15, score: 0.05 } },
  { id: 'suit-gold', slot: 'suit', rarity: 'legendary', price: 60, currency: 'gems', color: 0xe0a800, accent: 0xc8202f, bonus: { flakes: 0.25, score: 0.1 } },

  { id: 'goggles-classic', slot: 'goggles', rarity: 'common', price: 0, currency: 'flakes', color: 0xffa21a, bonus: {} },
  { id: 'goggles-amber', slot: 'goggles', rarity: 'rare', price: 1000, currency: 'flakes', color: 0xff7a1a, bonus: { clarity: 0.25 } },
  { id: 'goggles-mirror', slot: 'goggles', model: 'ski-goggles', rarity: 'epic', price: 3000, currency: 'flakes', color: 0x6fd3ff, bonus: { clarity: 0.4, score: 0.03 } },
  { id: 'goggles-aurora', slot: 'goggles', rarity: 'legendary', price: 30, currency: 'gems', color: 0x36f0a0, bonus: { clarity: 0.6, score: 0.05 } },

  { id: NO_HAT, slot: 'beanie', rarity: 'common', price: 0, currency: 'flakes', color: 0x9fb3cc, bonus: {} },
  { id: 'beanie-red', slot: 'beanie', model: 'beanie-cap', tint: { material: 0xc62828 }, rarity: 'common', price: 0, currency: 'flakes', color: 0xc62828, bonus: {} },
  { id: 'beanie-green', slot: 'beanie', model: 'beanie-cap', tint: { material: 0x2e7d32 }, rarity: 'common', price: 150, currency: 'flakes', color: 0x2e7d32, bonus: {} },
  { id: 'beanie-blue', slot: 'beanie', model: 'beanie-cap', tint: { material: 0x1d5fd1 }, rarity: 'common', price: 150, currency: 'flakes', color: 0x1d5fd1, bonus: {} },
  { id: 'beanie-gold', slot: 'beanie', model: 'beanie-cap', tint: { material: 0xe0a800 }, rarity: 'rare', price: 600, currency: 'flakes', color: 0xe0a800, bonus: { score: 0.02 } },
  { id: 'skis-powder', slot: 'skis', model: 'freeride-skis', rarity: 'rare', price: 1800, currency: 'flakes', color: 0xf4f6fa, accent: 0x36a3ff, bonus: { agility: 0.18 } },
  { id: 'skis-sunset', slot: 'skis', model: 'freeride-skis', rarity: 'epic', price: 4200, currency: 'flakes', color: 0xff7a1a, accent: 0x3b1d5e, bonus: { agility: 0.22, score: 0.06 } },
  { id: 'skis-sakura', slot: 'skis', model: 'freeride-skis', rarity: 'legendary', price: 45, currency: 'gems', color: 0xff9ec7, accent: 0xffffff, bonus: { agility: 0.3, score: 0.12 } },

  { id: 'board-neon', slot: 'board', rarity: 'rare', price: 1600, currency: 'flakes', color: 0x39ff88, accent: 0x111418, bonus: { tricks: 0.3 } },
  { id: 'board-surf', slot: 'board', rarity: 'epic', price: 4200, currency: 'flakes', color: 0x7fe0c9, accent: 0x0b5f6a, model: 'snowboard', bonus: { tricks: 0.45, score: 0.05 } },
  { id: 'board-koi', slot: 'board', rarity: 'legendary', price: 50, currency: 'gems', color: 0xff5a3c, accent: 0xfff4e0, model: 'snowboard', bonus: { tricks: 0.6, score: 0.12 } },

  { id: 'suit-alpine', slot: 'suit', rarity: 'rare', price: 1500, currency: 'flakes', color: 0xd8282f, accent: 0xffffff, bonus: { flakes: 0.1 } },
  { id: 'suit-camo', slot: 'suit', rarity: 'rare', price: 1800, currency: 'flakes', color: 0xe9edf3, accent: 0x8a96a8, bonus: { flakes: 0.12 } },
  { id: 'suit-sakura', slot: 'suit', rarity: 'epic', price: 4500, currency: 'flakes', color: 0xff9ec7, accent: 0xffffff, bonus: { flakes: 0.17, score: 0.05 } },
  { id: 'suit-midnight', slot: 'suit', rarity: 'legendary', price: 60, currency: 'gems', color: 0x1b2340, accent: 0x36f0a0, bonus: { flakes: 0.25, score: 0.1 } },

  { id: 'goggles-aviator', slot: 'goggles', rarity: 'rare', price: 1400, currency: 'flakes', color: 0xcc11ad, model: 'glasses-aviator', bonus: { clarity: 0.3 } },
  { id: 'goggles-retro', slot: 'goggles', rarity: 'epic', price: 3200, currency: 'flakes', color: 0xcc2008, model: 'glasses-round', bonus: { clarity: 0.45, score: 0.03 } },
  { id: 'goggles-pixel', slot: 'goggles', rarity: 'legendary', price: 35, currency: 'gems', color: 0x111111, model: 'glasses-pixel', bonus: { clarity: 0.6, score: 0.06 } },

  { id: 'beanie-santa', slot: 'beanie', rarity: 'rare', price: 800, currency: 'flakes', color: 0xc62828, model: 'hat-santa', bonus: { score: 0.03 }, december: true },
  { id: 'beanie-frog', slot: 'beanie', rarity: 'epic', price: 1800, currency: 'flakes', color: 0x78cc36, model: 'hat-frog', bonus: { score: 0.05 } },
  { id: 'beanie-cat', slot: 'beanie', rarity: 'epic', price: 1800, currency: 'flakes', color: 0x9a9a9a, model: 'hat-cat', bonus: { score: 0.05 } },
  { id: 'beanie-tiger', slot: 'beanie', rarity: 'legendary', price: 30, currency: 'gems', color: 0xff8a1a, model: 'hat-cat', tint: { Beanie_White: 0xff8a1a, Pink: 0x111111 }, bonus: { score: 0.08 } },

  { id: 'muffs-fur', slot: 'beanie', model: 'muffs-fur', tint: { fur: 0xfff4f8 }, rarity: 'rare', price: 900, currency: 'flakes', color: 0xf4f6fa, bonus: { score: 0.03 } },
  { id: 'muffs-knit', slot: 'beanie', model: 'muffs-knit', tint: { band: 0xff8fb8 }, rarity: 'rare', price: 900, currency: 'flakes', color: 0xd8282f, bonus: { score: 0.03 } },
  { id: 'hair-bow', slot: 'beanie', model: 'hair-bow', tint: { ribbon: 0xb3122e, knot: 0xe0a800 }, rarity: 'rare', price: 700, currency: 'flakes', color: 0xb3122e, bonus: { score: 0.02 } },
  { id: 'band-reindeer', slot: 'beanie', model: 'band-reindeer', rarity: 'epic', price: 1800, currency: 'flakes', color: 0xc1373c, bonus: { score: 0.05 }, december: true },
  { id: 'beanie-docker', slot: 'beanie', model: 'beanie-docker', tint: { knit: 0x3a4250 }, rarity: 'common', price: 300, currency: 'flakes', color: 0x3a4250, bonus: { score: 0.01 } },
  { id: 'beanie-peru', slot: 'beanie', model: 'beanie-peru', rarity: 'rare', price: 700, currency: 'flakes', color: 0x7e1d15, bonus: { score: 0.02 } },
  { id: 'ushanka', slot: 'beanie', model: 'ushanka', rarity: 'rare', price: 1000, currency: 'flakes', color: 0x5a3a22, bonus: { score: 0.03 } },
  { id: 'beanie-nordic', slot: 'beanie', model: 'beanie-nordic', rarity: 'epic', price: 1500, currency: 'flakes', color: 0xf4f1ea, accent: 0x1d5fd1, bonus: { score: 0.04 } },
  { id: 'helmet', slot: 'beanie', model: 'helmet', tint: { shell: 0x1b1d22 }, rarity: 'epic', price: 2200, currency: 'flakes', color: 0x1b1d22, bonus: { score: 0.04, tricks: 0.1 } },

  { id: 'suit-sweater', slot: 'suit', rarity: 'epic', price: 2500, currency: 'flakes', color: 0xb3202a, accent: 0x1f7a3a, bonus: { flakes: 0.15, score: 0.03 }, december: true },

  { id: 'skis-candy', slot: 'skis', rarity: 'legendary', price: 0, currency: 'flakes', color: 0xf4f6fa, accent: 0xd8282f, bonus: { agility: 0.25, score: 0.1 }, advent: true },
  { id: 'board-gingerbread', slot: 'board', rarity: 'legendary', price: 0, currency: 'flakes', color: 0xa0612e, accent: 0xf4f6fa, bonus: { tricks: 0.5, score: 0.1 }, advent: true },
  { id: 'goggles-star', slot: 'goggles', rarity: 'epic', price: 0, currency: 'flakes', color: 0xffcf4d, bonus: { clarity: 0.4, score: 0.05 }, advent: true },
];

export const SLOTS: Slot[] = ['skis', 'board', 'suit', 'goggles', 'beanie'];
export const RARITY_COLOR: Record<Rarity, string> = { common: '#9fb3cc', rare: '#4ab6ff', epic: '#c27dff', legendary: '#ffcf4d' };

export const gearItem = (id: string) => GEAR.find((g) => g.id === id);
export const isDecember = () => new Date().getMonth() === 11;
export const onSale = (g: GearItem) => !g.advent && (!g.december || isDecember());

export const defaultGear = (slot: Slot) => GEAR.find((g) => g.slot === slot && g.price === 0 && !g.advent)!;
export const starterGear = () => GEAR.filter((g) => g.price === 0 && !g.advent).map((g) => g.id);
