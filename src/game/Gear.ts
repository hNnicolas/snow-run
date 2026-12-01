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
  /** Couleur principale (skis, planche, combinaison, verre du masque, bonnet). */
  color: number;
  /** Bande du dossard ou motif. */
  accent?: number;
  /** Exclusivité du calendrier de l'Avent : ne s'achète pas. */
  advent?: boolean;
  bonus: Bonus;
}

/**
 * Catalogue : un objet gratuit par emplacement, puis rare et épique en flocons,
 * légendaire en gemmes (gagnables en jouant, achetables plus tard sur l'App Store).
 */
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
  { id: 'goggles-mirror', slot: 'goggles', rarity: 'epic', price: 3000, currency: 'flakes', color: 0x6fd3ff, bonus: { clarity: 0.4, score: 0.03 } },
  { id: 'goggles-aurora', slot: 'goggles', rarity: 'legendary', price: 30, currency: 'gems', color: 0x36f0a0, bonus: { clarity: 0.6, score: 0.05 } },

  { id: 'beanie-red', slot: 'beanie', rarity: 'common', price: 0, currency: 'flakes', color: 0xc62828, bonus: {} },
  { id: 'beanie-green', slot: 'beanie', rarity: 'common', price: 150, currency: 'flakes', color: 0x2e7d32, bonus: {} },
  { id: 'beanie-blue', slot: 'beanie', rarity: 'common', price: 150, currency: 'flakes', color: 0x1d5fd1, bonus: {} },
  { id: 'beanie-gold', slot: 'beanie', rarity: 'rare', price: 600, currency: 'flakes', color: 0xe0a800, bonus: { score: 0.02 } },
  { id: 'skis-candy', slot: 'skis', rarity: 'legendary', price: 0, currency: 'flakes', color: 0xf4f6fa, accent: 0xd8282f, bonus: { agility: 0.25, score: 0.1 }, advent: true },
  { id: 'board-gingerbread', slot: 'board', rarity: 'legendary', price: 0, currency: 'flakes', color: 0xa0612e, accent: 0xf4f6fa, bonus: { tricks: 0.5, score: 0.1 }, advent: true },
  { id: 'goggles-star', slot: 'goggles', rarity: 'epic', price: 0, currency: 'flakes', color: 0xffcf4d, bonus: { clarity: 0.4, score: 0.05 }, advent: true },
];

export const SLOTS: Slot[] = ['skis', 'board', 'suit', 'goggles', 'beanie'];
export const RARITY_COLOR: Record<Rarity, string> = { common: '#9fb3cc', rare: '#4ab6ff', epic: '#c27dff', legendary: '#ffcf4d' };

export const gearItem = (id: string) => GEAR.find((g) => g.id === id);
export const defaultGear = (slot: Slot) => GEAR.find((g) => g.slot === slot && g.price === 0 && !g.advent)!;
