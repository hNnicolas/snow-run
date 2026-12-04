import { AnimationMixer, Box3, Group, Vector3, type Object3D, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type AnimationAction, type SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { defaultGear } from './Gear';
import { boardModel, skiModel } from './GearModels';
import { assets } from '../core/Assets';
import { Footprints } from '../fx/Footprints';
import { damp } from '../util/math';
import { curveTree } from '../world/CurvedWorld';
import { LANE_WIDTH, type Track } from '../world/Track';
import type { Player } from './Player';
import { Rig } from './Rig';

const YETI_COLORS: Record<string, number> = {
  Yeti_Main: 0xf1f5fb,
  Yeti_Secondary: 0x6f97c4,
  Eye_White: 0xffffff,
  Eye_Black: 0x101218,
  Yeti_Teeth: 0xfff1d6,
  Tongue: 0xb8435f,
};

type CreatureName = 'yeti' | 'oni' | 'samurai-oni' | 'snowboarder' | 'ski-instructor';

const CLIPS = { run: 'Run', punch: 'Punch', idle: 'Idle' };

/** `modelHeight` 0: measured on the posed skeleton (skinned Box3 needs the precise pass). */
function buildCreature(name: CreatureName, colors: Record<string, number>, height: number, modelHeight: number, minY = 0, yaw = Math.PI, clips = CLIPS) {
  const asset = assets.creature(name);
  const model = cloneSkinned(asset.scene);
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[];
    const recolored = mats.map((m) => {
      const c = m.clone();
      if (colors[m.name] !== undefined) c.color.setHex(colors[m.name]);
      c.metalness = 0;
      c.roughness = 0.85;
      if (!c.emissiveMap) c.emissive.setHex(0);
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? recolored : recolored[0];
  });
  if (!modelHeight) {
    model.updateMatrixWorld(true);
    model.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && (o as SkinnedMesh).skeleton.update());
    const box = new Box3().setFromObject(model, true);
    modelHeight = box.max.y - box.min.y || 1;
    minY = box.min.y;
  }
  model.scale.setScalar(height / modelHeight);
  model.position.y = -minY * (height / modelHeight);
  model.rotation.y = yaw;
  const group = new Group();
  group.add(model);
  const mixer = new AnimationMixer(model);
  const clip = (n: string) => {
    const c = asset.clips.find((a) => a.name === n || a.name.endsWith(`|${n}`));
    return c ? mixer.clipAction(c) : null;
  };
  return {
    group,
    model,
    mixer,
    base: model.position.y,
    run: clip(clips.run),
    punch: clip(clips.punch),
    idle: clip(clips.idle),
    /** Static sculpts on skis or a board: body and gear lean together. */
    ride: null as Group | null,
    gear: [] as Object3D[],
  };
}

/** Puts a static sculpt on skis or a snowboard (side-on to the board, like a rider). */
function equip(c: ReturnType<typeof buildCreature>, kind: 'ski' | 'board') {
  const ride = new Group();
  c.group.remove(c.model);
  ride.add(c.model);
  c.group.add(ride);
  c.ride = ride;
  if (kind === 'ski') {
    for (const x of [-0.4, 0.4]) {
      const ski = skiModel({ ...defaultGear('skis'), color: 0xc8202f, accent: 0x1b1d22 }, 2.7);
      ski.position.x = x;
      ride.add(ski);
      c.gear.push(ski);
    }
  } else {
    const board = boardModel({ ...defaultGear('board'), color: 0x1b1d22, accent: 0xd4a017 }, 2.6);
    ride.add(board);
    c.gear.push(board);
    c.model.rotation.y += Math.PI / 2;
  }
}

type Creature = ReturnType<typeof buildCreature>;

export class Chaser {
  readonly root = new Group();
  private instructor: Rig;
  private creatures: Partial<Record<CreatureName, Creature>> = {};
  private creature: Creature | null = null;
  /** Instructor gear touching the snow (skis or board), for its tracks. */
  private gear: Object3D[] = [];
  /** Yeti feet: planted when the ankle drops back to its lowest. */
  private feet: { bone: Object3D; side: 1 | -1; floor: number; down: boolean }[] = [];
  readonly prints = new Footprints(1.35);
  private action: AnimationAction | null = null;
  private dist = 40;
  private d = 0;
  private t = 0;
  private tmp = new Vector3();
  caught = false;

  constructor() {
    this.instructor = new Rig('character-male-b', 'ski', 0xd32f2f);
    this.instructor.play('idle');
    this.root.add(this.instructor.root);
    curveTree(this.root);
    this.root.visible = false;
  }

  private play(action: AnimationAction | null, once: boolean) {
    if (!action || action === this.action) return;
    action.reset();
    action.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    action.clampWhenFinished = once;
    action.play();
    if (this.action) action.crossFadeFrom(this.action, 0.15, false);
    this.action = action;
  }

  /** Without a monster, the instructor of the rider's discipline chases, once loaded (Kenney skier before). */
  setCourse(course: string, discipline: 'ski' | 'board' = 'ski') {
    const monster: CreatureName | null = course === 'arctic' ? 'yeti' : course === 'japan' ? 'oni' : course === 'couloir' ? 'samurai-oni' : null;
    const coach: CreatureName = discipline === 'board' ? 'snowboarder' : 'ski-instructor';
    const name: CreatureName | null = monster ?? (assets.hasCreature(coach) ? coach : null);
    for (const c of Object.values(this.creatures)) c.group.visible = false;
    this.creature = null;
    this.action = null;
    this.gear = [];
    this.feet = [];
    if (name) {
      let c = this.creatures[name];
      if (!c) {
        // Oni sculpts are static (heights measured offline), motion is procedural.
        c =
          name === 'yeti'
            ? buildCreature('yeti', YETI_COLORS, 2.4, 2.64)
            : name === 'oni'
              ? buildCreature('oni', {}, 2.9, 17.76)
              : name === 'samurai-oni'
                ? buildCreature('samurai-oni', {}, 2.7, 7.71, -2.71, 0)
                : name === 'snowboarder'
                  ? buildCreature('snowboarder', {}, 1.75, 0, 0, Math.PI, { run: 'Idle', punch: 'Victory', idle: 'Idle' })
                  : buildCreature('ski-instructor', {}, 1.7, 0, 0, Math.PI, { run: 'Scene', punch: 'Scene', idle: 'Scene' });
        // The oni ski, the samurai oni rides a snowboard.
        if (name === 'oni') equip(c, 'ski');
        else if (name === 'samurai-oni') equip(c, 'board');
        curveTree(c.group);
        this.creatures[name] = c;
        this.root.add(c.group);
      }
      this.creature = c;
      const parts = name === 'ski-instructor' ? ['skiL', 'skiR'] : name === 'snowboarder' ? ['Snowboard_5'] : [];
      if (name === 'yeti')
        this.feet = (['L', 'R'] as const).flatMap((k) => {
          const bone = c.model.getObjectByName(`Foot${k}`);
          return bone ? [{ bone, side: k === 'L' ? (-1 as const) : (1 as const), floor: Infinity, down: true }] : [];
        });
      this.gear = c.gear.length ? c.gear : parts.map((n) => c.model.getObjectByName(n)).filter((o): o is Object3D => !!o);
    }
    this.reset();
  }

  /** Where the instructor's skis or board touch the snow; empty when hidden or not an instructor. */
  contacts(out: Vector3[]) {
    if (!this.root.visible || !this.creature?.group.visible) {
      out.length = 0;
      return out;
    }
    for (const [i, g] of this.gear.entries()) {
      const v = g.getWorldPosition(out[i] ?? (out[i] = new Vector3()));
      v.y = this.root.position.y;
    }
    out.length = this.gear.length;
    return out;
  }

  get ridesBoard() {
    return this.gear.length === 1;
  }

  reset() {
    this.dist = 40;
    this.caught = false;
    this.root.visible = false;
    this.prints.clear();
  }

  private footfalls(track: Track) {
    if (!this.feet.length) return;
    this.root.updateMatrixWorld(true);
    for (const f of this.feet) {
      const at = f.bone.getWorldPosition(this.tmp);
      const h = at.y - this.root.position.y;
      f.floor = Math.min(f.floor, h);
      if (f.down) {
        if (h > f.floor + 0.18) f.down = false;
        continue;
      }
      if (h > f.floor + 0.06) continue;
      f.down = true;
      const s = -at.z + 0.1;
      this.prints.press(track, s, at.x - track.cx(s), f.side, this.t);
    }
  }

  update(dt: number, track: Track, p: Player, active: boolean, reducedMotion: boolean) {
    this.t += dt;
    this.prints.update(this.t);
    const target = this.caught ? 0.9 : active ? 2.1 : 40;
    this.dist = damp(this.dist, target, active || this.caught ? 2.2 : 0.8, dt);
    if (this.dist > 30) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    const monster = this.creature;
    const side = (p.d > 0 ? -1 : 1) * (monster ? 1.8 : 1.3);
    this.d = damp(this.d, this.caught ? p.d : p.d + side, 4, dt);
    const s = p.s - this.dist;
    track.toWorld(s, Math.max(-LANE_WIDTH * 1.2, Math.min(LANE_WIDTH * 1.2, this.d)), this.root.position);
    const yaw = -Math.atan(track.dcx(s));
    this.instructor.root.visible = !monster;
    if (monster) monster.group.visible = true;
    this.root.rotation.set(0, yaw, 0);
    if (monster && monster.run) {
      this.play(this.caught ? monster.punch : monster.run, this.caught);
      monster.mixer.update(dt);
      this.footfalls(track);
    } else if (monster?.ride) {
      // Gliding: carving sway instead of running strides.
      const sway = reducedMotion ? 0 : Math.sin(this.t * 1.8);
      monster.ride.rotation.set(this.caught ? 0.3 : 0.08, sway * 0.12, sway * 0.16);
      monster.model.position.y = monster.base + (reducedMotion ? 0 : Math.abs(Math.sin(this.t * 3.6)) * 0.04);
    } else if (monster) {
      const stride = reducedMotion ? 0 : Math.abs(Math.sin(this.t * 7));
      monster.model.position.y = monster.base + (this.caught ? 0 : stride * 0.35);
      monster.model.rotation.x = this.caught ? 0.45 : 0.12 + stride * 0.08;
      monster.model.rotation.z = reducedMotion ? 0 : Math.sin(this.t * 7) * 0.08;
    } else {
      this.instructor.update(dt, { lean: Math.sin(this.t * 2) * 0.4, tuck: 0.6, crouch: 0, air: false, speed: 0.8, spin: 0 }, reducedMotion);
    }
  }
}
