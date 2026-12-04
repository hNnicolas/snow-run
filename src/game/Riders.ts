import type { CharacterName } from '../core/Assets';

export type RiderId = 'alex' | 'mia' | 'nina' | 'bjorn' | 'zoe' | 'lily' | 'leo' | 'rudy';
export type BoneKey = 'root' | 'torso' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'handL' | 'handR' | 'kneeL' | 'kneeR';
export type ClipName = 'idle' | 'jump' | 'fall' | 'crouch' | 'die' | 'emote-yes' | 'sprint' | 'drive' | 'sit' | 'static';

export interface RigProfile {
  kind: 'kenney' | 'quaternius';
  bones: Record<BoneKey, string>;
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

/** Quaternius modular men / women: shared 62-bone rig with knees, static rest pose (arms out). */
export const QUATERNIUS: RigProfile = {
  kind: 'quaternius',
  bones: {
    root: 'Root',
    torso: 'Torso',
    head: 'Head',
    armL: 'UpperArmL',
    armR: 'UpperArmR',
    legL: 'UpperLegL',
    legR: 'UpperLegR',
    handL: 'WristL',
    handR: 'WristR',
    kneeL: 'LowerLegL',
    kneeR: 'LowerLegR',
  },
  clips: {},
  height: 1.7,
  hats: false,
};

/** Rider's own ski suit; a shop suit replaces jacket and accent. */
export interface SuitColors {
  jacket: number;
  pants: number;
  accent: number;
}

export interface RiderDef {
  id: RiderId;
  price: number;
  kenney?: CharacterName;
  beanie: number | null;
  suit: SuitColors;
}

export const RIDERS: RiderDef[] = [
  { id: 'alex', price: 0, beanie: null, suit: { jacket: 0xd8282f, pants: 0x1d2a44, accent: 0xffffff } },
  { id: 'mia', price: 0, beanie: null, suit: { jacket: 0x36a3ff, pants: 0xeef2f7, accent: 0xff5a8a } },
  { id: 'nina', price: 1500, beanie: null, suit: { jacket: 0x1fb5a8, pants: 0x22303d, accent: 0xffcf4d } },
  { id: 'bjorn', price: 2500, beanie: null, suit: { jacket: 0x2e7d32, pants: 0x2a2d33, accent: 0xffa21a } },
  { id: 'zoe', price: 3200, beanie: null, suit: { jacket: 0xff6fae, pants: 0x2b2d42, accent: 0xffffff } },
  { id: 'lily', price: 4000, beanie: null, suit: { jacket: 0x7e57c2, pants: 0x1b1b1f, accent: 0xb3e5fc } },
  { id: 'leo', price: 5000, beanie: null, suit: { jacket: 0xff7a1a, pants: 0x2f3e46, accent: 0xf4f6fa } },
  { id: 'rudy', price: 6000, beanie: null, suit: { jacket: 0xffcc00, pants: 0x1b1b1f, accent: 0xd8282f } },
];

export const riderDef = (id: string) => RIDERS.find((r) => r.id === id) ?? RIDERS[0];

/** Riders met on the piste: two skiers, two snowboarders. */
export const PISTE_RIDERS: [RiderId, 'ski' | 'board'][] = [
  ['nina', 'ski'],
  ['leo', 'board'],
  ['zoe', 'board'],
  ['bjorn', 'ski'],
];
