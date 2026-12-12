import {
  CO2_RECOVER_PER_SEC,
  CO2_RISE_PER_SEC,
  HR_MDR_FLOOR,
  HR_SURFACE,
  O2_DRAIN_PER_SEC,
  O2_RECOVER_PER_SEC,
} from "./constants.js";
import { clamp, damp, lerp, smoothstep } from "./math.js";
import { DEFAULT_PROFILE_ID, getProfile } from "./profiles.js";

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
 * Depth / Dalton feel on tissue hypoxia rate.
 * Compression raises alveolar pO₂ → hypoxia progresses slower while deep.
 * Shallow ascent with low stores bumps risk (SWB teaching, not clinical).
 * @param {number} depth
 * @param {boolean} ascending
 * @param {number} o2
 */
export function depthOxygenFactor(depth, ascending, o2) {
  const ata = 1 + Math.max(0, depth) / 10;
  // ~22% slower drain by ~40 m (4 ATA); plateaus deeper
  let factor = lerp(1, 0.78, smoothstep(1, 5, ata));
  if (ascending && depth < 15 && o2 < 0.5) {
    const shallow = 1 - clamp(depth / 15, 0, 1);
    const hypoxic = 1 - clamp(o2 / 0.5, 0, 1);
    factor *= 1 + 0.35 * shallow * hypoxic;
  }
  return factor;
}

/**
 * Instantaneous O₂ drain rate (normalized stores / s) for a profile + context.
 * Exposed for unit tests / tuning.
 */
export function o2DrainRate({ profile, mdr, thrust, depth, ascending, o2, diveTime }) {
  const spleenUnlock =
    profile.spleenBonus * smoothstep(8, 45, diveTime) * clamp(mdr, 0, 1);
  const store = profile.o2StoreScale * (1 + spleenUnlock);
  const kickCost = profile.thrustMetabolic / Math.max(0.5, profile.kickEfficiency);
  const effort = profile.glideMetabolic + clamp(thrust, 0, 1) * kickCost;
  const spare = 1 - clamp(mdr, 0, 1) * profile.mdrO2Spare;
  const pp = depthOxygenFactor(depth, ascending, o2);
  return (
    (O2_DRAIN_PER_SEC * profile.metabolicRate * effort * spare * pp) / Math.max(0.35, store)
  );
}

/**
 * One physiology step (pure). Mutates nothing — returns next breath fields.
 * @param {object} prev
 * @param {number} prev.o2
 * @param {number} prev.co2
 * @param {number} prev.diveTime
 * @param {number} prev.mdr
 * @param {number} prev.hr
 * @param {{
 *   underwater: boolean,
 *   thrust: number,
 *   depth: number,
 *   dt: number,
 *   ascending?: boolean,
 *   profileId?: string,
 *   profile?: { id?: string },
 * }} ctx
 */
export function stepBreath(prev, ctx) {
  const { underwater, thrust, depth, dt } = ctx;
  const ascending = Boolean(ctx.ascending);
  const profile = getProfile(ctx.profileId ?? ctx.profile?.id ?? DEFAULT_PROFILE_ID);
  const thrusting = thrust > 0.08;

  let { o2, co2, diveTime, mdr, hr } = prev;

  if (underwater) {
    diveTime += dt;
    mdr = mdrLevel(depth, diveTime);
    const drain = o2DrainRate({
      profile,
      mdr,
      thrust,
      depth,
      ascending,
      o2,
      diveTime,
    });
    o2 -= drain * dt;

    const kickCost = profile.thrustMetabolic / Math.max(0.5, profile.kickEfficiency);
    const effort = profile.glideMetabolic + clamp(thrust, 0, 1) * kickCost;
    const urgeEase = 1 - mdr * profile.mdrCo2Ease;
    co2 +=
      ((CO2_RISE_PER_SEC * profile.co2RiseScale * effort * urgeEase) /
        Math.max(0.5, profile.co2Tolerance)) *
      dt;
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

  return { o2, co2, diveTime, mdr, hr, blackout: o2 <= profile.blackoutO2 };
}
