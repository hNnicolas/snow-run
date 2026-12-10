import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  type Object3D,
  type Mesh,
  type SkinnedMesh,
  type Texture,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { profileFor, type QualityProfile, type QualityTier } from './Quality';

export type FrameCallback = (dt: number, time: number) => void;

/** Lowest dynamic render density: below this the image turns visibly soft. */
const MIN_PIXEL_RATIO = 0.8;

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(62, 1, 0.1, 2600);
  quality: QualityProfile;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bloomWanted = false;
  private callbacks: FrameCallback[] = [];
  private last = 0;
  private time = 0;
  private running = false;
  private fpsAcc = 0;
  private fpsFrames = 0;
  /** Dynamic resolution: share of the tier's pixel ratio currently rendered. */
  private scale = 1;
  private calm = 0;
  private floorHits = 0;
  /** Seconds left before frame times count: shaders still link and textures upload after a prewarm. */
  private grace = 0;
  onSlowFrames: (() => void) | null = null;
  onResize: ((w: number, h: number) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement, tier: QualityTier) {
    this.quality = profileFor(tier);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: tier !== 'low',
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.applyQuality(this.quality);
    window.addEventListener('resize', () => this.resize());
    screen.orientation?.addEventListener?.('change', () => setTimeout(() => this.resize(), 120));
    document.addEventListener('visibilitychange', () => {
      this.last = performance.now();
    });
    this.resize();
  }

  /** Pixels actually rendered per CSS pixel. */
  get pixelRatio() {
    return Math.max(Math.min(MIN_PIXEL_RATIO, this.quality.pixelRatio), this.quality.pixelRatio * this.scale);
  }

  applyQuality(q: QualityProfile) {
    this.quality = q;
    this.scale = 1;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = q.shadows > 0;
    this.setBloom(this.bloomWanted);
    this.resize();
  }

  /** Light changing mid-run: the composer stays, so enabling bloom never switches pipeline nor recompiles. */
  keepComposer = false;
  private bloomStrength = 0.55;

  setBloom(on: boolean, strength = this.bloomStrength) {
    this.bloomWanted = on;
    this.bloomStrength = strength;
    const active = on && this.quality.bloom;
    const composed = this.quality.bloom && (active || this.keepComposer);
    if (composed && !this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const size = this.renderer.getSize(new Vector2());
      // High threshold: only real lights bloom, not sunlit snow.
      this.bloomPass = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), strength, 0.45, 0.97);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.resize();
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = active;
      this.bloomPass.strength = strength;
    }
    if (!composed && this.composer) {
      // The composer frees its own targets, not the passes' (bloom mip chain).
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      // Post-processing pays per pixel several times over: capped density, blur at quarter size.
      const pr = Math.min(this.pixelRatio, 1.5);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.bloomPass?.setSize((w * pr) / 2, (h * pr) / 2);
    }
    this.onResize?.(w, h);
  }

  /**
   * Compiles every shader the scene can need, hidden pools included, so nothing compiles mid-run
   * the first time an onsen, a macaque or a monster comes into view. Programs are created now;
   * linking finishes in the background where the driver supports it.
   */
  prewarm(textures: Texture[] = []) {
    const hidden: Object3D[] = [];
    const maps = new Set(textures);
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
      // Bone textures too: created on first draw otherwise, when a skier comes into view.
      const skinned = o as SkinnedMesh;
      if (skinned.isSkinnedMesh) maps.add(skinned.skeleton.boneTexture ?? skinned.skeleton.computeBoneTexture().boneTexture!);
      const mats = (o as Mesh).material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture) maps.add(v as Texture);
      }
    });
    // Uploads now rather than on the first frame a texture shows up.
    for (const t of maps) if (t.image) this.renderer.initTexture(t);
    // Same target as the real frame: with post-processing, shaders output linear colour.
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null);
    const done = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(prev);
    for (const o of hidden) o.visible = false;
    this.grace = 2;
    this.fpsAcc = this.fpsFrames = 0;
    return done.catch(() => undefined);
  }

  onFrame(cb: FrameCallback) {
    this.callbacks.push(cb);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private tick() {
    const now = performance.now();
    const raw = (now - this.last) / 1000;
    const dt = Math.min(raw, 1 / 20);
    this.last = now;
    this.time += dt;
    for (const cb of this.callbacks) cb(dt, this.time);
    // Before drawing: resizing the canvas clears it, so the new size must be drawn in this same frame.
    this.monitor(raw);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  /**
   * Fill rate first: when frames run late the render resolution steps down (no shader rebuild),
   * and climbs back with headroom. Only at the floor does the tier itself drop.
   */
  private monitor(raw: number) {
    if (raw > 0.5) return;
    if (this.grace > 0) {
      this.grace -= raw;
      return;
    }
    this.fpsAcc += raw;
    this.fpsFrames++;
    if (this.fpsAcc < 1.5) return;
    const fps = this.fpsFrames / this.fpsAcc;
    const window = this.fpsAcc;
    this.fpsAcc = 0;
    this.fpsFrames = 0;
    const atFloor = this.pixelRatio <= Math.min(MIN_PIXEL_RATIO, this.quality.pixelRatio) + 1e-3;
    if (fps < 52) {
      this.calm = 0;
      if (!atFloor) {
        this.setScale(this.scale - 0.12);
        this.floorHits = 0;
      } else if (fps < 40 && ++this.floorHits >= 2) {
        this.floorHits = 0;
        this.onSlowFrames?.();
      }
    } else if (fps >= 57 && this.scale < 1) {
      this.calm += window;
      if (this.calm >= 6) {
        this.calm = 0;
        this.setScale(this.scale + 0.12);
      }
    }
  }

  private setScale(s: number) {
    const prev = this.pixelRatio;
    this.scale = Math.min(1, Math.max(0, s));
    if (Math.abs(this.pixelRatio - prev) < 1e-3) return;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.resize();
  }
}
