/**
 * Bone-name map: Depth kick-math joints → MakeHuman-derived anatomical GLB.
 *
 * Asset: assets/character/anatomical-human.glb
 * Source: MakeHuman Community hm08 core body + default skeleton/weights (CC0),
 * packaged as Schmoove `anatomical.glb` (19-bone consolidation, closed head).
 *
 * Bone rests ship with identity rotation + translation offsets (not Rigify +Y
 * along limb). human-diver aims along each bone’s rest child axis.
 *
 * IMPORTANT: three.js GLTFLoader runs PropertyBinding.sanitizeNodeName on every
 * node, which strips `.` and some punctuation. Map the *runtime* names here.
 */

export const HUMAN_GLB_URL = "./assets/character/anatomical-human.glb";

/**
 * Anatomical mesh faces +Z in bind. Rotate wrapper by π so face → anatomical −Z
 * before swimPose (−π/2) maps head → root −Z / fin trail +Z / back → +Y.
 */
export const FACING_YAW_FIX = Math.PI;

export const HUMAN_ASSET = {
  title: "Anatomical human (MakeHuman hm08)",
  author: "MakeHuman Community (hm08); packaged via Schmoove anatomical.glb",
  license: "CC0 1.0 Universal",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  sourceUrl: "https://www.makehumancommunity.org/about/license.html",
  mirrorUrl: "https://www.ronakpai.com/schmoove/models/human/anatomical.glb",
  makeHumanBody:
    "https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj",
  file: "assets/character/anatomical-human.glb",
  licenseFile: "assets/character/LICENSE-anatomical-human.txt",
  triangles: 20290,
  bones: 19,
  notes:
    "Depth monofin blade + foot pocket are project-authored (not part of the CC0 body). Legacy orange-juice male-base.glb retained only as unused prior art.",
};

/**
 * Match three.js PropertyBinding.sanitizeNodeName (strip `.` and reserved chars).
 * @param {string} name
 */
export function sanitizeBoneName(name) {
  return String(name).replace(/[.\s/:#]/g, "");
}

/**
 * Primary bone names for kick-math drive (post-GLTFLoader sanitized).
 * Arm chain: shoulder/upper → forearm → hand (3 bones, no separate clavicle).
 */
export const BONE_MAP = {
  hips: "Skeleton_torso_joint_1",
  chest: "Skeleton_torso_joint_2",
  upperChest: "torso_joint_3",
  leftThigh: "leg_joint_L_1",
  rightThigh: "leg_joint_R_1",
  leftShin: "leg_joint_L_2",
  rightShin: "leg_joint_R_2",
  leftFoot: "leg_joint_L_3",
  rightFoot: "leg_joint_R_3",
  leftToe: "leg_joint_L_5",
  rightToe: "leg_joint_R_5",
  // Proximal arm bone doubles as shoulder orbit target (no clavicle bone).
  leftShoulder: "Skeleton_arm_joint_L__4_",
  rightShoulder: "Skeleton_arm_joint_R",
  leftArm: "Skeleton_arm_joint_L__4_",
  rightArm: "Skeleton_arm_joint_R",
  leftForearm: "Skeleton_arm_joint_L__3_",
  rightForearm: "Skeleton_arm_joint_R__2_",
  leftHand: "Skeleton_arm_joint_L__2_",
  rightHand: "Skeleton_arm_joint_R__3_",
  neck: "Skeleton_neck_joint_1",
  head: "Skeleton_neck_joint_2",
};

/**
 * Resolve a bone (or Object3D) by exact name from a loaded scene root.
 * Also tries sanitizeBoneName(name) when the exact key is missing.
 * @param {Map<string, object> | Record<string, object>} byName
 * @param {string} name
 */
export function resolveBone(byName, name) {
  if (!byName || !name) return null;
  const get = (k) =>
    typeof byName.get === "function" ? byName.get(k) : byName[k];
  return get(name) ?? get(sanitizeBoneName(name)) ?? null;
}

/**
 * Build the kick joint → bone name lookup used by the human diver loader.
 * @returns {Record<string, string>}
 */
export function kickBoneNames() {
  return {
    chest: BONE_MAP.chest,
    hips: BONE_MAP.hips,
    leftThigh: BONE_MAP.leftThigh,
    rightThigh: BONE_MAP.rightThigh,
    leftArm: BONE_MAP.leftArm,
    rightArm: BONE_MAP.rightArm,
    leftFoot: BONE_MAP.leftFoot,
    rightFoot: BONE_MAP.rightFoot,
  };
}
