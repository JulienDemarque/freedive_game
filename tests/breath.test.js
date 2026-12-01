import { describe, expect, it } from "vitest";
import { HR_MDR_FLOOR, HR_SURFACE } from "../src/core/constants.js";
import { heartRateTarget, mdrLevel, stepBreath } from "../src/core/breath.js";

describe("mdrLevel", () => {
  it("is near 0 at shallow short dives", () => {
    expect(mdrLevel(0, 0)).toBe(0);
    expect(mdrLevel(2, 1)).toBeLessThan(0.05);
  });

  it("rises with depth and dive time", () => {
    const shallow = mdrLevel(6, 3);
    const deep = mdrLevel(28, 18);
    expect(deep).toBeGreaterThan(shallow);
    expect(deep).toBeCloseTo(1, 5);
  });

  it("weights depth and time (not depth alone)", () => {
    const deepShort = mdrLevel(28, 0);
    const shallowLong = mdrLevel(0, 18);
    expect(deepShort).toBeCloseTo(0.55, 5);
    expect(shallowLong).toBeCloseTo(0.45, 5);
  });
});

describe("heartRateTarget", () => {
  it("drops toward MDR floor as reflex builds", () => {
    expect(heartRateTarget(0, false, 0)).toBeCloseTo(HR_SURFACE, 5);
    expect(heartRateTarget(1, false, 0)).toBeCloseTo(HR_MDR_FLOOR, 5);
  });

  it("bumps HR when thrusting underwater and softens with CO₂", () => {
    const base = heartRateTarget(0.5, false, 0);
    const thrust = heartRateTarget(0.5, true, 0);
    const urge = heartRateTarget(0.5, false, 1);
    expect(thrust - base).toBeCloseTo(8, 5);
    expect(base - urge).toBeCloseTo(4, 5);
  });
});

describe("stepBreath", () => {
  const fresh = {
    o2: 1,
    co2: 0,
    diveTime: 0,
    mdr: 0,
    hr: HR_SURFACE,
  };

  it("drains O₂ and builds CO₂ / MDR underwater", () => {
    let cur = { ...fresh };
    for (let i = 0; i < 30; i++) {
      cur = stepBreath(cur, { underwater: true, thrust: 0, depth: 25, dt: 0.2 });
    }
    expect(cur.o2).toBeLessThan(1);
    expect(cur.co2).toBeGreaterThan(0);
    expect(cur.mdr).toBeGreaterThan(0.4);
    expect(cur.diveTime).toBeCloseTo(6, 5);
    expect(cur.blackout).toBe(false);
  });

  it("spares O₂ when MDR is high vs early dive", () => {
    const early = stepBreath(
      { ...fresh, diveTime: 0, mdr: 0 },
      { underwater: true, thrust: 0, depth: 5, dt: 1 }
    );
    const late = stepBreath(
      { ...fresh, diveTime: 18, mdr: 1, o2: 1 },
      { underwater: true, thrust: 0, depth: 28, dt: 1 }
    );
    // Higher MDR → less O₂ drained in one second
    expect(1 - late.o2).toBeLessThan(1 - early.o2);
  });

  it("recovers O₂ and dumps CO₂ at the surface", () => {
    const stressed = {
      o2: 0.4,
      co2: 0.7,
      diveTime: 12,
      mdr: 0.8,
      hr: 55,
    };
    const next = stepBreath(stressed, {
      underwater: false,
      thrust: 0,
      depth: 0,
      dt: 1,
    });
    expect(next.o2).toBeGreaterThan(stressed.o2);
    expect(next.co2).toBeLessThan(stressed.co2);
    expect(next.mdr).toBeLessThan(stressed.mdr);
    expect(next.blackout).toBe(false);
  });

  it("flags blackout when O₂ hits zero", () => {
    const next = stepBreath(
      { o2: 0.01, co2: 0.5, diveTime: 20, mdr: 0.9, hr: 50 },
      { underwater: true, thrust: 1, depth: 30, dt: 1 }
    );
    expect(next.o2).toBe(0);
    expect(next.blackout).toBe(true);
  });
});
