/**
 * Bone-name map: Depth kick-math joints → CC0 male base (Rigify-style) bones.
 *
 * Asset: assets/character/male-base.glb
 * Source: orange-juice-games “Male Base Mesh” (CC0), GitHub mirror BoQsc/Godot-3D-Male-Base-Mesh
 *
 * IMPORTANT: three.js GLTFLoader runs PropertyBinding.sanitizeNodeName on every
 * node, which strips `.` from names. Blender `spine.002` / `thigh.L` become
 * `spine002` / `thighL` at runtime. Map the *sanitized* names here.
 */

export const HUMAN_GLB_URL = "./assets/character/male-base.glb";

/**
 * Male-base `metarig` ships with +90° Y (glTF face +Z → −X). Add another
 * +90° Y on a wrapper (do not edit the bone — preserves skin binds) so face
 * lands on anatomical −Z. swimPose −π/2 then maps face → −Y (prone / back up)
 * and head +Y → root −Z swim aim — matching the procedural diver contract.
 */
export const FACING_YAW_FIX = Math.PI / 2;

export const HUMAN_ASSET = {
  title: "Male Base Mesh",
  author: "orange-juice-games",
  license: "CC0 1.0 Universal",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  sourceUrl: "https://orange-juice-games.itch.io/male-base-mesh",
  mirrorUrl: "https://github.com/BoQsc/Godot-3D-Male-Base-Mesh",
  file: "assets/character/male-base.glb",
  licenseFile: "assets/character/LICENSE-male-base.txt",
  triangles: 1804,
  notes:
    "Depth monofin blade + foot pocket are project-authored (not part of the CC0 body).",
};

/**
 * Match three.js PropertyBinding.sanitizeNodeName (strip `.` and reserved chars).
 * @param {string} name
 */
export function sanitizeBoneName(name) {
  return String(name).replace(/[.\s/:#]/g, "");
}

/** Primary bone names for kick-math drive (post-GLTFLoader sanitized). */
export const BONE_MAP = {
  hips: "spine",
  chest: "spine002",
  leftThigh: "thighL",
  rightThigh: "thighR",
  leftShin: "shinL",
  rightShin: "shinR",
  leftFoot: "footL",
  rightFoot: "footR",
  leftToe: "toeL",
  rightToe: "toeR",
  // Rigify heel helpers — must be collapsed with feet or they read as twin ankle blobs.
  leftHeel: "heel02L",
  rightHeel: "heel02R",
  leftArm: "upper_armL",
  rightArm: "upper_armR",
  leftShoulder: "shoulderL",
  rightShoulder: "shoulderR",
  leftForearm: "forearmL",
  rightForearm: "forearmR",
  leftHand: "handL",
  rightHand: "handR",
  neck: "spine004",
  head: "spine005",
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
