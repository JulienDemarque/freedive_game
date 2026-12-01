import {
  CO2_RECOVER_PER_SEC,
  CO2_RISE_PER_SEC,
  HR_MDR_FLOOR,
  HR_SURFACE,
  O2_DRAIN_PER_SEC,
  O2_RECOVER_PER_SEC,
} from "./constants.js";
import { clamp, damp, lerp, smoothstep } from "./math.js";

/**
 * Mild mammalian dive reflex: depth + dive time → O₂ sparing / slower HR feel.
 * Returns 0..1 (not a medical model).
 */
export function mdrLevel(depth, diveTime) {
  const depthPart = smoothstep(4, 28, depth);
  const timePart = smoothstep(2, 18, diveTime);
  return clamp(depthPart * 0.55 + timePart * 0.45, 0, 1);
}

/** Target heart-rate feel from MDR, effort, and CO₂ urge. */
export function heartRateTarget(mdr, thrustingUnderwater, co2) {
  return lerp(HR_SURFACE, HR_MDR_FLOOR, mdr) + (thrustingUnderwater ? 8 : 0) - co2 * 4;
}

/**
 * One physiology step (pure). Mutates nothing — returns next breath fields.
 * @param {object} prev
 * @param {number} prev.o2
 * @param {number} prev.co2
 * @param {number} prev.diveTime
 * @param {number} prev.mdr
 * @param {number} prev.hr
 * @param {{ underwater: boolean, thrust: number, depth: number, dt: number }} ctx
 */
export function stepBreath(prev, ctx) {
  const { underwater, thrust, depth, dt } = ctx;
  const thrusting = thrust > 0.08;

  let { o2, co2, diveTime, mdr, hr } = prev;

  if (underwater) {
    diveTime += dt;
    mdr = mdrLevel(depth, diveTime);
    const effort = 1 + thrust * 0.5;
    const spare = 1 - mdr * 0.32; // MDR O₂-sparing
    o2 -= O2_DRAIN_PER_SEC * effort * spare * dt;
    const urge = 1 - mdr * 0.18;
    co2 += CO2_RISE_PER_SEC * effort * urge * dt;
  } else {
    diveTime = Math.max(0, diveTime - dt * 1.8);
    mdr = damp(mdr, 0, 3.5, dt);
    o2 += O2_RECOVER_PER_SEC * dt;
    co2 -= CO2_RECOVER_PER_SEC * dt;
  }

  o2 = clamp(o2, 0, 1);
  co2 = clamp(co2, 0, 1);

  const targetHr = heartRateTarget(mdr, thrusting && underwater, co2);
  hr = damp(hr, targetHr, 2.2, dt);

  return { o2, co2, diveTime, mdr, hr, blackout: o2 <= 0 };
}
