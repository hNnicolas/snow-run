import { Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { damp } from '../util/math';
import { curveTree } from '../world/CurvedWorld';
import { LANE_WIDTH, type Track } from '../world/Track';
import type { Player } from './Player';
import { Rig } from './Rig';

/** Yéti low-poly fait de primitives (aucun asset). */
function buildYeti() {
  const fur = new MeshStandardMaterial({ color: 0xeef3fa, roughness: 0.95, flatShading: true });
  const skin = new MeshStandardMaterial({ color: 0x6d8fb8, roughness: 0.8, flatShading: true });
  const g = new Group();
  const add = (m: Mesh, x: number, y: number, z: number, s = 1) => {
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new Mesh(new IcosahedronGeometry(0.9, 1), fur), 0, 1.3, 0).scale.set(1, 1.15, 0.85);
  add(new Mesh(new IcosahedronGeometry(0.55, 1), fur), 0, 2.45, -0.1);
  add(new Mesh(new SphereGeometry(0.32, 10, 8), skin), 0, 2.38, -0.48).scale.set(1, 0.8, 0.5);
  const armL = add(new Mesh(new IcosahedronGeometry(0.32, 0), fur), -1.0, 1.5, 0);
  const armR = add(new Mesh(new IcosahedronGeometry(0.32, 0), fur), 1.0, 1.5, 0);
  armL.scale.set(0.8, 1.8, 0.8);
  armR.scale.set(0.8, 1.8, 0.8);
  add(new Mesh(new IcosahedronGeometry(0.3, 0), fur), -0.45, 0.35, 0).scale.set(1, 1.2, 1.3);
  add(new Mesh(new IcosahedronGeometry(0.3, 0), fur), 0.45, 0.35, 0).scale.set(1, 1.2, 1.3);
  return { group: g, arms: [armL, armR] };
}

/**
 * Poursuivant après un choc : moniteur de ski, ou yéti sur Arctic.
 * Créé une seule fois et réutilisé (aucune création pendant une descente).
 */
export class Chaser {
  readonly root = new Group();
  private instructor: Rig;
  private yeti: ReturnType<typeof buildYeti>;
  private dist = 40;
  private d = 0;
  private t = 0;
  private arctic = false;
  caught = false;

  constructor() {
    this.instructor = new Rig('character-male-b', 'ski', 0xd32f2f);
    this.instructor.play('idle');
    this.yeti = buildYeti();
    this.root.add(this.instructor.root, this.yeti.group);
    curveTree(this.root);
    this.root.visible = false;
  }

  setCourse(arctic: boolean) {
    this.arctic = arctic;
    this.reset();
  }

  reset() {
    this.dist = 40;
    this.caught = false;
    this.root.visible = false;
  }

  /** active : le joueur vacille ; le poursuivant se rapproche. */
  update(dt: number, track: Track, p: Player, active: boolean, reducedMotion: boolean) {
    this.t += dt;
    const target = this.caught ? 0.9 : active ? 2.1 : 40;
    this.dist = damp(this.dist, target, active || this.caught ? 2.2 : 0.8, dt);
    if (this.dist > 30) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    // Légèrement sur le côté pour ne pas masquer le joueur.
    const side = p.d > 0 ? -1.3 : 1.3;
    this.d = damp(this.d, this.caught ? p.d : p.d + side, 4, dt);
    const s = p.s - this.dist;
    track.toWorld(s, Math.max(-LANE_WIDTH * 1.2, Math.min(LANE_WIDTH * 1.2, this.d)), this.root.position);
    const yaw = -Math.atan(track.dcx(s));
    this.instructor.root.visible = !this.arctic;
    this.yeti.group.visible = this.arctic;
    this.root.rotation.set(0, yaw, 0);
    if (this.arctic) {
      const swing = reducedMotion ? 0 : Math.sin(this.t * 9);
      this.yeti.arms[0].rotation.x = swing * 0.8;
      this.yeti.arms[1].rotation.x = -swing * 0.8;
      this.yeti.group.position.y = reducedMotion ? 0 : Math.abs(Math.sin(this.t * 9)) * 0.25;
    } else {
      this.instructor.update(dt, { lean: Math.sin(this.t * 2) * 0.4, tuck: 0.6, crouch: 0, air: false, speed: 0.8, spin: 0 }, reducedMotion);
    }
  }
}
