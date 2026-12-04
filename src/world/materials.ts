import { Color, MeshStandardMaterial, Vector3, type Texture } from 'three';
import { inject } from '../shaders/inject';
import snowCoverVertPars from '../shaders/vertex/snow-cover.pars.glsl?raw';
import snowCoverVert from '../shaders/vertex/snow-cover.glsl?raw';
import snowCoverFragPars from '../shaders/fragment/snow-cover.pars.glsl?raw';
import snowCoverFrag from '../shaders/fragment/snow-cover.glsl?raw';
import groundVertPars from '../shaders/vertex/ground.pars.glsl?raw';
import groundVert from '../shaders/vertex/ground.glsl?raw';
import groundFragPars from '../shaders/fragment/ground.pars.glsl?raw';
import groundCorduroy from '../shaders/fragment/ground-corduroy.glsl?raw';
import groundSparkle from '../shaders/fragment/ground-sparkle.glsl?raw';

export const sharedUniforms = {
  uSnowColor: { value: new Color(0xf4f8ff) },
  uTime: { value: 0 },
  uSparkle: { value: 1 },
  uCamPos: { value: new Vector3() },
};

export function snowCover(mat: MeshStandardMaterial, amount: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowColor = sharedUniforms.uSnowColor;
    shader.uniforms.uSnowAmount = { value: amount };
    shader.vertexShader = inject(inject(shader.vertexShader, 'common', snowCoverVertPars), 'worldpos_vertex', snowCoverVert);
    shader.fragmentShader = inject(inject(shader.fragmentShader, 'common', snowCoverFragPars), 'map_fragment', snowCoverFrag);
  };
  mat.customProgramCacheKey = () => `snow${amount}`;
  return mat;
}

export function createGroundMaterial(normalMap: Texture | null, sparkle: boolean, map: Texture | null = null) {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    normalMap,
    map,
  });
  if (normalMap) mat.normalScale.set(0.55, 0.55);
  // Snow is already lit by sky and sun: the env map would overexpose it.
  mat.envMapIntensity = 0;
  if (sparkle) mat.defines = { SPARKLE: '' };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSparkle = sharedUniforms.uSparkle;
    shader.uniforms.uCamPos = sharedUniforms.uCamPos;
    shader.vertexShader = inject(inject(shader.vertexShader, 'common', groundVertPars), 'worldpos_vertex', groundVert);
    shader.fragmentShader = inject(
      inject(inject(shader.fragmentShader, 'common', groundFragPars), 'color_fragment', groundCorduroy),
      'emissivemap_fragment',
      groundSparkle,
    );
  };
  mat.customProgramCacheKey = () => `ground${sparkle ? 1 : 0}`;
  return mat;
}

export function createGlowMaterial(color: number, intensity: number) {
  const mat = new MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.6 });
  mat.userData.baseIntensity = intensity;
  return mat;
}
