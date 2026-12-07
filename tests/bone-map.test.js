import { describe, expect, it } from "vitest";
import {
  BONE_MAP,
  FACING_YAW_FIX,
  HUMAN_ASSET,
  HUMAN_GLB_URL,
  kickBoneNames,
  resolveBone,
  sanitizeBoneName,
} from "../src/character/bone-map.js";
import { offsetJoint, syncedJoint } from "../src/character/joint-proxy.js";

describe("HUMAN_ASSET license", () => {
  it("documents CC0 MakeHuman anatomical body with source URLs", () => {
    expect(HUMAN_ASSET.license).toMatch(/CC0/i);
    expect(HUMAN_ASSET.file).toBe("assets/character/anatomical-human.glb");
    expect(HUMAN_ASSET.triangles).toBeLessThanOrEqual(25000);
    expect(HUMAN_ASSET.triangles).toBeGreaterThan(5000);
    expect(HUMAN_GLB_URL).toContain("anatomical-human.glb");
    expect(HUMAN_ASSET.sourceUrl).toMatch(/makehuman/i);
    expect(HUMAN_ASSET.mirrorUrl).toMatch(/anatomical\.glb/);
  });
});

describe("facing yaw fix", () => {
  it("applies 180° Y so bind +Z face lands on anatomical −Z before swimPose", () => {
    expect(FACING_YAW_FIX).toBeCloseTo(Math.PI, 10);
  });
});

describe("BONE_MAP / kickBoneNames", () => {
  it("maps kick joints onto MakeHuman anatomical bone names", () => {
    const names = kickBoneNames();
    expect(names.chest).toBe("Skeleton_torso_joint_2");
    expect(names.hips).toBe("Skeleton_torso_joint_1");
    expect(names.leftThigh).toBe("leg_joint_L_1");
    expect(names.rightThigh).toBe("leg_joint_R_1");
    expect(names.leftArm).toBe("Skeleton_arm_joint_L__4_");
    expect(names.rightArm).toBe("Skeleton_arm_joint_R");
    expect(names.leftFoot).toBe("leg_joint_L_3");
    expect(names.rightFoot).toBe("leg_joint_R_3");
    expect(BONE_MAP.leftToe).toBe("leg_joint_L_5");
    expect(BONE_MAP.rightToe).toBe("leg_joint_R_5");
    expect(BONE_MAP.leftShin).toBe("leg_joint_L_2");
    expect(BONE_MAP.head).toBe("Skeleton_neck_joint_2");
    expect(sanitizeBoneName("spine.002")).toBe("spine002");
    expect(sanitizeBoneName("thigh.L")).toBe("thighL");
  });

  it("resolveBone reads Map or plain object and sanitizes", () => {
    const map = new Map([["Skeleton_torso_joint_2", { id: 1 }]]);
    expect(resolveBone(map, "Skeleton_torso_joint_2").id).toBe(1);
    expect(resolveBone({ thighL: { id: 2 } }, "thigh.L").id).toBe(2);
    expect(resolveBone(map, "missing")).toBeNull();
  });
});

describe("joint proxies", () => {
  function fakeBone(x = 0, y = 0, z = 0) {
    return { rotation: { x, y, z } };
  }

  it("offsetJoint applies kick deltas on top of base", () => {
    const bone = fakeBone();
    const joint = offsetJoint(bone, { x: 1.2, z: -0.4 });
    expect(bone.rotation.x).toBeCloseTo(1.2);
    expect(bone.rotation.z).toBeCloseTo(-0.4);
    joint.rotation.x = 0.15;
    joint.rotation.z = 0.05;
    expect(bone.rotation.x).toBeCloseTo(1.35);
    expect(bone.rotation.z).toBeCloseTo(-0.35);
    expect(joint.rotation.x).toBeCloseTo(0.15);
  });

  it("syncedJoint mirrors X across paired bones with per-bone bases", () => {
    const left = fakeBone(0.9, 0.1, 0.02);
    const right = fakeBone(0.9, -0.1, -0.02);
    const joint = syncedJoint(
      [left, right],
      [
        { x: 0.9, y: 0.1, z: 0.02 },
        { x: 0.9, y: -0.1, z: -0.02 },
      ]
    );
    joint.rotation.x = 0.25;
    expect(left.rotation.x).toBeCloseTo(1.15);
    expect(right.rotation.x).toBeCloseTo(1.15);
    expect(left.rotation.y).toBeCloseTo(0.1);
    expect(right.rotation.y).toBeCloseTo(-0.1);
  });
});
