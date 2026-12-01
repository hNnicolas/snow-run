import type { QualityTier } from './Quality';
import type { AmbianceId } from '../world/ambiances';

export interface Settings {
  music: boolean;
  sfx: boolean;
  quality: 'auto' | QualityTier;
  ambiance: 'auto' | AmbianceId;
  reducedMotion: boolean;
  /** Désactive bloom, flashs et scintillements intenses. */
  softLights: boolean;
  /** Mode détente : vitesse réduite, plus de tolérance. */
  relaxed: boolean;
  touchButtons: 'auto' | 'on' | 'off';
}

const KEY = 'snow-run:settings:v1';

const defaults = (): Settings => ({
  music: true,
  sfx: true,
  quality: 'auto',
  ambiance: 'auto',
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  softLights: false,
  relaxed: false,
  touchButtons: 'auto',
});

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaults(), ...JSON.parse(raw) };
  } catch {
    /* stockage indisponible (navigation privée) : valeurs par défaut */
  }
  return defaults();
}

type Listener = (s: Settings, changed: keyof Settings) => void;

class SettingsStore {
  private state = load();
  private listeners = new Set<Listener>();

  get(): Readonly<Settings> {
    return this.state;
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]) {
    if (this.state[key] === value) return;
    this.state = { ...this.state, [key]: value };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* ignoré */
    }
    this.listeners.forEach((l) => l(this.state, key));
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export const settings = new SettingsStore();

const BEST_KEY = 'snow-run:best:v1';
export function loadBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
  } catch {
    return {};
  }
}
export function saveBest(id: string, score: number) {
  const best = loadBest();
  if ((best[id] ?? 0) >= score) return false;
  best[id] = score;
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    /* ignoré */
  }
  return true;
}
