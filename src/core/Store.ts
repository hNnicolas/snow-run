/**
 * Achats intégrés. Le web n'en propose pas : l'app iOS (Capacitor) fournira une implémentation
 * StoreKit via `setStore`, et Apple impose l'IAP pour tout contenu numérique.
 */
export interface GemPack {
  /** Identifiant produit, identique dans App Store Connect. */
  id: string;
  gems: number;
  /** Pourcentage de gemmes offertes, affiché sur la carte. */
  extra: number;
}

export const GEM_PACKS: GemPack[] = [
  { id: 'snowrun.gems.small', gems: 50, extra: 0 },
  { id: 'snowrun.gems.medium', gems: 150, extra: 20 },
  { id: 'snowrun.gems.large', gems: 400, extra: 35 },
];

export interface StoreProvider {
  readonly available: boolean;
  /** Prix localisé renvoyé par la boutique (ex. « 0,99 € »), ou null hors ligne. */
  price(id: string): string | null;
  /** Résout avec les gemmes à créditer après validation du reçu, 0 si annulé. */
  buy(id: string): Promise<number>;
  /** Restauration des achats non consommables (exigée par Apple). */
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
