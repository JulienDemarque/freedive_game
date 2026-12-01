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
  it("documents CC0 male base with source URLs", () => {
    expect(HUMAN_ASSET.license).toMatch(/CC0/i);
    expect(HUMAN_ASSET.file).toBe("assets/character/male-base.glb");
    expect(HUMAN_ASSET.triangles).toBeLessThanOrEqual(15000);
    expect(HUMAN_GLB_URL).toContain("male-base.glb");
    expect(HUMAN_ASSET.sourceUrl).toContain("itch.io");
    expect(HUMAN_ASSET.mirrorUrl).toContain("github.com");
  });
});

describe("facing yaw fix", () => {
  it("applies +90° Y so metarig face lands on anatomical −Z before swimPose", () => {
    expect(FACING_YAW_FIX).toBeCloseTo(Math.PI / 2, 10);
  });
});

describe("BONE_MAP / kickBoneNames", () => {
  it("maps kick joints onto GLTFLoader-sanitized Rigify names", () => {
    const names = kickBoneNames();
    expect(names.chest).toBe("spine002");
    expect(names.hips).toBe("spine");
    expect(names.leftThigh).toBe("thighL");
    expect(names.rightThigh).toBe("thighR");
    expect(names.leftArm).toBe("upper_armL");
    expect(names.rightArm).toBe("upper_armR");
    expect(names.leftFoot).toBe("footL");
    expect(names.rightFoot).toBe("footR");
    expect(BONE_MAP.leftToe).toBe("toeL");
    expect(BONE_MAP.rightToe).toBe("toeR");
    expect(BONE_MAP.leftShin).toBe("shinL");
    expect(sanitizeBoneName("spine.002")).toBe("spine002");
    expect(sanitizeBoneName("thigh.L")).toBe("thighL");
    expect(sanitizeBoneName("toe.L")).toBe("toeL");
  });

  it("resolveBone reads Map or plain object and sanitizes", () => {
    const map = new Map([["spine002", { id: 1 }]]);
    expect(resolveBone(map, "spine002").id).toBe(1);
    expect(resolveBone(map, "spine.002").id).toBe(1);
    expect(resolveBone({ thighL: { id: 2 } }, "thigh.L").id).toBe(2);
    expect(resolveBone(map, "missing")).toBeNull();
    expect(BONE_MAP.head).toBe("spine005");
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
