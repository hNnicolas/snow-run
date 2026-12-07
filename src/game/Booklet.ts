import type { CourseId } from './courses';
import { today, weekKey } from './Profile';

export type Stat =
  | 'jumps'
  | 'lanes'
  | 'flakes'
  | 'presents'
  | 'tricks'
  | 'close'
  | 'boosts'
  | 'shields'
  | 'distance'
  | 'score'
  | 'finish';

export interface Mission {
  stat: Stat;
  goal: number;
  /** 'run': single run, 'total': cumulative. */
  scope: 'run' | 'total';
  course?: CourseId;
}

export interface Level {
  id: 'snowflake' | 'star1' | 'star2' | 'star3' | 'bronze' | 'gold';
  color: string;
  missions: [Mission, Mission, Mission];
}

export const LEVELS: Level[] = [
  {
    id: 'snowflake',
    color: '#3f86d8',
    missions: [
      { stat: 'jumps', goal: 10, scope: 'total' },
      { stat: 'lanes', goal: 30, scope: 'total' },
      { stat: 'flakes', goal: 50, scope: 'total' },
    ],
  },
  {
    id: 'star1',
    color: '#e2a91b',
    missions: [
      { stat: 'presents', goal: 3, scope: 'total' },
      { stat: 'close', goal: 2, scope: 'run' },
      { stat: 'distance', goal: 1000, scope: 'run' },
    ],
  },
  {
    id: 'star2',
    color: '#e8772e',
    missions: [
      { stat: 'close', goal: 5, scope: 'run' },
      { stat: 'flakes', goal: 80, scope: 'run' },
      { stat: 'finish', goal: 1, scope: 'total', course: 'village' },
    ],
  },
  {
    id: 'star3',
    color: '#d6423a',
    missions: [
      { stat: 'tricks', goal: 3, scope: 'total' },
      { stat: 'boosts', goal: 3, scope: 'run' },
      { stat: 'finish', goal: 1, scope: 'total', course: 'forest' },
    ],
  },
  {
    id: 'bronze',
    color: '#a8652f',
    missions: [
      { stat: 'shields', goal: 3, scope: 'total' },
      { stat: 'score', goal: 12000, scope: 'run' },
      { stat: 'finish', goal: 1, scope: 'total', course: 'arctic' },
    ],
  },
  {
    id: 'gold',
    color: '#c99a14',
    missions: [
      { stat: 'flakes', goal: 150, scope: 'run' },
      { stat: 'tricks', goal: 3, scope: 'run' },
      { stat: 'score', goal: 40000, scope: 'run' },
    ],
  },
];

export const MAX_MULTIPLIER = LEVELS.length + 1;
export const WORD = 'THREEJS';

interface SaveData {
  level: number;
  done: boolean[];
  progress: number[];
  words: number;
  letters: { day: string; found: number };
  /** Week the current missions belong to (its Monday). */
  week: string;
}

const KEY = 'snow-run:booklet:v1';

const fresh = (): SaveData => ({
  level: 0,
  done: [false, false, false],
  progress: [0, 0, 0],
  words: 0,
  letters: { day: today(), found: 0 },
  week: weekKey(),
});

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...JSON.parse(raw) };
  } catch {}
  return fresh();
}

export interface BookletEvents {
  mission?: (level: Level, index: number) => void;
  levelUp?: (level: Level, multiplier: number) => void;
}

export class Booklet {
  private data = load();
  private run = [0, 0, 0];
  private dirty = false;
  events: BookletEvents = {};

  get levelIndex() {
    return this.data.level;
  }

  get current(): Level | null {
    return LEVELS[this.data.level] ?? null;
  }

  get multiplier() {
    return this.data.level + 1;
  }

  get words() {
    return this.data.words;
  }

  /** Every Monday the missions of the current level start over; level and multiplier are kept. */
  private rollWeek() {
    const week = weekKey();
    if (this.data.week === week) return;
    this.data.week = week;
    this.data.done = [false, false, false];
    this.data.progress = [0, 0, 0];
    this.run = [0, 0, 0];
    this.dirty = true;
    this.save();
  }

  isDone(i: number) {
    this.rollWeek();
    return this.data.done[i];
  }

  progress(i: number) {
    this.rollWeek();
    const m = this.current?.missions[i];
    if (!m) return 0;
    if (this.data.done[i]) return m.goal;
    return Math.min(m.goal, m.scope === 'run' ? this.run[i] : this.data.progress[i]);
  }

  startRun() {
    this.rollWeek();
    this.run = [0, 0, 0];
  }

  track(stat: Stat, amount = 1, course?: CourseId) {
    this.rollWeek();
    const level = this.current;
    if (!level || amount <= 0) return;
    level.missions.forEach((m, i) => {
      if (this.data.done[i] || m.stat !== stat || (m.course && m.course !== course)) return;
      let value: number;
      if (m.scope === 'run') value = this.run[i] += amount;
      else {
        value = this.data.progress[i] += amount;
        this.dirty = true;
      }
      if (value >= m.goal) this.complete(level, i);
    });
  }

  private complete(level: Level, i: number) {
    this.data.done[i] = true;
    this.dirty = true;
    this.events.mission?.(level, i);
    if (!this.data.done.every(Boolean)) return;
    this.data.level++;
    this.data.done = [false, false, false];
    this.data.progress = [0, 0, 0];
    this.run = [0, 0, 0];
    this.events.levelUp?.(level, this.multiplier);
    this.save();
  }

  get lettersFound() {
    if (this.data.letters.day !== today()) this.data.letters = { day: today(), found: 0 };
    return this.data.letters.found;
  }

  foundLetter() {
    const found = this.lettersFound + 1;
    this.data.letters.found = Math.min(found, WORD.length);
    this.dirty = true;
    if (found < WORD.length) return false;
    this.data.words++;
    return true;
  }

  save() {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {}
  }
}

export const booklet = new Booklet();
