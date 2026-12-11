/**
 * Character package — human GLB (CC0) + Depth monofin + dolphin-kick pose.
 * Kick-math re-exports below come from a deprecated shim → prefer `src/sim/`.
 */
export { createMonofinDiver, createDiver } from "./diver.js";
export {
  createHumanMonofinDiver,
  aimBonePlusY,
  aimBoneAlongRest,
  reachFingertip,
  posePointedFeet,
} from "./human-diver.js";
export { HUMAN_ASSET, HUMAN_GLB_URL, BONE_MAP, FACING_YAW_FIX, kickBoneNames } from "./bone-map.js";
export {
  applyDiverOrientation,
  applyKickThrust,
  applyChestOpen,
  applyShoulderShift,
  applyFinCurve,
  updateDolphinKick,
  updateIdleFlutter,
  THRUST_FORCE,
  KICK_IMPULSE,
  MONOFIN_CREST_LAG,
  TIP_LAG,
  HIPS_LAG,
} from "./dolphin-kick.js";
export {
  advanceKickPhase,
  kickCadence,
  kickAmplitude,
  crestIndex,
  crestPulseWeight,
  crestPulseSpeed,
  sustainAccel,
  softCapSpeed,
  resolveKickThrust,
  undulationSample,
  lagFromStation,
  THRUST_ACTIVE,
  KICK_VISUAL,
  PULSE_SPEED_SCALE,
  CREST_DOWNBEAT_WEIGHT,
  CREST_UPBEAT_WEIGHT,
  CRUISE_SPEED,
  BURST_SPEED,
  MAX_SPEED,
  PEAK_SPEED,
  CHEST_LAG,
  LEGS_LAG,
  LAMBDA_BL,
  CHEST_STATION,
  UNDULATION,
} from "./kick-math.js";
