import { assets } from '../core/Assets';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial, Vector3 } from 'three';

const BOX = 46;

export class Snowfall {
  readonly points: Points;
  private mat: ShaderMaterial;
  private geo: BufferGeometry;

  constructor(private max: number) {
    this.geo = new BufferGeometry();
    const pos = new Float32Array(max * 3);
    const seed = new Float32Array(max);
    for (let i = 0; i < max; i++) {
      pos.set([Math.random() * BOX * 2, Math.random() * BOX * 2, Math.random() * BOX * 2], i * 3);
      seed[i] = Math.random();
    }
    this.geo.setAttribute('position', new BufferAttribute(pos, 3));
    this.geo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    this.mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new Vector3() },
        uWind: { value: new Vector3(1, 0, 0) },
        uSize: { value: 1 },
        uColor: { value: new Color(0xffffff) },
        uOpacity: { value: 0.9 },
        uMap: { value: assets.textures.fx.snow ?? null },
        uPixelRatio: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime, uSize, uPixelRatio;
        uniform vec3 uCam, uWind;
        varying float vFade;
        void main() {
          float B = ${BOX.toFixed(1)};
          vec3 p = position;
          float fall = 1.6 + aSeed * 1.4;
          p.y -= uTime * fall;
          p += uWind * uTime * (0.6 + aSeed * 0.8);
          p.x += sin(uTime * (0.8 + aSeed) + aSeed * 40.0) * 0.6;
          p.z += cos(uTime * (0.6 + aSeed) + aSeed * 23.0) * 0.4;
          p = mod(p - uCam + B, 2.0 * B) - B + uCam;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          vFade = smoothstep(B, B * 0.55, length(p - uCam)) * smoothstep(0.4, 2.5, dist);
          gl_PointSize = uSize * (0.06 + aSeed * 0.07) * uPixelRatio * 420.0 / max(dist, 0.5);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity; uniform sampler2D uMap;
        varying float vFade;
        void main() {
          // Flocon : disque doux du Particle Pack de Kenney.
          float a = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(uColor, a * uOpacity * vFade);
          if (gl_FragColor.a < 0.01) discard;
        }`,
    });
    this.points = new Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.name = 'snowfall';
  }

  /** intensité 0..1 ; vent en m/s. */
  configure(count: number, intensity: number, wind: Vector3, color: Color, night: boolean, pixelRatio: number) {
    this.geo.setDrawRange(0, Math.min(this.max, Math.floor(count * intensity * 1.6)));
    this.mat.uniforms.uWind.value.copy(wind);
    this.mat.uniforms.uColor.value.copy(color);
    this.mat.uniforms.uOpacity.value = night ? 0.75 : 0.95;
    this.mat.uniforms.uSize.value = 0.85 + intensity * 0.9;
    this.mat.uniforms.uPixelRatio.value = pixelRatio;
    this.mat.blending = night ? AdditiveBlending : NormalBlending;
  }

  setIntensity(count: number, intensity: number) {
    this.geo.setDrawRange(0, Math.min(this.max, Math.floor(count * intensity * 1.6)));
  }

  update(time: number, cam: Vector3) {
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uCam.value.copy(cam);
  }
}
