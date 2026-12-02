import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { damp } from '../util/math';
import type { Player } from './Player';

export type CameraMode = 'menu' | 'select' | 'ride' | 'crash' | 'finish' | 'countdown';

export class CameraRig {
  mode: CameraMode = 'menu';
  private pos = new Vector3();
  private look = new Vector3();
  private orbit = new Vector3();
  private fwd = new Vector3();
  private targetPos = new Vector3();
  private targetLook = new Vector3();
  private shakeT = 0;
  private shakeAmp = 0;
  private t = 0;
  private yLag = 0;
  private yRate = 8;
  private fovKick = 0;
  reducedMotion = false;
  /** Altitude de la neige en coordonnées piste (s, d). */
  ground: ((s: number, d: number) => number) | null = null;
  private initialized = false;

  constructor(private camera: PerspectiveCamera) {}

  shake(amp: number) {
    if (this.reducedMotion) return;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeT = 0.4;
  }

  snap() {
    this.initialized = false;
  }

  private baseFov() {
    const aspect = this.camera.aspect;
    const hFov = aspect < 1 ? 78 : 92;
    const v = 2 * MathUtils.radToDeg(Math.atan(Math.tan(MathUtils.degToRad(hFov / 2)) / aspect));
    return MathUtils.clamp(v, 52, 92);
  }

  update(dt: number, player: Player, speedRatio: number) {
    this.t += dt;
    const p = player.position;
    const portrait = this.camera.aspect < 1;
    const fwd = this.fwd.set(-Math.sin(player.heading), 0, -Math.cos(player.heading));
    const targetPos = this.targetPos;
    const targetLook = this.targetLook;
    let fov = this.baseFov();
    let k = 6;

    // Suivi vertical plus souple en l'air, sans à-coup à la réception.
    this.yRate = damp(this.yRate, player.grounded ? 8 : 3, player.grounded ? 4 : 10, dt);
    this.yLag = this.initialized ? damp(this.yLag, p.y, this.yRate, dt) : p.y;

    switch (this.mode) {
      case 'ride':
      case 'countdown': {
        const dist = (portrait ? 7.6 : 6.4) + speedRatio * 1.2;
        const height = (portrait ? 4.1 : 3.3) + speedRatio * 0.4;
        targetPos.copy(p).addScaledVector(fwd, -dist);
        targetPos.y = this.yLag + height;
        targetLook.copy(p).addScaledVector(fwd, portrait ? 9 : 7);
        targetLook.y = this.yLag + (portrait ? 0.4 : 0.9);
        targetPos.x += -player.lateralVelocity * 0.04;
        targetPos.y = Math.max(targetPos.y, this.clearance(player, dist, targetPos.y));
        fov += speedRatio * (this.reducedMotion ? 3 : 10) + this.fovKick;
        k = 9;
        break;
      }
      case 'menu': {
        const a = this.t * (this.reducedMotion ? 0.02 : 0.06) + 0.6;
        targetPos.set(p.x + Math.sin(a) * 10, p.y + 3.2, p.z + Math.cos(a) * 10 - 2);
        targetLook.set(p.x, p.y + 1.4, p.z - 6);
        fov = Math.max(fov - 6, 50);
        k = 2.5;
        break;
      }
      case 'select': {
        const a = this.t * (this.reducedMotion ? 0.05 : 0.35);
        const r = portrait ? 5.6 : 4.4;
        targetPos.set(p.x + Math.sin(a) * r, p.y + 1.9, p.z + Math.cos(a) * r);
        targetLook.set(p.x, p.y + (portrait ? 0.6 : 1.0), p.z);
        fov = portrait ? 58 : 45;
        k = 4;
        break;
      }
      case 'crash': {
        const a = this.t * 0.25;
        targetPos.set(p.x + Math.sin(a) * 6, p.y + 3, p.z + Math.cos(a) * 6);
        targetLook.set(p.x, p.y + 0.6, p.z);
        k = 2;
        break;
      }
      case 'finish': {
        // Légère contre-plongée : le joueur et le bouquet dans le ciel derrière lui.
        const a = this.t * 0.18 + Math.PI;
        targetPos.set(p.x + Math.sin(a) * 6.5, p.y + 1.3, p.z + Math.cos(a) * 6.5);
        targetLook.set(p.x, p.y + 2.6, p.z);
        k = 3.5;
        break;
      }
    }
    if (!this.initialized) {
      this.pos.copy(targetPos);
      this.look.copy(targetLook);
      this.initialized = true;
    }
    if (this.mode === 'finish' || this.mode === 'crash') {
      // Orbite accrochée au joueur : seul le décalage est amorti, sinon la caméra traîne
      // plusieurs mètres au-dessus quand on file encore à 30 m/s sur une pente raide.
      this.orbit.x = damp(this.orbit.x, targetPos.x - p.x, k, dt);
      this.orbit.y = damp(this.orbit.y, targetPos.y - p.y, k, dt);
      this.orbit.z = damp(this.orbit.z, targetPos.z - p.z, k, dt);
      this.pos.copy(p).add(this.orbit);
    } else {
      this.orbit.copy(this.pos).sub(p);
      this.pos.x = damp(this.pos.x, targetPos.x, k, dt);
      this.pos.y = damp(this.pos.y, targetPos.y, k, dt);
      this.pos.z = damp(this.pos.z, targetPos.z, k * 1.6, dt);
    }
    this.look.x = damp(this.look.x, targetLook.x, k * 1.3, dt);
    this.look.y = damp(this.look.y, targetLook.y, k * 1.3, dt);
    this.look.z = damp(this.look.z, targetLook.z, k * 1.6, dt);
    // Orbites d'arrivée et de chute : le joueur glisse encore, on le garde au centre.
    if (this.mode === 'finish' || this.mode === 'crash') this.look.copy(targetLook);
    this.fovKick = damp(this.fovKick, 0, 3, dt);

    this.camera.position.copy(this.pos);
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeAmp * Math.max(0, this.shakeT / 0.4);
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }
    this.camera.lookAt(this.look);
    if (this.mode === 'ride' && !this.reducedMotion) this.camera.rotateZ(MathUtils.clamp(player.lateralVelocity * 0.004, -0.05, 0.05));
    const nf = damp(this.camera.fov, fov, 3, dt);
    if (Math.abs(nf - this.camera.fov) > 0.01) {
      this.camera.fov = nf;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Hauteur minimale de la caméra pour rester au-dessus de la neige et garder le joueur
   * en vue quand la pente remonte derrière lui (creux, bosses, sortie de tremplin).
   */
  private clearance(player: Player, dist: number, y: number) {
    if (!this.ground) return y;
    const head = player.position.y + 1;
    let need = this.ground(player.s - dist, player.d) + 1.5;
    for (const f of [0.35, 0.6, 0.85]) {
      const g = this.ground(player.s - dist * f, player.d) + 0.7;
      need = Math.max(need, head + (g - head) / f);
    }
    return need;
  }

  kick(amount: number) {
    if (!this.reducedMotion) this.fovKick = amount;
  }
}
