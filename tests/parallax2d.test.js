import { describe, expect, it } from "vitest";
import { PARALLAX, parallaxShift } from "../src/2d/world.js";
import {
  createJuice2d,
  addCrestJuice,
  updateJuice2d,
  shakeOffset,
} from "../src/2d/juice.js";

describe("parallaxShift", () => {
  it("far layers shift more toward camera (move less on screen)", () => {
    const far = parallaxShift(10, -20, PARALLAX.far);
    const mid = parallaxShift(10, -20, PARALLAX.mid);
    // factor smaller → (1-factor) larger → bigger world-space compensate
    expect(Math.abs(far.dx)).toBeGreaterThan(Math.abs(mid.dx));
  });

  it("gameplay factor 1 yields zero shift", () => {
    const g = parallaxShift(5, -8, { x: 1, y: 1 });
    expect(g.dx).toBeCloseTo(0);
    expect(g.dy).toBeCloseTo(0);
  });
});

describe("juice2d", () => {
  it("adds trauma and bubbles on crest, then decays", () => {
    const juice = createJuice2d();
    juice.reduceMotion = false;
    addCrestJuice(juice, 1, { x: 0, y: -5, pitch: 0.4 });
    expect(juice.trauma).toBeGreaterThan(0);
    expect(juice.bubbles.length).toBeGreaterThan(0);
    const before = juice.trauma;
    updateJuice2d(juice, 0.5);
    expect(juice.trauma).toBeLessThan(before);
  });

  it("shake is zero when trauma is zero", () => {
    const juice = createJuice2d();
    juice.trauma = 0;
    const s = shakeOffset(juice, 1);
    expect(s.ox).toBe(0);
    expect(s.oy).toBe(0);
  });

  it("respects reduceMotion", () => {
    const juice = createJuice2d();
    juice.reduceMotion = true;
    addCrestJuice(juice, 1, { x: 0, y: -5, pitch: 0 });
    expect(juice.trauma).toBe(0);
    expect(juice.bubbles.length).toBe(0);
  });
});
