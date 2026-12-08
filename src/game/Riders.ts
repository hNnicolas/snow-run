import type { CharacterAsset, CharacterName } from '../core/Assets';
import type { SuitFit } from './Fit';
import type { Segment } from './PoseSource';

export type RiderId = 'alex' | 'mia' | 'nina' | 'bjorn' | 'zoe' | 'lily' | 'leo' | 'rudy' | 'yuki' | 'sora' | 'kira' | 'ava';
export type BoneKey = 'root' | 'torso' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'handL' | 'handR' | 'kneeL' | 'kneeR';
export type ClipName = 'idle' | 'jump' | 'fall' | 'crouch' | 'die' | 'emote-yes' | 'sprint' | 'drive' | 'sit' | 'static';

export interface RigProfile {
  kind: 'kenney' | 'cc';
  bones: Record<BoneKey, string>;
  /** Bone pairs aimed like the instructor's body segments. */
  segments?: Record<Segment, [string, string]>;
  chest?: string;
  feet?: [string, string];
  eyes?: [string, string];
  /** Head raised over the copied chest (rad): the rider looks down the slope, not at the skis. */
  lookUp?: number;
  /** Pack clip per game action; missing = keep the current clip. */
  clips: Partial<Record<ClipName, string>>;
  height: number;
  hats: boolean;
}

export const KENNEY: RigProfile = {
  kind: 'kenney',
  bones: {
    root: 'root',
    torso: 'torso',
    head: 'head',
    armL: 'arm-left',
    armR: 'arm-right',
    legL: 'leg-left',
    legR: 'leg-right',
    handL: 'arm-left',
    handR: 'arm-right',
    kneeL: '',
    kneeR: '',
  },
  clips: { idle: 'idle', jump: 'jump', fall: 'fall', crouch: 'crouch', die: 'die', 'emote-yes': 'emote-yes', sprint: 'sprint', drive: 'drive', sit: 'sit', static: 'static' },
  height: 1.6,
  hats: true,
};

/** Character Creator riders: shared CC base skeleton with real eyes and twist bones, A-pose rest. */
export const CC: RigProfile = {
  kind: 'cc',
  bones: {
    root: 'Hip',
    torso: 'Waist',
    head: 'Head',
    armL: 'L_Upperarm',
    armR: 'R_Upperarm',
    legL: 'L_Thigh',
    legR: 'R_Thigh',
    handL: 'L_Hand',
    handR: 'R_Hand',
    kneeL: 'L_Calf',
    kneeR: 'R_Calf',
  },
  segments: {
    abdomen: ['Waist', 'Spine02'],
    chest: ['Spine02', 'NeckTwist01'],
    thighL: ['L_Thigh', 'L_Calf'],
    shinL: ['L_Calf', 'L_Foot'],
    thighR: ['R_Thigh', 'R_Calf'],
    shinR: ['R_Calf', 'R_Foot'],
    armL: ['L_Upperarm', 'L_Forearm'],
    forearmL: ['L_Forearm', 'L_Hand'],
    armR: ['R_Upperarm', 'R_Forearm'],
    forearmR: ['R_Forearm', 'R_Hand'],
  },
  chest: 'Spine02',
  feet: ['L_Foot', 'R_Foot'],
  eyes: ['L_Eye', 'R_Eye'],
  lookUp: 0.65,
  clips: {},
  height: 1.72,
  hats: true,
};

/** Rider's own ski suit; a shop suit replaces jacket and accent. */
export interface SuitColors {
  jacket: number;
  pants: number;
  accent: number;
  gloves: number;
}

/** Personal stance layered over the instructor's posture (rad unless noted). */
export interface RiderStyle {
  /** Extra knee and hip flex, 0..0.4. */
  crouch: number;
  /** Chest pitched forward. */
  chest: number;
  /** Arms spread out (negative: tucked in). */
  arms: number;
  /** Hands raised forward. */
  reach: number;
  /** Head tilted to the side. */
  tilt: number;
  /** Ski stance width (m, both skis). */
  stance: number;
  /** Shoulders turned toward the slope (rad): a snowboarder's open or closed upper body. */
  twist?: number;
  /** Lead arm forward, the other back (rad). */
  lead?: number;
  /** Gaze raised (positive) or lowered (rad). */
  look?: number;
  /** Personal rhythm: breathing, sway and knee pump, in cycles per second. */
  tempo?: number;
  /** Amplitude of that rhythm (rad). */
  sway?: number;
  /** Phase of the rhythm (0..1): riders never move in unison. */
  phase?: number;
  /** Overrides on a snowboard: arms, knees and shoulders change with the gear. */
  board?: Partial<Omit<RiderStyle, 'board'>>;
}

/** Each rider rides differently: one perk of their own on the slope. */
export type PerkKind = 'agility' | 'jump' | 'recover' | 'boost' | 'tricks' | 'speed' | 'shield' | 'powers' | 'float' | 'magnet' | 'flakes' | 'score';
export interface Perk {
  kind: PerkKind;
  /** Fraction (0.12 = +12 %), except `magnet` (reach in metres) and `shield` (1). */
  value: number;
}

export interface RiderDef {
  id: RiderId;
  price: number;
  kenney?: CharacterName;
  beanie: number | null;
  height: number;
  suit: SuitColors;
  style: RiderStyle;
  /** Softer, rounder face (0..1). */
  kawaii?: number;
  /** Tailored suit instead of the stock puffer. */
  fit?: SuitFit;
  /** Smooth hard-shell jacket instead of the quilted puffer. */
  shell?: boolean;
  /** Gear shown in the shop viewer. */
  ride?: 'ski' | 'board';
  perk: Perk;
}

export const RIDERS: RiderDef[] = [
  { id: 'alex', price: 0, shell: true, beanie: null, height: 1.8, suit: { jacket: 0xd8282f, pants: 0x1d2a44, accent: 0xffffff, gloves: 0x1b1d22 }, style: { crouch: 0.22, chest: 0.12, arms: -0.1, reach: 0.25, tilt: 0, stance: 0.12, lead: 0.05, look: 0.05, tempo: 0.9, sway: 0.025, phase: 0.1, board: { crouch: 0.2, chest: 0.08, arms: 0.15, reach: 0.1, twist: -0.22, lead: 0.3 } }, fit: { shell: 0.01, waist: 0.004, legs: 0.005 }, perk: { kind: 'agility', value: 0.12 } },
  { id: 'mia', price: 0, beanie: null, height: 1.66, suit: { jacket: 0x36a3ff, pants: 0xeef2f7, accent: 0xff5a8a, gloves: 0xff5a8a }, style: { crouch: 0.05, chest: -0.05, arms: 0.2, reach: 0, tilt: 0.12, stance: 0.14, lead: -0.08, tempo: 1.2, sway: 0.05, phase: 0.35, board: { crouch: 0.1, arms: 0.35, twist: -0.15, lead: 0.2, tilt: 0.15 } }, kawaii: 1, fit: { shell: 0.012, waist: 0.016, legs: 0.006 }, perk: { kind: 'jump', value: 0.12 } },
  { id: 'nina', price: 1500, beanie: null, height: 1.68, suit: { jacket: 0x1fb5a8, pants: 0x22303d, accent: 0xffcf4d, gloves: 0x22303d }, style: { crouch: 0.12, chest: 0.05, arms: 0.05, reach: 0.15, tilt: -0.06, stance: 0.13, lead: 0.1, look: 0.08, tempo: 1, sway: 0.02, phase: 0.6, board: { crouch: 0.18, arms: 0.05, twist: -0.3, lead: 0.35, look: 0.12 } }, kawaii: 0.5, fit: { shell: 0.012, waist: 0.016, legs: 0.006 }, perk: { kind: 'recover', value: 0.4 } },
  { id: 'ava', price: 2000, beanie: null, height: 1.63, suit: { jacket: 0x9c2a4a, pants: 0x232733, accent: 0xf4e6d4, gloves: 0xf4e6d4 }, style: { crouch: 0.14, chest: 0.04, arms: 0.15, reach: 0.12, tilt: 0.06, stance: 0.13, lead: 0.04, look: 0.05, tempo: 1.05, sway: 0.04, phase: 0.4, board: { crouch: 0.16, arms: 0.2, twist: -0.25, lead: 0.3, tilt: 0.06 } }, fit: { shell: 0.012, waist: 0.016, legs: 0.006 }, perk: { kind: 'score', value: 0.08 } },
  { id: 'bjorn', price: 2500, shell: true, beanie: null, height: 1.84, suit: { jacket: 0x2e7d32, pants: 0x2a2d33, accent: 0xffa21a, gloves: 0x5a3a22 }, style: { crouch: 0.02, chest: -0.08, arms: 0.3, reach: -0.1, tilt: 0, stance: 0.17, twist: 0.05, look: -0.04, tempo: 0.7, sway: 0.03, phase: 0.85, board: { crouch: 0.05, arms: 0.25, twist: -0.1, lead: 0.1 } }, fit: { shell: 0.008, waist: 0, legs: 0.005 }, perk: { kind: 'boost', value: 0.5 } },
  { id: 'zoe', price: 3200, beanie: null, height: 1.62, suit: { jacket: 0xff6fae, pants: 0x2b2d42, accent: 0xffffff, gloves: 0xffffff }, style: { crouch: 0.16, chest: 0.08, arms: 0.12, reach: 0.1, tilt: 0.1, stance: 0.12, lead: 0.15, tempo: 1.3, sway: 0.06, phase: 0.2, board: { crouch: 0.14, arms: 0.3, reach: 0.05, twist: -0.35, lead: 0.4, tilt: 0.14 } }, ride: 'board', fit: { shell: 0.012, waist: 0.016, legs: 0.006 }, perk: { kind: 'tricks', value: 0.35 } },
  { id: 'lily', price: 4000, beanie: null, height: 1.64, suit: { jacket: 0x7e57c2, pants: 0x1b1b1f, accent: 0xb3e5fc, gloves: 0xb3e5fc }, style: { crouch: 0.08, chest: 0, arms: -0.05, reach: 0.3, tilt: -0.1, stance: 0.11, look: 0.06, tempo: 0.8, sway: 0.035, phase: 0.5, board: { crouch: 0.1, arms: 0.1, reach: 0.3, twist: -0.2, lead: 0.25, tilt: -0.08 } }, ride: 'board', fit: { shell: 0.012, waist: 0.016, legs: 0.006 }, perk: { kind: 'speed', value: 0.06 } },
  { id: 'leo', price: 5000, shell: true, beanie: null, height: 1.74, suit: { jacket: 0xff7a1a, pants: 0x2f3e46, accent: 0xf4f6fa, gloves: 0x2f3e46 }, style: { crouch: 0.28, chest: 0.18, arms: 0.05, reach: 0.2, tilt: 0.05, stance: 0.15, lead: 0.12, look: 0.1, tempo: 1.1, sway: 0.03, phase: 0.7, board: { crouch: 0.3, chest: 0.2, arms: 0.1, twist: -0.4, lead: 0.45 } }, ride: 'board', fit: { shell: 0.01, waist: 0.004, legs: 0.005 }, perk: { kind: 'shield', value: 1 } },
  { id: 'kira', price: 5500, beanie: null, height: 1.65, suit: { jacket: 0xf6f1ea, pants: 0x2b1d2f, accent: 0xff3d8b, gloves: 0xff3d8b }, style: { crouch: 0.1, chest: -0.02, arms: 0.25, reach: 0.05, tilt: 0.16, stance: 0.12, lead: 0.1, look: 0.04, tempo: 1.25, sway: 0.065, phase: 0.75, board: { crouch: 0.12, arms: 0.4, reach: 0.05, twist: -0.3, lead: 0.35, tilt: 0.18 } }, ride: 'board', fit: { shell: 0.012, waist: 0.016, legs: 0.006 }, perk: { kind: 'flakes', value: 0.2 } },
  { id: 'rudy', price: 6000, shell: true, beanie: null, height: 1.7, suit: { jacket: 0xffcc00, pants: 0x1b1b1f, accent: 0xd8282f, gloves: 0x1b1b1f }, style: { crouch: 0.1, chest: -0.02, arms: 0.35, reach: 0.05, tilt: -0.08, stance: 0.16, lead: -0.12, tempo: 1.5, sway: 0.07, phase: 0.95, board: { crouch: 0.12, arms: 0.45, twist: -0.2, lead: 0.15, tilt: -0.12 } }, fit: { shell: 0.01, waist: 0.004, legs: 0.005 }, perk: { kind: 'powers', value: 0.3 } },
  // Kids: big heads, short limbs.
  { id: 'yuki', price: 7000, beanie: null, height: 1.24, suit: { jacket: 0xffb3cf, pants: 0x8fd6e8, accent: 0xfff3a6, gloves: 0xfff3a6 }, style: { crouch: 0.18, chest: 0.02, arms: 0.4, reach: 0.05, tilt: 0.16, stance: 0.1, look: 0.06, tempo: 1.6, sway: 0.06, phase: 0.15, board: { crouch: 0.2, arms: 0.45, twist: -0.15, lead: 0.2 } }, perk: { kind: 'float', value: 0.18 } },
  { id: 'sora', price: 7000, beanie: null, height: 1.28, suit: { jacket: 0x7fd36b, pants: 0x3b5bdb, accent: 0xffd23f, gloves: 0x3b5bdb }, style: { crouch: 0.24, chest: 0.12, arms: 0.3, reach: 0.25, tilt: -0.12, stance: 0.12, lead: 0.08, tempo: 1.4, sway: 0.05, phase: 0.45, board: { crouch: 0.26, arms: 0.35, twist: -0.25, lead: 0.3 } }, ride: 'board', perk: { kind: 'magnet', value: 9 } },
];

/** Perk value multiplier for a kind, 0 when the rider has another perk. */
export const perkOf = (id: string, kind: PerkKind) => {
  const p = riderDef(id).perk;
  return p.kind === kind ? p.value : 0;
};

export const riderDef = (id: string) => RIDERS.find((r) => r.id === id) ?? RIDERS[0];

export const riderModel = (id: string, asset: CharacterAsset) => {
  const def = riderDef(id);
  return { asset, profile: { ...CC, height: def.height }, suit: def.suit, style: def.style, face: def.kawaii, fit: def.fit, shell: def.shell };
};

/** Riders met on the piste: two skiers, two snowboarders. */
export const PISTE_RIDERS: [RiderId, 'ski' | 'board'][] = [
  ['nina', 'ski'],
  ['leo', 'board'],
  ['zoe', 'board'],
  ['bjorn', 'ski'],
];
