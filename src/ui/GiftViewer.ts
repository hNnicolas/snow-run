import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PointLight,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { assets } from '../core/Assets';

/**
 * Boîte mystère en 3D dans le dialogue des cadeaux : le modèle glTF du jeu,
 * qu'on fait tourner au doigt ou à la souris, et qui saute à l'ouverture.
 */
export class GiftViewer {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.1, 20);
  private box = new Group();
  private yaw = 0.6;
  private pitch = 0.25;
  private spin = 0;
  private drag: { id: number; x: number; y: number } | null = null;
  private raf = 0;
  private last = 0;
  private popT = -1;
  private onDone: (() => void) | null = null;

  constructor(private stage: HTMLElement, private reducedMotion: () => boolean) {
    this.scene.add(new HemisphereLight(0xffffff, 0x6a5a9a, 2));
    const sun = new DirectionalLight(0xffffff, 2.6);
    sun.position.set(2, 4, 3);
    const rim = new PointLight(0xffd24a, 6, 8);
    rim.position.set(-1.5, 1, -1.5);
    this.scene.add(sun, rim, this.box);
    this.camera.position.set(0, 0.25, 3.4);
    this.camera.lookAt(0, 0.05, 0);
  }

  /** Crée le rendu ; false si WebGL ou le modèle manquent (la boîte CSS reste affichée). */
  start() {
    const parts = assets.mystery();
    if (!parts.length) return false;
    if (!this.renderer) {
      try {
        this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        return false;
      }
      this.renderer.outputColorSpace = SRGBColorSpace;
      this.renderer.toneMapping = ACESFilmicToneMapping;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      const canvas = this.renderer.domElement;
      canvas.className = 'gift__canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener('pointerdown', (e) => {
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!this.drag || this.drag.id !== e.pointerId) return;
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        this.yaw += dx * 0.012;
        this.pitch = Math.max(-0.6, Math.min(0.9, this.pitch + dy * 0.008));
        this.spin = dx * 0.6;
      });
      const end = () => (this.drag = null);
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      for (const p of parts) this.box.add(new Mesh(p.geometry, p.material));
    }
    this.stage.classList.add('has-3d');
    this.stage.prepend(this.renderer.domElement);
    this.reset();
    this.resize();
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.loop);
    return true;
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.stage.classList.remove('has-3d');
    this.renderer?.domElement.remove();
  }

  /** Nouveau cadeau : boîte fermée au centre. */
  reset() {
    this.popT = -1;
    this.onDone = null;
    this.box.visible = true;
    this.box.scale.setScalar(1);
    this.box.position.set(0, 0, 0);
  }

  /** Animation d'ouverture : secousse, bond, puis la boîte s'efface. */
  pop(done: () => void) {
    if (this.reducedMotion()) {
      this.box.visible = false;
      done();
      return;
    }
    this.popT = 0;
    this.onDone = done;
  }

  private resize() {
    const r = this.renderer!;
    const w = this.stage.clientWidth || 260;
    const h = this.stage.clientHeight || 170;
    r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.drag) {
      this.spin *= Math.exp(-3 * dt);
      this.yaw += (this.reducedMotion() ? 0 : 0.5 + this.spin) * dt;
    }
    if (this.popT >= 0) {
      this.popT += dt;
      const t = this.popT;
      if (t < 0.45) this.box.position.x = Math.sin(t * 60) * 0.06;
      else {
        const u = Math.min(1, (t - 0.45) / 0.35);
        this.box.position.set(0, u * 0.5, 0);
        this.box.scale.setScalar(1 + u * 0.4 - u * u * 1.4);
        this.yaw += dt * 12;
        if (u >= 1 && this.onDone) {
          this.box.visible = false;
          const cb = this.onDone;
          this.onDone = null;
          cb();
        }
      }
    }
    this.box.rotation.set(this.pitch, this.yaw, 0);
    if (this.stage.clientWidth && this.renderer!.domElement.width !== Math.round(this.stage.clientWidth * this.renderer!.getPixelRatio())) this.resize();
    this.renderer!.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };
}
