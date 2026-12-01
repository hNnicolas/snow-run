import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { Ambiance } from './ambiances';

/**
 * Ciel procédural en un seul shader : dégradé, soleil ou lune, étoiles scintillantes,
 * nuages légers et aurore boréale. Aucun fichier à charger.
 */
export class Sky {
  readonly mesh: Mesh;
  private mat: ShaderMaterial;

  constructor() {
    this.mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new Color() },
        uHorizon: { value: new Color() },
        uBottom: { value: new Color() },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uSunColor: { value: new Color() },
        uSunDisc: { value: 1 },
        uStars: { value: 0 },
        uAurora: { value: 0 },
        uClouds: { value: 0.5 },
        uTime: { value: 0 },
        uSoft: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww; // toujours au fond
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor;
        uniform float uSunDisc, uStars, uAurora, uClouds, uTime, uSoft;
        varying vec3 vDir;
        float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y);
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0
            ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.85, h), 0.55))
            : mix(uHorizon, uBottom, smoothstep(0.0, -0.25, h));
          float sd = max(dot(d, uSunDir), 0.0);
          // halo large + disque
          col += uSunColor * (pow(sd, 6.0) * 0.28 + pow(sd, 64.0) * 0.5);
          if (uSunDisc > 0.5) {
            col += uSunColor * smoothstep(0.9993, 0.9996, sd) * 6.0;
          } else {
            float moon = smoothstep(0.99935, 0.99955, sd);
            vec2 mp = (d.xz - uSunDir.xz) * 900.0;
            float crater = 0.82 + 0.18 * vnoise(mp * 0.6);
            col = mix(col, vec3(0.93, 0.95, 1.0) * crater * 1.6, moon);
            col += vec3(0.5, 0.6, 0.9) * pow(sd, 180.0) * 0.6;
          }
          // nuages : bandes étirées près de l'horizon
          if (uClouds > 0.0 && h > 0.0) {
            vec2 cp = d.xz / (h + 0.18) * 1.6 + vec2(uTime * 0.004, 0.0);
            float n = vnoise(cp) * 0.6 + vnoise(cp * 2.3) * 0.3 + vnoise(cp * 5.1) * 0.1;
            float cl = smoothstep(0.55, 0.85, n) * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.35, 0.8, h));
            vec3 cloudCol = mix(uHorizon * 1.05, uSunColor, 0.25 + 0.5 * pow(sd, 3.0)) + 0.06;
            col = mix(col, cloudCol, cl * uClouds * 0.7);
          }
          // étoiles
          if (uStars > 0.0 && h > 0.0) {
            vec3 p = d * 260.0;
            vec3 cell = floor(p);
            float r = hash(cell);
            if (r > 0.985) {
              vec3 f = fract(p) - 0.5;
              float tw = mix(1.0, 0.55 + 0.45 * sin(uTime * (1.0 + r * 3.0) + r * 60.0), 1.0 - uSoft);
              float star = smoothstep(0.12, 0.0, length(f)) * tw * smoothstep(0.02, 0.25, h);
              col += vec3(0.85, 0.9, 1.0) * star * uStars * (0.6 + (r - 0.985) * 40.0);
            }
          }
          // aurore boréale : rideaux verts ondulants
          if (uAurora > 0.0 && h > 0.05) {
            float az = atan(d.x, -d.z);
            float wave = sin(az * 3.0 + uTime * 0.07) * 0.06 + vnoise(vec2(az * 4.0, uTime * 0.05)) * 0.08;
            float band = smoothstep(0.08, 0.22, h + wave) * (1.0 - smoothstep(0.25, 0.55, h + wave));
            float rays = 0.55 + 0.45 * vnoise(vec2(az * 38.0, uTime * 0.12));
            float side = smoothstep(-0.2, 0.6, sin(az + 0.6));
            vec3 ac = mix(vec3(0.1, 0.95, 0.55), vec3(0.35, 0.4, 1.0), smoothstep(0.15, 0.45, h));
            col += ac * band * rays * side * uAurora * 0.55;
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new SphereGeometry(1500, 32, 16), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.name = 'sky';
  }

  apply(a: Ambiance, soft: boolean) {
    const u = this.mat.uniforms;
    u.uTop.value.copy(a.sky.top);
    u.uHorizon.value.copy(a.sky.horizon);
    u.uBottom.value.copy(a.sky.bottom);
    u.uSunDir.value.copy(a.sunDir);
    u.uSunColor.value.copy(a.sunColor);
    u.uSunDisc.value = a.sunDisc;
    u.uStars.value = a.stars;
    u.uAurora.value = soft ? a.aurora * 0.5 : a.aurora;
    u.uClouds.value = a.clouds;
    u.uSoft.value = soft ? 1 : 0;
  }

  update(time: number, camPos: Vector3) {
    this.mat.uniforms.uTime.value = time;
    this.mesh.position.copy(camPos);
  }
}
