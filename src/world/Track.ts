import { Vector3 } from 'three';
import type { CourseDef } from '../game/courses';
import { createNoise2D, fbm, type Noise2D } from '../util/noise';
import { smoothstep } from '../util/math';

export const LANE_WIDTH = 3;
export const LANES = [-1, 0, 1] as const;

/**
 * Géométrie analytique de la piste, exprimée en « espace piste » :
 *  - s : distance parcourue depuis le départ (m), la piste descend vers -Z ;
 *  - d : écart latéral par rapport à l'axe de la piste (m).
 * Tout (terrain, décor, joueur, obstacles) s'appuie sur ces fonctions : aucune physique de collision
 * avec le maillage n'est nécessaire, et le terrain reste cohérent entre deux tronçons.
 */
export class Track {
  readonly def: CourseDef;
  private readonly noise: Noise2D;
  private readonly ph1: number;
  private readonly ph2: number;

  constructor(def: CourseDef) {
    this.def = def;
    this.noise = createNoise2D(def.seed);
    this.ph1 = (def.seed % 97) * 0.13;
    this.ph2 = (def.seed % 53) * 0.29;
  }

  /** Décalage latéral (X monde) de l'axe de la piste. */
  cx(s: number) {
    const { a1, w1, a2, w2 } = this.def.curve;
    const ease = smoothstep(0, 140, s);
    return ease * (a1 * Math.sin(s * w1 * Math.PI * 2 + this.ph1) + a2 * Math.sin(s * w2 * Math.PI * 2 + this.ph2)) -
      ease * (a1 * Math.sin(this.ph1) + a2 * Math.sin(this.ph2));
  }

  /** Pente de l'axe (dx/ds) — sert à orienter le joueur et la caméra. */
  dcx(s: number) {
    return (this.cx(s + 0.5) - this.cx(s - 0.5));
  }

  /** Altitude de l'axe : pente constante + bosses qui créent des passages aériens naturels. */
  base(s: number) {
    const { a, w } = this.def.rolls;
    const k = w * Math.PI * 2;
    const rolls = a * (Math.sin(s * k) + 0.45 * Math.sin(s * k * 2.3 + 1.7)) * smoothstep(60, 220, s);
    return -s * this.def.grade + rolls;
  }

  /** Relief transversal : piste damée plane, bords relevés, versants bosselés. */
  height(s: number, d: number) {
    const ad = Math.abs(d);
    const ph = this.def.pisteHalf;
    let h = this.base(s);
    if (ad > ph) {
      const e = ad - ph;
      // bourrelet de neige au bord, puis versant qui remonte
      h += 0.9 * smoothstep(0, 3, e) + Math.pow(e, 1.35) * 0.11;
      h += fbm(this.noise, s * 0.018, d * 0.022, 3) * smoothstep(2, 30, e) * (3 + e * 0.12);
    }
    return h;
  }

  /** Hauteur d'un point monde (x, z) quelconque. */
  heightAtWorld(x: number, z: number) {
    const s = -z;
    return this.height(s, x - this.cx(s));
  }

  /** Normale du terrain en un point monde (différences centrées). */
  normalAtWorld(x: number, z: number, out = new Vector3()) {
    const e = 0.6;
    const hx = this.heightAtWorld(x + e, z) - this.heightAtWorld(x - e, z);
    const hz = this.heightAtWorld(x, z + e) - this.heightAtWorld(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  /** Point monde d'une coordonnée piste (s, d), posé sur la neige. */
  toWorld(s: number, d: number, out = new Vector3()) {
    const x = this.cx(s) + d;
    return out.set(x, this.height(s, d), -s);
  }

  noiseAt(x: number, y: number) {
    return this.noise(x, y);
  }
}
