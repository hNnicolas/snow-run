import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3, type Texture } from 'three';
import { CURVE_APPLY, CURVE_DECL, curveUniforms } from '../world/CurvedWorld';

export class Particles {
  readonly points: Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private cursor = 0;
  private drag: number;
  private gravity: number;
  private growth: number;

  constructor(private max: number, opts: { additive?: boolean; drag?: number; gravity?: number; growth?: number; pixelRatio?: number; map?: Texture | null } = {}) {
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.size = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.drag = opts.drag ?? 2;
    this.gravity = opts.gravity ?? -4;
    this.growth = opts.growth ?? 1.5;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aSize', new BufferAttribute(this.size, 1).setUsage(DynamicDrawUsage));
    g.setAttribute('aColor', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1).setUsage(DynamicDrawUsage));
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: opts.additive ? AdditiveBlending : NormalBlending,
      uniforms: { uPixelRatio: { value: opts.pixelRatio ?? 1 }, uMap: { value: opts.map ?? null }, ...curveUniforms },
      vertexShader: /* glsl */ `
        attribute float aSize; attribute vec3 aColor; attribute float aAlpha;
        uniform float uPixelRatio;
        ${CURVE_DECL}
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = aColor; vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          ${CURVE_APPLY}
          vec4 mv = mvPosition;
          gl_PointSize = aSize * uPixelRatio * 600.0 / max(-mv.z, 0.3);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          // Sprite de particule importé (Kenney) : sa forme dans l'alpha.
          float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor, a);
        }`,
    });
    this.points = new Points(g, mat);
    this.points.frustumCulled = false;
  }

  setPixelRatio(pr: number) {
    (this.points.material as ShaderMaterial).uniforms.uPixelRatio.value = pr;
  }

  emit(p: Vector3, v: Vector3, size: number, life: number, color: Color, spread = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const j = i * 3;
    this.pos[j] = p.x;
    this.pos[j + 1] = p.y;
    this.pos[j + 2] = p.z;
    this.vel[j] = v.x + (Math.random() - 0.5) * spread;
    this.vel[j + 1] = v.y + Math.random() * spread * 0.6;
    this.vel[j + 2] = v.z + (Math.random() - 0.5) * spread;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.col[j] = color.r;
    this.col[j + 1] = color.g;
    this.col[j + 2] = color.b;
    this.alpha[i] = 1;
  }

  update(dt: number) {
    const k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j] *= k;
      this.vel[j + 1] = this.vel[j + 1] * k + this.gravity * dt;
      this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = t * t;
      this.size[i] *= 1 + this.growth * dt;
    }
    const g = this.points.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('aSize').needsUpdate = true;
    g.getAttribute('aAlpha').needsUpdate = true;
    g.getAttribute('aColor').needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.alpha.fill(0);
  }
}
