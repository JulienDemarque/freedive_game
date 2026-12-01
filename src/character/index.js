/** Character package — monofin mesh + dolphin-kick (FG-11). */
export { createMonofinDiver } from "./diver.js";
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
