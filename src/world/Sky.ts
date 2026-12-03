import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, type Texture } from 'three';
import { assets } from '../core/Assets';
import type { Ambiance } from './ambiances';

/** Azimut du soleil dans chaque photo (u de la projection équirectangulaire). */
const PHOTO_SUN: Record<string, number> = { day: 0.5, sunset: 0.669, night: 0.5 };

export class Sky {
  readonly mesh: Mesh;
  private mat: ShaderMaterial;
  private base = { stars: 0, aurora: 0, clouds: 0 };
  private wanted = '';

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
        uOvercast: { value: 0 },
        uClear: { value: 0 },
        uPhoto: { value: null as Texture | null },
        uPhotoMix: { value: 0 },
        uPhotoRot: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor;
        uniform float uSunDisc, uStars, uAurora, uClouds, uTime, uSoft, uOvercast, uClear, uPhotoMix, uPhotoRot;
        uniform sampler2D uPhoto;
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
            : uBottom;
          // Au ras de l'horizon : exactement la couleur du brouillard, le terrain lointain s'y fond sans bord.
          col = mix(uBottom, col, smoothstep(0.0, 0.06, h));
          // Ciel photographié : hémisphère haut, tourné pour que son soleil suive la lumière de la scène ;
          // son bas (villes, collines) se fond dans la brume de l'horizon.
          float photo = 0.0;
          if (uPhotoMix > 0.0 && h > 0.0) {
            vec2 uv = vec2(fract(atan(d.z, d.x) / 6.2831853 + 0.5 + uPhotoRot), asin(clamp(h, 0.0, 1.0)) / 1.5707963);
            photo = uPhotoMix * smoothstep(0.03, 0.13, h);
            col = mix(col, texture2D(uPhoto, uv).rgb, photo);
          }
          // Voile neigeux : le ciel se rapproche de l'horizon et s'éteint un peu.
          col = mix(col, uBottom, uOvercast * 0.75);
          col = mix(col, uTop, uClear * 0.6 * smoothstep(0.02, 0.4, h));
          float sd = max(dot(d, uSunDir), 0.0);
          // Soleil, nuages et étoiles dessinés seulement là où la photo ne les fournit pas.
          float veil = (1.0 - uOvercast * 0.75) * (1.0 - photo);
          col += uSunColor * (pow(sd, 6.0) * 0.28 + pow(sd, 64.0) * 0.5) * veil;
          if (uSunDisc > 0.5) {
            col += uSunColor * smoothstep(0.9993, 0.9996, sd) * 6.0 * veil;
          } else {
            float moon = smoothstep(0.99935, 0.99955, sd);
            vec2 mp = (d.xz - uSunDir.xz) * 900.0;
            float crater = 0.82 + 0.18 * vnoise(mp * 0.6);
            col = mix(col, vec3(0.93, 0.95, 1.0) * crater * 1.6, moon * (1.0 - photo));
            col += vec3(0.5, 0.6, 0.9) * pow(sd, 180.0) * 0.6 * (1.0 - photo);
          }
          if (uClouds > 0.0 && h > 0.0) {
            vec2 cp = d.xz / (h + 0.18) * 1.6 + vec2(uTime * 0.004, 0.0);
            float n = vnoise(cp) * 0.6 + vnoise(cp * 2.3) * 0.3 + vnoise(cp * 5.1) * 0.1;
            float cl = smoothstep(0.55, 0.85, n) * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.35, 0.8, h));
            vec3 cloudCol = mix(uHorizon * 1.05, uSunColor, (0.25 + 0.5 * pow(sd, 3.0)) * (1.0 - uOvercast)) + 0.06;
            // Nuages de neige : gris et plus épais.
            cloudCol = mix(cloudCol, vec3(dot(cloudCol, vec3(0.299, 0.587, 0.114))) * 0.72, uOvercast * 0.7);
            cl = mix(cl, smoothstep(0.35, 0.7, n) * smoothstep(0.0, 0.12, h), uOvercast * 0.6);
            col = mix(col, cloudCol, cl * uClouds * 0.7 * (1.0 - photo));
          }
          if (uStars > 0.0 && h > 0.0) {
            vec3 p = d * 260.0;
            vec3 cell = floor(p);
            float r = hash(cell);
            if (r > 0.985) {
              vec3 f = fract(p) - 0.5;
              float tw = mix(1.0, 0.55 + 0.45 * sin(uTime * (1.0 + r * 3.0) + r * 60.0), 1.0 - uSoft);
              float star = smoothstep(0.12, 0.0, length(f)) * tw * smoothstep(0.02, 0.25, h);
              col += vec3(0.85, 0.9, 1.0) * star * uStars * (0.6 + (r - 0.985) * 40.0) * (1.0 - photo);
            }
          }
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
    u.uBottom.value.copy(a.fog);
    u.uSunDir.value.copy(a.sunDir);
    u.uSunColor.value.copy(a.sunColor);
    u.uSunDisc.value = a.sunDisc;
    this.base = { stars: a.stars, aurora: soft ? a.aurora * 0.5 : a.aurora, clouds: a.clouds };
    u.uSoft.value = soft ? 1 : 0;
    const sunU = Math.atan2(a.sunDir.z, a.sunDir.x) / (Math.PI * 2) + 0.5;
    u.uPhotoRot.value = (PHOTO_SUN[a.id] ?? 0.5) - sunU;
    const id = a.id;
    this.wanted = id;
    void assets.sky(id).then((tex) => {
      if (this.wanted !== id) return;
      u.uPhoto.value = tex;
      u.uPhotoMix.value = 1;
    });
    this.setWeather(0);
  }

  /** 0 = ciel dégagé, 1 = forte chute de neige. */
  /** Sous l'horizon : couleur du brouillard, pour fondre le terrain lointain courbé dans la brume. */
  setFog(color: Color) {
    this.mat.uniforms.uBottom.value.copy(color);
  }

  /** clear : 0..1, ciel bleu profond quand il fait beau et peu nuageux. */
  setWeather(overcast: number, cover = 1, clear = 0) {
    const u = this.mat.uniforms;
    u.uClear.value = clear;
    u.uStars.value = this.base.stars * (1 - overcast * 0.85);
    u.uAurora.value = this.base.aurora * (1 - overcast * 0.7);
    u.uClouds.value = Math.min(1, this.base.clouds * cover + overcast * 0.6);
    u.uOvercast.value = overcast;
  }

  update(time: number, camPos: Vector3) {
    this.mat.uniforms.uTime.value = time;
    this.mesh.position.copy(camPos);
  }
}
