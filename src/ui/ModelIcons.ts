import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { assets, type ProtoName, type ProtoPart } from '../core/Assets';
import { goldMaterial } from '../world/props';
import { fit } from './GearPreview';

const SIZE = 96;

const group = (parts: ProtoPart[], rx = 0, ry = 0.5) => {
  const g = new Group();
  for (const p of parts) g.add(new Mesh(p.geometry, p.material));
  g.rotation.set(rx, ry, 0);
  return g;
};
const model = (name: ProtoName, rx = 0, ry = 0.5) => group(assets.proto(name).parts, rx, ry);

/** Icônes des bonus, objets et monnaies : le modèle utilisé en jeu, vu de trois quarts. */
const ICONS: Record<string, () => Object3D> = {
  magnet: () => model('magnet', -Math.PI / 2 + 0.3, 0.4),
  sleigh: () => model('santa-sleigh', 0.25, 2.4),
  boots: () => model('boots', 0.2, 0.7),
  double: () => model('gold-coin', 0.1, 0.35),
  rescue: () => model('sled', 0.35, 0.8),
  headstart: () => model('reindeer', 0.15, 1.1),
  gift: () => group(assets.mystery(), 0.3, 0.6),
  flakes: () => group(assets.proto('snowflake-a').parts.map((p) => ({ geometry: p.geometry, material: goldMaterial })), 0.1, 0.3),
  gems: () => model('gem', 0.9, 0.4),
  swap: () => model('gem', 0.9, 0.4),
};

/**
 * Rend chaque icône une fois et l'applique aux pastilles `.shop__icon--*` (boutique, HUD, récompenses).
 * Sans WebGL, les pastilles gardent leur symbole de secours.
 */
export function renderModelIcons() {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return;
  }
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x8899bb, 2.4));
  const sun = new DirectionalLight(0xffffff, 3);
  sun.position.set(2, 3, 4);
  scene.add(sun);
  const camera = new PerspectiveCamera(28, 1, 0.01, 50);
  const rules: string[] = [];
  for (const [key, build] of Object.entries(ICONS)) {
    const obj = build();
    fit(obj, camera);
    // Cadrage serré : l'objet remplit la pastille.
    camera.position.multiplyScalar(0.72);
    scene.add(obj);
    renderer.render(scene, camera);
    rules.push(`.shop__icon--${key}{background:url(${renderer.domElement.toDataURL('image/webp', 0.9)}) center/100% no-repeat,radial-gradient(circle,#ffffff 0,#dbe7f6 70%)}`);
    scene.remove(obj);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  const style = document.createElement('style');
  // ×2 et ⇄ restent en pastille de coin : ils disent ce que fait l'objet.
  style.textContent = `${rules.join('\n')}
.shop__icon{position:relative}
.shop__item .shop__icon,.streak__cell .shop__icon{width:44px;height:44px}
.power .shop__icon{width:28px;height:28px}
.shop__icon:not(.shop__icon--double):not(.shop__icon--swap)::after{content:none}
.shop__icon--double::after,.shop__icon--swap::after{position:absolute;right:-6px;bottom:-4px;font-size:.6rem;line-height:1;padding:1px 3px;border-radius:6px;background:#1f9d55;color:#fff}`;
  document.head.append(style);
}
