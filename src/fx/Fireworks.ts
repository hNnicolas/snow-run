import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Points,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';
import { CURVE_APPLY, CURVE_DECL, curveUniforms } from '../world/CurvedWorld';

/** Cases de l'atlas (Kenney Particle Pack, CC0) : étoile, point doux, flash. */
const STAR = 0;
const DOT = 1;
const FLASH = 2;

const PALETTE = [0xff4a3d, 0xffd24a, 0x3dff8b, 0x4ab6ff, 0xff7ad9, 0xffffff].map((c) => new Color(c));

interface Rocket {
  pos: Vector3;
  vel: Vector3;
  fuse: number;
  color: Color;
}

/** Feux d'artifice : fusées avec traînée, puis gerbe d'étoiles, flash et crépitements. */
export class Fireworks {
  readonly points: Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private sprite: Float32Array;
  private spin: Float32Array;
  private cursor = 0;
  private rockets: Rocket[] = [];
  private tmp = new Vector3();
  private tmpV = new Vector3();

  constructor(texture: Texture, private max = 900, pixelRatio = 1) {
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.sprite = new Float32Array(max);
    this.spin = new Float32Array(max);
    const g = new BufferGeometry();
    const dyn = (a: Float32Array, n: number) => new BufferAttribute(a, n).setUsage(DynamicDrawUsage);
    g.setAttribute('position', dyn(this.pos, 3));
    g.setAttribute('aColor', dyn(this.col, 3));
    g.setAttribute('aSize', dyn(this.size, 1));
    g.setAttribute('aAlpha', dyn(this.alpha, 1));
    g.setAttribute('aSprite', dyn(this.sprite, 1));
    g.setAttribute('aSpin', dyn(this.spin, 1));
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uMap: { value: texture }, uPixelRatio: { value: pixelRatio }, ...curveUniforms },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aSprite; attribute float aSpin;
        uniform float uPixelRatio;
        ${CURVE_DECL}
        varying vec3 vColor; varying float vAlpha; varying float vSprite; varying float vSpin;
        void main() {
          vColor = aColor; vAlpha = aAlpha; vSprite = aSprite; vSpin = aSpin;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          ${CURVE_APPLY}
          gl_PointSize = aSize * uPixelRatio * 600.0 / max(-mvPosition.z, 0.5);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor; varying float vAlpha; varying float vSprite; varying float vSpin;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float s = sin(vSpin), k = cos(vSpin);
          vec2 uv = vec2(c.x * k - c.y * s, c.x * s + c.y * k) + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
          float a = texture2D(uMap, vec2((uv.x + vSprite) / 3.0, 1.0 - uv.y)).r * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor * a * 1.6, a);
        }`,
    });
    this.points = new Points(g, mat);
    this.points.frustumCulled = false;
    this.points.name = 'fireworks';
  }

  setPixelRatio(r: number) {
    (this.points.material as ShaderMaterial).uniforms.uPixelRatio.value = r;
  }

  /** Lance une fusée depuis `from` ; elle éclate en haut de sa course. */
  launch(from: Vector3, height: number) {
    const color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    const vy = Math.sqrt(2 * 9 * height);
    this.rockets.push({ pos: from.clone(), vel: new Vector3((Math.random() - 0.5) * 2, vy, (Math.random() - 0.5) * 2), fuse: vy / 9, color });
  }

  private emit(p: Vector3, v: Vector3, size: number, life: number, color: Color, sprite: number) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const j = i * 3;
    this.pos[j] = p.x;
    this.pos[j + 1] = p.y;
    this.pos[j + 2] = p.z;
    this.vel[j] = v.x;
    this.vel[j + 1] = v.y;
    this.vel[j + 2] = v.z;
    this.col[j] = color.r;
    this.col[j + 1] = color.g;
    this.col[j + 2] = color.b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.alpha[i] = 1;
    this.sprite[i] = sprite;
    this.spin[i] = Math.random() * Math.PI;
  }

  private burst(r: Rocket) {
    this.emit(r.pos, this.tmpV.set(0, 0, 0), 12, 0.35, r.color, FLASH);
    const second = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    const n = 70;
    for (let i = 0; i < n; i++) {
      // Directions réparties sur la sphère (spirale de Fibonacci) : gerbe bien ronde.
      const y = 1 - (2 * (i + 0.5)) / n;
      const rad = Math.sqrt(1 - y * y);
      const th = i * 2.39996;
      const sp = 11 + Math.random() * 1.5;
      this.tmpV.set(Math.cos(th) * rad * sp, y * sp, Math.sin(th) * rad * sp);
      this.emit(r.pos, this.tmpV, 1.4, 1.6 + Math.random() * 0.4, i % 4 === 0 ? second : r.color, STAR);
    }
    for (let i = 0; i < 24; i++) {
      this.tmpV.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      this.emit(r.pos, this.tmpV, 0.35, 2.2 + Math.random(), PALETTE[1], DOT);
    }
  }

  update(dt: number) {
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.vel.y -= 9 * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.fuse -= dt;
      this.tmp.copy(r.pos);
      this.emit(this.tmp, this.tmpV.set((Math.random() - 0.5) * 0.6, -1.5, (Math.random() - 0.5) * 0.6), 0.45, 0.5, PALETTE[1], DOT);
      if (r.fuse <= 0) {
        this.burst(r);
        this.rockets.splice(k, 1);
      }
    }
    const drag = Math.exp(-1.6 * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j] *= drag;
      this.vel[j + 1] = this.vel[j + 1] * drag - 3.2 * dt;
      this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      // Scintillement des étoiles en fin de vie, comme les vraies gerbes.
      const twinkle = this.sprite[i] === STAR && t < 0.45 ? 0.55 + 0.45 * Math.sin(this.life[i] * 40 + i) : 1;
      this.alpha[i] = (this.sprite[i] === FLASH ? t : Math.min(1, t * 1.6)) * twinkle;
      this.spin[i] += dt * 1.5;
    }
    const g = this.points.geometry;
    for (const name of ['position', 'aAlpha', 'aSpin', 'aColor', 'aSize', 'aSprite']) g.getAttribute(name).needsUpdate = true;
  }

  get active() {
    return this.rockets.length > 0;
  }

  clear() {
    this.rockets = [];
    this.life.fill(0);
    this.alpha.fill(0);
  }
}
