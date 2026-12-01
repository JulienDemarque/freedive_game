import {
  HIPS_LAG,
  advanceKickPhase,
  kickAmplitude,
  resolveKickThrust,
  undulationSample,
} from "./kick-math.js";

export {
  THRUST_FORCE,
  KICK_IMPULSE,
  MONOFIN_CREST_LAG,
  TIP_LAG,
  HIPS_LAG,
  advanceKickPhase,
  kickAmplitude,
  resolveKickThrust,
} from "./kick-math.js";

/**
 * Apply yaw/pitch + subtle wave roll on the diver root.
 *
 * Mesh swim-pose faces local −Z (head lead / fin trail). Locomotion and the
 * OTS camera use the same forward via (0,0,-1).applyQuaternion(root).
 *
 * Game `pitch` is stored positive = nose-down (ArrowDown / dive). Three.js
 * rotX is the opposite for a −Z-forward body, so we apply −pitch here.
 * @param {THREE.Object3D} root
 * @param {{ yaw: number, pitch: number, kickPhase: number }} state
 * @param {number} thrust
 */
export function applyDiverOrientation(root, state, thrust) {
  root.rotation.order = "YXZ";
  root.rotation.y = state.yaw;
  root.rotation.x = -state.pitch;
  // Quieter body roll — wave lives in the caudal chain, not the torso
  const wave = Math.sin(state.kickPhase - HIPS_LAG);
  root.rotation.z = wave * (0.012 + thrust * 0.03);
}

/**
 * Whole-body dolphin undulation: chest → hips → legs → monofin whip.
 * Advances state.kickPhase; call once per frame while diving.
 * Anti-phase hip→fin + tip-aligned crest come from kick-math undulationSample.
 */
export function updateDolphinKick(joints, state, thrust, dt) {
  const speed = state.velocity.length();
  state.kickPhase = advanceKickPhase(state.kickPhase, thrust, speed, dt);
  const amp = kickAmplitude(thrust, speed);
  const s = undulationSample(state.kickPhase, amp);

  joints.chest.rotation.x = s.chestX;
  joints.hips.rotation.x = s.hipsX;
  joints.legs.rotation.x = s.legsX;
  joints.monofin.rotation.x = s.monofinX;
  joints.tip.rotation.x = s.tipX;

  joints.leftArm.rotation.x = s.armX;
  joints.rightArm.rotation.x = s.armX;
  joints.leftArm.rotation.z = s.armZ;
  joints.rightArm.rotation.z = -s.armZ;
}

/**
 * Soft monofin flutter on the title / idle screen.
 * Quiet chest; distal blade still reads the wave.
 */
export function updateIdleFlutter(joints, time) {
  const idle = Math.sin(time * 1.5) * 0.07;
  joints.chest.rotation.x = idle * 0.12;
  joints.hips.rotation.x = idle * 0.42;
  joints.legs.rotation.x = idle * 0.75;
  joints.monofin.rotation.x = idle * 1.15;
}

/**
 * Laya-like thrust: continuous sustain + discrete impulse on each monofin crest.
 * Mutates state.velocity / state.lastKickCrest and accumulates into accel.
 * Crest pulses are tip-aligned with downbeat > upbeat weighting (kick-math).
 */
export function applyKickThrust({ state, thrust, forward, accel, freefallScale }) {
  const result = resolveKickThrust(state.kickPhase, state.lastKickCrest, thrust, freefallScale);
  state.lastKickCrest = result.lastKickCrest;
  if (result.sustain > 0) {
    accel.addScaledVector(forward, result.sustain);
  }
  if (result.fired && result.pulse > 0) {
    state.velocity.addScaledVector(forward, result.pulse);
  }
}
