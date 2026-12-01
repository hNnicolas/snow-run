import type { Mission, Stat } from './Booklet';

export type ItemKind = 'beanie' | 'gear' | 'rescue';

export interface ShopItem {
  id: string;
  kind: ItemKind;
  price: number;
  /** Couleur du bonnet ou des skis / de la planche ; null = celle d'origine. */
  color: number | null;
}

export const ITEMS: ShopItem[] = [
  { id: 'beanie-red', kind: 'beanie', price: 0, color: 0xc62828 },
  { id: 'beanie-green', kind: 'beanie', price: 150, color: 0x2e7d32 },
  { id: 'beanie-blue', kind: 'beanie', price: 150, color: 0x1d5fd1 },
  { id: 'beanie-gold', kind: 'beanie', price: 600, color: 0xe0a800 },
  { id: 'gear-classic', kind: 'gear', price: 0, color: null },
  { id: 'gear-ice', kind: 'gear', price: 300, color: 0x6fd3ff },
  { id: 'gear-candy', kind: 'gear', price: 300, color: 0xff5aa5 },
  { id: 'gear-gold', kind: 'gear', price: 800, color: 0xf2c230 },
  { id: 'rescue', kind: 'rescue', price: 250, color: null },
];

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

/** Bonus améliorables : chaque niveau allonge leur durée. */
export type Power = 'magnet' | 'sleigh' | 'boots' | 'double';
export const POWER_BASE: Record<Power, number> = { magnet: 8, sleigh: 6, boots: 10, double: 10 };
export const POWER_STEP: Record<Power, number> = { magnet: 2, sleigh: 1, boots: 2, double: 2 };
export const UPGRADE_COSTS = [250, 600, 1200, 2500, 5000];
export const MAX_UPGRADE = UPGRADE_COSTS.length;
export const HEADSTART_PRICE = 400;
export const GIFT_PRICE = 750;

export type Reward = { kind: 'flakes'; n: number } | { kind: 'rescue' } | { kind: 'item'; id: string };

interface ProfileData {
  bank: number;
  owned: string[];
  beanie: string;
  gear: string;
  rescues: number;
  daily: { day: string; done: boolean };
  rider: string;
  riders: string[];
  upgrades: Record<Power, number>;
  headstarts: number;
}

const KEY = 'snow-run:profile:v1';

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

const fresh = (): ProfileData => ({
  bank: 0,
  owned: ['beanie-red', 'gear-classic'],
  beanie: 'beanie-red',
  gear: 'gear-classic',
  rescues: 0,
  daily: { day: today(), done: false },
  rider: 'alex',
  riders: ['alex', 'mia'],
  upgrades: { magnet: 0, sleigh: 0, boots: 0, double: 0 },
  headstarts: 0,
});

function load(): ProfileData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const base = fresh();
      return { ...base, ...saved, upgrades: { ...base.upgrades, ...saved.upgrades } };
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

  owns(id: string) {
    return this.data.owned.includes(id);
  }

  equipped(kind: 'beanie' | 'gear') {
    return kind === 'beanie' ? this.data.beanie : this.data.gear;
  }

  color(kind: 'beanie' | 'gear') {
    return ITEMS.find((i) => i.id === this.equipped(kind))?.color ?? null;
  }

  /** Achète (ou équipe si déjà possédé). Renvoie false si pas assez de flocons. */
  buy(id: string) {
    const item = ITEMS.find((i) => i.id === id);
    if (!item) return false;
    if (item.kind !== 'rescue' && this.owns(id)) {
      this.equip(item);
      return true;
    }
    if (this.data.bank < item.price) return false;
    this.data.bank -= item.price;
    if (item.kind === 'rescue') this.data.rescues++;
    else {
      this.data.owned.push(id);
      this.equip(item);
    }
    this.save();
    return true;
  }

  private equip(item: ShopItem) {
    if (item.kind === 'beanie') this.data.beanie = item.id;
    if (item.kind === 'gear') this.data.gear = item.id;
    this.save();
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

  /** Tire et crédite le contenu d'un cadeau mystère. */
  openGift(): Reward {
    const r = Math.random();
    const locked = ITEMS.filter((i) => i.kind !== 'rescue' && !this.owns(i.id));
    let reward: Reward;
    if (r < 0.12 && locked.length) {
      const item = locked[Math.floor(Math.random() * locked.length)];
      this.data.owned.push(item.id);
      reward = { kind: 'item', id: item.id };
    } else if (r < 0.34) {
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
