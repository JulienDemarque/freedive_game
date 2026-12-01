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

  // Target past the crown so hands stack overhead on the centerline.
  const target = headPos.clone().addScaledVector(along, 0.65);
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

  // Slight lateral fill — the CC0 base is very lean at 1.8k tris
  model.scale.set(1.12, 1.0, 1.08);

  // Must update matrices after facingFix + scale before aiming arms / feet / fin.
  facingFix.updateMatrixWorld(true);

  poseStreamlineArms(hipsBone, headBone, armL, armR, forearmL, forearmR);

  // Fingertip anchor in swimPose space — kick re-aims hands here every frame
  // so fingertips stay fixed while chest/shoulders undulate behind them.
  facingFix.updateMatrixWorld(true);
  const tipLWorld = (handL ?? armL).getWorldPosition(new THREE.Vector3());
  const tipRWorld = (handR ?? armR).getWorldPosition(new THREE.Vector3());
  const fingertipAnchorLocal = tipLWorld.clone().add(tipRWorld).multiplyScalar(0.5);
  // Nudge slightly past the hands along the streamline (anatomical +Y / head).
  if (headBone) {
    const headPos = headBone.getWorldPosition(new THREE.Vector3());
    const hipPos = hipsBone.getWorldPosition(new THREE.Vector3());
    const along = headPos.sub(hipPos);
    if (along.lengthSq() > 1e-8) {
      along.normalize();
      fingertipAnchorLocal.addScaledVector(along, 0.12);
    }
  }
  swimPose.worldToLocal(fingertipAnchorLocal);

  // Plantarflex into the monofin (bind pose is standing ~90° ankle).
  if (shinL && shinR) {
    posePointedFeet(shinL, shinR, footL, footR, toeL, toeR);
  }
  // Collapse foot/toe meshes — any residual plantarflex bulge reads as an
  // ankle hinge against the shin-line fairing.
  for (const b of [footL, footR, toeL, toeR]) {
    if (b) b.scale.multiplyScalar(0.05);
  }

  // Monofin on shinR (near +X cameras): blade −Y continues shin +Y so
  // shin → pocket → proximal stay colinear. Kick still drives both thighs.
  const { monofin, mid, tip } = createMonofinAssembly();
  const finMount = new THREE.Group();
  finMount.name = "FinMount";

  facingFix.updateMatrixWorld(true);
  footL.updateWorldMatrix(true, false);
  footR.updateWorldMatrix(true, false);
  if (toeL) toeL.updateWorldMatrix(true, false);
  if (toeR) toeR.updateWorldMatrix(true, false);

  // Prefer shinR: side/crest cameras sit on +X, so the near calf must own
  // the fin. Mounting on shinL made the near (right) ankle read as a false
  // hinge against a far-leg fin.
  const shinMount = shinR ?? shinL ?? thighR ?? thighL;
  shinMount.updateWorldMatrix(true, false);
  const footNear = shinMount === shinR ? footR : footL;
  const toeNear = shinMount === shinR ? toeR : toeL;
  const ankle = footNear.getWorldPosition(new THREE.Vector3());
  const tipPt = (toeNear ?? footNear).getWorldPosition(new THREE.Vector3());
  const pocketMid = ankle.clone().lerp(tipPt, 0.55);
  shinMount.worldToLocal(pocketMid);
  // Fairing on the near-shin centerline; sit slightly past the ankle so the
  // proximal plate overlaps the calf (no residual ankle silhouette).
  finMount.position.set(0, pocketMid.y + 0.04, 0);
  shinMount.add(finMount);
  // Full world basis (not setFromUnitVectors): pin shin +Y (tipward) and
  // blade width. Keep the basis right-handed: with finY = −shinY we must
  // also negate shinZ, else setFromRotationMatrix polar-decomposes a
  // reflection and the proximal ends ~130° off the tibia.
  {
    const e = shinMount.matrixWorld.elements;
    const shinY = new THREE.Vector3(e[4], e[5], e[6]).normalize();
    let shinX = new THREE.Vector3(e[0], e[1], e[2]).normalize();
    const shinZ = new THREE.Vector3().crossVectors(shinX, shinY).normalize();
    shinX = new THREE.Vector3().crossVectors(shinY, shinZ).normalize();
    // Fin local: +Y toward pocket/knee, −Y tipward (= shin +Y), +X = width.
    // x × y = shinX × (−shinY) = −shinZ → use −shinZ for +Z.
    const basis = new THREE.Matrix4().makeBasis(
      shinX,
      shinY.clone().negate(),
      shinZ.clone().negate()
    );
    const qWorld = new THREE.Quaternion().setFromRotationMatrix(basis);
    const qParent = shinMount.getWorldQuaternion(new THREE.Quaternion());
    finMount.quaternion.copy(qParent).invert().multiply(qWorld);
  }
  finMount.add(monofin);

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

  /**
   * Re-aim arms at the fixed swimPose fingertip anchor after body undulation
   * + shoulder shift. Hands stay put; arm↔body angle changes with the orbit.
   */
  function anchorFingertips() {
    swimPose.updateMatrixWorld(true);
    const target = fingertipAnchorLocal.clone();
    swimPose.localToWorld(target);
    aimBonePlusY(armL, target);
    aimBonePlusY(armR, target);
    if (forearmL) aimBonePlusY(forearmL, target);
    if (forearmR) aimBonePlusY(forearmR, target);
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
      // Ribcage open/close writes scale on the chest bone.
      chestScale: chestBone.scale,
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

