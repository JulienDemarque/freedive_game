import {
  BUOYANCY_DEEP,
  BUOYANCY_NEUTRAL,
  BUOYANCY_SURFACE,
  FREEFALL_DEPTH,
  RV_DEPTH_M,
  RV_FRACTION,
} from "./constants.js";
import { lerp, smoothstep } from "./math.js";

/**
 * Soft ramp into free-fall around ~22 m.
 * 0 below ~18 m, ~0.5 at mid-band, ~1 by ~28 m.
 */
export function freefallBlend(depth) {
  return smoothstep(FREEFALL_DEPTH - 4, FREEFALL_DEPTH + 6, depth);
}

/**
 * Absolute pressure in ATA (surface = 1).
 */
export function absolutePressureAta(depthM) {
  return 1 + Math.max(0, depthM) / 10;
}

/**
 * Lung volume / surface TLC under Boyle's law, floored at residual volume.
 * Past RV depth the ratio stays at RV_FRACTION — no further compression.
 */
export function lungVolumeRatio(depthM, rvFraction = RV_FRACTION) {
  const boyle = 1 / absolutePressureAta(depthM);
  return Math.max(boyle, rvFraction);
}

/** Depth where Boyle volume reaches RV for a full surface inhale. */
export function residualVolumeDepthM(rvFraction = RV_FRACTION) {
  return 10 * (1 / rvFraction - 1);
}

/**
 * Effective depth for lung-compression buoyancy — never past RV.
 * Stops further buoyancy loss once lungs are at residual volume.
 */
export function lungCompressionDepth(depthM) {
  return Math.min(Math.max(0, depthM), residualVolumeDepthM());
}

/**
 * World-up buoyancy acceleration (m/s² feel).
 * Two-stage free-fall curve, but lung-driven loss clamps at RV
 * (Boyle cannot shrink lungs past residual volume — see docs/freedive-physics.md §2).
 */
export function buoyancyAt(depth) {
  const ff = freefallBlend(lungCompressionDepth(depth));
  if (ff < 0.5) {
    return lerp(BUOYANCY_SURFACE, BUOYANCY_NEUTRAL, ff / 0.5);
  }
  return lerp(BUOYANCY_NEUTRAL, BUOYANCY_DEEP, (ff - 0.5) / 0.5);
}

/** Thrust scale softens slightly in free-fall (sink helps descent). */
export function thrustScaleAt(depth) {
  return lerp(1, 0.72, freefallBlend(depth));
}

/** Drag multiplier: coasting + free-fall glide. */
export function dragMulAt(depth, thrusting) {
  const ff = freefallBlend(depth);
  return (thrusting ? 1 : 1.12) * lerp(1, 0.9, ff);
}

export { RV_DEPTH_M, RV_FRACTION };
