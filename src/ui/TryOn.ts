import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Pose, Rig } from '../game/Rig';

/** Trois-quarts face : le rider regarde vers -z en jeu. */
const FRONT = Math.PI - 0.35;
const POSE: Pose = { lean: 0, tuck: 0, crouch: 0, air: false, speed: 0, spin: 0 };

/** Essayage en boutique : le rider équipé de l'article, à tourner au doigt, à la souris ou aux flèches. */
export class TryOn {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.05, 30);
  private rig: Rig | null = null;
  private yaw = FRONT;
  private spin = 0;
  private drag: { id: number; x: number } | null = null;
  private raf = 0;
  private last = 0;

  constructor(private stage: HTMLElement, private reducedMotion: () => boolean) {
    this.scene.add(new HemisphereLight(0xffffff, 0x8899bb, 2.2));
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(2, 4, 3);
    this.scene.add(sun);
    stage.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      this.yaw += e.key === 'ArrowLeft' ? -0.35 : 0.35;
    });
  }

  /** false si WebGL manque : le dialogue reste utilisable sans aperçu. */
  start(rig: Rig) {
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
      canvas.className = 'tryon__canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener('pointerdown', (e) => {
        this.drag = { id: e.pointerId, x: e.clientX };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!this.drag || this.drag.id !== e.pointerId) return;
        const dx = e.clientX - this.drag.x;
        this.drag.x = e.clientX;
        this.yaw += dx * 0.012;
        this.spin = dx * 0.6;
      });
      const end = () => (this.drag = null);
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      this.stage.append(canvas);
    }
    this.setRig(rig);
    this.resize();
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.loop);
    return true;
  }

  stop() {
    cancelAnimationFrame(this.raf);
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
  }

  private setRig(rig: Rig) {
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = rig;
    this.yaw = FRONT;
    rig.root.position.set(0, 0, 0);
    this.scene.add(rig.root);
    rig.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(rig.root);
    const h = Math.max(0.5, box.max.y - box.min.y);
    const center = box.getCenter(new Vector3());
    const dist = h / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) * 1.35;
    this.camera.position.set(center.x, center.y + h * 0.08, center.z + dist);
    this.camera.lookAt(center.x, center.y, center.z);
  }

  private resize() {
    const w = this.stage.clientWidth || 260;
    const h = this.stage.clientHeight || 300;
    this.renderer!.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.drag) {
      this.spin *= Math.exp(-3 * dt);
      this.yaw += (this.reducedMotion() ? 0 : 0.4 + this.spin) * dt;
    }
    if (this.rig) {
      this.rig.update(dt, POSE, this.reducedMotion());
      this.rig.root.rotation.y = this.yaw;
    }
    const r = this.renderer!;
    if (this.stage.clientWidth && r.domElement.width !== Math.round(this.stage.clientWidth * r.getPixelRatio())) this.resize();
    r.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };
}
