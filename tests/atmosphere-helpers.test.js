import { describe, expect, it } from "vitest";
import {
  abyssGlowScale,
  audioFilterHz,
  audioVolumeAtDepth,
  causticFade,
  columnGlowTotal,
  depthBands,
  depthFactor,
  fogColorAtDepth,
  fogDensityAtDepth,
  lightFloor,
  midGlowScale,
  midShaftFade,
  placeIdentity,
  shaftFade,
  snowNearOpacity,
  smoothstep,
} from "../src/atmosphere/helpers.js";

describe("depthFactor", () => {
  it("is 0 at surface and rises sub-linearly", () => {
    expect(depthFactor(0)).toBe(0);
    expect(depthFactor(90)).toBeCloseTo(1, 5);
    expect(depthFactor(45)).toBeGreaterThan(0.4);
    expect(depthFactor(45)).toBeLessThan(0.7);
  });
});

describe("depthBands / placeIdentity", () => {
  it("labels 5 / 25 / 50 m as three places", () => {
    expect(placeIdentity(5)).toBe("shallow");
    expect(placeIdentity(25)).toBe("mid");
    expect(placeIdentity(50)).toBe("deep");
  });

  it("gives rising mid/deep weights with depth", () => {
    const a = depthBands(5);
    const b = depthBands(25);
    const c = depthBands(50);
    expect(a.mid).toBeLessThan(b.mid);
    expect(b.deep).toBeLessThan(c.deep);
    expect(a.shallow).toBeGreaterThan(0.2);
    expect(c.shallow).toBe(1);
  });
});

describe("fogColorAtDepth", () => {
  it("shifts from aqua toward indigo across 5→50 m", () => {
    const shallow = fogColorAtDepth(5);
    const mid = fogColorAtDepth(25);
    const deep = fogColorAtDepth(50);
    // green falls as depth story cools; deep is darker overall
    expect(shallow.g).toBeGreaterThan(mid.g);
    expect(mid.g).toBeGreaterThan(deep.g);
    expect(deep.r).toBeLessThan(shallow.r);
    expect(shallow.r + shallow.g + shallow.b).toBeGreaterThan(deep.r + deep.g + deep.b);
    expect(new Set([shallow.hex, mid.hex, deep.hex]).size).toBe(3);
  });
});

describe("fogDensityAtDepth", () => {
  it("thickens into the mid column then eases in abyss", () => {
    const near = fogDensityAtDepth(3);
    const mid = fogDensityAtDepth(30);
    const abyss = fogDensityAtDepth(80);
    expect(mid).toBeGreaterThan(near);
    expect(abyss).toBeLessThan(fogDensityAtDepth(55));
  });
});

describe("shaft / caustic fades", () => {
  it("surface shafts die by ~20 m; mid shafts peak near 22 m", () => {
    expect(shaftFade(2)).toBeGreaterThan(0.8);
    expect(shaftFade(22)).toBeLessThan(0.05);
    expect(midShaftFade(22)).toBeGreaterThan(midShaftFade(5));
    expect(midShaftFade(22)).toBeGreaterThan(midShaftFade(40));
  });

  it("caustics are strong shallow and gone deep", () => {
    expect(causticFade(3)).toBeGreaterThan(0.7);
    expect(causticFade(20)).toBe(0);
  });
});

describe("snow + audio curves", () => {
  it("marine snow opacity densifies mid-dive", () => {
    expect(snowNearOpacity(25)).toBeGreaterThan(snowNearOpacity(5) * 0.5);
    expect(snowNearOpacity(80)).toBeLessThan(snowNearOpacity(25));
  });

  it("audio filter darkens and volume softens with depth", () => {
    expect(audioFilterHz(5)).toBeGreaterThan(audioFilterHz(50));
    expect(audioVolumeAtDepth(5)).toBeGreaterThan(audioVolumeAtDepth(50));
  });
});

describe("smoothstep", () => {
  it("clamps and eases", () => {
    expect(smoothstep(0, 10, -5)).toBe(0);
    expect(smoothstep(0, 10, 15)).toBe(1);
    expect(smoothstep(0, 10, 5)).toBeCloseTo(0.5, 5);
  });
});

describe("column glow crossfade (~40 m black-hole guard)", () => {
  it("keeps mid+abyss glow above a readable floor at 35–45 m", () => {
    for (const d of [35, 40, 42, 45]) {
      expect(columnGlowTotal(d)).toBeGreaterThan(0.35);
    }
    expect(midGlowScale(40)).toBeGreaterThan(0);
    expect(abyssGlowScale(40)).toBeGreaterThan(0.25);
  });

  it("lightFloor never collapses ambient", () => {
    expect(lightFloor(0.1, 0.28)).toBe(0.28);
    expect(lightFloor(0.5, 0.28)).toBe(0.5);
  });
});
