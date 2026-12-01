import {
  BUOYANCY_DEEP,
  BUOYANCY_NEUTRAL,
  BUOYANCY_SURFACE,
  FREEFALL_DEPTH,
} from "./constants.js";
import { lerp, smoothstep } from "./math.js";

/**
 * Soft ramp into free-fall around ~22 m.
 * 0 below ~18 m, ~0.5 at 22 m, ~1 by ~28 m.
 */
export function freefallBlend(depth) {
  return smoothstep(FREEFALL_DEPTH - 4, FREEFALL_DEPTH + 6, depth);
}

/**
 * World-up buoyancy acceleration (m/s² feel).
 * Two-stage: float → near-neutral at free-fall band → clearly sink.
 */
export function buoyancyAt(depth) {
  const ff = freefallBlend(depth);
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
