import { Color, Vector3, type Material } from 'three';
import reliefFrag from '../shaders/fragment/snow-relief.pars.glsl?raw';
import { inject } from '../shaders/inject';
import { curveMaterial } from '../world/CurvedWorld';
import type { Ambiance } from '../world/ambiances';

/** Light shared by every dent in the snow (tracks, footprints): follows the sun or the moon. */
export const reliefUniforms = {
  uReliefLight: { value: new Vector3(0, 1, 0) },
  uReliefShadow: { value: new Color(0x8ea2cb) },
  uReliefGlint: { value: new Color(0xffffff) },
};

const WHITE = new Color(0xffffff);

export function setRelief(a: Ambiance) {
  const night = a.id === 'night';
  reliefUniforms.uReliefLight.value.copy(a.sunDir);
  reliefUniforms.uReliefShadow.value.setHex(night ? 0x2f3a63 : a.id === 'sunset' ? 0x7f86c0 : 0x8ea2cb);
  if (night) reliefUniforms.uReliefGlint.value.setHex(0x8494c8);
  else reliefUniforms.uReliefGlint.value.copy(a.snowTint).multiply(a.sunColor).lerp(WHITE, a.id === 'day' ? 0.6 : 0.15);
}

interface ReliefShader {
  key: string;
  extra?: Record<string, { value: unknown }>;
  vertPars: string;
  vert: string;
  fragPars: string;
  frag: string;
}

/** Shaded relief on a basic material (curved like the rest of the world). */
export function reliefMaterial<T extends Material>(mat: T, s: ReliefShader): T {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, reliefUniforms, s.extra);
    shader.vertexShader = inject(inject(shader.vertexShader, 'common', s.vertPars), 'begin_vertex', s.vert);
    shader.fragmentShader = inject(inject(shader.fragmentShader, 'common', `${reliefFrag}\n${s.fragPars}`), 'color_fragment', s.frag);
  };
  mat.customProgramCacheKey = () => s.key;
  return curveMaterial(mat);
}
