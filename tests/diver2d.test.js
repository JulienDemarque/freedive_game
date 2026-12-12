import { describe, expect, it } from "vitest";
import {
  BODY_LEN_M,
  DIVER_DRAW_SCALE,
  STATIONS,
  buildCenterline,
  lateralAt,
} from "../src/2d/diver.js";
import { undulationSample, TIP_LAG, HIPS_LAG } from "../src/sim/kick-math.js";

describe("buildCenterline", () => {
  it("keeps forward hands/fingertips quiet vs caudal wave", () => {
    for (const phase of [0, 0.7, 1.4, 2.2, 3.5]) {
      const cl = buildCenterline(phase, 0.35);
      const hands = Math.abs(lateralAt(cl, STATIONS.hands));
      const tips = Math.abs(lateralAt(cl, STATIONS.fingertips));
      const tip = Math.abs(lateralAt(cl, STATIONS.finTip));
      expect(hands).toBeLessThan(tip * 0.45 + 0.05);
      expect(tips).toBeLessThan(tip * 0.45 + 0.05);
    }
  });

  it("places hands ahead of the head (streamline arms forward)", () => {
    expect(STATIONS.fingertips).toBeLessThan(STATIONS.hands);
    expect(STATIONS.hands).toBeLessThan(STATIONS.head);
    expect(STATIONS.head).toBeLessThan(STATIONS.shoulders);
    expect(STATIONS.shoulders).toBeLessThan(STATIONS.chest);
  });

  it("grows amplitude toward the fin tip vs chest (streamline torso)", () => {
    const phase = Math.PI * 0.5 + TIP_LAG;
    const cl = buildCenterline(phase, 0.4);
    const chest = Math.abs(lateralAt(cl, STATIONS.chest));
    const hips = Math.abs(lateralAt(cl, STATIONS.hips));
    const tip = Math.abs(lateralAt(cl, STATIONS.finTip));
    expect(tip).toBeGreaterThan(chest);
    expect(chest).toBeLessThan(tip * 0.45);
    expect(hips).toBeLessThan(tip);
  });

  it("puts hips roughly anti-phase vs chest (S-curve)", () => {
    const phase = Math.PI / 2;
    const sample = undulationSample(phase, 0.4);
    expect(Math.sign(sample.chestX) || 1).not.toBe(0);
    const hipPhase = phase - HIPS_LAG;
    expect(Math.sin(hipPhase)).toBeLessThan(0);
  });

  it("spans full body length", () => {
    const cl = buildCenterline(0, 0.2);
    const last = cl[cl.length - 1];
    expect(last.x).toBeCloseTo(BODY_LEN_M, 5);
  });

  it("keeps pocket nearly colinear with ankles (low monofin break)", () => {
    const cl = buildCenterline(1.1, 0.4);
    const ankle = lateralAt(cl, STATIONS.ankles);
    const pocket = lateralAt(cl, STATIONS.pocket);
    expect(Math.abs(pocket - ankle * 0.35)).toBeLessThan(0.15);
  });

  it("keeps phone draw scale readable without dominating", () => {
    expect(DIVER_DRAW_SCALE).toBeGreaterThan(1);
    expect(DIVER_DRAW_SCALE).toBeLessThanOrEqual(1.2);
    expect(BODY_LEN_M * DIVER_DRAW_SCALE).toBeLessThan(2.3);
  });
});
