import { Matrix4, Vector3 } from 'three';

/** Repère d'un mesh posé sur la piste : la physique lit sa surface exactement là où il est dessiné. */
export interface RampFrame {
  m: Matrix4;
  inv: Matrix4;
  halfW: number;
  /** Hauteur locale de la surface à la profondeur locale z, ou null hors de la pièce. */
  profile: (lz: number) => number | null;
}

const tmpL = new Vector3();
const tmpW = new Vector3();

export function makeFrame(m: Matrix4, halfW: number, profile: RampFrame['profile']): RampFrame {
  return { m: m.clone(), inv: m.clone().invert(), halfW, profile };
}

/**
 * Altitude monde de la surface sous (x, z), ou null hors de l'emprise.
 * Deux passes suffisent : l'inclinaison de la pièce ne décale z local que de quelques centimètres.
 */
export function surfaceY(f: RampFrame, x: number, z: number, yGuess: number): { y: number; lz: number } | null {
  let y = yGuess;
  let lz = 0;
  for (let i = 0; i < 2; i++) {
    tmpL.set(x, y, z).applyMatrix4(f.inv);
    if (Math.abs(tmpL.x) > f.halfW) return null;
    const h = f.profile(tmpL.z);
    if (h === null) return null;
    lz = tmpL.z;
    tmpW.set(tmpL.x, h, tmpL.z).applyMatrix4(f.m);
    y = tmpW.y;
  }
  return { y, lz };
}

/** Point monde d'un repère local (pour poser des bonus sur une pièce). */
export function localToWorld(f: RampFrame, lx: number, ly: number, lz: number, out = new Vector3()) {
  return out.set(lx, ly, lz).applyMatrix4(f.m);
}
