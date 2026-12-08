import {
  ACESFilmicToneMapping,
  Box3,
  CircleGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { assets } from '../core/Assets';
import type { Pose, Rig } from '../game/Rig';

const FRONT = Math.PI - 0.35;
/** A snowboarder rides sideways: turned so the face and chest meet the camera. */
const BOARD_FRONT = -Math.PI / 2 + 0.45;
const STILL: Pose = { lean: 0, tuck: 0, crouch: 0, air: false, speed: 0, spin: 0 };
const ZOOM_MIN = 0.3;

/** Studio turntable: drag to turn and tilt, wheel / pinch / + − to zoom toward the face. */
export class TryOn {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.05, 30);
  private rig: Rig | null = null;
  private yaw = FRONT;
  private pitch = 0.12;
  private zoom = 1;
  private spin = 0;
  private carve = false;
  private t = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private raf = 0;
  private last = 0;
  private center = new Vector3();
  private face = new Vector3();
  private head: Object3D | null = null;
  private height = 1;
  private target = new Vector3();
  private ground: Mesh;

  constructor(private stage: HTMLElement, private reducedMotion: () => boolean) {
    this.scene.add(new HemisphereLight(0xfff4ea, 0x8ea3c4, 1.4));
    const key = new DirectionalLight(0xfff0dd, 2.6);
    key.position.set(-2, 4, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.5, bottom: -0.5, near: 0.5, far: 12 });
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    // Cool back light: the silhouette and the suit's padding stand out.
    const rim = new DirectionalLight(0xbfd8ff, 2.2);
    rim.position.set(2.5, 2, -3);
    this.scene.add(rim);
    this.ground = new Mesh(new CircleGeometry(1.6, 48).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.28 }));
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    stage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.yaw += e.key === 'ArrowLeft' ? -0.35 : 0.35;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') this.tilt(e.key === 'ArrowUp' ? 0.1 : -0.1);
      else if (e.key === '+' || e.key === '=') this.zoomBy(0.85);
      else if (e.key === '-' || e.key === '_') this.zoomBy(1 / 0.85);
      else return;
      e.preventDefault();
    });
  }

  /** false without WebGL: the dialog still works, no preview. `carve`: the rider leans through turns. */
  start(rig: Rig, carve = false) {
    if (!this.renderer && !this.createRenderer()) return false;
    this.carve = carve;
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

  private createRenderer() {
    try {
      this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return false;
    }
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    const canvas = r.domElement;
    canvas.className = 'tryon__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
      this.pinch = this.spread();
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      if (this.pointers.size > 1) {
        p.x = e.clientX;
        p.y = e.clientY;
        const d = this.spread();
        if (this.pinch > 0 && d > 0) this.zoomBy(this.pinch / d);
        this.pinch = d;
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      this.yaw += dx * 0.012;
      this.spin = dx * 0.6;
      this.tilt(dy * 0.006);
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = this.spread();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(e.deltaY * 0.0015));
      },
      { passive: false },
    );
    this.stage.append(canvas);
    return true;
  }

  private spread() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private tilt(d: number) {
    this.pitch = Math.min(0.6, Math.max(-0.1, this.pitch + d));
  }

  private zoomBy(k: number) {
    this.zoom = Math.min(1, Math.max(ZOOM_MIN, this.zoom * k));
  }

  private setRig(rig: Rig) {
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = rig;
    this.yaw = rig.discipline === 'board' ? BOARD_FRONT : FRONT;
    this.pitch = 0.12;
    this.zoom = 1;
    this.t = 0;
    rig.root.position.set(0, 0, 0);
    rig.root.traverse((o) => (o.castShadow = true));
    this.scene.add(rig.root);
    this.scene.environment = assets.textures.env.day ?? null;
    this.scene.environmentIntensity = 0.5;
    rig.update(0.5, STILL, true);
    rig.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(rig.root, true);
    this.height = Math.max(0.5, box.max.y - box.min.y);
    box.getCenter(this.center);
    this.center.x = this.center.z = 0;
    this.head = rig.root.getObjectByName('Head') ?? null;
    this.face.set(0, box.max.y - this.height * 0.12, 0);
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
    const still = this.reducedMotion();
    this.t += dt;
    if (!this.pointers.size) {
      this.spin *= Math.exp(-3 * dt);
      this.yaw += (still ? 0 : 0.35 + this.spin) * dt;
    }
    if (this.rig) {
      const pose = this.carve && !still ? { ...STILL, lean: Math.sin(this.t * 0.9) * 0.35, speed: 0.3 } : STILL;
      this.rig.update(dt, pose, still);
      this.rig.root.rotation.y = this.yaw;
    }
    // Zooming in slides the aim from the whole body up to the face, following the head as it turns.
    if (this.head) this.head.getWorldPosition(this.face);
    const k = (1 - this.zoom) / (1 - ZOOM_MIN);
    this.target.lerpVectors(this.center, this.face, k);
    const dist = (this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360))) * 1.3 * this.zoom;
    this.camera.position.set(this.target.x, this.target.y + Math.sin(this.pitch) * dist, this.target.z + Math.cos(this.pitch) * dist);
    this.camera.lookAt(this.target);
    const r = this.renderer!;
    if (this.stage.clientWidth && r.domElement.width !== Math.round(this.stage.clientWidth * r.getPixelRatio())) this.resize();
    r.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };
}
