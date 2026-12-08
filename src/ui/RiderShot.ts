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

const W = 240;
const H = 200;
const CARVE: Pose = { lean: 0.55, tuck: 0.35, crouch: 0, air: false, speed: 0.5, spin: 0 };

let renderer: WebGLRenderer | null | undefined;
const scene = new Scene();
const camera = new PerspectiveCamera(30, W / H, 0.05, 40);
scene.add(new HemisphereLight(0xffffff, 0x8899bb, 2.2));
const sun = new DirectionalLight(0xffffff, 2.6);
sun.position.set(-2, 4, 3);
scene.add(sun);

/** Still image of a rig mid-carve, three-quarter front view. Null without WebGL. */
export function riderShot(rig: Rig): string | null {
  if (renderer === undefined) {
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      // Supersampled: the card shows it scaled down, edges and faces stay crisp.
      renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.5, 3));
      renderer.setSize(W, H, false);
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.toneMapping = ACESFilmicToneMapping;
    } catch {
      renderer = null;
    }
  }
  if (!renderer) return null;
  // Damped pose: a few large steps settle it.
  for (let i = 0; i < 8; i++) rig.update(0.25, CARVE, true);
  // Gear seen along its length: skier three-quarter side, snowboarder facing the camera.
  rig.root.rotation.y = rig.discipline === 'ski' ? Math.PI - 1.05 : Math.PI / 2 - 0.35;
  scene.add(rig.root);
  rig.root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(rig.root);
  const c = box.getCenter(new Vector3());
  const h = Math.max(0.5, box.max.y - box.min.y);
  const dist = (h / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.12;
  camera.position.set(c.x, c.y + h * 0.3, c.z + dist);
  camera.lookAt(c);
  renderer.render(scene, camera);
  scene.remove(rig.root);
  rig.dispose();
  return renderer.domElement.toDataURL('image/webp', 0.9);
}
