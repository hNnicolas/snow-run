import { Vector3 } from 'three';
import { surfaceY, type RampFrame } from './Ramps';
import type { Track } from '../world/Track';
import { LANE_WIDTH } from '../world/Track';
import { clamp, damp, lerp } from '../util/math';
import { Rig, type Discipline, type Outfit, type RiderModel } from './Rig';
import type { CharacterName } from '../core/Assets';

export const GRAVITY = 30;
export const JUMP_V = 10;
const CROUCH_TIME = 0.75;
const STEP = 1 / 120;
export const FLY_HEIGHT = 6.5;
const JUMP_BUFFER = 0.14;
const COYOTE_TIME = 0.09;
const CREST_CAP = 0.8;
/** Plafond hors traîneau : un tremplin suivi d'une crête envoyait à plus de 30 m. */
const MAX_AIR = 4;
/** Gravité appliquée à la descente d'un saut manuel. */
export const FALL_BOOST = 1.5;
/** Raideur du ressort latéral : départ et arrivée en douceur, ≈ 0,3 s par couloir. */
const LANE_STIFFNESS = 12;

export type PlayerState = 'idle' | 'ride' | 'crash' | 'finish';

export interface Kicker {
  s: number;
  lane: number;
  length: number;
  height: number;
  /** Toit plat après une rampe droite (dameuse) ; absent pour un tremplin. */
  flat?: number;
  /** Repères des meshes posés : la surface physique est lue dedans. */
  ramp: RampFrame;
  roof?: RampFrame;
}

/** Vitesse verticale au décollage d'un tremplin, relative à la pente. */
export function kickerLaunchV(k: Kicker, speed: number) {
  if (k.flat) return 1.5;
  return (2 * k.height / k.length) * speed * 0.45 + 3;
}

/** Durée de vol depuis le rebord jusqu'au retour sur la neige. */
export function kickerFlightTime(k: Kicker, speed: number) {
  const v = kickerLaunchV(k, speed);
  return (v + Math.sqrt(v * v + 2 * GRAVITY * k.height)) / GRAVITY;
}

export interface PlayerEvents {
  jump?: () => void;
  land?: (airTime: number, spin: number) => void;
  laneChange?: (dir: number) => void;
  launch?: () => void;
}

export class Player {
  rig: Rig;
  state: PlayerState = 'idle';
  s = 0;
  speed = 0;
  lane = 0;
  d = 0;
  y = 0;
  vy = 0;
  grounded = true;
  crouchTimer = 0;
  airTime = 0;
  spin = 0;
  spinTarget = 0;
  private spinRate = 9;
  private jumpBuffer = 0;
  private coyote = 0;
  private coyoteV = 0;
  private manualJump = false;
  private flyTimer = 0;
  /** Bottes à ressort : multiplie la poussée du saut. */
  jumpScale = 1;
  /** Skis agiles : ressort latéral plus raide, couloir rejoint plus vite. */
  agility = 1;
  /** En l'air après une bosse : on reste près de la neige et on peut encore sauter. */
  private crestAir = false;
  private lastGroundV = 0;
  wobble = 0;
  shield = false;
  boost = 0;
  private prevGround = 0;
  private lateralV = 0;
  private kickers: Kicker[] = [];
  private onKicker: Kicker | null = null;
  private kickEnd = false;
  events: PlayerEvents = {};
  readonly position = new Vector3();
  heading = 0;
  pitch = 0;

  constructor(private track: Track, character: CharacterName | RiderModel, discipline: Discipline, beanie: number | null, gear: number | null = null, outfit: Outfit = {}) {
    this.rig = new Rig(character, discipline, beanie, true, gear, outfit);
    this.reset();
  }

  setTrack(track: Track) {
    this.track = track;
  }

  setKickers(k: Kicker[]) {
    this.kickers = k;
  }

  reset(s = 0) {
    this.state = 'idle';
    this.s = s;
    this.speed = 0;
    this.lane = 0;
    this.d = 0;
    this.y = this.track.height(s, 0);
    this.prevGround = this.y;
    this.vy = 0;
    this.grounded = true;
    this.crouchTimer = 0;
    this.airTime = 0;
    this.spin = 0;
    this.spinTarget = 0;
    this.wobble = 0;
    this.shield = false;
    this.boost = 0;
    this.lateralV = 0;
    this.onKicker = null;
    this.flyTimer = 0;
    this.crestAir = false;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.manualJump = false;
    this.rig.play('idle');
    this.syncTransform(0, false);
  }

  get crouching() {
    return this.crouchTimer > 0 && (this.grounded || this.heightAboveSnow < 0.6);
  }

  /** Hauteur au-dessus de la neige (pour les collisions). */
  get altitude() {
    return this.y - this.groundAt(this.s, this.d);
  }

  move(dir: -1 | 1) {
    if (this.state !== 'ride') return;
    const next = clamp(this.lane + dir, -1, 1);
    if (next !== this.lane) {
      this.lane = next;
      this.events.laneChange?.(dir);
    }
  }

  jump() {
    if (this.state !== 'ride' || this.flyTimer > 0) return;
    if (this.grounded) this.launchJump(this.vy);
    else if (this.coyote > 0) this.launchJump(this.coyoteV);
    else if ((this.crestAir && this.heightAboveSnow < CREST_CAP) || (!this.manualJump && this.altitude < 0.35)) this.launchJump(this.lastGroundV);
    else this.jumpBuffer = JUMP_BUFFER;
  }

  /** Relatif à la neige : en pente, le sol se dérobe déjà à groundV. */
  private launchJump(groundV: number) {
    this.vy = groundV + JUMP_V * this.jumpScale;
    this.grounded = false;
    this.manualJump = true;
    this.crestAir = false;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.crouchTimer = 0;
    this.events.jump?.();
  }

  crouch() {
    if (this.flyTimer > 0) return;
    if (this.state !== 'ride') return;
    this.crouchTimer = CROUCH_TIME;
    if (!this.grounded) this.vy = Math.min(this.vy, -16);
  }

  /**
   * Hauteur de rampe ou de toit sous (s, d), lue dans le repère du mesh réellement posé :
   * la piste ondule et tourne, le mesh est rigide, seule sa surface fait foi.
   */
  private kickerOffset(s: number, d: number) {
    const t = this.track;
    const base = t.height(s, d);
    const x = t.cx(s) + d;
    for (const k of this.kickers) {
      if (s < k.s - 3 || s > k.s + k.length + (k.flat ?? 0) + 3) continue;
      const ramp = surfaceY(k.ramp, x, -s, base + 1);
      let roof = k.roof ? surfaceY(k.roof, x, -s, base + k.height) : null;
      // Le toit se rejoint par la rampe ou par le dessus, pas en escaladant le flanc.
      if (roof && this.y < roof.y - 1) roof = null;
      const top = Math.max(ramp?.y ?? -Infinity, roof?.y ?? -Infinity);
      if (top === -Infinity) continue;
      // Bout de piste : au-delà, on décolle (tremplin) ou on retombe du toit (dameuse).
      const end = roof ? roof.y >= (ramp?.y ?? -Infinity) && roof.lz < -(k.flat ?? 0) / 2 + 0.6 : !!ramp && ramp.lz < -k.length + 0.6;
      return { k, h: Math.max(0, top - base), end };
    }
    return null;
  }

  /** Hauteur au-dessus de la neige, rampes et toits non compris (collisions, bonus). */
  get heightAboveSnow() {
    return this.y - this.track.height(this.s, this.d);
  }

  get flying() {
    return this.flyTimer > 0;
  }

  /** Traîneau volant : survole la piste pendant `duration` secondes. */
  fly(duration: number) {
    this.flyTimer = duration;
    this.grounded = false;
    this.onKicker = null;
    this.manualJump = false;
    this.crestAir = false;
    this.jumpBuffer = 0;
  }

  private groundAt(s: number, d: number) {
    return this.track.height(s, d) + (this.kickerOffset(s, d)?.h ?? 0);
  }

  /** Sous-pas d'environ 1/120 s : même trajectoire quel que soit le framerate. */
  update(dt: number, targetSpeed: number, autopilot: boolean) {
    const n = Math.max(1, Math.ceil(dt / STEP));
    for (let i = 0; i < n; i++) this.step(dt / n, targetSpeed, autopilot);
    this.syncTransform(dt, autopilot);
  }

  private step(dt: number, targetSpeed: number, autopilot: boolean) {
    if (this.state === 'ride') {
      if (this.boost > 0) this.boost -= dt;
      const target = targetSpeed + (this.boost > 0 ? 9 : 0);
      this.speed += clamp(target - this.speed, -6 * dt, (this.boost > 0 ? 30 : 7) * dt);
    } else if (this.state === 'finish') {
      this.speed = Math.max(0, this.speed - 9 * dt);
    } else if (this.state === 'crash') {
      this.speed = Math.max(0, this.speed - 30 * dt);
    }
    this.s += this.speed * dt;
    this.wobble = Math.max(0, this.wobble - dt);
    this.crouchTimer = Math.max(0, this.crouchTimer - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = Math.max(0, this.coyote - dt);

    const targetD = this.lane * LANE_WIDTH;
    const w = this.state === 'crash' ? 4 : LANE_STIFFNESS * this.agility;
    this.lateralV += (w * w * (targetD - this.d) - 2 * w * this.lateralV) * dt;
    this.d += this.lateralV * dt;

    if (this.flyTimer > 0) {
      this.flyTimer = Math.max(0, this.flyTimer - dt);
      const target = this.track.height(this.s, this.d) + FLY_HEIGHT;
      const prevY = this.y;
      this.y = damp(this.y, target, 2.5, dt);
      this.vy = (this.y - prevY) / Math.max(dt, 1e-4);
      this.prevGround = this.track.height(this.s, this.d);
      this.airTime = 0;
      return;
    }

    const kick = this.kickerOffset(this.s, this.d);
    const ground = this.track.height(this.s, this.d) + (kick?.h ?? 0);
    const groundV = (ground - this.prevGround) / Math.max(dt, 1e-4);
    this.prevGround = ground;
    this.lastGroundV = groundV;
    if (this.grounded) {
      if (kick) {
        // Arrivée latérale sur une rampe déjà haute : on y monte en souplesse au lieu d'y être téléporté.
        const rise = ground - this.y;
        this.onKicker = kick.k;
        this.kickEnd = kick.end;
        this.y = rise > 0.3 ? this.y + rise * Math.min(1, dt * 22) : ground;
        this.vy = groundV;
      } else if (this.onKicker && !this.kickEnd) {
        // Sortie par le côté de la rampe ou du toit : simple chute, pas de décollage.
        this.onKicker = null;
        this.grounded = false;
        this.manualJump = false;
        this.vy = (ground - this.track.height(this.s - this.speed * dt, this.d)) / Math.max(dt, 1e-4);
      } else if (this.onKicker) {
        // Décolle depuis le rebord, avec la pente de la piste et non la chute du sol derrière la rampe.
        const k = this.onKicker;
        this.onKicker = null;
        const slopeV = (ground - this.track.height(this.s - this.speed * dt, this.d)) / Math.max(dt, 1e-4);
        this.vy = slopeV + kickerLaunchV(k, this.speed);
        this.grounded = false;
        this.crestAir = false;
        this.manualJump = false;
        this.spinTarget = autopilot || this.state !== 'ride' || k.flat ? 0 : Math.PI * 2;
        this.spinRate = this.spinTarget / Math.max(0.35, kickerFlightTime(k, this.speed) * 0.8);
        this.events.launch?.();
      } else {
        this.y = ground;
        this.vy = groundV;
        const nextGround = this.track.height(this.s + this.speed * dt, this.d);
        const nextV = (nextGround - ground) / Math.max(dt, 1e-4);
        if (nextV - groundV < -GRAVITY * dt * 1.6 && this.speed > 18) {
          // Décollage sur une bosse : on peut encore sauter un court instant.
          this.grounded = false;
          this.manualJump = false;
          this.crestAir = true;
          this.coyote = COYOTE_TIME;
          this.coyoteV = groundV;
        }
      }
      if (this.grounded && this.jumpBuffer > 0) this.launchJump(groundV);
    }
    if (!this.grounded) {
      this.airTime += dt;
      // Saut manuel plus sec : chute accélérée une fois l'apex (relatif à la pente) passé.
      const g = this.manualJump && this.vy < groundV ? GRAVITY * FALL_BOOST : GRAVITY;
      this.vy -= g * dt;
      this.y += this.vy * dt;
      // Pas de vol plané en sortie de bosse : à pleine vitesse, la pente se dérobe de plusieurs mètres.
      const cap = this.crestAir ? CREST_CAP : MAX_AIR;
      if (this.y > ground + cap) {
        this.y = ground + cap;
        this.vy = Math.min(this.vy, groundV);
      }
      if (this.spinTarget > 0) this.spin = Math.min(this.spinTarget, this.spin + dt * this.spinRate);
      // Une rampe qui monte sous un saut de bosse le rattrape : on la gravit au lieu de la survoler.
      if (this.y <= ground || (this.crestAir && kick && this.y - ground < CREST_CAP + 0.05)) {
        const air = this.airTime;
        const spin = this.spin;
        this.y = ground;
        this.vy = groundV;
        this.grounded = true;
        this.manualJump = false;
        this.crestAir = false;
        // Atterrir sur une rampe ou un toit : on y reste accroché, décollage compris.
        if (kick) {
          this.onKicker = kick.k;
          this.kickEnd = kick.end;
        }
        this.airTime = 0;
        this.spin = 0;
        this.spinTarget = 0;
        if (air > 0.25) this.events.land?.(air, spin);
        if (this.jumpBuffer > 0 && this.state === 'ride') this.launchJump(groundV);
      }
    }
  }

  private syncTransform(dt: number, _autopilot: boolean) {
    const t = this.track;
    const s = this.s;
    this.position.set(t.cx(s) + this.d, this.y, -s);
    const headingTarget = -Math.atan(t.dcx(s)) - clamp(this.lateralV * 0.035, -0.35, 0.35);
    const slope = (t.base(s + 1.5) - t.base(s - 1.5)) / 3;
    const pitchTarget = this.grounded ? Math.atan(slope) : lerp(this.pitch, Math.atan(this.vy / Math.max(this.speed, 1)) * 0.4, 0.5);
    this.heading = dt ? damp(this.heading, headingTarget, 10, dt) : headingTarget;
    this.pitch = dt ? damp(this.pitch, pitchTarget, 8, dt) : pitchTarget;
    const r = this.rig.root;
    r.position.copy(this.position);
    r.rotation.set(this.pitch, this.heading, 0, 'YXZ');
  }

  animate(dt: number, reducedMotion: boolean, maxSpeed: number) {
    const lean = this.state === 'ride' ? clamp(-this.lateralV / 14, -1, 1) : 0;
    this.rig.update(
      dt,
      {
        lean,
        tuck: this.state === 'ride' ? clamp((this.speed - 18) / Math.max(maxSpeed - 18, 1), 0, 1) * 0.7 : 0,
        crouch: this.flyTimer > 0 ? 0.8 : this.crouchTimer > 0 ? 1 : this.grounded ? 0 : 0.35,
        air: !this.grounded,
        speed: clamp(this.speed / Math.max(maxSpeed, 1), 0, 1),
        spin: this.spin,
      },
      reducedMotion,
    );
    if (this.wobble > 0 && this.state === 'ride') {
      this.rig.body.rotation.z += Math.sin(this.wobble * 18) * 0.18 * Math.min(1, this.wobble);
    }
  }

  get lateralVelocity() {
    return this.lateralV;
  }
}
