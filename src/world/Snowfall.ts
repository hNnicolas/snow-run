import { assets } from '../core/Assets';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial, Vector3 } from 'three';
import snowfallVert from '../shaders/vertex/snowfall.glsl?raw';
import snowfallFrag from '../shaders/fragment/snowfall.glsl?raw';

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
      defines: { BOX: BOX.toFixed(1) },
      vertexShader: snowfallVert,
      fragmentShader: snowfallFrag,
    });
    this.points = new Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.name = 'snowfall';
  }

  /** intensity 0..1; wind in m/s. */
  setPixelRatio(pr: number) {
    this.mat.uniforms.uPixelRatio.value = pr;
  }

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
