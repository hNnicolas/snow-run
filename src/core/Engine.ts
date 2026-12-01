import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { profileFor, type QualityProfile, type QualityTier } from './Quality';

export type FrameCallback = (dt: number, time: number) => void;

/** Moteur de rendu : renderer, caméra, post-traitement optionnel et boucle. */
export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(62, 1, 0.1, 2000);
  quality: QualityProfile;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bloomWanted = false;
  private callbacks: FrameCallback[] = [];
  private last = 0;
  private time = 0;
  private running = false;
  /** Moniteur de framerate pour la qualité adaptative. */
  private fpsAcc = 0;
  private fpsFrames = 0;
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

  applyQuality(q: QualityProfile) {
    this.quality = q;
    this.renderer.setPixelRatio(q.pixelRatio);
    this.renderer.shadowMap.enabled = q.shadows > 0;
    this.setBloom(this.bloomWanted);
    this.resize();
  }

  /** Le bloom n'est actif que si la qualité le permet ET que l'ambiance le demande. */
  setBloom(on: boolean, strength = 0.55) {
    this.bloomWanted = on;
    const active = on && this.quality.bloom;
    if (active && !this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const size = this.renderer.getSize(new Vector2());
      // Bloom calculé à demi-résolution : quasi invisible à l'œil, deux fois moins coûteux.
      this.bloomPass = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), strength, 0.5, 0.82);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.resize();
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = active;
      this.bloomPass.strength = strength;
    }
    if (!active && this.composer) {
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
      this.composer.setPixelRatio(this.quality.pixelRatio);
      this.composer.setSize(w, h);
    }
    this.onResize?.(w, h);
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
    // dt borné : un onglet en arrière-plan ne doit pas téléporter le joueur.
    const raw = (now - this.last) / 1000;
    const dt = Math.min(raw, 1 / 20);
    this.last = now;
    this.time += dt;
    for (const cb of this.callbacks) cb(dt, this.time);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.monitor(raw);
  }

  /** Si la moyenne passe sous ~40 fps pendant 4 s, on prévient (qualité adaptative). */
  private monitor(raw: number) {
    if (raw > 0.5) return; // pause / onglet caché
    this.fpsAcc += raw;
    this.fpsFrames++;
    if (this.fpsAcc >= 4) {
      const fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      if (fps < 40) this.onSlowFrames?.();
    }
  }
}
