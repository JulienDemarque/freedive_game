import { describe, expect, it } from "vitest";
import {
  FLORA_BUDGET,
  bladeTris,
  estimateForestTris,
  floraWithinBudget,
  stipeTris,
} from "../src/atmosphere/flora-math.js";

describe("flora phone budget", () => {
  it("caps plants and blade length segments for mobile", () => {
    expect(FLORA_BUDGET.maxPlants).toBeLessThanOrEqual(36);
    expect(FLORA_BUDGET.maxBladeLengthSegs).toBeLessThanOrEqual(5);
    expect(FLORA_BUDGET.maxTotalTris).toBeLessThanOrEqual(12_000);
  });

  it("counts diamond-blade tris as lengthSegs×8", () => {
    expect(bladeTris(5)).toBe(40);
    expect(bladeTris(5)).toBeLessThanOrEqual(FLORA_BUDGET.maxBladeTris);
  });

  it("keeps default forest under the scene flora ceiling", () => {
    const tris = estimateForestTris();
    expect(tris).toBeLessThanOrEqual(FLORA_BUDGET.maxTotalTris);
    expect(floraWithinBudget(tris)).toBe(true);
    expect(stipeTris()).toBeLessThanOrEqual(FLORA_BUDGET.maxStipeTris);
  });

  it("rejects an overbuilt forest estimate", () => {
    const fat = estimateForestTris({
      tallCount: 80,
      tuftCount: 40,
      segsPerTall: 6,
      bladesPerSeg: 4,
      bladesPerTuft: 8,
      lengthSegs: 12,
    });
    expect(floraWithinBudget(fat)).toBe(false);
  });
});
