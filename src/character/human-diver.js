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
const _rest = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Rest limb axis in the bone's local space: direction to its first Bone child,
 * or local +Y when the bone has no child (terminal).
 * @param {THREE.Object3D} bone
 * @param {THREE.Vector3} out
 */
function restAxisLocal(bone, out = _rest) {
  const child = bone.children.find((c) => c.isBone) ?? bone.children[0];
  if (child?.position && child.position.lengthSq() > 1e-10) {
    return out.copy(child.position).normalize();
  }
  return out.set(0, 1, 0);
}

/**
 * Aim a bone so its rest limb axis points at a world-space target.
 * Safe for identity-rest MakeHuman packs (child offset ≠ local +Y).
 * @param {THREE.Object3D} bone
 * @param {THREE.Vector3} worldTarget
 */
export function aimBoneAlongRest(bone, worldTarget) {
  if (!bone?.parent) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldPosition(_v0);
  _v1.copy(worldTarget).sub(_v0);
  if (_v1.lengthSq() < 1e-8) return;
  _v1.normalize();

  const axis = restAxisLocal(bone, _rest);
  bone.parent.getWorldQuaternion(_qParent);
  _v2.copy(_v1).applyQuaternion(_qParent.invert());
  bone.quaternion.setFromUnitVectors(axis, _v2);
}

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
 * Two-bone IK: place the wrist/hand origin on `worldTarget` using rest axes.
 * Prefers a near-straight streamline — soft-caps elbow bend so hands stay past
 * the crown instead of folding beside the head.
 * @param {THREE.Object3D} upper
 * @param {THREE.Object3D | null} forearm
 * @param {THREE.Object3D | null} hand
 * @param {THREE.Vector3} worldTarget
 * @param {THREE.Vector3 | null} [poleWorld]
 * @param {{ maxBend?: number }} [opts]
 */
export function reachFingertip(
  upper,
  forearm,
  hand,
  worldTarget,
  poleWorld = null,
  opts = {}
) {
  if (!upper) return;
  if (!forearm) {
    aimBoneAlongRest(upper, worldTarget);
    if (hand) aimBoneAlongRest(hand, worldTarget);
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
    aimBoneAlongRest(upper, worldTarget);
    aimBoneAlongRest(forearm, worldTarget);
    if (hand) aimBoneAlongRest(hand, worldTarget);
    return;
  }

  _dir.copy(worldTarget).sub(_shoulder);
  let dist = _dir.length();
  const maxReach = upperLen + lowerLen - 1e-4;
  const minReach = Math.abs(upperLen - lowerLen) + 1e-4;
  if (dist < 1e-8) return;
  // Freedive streamline: prefer nearly full extension. When already near max
  // reach, skip two-bone bend entirely (straight aim) so elbows don't diamond.
  const maxReachSoft = upperLen + lowerLen;
  _dir.multiplyScalar(1 / Math.max(dist, 1e-8));
  const maxBend = opts.maxBend ?? 0.12;
  if (dist >= maxReachSoft * 0.96 || maxBend < 0.05) {
    aimBoneAlongRest(upper, worldTarget);
    upper.updateWorldMatrix(true, true);
    aimBoneAlongRest(forearm, worldTarget);
    forearm.updateWorldMatrix(true, true);
    if (hand) aimBoneAlongRest(hand, worldTarget);
    return;
  }
  dist = Math.min(maxReach, Math.max(minReach, Math.max(dist, maxReach * 0.97)));

  const cosAtShoulder =
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist);
  let bend = Math.acos(Math.min(1, Math.max(-1, cosAtShoulder)));
  if (bend > maxBend) bend = maxBend;

  if (poleWorld) _pole.copy(poleWorld).sub(_shoulder);
  else _pole.set(0, 0, 1); // dorsal / back side by default (not toward hips)
  _axis.crossVectors(_dir, _pole);
  if (_axis.lengthSq() < 1e-10) {
    _pole.set(0, 1, 0);
    _axis.crossVectors(_dir, _pole);
  }
  _axis.normalize();
  _ortho.crossVectors(_axis, _dir).normalize();

  _elbow
    .copy(_shoulder)
    .addScaledVector(_dir, upperLen * Math.cos(bend))
    .addScaledVector(_ortho, upperLen * Math.sin(bend));

  aimBoneAlongRest(upper, _elbow);
  upper.updateWorldMatrix(true, true);
  aimBoneAlongRest(forearm, worldTarget);
  forearm.updateWorldMatrix(true, true);
  if (hand) aimBoneAlongRest(hand, worldTarget);
}

/**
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
 * Paint the skinned body as a dark wetsuit + dive mask on the head.
 * @param {THREE.Object3D} body
 * @param {THREE.Object3D | null} headBone
 */
function styleAsFreediver(body, headBone) {
  const suit = new THREE.MeshStandardMaterial({
    color: 0x5ec4c8,
    emissive: 0x143840,
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.12,
  });
  const skin = new THREE.MeshStandardMaterial({
    color: 0xd09a78,
    emissive: 0x281810,
    emissiveIntensity: 0.08,
    roughness: 0.62,
    metalness: 0.05,
  });

  body.traverse((obj) => {
    if (!obj.isMesh && !obj.isSkinnedMesh) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    if (obj.geometry && !obj.geometry.userData?.normalsSmoothed) {
      obj.geometry.computeVertexNormals();
      obj.geometry.userData.normalsSmoothed = true;
    }
    obj.material = suit;
    obj.frustumCulled = true;
  });

  if (headBone) {
    // Phong — Standard+metal without envMap crushes to pure black in OTS/down shots
    const maskFrame = new THREE.MeshPhongMaterial({
      color: 0x2a3840,
      emissive: 0x1a2830,
      emissiveIntensity: 0.45,
      specular: 0x88a8b8,
      shininess: 40,
    });
    const lensMat = new THREE.MeshPhongMaterial({
      color: 0x6ecfff,
      emissive: 0x204050,
      emissiveIntensity: 0.25,
      specular: 0xc8e8ff,
      shininess: 80,
      transparent: true,
      opacity: 0.55,
    });
    // After facingFix (π Y), anatomical face is −Z.
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.055), maskFrame);
    mask.position.set(0, 0.035, -0.08);
    headBone.add(mask);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.03, 0.02), lensMat);
    lens.position.set(0, 0.035, -0.105);
    headBone.add(lens);

    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      suit
    );
    hood.position.set(0, 0.045, 0.015);
    headBone.add(hood);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skin);
    face.position.set(0, 0.025, -0.06);
    face.scale.set(1.05, 0.85, 0.55);
    headBone.add(face);
  }
}

/**
 * Freedive streamline: arms along torso long axis, hands clearly past the crown.
 * Uses near-straight two-bone reach (not a single aim that leaves elbows soft).
 */
function poseStreamlineArms(hipsBone, headBone, armL, armR, forearmL, forearmR, handL, handR) {
  hipsBone.updateWorldMatrix(true, false);
  headBone.updateWorldMatrix(true, false);

  const hipPos = hipsBone.getWorldPosition(_v0);
  const headPos = headBone.getWorldPosition(_v1);
  const along = _v2.copy(headPos).sub(hipPos);
  if (along.lengthSq() < 1e-8) along.set(0, 1, 0);
  else along.normalize();

  // Single centerline spear past the crown — hands fused (no rabbit-ear / toy flare).
  const spear = headPos.clone().addScaledVector(along, 1.65);
  const targetL = spear.clone();
  const targetR = spear.clone();

  // Strong dorsal pole — elbows hug the head line (no flared toy diamond).
  const pole = hipsBone.getWorldPosition(new THREE.Vector3()).addScaledVector(
    new THREE.Vector3(0, 0, 1).applyQuaternion(hipsBone.getWorldQuaternion(new THREE.Quaternion())),
    0.95
  );
  reachFingertip(armL, forearmL, handL, targetL, pole, { maxBend: 0 });
  reachFingertip(armR, forearmR, handR, targetR, pole, { maxBend: 0 });
}

/**
 * Point feet into the monofin with a mild plantarflex Euler.
 * MakeHuman feet rest ~90° (toes +Z). Full Rx(+π/2) pointed the toes but
 * skinned ankle weights into a heel V against the tibia-colinear fin — keep a
 * softer pitch and rely on near-zero foot scale + rubber pocket for silhouette.
 */
export function posePointedFeet(shinL, shinR, footL, footR, toeL = null, toeR = null) {
  if (footL) footL.rotation.set(0.55, 0, 0);
  if (footR) footR.rotation.set(0.55, 0, 0);
  if (toeL) toeL.rotation.set(0.1, 0, 0);
  if (toeR) toeR.rotation.set(0.1, 0, 0);
}

/**
 * Load the CC0 anatomical GLB, attach Depth monofin, map bones to kick-math joints.
 *
 * @param {string} [url]
 * @returns {Promise<{ root: THREE.Group, joints: object, source: 'human-glb' }>}
 */
export async function createHumanMonofinDiver(url = HUMAN_GLB_URL) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);

  const root = new THREE.Group();
  root.name = "HumanMonofinDiver";

  const swimPose = new THREE.Group();
  swimPose.name = "SwimPose";
  swimPose.rotation.x = -Math.PI / 2;
  swimPose.position.z = -0.2;
  root.add(swimPose);

  const facingFix = new THREE.Group();
  facingFix.name = "FacingFix";
  facingFix.rotation.y = FACING_YAW_FIX;
  swimPose.add(facingFix);

  const model = gltf.scene;
  model.name = "AnatomicalHuman";
  // Larger so OTS phone framing keeps a readable monofin silhouette
  model.scale.setScalar(1.32);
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

  // Chest open/close: soft sternum oval (never scale chestBone — arms hang below).
  const chestVolume = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0x2f7a86,
      roughness: 0.5,
      metalness: 0.08,
    })
  );
  chestVolume.name = "ChestVolume";
  chestVolume.position.set(0, 0.12, -0.09);
  chestVolume.scale.set(1.7, 1.0, 0.45);
  const chestVolumeBase = {
    x: chestVolume.scale.x,
    y: chestVolume.scale.y,
    z: chestVolume.scale.z,
  };
  chestBone.add(chestVolume);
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

  facingFix.updateMatrixWorld(true);

  // Close bind A-pose into a freedive line (knees together before fin mount).
  thighL.rotation.z -= 0.28;
  thighR.rotation.z += 0.28;
  facingFix.updateMatrixWorld(true);

  poseStreamlineArms(
    hipsBone,
    headBone,
    armL,
    armR,
    forearmL,
    forearmR,
    handL,
    handR
  );

  facingFix.updateMatrixWorld(true);
  const tipLWorld = (handL ?? armL).getWorldPosition(new THREE.Vector3());
  const tipRWorld = (handR ?? armR).getWorldPosition(new THREE.Vector3());
  // Fuse L/R anchors on the swim-axis midpoint so OTS never reads rabbit-ear arms.
  const tipMid = tipLWorld.clone().add(tipRWorld).multiplyScalar(0.5);
  const fingertipAnchorL = tipMid.clone();
  const fingertipAnchorR = tipMid.clone();
  swimPose.worldToLocal(fingertipAnchorL);
  swimPose.worldToLocal(fingertipAnchorR);

  posePointedFeet(shinL, shinR, footL, footR, toeL, toeR);

  const {
    monofin,
    mid,
    tip,
    finChain,
    finGeometry,
    morphFin,
  } = createMonofinAssembly();
  const finMount = new THREE.Group();
  finMount.name = "FinMount";

  facingFix.updateMatrixWorld(true);
  footL.updateWorldMatrix(true, false);
  footR.updateWorldMatrix(true, false);

  const shinMount = shinR ?? shinL ?? thighR ?? thighL;
  shinMount.updateWorldMatrix(true, false);

  // Seat on the mount-shin centerline (x=0,z=0). Mid-feet lateral offsets made
  // the fairing look hinged vs the near calf under +X cameras (ankle V).
  const ankleMount = (shinMount === shinR ? footR : footL).getWorldPosition(
    new THREE.Vector3()
  );
  shinMount.worldToLocal(ankleMount);
  finMount.position.set(0, ankleMount.y - 0.01, 0);
  // MakeHuman shin rest axis already points −Y (toward feet). Monofin tip is
  // local −Y, so identity keeps tibia→pocket→blade colinear. (Rigify used
  // shin +Y and needed Rx(π); that flip put this fin on the back.)
  finMount.rotation.set(0, 0, 0);
  shinMount.add(finMount);
  finMount.add(monofin);

  // Near-zero feet/toes — any residual foot volume reads as an ankle V against
  // the tibia-colinear pocket/blade (skinner mesh still weighs the boot).
  for (const b of [footL, footR, toeL, toeR]) {
    if (b) b.scale.set(0.04, 0.03, 0.04);
  }

  // Capture post-streamline / plantarflex Euler as kick bases.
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

  // No clavicle — tiny Y-only orbit on upper-arm roots (via offsetJoint.position)
  // so arm↔body angle changes without lateral skin tears. Bases are zero deltas
  // from the post-streamline bind captured inside offsetJoint.
  const shoulderBaseL = { x: 0, y: 0, z: 0 };
  const shoulderBaseR = { x: 0, y: 0, z: 0 };

  root.position.set(0, -0.85, 0);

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
   * Keep shoulder→tip near full arm length so elbows stay streamline-straight.
   * Pull roots toward tips when overstretched; push away when folded too close.
   */
  function keepArmStreamline(armBone, tipWorld, maxReach) {
    if (!armBone?.parent) return;
    armBone.updateWorldMatrix(true, false);
    const origin = armBone.getWorldPosition(new THREE.Vector3());
    const toTip = tipWorld.clone().sub(origin);
    const dist = toTip.length();
    if (dist < 1e-8) return;
  const ideal = maxReach * 0.97;
  const lo = maxReach * 0.92;
    let fix = 0;
    if (dist > maxReach) fix = dist - maxReach;
    else if (dist < lo) fix = dist - ideal; // negative → push origin away from tip
    else return;
    toTip.multiplyScalar(1 / dist);
    const desired = origin.addScaledVector(toTip, fix);
    armBone.parent.worldToLocal(desired);
    // Only nudge along parent Y (streamline) — avoid lateral skin tears.
    armBone.position.y = desired.y;
  }

  function anchorFingertips() {
    swimPose.updateMatrixWorld(true);
    const targetL = fingertipAnchorL.clone();
    const targetR = fingertipAnchorR.clone();
    swimPose.localToWorld(targetL);
    swimPose.localToWorld(targetR);
    keepArmStreamline(armL, targetL, bindReachL);
    keepArmStreamline(armR, targetR, bindReachR);
    swimPose.updateMatrixWorld(true);
    // Dorsal pole (behind the back) — elbows hug the head line, not fold to hips.
    hipsBone.updateWorldMatrix(true, false);
    const pole = hipsBone.getWorldPosition(new THREE.Vector3());
    const dorsal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      hipsBone.getWorldQuaternion(new THREE.Quaternion())
    );
    pole.addScaledVector(dorsal, 0.85);
    // Stretch targets slightly past bind so elbows stay locked straight.
    const along = targetL.clone().sub(hipsBone.getWorldPosition(new THREE.Vector3())).normalize();
    targetL.addScaledVector(along, 0.12);
    targetR.addScaledVector(along, 0.12);
    // Straight-arm streamline — fingertip lock without elbow flare.
    reachFingertip(armL, forearmL, handL, targetL, pole, { maxBend: 0 });
    reachFingertip(armR, forearmR, handR, targetR, pole, { maxBend: 0 });
    // Re-assert mild plantarflex + near-zero foot scale.
    posePointedFeet(shinL, shinR, footL, footR, toeL, toeR);
    for (const b of [footL, footR, toeL, toeR]) {
      if (b) b.scale.set(0.04, 0.03, 0.04);
    }
  }

  return {
    root,
    joints: {
      chest,
      hips,
      legs,
      monofin,
      mid,
      tip,
      finChain,
      finGeometry,
      morphFin,
      leftArm,
      rightArm,
      chestScale,
      // No real clavicle — applyShoulderShift uses leftArm/rightArm + bases.
      shoulderL: null,
      shoulderR: null,
      shoulderBaseL,
      shoulderBaseR,
      anchorFingertips,
    },
    source: "human-glb",
  };
}
