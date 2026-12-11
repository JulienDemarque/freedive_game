import {
  DRAG,
  MAX_SPEED,
  MAX_VISUAL_DEPTH,
  STEER_RATE,
  SURFACE_Y,
  THRUST_FORCE,
} from "./constants.js";
import { buoyancyAt, dragMulAt, freefallBlend, thrustScaleAt } from "./buoyancy.js";
import { clamp } from "./math.js";

/**
 * Apply steer rates to yaw/pitch (pure).
 * @returns {{ yaw: number, pitch: number }}
 */
export function stepSteer(yaw, pitch, steerX, steerY, dt) {
  let nextYaw = yaw - steerX * STEER_RATE * dt;
  let nextPitch = pitch + steerY * STEER_RATE * 0.85 * dt;
  nextPitch = clamp(nextPitch, -1.15, 1.35);
  return { yaw: nextYaw, pitch: nextPitch };
}

/**
 * Free-fall assist when pitched down deep (world-Y accel contribution).
 */
export function freefallAssistY(depth, pitch) {
  const ff = freefallBlend(depth);
  if (ff > 0 && pitch > 0.2) {
    return -ff * 2.4 * pitch;
  }
  return 0;
}

/**
 * Integrate velocity with thrust + buoyancy + drag (mutates velocity Vector3-like).
 * forward should already be unit facing.
 */
export function integrateVelocity({
  velocity,
  forward,
  thrust,
  depth,
  pitch,
  dt,
  tmp,
}) {
  tmp.set(0, 0, 0);

  if (thrust > 0.02) {
    tmp.addScaledVector(forward, THRUST_FORCE * thrust * thrustScaleAt(depth));
  }

  tmp.y += buoyancyAt(depth);
  tmp.y += freefallAssistY(depth, pitch);

  velocity.addScaledVector(tmp, dt);

  const drag =
    DRAG * (1 + velocity.length() * 0.07) * dragMulAt(depth, thrust > 0.05);
  velocity.multiplyScalar(Math.max(0, 1 - drag * dt));
  if (velocity.length() > MAX_SPEED) {
    velocity.setLength(MAX_SPEED);
  }
}

/** Soft surface / bottom clamps on diver position + velocity. */
export function clampVerticalBounds(position, velocity) {
  if (position.y > SURFACE_Y - 0.4) {
    position.y = SURFACE_Y - 0.4;
    if (velocity.y > 0) velocity.y *= 0.15;
  }
  if (position.y < -MAX_VISUAL_DEPTH) {
    position.y = -MAX_VISUAL_DEPTH;
    if (velocity.y < 0) velocity.y = 0;
  }
}

/** Soft radial cylinder bounds. */
export function clampRadialBounds(position, velocity, radius = 22) {
  const radial = Math.hypot(position.x, position.z);
  if (radial > radius) {
    const s = radius / radial;
    position.x *= s;
    position.z *= s;
    velocity.x *= 0.5;
    velocity.z *= 0.5;
  }
}

export function isUnderwater(positionY) {
  return positionY < SURFACE_Y - 0.45;
}
