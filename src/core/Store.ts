/** In-app purchases. None on web; the iOS app (Capacitor) plugs StoreKit via `setStore`. Apple requires IAP for digital goods. */
export interface GemPack {
  /** Same id as App Store Connect. */
  id: string;
  gems: number;
  extra: number;
}

export const GEM_PACKS: GemPack[] = [
  { id: 'snowrun.gems.small', gems: 50, extra: 0 },
  { id: 'snowrun.gems.medium', gems: 150, extra: 20 },
  { id: 'snowrun.gems.large', gems: 400, extra: 35 },
];

export interface StoreProvider {
  readonly available: boolean;
  /** Localized price, null offline. */
  price(id: string): string | null;
  /** Resolves with gems to credit after receipt validation, 0 if cancelled. */
  buy(id: string): Promise<number>;
  /** Restore non-consumables (Apple requirement). */
  restore(): Promise<void>;
}

class WebStore implements StoreProvider {
  readonly available = false;
  price() {
    return null;
  }
  async buy() {
    return 0;
  }
  async restore() {}
}

export let store: StoreProvider = new WebStore();

export function setStore(s: StoreProvider) {
  store = s;
}
