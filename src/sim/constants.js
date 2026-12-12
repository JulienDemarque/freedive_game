/**
 * Shared tunables for physiology, buoyancy, and locomotion.
 * Targets: docs/freedive-physics.md + docs/game-tuning.md
 * (monofin cruise ~1.2 m/s; MAX_SPEED ≤~2.5; buoyancy plateaus past RV).
 */

export const SURFACE_Y = 0;
export const FREEFALL_DEPTH = 22; // neutral → negative band
/** World / clamp depth — deep enough for elite CWT (~130 m) with margin. */
export const MAX_VISUAL_DEPTH = 150;

/** Residual volume / TLC — Boyle compression floors here (lungs don't shrink further). */
export const RV_FRACTION = 0.2;
/** Depth (m) where full-lung Boyle volume hits RV: 10 × (1/RV − 1) ≈ 40 m. */
export const RV_DEPTH_M = 10 * (1 / RV_FRACTION - 1);

/**
 * Base O₂ drain (normalized stores / s) before profile metabolism, effort, MDR, stores.
 * Calibrated so beginner glide ≈ 60–90 s usable apnea (see profiles + breath tests).
 */
export const O2_DRAIN_PER_SEC = 0.028;
export const O2_RECOVER_PER_SEC = 0.24;
/** Base CO₂ rise — urge should climb well before blackout on a sane dive. */
export const CO2_RISE_PER_SEC = 0.022;
export const CO2_RECOVER_PER_SEC = 0.32; // dumps fast at surface

export const HR_SURFACE = 72;
export const HR_MDR_FLOOR = 48; // mild bradycardia feel, not medical

export const THRUST_FORCE = 14; // TODO retune — see game-tuning.md (cruise ~1.2 m/s, not ~6)
export const BUOYANCY_SURFACE = 3.2; // clearly positive near surface
export const BUOYANCY_NEUTRAL = 0.05; // near-zero around ~22 m
export const BUOYANCY_DEEP = -3.8; // clamp floor past RV — do not go more negative
export const DRAG = 1.15;
export const MAX_SPEED = 12; // TODO retune → ~2.2 (real monofin ≪ 6 m/s)
export const STEER_RATE = 1.55; // rad/s at full stick

/** OTS follow: +Y height over shoulder, +Z distance behind diver (local). */
export const CAM_OFFSET = Object.freeze({ x: 0.55, y: 1.52, z: 5.2 });
