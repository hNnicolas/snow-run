import { Color, MeshStandardMaterial, Vector3, type Texture } from 'three';

/** Uniformes partagés par tous les matériaux « enneigés » (mis à jour par l'ambiance). */
export const sharedUniforms = {
  uSnowColor: { value: new Color(0xf4f8ff) },
  uTime: { value: 0 },
  uSparkle: { value: 1 },
  uCamPos: { value: new Vector3() },
};

/**
 * Ajoute une couche de neige sur les faces orientées vers le ciel.
 * Utile pour harmoniser des modèles d'origines différentes (sapins verts du Nature Kit, rochers…).
 */
export function snowCover(mat: MeshStandardMaterial, amount: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowColor = sharedUniforms.uSnowColor;
    shader.uniforms.uSnowAmount = { value: amount };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowN;\nvarying vec3 vSnowP;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        mat4 snowM = modelMatrix;
        #ifdef USE_INSTANCING
          snowM = modelMatrix * instanceMatrix;
        #endif
        vSnowN = normalize(mat3(snowM) * objectNormal);
        vSnowP = (snowM * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSnowN;\nvarying vec3 vSnowP;\nuniform vec3 uSnowColor;\nuniform float uSnowAmount;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float snowEdge = sin(vSnowP.x * 3.1) * sin(vSnowP.z * 2.7) * 0.08;
        float snowAmt = smoothstep(0.42 - uSnowAmount * 0.2, 0.62 - uSnowAmount * 0.2, vSnowN.y + snowEdge) * uSnowAmount;
        diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, snowAmt);`,
      );
  };
  mat.customProgramCacheKey = () => `snow${amount}`;
  return mat;
}

/**
 * Matériau de la neige au sol : damé sur la piste (lignes de « velours côtelé »),
 * poudreuse hors-piste, micro-relief (normal map Poly Haven) et paillettes au soleil.
 */
export function createGroundMaterial(normalMap: Texture | null, sparkle: boolean) {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    normalMap,
  });
  if (normalMap) mat.normalScale.set(0.55, 0.55);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSparkle = sharedUniforms.uSparkle;
    shader.uniforms.uCamPos = sharedUniforms.uCamPos;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aTrack;\nattribute float aPiste;\nvarying vec2 vTrack;\nvarying float vPiste;\nvarying vec3 vGP;',
      )
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvTrack = aTrack;\nvPiste = aPiste;\nvGP = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vTrack; varying float vPiste; varying vec3 vGP;
        uniform float uTime; uniform float uSparkle; uniform vec3 uCamPos;
        float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float camDist = length(vGP - uCamPos);
        // Velours côtelé du damage : stries parallèles à la pente, estompées au loin.
        float cord = smoothstep(0.2, 0.8, abs(fract(vTrack.y * 2.6) - 0.5) * 2.0);
        diffuseColor.rgb *= 1.0 - vPiste * 0.05 * cord * (1.0 - smoothstep(10.0, 70.0, camDist));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${sparkle ? `
        // Paillettes : cristaux qui accrochent la lumière selon l'angle de vue.
        vec3 cell = floor(vGP * 9.0);
        float h = hash13(cell);
        float tw = 0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0 + dot(normalize(vGP - uCamPos), vec3(17.0, 9.0, 13.0)));
        float spark = step(0.992, h) * tw * (1.0 - smoothstep(6.0, 40.0, camDist));
        totalEmissiveRadiance += vec3(spark * 1.6 * uSparkle);` : ''}`,
      );
  };
  mat.customProgramCacheKey = () => `ground${sparkle ? 1 : 0}`;
  return mat;
}

/** Matériau lumineux (fenêtres, ampoules) : la luminosité suit l'ambiance. */
export function createGlowMaterial(color: number, intensity: number) {
  const mat = new MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.6 });
  mat.userData.baseIntensity = intensity;
  return mat;
}
