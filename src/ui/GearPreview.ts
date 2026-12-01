import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { GearItem } from '../game/Gear';
import { buildBeanie, buildSki, propMaterialNoSnow } from '../world/props';

const BASE = `${import.meta.env.BASE_URL}assets/models/gear/`;
const SIZE = 192;

/**
 * Vignettes 3D de l'équipement, rendues une fois par objet dans un petit renderer dédié.
 * Snowboard, masque et veste : modèles glTF CC0 ; skis et bonnet : les modèles portés en jeu.
 */
class GearPreview {
  private cache = new Map<string, string>();
  private models: Record<'board' | 'goggles' | 'suit', Object3D> | null = null;
  private loading: Promise<void> | null = null;

  get ready() {
    return this.models !== null;
  }

  url(id: string) {
    return this.cache.get(id) ?? null;
  }

  load() {
    this.loading ??= (async () => {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const [board, goggles, suit] = await Promise.all(
        ['snowboard', 'goggles', 'jacket'].map((n) => loader.loadAsync(`${BASE}${n}.glb`).then((g) => g.scene)),
      );
      this.models = { board, goggles, suit };
    })();
    return this.loading;
  }

  /** Rend toutes les vignettes manquantes ; renvoie true si de nouvelles images sont prêtes. */
  renderAll(items: GearItem[]) {
    if (!this.models) return false;
    const todo = items.filter((g) => !this.cache.has(g.id));
    if (!todo.length) return false;
    const canvas = document.createElement('canvas');
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    const scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x8899bb, 2.4));
    const sun = new DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 3, 4);
    scene.add(sun);
    const camera = new PerspectiveCamera(28, 1, 0.01, 50);
    for (const g of todo) {
      const obj = this.build(g);
      fit(obj, camera);
      scene.add(obj);
      renderer.render(scene, camera);
      this.cache.set(g.id, canvas.toDataURL('image/webp', 0.85));
      scene.remove(obj);
    }
    renderer.dispose();
    renderer.forceContextLoss();
    return true;
  }

  private build(g: GearItem): Object3D {
    const m = this.models!;
    const root = new Group();
    const accent = g.accent ?? g.color;
    if (g.slot === 'skis') {
      // Paire debout, semelles vers l'arrière : on voit le dessus coloré.
      for (const x of [-0.16, 0.16]) {
        const ski = new Mesh(buildSki(g.color), propMaterialNoSnow);
        ski.position.x = x;
        ski.scale.set(1.6, 1.6, 1);
        root.add(ski);
      }
      root.rotation.set(-1.25, 0.35, -0.35);
    } else if (g.slot === 'beanie') {
      root.add(new Mesh(buildBeanie(g.color), propMaterialNoSnow));
      root.rotation.set(0.25, 0.5, 0);
    } else {
      const src = m[g.slot === 'suit' ? 'suit' : g.slot === 'goggles' ? 'goggles' : 'board'];
      const copy = src.clone(true);
      copy.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const mat = (mesh.material as MeshStandardMaterial).clone();
        mat.metalness = 0.1;
        mat.map = null;
        // Matériaux des modèles d'origine : couleur principale et accent selon l'objet.
        if (g.slot === 'board') mat.color.setHex(mat.name === 'Material.002' ? g.color : accent === g.color ? 0x1b1b1f : accent);
        if (g.slot === 'goggles') mat.color.setHex(mat.name === 'Material.016' ? g.color : 0x1b1b1f);
        if (g.slot === 'suit') mat.color.set(new Color(g.price === 0 ? 0x5b6b88 : g.color));
        mat.roughness = g.slot === 'goggles' && mat.name === 'Material.016' ? 0.15 : 0.6;
        mesh.material = mat;
      });
      root.add(copy);
      if (g.slot === 'board') root.rotation.set(0.9, 0.6, 0.5);
      if (g.slot === 'goggles') root.rotation.set(0.15, 0.5, 0);
      if (g.slot === 'suit') root.rotation.set(0, 0.45, 0);
    }
    return root;
  }
}

/** Cadre l'objet au centre de la vignette. */
function fit(obj: Object3D, camera: PerspectiveCamera) {
  obj.updateMatrixWorld(true);
  const box = new Box3().setFromObject(obj);
  const center = box.getCenter(new Vector3());
  const radius = box.getSize(new Vector3()).length() / 2 || 1;
  obj.position.sub(center);
  const dist = radius / Math.sin((camera.fov * Math.PI) / 360);
  camera.position.set(0, radius * 0.25, dist * 0.95);
  camera.lookAt(0, 0, 0);
  camera.near = dist / 20;
  camera.far = dist * 4;
  camera.updateProjectionMatrix();
}

export const gearPreview = new GearPreview();
