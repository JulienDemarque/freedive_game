import { describe, expect, it } from "vitest";
import { HR_MDR_FLOOR, HR_SURFACE, MAX_VISUAL_DEPTH } from "../src/sim/constants.js";
import {
  depthOxygenFactor,
  heartRateTarget,
  mdrLevel,
  o2DrainRate,
  stepBreath,
} from "../src/sim/breath.js";
import {
  DEFAULT_PROFILE_ID,
  DIVER_PROFILES,
  getProfile,
  listProfiles,
  normalizeProfileId,
} from "../src/sim/profiles.js";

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

describe("diver profiles", () => {
  it("defaults to beginner and lists three tiers", () => {
    expect(DEFAULT_PROFILE_ID).toBe("beginner");
    expect(listProfiles().map((p) => p.id)).toEqual([
      "beginner",
      "intermediate",
      "pro",
    ]);
    expect(normalizeProfileId("nope")).toBe("beginner");
    expect(getProfile("pro").lungVolumeL).toBeGreaterThan(
      getProfile("beginner").lungVolumeL
    );
  });

  it("gives pro larger O₂ stores and stronger MDR sparing than beginner", () => {
    const b = DIVER_PROFILES.beginner;
    const p = DIVER_PROFILES.pro;
    expect(p.o2StoreScale).toBeGreaterThan(b.o2StoreScale);
    expect(p.mdrO2Spare).toBeGreaterThan(b.mdrO2Spare);
    expect(p.metabolicRate).toBeLessThan(b.metabolicRate);
    expect(p.co2Tolerance).toBeGreaterThan(b.co2Tolerance);
  });

  it("keeps world depth deep enough for elite CWT", () => {
    expect(MAX_VISUAL_DEPTH).toBeGreaterThanOrEqual(130);
  });
});

describe("depthOxygenFactor", () => {
  it("slows hypoxia feel under pressure and bumps shallow ascent risk", () => {
    const surface = depthOxygenFactor(0, false, 1);
    const deep = depthOxygenFactor(40, false, 0.6);
    expect(deep).toBeLessThan(surface);
    const ascentRisk = depthOxygenFactor(8, true, 0.3);
    const deepSafe = depthOxygenFactor(8, false, 0.3);
    expect(ascentRisk).toBeGreaterThan(deepSafe);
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

  function runDive(seconds, ctx, start = fresh) {
    let cur = { ...start };
    const dt = 0.2;
    const steps = Math.round(seconds / dt);
    for (let i = 0; i < steps; i++) {
      cur = stepBreath(cur, { ...ctx, dt });
      if (cur.blackout) break;
    }
    return cur;
  }

  it("drains O₂ and builds CO₂ / MDR underwater", () => {
    let cur = { ...fresh };
    for (let i = 0; i < 30; i++) {
      cur = stepBreath(cur, {
        underwater: true,
        thrust: 0,
        depth: 25,
        dt: 0.2,
        profileId: "beginner",
      });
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
      { underwater: true, thrust: 0, depth: 5, dt: 1, profileId: "beginner" }
    );
    const late = stepBreath(
      { ...fresh, diveTime: 18, mdr: 1, o2: 1 },
      { underwater: true, thrust: 0, depth: 28, dt: 1, profileId: "beginner" }
    );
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
      profileId: "beginner",
    });
    expect(next.o2).toBeGreaterThan(stressed.o2);
    expect(next.co2).toBeLessThan(stressed.co2);
    expect(next.mdr).toBeLessThan(stressed.mdr);
    expect(next.blackout).toBe(false);
  });

  it("flags blackout when O₂ hits the profile threshold", () => {
    const next = stepBreath(
      { o2: 0.04, co2: 0.5, diveTime: 20, mdr: 0.9, hr: 50 },
      { underwater: true, thrust: 1, depth: 30, dt: 2, profileId: "beginner" }
    );
    expect(next.o2).toBeLessThanOrEqual(DIVER_PROFILES.beginner.blackoutO2);
    expect(next.blackout).toBe(true);
  });

  it("beginner gliding dive lasts at least 60 s before blackout", () => {
    const end = runDive(60, {
      underwater: true,
      thrust: 0,
      depth: 18,
      ascending: false,
      profileId: "beginner",
    });
    expect(end.blackout).toBe(false);
    expect(end.o2).toBeGreaterThan(DIVER_PROFILES.beginner.blackoutO2);
    expect(end.diveTime).toBeGreaterThanOrEqual(60);
  });

  it("beginner urge (CO₂) rises well before blackout on a long glide", () => {
    const mid = runDive(50, {
      underwater: true,
      thrust: 0,
      depth: 20,
      profileId: "beginner",
    });
    expect(mid.blackout).toBe(false);
    expect(mid.co2).toBeGreaterThan(0.55);
    expect(mid.o2).toBeGreaterThan(0.2);
  });

  it("hard kicking can still blackout a beginner before 60 s", () => {
    const end = runDive(55, {
      underwater: true,
      thrust: 1,
      depth: 12,
      profileId: "beginner",
    });
    expect(end.blackout).toBe(true);
  });

  it("pro has O₂ budget for a ~130 m round-trip CWT profile", () => {
    // ~1.05 m/s average: kick to freefall, glide deep, kick home (3.5–4.5 min).
    let cur = { ...fresh };
    const dt = 0.25;
    let depth = 1;
    let phase = "down";
    let time = 0;
    const maxT = 280;

    while (time < maxT && !cur.blackout) {
      let thrust = 0;
      let ascending = false;
      if (phase === "down") {
        if (depth < 22) thrust = 0.85;
        else thrust = 0.05;
        depth = Math.min(130, depth + (thrust > 0.2 ? 1.15 : 1.05) * dt);
        if (depth >= 130) phase = "up";
      } else {
        ascending = true;
        thrust = depth > 25 ? 0.35 : 0.9;
        depth = Math.max(0, depth - (thrust > 0.5 ? 1.15 : 1.0) * dt);
        if (depth <= 0.5) break;
      }
      cur = stepBreath(cur, {
        underwater: true,
        thrust,
        depth,
        dt,
        ascending,
        profileId: "pro",
      });
      time += dt;
    }

    expect(cur.blackout).toBe(false);
    expect(depth).toBeLessThanOrEqual(1);
    expect(time).toBeGreaterThan(200);
    expect(time).toBeLessThan(280);
    expect(cur.o2).toBeGreaterThan(DIVER_PROFILES.pro.blackoutO2);
  });

  it("gliding costs less O₂ than kicking at the same depth", () => {
    const glide = o2DrainRate({
      profile: getProfile("beginner"),
      mdr: 0.5,
      thrust: 0,
      depth: 20,
      ascending: false,
      o2: 0.8,
      diveTime: 20,
    });
    const kick = o2DrainRate({
      profile: getProfile("beginner"),
      mdr: 0.5,
      thrust: 1,
      depth: 20,
      ascending: false,
      o2: 0.8,
      diveTime: 20,
    });
    expect(kick).toBeGreaterThan(glide * 1.4);
  });
});
