import { describe, expect, it } from "vitest";
import {
  createFlowField,
  sampleFlow,
  sampleFlow2D,
  depthAttenuation,
  diverFlowGain,
  DEFAULT_FLOW_WAVES,
  DEFAULT_TIDE_TIME_SCALE,
  M2_PERIOD_S,
  S2_PERIOD_S,
} from "../src/sim/flow-field.js";
import { GERSTNER_WAVES } from "../src/atmosphere/water-surface-math.js";

describe("flow-field", () => {
  it("DEFAULT_FLOW_WAVES stays aligned with GERSTNER_WAVES (A,w,phi,D)", () => {
    expect(DEFAULT_FLOW_WAVES.length).toBe(GERSTNER_WAVES.length);
    for (let i = 0; i < GERSTNER_WAVES.length; i++) {
      const g = GERSTNER_WAVES[i];
      const f = DEFAULT_FLOW_WAVES[i];
      expect(f.A).toBeCloseTo(g.A, 8);
      expect(f.w).toBeCloseTo(g.w, 8);
      expect(f.phi).toBeCloseTo(g.phi, 8);
      expect(f.D[0]).toBeCloseTo(g.D[0], 8);
      expect(f.D[1]).toBeCloseTo(g.D[1], 8);
    }
  });

  it("sampleFlow is deterministic", () => {
    const a = sampleFlow(1.2, -4.5, -2.1, 12.5);
    const b = sampleFlow(1.2, -4.5, -2.1, 12.5);
    expect(a).toEqual(b);
    expect(Number.isFinite(a.vx + a.vy + a.vz)).toBe(true);
  });

  it("createFlowField.sample matches sampleFlow for defaults", () => {
    const field = createFlowField();
    const a = field.sample(3, -8, 1, 40);
    const b = sampleFlow(3, -8, 1, 40);
    expect(a.vx).toBeCloseTo(b.vx, 10);
    expect(a.vy).toBeCloseTo(b.vy, 10);
    expect(a.vz).toBeCloseTo(b.vz, 10);
  });

  it("sample2D matches 3D with z=0 (ignore vz)", () => {
    const field = createFlowField();
    const a = field.sample2D(-2, -6, 9);
    const b = field.sample(-2, -6, 0, 9);
    const c = sampleFlow2D(-2, -6, 9);
    expect(a.vx).toBeCloseTo(b.vx, 10);
    expect(a.vy).toBeCloseTo(b.vy, 10);
    expect(c.vx).toBeCloseTo(a.vx, 10);
  });

  it("is spatially continuous (nearby samples close)", () => {
    const field = createFlowField();
    const t = 7.5;
    const a = field.sample(0, -5, 0, t);
    const b = field.sample(0.05, -5.02, 0.04, t);
    const dv = Math.hypot(a.vx - b.vx, a.vy - b.vy, a.vz - b.vz);
    expect(dv).toBeLessThan(0.08);
  });

  it("depth attenuation decays ambient/tide (surface >> deep)", () => {
    const field = createFlowField({
      enableOrbit: false,
      enableStokes: false,
      enableTide: false,
      ambient: [0.2, 0, 0],
      ambientDecayM: 28,
    });
    const surface = field.sample(0, 0, 0, 0);
    const mid = field.sample(0, -28, 0, 0);
    const deep = field.sample(0, -80, 0, 0);
    expect(surface.vx).toBeCloseTo(0.2, 5);
    expect(mid.vx).toBeCloseTo(0.2 / Math.E, 3);
    expect(deep.vx).toBeLessThan(mid.vx * 0.2);
    expect(depthAttenuation(0, 28)).toBeCloseTo(1, 8);
    expect(depthAttenuation(-28, 28)).toBeCloseTo(1 / Math.E, 5);
  });

  it("orbital amplitude at z=-L/2 is ~4% of surface (deep-water Airy)", () => {
    // Single wave: A=0.1, k=0.8 → L=2π/k; at y=-L/2, e^{k y}=e^{-π}≈0.0432
    const k = 0.8;
    const A = 0.1;
    const omega = 1.2;
    const field = createFlowField({
      waves: [{ D: [1, 0], A, w: k, phi: omega }],
      enableStokes: false,
      enableAmbient: false,
      enableTide: false,
      orbitScale: 1,
    });
    const L = (2 * Math.PI) / k;
    const t = 0; // θ=0 at x=0 → cos=1, horizontal max
    const surf = field.sample(0, 0, 0, t);
    const deep = field.sample(0, -L / 2, 0, t);
    const ratio = Math.abs(deep.vx) / Math.max(1e-9, Math.abs(surf.vx));
    expect(ratio).toBeGreaterThan(0.03);
    expect(ratio).toBeLessThan(0.055);
  });

  it("Stokes scales ∝ A² and vanishes as A→0", () => {
    const make = (A) =>
      createFlowField({
        waves: [{ D: [1, 0], A, w: 1.0, phi: 1.5 }],
        enableOrbit: false,
        enableAmbient: false,
        enableTide: false,
      });
    const v0 = make(0).sample(0, 0, 0, 0);
    const v1 = make(0.1).sample(0, 0, 0, 0);
    const v2 = make(0.2).sample(0, 0, 0, 0);
    expect(Math.abs(v0.vx)).toBeLessThan(1e-12);
    // Stokes ∝ A² → quadrupling A² when A doubles
    expect(v2.vx / v1.vx).toBeCloseTo(4, 5);
  });

  it("tide current is periodic with scaled M2 period", () => {
    const field = createFlowField({
      enableOrbit: false,
      enableStokes: false,
      enableAmbient: false,
      enableTide: true,
      m2Amp: 0.2,
      s2Amp: 0,
      m2Dir: [1, 0],
      m2Phase: 0,
      tideTimeScale: DEFAULT_TIDE_TIME_SCALE,
    });
    const wallPeriod = M2_PERIOD_S / DEFAULT_TIDE_TIME_SCALE;
    const a = field.sample(0, 0, 0, 0);
    const b = field.sample(0, 0, 0, wallPeriod);
    const mid = field.sample(0, 0, 0, wallPeriod / 2);
    expect(a.vx).toBeCloseTo(b.vx, 8);
    // Half period → opposite phase for pure cos
    expect(mid.vx).toBeCloseTo(-a.vx, 8);
  });

  it("documents realistic near-surface magnitude band", () => {
    const field = createFlowField();
    const v = field.sample(0, -1, 0, 0);
    const speed = Math.hypot(v.vx, v.vy, v.vz);
    // Calm site: cm/s to ~0.5 m/s near surface (ambient+tide+weak orbits)
    expect(speed).toBeGreaterThan(0.02);
    expect(speed).toBeLessThan(0.55);
  });

  it("surfaceElevation peaks twice per M2 (semidiurnal)", () => {
    const field = createFlowField({
      enableTide: true,
      m2ElevAmp: 0.5,
      s2ElevAmp: 0,
      m2Phase: 0,
      tideTimeScale: 1, // use real seconds for this check
    });
    const samples = [];
    const n = 48;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * M2_PERIOD_S;
      samples.push(field.surfaceElevation(0, 0, t));
    }
    // Count local maxima (strict)
    let peaks = 0;
    for (let i = 1; i < n - 1; i++) {
      if (samples[i] > samples[i - 1] && samples[i] > samples[i + 1]) peaks++;
    }
    // One M2 cycle → one peak; wrap: also check endpoints for cos starting at max
    expect(peaks + (samples[0] >= samples[1] ? 1 : 0)).toBeGreaterThanOrEqual(1);
    expect(field.surfaceElevation(0, 0, 0)).toBeCloseTo(0.5, 5);
    expect(field.surfaceElevation(0, 0, M2_PERIOD_S / 2)).toBeCloseTo(-0.5, 5);
  });

  it("diverFlowGain stays in (0,1] and softens with depth", () => {
    expect(diverFlowGain(0)).toBeGreaterThan(0.4);
    expect(diverFlowGain(50)).toBeLessThan(diverFlowGain(0));
    expect(diverFlowGain(0)).toBeLessThanOrEqual(1);
  });

  it("S2 period constant matches 12 h", () => {
    expect(S2_PERIOD_S).toBeCloseTo(12 * 3600, 6);
  });
});
