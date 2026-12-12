import { describe, expect, it } from "vitest";
import {
  OPTICS,
  absorptionTransmittance,
  abyssGlowScale,
  audioFilterHz,
  audioVolumeAtDepth,
  causticFade,
  columnGlowTotal,
  depthBands,
  depthFactor,
  exposureAtDepth,
  fogColorAtDepth,
  fogDensityAtDepth,
  hemiColorAtDepth,
  lightFloor,
  midCausticFade,
  midGlowScale,
  midShaftFade,
  placeIdentity,
  shaftFade,
  shaftTintAtDepth,
  snellWaveTilt,
  snellWindowOpacity,
  snellWindowRadius,
  snowNearOpacity,
  spectralMul,
  sunIntensityAtDepth,
  smoothstep,
  transmission,
} from "../src/atmosphere/helpers.js";
import {
  FRESNEL_F0,
  GERSTNER_WAVES,
  WATER_IOR,
  criticalCos,
  envMapBudgets,
  fresnelWaterExact,
  gerstnerSteepnessSum,
} from "../src/atmosphere/water-surface-math.js";
import {
  detectQualityTier,
  qualityBudgets,
  qualityRelativeCost,
} from "../src/atmosphere/quality.js";

describe("depthFactor", () => {
  it("is 0 at surface and rises sub-linearly", () => {
    expect(depthFactor(0)).toBe(0);
    expect(depthFactor(150)).toBeCloseTo(1, 5);
    expect(depthFactor(75)).toBeGreaterThan(0.4);
    expect(depthFactor(75)).toBeLessThan(0.7);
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

describe("spectral Kd grade", () => {
  it("exposes Jerlov IA-ish Kd constants", () => {
    expect(OPTICS.KD_R).toBeCloseTo(0.28, 5);
    expect(OPTICS.KD_G).toBeCloseTo(0.045, 5);
    expect(OPTICS.KD_B).toBeCloseTo(0.018, 5);
  });

  it("exposes Ultra-Water clear absorption + kills red faster than blue", () => {
    expect(OPTICS.ABSORB_R).toBeGreaterThan(OPTICS.ABSORB_G);
    expect(OPTICS.ABSORB_G).toBeGreaterThan(OPTICS.ABSORB_B);
    const a = absorptionTransmittance(10);
    expect(a.tR).toBeLessThan(a.tB);
    expect(a.tB).toBeGreaterThan(0.5);
  });

  it("kills red monotonically and faster than blue", () => {
    const a = spectralMul(5);
    const b = spectralMul(25);
    const c = spectralMul(50);
    expect(a.mulR).toBeGreaterThan(b.mulR);
    expect(b.mulR).toBeGreaterThan(c.mulR);
    expect(a.mulR).toBeLessThan(a.mulB);
    expect(b.mulR).toBeLessThan(0.01);
    expect(transmission(OPTICS.KD_R, 5)).toBeCloseTo(Math.exp(-0.28 * 5), 5);
  });
});

describe("fogColorAtDepth", () => {
  it("shifts cool aqua → cobalt → near-black across 5→25→50 m", () => {
    const shallow = fogColorAtDepth(5);
    const mid = fogColorAtDepth(25);
    const deep = fogColorAtDepth(50);
    expect(shallow.g).toBeGreaterThan(mid.g);
    expect(mid.g).toBeGreaterThan(deep.g);
    expect(deep.r).toBeLessThan(shallow.r);
    expect(shallow.r + shallow.g + shallow.b).toBeGreaterThan(deep.r + deep.g + deep.b);
    expect(new Set([shallow.hex, mid.hex, deep.hex]).size).toBe(3);
    // Red death: shallow already cooler; deep almost no red
    expect(shallow.r).toBeLessThan(shallow.b);
    expect(deep.r).toBeLessThan(12);
    // Not purple: blue channel leads deep
    expect(deep.b).toBeGreaterThanOrEqual(deep.r);
    expect(deep.b).toBeGreaterThanOrEqual(deep.g);
  });

  it("turbidity greens the mid grade slightly", () => {
    const clear = fogColorAtDepth(20, 0);
    const murky = fogColorAtDepth(20, 1);
    expect(murky.g).toBeGreaterThanOrEqual(clear.g);
  });
});

describe("fogDensityAtDepth", () => {
  it("matches shallow/mid/deep bands and does not open the abyss", () => {
    const near = fogDensityAtDepth(5);
    const mid = fogDensityAtDepth(25);
    const deep = fogDensityAtDepth(50);
    const abyss = fogDensityAtDepth(80);
    expect(near).toBeGreaterThanOrEqual(0.009);
    expect(near).toBeLessThanOrEqual(0.015);
    expect(mid).toBeGreaterThanOrEqual(0.016);
    expect(mid).toBeLessThanOrEqual(0.03);
    expect(deep).toBeGreaterThanOrEqual(0.024);
    expect(deep).toBeLessThanOrEqual(0.04);
    expect(mid).toBeGreaterThan(near);
    expect(deep).toBeGreaterThan(mid);
    // Abyss must not clear vs deep mid-column
    expect(abyss).toBeGreaterThanOrEqual(deep * 0.95);
  });

  it("raises density with turbidity", () => {
    expect(fogDensityAtDepth(25, 1)).toBeGreaterThan(fogDensityAtDepth(25, 0));
  });

  it("keeps luminance steps small across 1 m samples (no band cliffs)", () => {
    let prev = fogColorAtDepth(0);
    for (let z = 1; z <= 60; z += 1) {
      const cur = fogColorAtDepth(z);
      const dL =
        Math.abs(cur.r - prev.r) + Math.abs(cur.g - prev.g) + Math.abs(cur.b - prev.b);
      expect(dL).toBeLessThanOrEqual(32);
      prev = cur;
    }
  });
});

describe("snellWaveTilt / hemiColorAtDepth", () => {
  it("damps nadir tilt vs 30° / 60° oblique look-ups", () => {
    const up = snellWaveTilt(5, 0);
    const t30 = snellWaveTilt(5, 30);
    const t60 = snellWaveTilt(15, 60);
    expect(up).toBeLessThan(t30);
    expect(t30).toBeLessThanOrEqual(t60 + 0.05);
    expect(up).toBeGreaterThan(0.2);
    expect(t30).toBeGreaterThan(0.3);
  });

  it("grades hemi color smoothly (no discrete swaps)", () => {
    const a = hemiColorAtDepth(5);
    const b = hemiColorAtDepth(20);
    const c = hemiColorAtDepth(40);
    expect(a.g).toBeGreaterThan(b.g);
    expect(b.g).toBeGreaterThan(c.g);
    expect(new Set([a.hex, b.hex, c.hex]).size).toBe(3);
  });
});

describe("shaft / caustic fades", () => {
  it("surface shafts die by twilight; mid shafts still present near 15–22 m", () => {
    expect(shaftFade(2)).toBeGreaterThan(0.7);
    expect(shaftFade(22)).toBeLessThan(0.08);
    expect(midShaftFade(18)).toBeGreaterThan(midShaftFade(5));
    expect(midShaftFade(18)).toBeGreaterThan(midShaftFade(40));
    expect(midShaftFade(15)).toBeGreaterThan(0.2);
    expect(midShaftFade(18)).toBeLessThanOrEqual(0.45);
  });

  it("caustics residual to ~25 m, gone deep", () => {
    expect(causticFade(3)).toBeGreaterThan(0.7);
    expect(causticFade(20)).toBeGreaterThan(0.1);
    expect(causticFade(25)).toBeGreaterThan(0.05);
    expect(causticFade(30)).toBe(0);
    expect(midCausticFade(15)).toBeLessThanOrEqual(0.35);
  });

  it("tints shafts blue with depth", () => {
    const shallow = shaftTintAtDepth(3);
    const mid = shaftTintAtDepth(22);
    expect(mid.r).toBeLessThan(shallow.r);
    expect(mid.b).toBeGreaterThanOrEqual(mid.r);
  });
});

describe("lights / snell / exposure", () => {
  it("collapses sun with depth and floors exposure near 0.5", () => {
    expect(sunIntensityAtDepth(5)).toBeGreaterThan(sunIntensityAtDepth(25));
    expect(sunIntensityAtDepth(25)).toBeGreaterThan(sunIntensityAtDepth(50));
    expect(exposureAtDepth(5)).toBeGreaterThan(1);
    expect(exposureAtDepth(50)).toBeLessThan(0.75);
    expect(exposureAtDepth(80)).toBeGreaterThanOrEqual(0.5);
  });

  it("Snell window dims with depth; radius grows with depth", () => {
    expect(snellWindowOpacity(3)).toBeGreaterThan(snellWindowOpacity(25));
    expect(snellWindowOpacity(50)).toBeLessThan(0.05);
    expect(snellWindowRadius(10)).toBeGreaterThan(snellWindowRadius(2));
  });
});

describe("phone-safe water surface (Gerstner / Snell constants)", () => {
  it("keeps 4–8 Gerstner waves with steepness budget ≤ 1", () => {
    expect(GERSTNER_WAVES.length).toBeGreaterThanOrEqual(4);
    expect(GERSTNER_WAVES.length).toBeLessThanOrEqual(8);
    expect(gerstnerSteepnessSum()).toBeLessThanOrEqual(1);
  });

  it("uses water IOR 1.333 and Schlick F0≈0.02", () => {
    expect(WATER_IOR).toBeCloseTo(1.333, 3);
    expect(FRESNEL_F0).toBeCloseTo(0.02, 5);
  });

  it("etendue boost n² ≈ 1.78 for underside sky disc", () => {
    expect(WATER_IOR * WATER_IOR).toBeCloseTo(1.777, 2);
  });

  it("critical angle ≈ 48.6° (cos ≈ 0.6614) for water→air", () => {
    expect(criticalCos()).toBeCloseTo(0.6614, 3);
    const thetaDeg = (Math.acos(criticalCos()) * 180) / Math.PI;
    expect(thetaDeg).toBeCloseTo(48.6, 0);
  });

  it("exact Fresnel is ~F0 at normal, 1 past critical (TIR)", () => {
    expect(fresnelWaterExact(1)).toBeCloseTo(FRESNEL_F0, 2);
    expect(fresnelWaterExact(criticalCos() + 0.05)).toBeLessThan(0.5);
    expect(fresnelWaterExact(criticalCos() - 0.05)).toBe(1);
    expect(fresnelWaterExact(0)).toBe(1);
  });
});

describe("quality tier budgets (Ultra-Water-inspired phone profile)", () => {
  it("honors ?quality= and ?mobile / ?desktop flags", () => {
    expect(detectQualityTier({ search: "?quality=low" })).toBe("low");
    expect(detectQualityTier({ search: "?quality=medium" })).toBe("medium");
    expect(detectQualityTier({ search: "?desktop" })).toBe("high");
    expect(detectQualityTier({ search: "?mobile" })).toBe("low");
  });

  it("cuts segments / shafts / snow on low vs high", () => {
    const hi = qualityBudgets("high");
    const lo = qualityBudgets("low");
    expect(lo.surfaceSegments).toBeLessThan(hi.surfaceSegments);
    expect(lo.shallowShafts).toBeLessThan(hi.shallowShafts);
    expect(lo.snowNear).toBeLessThan(hi.snowNear);
    expect(lo.glitter).toBe(false);
    expect(hi.glitter).toBe(true);
    expect(lo.pixelRatioCap).toBeLessThanOrEqual(hi.pixelRatioCap);
  });

  it("reports lower relative cost on low tier", () => {
    expect(qualityRelativeCost("low")).toBeLessThan(qualityRelativeCost("high"));
    expect(qualityRelativeCost("medium")).toBeLessThan(qualityRelativeCost("high"));
  });

  it("keeps low-tier Gerstner count within phone-safe 3–6", () => {
    expect(qualityBudgets("low").gerstnerWaves).toBeGreaterThanOrEqual(3);
    expect(qualityBudgets("low").gerstnerWaves).toBeLessThanOrEqual(6);
  });

  it("throttles underwater env cubemap on low vs high", () => {
    const hi = envMapBudgets("high");
    const lo = envMapBudgets("low");
    expect(lo.size).toBeLessThan(hi.size);
    expect(lo.intervalSec).toBeGreaterThan(hi.intervalSec);
    expect(qualityBudgets("low").envMapSize).toBe(lo.size);
    expect(qualityBudgets("high").envMapIntervalSec).toBe(hi.intervalSec);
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
      expect(columnGlowTotal(d)).toBeGreaterThan(0.28);
    }
    expect(midGlowScale(40)).toBeGreaterThan(0);
    expect(abyssGlowScale(40)).toBeGreaterThan(0.2);
  });

  it("lightFloor never collapses ambient", () => {
    expect(lightFloor(0.1, 0.28)).toBe(0.28);
    expect(lightFloor(0.5, 0.28)).toBe(0.5);
  });
});
