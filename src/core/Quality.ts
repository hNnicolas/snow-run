export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  pixelRatio: number;
  shadows: number;
  bloom: boolean;
  snowflakes: number;
  density: number;
  spray: number;
  sparkle: boolean;
  viewDistance: number;
}

export const PROFILES: Record<QualityTier, Omit<QualityProfile, 'pixelRatio'> & { maxPixelRatio: number }> = {
  low: { tier: 'low', maxPixelRatio: 1, shadows: 0, bloom: false, snowflakes: 1200, density: 0.45, spray: 160, sparkle: false, viewDistance: 300 },
  medium: { tier: 'medium', maxPixelRatio: 1.5, shadows: 1024, bloom: false, snowflakes: 2600, density: 0.72, spray: 320, sparkle: true, viewDistance: 380 },
  high: { tier: 'high', maxPixelRatio: 2, shadows: 2048, bloom: true, snowflakes: 5000, density: 1, spray: 520, sparkle: true, viewDistance: 440 },
};

export function detectTier(): QualityTier {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 600;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if ((coarse && cores <= 4) || memory <= 2) return 'low';
  if (coarse || small || cores <= 4 || memory <= 4) return 'medium';
  return 'high';
}

/** Phones and tablets: small, dense screens where pixel count, not detail, drains the GPU and battery. */
const TOUCH_MAX_PIXEL_RATIO = 1.3;

export function profileFor(tier: QualityTier): QualityProfile {
  const p = PROFILES[tier];
  const cap = matchMedia('(pointer: coarse)').matches ? Math.min(p.maxPixelRatio, TOUCH_MAX_PIXEL_RATIO) : p.maxPixelRatio;
  return { ...p, pixelRatio: Math.min(window.devicePixelRatio || 1, cap) };
}
