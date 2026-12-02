/**
 * Verrouillage de l'écran pendant une descente sur mobile : pas de défilement, de zoom,
 * de « tirer pour rafraîchir » ni de retour arrière par balayage depuis le bord,
 * plein écran quand le navigateur le permet et écran maintenu allumé.
 */
const EDGE = 28;

type WakeLock = { release(): Promise<void> };

export class MobileLock {
  private active = false;
  private wake: WakeLock | null = null;
  private readonly touch = window.matchMedia('(pointer: coarse)').matches;

  constructor() {
    const inDialog = (e: Event) => (e.target as Element | null)?.closest?.('dialog') != null;
    const onControl = (e: Event) => (e.target as Element | null)?.closest?.('button, a, input, select') != null;
    document.addEventListener(
      'touchmove',
      (e) => {
        if (this.active && !inDialog(e)) e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active || inDialog(e) || onControl(e) || e.touches.length > 1) {
          if (this.active && e.touches.length > 1) e.preventDefault();
          return;
        }
        const x = e.touches[0]?.clientX ?? EDGE;
        // Bords de l'écran : geste « page précédente » de Safari et Chrome.
        if (x < EDGE || x > window.innerWidth - EDGE) e.preventDefault();
      },
      { passive: false },
    );
    for (const type of ['gesturestart', 'gesturechange', 'contextmenu', 'selectstart'])
      document.addEventListener(type, (e) => this.active && e.preventDefault());
    document.addEventListener('visibilitychange', () => {
      if (this.active && document.visibilityState === 'visible') void this.keepAwake();
    });
  }

  enter() {
    this.active = true;
    document.body.classList.add('is-locked');
    void this.keepAwake();
    if (!this.touch || document.fullscreenElement) return;
    const root = document.documentElement;
    root.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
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
