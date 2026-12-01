/**
 * Pure water-surface constants (no Three.js) — unit-tested phone budgets.
 * Shader bake in water-surface.js must stay in sync with GERSTNER_WAVES.
 */

/** IOR water (critical angle ≈ arcsin(1/1.333) ≈ 48.6°) */
export const WATER_IOR = 1.333;
export const FRESNEL_F0 = 0.02;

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
