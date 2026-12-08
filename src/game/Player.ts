import { inFork, OFF_PISTE_LANE } from './courses';
import { Vector3 } from 'three';
import { surfaceY, type RampFrame } from './Ramps';
import type { Track } from '../world/Track';
import { LANE_WIDTH } from '../world/Track';
import { clamp, damp, lerp } from '../util/math';
import { Rig, type Discipline, type Outfit, type RiderModel } from './Rig';
import type { CharacterName } from '../core/Assets';

export const GRAVITY = 30;
export const JUMP_V = 9;
const CROUCH_TIME = 0.75;
const STEP = 1 / 120;
export const FLY_HEIGHT = 6.5;
const JUMP_BUFFER = 0.14;
const COYOTE_TIME = 0.09;
const CREST_CAP = 0.8;
/** Jump height cap: kicker + crest used to launch over 30 m. */
const MAX_AIR = 4;
export const FALL_BOOST = 1.25;
const SPIN_RATE = (Math.PI * 2) / 0.45;
const FLIP_RATE = (Math.PI * 2) / 0.55;
/** Lighter gravity in big air: room for a combo. */
export const TRICK_GRAVITY = 0.72;
const TURN = Math.PI * 2;
/** Lateral spring: ~0.3 s per lane. */
const LANE_STIFFNESS = 12;

export type PlayerState = 'idle' | 'ride' | 'crash' | 'finish';

export interface Kicker {
  s: number;
  lane: number;
  length: number;
  height: number;
  /** Flat roof after a straight ramp (groomer); none on kickers. */
  flat?: number;
  ramp: RampFrame;
  roof?: RampFrame;
}

export function kickerLaunchV(k: Kicker, speed: number) {
  if (k.flat) return 1.5;
  return (2 * k.height / k.length) * speed * 0.3 + 3.5;
}

export function kickerFlightTime(k: Kicker, speed: number) {
  const v = kickerLaunchV(k, speed);
  const g = GRAVITY * (k.flat ? 1 : TRICK_GRAVITY);
  return (v + Math.sqrt(v * v + 2 * g * k.height)) / g;
}

export type TrickKind = 'left' | 'right' | 'flip' | 'grab';

export interface Tricks {
  spins: number;
  flips: number;
  grab: boolean;
  /** Rotation unfinished on touchdown. */
  sloppy: boolean;
}

export interface PlayerEvents {
  jump?: () => void;
  land?: (airTime: number, tricks: Tricks) => void;
  trick?: (kind: TrickKind) => void;
  laneChange?: (dir: number) => void;
  blocked?: (dir: number) => void;
  launch?: () => void;
}

export class Player {
  rig: Rig;
  state: PlayerState = 'idle';
  s = 0;
  /** Speed along the snow: what the rider feels, eased; `speed` is its share along the track. */
  glide = 0;
  private stretch = 1;
  private steep = 0;
  private along = 0;
  lane = 0;
  d = 0;
  y = 0;
  vy = 0;
  grounded = true;
  crouchTimer = 0;
  airTime = 0;
  spin = 0;
  spinTarget = 0;
  flip = 0;
  private flipTarget = 0;
  private grab = 0;
  private grabbed = 0;
  /** Big air (kicker, spring boots): arrows trigger tricks instead of moves. */
  trickAir = false;
  /** Jump and kicker arcs measured from the slope: same height uphill or downhill. */
  private relArc = false;
  private relH = 0;
  private relV = 0;
  private relG = GRAVITY;
  private relFall = 1;
  private jumpBuffer = 0;
  private coyote = 0;
  private coyoteV = 0;
  private manualJump = false;
  private flyTimer = 0;
  jumpScale = 1;
  /** Rider perks: jump height, slower fall in the air, a shield at the start of each run. */
  lift = 1;
  float = 0;
  startShield = false;
  agility = 1;
  private crestAir = false;
  private lastGroundV = 0;
  private prevStepGroundV = 0;
  /** Smoothed ground push (bumps): > 0 compresses the legs. */
  private load = 0;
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
    this.clearTricks();
    this.wobble = 0;
    this.shield = this.startShield;
    this.boost = 0;
    this.lateralV = 0;
    this.onKicker = null;
    this.flyTimer = 0;
    this.crestAir = false;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.manualJump = false;
    this.relArc = false;
    this.rig.play('idle');
    this.syncTransform(0, false);
  }

  get crouching() {
    return this.crouchTimer > 0 && (this.grounded || this.heightAboveSnow < 0.6);
  }

  get altitude() {
    return this.y - this.groundAt(this.s, this.d);
  }

  move(dir: -1 | 1) {
    if (this.state !== 'ride') return;
    const next = clamp(this.lane + dir, -1, 1);
    // Fork: committed to the piste or the off-piste lane until they merge.
    if (inFork(this.track.def, this.s) && (next === OFF_PISTE_LANE) !== (this.lane === OFF_PISTE_LANE)) {
      this.events.blocked?.(dir);
      return;
    }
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

  private clearTricks() {
    this.spin = this.spinTarget = this.flip = this.flipTarget = this.grab = this.grabbed = 0;
    this.trickAir = false;
  }

  /** Arrow pressed in big air: spin, backflip or grab. False when not in a trick window. */
  trick(kind: TrickKind) {
    if (this.grounded || !this.trickAir || this.flyTimer > 0 || this.state !== 'ride') return false;
    if (kind === 'flip') {
      if (this.flipTarget < TURN * 2) this.flipTarget += TURN;
    } else if (kind === 'grab') this.grab = 0.6;
    else if (Math.abs(this.spinTarget) < TURN * 3) this.spinTarget += kind === 'left' ? TURN : -TURN;
    this.events.trick?.(kind);
    return true;
  }

  private launchJump(groundV: number) {
    this.relArc = true;
    this.relH = Math.max(0, this.y - this.track.height(this.s, this.d));
    this.relV = JUMP_V * this.jumpScale * this.lift;
    this.relG = GRAVITY;
    this.relFall = FALL_BOOST;
    this.vy = groundV + this.relV;
    this.trickAir = this.jumpScale > 1;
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
    if (!this.grounded) {
      this.vy = Math.min(this.vy, -16);
      this.relV = Math.min(this.relV, -16);
    }
  }

  /** Ramp/roof height read in the placed mesh frame: the track curves, the mesh is rigid. */
  private kickerOffset(s: number, d: number) {
    const t = this.track;
    const base = t.height(s, d);
    const x = t.cx(s) + d;
    for (const k of this.kickers) {
      if (s < k.s - 3 || s > k.s + k.length + (k.flat ?? 0) + 3) continue;
      const ramp = surfaceY(k.ramp, x, -s, base + 1);
      let roof = k.roof ? surfaceY(k.roof, x, -s, base + k.height) : null;
      // Roof reachable via the ramp or from above, not by climbing the side.
      if (roof && this.y < roof.y - 1) roof = null;
      const top = Math.max(ramp?.y ?? -Infinity, roof?.y ?? -Infinity);
      if (top === -Infinity) continue;
      const end = roof ? roof.y >= (ramp?.y ?? -Infinity) && roof.lz < -(k.flat ?? 0) / 2 + 0.6 : !!ramp && ramp.lz < -k.length + 0.6;
      return { k, h: Math.max(0, top - base), end };
    }
    return null;
  }

  get heightAboveSnow() {
    return this.y - this.track.height(this.s, this.d);
  }

  get flying() {
    return this.flyTimer > 0;
  }

  fly(duration: number) {
    this.flyTimer = duration;
    this.relArc = false;
    this.grounded = false;
    this.onKicker = null;
    this.manualJump = false;
    this.crestAir = false;
    this.jumpBuffer = 0;
  }

  /** Progress along the track per second (slower on steep pitches, where the snow is longer). */
  get speed() {
    return this.along;
  }

  set speed(v: number) {
    this.along = v;
    this.glide = v * this.stretch;
  }

  private groundAt(s: number, d: number) {
    return this.track.height(s, d) + (this.kickerOffset(s, d)?.h ?? 0);
  }

  /** Fixed ~1/120 s substeps: framerate-independent trajectory. */
  update(dt: number, targetSpeed: number, autopilot: boolean) {
    const n = Math.max(1, Math.ceil(dt / STEP));
    for (let i = 0; i < n; i++) this.step(dt / n, targetSpeed, autopilot);
    this.syncTransform(dt, autopilot);
  }

  private step(dt: number, targetSpeed: number, autopilot: boolean) {
    if (this.state === 'ride') {
      if (this.boost > 0) this.boost -= dt;
      // Steep pitches add a little speed, eased in: no jolt when a wall starts.
      const target = targetSpeed * (1 + 0.12 * this.steep) + (this.boost > 0 ? 9 : 0);
      this.glide += clamp(target - this.glide, -6 * dt, (this.boost > 0 ? 14 : 7) * dt);
    } else if (this.state === 'finish') {
      this.glide = Math.max(0, this.glide - 9 * dt);
    } else if (this.state === 'crash') {
      this.glide = Math.max(0, this.glide - 30 * dt);
    }
    const slope = (this.track.height(this.s + 0.4, this.d) - this.track.height(this.s - 0.4, this.d)) / 0.8;
    this.steep = damp(this.steep, clamp(-slope, 0, 1), 1.2, dt);
    const bend = this.track.dcx(this.s);
    this.stretch = Math.sqrt(1 + slope * slope + bend * bend);
    this.along = this.glide / this.stretch;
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
    const push = this.grounded ? clamp((groundV - this.prevStepGroundV) / Math.max(dt, 1e-4) / 45, -1, 1) : 0;
    this.prevStepGroundV = groundV;
    this.load = damp(this.load, push, 10, dt);
    if (this.grounded) {
      if (kick) {
        // Side entry onto a raised ramp: climb smoothly, no teleport.
        const rise = ground - this.y;
        this.onKicker = kick.k;
        this.kickEnd = kick.end;
        this.y = rise > 0.3 ? this.y + rise * Math.min(1, dt * 22) : ground;
        this.vy = groundV;
      } else if (this.onKicker && !this.kickEnd) {
        this.onKicker = null;
        this.grounded = false;
        this.manualJump = false;
        this.vy = (ground - this.track.height(this.s - this.speed * dt, this.d)) / Math.max(dt, 1e-4);
      } else if (this.onKicker) {
        // Launch from the lip with the track slope, not the drop behind the ramp.
        const k = this.onKicker;
        this.onKicker = null;
        const slopeV = (ground - this.track.height(this.s - this.speed * dt, this.d)) / Math.max(dt, 1e-4);
        this.vy = slopeV + kickerLaunchV(k, this.speed);
        this.grounded = false;
        this.crestAir = false;
        this.manualJump = false;
        this.trickAir = !(autopilot || this.state !== 'ride' || k.flat);
        this.relArc = true;
        this.relH = Math.max(0, this.y - this.track.height(this.s, this.d));
        this.relV = kickerLaunchV(k, this.speed);
        this.relG = GRAVITY * (k.flat ? 1 : TRICK_GRAVITY);
        this.relFall = 1;
        this.events.launch?.();
      } else {
        this.y = ground;
        this.vy = groundV;
        const nextGround = this.track.height(this.s + this.speed * dt, this.d);
        const nextV = (nextGround - ground) / Math.max(dt, 1e-4);
        if (nextV - groundV < -GRAVITY * dt * 1.6 && this.speed > 18) {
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
      if (this.relArc) {
        // Arc measured from the slope: no extra height off a rising bump, no soaring over a drop.
        this.relV -= (this.relV < 0 ? this.relG * this.relFall : this.relG) * (1 - this.float) * dt;
        this.relH += this.relV * dt;
        const prevY = this.y;
        this.y = this.track.height(this.s, this.d) + this.relH;
        this.vy = (this.y - prevY) / Math.max(dt, 1e-4);
      } else {
        this.vy -= GRAVITY * dt;
        this.y += this.vy * dt;
        // No gliding off bumps: at full speed the slope drops several meters.
        const cap = this.crestAir ? CREST_CAP : MAX_AIR;
        const excess = this.y - (ground + cap);
        if (excess > 0 && this.crestAir) {
          this.y = ground + cap;
          this.vy = Math.min(this.vy, groundV);
        } else if (excess > 0) this.vy = Math.min(this.vy, groundV - excess * 6);
      }
      const toward = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
      this.spin = toward(this.spin, this.spinTarget, SPIN_RATE * dt);
      this.flip = toward(this.flip, this.flipTarget, FLIP_RATE * dt);
      if (this.grab > 0) {
        this.grab = Math.max(0, this.grab - dt);
        this.grabbed += dt;
      }
      // A ramp rising under a bump jump catches the player.
      if (this.y <= ground || (this.crestAir && kick && this.y - ground < CREST_CAP + 0.05)) {
        const air = this.airTime;
        const tricks: Tricks = {
          spins: Math.round(Math.abs(this.spinTarget) / TURN),
          flips: Math.round(this.flipTarget / TURN),
          grab: this.grabbed >= 0.25,
          sloppy: Math.abs(this.spinTarget - this.spin) > 0.7 || Math.abs(this.flipTarget - this.flip) > 0.9,
        };
        if (tricks.sloppy) {
          this.wobble = 0.9;
          this.rig.stumble(0.5);
        }
        this.y = ground;
        this.vy = groundV;
        this.grounded = true;
        this.manualJump = false;
        this.crestAir = false;
        if (kick) {
          this.onKicker = kick.k;
          this.kickEnd = kick.end;
        }
        this.airTime = 0;
        this.relArc = false;
        this.clearTricks();
        if (air > 0.25) this.events.land?.(air, tricks);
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
        crouch: this.flyTimer > 0 ? 0.8 : this.crouchTimer > 0 || this.grab > 0 ? 1 : this.grounded ? 0 : 0.35,
        air: !this.grounded,
        speed: clamp(this.speed / Math.max(maxSpeed, 1), 0, 1),
        spin: this.spin,
        flip: this.flip,
        load: this.load,
        motion: this.state === 'ride' && this.flyTimer <= 0 && this.speed > 1 ? 1 : 0,
        grab: this.grab > 0 ? 1 : 0,
        stagger: this.state === 'ride' ? Math.min(1, this.wobble / 2) : 0,
      },
      reducedMotion,
    );
  }

  get lateralVelocity() {
    return this.lateralV;
  }
}
