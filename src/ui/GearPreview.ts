import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { assets } from '../core/Assets';
import { NO_HAT, type GearItem } from '../game/Gear';
import { boardModel, gogglesModel, hatModel, skiModel, vestModel } from '../game/GearModels';

const SIZE = 192;

class GearPreview {
  private cache = new Map<string, string>();

  private loaded = false;

  get ready() {
    return this.loaded;
  }

  url(id: string) {
    return this.cache.get(id) ?? null;
  }

  load() {
    return assets.loadHeadwear().then(
      () => void (this.loaded = true),
      () => void (this.loaded = true),
    );
  }

  renderAll(items: GearItem[]) {
    const todo = items.filter((g) => !this.cache.has(g.id) && g.id !== NO_HAT && (!g.model || assets.hasGear(g.model)));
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
    const root = new Group();
    if (g.slot === 'skis') {
      for (const x of [-0.16, 0.16]) {
        const ski = skiModel(g, 1.9);
        ski.position.x = x;
        ski.scale.set(1.6, 1.6, 1);
        root.add(ski);
      }
      root.rotation.set(-1.25, 0.35, -0.35);
    } else if (g.slot === 'beanie') {
      root.add(hatModel(g, 0.4));
      // The bow is worn at the back of the head.
      root.rotation.set(0.25, g.model === 'hair-bow' ? Math.PI + 0.5 : 0.5, 0);
    } else if (g.slot === 'board') {
      root.add(boardModel(g, 1.5));
      root.rotation.set(0.9, 0.6, 0.5);
    } else if (g.slot === 'goggles') {
      root.add(gogglesModel(g, 0.3));
      root.rotation.set(0.15, 0.5, 0);
    } else {
      root.add(vestModel(g.price === 0 ? { ...g, color: 0x5b6b88, accent: undefined } : g, new Vector3(0.5, 0.6, 0.32)));
      root.rotation.set(0, 0.45, 0);
    }
    return root;
  }
}

export function fit(obj: Object3D, camera: PerspectiveCamera) {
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
