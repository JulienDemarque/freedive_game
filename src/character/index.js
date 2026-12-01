/** Character package — human GLB (CC0) + Depth monofin + dolphin-kick. */
export { createMonofinDiver, createDiver } from "./diver.js";
export { createHumanMonofinDiver, aimBonePlusY } from "./human-diver.js";
export { HUMAN_ASSET, HUMAN_GLB_URL, BONE_MAP, FACING_YAW_FIX, kickBoneNames } from "./bone-map.js";
export {
  applyDiverOrientation,
  applyKickThrust,
  updateDolphinKick,
  updateIdleFlutter,
  THRUST_FORCE,
  KICK_IMPULSE,
  MONOFIN_CREST_LAG,
} from "./dolphin-kick.js";
export {
  advanceKickPhase,
  kickCadence,
  kickAmplitude,
  crestIndex,
  crestPulseSpeed,
  sustainAccel,
  softCapSpeed,
  resolveKickThrust,
  undulationSample,
  THRUST_ACTIVE,
  KICK_VISUAL,
  PULSE_SPEED_SCALE,
  CRUISE_SPEED,
  BURST_SPEED,
  MAX_SPEED,
  PEAK_SPEED,
} from "./kick-math.js";
