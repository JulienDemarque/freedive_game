import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BONE_MAP, HUMAN_GLB_URL, resolveBone } from "./bone-map.js";
import { createMonofinAssembly } from "./monofin-mesh.js";
import { offsetJoint, syncedJoint } from "./joint-proxy.js";

/** Streamline: arms raised past the head along +Y (Rigify upper_arm local). */
const ARM_STREAMLINE = {
  left: { x: -0.15, y: 0.05, z: 1.35 },
  right: { x: -0.15, y: -0.05, z: -1.35 },
};

const FOREARM_STREAMLINE = {
  left: { x: -0.05, y: 0, z: 0.08 },
  right: { x: -0.05, y: 0, z: -0.08 },
};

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
  // Slightly teal-lifted suit so the hero reads against dark rock at OTS range.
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
    // Single material: hooded suit. Face disk + mask are added on the head bone.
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
    // Head bone local: +Y along skull tip, face typically −Z in Rigify after metarig.
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.07), maskFrame);
    mask.position.set(0, 0.06, -0.09);
    headBone.add(mask);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.025), lensMat);
    lens.position.set(0, 0.06, -0.12);
    headBone.add(lens);

    // Soft hood volume for silhouette at OTS distance
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      suit
    );
    hood.position.set(0, 0.05, 0.01);
    headBone.add(hood);

    // Tiny face skin disk so the head doesn't read as a blank suit ball
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), skin);
    face.position.set(0, 0.04, -0.07);
    face.scale.set(1.1, 0.85, 0.55);
    headBone.add(face);
  }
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

  const model = gltf.scene;
  model.name = "MaleBase";
  swimPose.add(model);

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
  const footL = byName.get(BONE_MAP.leftFoot);
  const footR = byName.get(BONE_MAP.rightFoot);
  const headBone = byName.get(BONE_MAP.head) ?? byName.get(BONE_MAP.neck);

  styleAsFreediver(model, headBone);

  // Weight-belt accent at the hips for OTS silhouette break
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

  // Streamline forearms toward centerline (hands meet overhead)
  if (forearmL) {
    forearmL.rotation.x = FOREARM_STREAMLINE.left.x;
    forearmL.rotation.z = FOREARM_STREAMLINE.left.z;
  }
  if (forearmR) {
    forearmR.rotation.x = FOREARM_STREAMLINE.right.x;
    forearmR.rotation.z = FOREARM_STREAMLINE.right.z;
  }

  // Monofin between the feet, parented to left foot and centered
  const { monofin, tip } = createMonofinAssembly();
  // Foot bone local: +Y toward toes along shin→foot chain after Rigify rest.
  // Place pocket just past the soles, blade continuing −Y anatomical (trail after swim pose).
  monofin.position.set(0, 0.06, 0);
  // Average lateral offset: pull toward midline from left foot
  if (footR && footL) {
    footL.updateWorldMatrix(true, false);
    footR.updateWorldMatrix(true, false);
    // Parent under left foot; shift toward right foot in left-foot local space
    const rightLocal = footL.worldToLocal(footR.getWorldPosition(new THREE.Vector3()));
    monofin.position.x = rightLocal.x * 0.5;
  }
  footL.add(monofin);

  // Kick joints: spine bones get small absolute undulation from bind.
  // Capture current Euler as base (post-GLTF load), then offsetJoint treats
  // kick writes as deltas — keeps bind spine curvature.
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
  const leftArm = offsetJoint(armL, ARM_STREAMLINE.left);
  const rightArm = offsetJoint(armR, ARM_STREAMLINE.right);

  root.position.set(0, -1.2, 0);

  return {
    root,
    joints: {
      chest,
      hips,
      legs,
      monofin,
      tip,
      leftArm,
      rightArm,
    },
    source: "human-glb",
  };
}
