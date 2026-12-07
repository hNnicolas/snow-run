import { Color, Vector3 } from 'three';

export type AmbianceId = 'day' | 'sunset' | 'night';

export interface Ambiance {
  id: AmbianceId;
  sky: { top: Color; horizon: Color; bottom: Color };
  sunDir: Vector3;
  sunColor: Color;
  sunIntensity: number;
  sunDisc: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  ambient: number;
  fog: Color;
  fogNear: number;
  fogFar: number;
  exposure: number;
  glow: number;
  stars: number;
  aurora: number;
  clouds: number;
  snowTint: Color;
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
    sunIntensity: 3.4,
    sunDisc: 1,
    hemiSky: c(0xa9c9f5),
    hemiGround: c(0x9fb0c8),
    hemiIntensity: 1.0,
    ambient: 0.05,
    fog: c(0xd3e4f5),
    fogNear: 70,
    fogFar: 430,
    exposure: 0.9,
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
    hemiSky: c(0x8f86d0),
    hemiGround: c(0xc99a8c),
    hemiIntensity: 1.0,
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
    sunIntensity: 1.55,
    sunDisc: 0,
    hemiSky: c(0x5272bd),
    hemiGround: c(0x2a3d6e),
    hemiIntensity: 1.35,
    ambient: 0.08,
    fog: c(0x1b2d58),
    fogNear: 40,
    fogFar: 330,
    exposure: 1.1,
    glow: 2.6,
    stars: 1,
    aurora: 0.9,
    clouds: 0.25,
    snowTint: c(0xdbe6ff),
    haze: 0.55,
    peakTint: c(0xbfd0ff),
  },
};

const mixColor = (a: Color, b: Color, t: number) => a.clone().lerp(b, t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Light between two ambiances, for a time of day that moves. When the sun hands over to the moon
 * (dusk) or the moon to the sun (dawn), the first light sinks under the horizon, light dips, then the
 * other one rises: neither ever slides across the sky towards the other.
 */
export function blendAmbiance(a: Ambiance, b: Ambiance, t: number): Ambiance {
  const k = Math.min(1, Math.max(0, t));
  const handover = a.sunDisc > 0.5 !== b.sunDisc > 0.5;
  let sunDir: Vector3;
  let sunDisc = mix(a.sunDisc, b.sunDisc, k);
  let dusk = 1;
  if (handover) {
    const first = k < 0.5;
    const low = first ? k * 2 : (1 - k) * 2;
    const src = first ? a.sunDir : b.sunDir;
    sunDir = src.clone().setY(src.y - low * 0.22).normalize();
    sunDisc = first ? a.sunDisc : b.sunDisc;
    dusk = 1 - 0.75 * Math.max(0, 1 - Math.abs(k - 0.5) / 0.2);
  } else sunDir = a.sunDir.clone().lerp(b.sunDir, k).normalize();
  return {
    id: k < 0.5 ? a.id : b.id,
    sky: { top: mixColor(a.sky.top, b.sky.top, k), horizon: mixColor(a.sky.horizon, b.sky.horizon, k), bottom: mixColor(a.sky.bottom, b.sky.bottom, k) },
    sunDir,
    sunColor: mixColor(a.sunColor, b.sunColor, k),
    sunIntensity: mix(a.sunIntensity, b.sunIntensity, k) * dusk,
    sunDisc,
    hemiSky: mixColor(a.hemiSky, b.hemiSky, k),
    hemiGround: mixColor(a.hemiGround, b.hemiGround, k),
    hemiIntensity: mix(a.hemiIntensity, b.hemiIntensity, k),
    ambient: mix(a.ambient, b.ambient, k),
    fog: mixColor(a.fog, b.fog, k),
    fogNear: mix(a.fogNear, b.fogNear, k),
    fogFar: mix(a.fogFar, b.fogFar, k),
    exposure: mix(a.exposure, b.exposure, k),
    glow: mix(a.glow, b.glow, k),
    stars: mix(a.stars, b.stars, k * k),
    aurora: mix(a.aurora, b.aurora, k * k),
    clouds: mix(a.clouds, b.clouds, k),
    snowTint: mixColor(a.snowTint, b.snowTint, k),
    haze: mix(a.haze, b.haze, k),
    peakTint: mixColor(a.peakTint, b.peakTint, k),
  };
}
