import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BONE_MAP, FACING_YAW_FIX, HUMAN_GLB_URL, resolveBone } from "./bone-map.js";
import { createMonofinAssembly } from "./monofin-mesh.js";
import { offsetJoint, syncedJoint } from "./joint-proxy.js";

export { FACING_YAW_FIX };

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _qParent = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _mRot = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Aim a Rigify-style bone so its local +Y points at a world-space target.
 * @param {THREE.Object3D} bone
 * @param {THREE.Vector3} worldTarget
 */
export function aimBonePlusY(bone, worldTarget) {
  if (!bone?.parent) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldPosition(_v0);
  _v1.copy(worldTarget).sub(_v0);
  if (_v1.lengthSq() < 1e-8) return;
  _v1.normalize();

  bone.parent.getWorldQuaternion(_qParent);
  _qWorld.setFromUnitVectors(_up, _v1);
  _qLocal.copy(_qParent).invert().multiply(_qWorld);
  bone.quaternion.copy(_qLocal);
}

const _tip = new THREE.Vector3();
const _shoulder = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ortho = new THREE.Vector3();
const _axis = new THREE.Vector3();
/**
 * Two-bone IK (Rigify +Y bones): place the wrist/hand origin on `worldTarget`.
 * When shoulders orbit toward the hands, elbows flex so fingertips stay put
 * instead of overshooting on a straight-arm aim.
 *
 * @param {THREE.Object3D} upper upper_arm
 * @param {THREE.Object3D | null} forearm
 * @param {THREE.Object3D | null} hand tip bone (wrist)
 * @param {THREE.Vector3} worldTarget desired hand world position
 * @param {THREE.Vector3 | null} [poleWorld] elbow pole hint (world point)
 */
export function reachFingertip(upper, forearm, hand, worldTarget, poleWorld = null) {
  if (!upper) return;
  if (!forearm) {
    aimBonePlusY(upper, worldTarget);
    if (hand) aimBonePlusY(hand, worldTarget);
    return;
  }

  upper.updateWorldMatrix(true, false);
  forearm.updateWorldMatrix(true, false);
  if (hand) hand.updateWorldMatrix(true, false);

  upper.getWorldPosition(_shoulder);
  forearm.getWorldPosition(_elbow);
  const tipBone = hand ?? forearm;
  tipBone.getWorldPosition(_tip);

  const upperLen = _shoulder.distanceTo(_elbow);
  const lowerLen = _elbow.distanceTo(_tip);
  if (upperLen < 1e-6 || lowerLen < 1e-6) {
    aimBonePlusY(upper, worldTarget);
    aimBonePlusY(forearm, worldTarget);
    if (hand) aimBonePlusY(hand, worldTarget);
    return;
  }

  _dir.copy(worldTarget).sub(_shoulder);
  let dist = _dir.length();
  const maxReach = upperLen + lowerLen - 1e-4;
  const minReach = Math.abs(upperLen - lowerLen) + 1e-4;
  if (dist < 1e-8) return;
  dist = Math.min(maxReach, Math.max(minReach, dist));
  _dir.multiplyScalar(1 / _dir.length());

  // Law of cosines: angle between shoulder→target and shoulder→elbow.
  const cosAtShoulder =
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist);
  const bend = Math.acos(Math.min(1, Math.max(-1, cosAtShoulder)));

  // Pole vector defines the elbow plane (default: toward hips / belly).
  if (poleWorld) _pole.copy(poleWorld).sub(_shoulder);
  else _pole.set(0, -1, 0);
  _axis.crossVectors(_dir, _pole);
  if (_axis.lengthSq() < 1e-10) {
    _pole.set(0, 0, 1);
    _axis.crossVectors(_dir, _pole);
  }
  _axis.normalize();
  // Ortho in the bend plane, perpendicular to target dir.
  _ortho.crossVectors(_axis, _dir).normalize();

  // Elbow = shoulder + upperLen * (dir*cos(bend) + ortho*sin(bend))
  _elbow
    .copy(_shoulder)
    .addScaledVector(_dir, upperLen * Math.cos(bend))
    .addScaledVector(_ortho, upperLen * Math.sin(bend));

  aimBonePlusY(upper, _elbow);
  upper.updateWorldMatrix(true, true);
  aimBonePlusY(forearm, worldTarget);
  forearm.updateWorldMatrix(true, true);
  if (hand) aimBonePlusY(hand, worldTarget);
}

/**
 * Index every named Object3D under `root`.
 * @param {THREE.Object3D} root
 * @returns {Map<string, THREE.Object3D>}
 */
function indexNames(root) {
  const map = new Map();
  root.traverse((obj) => {
    if (obj.name) map.set(obj.name, obj);
  });
  return map;
}

/**
 * Paint the skinned body as a dark wetsuit + add a simple dive mask on the head.
 * @param {THREE.Object3D} body
 * @param {THREE.Object3D | null} headBone
 */
function styleAsFreediver(body, headBone) {
  const suit = new THREE.MeshStandardMaterial({
    color: 0x1a4a58,
    roughness: 0.48,
    metalness: 0.14,
  });
  const skin = new THREE.MeshStandardMaterial({
    color: 0xc48a6a,
    roughness: 0.68,
    metalness: 0.05,
  });

  body.traverse((obj) => {
    if (!obj.isMesh && !obj.isSkinnedMesh) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.material = suit;
    obj.frustumCulled = true;
  });

  if (headBone) {
    const maskFrame = new THREE.MeshStandardMaterial({
      color: 0x0c1216,
      roughness: 0.28,
      metalness: 0.45,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x6ecfff,
      roughness: 0.12,
      metalness: 0.65,
      transparent: true,
      opacity: 0.55,
    });
    // Face sits on local +Z for this Rigify head after facingFix (−Z is occiput).
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.07), maskFrame);
    mask.position.set(0, 0.06, 0.09);
    headBone.add(mask);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.025), lensMat);
    lens.position.set(0, 0.06, 0.12);
    headBone.add(lens);

    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      suit
    );
    hood.position.set(0, 0.05, -0.02);
    headBone.add(hood);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), skin);
    face.position.set(0, 0.04, 0.07);
    face.scale.set(1.1, 0.85, 0.55);
    headBone.add(face);
  }
}

/**
 * Freedive streamline: arms along the torso long axis, hands past the head
 * (not a T-pose / forward reach).
 * @param {THREE.Object3D} hipsBone
 * @param {THREE.Object3D} headBone
 * @param {THREE.Object3D} armL
 * @param {THREE.Object3D} armR
 * @param {THREE.Object3D | null} forearmL
 * @param {THREE.Object3D | null} forearmR
 */
function poseStreamlineArms(hipsBone, headBone, armL, armR, forearmL, forearmR) {
  hipsBone.updateWorldMatrix(true, false);
  headBone.updateWorldMatrix(true, false);

  const hipPos = hipsBone.getWorldPosition(_v0);
  const headPos = headBone.getWorldPosition(_v1);
  // Spine axis toward the head (anatomical +Y after facing fix).
  const along = _v2.copy(headPos).sub(hipPos);
  if (along.lengthSq() < 1e-8) along.set(0, 1, 0);
  else along.normalize();

  // Target past the crown so hands stack on the swim-axis centerline.
  const target = headPos.clone().addScaledVector(along, 0.85);
  aimBonePlusY(armL, target);
  aimBonePlusY(armR, target);
  if (forearmL) aimBonePlusY(forearmL, target);
  if (forearmR) aimBonePlusY(forearmR, target);
}

/**
 * Point the feet (plantarflex) into the monofin: foot +Y continues the shin
 * long axis past the ankle, then toes continue the foot — no standing ~90°
 * dorsiflex / neutral ankle.
 * @param {THREE.Object3D} shinL
 * @param {THREE.Object3D} shinR
 * @param {THREE.Object3D} footL
 * @param {THREE.Object3D} footR
 * @param {THREE.Object3D | null} [toeL]
 * @param {THREE.Object3D | null} [toeR]
 */
export function posePointedFeet(shinL, shinR, footL, footR, toeL = null, toeR = null) {
  plantarflexFoot(footL, shinL);
  plantarflexFoot(footR, shinR);
  if (toeL) aimAlongParentPlusY(toeL, footL, 0.2);
  if (toeR) aimAlongParentPlusY(toeR, footR, 0.2);
}

/**
 * Aim foot +Y along shin +Y (toes away from knee = plantarflexion).
 * @param {THREE.Object3D} foot
 * @param {THREE.Object3D} shin
 */
function plantarflexFoot(foot, shin) {
  if (!foot || !shin) return;
  shin.updateWorldMatrix(true, false);
  foot.updateWorldMatrix(true, false);
  const ankle = foot.getWorldPosition(new THREE.Vector3());
  const shinDir = new THREE.Vector3(0, 1, 0)
    .applyQuaternion(shin.getWorldQuaternion(new THREE.Quaternion()))
    .normalize();
  aimBonePlusY(foot, ankle.addScaledVector(shinDir, 0.35));
}

/**
 * Aim a child bone +Y along its parent's +Y (toe line after plantarflex).
 * @param {THREE.Object3D} bone
 * @param {THREE.Object3D} parentBone
 * @param {number} ahead
 */
function aimAlongParentPlusY(bone, parentBone, ahead) {
  if (!bone || !parentBone) return;
  parentBone.updateWorldMatrix(true, false);
  bone.updateWorldMatrix(true, false);
  const origin = bone.getWorldPosition(new THREE.Vector3());
  const dir = new THREE.Vector3(0, 1, 0)
    .applyQuaternion(parentBone.getWorldQuaternion(new THREE.Quaternion()))
    .normalize();
  aimBonePlusY(bone, origin.addScaledVector(dir, ahead));
}

/**
 * Load the CC0 male base GLB, attach Depth monofin, map bones to kick-math joints.
 *
 * Axis contract (same as procedural diver):
 *   anatomical Y-up build → swimPose.rotation.x = −π/2
 *   head → root −Z, fin trails +Z, back → +Y
 *
 * @param {string} [url]
 * @returns {Promise<{
 *   root: THREE.Group,
 *   joints: object,
 *   source: 'human-glb',
 * }>}
 */
export async function createHumanMonofinDiver(url = HUMAN_GLB_URL) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);

  const root = new THREE.Group();
  root.name = "HumanMonofinDiver";

  const swimPose = new THREE.Group();
  swimPose.name = "SwimPose";
  swimPose.rotation.x = -Math.PI / 2;
  // Match procedural OTS nudge: fin less camera-filling
  swimPose.position.z = -0.35;
  root.add(swimPose);

  // Cancel metarig +90° Y so face is anatomical −Z before the swim-pose tilt.
  const facingFix = new THREE.Group();
  facingFix.name = "FacingFix";
  facingFix.rotation.y = FACING_YAW_FIX;
  swimPose.add(facingFix);

  const model = gltf.scene;
  model.name = "MaleBase";
  facingFix.add(model);

  const byName = indexNames(model);
  const required = [
    BONE_MAP.hips,
    BONE_MAP.chest,
    BONE_MAP.leftThigh,
    BONE_MAP.rightThigh,
    BONE_MAP.leftArm,
    BONE_MAP.rightArm,
    BONE_MAP.leftFoot,
    BONE_MAP.rightFoot,
  ];
  for (const name of required) {
    if (!resolveBone(byName, name)) {
      throw new Error(`human-diver: missing bone "${name}" in ${url}`);
    }
  }

  const hipsBone = byName.get(BONE_MAP.hips);
  const chestBone = byName.get(BONE_MAP.chest);
  const thighL = byName.get(BONE_MAP.leftThigh);
  const thighR = byName.get(BONE_MAP.rightThigh);
  const armL = byName.get(BONE_MAP.leftArm);
  const armR = byName.get(BONE_MAP.rightArm);
  const shoulderL = byName.get(BONE_MAP.leftShoulder);
  const shoulderR = byName.get(BONE_MAP.rightShoulder);
  const forearmL = byName.get(BONE_MAP.leftForearm);
  const forearmR = byName.get(BONE_MAP.rightForearm);
  const handL = byName.get(BONE_MAP.leftHand);
  const handR = byName.get(BONE_MAP.rightHand);
  const shinL = byName.get(BONE_MAP.leftShin);
  const shinR = byName.get(BONE_MAP.rightShin);
  const footL = byName.get(BONE_MAP.leftFoot);
  const footR = byName.get(BONE_MAP.rightFoot);
  const toeL = byName.get(BONE_MAP.leftToe);
  const toeR = byName.get(BONE_MAP.rightToe);
  const headBone = byName.get(BONE_MAP.head) ?? byName.get(BONE_MAP.neck);

  styleAsFreediver(model, headBone);

  if (hipsBone) {
    const accent = new THREE.MeshStandardMaterial({
      color: 0x2ec4b6,
      roughness: 0.4,
      metalness: 0.22,
    });
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 20), accent);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.02;
    hipsBone.add(belt);
  }

  // Ribcage open/close must NOT scale spine002 — shoulders/arms are descendants
  // and bone scale made fingertips bounce. Pulse a local volume mesh instead.
  const chestVolume = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 14, 12),
    new THREE.MeshStandardMaterial({
      color: 0x1a4a58,
      roughness: 0.48,
      metalness: 0.14,
    })
  );
  chestVolume.name = "ChestVolume";
  chestVolume.position.set(0, 0.04, 0.03);
  chestVolume.scale.set(1.25, 0.72, 0.9);
  const chestVolumeBase = {
    x: chestVolume.scale.x,
    y: chestVolume.scale.y,
    z: chestVolume.scale.z,
  };
  chestBone.add(chestVolume);
  // Proxy scale so applyChestOpen's ±open writes relative to the rest ellipsoid.
  const chestScale = {
    set x(v) {
      chestVolume.scale.x = chestVolumeBase.x * v;
    },
    get x() {
      return chestVolume.scale.x / chestVolumeBase.x;
    },
    set y(v) {
      chestVolume.scale.y = chestVolumeBase.y * (v === undefined ? 1 : v);
    },
    get y() {
      return chestVolume.scale.y / chestVolumeBase.y;
    },
    set z(v) {
      chestVolume.scale.z = chestVolumeBase.z * v;
    },
    get z() {
      return chestVolume.scale.z / chestVolumeBase.z;
    },
  };

  // Slight lateral fill — the CC0 base is very lean at 1.8k tris
  model.scale.set(1.12, 1.0, 1.08);

  // Must update matrices after facingFix + scale before aiming arms / feet / fin.
  facingFix.updateMatrixWorld(true);

  poseStreamlineArms(hipsBone, headBone, armL, armR, forearmL, forearmR);

  // Per-hand fingertip anchors in swimPose space — re-reached every kick frame
  // so tips stay fixed while chest opens and shoulders orbit behind them.
  facingFix.updateMatrixWorld(true);
  const tipLWorld = (handL ?? armL).getWorldPosition(new THREE.Vector3());
  const tipRWorld = (handR ?? armR).getWorldPosition(new THREE.Vector3());
  const fingertipAnchorL = tipLWorld.clone();
  const fingertipAnchorR = tipRWorld.clone();
  swimPose.worldToLocal(fingertipAnchorL);
  swimPose.worldToLocal(fingertipAnchorR);

  // Plantarflex into the monofin (bind pose is standing ~90° ankle).
  if (shinL && shinR) {
    posePointedFeet(shinL, shinR, footL, footR, toeL, toeR);
  }
  // Collapse foot/toe bones hard — residual ankle mesh reads as a hinge
  // against the shin-line fairing (skinned weights still follow bone scale).
  for (const b of [footL, footR, toeL, toeR]) {
    if (b) b.scale.set(0.001, 0.001, 0.001);
  }

  // Monofin on shinR (near +X cameras): exact local π flip so monofin −Y
  // continues shin +Y. Zero world-basis residual. Kick drives both thighs;
  // wide proximal plank covers both ankles so the far leg can't fake a hinge.
  const { monofin, mid, tip } = createMonofinAssembly();
  const finMount = new THREE.Group();
  finMount.name = "FinMount";

  facingFix.updateMatrixWorld(true);
  footL.updateWorldMatrix(true, false);
  footR.updateWorldMatrix(true, false);

  const shinMount = shinR ?? shinL ?? thighR ?? thighL;
  shinMount.updateWorldMatrix(true, false);
  // Ankle station on the mount shin centerline (x=0,z=0). A lateral mid-feet
  // offset made the fairing look hinged vs the near calf under +X cameras.
  const ankleMount = (shinMount === shinR ? footR : footL).getWorldPosition(
    new THREE.Vector3()
  );
  shinMount.worldToLocal(ankleMount);
  finMount.position.set(0, ankleMount.y, 0);
  // Exact tibia lock: monofin −Y = shin +Y, monofin +X = shin +X (width).
  // Rx(π) — no setFromRotationMatrix polar noise.
  finMount.rotation.set(Math.PI, 0, 0);
  shinMount.add(finMount);
  finMount.add(monofin);

  // Far-shin sleeve so the opposite ankle can't read as a false hinge.
  const farShin = shinMount === shinR ? shinL : shinR;
  if (farShin && farShin !== shinMount) {
    const farSleeve = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.7, 0.045),
      new THREE.MeshStandardMaterial({
        color: 0x1a4a58,
        roughness: 0.32,
        metalness: 0.35,
      })
    );
    farSleeve.name = "MonofinFarShinSleeve";
    const farAnkle = (farShin === shinR ? footR : footL).getWorldPosition(
      new THREE.Vector3()
    );
    farShin.worldToLocal(farAnkle);
    // Match monofin local after Rx(π): sleeve sits on shin +Y tipward.
    farSleeve.position.set(0, farAnkle.y - 0.18, 0);
    farShin.add(farSleeve);
  }

  // Kick joints: capture post-streamline Euler as base; kick writes deltas.
  // Arms also expose position deltas for shoulder orbit (fingertip anchor).
  const hips = offsetJoint(hipsBone, {
    x: hipsBone.rotation.x,
    y: hipsBone.rotation.y,
    z: hipsBone.rotation.z,
  });
  const chest = offsetJoint(chestBone, {
    x: chestBone.rotation.x,
    y: chestBone.rotation.y,
    z: chestBone.rotation.z,
  });
  const legs = syncedJoint([thighL, thighR], [
    { x: thighL.rotation.x, y: thighL.rotation.y, z: thighL.rotation.z },
    { x: thighR.rotation.x, y: thighR.rotation.y, z: thighR.rotation.z },
  ]);
  const leftArm = offsetJoint(armL, {
    x: armL.rotation.x,
    y: armL.rotation.y,
    z: armL.rotation.z,
  });
  const rightArm = offsetJoint(armR, {
    x: armR.rotation.x,
    y: armR.rotation.y,
    z: armR.rotation.z,
  });

  // Shoulder orbit bases (spine-local +Y toward head / hands).
  const shoulderBaseL = shoulderL
    ? { x: shoulderL.position.x, y: shoulderL.position.y, z: shoulderL.position.z }
    : null;
  const shoulderBaseR = shoulderR
    ? { x: shoulderR.position.x, y: shoulderR.position.y, z: shoulderR.position.z }
    : null;

  // World-aimed mount (no π flip) — write mid/tip angles directly.
  const monofinJoint = monofin;
  const midJoint = mid;
  const tipJoint = tip;

  root.position.set(0, -1.2, 0);

  // Bind-pose arm reach (upper+forearm) — used to pull shoulders back into
  // range when chest pitch would leave the fingertip anchor unreachable.
  facingFix.updateMatrixWorld(true);
  const bindReachL =
    armL.getWorldPosition(new THREE.Vector3()).distanceTo(
      (handL ?? forearmL).getWorldPosition(new THREE.Vector3())
    ) * 0.98;
  const bindReachR =
    armR.getWorldPosition(new THREE.Vector3()).distanceTo(
      (handR ?? forearmR).getWorldPosition(new THREE.Vector3())
    ) * 0.98;

  /**
   * If a shoulder sits beyond arm length from its tip anchor, slide it back
   * along the shoulder→tip vector in parent space so two-bone IK can lock.
   */
  function clampShoulderReach(shoulder, tipWorld, maxReach) {
    if (!shoulder?.parent) return;
    shoulder.updateWorldMatrix(true, false);
    const origin = shoulder.getWorldPosition(new THREE.Vector3());
    const toTip = tipWorld.clone().sub(origin);
    const dist = toTip.length();
    if (dist <= maxReach || dist < 1e-8) return;
    const overshoot = dist - maxReach;
    toTip.multiplyScalar(1 / dist);
    // Move shoulder toward the tip in world, then bake into parent local.
    const desired = origin.addScaledVector(toTip, overshoot);
    shoulder.parent.worldToLocal(desired);
    shoulder.position.copy(desired);
  }

  function anchorFingertips() {
    swimPose.updateMatrixWorld(true);
    const targetL = fingertipAnchorL.clone();
    const targetR = fingertipAnchorR.clone();
    swimPose.localToWorld(targetL);
    swimPose.localToWorld(targetR);
    // Pull shoulders into reach first (chest pitch can push them out).
    if (shoulderL) clampShoulderReach(shoulderL, targetL, bindReachL);
    if (shoulderR) clampShoulderReach(shoulderR, targetR, bindReachR);
    swimPose.updateMatrixWorld(true);
    // Elbow pole toward hips so the bend reads as a streamline tuck, not a side flare.
    const pole = hipsBone.getWorldPosition(new THREE.Vector3());
    reachFingertip(armL, forearmL, handL, targetL, pole);
    reachFingertip(armR, forearmR, handR, targetR, pole);
    // Keep feet pointed on the tibia line every frame (bind can drift).
    if (shinL && shinR) {
      posePointedFeet(shinL, shinR, footL, footR, toeL, toeR);
    }
  }

  return {
    root,
    joints: {
      chest,
      hips,
      legs,
      monofin: monofinJoint,
      mid: midJoint,
      tip: tipJoint,
      leftArm,
      rightArm,
      // Ribcage open/close pulses ChestVolume (not spine002 — arms hang off it).
      chestScale,
      // Prefer orbiting true shoulder bones (fall back to arm position deltas).
      shoulderL,
      shoulderR,
      shoulderBaseL,
      shoulderBaseR,
      anchorFingertips,
    },
    source: "human-glb",
  };
}

