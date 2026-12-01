import type { CharacterName } from '../core/Assets';

export type RiderId = 'alex' | 'mia' | 'nina' | 'bjorn' | 'lily' | 'rudy';
export type BoneKey = 'root' | 'torso' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'handL' | 'handR';
export type ClipName = 'idle' | 'jump' | 'fall' | 'crouch' | 'die' | 'emote-yes' | 'sprint' | 'drive' | 'sit' | 'static';

/** Famille de squelette : noms d'os, clips et réglages propres à chaque pack. */
export interface RigProfile {
  kind: 'kenney' | 'gobkit';
  bones: Record<BoneKey, string>;
  /** Clip du pack pour chaque geste du jeu ; absent = on garde le clip courant. */
  clips: Partial<Record<ClipName, string>>;
  /** Hauteur visée en mètres. */
  height: number;
  /** Bonnet et masque ajoutés (les riders Gobkit ont déjà leur couvre-chef). */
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
  },
  clips: { idle: 'idle', jump: 'jump', fall: 'fall', crouch: 'crouch', die: 'die', 'emote-yes': 'emote-yes', sprint: 'sprint', drive: 'drive', sit: 'sit', static: 'static' },
  height: 1.6,
  hats: true,
};

/** Pack « marché de Noël » de Gobkit : 13 os aux noms générés, identifiés par leur position. */
export const GOBKIT: RigProfile = {
  kind: 'gobkit',
  bones: {
    root: 'n4rx9a',
    torso: 'x28zmb',
    head: 'sv6wb5',
    armL: 'ngjtgh',
    armR: 'ykv6zr',
    legL: 't3yeyr',
    legR: 'aq9v9z',
    handL: 'bpbnf3',
    handR: 'sx7pya',
  },
  clips: { idle: 'Idle', die: 'Death', 'emote-yes': 'Special' },
  height: 1.55,
  hats: false,
};

export interface RiderDef {
  id: RiderId;
  price: number;
  /** Modèle Kenney chargé au démarrage, ou fichier de public/assets/models/riders chargé à la demande. */
  kenney?: CharacterName;
  beanie: number | null;
}

export const RIDERS: RiderDef[] = [
  { id: 'alex', price: 0, kenney: 'character-male-g', beanie: 0xc62828 },
  { id: 'mia', price: 0, kenney: 'character-female-c', beanie: null },
  { id: 'nina', price: 1500, beanie: null },
  { id: 'bjorn', price: 2500, beanie: null },
  { id: 'lily', price: 4000, beanie: null },
  { id: 'rudy', price: 6000, beanie: null },
];

export const riderDef = (id: string) => RIDERS.find((r) => r.id === id) ?? RIDERS[0];
