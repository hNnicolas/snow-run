export type Action = 'left' | 'right' | 'jump' | 'crouch' | 'pause';

export class Input {
  private listeners = new Set<(a: Action) => void>();
  enabled = false;
  private start: { x: number; y: number; t: number; id: number; fired: boolean } | null = null;

  constructor(surface: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('dialog')) return;
      const map: Record<string, Action> = {
        ArrowLeft: 'left', KeyA: 'left',
        ArrowRight: 'right', KeyD: 'right',
        ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
        ArrowDown: 'crouch', KeyS: 'crouch',
        Escape: 'pause', KeyP: 'pause',
      };
      const a = map[e.code];
      if (!a || !this.enabled) return;
      e.preventDefault();
      this.emit(a);
    });

    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType === 'mouse') return;
      this.start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, fired: false };
    });
    surface.addEventListener('pointermove', (e) => {
      const s = this.start;
      if (!s || s.id !== e.pointerId || s.fired) return;
      if (this.swipe(e.clientX - s.x, e.clientY - s.y)) s.fired = true;
    });
    const end = (e: PointerEvent) => {
      const s = this.start;
      if (!s || s.id !== e.pointerId) return;
      if (!s.fired) this.swipe(e.clientX - s.x, e.clientY - s.y);
      this.start = null;
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', () => (this.start = null));
  }

  private swipe(dx: number, dy: number) {
    const min = Math.max(24, Math.min(window.innerWidth, window.innerHeight) * 0.045);
    if (Math.abs(dx) < min && Math.abs(dy) < min) return false;
    if (Math.abs(dx) > Math.abs(dy)) this.emit(dx < 0 ? 'left' : 'right');
    else this.emit(dy < 0 ? 'jump' : 'crouch');
    return true;
  }

  /** Boutons tactiles (et tout bouton portant data-action). */
  bindButtons(root: HTMLElement) {
    root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b) => {
      const a = b.dataset.action as Action;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.enabled) this.emit(a);
      });
      b.addEventListener('click', (e) => {
        if ((e as PointerEvent).pointerType === '' || e.detail === 0) this.emit(a);
      });
    });
  }

  on(cb: (a: Action) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(a: Action) {
    this.listeners.forEach((l) => l(a));
  }
}
