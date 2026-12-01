import { describe, expect, it } from "vitest";
import {
  BUOYANCY_DEEP,
  BUOYANCY_NEUTRAL,
  BUOYANCY_SURFACE,
  FREEFALL_DEPTH,
  RV_DEPTH_M,
  RV_FRACTION,
} from "../src/core/constants.js";
import {
  absolutePressureAta,
  buoyancyAt,
  freefallBlend,
  lungCompressionDepth,
  lungVolumeRatio,
  residualVolumeDepthM,
  thrustScaleAt,
} from "../src/core/buoyancy.js";

describe("freefallBlend", () => {
  it("is ~0 shallow and ramps through the free-fall band", () => {
    expect(freefallBlend(10)).toBe(0);
    expect(freefallBlend(FREEFALL_DEPTH - 4)).toBe(0);
    // Hermite midpoint of [18, 28] → 0.5 (22 m is still early in the ramp)
    expect(freefallBlend((FREEFALL_DEPTH - 4 + FREEFALL_DEPTH + 6) / 2)).toBeCloseTo(0.5, 5);
    expect(freefallBlend(FREEFALL_DEPTH)).toBeGreaterThan(0.3);
    expect(freefallBlend(FREEFALL_DEPTH)).toBeLessThan(0.5);
    expect(freefallBlend(FREEFALL_DEPTH + 6)).toBe(1);
    expect(freefallBlend(40)).toBe(1);
  });
});

describe("buoyancyAt", () => {
  it("is strongly positive near the surface", () => {
    expect(buoyancyAt(0)).toBeCloseTo(BUOYANCY_SURFACE, 5);
    expect(buoyancyAt(5)).toBeGreaterThan(1);
  });

  it("is near-neutral when freefallBlend hits 0.5", () => {
    const midBand = (FREEFALL_DEPTH - 4 + FREEFALL_DEPTH + 6) / 2;
    expect(freefallBlend(midBand)).toBeCloseTo(0.5, 5);
    expect(buoyancyAt(midBand)).toBeCloseTo(BUOYANCY_NEUTRAL, 5);
    // At the named free-fall depth, still easing toward neutral
    expect(buoyancyAt(FREEFALL_DEPTH)).toBeGreaterThan(BUOYANCY_NEUTRAL);
    expect(buoyancyAt(FREEFALL_DEPTH)).toBeLessThan(BUOYANCY_SURFACE);
  });

  it("is clearly negative past free-fall", () => {
    expect(buoyancyAt(35)).toBeLessThan(0);
    expect(buoyancyAt(40)).toBeCloseTo(BUOYANCY_DEEP, 5);
  });

  it("monotonically decreases with depth through the band", () => {
    const shallow = buoyancyAt(12);
    const mid = buoyancyAt(22);
    const deep = buoyancyAt(30);
    expect(shallow).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(deep);
  });
});

describe("thrustScaleAt", () => {
  it("softens thrust slightly in free-fall", () => {
    expect(thrustScaleAt(5)).toBeCloseTo(1, 5);
    expect(thrustScaleAt(40)).toBeCloseTo(0.72, 5);
  });
});

describe("residual volume / Boyle clamp", () => {
  it("maps full-lung Boyle volume to RV around 40 m", () => {
    expect(RV_FRACTION).toBeCloseTo(0.2, 5);
    expect(residualVolumeDepthM()).toBeCloseTo(40, 5);
    expect(RV_DEPTH_M).toBeCloseTo(40, 5);
    expect(absolutePressureAta(0)).toBeCloseTo(1, 5);
    expect(absolutePressureAta(10)).toBeCloseTo(2, 5);
  });

  it("floors lung volume ratio at RV (no further compression)", () => {
    expect(lungVolumeRatio(0)).toBeCloseTo(1, 5);
    expect(lungVolumeRatio(10)).toBeCloseTo(0.5, 5);
    expect(lungVolumeRatio(RV_DEPTH_M)).toBeCloseTo(RV_FRACTION, 5);
    expect(lungVolumeRatio(RV_DEPTH_M + 30)).toBeCloseTo(RV_FRACTION, 5);
    expect(lungVolumeRatio(90)).toBe(lungVolumeRatio(RV_DEPTH_M));
  });

  it("stops lung-compression buoyancy loss past RV", () => {
    expect(lungCompressionDepth(RV_DEPTH_M + 25)).toBeCloseTo(RV_DEPTH_M, 5);
    const atRv = buoyancyAt(RV_DEPTH_M);
    const pastRv = buoyancyAt(RV_DEPTH_M + 20);
    const deeper = buoyancyAt(90);
    expect(pastRv).toBeCloseTo(atRv, 5);
    expect(deeper).toBeCloseTo(atRv, 5);
    expect(atRv).toBeCloseTo(BUOYANCY_DEEP, 5);
  });
});
