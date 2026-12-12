/**
 * Pure water-surface constants (no Three.js) — unit-tested phone budgets.
 * Shader bake in water-surface.js must stay in sync with GERSTNER_WAVES.
 */

/** IOR water (critical angle ≈ arcsin(1/1.333) ≈ 48.6°) */
export const WATER_IOR = 1.333;
export const FRESNEL_F0 = 0.02;

/**
 * cos(θc) for water→air: sqrt(1 − 1/n²) ≈ 0.6614 (θc ≈ 48.6°)
 * @param {number} [ior]
 */
export function criticalCos(ior = WATER_IOR) {
  const n = Math.max(ior, 1.0001);
  return Math.sqrt(Math.max(0, 1 - 1 / (n * n)));
}

/**
 * Exact unpolarised Fresnel reflectance from water toward air (η = n_water).
 * Returns 1 past the critical angle (TIR).
 * @param {number} cosThetaI cosine of incidence vs surface normal (0–1)
 * @param {number} [ior]
 */
export function fresnelWaterExact(cosThetaI, ior = WATER_IOR) {
  const cosi = Math.min(1, Math.max(0, cosThetaI));
  const k = 1 - ior * ior * (1 - cosi * cosi);
  if (k < 0) return 1;
  const cost = Math.sqrt(k);
  const rs = (ior * cosi - cost) / (ior * cosi + cost);
  const rp = (cosi - ior * cost) / (cosi + ior * cost);
  return 0.5 * (rs * rs + rp * rp);
}

/**
 * 6 calm-ocean Gerstner components. Keep Σ(Q·w·A) ≤ 1 (phone crest pinch).
 * D = unit direction (xz), A = amp (m), Q = steepness, w = spatial freq, phi = phase speed.
 */
export const GERSTNER_WAVES = [
  { D: [1.0, 0.0], A: 0.11, Q: 0.45, w: 0.55, phi: 1.15 },
  { D: [0.707, 0.707], A: 0.08, Q: 0.4, w: 0.85, phi: 1.45 },
  { D: [-0.2, 0.98], A: 0.06, Q: 0.35, w: 1.05, phi: 1.7 },
  { D: [0.85, -0.53], A: 0.05, Q: 0.32, w: 1.35, phi: 2.05 },
  { D: [-0.65, 0.76], A: 0.035, Q: 0.28, w: 1.85, phi: 2.4 },
  { D: [0.4, 0.92], A: 0.025, Q: 0.25, w: 2.35, phi: 2.85 },
];

/** Σ Qᵢ wᵢ Aᵢ — must stay ≤ 1 for stable crests */
export function gerstnerSteepnessSum(waves = GERSTNER_WAVES) {
  return waves.reduce((s, w) => s + w.Q * w.w * w.A, 0);
}

/**
 * Phone budgets for the underwater TIR cubemap (no Three.js).
 * @param {'high'|'medium'|'low'|string} tier
 */
export function envMapBudgets(tier = "high") {
  if (tier === "low") {
    return { size: 16, intervalSec: 1.6, near: 0.4, far: 120, envMix: 0.72 };
  }
  if (tier === "medium") {
    return { size: 32, intervalSec: 0.55, near: 0.35, far: 160, envMix: 0.85 };
  }
  return { size: 64, intervalSec: 0.28, near: 0.3, far: 200, envMix: 0.92 };
}
