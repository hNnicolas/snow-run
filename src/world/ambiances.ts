import { Color, Vector3 } from 'three';

export type AmbianceId = 'day' | 'sunset' | 'night';

export interface Ambiance {
  id: AmbianceId;
  sky: { top: Color; horizon: Color; bottom: Color };
  sunDir: Vector3; // direction vers le soleil (ou la lune)
  sunColor: Color;
  sunIntensity: number;
  sunDisc: number; // 1 = soleil, 0 = lune
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  ambient: number;
  fog: Color;
  fogNear: number;
  fogFar: number;
  exposure: number;
  /** Teinte et force de l'éclairage des fenêtres, guirlandes, lanternes. */
  glow: number;
  stars: number;
  aurora: number;
  clouds: number;
  snowTint: Color;
  /** Mélange de la perspective atmosphérique sur les montagnes lointaines. */
  haze: number;
  peakTint: Color;
}

const c = (hex: number) => new Color(hex);
const dir = (az: number, el: number) =>
  new Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();

export const AMBIANCES: Record<AmbianceId, Ambiance> = {
  day: {
    id: 'day',
    sky: { top: c(0x2f6fd6), horizon: c(0xcfe3f7), bottom: c(0xe8f1fb) },
    sunDir: dir(0.55, 0.62),
    sunColor: c(0xfff4e6),
    sunIntensity: 3.1,
    sunDisc: 1,
    hemiSky: c(0xbcd8ff),
    hemiGround: c(0xf0f4ff),
    hemiIntensity: 1.25,
    ambient: 0.05,
    fog: c(0xd3e4f5),
    fogNear: 70,
    fogFar: 430,
    exposure: 0.92,
    glow: 0.35,
    stars: 0,
    aurora: 0,
    clouds: 0.6,
    snowTint: c(0xffffff),
    haze: 0.55,
    peakTint: c(0xffffff),
  },
  sunset: {
    id: 'sunset',
    sky: { top: c(0x3b3f8f), horizon: c(0xff9a62), bottom: c(0xf6c7a8) },
    sunDir: dir(-0.35, 0.09),
    sunColor: c(0xffa868),
    sunIntensity: 2.6,
    sunDisc: 1,
    hemiSky: c(0x9a8ad8),
    hemiGround: c(0xffc9a3),
    hemiIntensity: 1.05,
    ambient: 0.06,
    fog: c(0xe7a98f),
    fogNear: 60,
    fogFar: 400,
    exposure: 0.95,
    glow: 1.2,
    stars: 0.12,
    aurora: 0,
    clouds: 0.75,
    snowTint: c(0xfff0ea),
    haze: 0.5,
    peakTint: c(0xffb7a0),
  },
  night: {
    id: 'night',
    sky: { top: c(0x050b24), horizon: c(0x1d3466), bottom: c(0x13244a) },
    sunDir: dir(0.4, 0.52),
    sunColor: c(0x9fb8ff),
    sunIntensity: 1.25,
    sunDisc: 0,
    hemiSky: c(0x3f5fa8),
    hemiGround: c(0x1a2a52),
    hemiIntensity: 1.1,
    ambient: 0.08,
    fog: c(0x1b2d58),
    fogNear: 40,
    fogFar: 330,
    exposure: 1.05,
    glow: 2.6,
    stars: 1,
    aurora: 0.9,
    clouds: 0.25,
    snowTint: c(0xdbe6ff),
    haze: 0.55,
    peakTint: c(0xbfd0ff),
  },
};
