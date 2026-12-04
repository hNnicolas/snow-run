import { AnimationMixer, Box3, Group, LoopRepeat, Vector3, type AnimationAction, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { inject } from '../shaders/inject';
import furCutout from '../shaders/fragment/fur-cutout.glsl?raw';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assets } from '../core/Assets';
import { curveTree } from './CurvedWorld';

export type MonkeyPose = 'Sitting' | 'Idling' | 'Freezing';

export interface MonkeySlot {
  s: number;
  pos: Vector3;
  yaw: number;
  pose: MonkeyPose;
}

const POOL = 14;
/** Larger than life: readable at full speed. */
export const MACAQUE_HEIGHT = 1.4;

interface Monkey {
  root: Object3D;
  mixer: AnimationMixer;
  actions: Map<string, AnimationAction>;
  slot: MonkeySlot | null;
}

export class MonkeyTroop {
  readonly group = new Group();
  private pool: Monkey[] = [];

  constructor(private slots: MonkeySlot[]) {
    const asset = assets.creature('macaque');
    asset.scene.traverse((o) => {
      const mat = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (!mat || !(o as Mesh).isMesh) return;
      if (mat.userData.cutout) return;
      mat.userData.cutout = true;
      mat.transparent = false;
      mat.emissiveIntensity = 0.35;
      mat.roughness = 0.9;
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = inject(shader.fragmentShader, 'map_fragment', furCutout);
      };
      mat.customProgramCacheKey = () => 'macaque-cutout';
      mat.needsUpdate = true;
    });
    const probe = cloneSkinned(asset.scene);
    probe.updateMatrixWorld(true);
    const size = new Box3().setFromObject(probe).getSize(new Vector3());
    const k = MACAQUE_HEIGHT / Math.max(size.y, 0.01);
    for (let i = 0; i < POOL; i++) {
      const model = cloneSkinned(asset.scene);
      model.scale.setScalar(k);
      // No shadow pass for the skinned troop: bathers sit in the water, the cost is a second skinning.
      model.traverse((o) => {
        o.frustumCulled = false;
      });
      const root = new Group();
      root.add(model);
      root.visible = false;
      const mixer = new AnimationMixer(model);
      const actions = new Map<string, AnimationAction>();
      for (const clip of asset.clips) actions.set(clip.name, mixer.clipAction(clip).setLoop(LoopRepeat, Infinity));
      this.pool.push({ root, mixer, actions, slot: null });
      this.group.add(root);
    }
    curveTree(this.group);
  }

  update(dt: number, s: number) {
    const near = this.slots.filter((m) => m.s > s - 25 && m.s < s + 140);
    for (const m of this.pool) if (m.slot && !near.includes(m.slot)) this.release(m);
    for (const slot of near) {
      if (this.pool.some((m) => m.slot === slot)) continue;
      const free = this.pool.find((m) => !m.slot);
      if (!free) break;
      free.slot = slot;
      free.root.position.copy(slot.pos);
      free.root.rotation.y = slot.yaw;
      free.root.visible = true;
      const action = free.actions.get(slot.pose) ?? free.actions.values().next().value;
      action?.reset().play();
      free.mixer.setTime(Math.random() * 3);
    }
    for (const m of this.pool) if (m.slot) m.mixer.update(dt);
  }

  private release(m: Monkey) {
    m.slot = null;
    m.root.visible = false;
    m.mixer.stopAllAction();
  }

  dispose() {
    for (const m of this.pool) m.mixer.stopAllAction();
    this.group.clear();
  }
}
