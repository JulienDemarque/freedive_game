import {
  HIPS_LAG,
  advanceKickPhase,
  kickAmplitude,
  resolveKickThrust,
  undulationSample,
} from "./kick-math.js";
import { applyFinCurve } from "./monofin-mesh.js";

export { applyFinCurve } from "./monofin-mesh.js";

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
 * Ribcage open/close — scale pulse on the chest joint (Group or bone).
 * @param {object} joints
 * @param {number} open signed scale delta from undulationSample
 */
export function applyChestOpen(joints, open) {
  const sx = 1 + open;
  const sz = 1 + open * 0.7;
  const target = joints.chestScale ?? joints.chest?.scale;
  if (!target) return;
  target.x = sx;
  target.z = sz;
  if (target.y !== undefined) target.y = 1;
}

/**
 * Shoulder orbit along the streamline (toward/away from the fingertip anchor).
 * Prefers real shoulder bones, then procedural arm bases, then arm position deltas.
 * @param {object} joints
 * @param {number} shift
 */
export function applyShoulderShift(joints, shift) {
  // Human GLB: orbit shoulder.L/R along spine-local +Y (toward hands).
  if (joints.shoulderL && joints.shoulderR && joints.shoulderBaseL && joints.shoulderBaseR) {
    const bl = joints.shoulderBaseL;
    const br = joints.shoulderBaseR;
    joints.shoulderL.position.set(bl.x, bl.y + shift, bl.z);
    joints.shoulderR.position.set(br.x, br.y + shift, br.z);
    return;
  }

  // Procedural diver: arm groups parented under chest
  if (joints.leftArm && joints.rightArm && joints.shoulderBaseL && joints.shoulderBaseR) {
    const bl = joints.shoulderBaseL;
    const br = joints.shoulderBaseR;
    // Only when bases look like absolute rest positions (procedural Groups)
    if (!joints.shoulderL && joints.leftArm.position?.set) {
      joints.leftArm.position.set(bl.x, bl.y + shift, bl.z);
      joints.rightArm.position.set(br.x, br.y + shift, br.z);
      return;
    }
  }

  // offsetJoint position deltas only when bases were captured (avoid sliding
  // MakeHuman upper-arm origins — that tears shoulder skin).
  if (
    joints.shoulderBaseL &&
    joints.shoulderBaseR &&
    joints.leftArm?.position &&
    joints.rightArm?.position
  ) {
    joints.leftArm.position.y = shift;
    joints.rightArm.position.y = shift;
  }
}

/**
 * Whole-body dolphin undulation with fingertip anchor.
 * Advances state.kickPhase; call once per frame while diving.
 *
 * Hands stay near-fixed on the swim axis (arms counter chest); chest
 * opens/closes; shoulders orbit; shin→pocket colinear; tip flexes distal.
 */
export function updateDolphinKick(joints, state, thrust, dt) {
  const speed = state.velocity.length();
  state.kickPhase = advanceKickPhase(state.kickPhase, thrust, speed, dt);
  const amp = kickAmplitude(thrust, speed);
  const s = undulationSample(state.kickPhase, amp);

  joints.chest.rotation.x = s.chestX;
  applyChestOpen(joints, s.chestOpen);
  joints.hips.rotation.x = s.hipsX;
  joints.legs.rotation.x = s.legsX;
  // Pocket locked to tibia (monofinX ≈ 0); distributed distal whip (no single kink).
  joints.monofin.rotation.x = s.monofinX;
  applyFinCurve(joints, s.midX, s.tipX);

  // Shoulders orbit first; human GLB then re-aims hands at a fixed swim-space anchor.
  applyShoulderShift(joints, s.shoulderShift);
  if (typeof joints.anchorFingertips === "function") {
    joints.anchorFingertips();
  } else if (joints.leftArm && joints.rightArm) {
    joints.leftArm.rotation.x = s.armX;
    joints.rightArm.rotation.x = s.armX;
    joints.leftArm.rotation.z = s.armZ;
    joints.rightArm.rotation.z = -s.armZ;
  }
}

/**
 * Soft monofin flutter on the title / idle screen.
 * Quiet pocket (tibia line); distal tip still reads the wave; mild chest open.
 */
export function updateIdleFlutter(joints, time) {
  const idle = Math.sin(time * 1.5) * 0.07;
  joints.chest.rotation.x = idle * 0.16;
  applyChestOpen(joints, idle * 0.07);
  joints.hips.rotation.x = -idle * 0.38; // opposite sign → idle S hint
  joints.legs.rotation.x = idle * 0.72;
  joints.monofin.rotation.x = 0;
  applyFinCurve(joints, idle * 0.45, idle * 0.85);
  applyShoulderShift(joints, idle * 0.05);
  if (typeof joints.anchorFingertips === "function") {
    joints.anchorFingertips();
  } else if (joints.leftArm && joints.rightArm) {
    const armX = -idle * 0.15;
    joints.leftArm.rotation.x = armX;
    joints.rightArm.rotation.x = armX;
  }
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
