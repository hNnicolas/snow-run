import type { Mission, Stat } from './Booklet';

import { defaultGear, GEAR, gearItem, onSale, SLOTS, type Bonus, type BonusStat, type GearItem, type Slot } from './Gear';

export const RESCUE_PRICE = 250;
/** Échange de gemmes contre des flocons, pour qui en a trop. */
export const SWAP_GEMS = 10;
export const SWAP_FLAKES = 1000;

/** Cotes publiques du cadeau mystère (affichées, comme l'exige l'App Store pour les tirages). */
export const GIFT_ODDS = { item: 0.12, gems: 0.08, rescue: 0.2, flakes: 0.6 } as const;

/** Défis tirés selon la date : tout le monde a le même ce jour-là. */
const DAILY: Mission[] = [
  { stat: 'flakes', goal: 60, scope: 'run' },
  { stat: 'close', goal: 4, scope: 'run' },
  { stat: 'jumps', goal: 15, scope: 'run' },
  { stat: 'distance', goal: 1500, scope: 'run' },
  { stat: 'tricks', goal: 2, scope: 'run' },
  { stat: 'presents', goal: 3, scope: 'run' },
  { stat: 'boosts', goal: 2, scope: 'run' },
];
export const DAILY_REWARD = 300;
export const DAILY_GEMS = 2;

/** Bonus améliorables : chaque niveau allonge leur durée. */
export type Power = 'magnet' | 'sleigh' | 'boots' | 'double';
export const POWER_BASE: Record<Power, number> = { magnet: 8, sleigh: 6, boots: 10, double: 10 };
export const POWER_STEP: Record<Power, number> = { magnet: 2, sleigh: 1, boots: 2, double: 2 };
export const UPGRADE_COSTS = [250, 600, 1200, 2500, 5000];
export const MAX_UPGRADE = UPGRADE_COSTS.length;
export const HEADSTART_PRICE = 400;
export const GIFT_PRICE = 750;

export type AdventReward =
  | { kind: 'flakes' | 'gems' | 'rescue' | 'headstart'; n: number }
  | { kind: 'item'; id: string };

/** Une case par jour du 1er au 25 décembre ; les exclusivités tombent le 8, le 16 et le 24. */
export const ADVENT: AdventReward[] = [
  { kind: 'flakes', n: 200 }, { kind: 'rescue', n: 1 }, { kind: 'flakes', n: 300 }, { kind: 'gems', n: 3 },
  { kind: 'headstart', n: 1 }, { kind: 'flakes', n: 400 }, { kind: 'gems', n: 5 }, { kind: 'item', id: 'goggles-star' },
  { kind: 'flakes', n: 500 }, { kind: 'rescue', n: 2 }, { kind: 'gems', n: 5 }, { kind: 'flakes', n: 600 },
  { kind: 'headstart', n: 2 }, { kind: 'gems', n: 8 }, { kind: 'flakes', n: 800 }, { kind: 'item', id: 'board-gingerbread' },
  { kind: 'rescue', n: 3 }, { kind: 'flakes', n: 1000 }, { kind: 'gems', n: 10 }, { kind: 'headstart', n: 3 },
  { kind: 'flakes', n: 1200 }, { kind: 'gems', n: 12 }, { kind: 'flakes', n: 1500 }, { kind: 'item', id: 'skis-candy' },
  { kind: 'gems', n: 25 },
];

/** Série de connexion : une récompense par jour consécutif, le 7e jour est le plus gros. */
export const STREAK: AdventReward[] = [
  { kind: 'flakes', n: 100 }, { kind: 'flakes', n: 150 }, { kind: 'rescue', n: 1 }, { kind: 'flakes', n: 250 },
  { kind: 'gems', n: 3 }, { kind: 'headstart', n: 1 }, { kind: 'gems', n: 10 },
];

export type Reward = { kind: 'flakes'; n: number } | { kind: 'gems'; n: number } | { kind: 'rescue' } | { kind: 'item'; id: string };

interface ProfileData {
  bank: number;
  gems: number;
  owned: string[];
  equip: Record<Slot, string>;
  rescues: number;
  daily: { day: string; done: boolean };
  rider: string;
  riders: string[];
  upgrades: Record<Power, number>;
  headstarts: number;
  /** Jours du calendrier de l'Avent déjà ouverts (1..25), par année. */
  advent: { year: number; opened: number[] };
  /** Dernier jour réclamé et sa place dans la série (1..7). */
  streak: { day: string; n: number };
}

const KEY = 'snow-run:profile:v1';

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export const today = () => dayKey(new Date());
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
};

const fresh = (): ProfileData => ({
  bank: 0,
  gems: 0,
  owned: SLOTS.map((slot) => defaultGear(slot).id),
  equip: Object.fromEntries(SLOTS.map((slot) => [slot, defaultGear(slot).id])) as Record<Slot, string>,
  rescues: 0,
  daily: { day: today(), done: false },
  rider: 'alex',
  riders: ['alex', 'mia'],
  upgrades: { magnet: 0, sleigh: 0, boots: 0, double: 0 },
  headstarts: 0,
  advent: { year: new Date().getFullYear(), opened: [] },
  streak: { day: '', n: 0 },
});

function load(): ProfileData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const base = fresh();
      const data: ProfileData = { ...base, ...saved, upgrades: { ...base.upgrades, ...saved.upgrades }, equip: { ...base.equip, ...saved.equip } };
      // Anciennes sauvegardes : bonnet équipé à part, catalogue sans emplacements.
      if (typeof saved.beanie === 'string' && gearItem(saved.beanie)) data.equip.beanie = saved.beanie;
      data.owned = [...new Set([...base.owned, ...(saved.owned ?? [])])].filter((id) => gearItem(id));
      return data;
    }
  } catch {}
  return fresh();
}

export class Profile {
  private data = load();
  private dailyRun = 0;

  get bank() {
    return this.data.bank;
  }

  get rescues() {
    return this.data.rescues;
  }

  get gems() {
    return this.data.gems;
  }

  owns(id: string) {
    return this.data.owned.includes(id);
  }

  equipped(slot: Slot): GearItem {
    return gearItem(this.data.equip[slot]) ?? defaultGear(slot);
  }

  /** Bonus cumulés de l'équipement porté ; skis ou planche selon la discipline. */
  bonus(discipline: 'ski' | 'board'): Required<Bonus> {
    const total: Required<Bonus> = { score: 0, flakes: 0, agility: 0, tricks: 0, clarity: 0 };
    for (const slot of SLOTS) {
      if ((slot === 'skis' && discipline !== 'ski') || (slot === 'board' && discipline !== 'board')) continue;
      for (const [k, v] of Object.entries(this.equipped(slot).bonus)) total[k as BonusStat] += v ?? 0;
    }
    return total;
  }

  /** Achète (si besoin) puis équipe. */
  buyGear(id: string) {
    const item = gearItem(id);
    if (!item) return false;
    if (!this.owns(id)) {
      if (!onSale(item)) return false;
      const wallet = item.currency === 'gems' ? this.data.gems : this.data.bank;
      if (wallet < item.price) return false;
      if (item.currency === 'gems') this.data.gems -= item.price;
      else this.data.bank -= item.price;
      this.data.owned.push(id);
    }
    this.data.equip[item.slot] = id;
    this.save();
    return true;
  }

  buyRescue() {
    if (this.data.bank < RESCUE_PRICE) return false;
    this.data.bank -= RESCUE_PRICE;
    this.data.rescues++;
    this.save();
    return true;
  }

  earnGems(n: number) {
    if (n <= 0) return;
    this.data.gems += n;
    this.save();
  }

  swapGems() {
    if (this.data.gems < SWAP_GEMS) return false;
    this.data.gems -= SWAP_GEMS;
    this.data.bank += SWAP_FLAKES;
    this.save();
    return true;
  }

  get rider() {
    return this.data.rider;
  }

  ownsRider(id: string) {
    return this.data.riders.includes(id);
  }

  /** Achète (si besoin) puis choisit un rider. */
  chooseRider(id: string, price: number) {
    if (!this.ownsRider(id)) {
      if (this.data.bank < price) return false;
      this.data.bank -= price;
      this.data.riders.push(id);
    }
    this.data.rider = id;
    this.save();
    return true;
  }

  level(p: Power) {
    return this.data.upgrades[p] ?? 0;
  }

  /** Durée du bonus au niveau acheté. */
  duration(p: Power) {
    return POWER_BASE[p] + POWER_STEP[p] * this.level(p);
  }

  upgrade(p: Power) {
    const lvl = this.level(p);
    const cost = UPGRADE_COSTS[lvl];
    if (cost === undefined || this.data.bank < cost) return false;
    this.data.bank -= cost;
    this.data.upgrades[p] = lvl + 1;
    this.save();
    return true;
  }

  get headstarts() {
    return this.data.headstarts;
  }

  buyConsumable(kind: 'headstart' | 'gift') {
    const price = kind === 'headstart' ? HEADSTART_PRICE : GIFT_PRICE;
    if (this.data.bank < price) return false;
    this.data.bank -= price;
    if (kind === 'headstart') this.data.headstarts++;
    this.save();
    return true;
  }

  useHeadstart() {
    if (this.data.headstarts <= 0) return false;
    this.data.headstarts--;
    this.save();
    return true;
  }

  useRescue(n = 1) {
    if (this.data.rescues < n) return false;
    this.data.rescues -= n;
    this.save();
    return true;
  }

  /** Jour du calendrier ouvrable aujourd'hui (1..25 en décembre), sinon null. */
  get adventDay(): number | null {
    const d = new Date();
    return d.getMonth() === 11 && d.getDate() <= 25 ? d.getDate() : null;
  }

  get adventOpened(): number[] {
    const year = new Date().getFullYear();
    if (this.data.advent.year !== year) this.data.advent = { year, opened: [] };
    return this.data.advent.opened;
  }

  /** Ouvre la case du jour et crédite sa récompense. */
  openAdvent(): AdventReward | null {
    const day = this.adventDay;
    if (day === null || this.adventOpened.includes(day)) return null;
    const reward = ADVENT[day - 1];
    this.credit(reward);
    this.data.advent.opened.push(day);
    this.save();
    return reward;
  }

  /** Place du jour dans la série (1..7) ; la série repart à 1 après un jour manqué ou le 7e jour. */
  get streakDay() {
    const { day, n } = this.data.streak;
    if (day === today()) return n;
    return day === yesterday() && n < STREAK.length ? n + 1 : 1;
  }

  get streakClaimed() {
    return this.data.streak.day === today();
  }

  claimStreak(): AdventReward | null {
    if (this.streakClaimed) return null;
    const n = this.streakDay;
    const reward = STREAK[n - 1];
    this.credit(reward);
    this.data.streak = { day: today(), n };
    this.save();
    return reward;
  }

  private credit(r: AdventReward) {
    if (r.kind === 'flakes') this.data.bank += r.n;
    if (r.kind === 'gems') this.data.gems += r.n;
    if (r.kind === 'rescue') this.data.rescues += r.n;
    if (r.kind === 'headstart') this.data.headstarts += r.n;
    if (r.kind === 'item' && !this.owns(r.id)) this.data.owned.push(r.id);
  }

  /** Un achat est-il possible avec les flocons et gemmes en poche ? */
  get canBuySomething() {
    const gear = GEAR.some((g) => onSale(g) && g.price > 0 && !this.owns(g.id) && g.price <= (g.currency === 'gems' ? this.data.gems : this.data.bank));
    const upgrade = (Object.keys(this.data.upgrades) as Power[]).some((p) => (UPGRADE_COSTS[this.level(p)] ?? Infinity) <= this.data.bank);
    return gear || upgrade;
  }

  /** Tire et crédite le contenu d'un cadeau mystère, selon GIFT_ODDS. */
  openGift(): Reward {
    const r = Math.random();
    const locked = GEAR.filter((g) => onSale(g) && g.currency === 'flakes' && g.price > 0 && !this.owns(g.id));
    let reward: Reward;
    if (r < GIFT_ODDS.item && locked.length) {
      const item = locked[Math.floor(Math.random() * locked.length)];
      this.data.owned.push(item.id);
      reward = { kind: 'item', id: item.id };
    } else if (r < GIFT_ODDS.item + GIFT_ODDS.gems) {
      this.data.gems += 5;
      reward = { kind: 'gems', n: 5 };
    } else if (r < GIFT_ODDS.item + GIFT_ODDS.gems + GIFT_ODDS.rescue) {
      this.data.rescues++;
      reward = { kind: 'rescue' };
    } else {
      const n = r > 0.96 ? 1000 : 50 + Math.floor(Math.random() * 8) * 50;
      this.data.bank += n;
      reward = { kind: 'flakes', n };
    }
    this.save();
    return reward;
  }

  deposit(flakes: number) {
    if (flakes <= 0) return;
    this.data.bank += flakes;
    this.save();
  }

  get daily(): Mission {
    const d = today();
    let h = 0;
    for (const ch of d) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return DAILY[h % DAILY.length];
  }

  get dailyDone() {
    if (this.data.daily.day !== today()) this.data.daily = { day: today(), done: false };
    return this.data.daily.done;
  }

  get dailyProgress() {
    return this.dailyDone ? this.daily.goal : Math.min(this.dailyRun, this.daily.goal);
  }

  startRun() {
    this.dailyRun = 0;
  }

  /** Renvoie true quand le défi du jour vient d'être réussi. */
  trackDaily(stat: Stat, n: number) {
    if (this.dailyDone || stat !== this.daily.stat) return false;
    this.dailyRun += n;
    if (this.dailyRun < this.daily.goal) return false;
    this.data.daily.done = true;
    this.data.bank += DAILY_REWARD;
    this.data.gems += DAILY_GEMS;
    this.save();
    return true;
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {}
  }
}

export const profile = new Profile();
