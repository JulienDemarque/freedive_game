/**
 * Pure side-view (X/Y) locomotion for the 2D prototype.
 * Reuses kick-math soft-cap + crest thrust and core buoyancy helpers.
 */

import {
  resolveKickThrust,
  softCapSpeed,
  advanceKickPhase,
  kickAmplitude,
  buoyancyAt,
  dragMulAt,
  freefallBlend,
  DRAG,
  MAX_VISUAL_DEPTH,
  STEER_RATE,
  SURFACE_Y,
  clamp,
  sampleFlow2D,
  diverFlowGain,
} from "../sim/index.js";

/** Pitch > 0 → nose down. Facing +X when pitch = 0. */
export function forwardFromPitch(pitch) {
  return { x: Math.cos(pitch), y: -Math.sin(pitch) };
}

/**
 * Rate-based aim in the dive plane (same feel as 3D steer).
 * steerY: stick down = pitch up (nose down). steerX also rotates for phone aim.
 */
export function stepPitch2d(pitch, steerX, steerY, dt) {
  let next = pitch + (steerY * 0.85 + steerX * 0.55) * STEER_RATE * dt;
  return clamp(next, -1.15, 1.35);
}

export function freefallAssistY2d(depth, pitch) {
  const ff = freefallBlend(depth);
  if (ff > 0 && pitch > 0.2) {
    return -ff * 2.4 * pitch;
  }
  return 0;
}

/**
 * One 2D physics step. Mutates velocity {x,y}; returns next kick bookkeeping.
 * @returns {{
 *   vx: number, vy: number, x: number, y: number,
 *   kickPhase: number, lastKickCrest: number, fired: boolean,
 *   amp: number, depth: number
 * }}
 */
export function stepPhysics2d({
  x,
  y,
  vx,
  vy,
  pitch,
  thrust,
  kickPhase,
  lastKickCrest,
  dt,
  time = 0,
  applyFlow = true,
}) {
  const depth = Math.max(0, -y);
  const ff = freefallBlend(depth);
  const fwd = forwardFromPitch(pitch);

  const phase = advanceKickPhase(kickPhase, thrust, Math.hypot(vx, vy), dt);
  const kick = resolveKickThrust(phase, lastKickCrest, thrust, ff);

  let ax = fwd.x * kick.sustain;
  let ay = fwd.y * kick.sustain;
  let nextVx = vx + fwd.x * kick.pulse;
  let nextVy = vy + fwd.y * kick.pulse;

  ay += buoyancyAt(depth);
  ay += freefallAssistY2d(depth, pitch);

  // Soft ambient/wave current — gain capped so monofin still owns cruise feel
  if (applyFlow) {
    const flow = sampleFlow2D(x, y, time);
    const gain = diverFlowGain(depth, 0.5);
    ax += flow.vx * gain;
    ay += flow.vy * gain;
  }

  nextVx += ax * dt;
  nextVy += ay * dt;

  const speed = Math.hypot(nextVx, nextVy);
  const drag = DRAG * (1 + speed * 0.07) * dragMulAt(depth, thrust > 0.05);
  const dragFactor = Math.max(0, 1 - drag * dt);
  nextVx *= dragFactor;
  nextVy *= dragFactor;

  const raw = Math.hypot(nextVx, nextVy);
  const capped = softCapSpeed(raw);
  if (raw > capped && raw > 1e-6) {
    const s = capped / raw;
    nextVx *= s;
    nextVy *= s;
  }

  let nextX = x + nextVx * dt;
  let nextY = y + nextVy * dt;

  // Soft surface / bottom clamps (mirror core clampVerticalBounds)
  if (nextY > SURFACE_Y - 0.4) {
    nextY = SURFACE_Y - 0.4;
    if (nextVy > 0) nextVy *= 0.15;
  }
  if (nextY < -MAX_VISUAL_DEPTH) {
    nextY = -MAX_VISUAL_DEPTH;
    if (nextVy < 0) nextVy = 0;
  }

  // Soft horizontal corridor
  const halfSpan = 40;
  if (Math.abs(nextX) > halfSpan) {
    nextX = Math.sign(nextX) * halfSpan;
    nextVx *= 0.5;
  }

  return {
    x: nextX,
    y: nextY,
    vx: nextVx,
    vy: nextVy,
    kickPhase: phase,
    lastKickCrest: kick.lastKickCrest,
    fired: kick.fired,
    amp: kickAmplitude(thrust, Math.hypot(nextVx, nextVy)),
    depth: Math.max(0, -nextY),
  };
}

export function isUnderwater2d(y) {
  return y < SURFACE_Y - 0.45;
}
