/**
 * Phone-friendly render budgets for the 3D column.
 * Inspired by Ultra-Water's mobile profile (resolution / pass cuts) —
 * we keep one WebGL scene and scale mesh/shader cost instead of FFT/RTs.
 *
 * @see https://github.com/IanCadle/Ultra-Water (MIT)
 */

/** @typedef {'high' | 'medium' | 'low'} QualityTier */

/**
 * Detect a coarse pointer / small viewport / force flags.
 * URL: `?quality=high|medium|low` or `?mobile` / `?desktop`.
 * @param {{ search?: string, matchMedia?: Function, devicePixelRatio?: number, innerWidth?: number } | undefined} env
 * @returns {QualityTier}
 */
export function detectQualityTier(env) {
  const g =
    env ||
    (typeof globalThis !== "undefined"
      ? {
          search: typeof location !== "undefined" ? location.search : "",
          matchMedia: typeof matchMedia === "function" ? matchMedia.bind(globalThis) : undefined,
          devicePixelRatio:
            typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
          innerWidth: typeof innerWidth === "number" ? innerWidth : 1280,
        }
      : { search: "", devicePixelRatio: 1, innerWidth: 1280 });

  const params = new URLSearchParams(g.search || "");
  const forced = (params.get("quality") || "").toLowerCase();
  if (forced === "high" || forced === "medium" || forced === "low") return forced;
  if (params.has("desktop")) return "high";
  if (params.has("mobile")) return "low";

  let coarse = false;
  try {
    coarse = Boolean(g.matchMedia?.("(pointer: coarse)")?.matches);
  } catch {
    coarse = false;
  }
  const narrow = (g.innerWidth || 1280) <= 900;
  const hiDpr = (g.devicePixelRatio || 1) > 2.25;
  if (coarse || (narrow && hiDpr)) return "low";
  if (narrow || hiDpr) return "medium";
  return "high";
}

/**
 * Budgets per tier — keep phone draw counts / fragment cost down.
 * @param {QualityTier} tier
 */
export function qualityBudgets(tier = "high") {
  const t = tier === "low" || tier === "medium" ? tier : "high";
  if (t === "low") {
    return {
      tier: "low",
      pixelRatioCap: 0.75,
      surfaceSegments: 40,
      gerstnerWaves: 4,
      causticDiscs: 10,
      shallowShafts: 6,
      midShafts: 3,
      snowNear: 420,
      snowFar: 280,
      kelpScale: 0.65,
      glitter: false,
      chromaticFringe: false,
      cloudOctaves: 1,
      causticLoops: 3,
      shaftShader: true,
      undersideCaustics: false,
      envMapSize: 16,
      envMapIntervalSec: 1.6,
      envMapMix: 0.72,
    };
  }
  if (t === "medium") {
    return {
      tier: "medium",
      pixelRatioCap: 1,
      surfaceSegments: 56,
      gerstnerWaves: 5,
      causticDiscs: 16,
      shallowShafts: 10,
      midShafts: 4,
      snowNear: 650,
      snowFar: 480,
      kelpScale: 0.85,
      glitter: true,
      chromaticFringe: true,
      cloudOctaves: 2,
      causticLoops: 4,
      shaftShader: true,
      undersideCaustics: true,
      envMapSize: 32,
      envMapIntervalSec: 0.55,
      envMapMix: 0.85,
    };
  }
  return {
    tier: "high",
    pixelRatioCap: 1,
    surfaceSegments: 72,
    gerstnerWaves: 6,
    causticDiscs: 22,
    shallowShafts: 14,
    midShafts: 6,
    snowNear: 900,
    snowFar: 700,
    kelpScale: 1,
    glitter: true,
    chromaticFringe: true,
    cloudOctaves: 3,
    causticLoops: 4,
    shaftShader: true,
    undersideCaustics: true,
    envMapSize: 64,
    envMapIntervalSec: 0.28,
    envMapMix: 0.92,
  };
}

/**
 * Rough relative fragment cost vs high (for frame-budget notes / tests).
 * @param {QualityTier} tier
 */
export function qualityRelativeCost(tier = "high") {
  const b = qualityBudgets(tier);
  // Weighted draw/fragment proxy — not GPU ms.
  const verts = b.surfaceSegments * b.surfaceSegments;
  const fx = b.causticDiscs + b.shallowShafts + b.midShafts;
  const snow = b.snowNear + b.snowFar;
  const envCost = (b.envMapSize || 32) / 64;
  const shader =
    (b.glitter ? 1.15 : 1) *
    (b.chromaticFringe ? 1.1 : 1) *
    (b.undersideCaustics ? 1.08 : 1) *
    (b.cloudOctaves / 3) *
    (b.causticLoops / 4) *
    (1 + 0.08 * envCost);
  const raw =
    (verts / (72 * 72)) * 0.45 + (fx / 42) * 0.3 + (snow / 1600) * 0.15 + shader * 0.1;
  return Math.round(raw * 1000) / 1000;
}
