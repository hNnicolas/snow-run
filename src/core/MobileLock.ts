/**
 * Écran verrouillé sur mobile : plein écran dès le premier toucher, pas de défilement,
 * de zoom ni de « tirer pour rafraîchir », gestes de bord et « page précédente »
 * neutralisés, écran maintenu allumé pendant une descente.
 */
const EDGE = 32;

type WakeLock = { release(): Promise<void> };
type FullscreenRoot = HTMLElement & { webkitRequestFullscreen?: () => void };
type FullscreenDoc = Document & { webkitFullscreenElement?: Element | null };

export const isIOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone =
  window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export class MobileLock {
  private active = false;
  private wake: WakeLock | null = null;
  readonly touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  /** Geste « retour » du navigateur intercepté (balayage depuis le bord, bouton retour). */
  onBack: (() => void) | null = null;

  constructor() {
    if (!this.touch) return;
    const target = (e: Event) => e.target as Element | null;
    const inDialog = (e: Event) => target(e)?.closest?.('dialog') != null;
    const onControl = (e: Event) => target(e)?.closest?.('button, a, input, select, label') != null;
    const scrollable = (e: Event) => target(e)?.closest?.('dialog, .screen--scroll') != null;

    document.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length > 1 || (this.active && !inDialog(e)) || !scrollable(e)) e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length > 1) {
          e.preventDefault();
          return;
        }
        if (onControl(e) || inDialog(e)) return;
        const x = e.touches[0]?.clientX ?? EDGE;
        // Bords de l'écran : balayage « page précédente / suivante » de Safari et Chrome.
        if (x < EDGE || x > window.innerWidth - EDGE) e.preventDefault();
      },
      { passive: false },
    );
    for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'])
      document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('contextmenu', (e) => this.active && e.preventDefault());

    // Le plein écran exige un geste : on le redemande à chaque toucher tant qu'il n'est pas actif.
    document.addEventListener('pointerup', () => this.fullscreen(), true);
    document.addEventListener('visibilitychange', () => {
      if (this.active && document.visibilityState === 'visible') void this.keepAwake();
    });

    // Entrée d'historique tampon : un retour arrière la consomme au lieu de quitter le jeu.
    history.pushState({ snowRun: true }, '');
    window.addEventListener('popstate', () => {
      history.pushState({ snowRun: true }, '');
      this.onBack?.();
    });
  }

  get isFullscreen() {
    const doc = document as FullscreenDoc;
    return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement) || isStandalone;
  }

  fullscreen() {
    if (!this.touch || this.isFullscreen) return;
    const root = document.documentElement as FullscreenRoot;
    try {
      if (root.requestFullscreen) {
        root.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
      } else root.webkitRequestFullscreen?.();
    } catch {
      /* Plein écran refusé (iPhone) : l'écran d'accueil prend le relais. */
    }
  }

  enter() {
    this.active = true;
    document.body.classList.add('is-locked');
    void this.keepAwake();
    this.fullscreen();
  }

  exit() {
    this.active = false;
    document.body.classList.remove('is-locked');
    void this.wake?.release().catch(() => undefined);
    this.wake = null;
  }

  private async keepAwake() {
    const api = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } }).wakeLock;
    if (!api || this.wake) return;
    try {
      this.wake = await api.request('screen');
      (this.wake as unknown as EventTarget).addEventListener?.('release', () => (this.wake = null));
    } catch {
      this.wake = null;
    }
  }
}
