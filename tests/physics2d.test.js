import { describe, expect, it } from "vitest";
import {
  forwardFromPitch,
  stepPitch2d,
  stepPhysics2d,
  isUnderwater2d,
} from "../src/2d/physics2d.js";
import { CRUISE_SPEED, MAX_SPEED } from "../src/character/kick-math.js";

describe("forwardFromPitch", () => {
  it("faces +X at pitch 0", () => {
    const f = forwardFromPitch(0);
    expect(f.x).toBeCloseTo(1, 5);
    expect(f.y).toBeCloseTo(0, 5);
  });

  it("points down at pitch π/2", () => {
    const f = forwardFromPitch(Math.PI / 2);
    expect(f.x).toBeCloseTo(0, 5);
    expect(f.y).toBeCloseTo(-1, 5);
  });
});

describe("stepPitch2d", () => {
  it("stick down increases pitch (nose down)", () => {
    const next = stepPitch2d(0.2, 0, 1, 0.1);
    expect(next).toBeGreaterThan(0.2);
  });

  it("clamps pitch", () => {
    expect(stepPitch2d(1.3, 0, 1, 1)).toBeLessThanOrEqual(1.35);
    expect(stepPitch2d(-1.1, 0, -1, 1)).toBeGreaterThanOrEqual(-1.15);
  });
});

describe("stepPhysics2d", () => {
  it("soft-caps monofin speed near cruise/max band", () => {
    let s = {
      x: 0,
      y: -5,
      vx: 0,
      vy: 0,
      pitch: 0.5,
      thrust: 1,
      kickPhase: 0,
      lastKickCrest: -1,
    };
    for (let i = 0; i < 180; i++) {
      s = { ...s, ...stepPhysics2d({ ...s, dt: 1 / 60 }) };
    }
    const speed = Math.hypot(s.vx, s.vy);
    expect(speed).toBeGreaterThan(0.4);
    expect(speed).toBeLessThanOrEqual(MAX_SPEED + 1e-6);
    expect(speed).toBeLessThan(CRUISE_SPEED * 2.2);
  });

  it("fires crest pulses and advances phase under thrust", () => {
    const a = stepPhysics2d({
      x: 0,
      y: -8,
      vx: 0.5,
      vy: -0.5,
      pitch: 0.4,
      thrust: 1,
      kickPhase: 0,
      lastKickCrest: -1,
      dt: 0.05,
    });
    expect(a.kickPhase).toBeGreaterThan(0);
    expect(a.depth).toBeGreaterThan(0);
  });

  it("positive buoyancy near surface pushes up", () => {
    const next = stepPhysics2d({
      x: 0,
      y: -2,
      vx: 0,
      vy: 0,
      pitch: 0,
      thrust: 0,
      kickPhase: 0,
      lastKickCrest: -1,
      dt: 0.1,
    });
    expect(next.vy).toBeGreaterThan(0);
  });
});

describe("isUnderwater2d", () => {
  it("treats below surface band as underwater", () => {
    expect(isUnderwater2d(-1)).toBe(true);
    expect(isUnderwater2d(0)).toBe(false);
  });
});
