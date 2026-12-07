import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, type Texture } from 'three';
import skyVert from '../shaders/vertex/sky.glsl?raw';
import skyFrag from '../shaders/fragment/sky.glsl?raw';
import { assets } from '../core/Assets';
import { AMBIANCES, type Ambiance, type AmbianceId } from './ambiances';

/** Sun azimuth in each photo (equirect u). */
const PHOTO_SUN: Record<string, number> = { day: 0.5, sunset: 0.669, night: 0.5 };

const sunU = (dir: Vector3) => Math.atan2(dir.z, dir.x) / (Math.PI * 2) + 0.5;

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
        uPhoto2: { value: null as Texture | null },
        uPhotoRot2: { value: 0 },
        uPhotoBlend: { value: 0 },
      },
      vertexShader: skyVert,
      fragmentShader: skyFrag,
    });
    this.mesh = new Mesh(new SphereGeometry(1500, 32, 16), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.name = 'sky';
  }

  /** `to`/`t`: second sky photo cross-faded in while the time of day moves. */
  apply(a: Ambiance, soft: boolean, from: AmbianceId = a.id, to: AmbianceId = from, t = 0) {
    const u = this.mat.uniforms;
    u.uTop.value.copy(a.sky.top);
    u.uHorizon.value.copy(a.sky.horizon);
    u.uBottom.value.copy(a.fog);
    u.uSunDir.value.copy(a.sunDir);
    u.uSunColor.value.copy(a.sunColor);
    u.uSunDisc.value = a.sunDisc;
    this.base = { stars: a.stars, aurora: soft ? a.aurora * 0.5 : a.aurora, clouds: a.clouds };
    u.uSoft.value = soft ? 1 : 0;
    // Each photo keeps the bearing of its own sun: clouds never slide while the light blends.
    u.uPhotoRot.value = (PHOTO_SUN[from] ?? 0.5) - sunU(AMBIANCES[from].sunDir);
    u.uPhotoRot2.value = (PHOTO_SUN[to] ?? 0.5) - sunU(AMBIANCES[to].sunDir);
    const key = `${from}>${to}`;
    const p1 = assets.skies.get(from);
    const p2 = assets.skies.get(to);
    if (this.wanted !== key && p1 && p2) {
      // Swapped in the same frame as the blend: no frame showing the previous photo.
      this.wanted = key;
      u.uPhoto.value = p1;
      u.uPhoto2.value = p2;
      u.uPhotoMix.value = 1;
    } else if (this.wanted !== key) {
      this.wanted = key;
      void Promise.all([assets.sky(from), assets.sky(to)]).then(([a1, a2]) => {
        if (this.wanted !== key) return;
        u.uPhoto.value = a1;
        u.uPhoto2.value = a2;
        u.uPhotoMix.value = 1;
      });
    }
    u.uPhotoBlend.value = to === from ? 0 : t;
    this.setWeather(0);
  }

  /** 0 = clear, 1 = heavy snow. */
  setFog(color: Color) {
    this.mat.uniforms.uBottom.value.copy(color);
  }

  /** clear: 0..1, deep blue sky in fair weather. */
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
