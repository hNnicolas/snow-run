import type { CharacterAsset, CharacterName } from '../core/Assets';
import type { Segment } from './PoseSource';

export type RiderId = 'alex' | 'mia' | 'nina' | 'bjorn' | 'zoe' | 'lily' | 'leo' | 'rudy' | 'yuki' | 'sora';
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
}

export interface RiderDef {
  id: RiderId;
  price: number;
  kenney?: CharacterName;
  beanie: number | null;
  height: number;
  suit: SuitColors;
  style: RiderStyle;
}

export const RIDERS: RiderDef[] = [
  { id: 'alex', price: 0, beanie: null, height: 1.8, suit: { jacket: 0xd8282f, pants: 0x1d2a44, accent: 0xffffff, gloves: 0x1b1d22 }, style: { crouch: 0.22, chest: 0.12, arms: -0.1, reach: 0.25, tilt: 0, stance: 0.12 } },
  { id: 'mia', price: 0, beanie: null, height: 1.66, suit: { jacket: 0x36a3ff, pants: 0xeef2f7, accent: 0xff5a8a, gloves: 0xff5a8a }, style: { crouch: 0.05, chest: -0.05, arms: 0.2, reach: 0, tilt: 0.12, stance: 0.14 } },
  { id: 'nina', price: 1500, beanie: null, height: 1.68, suit: { jacket: 0x1fb5a8, pants: 0x22303d, accent: 0xffcf4d, gloves: 0x22303d }, style: { crouch: 0.12, chest: 0.05, arms: 0.05, reach: 0.15, tilt: -0.06, stance: 0.13 } },
  { id: 'bjorn', price: 2500, beanie: null, height: 1.84, suit: { jacket: 0x2e7d32, pants: 0x2a2d33, accent: 0xffa21a, gloves: 0x5a3a22 }, style: { crouch: 0.02, chest: -0.08, arms: 0.3, reach: -0.1, tilt: 0, stance: 0.17 } },
  { id: 'zoe', price: 3200, beanie: null, height: 1.62, suit: { jacket: 0xff6fae, pants: 0x2b2d42, accent: 0xffffff, gloves: 0xffffff }, style: { crouch: 0.16, chest: 0.08, arms: 0.12, reach: 0.1, tilt: 0.1, stance: 0.12 } },
  { id: 'lily', price: 4000, beanie: null, height: 1.64, suit: { jacket: 0x7e57c2, pants: 0x1b1b1f, accent: 0xb3e5fc, gloves: 0xb3e5fc }, style: { crouch: 0.08, chest: 0, arms: -0.05, reach: 0.3, tilt: -0.1, stance: 0.11 } },
  { id: 'leo', price: 5000, beanie: null, height: 1.74, suit: { jacket: 0xff7a1a, pants: 0x2f3e46, accent: 0xf4f6fa, gloves: 0x2f3e46 }, style: { crouch: 0.28, chest: 0.18, arms: 0.05, reach: 0.2, tilt: 0.05, stance: 0.15 } },
  { id: 'rudy', price: 6000, beanie: null, height: 1.7, suit: { jacket: 0xffcc00, pants: 0x1b1b1f, accent: 0xd8282f, gloves: 0x1b1b1f }, style: { crouch: 0.1, chest: -0.02, arms: 0.35, reach: 0.05, tilt: -0.08, stance: 0.16 } },
  // Kids: big heads, short limbs.
  { id: 'yuki', price: 7000, beanie: null, height: 1.24, suit: { jacket: 0xffb3cf, pants: 0x8fd6e8, accent: 0xfff3a6, gloves: 0xfff3a6 }, style: { crouch: 0.18, chest: 0.02, arms: 0.4, reach: 0.05, tilt: 0.16, stance: 0.1 } },
  { id: 'sora', price: 7000, beanie: null, height: 1.28, suit: { jacket: 0x7fd36b, pants: 0x3b5bdb, accent: 0xffd23f, gloves: 0x3b5bdb }, style: { crouch: 0.24, chest: 0.12, arms: 0.3, reach: 0.25, tilt: -0.12, stance: 0.12 } },
];

export const riderDef = (id: string) => RIDERS.find((r) => r.id === id) ?? RIDERS[0];

export const riderModel = (id: string, asset: CharacterAsset) => {
  const def = riderDef(id);
  return { asset, profile: { ...CC, height: def.height }, suit: def.suit, style: def.style };
};

/** Riders met on the piste: two skiers, two snowboarders. */
export const PISTE_RIDERS: [RiderId, 'ski' | 'board'][] = [
  ['nina', 'ski'],
  ['leo', 'board'],
  ['zoe', 'board'],
  ['bjorn', 'ski'],
];
