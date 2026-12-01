import { describe, expect, it } from "vitest";
import {
  BURST_SPEED,
  CHEST_LAG,
  CRUISE_SPEED,
  CREST_DOWNBEAT_WEIGHT,
  CREST_UPBEAT_WEIGHT,
  HIPS_LAG,
  LAMBDA_BL,
  LEGS_LAG,
  MAX_SPEED,
  MONOFIN_CREST_LAG,
  PULSE_SPEED_SCALE,
  TIP_LAG,
  THRUST_ACTIVE,
  UNDULATION,
  advanceKickPhase,
  crestIndex,
  crestPulseSpeed,
  crestPulseWeight,
  kickAmplitude,
  kickCadence,
  lagFromStation,
  resolveKickThrust,
  softCapSpeed,
  sustainAccel,
  thrustScale,
  undulationSample,
} from "../src/character/kick-math.js";

/** Full-cycle Hz from phase rate (rad/s). */
function cadenceHz(thrust, speed) {
  return kickCadence(thrust, speed) / (Math.PI * 2);
}

describe("kickCadence / advanceKickPhase", () => {
  it("uses glide cadence when thrust is idle", () => {
    expect(kickCadence(0, 0)).toBe(1.6);
    expect(kickCadence(0.05, 5)).toBe(1.6);
    expect(cadenceHz(0, 0)).toBeGreaterThanOrEqual(0.2);
    expect(cadenceHz(0, 0)).toBeLessThanOrEqual(0.35);
  });

  it("bands cruise kick to freedive Hz and soft-caps burst", () => {
    expect(cadenceHz(1, CRUISE_SPEED)).toBeGreaterThanOrEqual(0.85);
    expect(cadenceHz(1, CRUISE_SPEED)).toBeLessThanOrEqual(1.25);
    expect(cadenceHz(1, CRUISE_SPEED)).toBeCloseTo(1.06, 1);
    expect(cadenceHz(1, BURST_SPEED)).toBeLessThanOrEqual(1.45);
    expect(kickCadence(1, MAX_SPEED)).toBeGreaterThan(kickCadence(0, 0));
    expect(kickCadence(1, BURST_SPEED)).toBeGreaterThan(kickCadence(1, 0));
  });

  it("advances phase proportional to dt * cadence", () => {
    const dt = 1 / 60;
    expect(advanceKickPhase(0, 1, 0, dt)).toBeCloseTo(kickCadence(1, 0) * dt, 9);
  });
});

describe("kickAmplitude", () => {
  it("stays small on glide", () => {
    expect(kickAmplitude(0, 0)).toBeGreaterThanOrEqual(0.04);
    expect(kickAmplitude(0, 0)).toBeLessThanOrEqual(0.08);
    expect(kickAmplitude(0.05, CRUISE_SPEED)).toBeLessThanOrEqual(0.08);
  });

  it("soft-caps vs thrust and compacts at higher speed", () => {
    expect(kickAmplitude(1, 0)).toBeGreaterThan(kickAmplitude(0.2, 0));
    expect(kickAmplitude(1, 0)).toBeLessThanOrEqual(0.48);
    expect(kickAmplitude(1, 0)).toBeLessThan(0.22 + 0.55); // old linear was ~0.77
    expect(kickAmplitude(1, BURST_SPEED)).toBeLessThan(kickAmplitude(1, 0));
    expect(kickAmplitude(0.5, CRUISE_SPEED)).toBeGreaterThanOrEqual(0.28);
    expect(kickAmplitude(0.5, CRUISE_SPEED)).toBeLessThanOrEqual(0.42);
  });
});

describe("crestIndex + speed pulses", () => {
  it("crest index steps once per half-cycle around tip lag", () => {
    expect(crestIndex(TIP_LAG + Math.PI)).toBe(crestIndex(TIP_LAG) + 1);
  });

  it("weights downbeat stronger than upbeat", () => {
    expect(CREST_DOWNBEAT_WEIGHT).toBeGreaterThan(CREST_UPBEAT_WEIGHT);
    expect(CREST_DOWNBEAT_WEIGHT + CREST_UPBEAT_WEIGHT).toBeCloseTo(1, 9);
    expect(crestPulseWeight(0)).toBe(CREST_DOWNBEAT_WEIGHT);
    expect(crestPulseWeight(1)).toBe(CREST_UPBEAT_WEIGHT);
    const down = crestPulseSpeed(1, 0, 0);
    const up = crestPulseSpeed(1, 0, 1);
    expect(down).toBeGreaterThan(up);
    expect(down / up).toBeCloseTo(CREST_DOWNBEAT_WEIGHT / CREST_UPBEAT_WEIGHT, 9);
  });

  it("aligns even crests with tip ventral extremum", () => {
    // crestIndex becomes 0 just after phase crosses TIP_LAG − π/2 (sin → −1)
    const ventralPhase = TIP_LAG - Math.PI * 0.5 + 1e-6;
    expect(crestIndex(ventralPhase)).toBe(0);
    expect(Math.sin(ventralPhase - TIP_LAG)).toBeCloseTo(-1, 5);
  });

  it("sustain accel is zero below thrust threshold", () => {
    expect(sustainAccel(THRUST_ACTIVE, 0)).toBe(0);
    expect(sustainAccel(THRUST_ACTIVE + 0.01, 0)).toBeGreaterThan(0);
  });

  it("crest pulse is a short bump, not a jet", () => {
    const pulse = crestPulseSpeed(1, 0, 0);
    expect(pulse).toBeGreaterThan(0);
    expect(pulse).toBeGreaterThan(PULSE_SPEED_SCALE * 0.5);
    expect(pulse).toBeLessThan(0.55);
    expect(pulse).toBeGreaterThanOrEqual(0.12);
    expect(pulse).toBeLessThanOrEqual(0.35);
  });

  it("freefall softens both sustain and pulse", () => {
    expect(thrustScale(1)).toBeLessThan(thrustScale(0));
    expect(sustainAccel(1, 1)).toBeLessThan(sustainAccel(1, 0));
    expect(crestPulseSpeed(1, 1, 0)).toBeLessThan(crestPulseSpeed(1, 0, 0));
  });

  it("resolveKickThrust fires once per new crest then sustains only", () => {
    const phase = TIP_LAG + Math.PI * 0.5;
    const first = resolveKickThrust(phase, -1, 1, 0);
    expect(first.fired).toBe(true);
    expect(first.pulse).toBeGreaterThan(0);
    expect(first.sustain).toBeGreaterThan(0);

    const second = resolveKickThrust(phase, first.lastKickCrest, 1, 0);
    expect(second.fired).toBe(false);
    expect(second.pulse).toBe(0);
    expect(second.sustain).toBeGreaterThan(0);
    expect(second.lastKickCrest).toBe(first.lastKickCrest);
  });

  it("releasing thrust resets crest tracking", () => {
    const r = resolveKickThrust(10, 3, 0, 0);
    expect(r).toEqual({ sustain: 0, pulse: 0, lastKickCrest: -1, fired: false });
  });

  it("multiple phase advances produce multiple pulses", () => {
    let phase = 0;
    let last = -1;
    let pulses = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 180; i++) {
      phase = advanceKickPhase(phase, 1, 1.2, dt);
      const r = resolveKickThrust(phase, last, 1, 0);
      last = r.lastKickCrest;
      if (r.fired) pulses += 1;
    }
    // ~1 Hz full cycle × 3 s × 2 crests/cycle ≈ 6; allow band
    expect(pulses).toBeGreaterThanOrEqual(4);
    expect(pulses).toBeLessThanOrEqual(10);
  });
});

describe("undulationSample (λ ≈ 0.5 BL)", () => {
  it("spaces lags from the λ station table", () => {
    expect(LAMBDA_BL).toBeCloseTo(0.5, 9);
    expect(LAMBDA_BL).toBeGreaterThanOrEqual(0.45);
    expect(LAMBDA_BL).toBeLessThanOrEqual(0.55);
    expect(CHEST_LAG).toBe(0);
    expect(HIPS_LAG).toBeCloseTo(Math.PI, 5);
    expect(HIPS_LAG).toBeCloseTo(lagFromStation(0.35), 9);
    expect(LEGS_LAG).toBeCloseTo(1.8 * Math.PI, 5);
    expect(MONOFIN_CREST_LAG).toBeCloseTo(2.8 * Math.PI, 5);
    expect(TIP_LAG).toBeCloseTo(3.6 * Math.PI, 5);
    // Monotone caudal lags (drop HIPS+π helper)
    expect(CHEST_LAG).toBeLessThan(HIPS_LAG);
    expect(HIPS_LAG).toBeLessThan(LEGS_LAG);
    expect(LEGS_LAG).toBeLessThan(MONOFIN_CREST_LAG);
    expect(MONOFIN_CREST_LAG).toBeLessThan(TIP_LAG);
  });

  it("keeps chest→hips near anti-phase for the S-curve", () => {
    const chestToHips = HIPS_LAG - CHEST_LAG;
    expect(chestToHips).toBeGreaterThanOrEqual(2.8);
    expect(chestToHips).toBeLessThanOrEqual(3.5);
    expect(chestToHips).toBeCloseTo(Math.PI, 5);
    // Pocket→tip blade flex ≈ 0.8π from spatial map (not the old +0.35)
    const tipFlex = TIP_LAG - MONOFIN_CREST_LAG;
    expect(tipFlex).toBeCloseTo(0.8 * Math.PI, 5);
    expect(tipFlex).toBeGreaterThan(2.0);
    expect(tipFlex).toBeLessThan(3.0);
  });

  it("grows amp into distal tip with tibia-colinear pocket", () => {
    expect(UNDULATION.chestX).toBeLessThan(UNDULATION.hipsX);
    // Soft knee: wave lives in hips→fin; legs quieter so shin→pocket stays readable.
    expect(UNDULATION.legsX).toBeLessThan(UNDULATION.hipsX);
    expect(UNDULATION.tipOsc).toBeGreaterThan(UNDULATION.hipsX);
    // Pocket locked to shin line — no independent monofin pitch
    expect(UNDULATION.monofinX).toBe(0);
    expect(UNDULATION.midOsc).toBeGreaterThanOrEqual(0.3);
    expect(UNDULATION.tipOsc).toBeGreaterThan(UNDULATION.midOsc);
    expect(UNDULATION.tipOsc).toBeGreaterThanOrEqual(0.55);
    // Distal flex total (animated) — static pre-curve adds more on the mesh.
    expect(UNDULATION.tipOsc + UNDULATION.midOsc).toBeGreaterThan(0.9);
    expect(UNDULATION.chestOpen).toBeGreaterThan(0.04);
    expect(UNDULATION.shoulderShift).toBeGreaterThan(0.03);
    expect(UNDULATION.armCounter).toBeGreaterThanOrEqual(0.85);
    expect(UNDULATION.armZBase).toBeLessThanOrEqual(0.006);
    expect(UNDULATION.armZOsc).toBeLessThanOrEqual(0.006);
  });

  it("lags stations as a traveling wave (sample)", () => {
    const phase = 0.4;
    const amp = 1;
    const s = undulationSample(phase, amp);
    expect(s.chestX).not.toBe(s.hipsX);
    expect(s.hipsX).not.toBe(s.legsX);
    expect(s.monofinX).toBeCloseTo(Math.sin(phase - MONOFIN_CREST_LAG) * amp * UNDULATION.monofinX, 9);
    expect(s.midX).toBeCloseTo(
      Math.sin(phase - TIP_LAG + 0.28) * amp * UNDULATION.midOsc,
      9
    );
    expect(s.tipX).toBeCloseTo(
      Math.sin(phase - TIP_LAG) * amp * UNDULATION.tipOsc + UNDULATION.tipBase,
      9
    );
    expect(UNDULATION.tipBase).toBeGreaterThanOrEqual(0.05);
    // Chest vs hips opposite sign at hip crest (S, not V-hinge)
    const hipCrest = HIPS_LAG + Math.PI * 0.5;
    const atHip = undulationSample(hipCrest, 1);
    expect(Math.sign(atHip.chestX)).not.toBe(Math.sign(atHip.hipsX));
  });

  it("anchors fingertips: arms counter chest while shoulders orbit", () => {
    const amp = 1;
    const chestCrest = CHEST_LAG + Math.PI * 0.5;
    const s = undulationSample(chestCrest, amp);
    expect(s.chestX).toBeGreaterThan(0);
    expect(s.chestOpen).toBeGreaterThan(0);
    // Counter chest so hands stay on swim axis (dominant term)
    expect(s.armX).toBeLessThan(0);
    expect(s.armX).toBeCloseTo(
      -s.chestX * UNDULATION.armCounter + s.shoulderShift * UNDULATION.armFromShoulder,
      9
    );
    // Shoulder orbit is non-zero across the cycle (not frozen to swim axis)
    let maxShift = 0;
    for (let i = 0; i < 16; i++) {
      const p = (i / 16) * Math.PI * 2;
      maxShift = Math.max(maxShift, Math.abs(undulationSample(p, 1).shoulderShift));
    }
    expect(maxShift).toBeGreaterThan(0.03);
  });
});

describe("softCapSpeed (game-tuning.md: cruise 1.2 / MAX 2.2)", () => {
  it("passes through speeds at or below cruise", () => {
    expect(softCapSpeed(0)).toBe(0);
    expect(softCapSpeed(1)).toBe(1);
    expect(softCapSpeed(CRUISE_SPEED)).toBe(CRUISE_SPEED);
  });

  it("softens above cruise and never reaches absurd 6 m/s", () => {
    const aBitOver = softCapSpeed(CRUISE_SPEED + 0.5);
    expect(aBitOver).toBeGreaterThan(CRUISE_SPEED);
    expect(aBitOver).toBeLessThan(CRUISE_SPEED + 0.5);
    expect(softCapSpeed(6)).toBeLessThanOrEqual(MAX_SPEED);
    expect(softCapSpeed(12)).toBe(MAX_SPEED);
  });

  it("simulated full thrust stays near cruise with short crest peaks", () => {
    let speed = 0;
    let phase = 0;
    let last = -1;
    const dt = 1 / 60;
    let max = 0;
    for (let i = 0; i < 300; i++) {
      phase = advanceKickPhase(phase, 1, speed, dt);
      const r = resolveKickThrust(phase, last, 1, 0);
      last = r.lastKickCrest;
      speed += r.sustain * dt;
      if (r.fired) speed += r.pulse;
      speed *= Math.max(0, 1 - 1.25 * (1 + speed * 0.08) * dt);
      speed = softCapSpeed(speed);
      max = Math.max(max, speed);
    }
    expect(max).toBeGreaterThanOrEqual(1.0);
    expect(max).toBeLessThanOrEqual(MAX_SPEED + 0.05);
    // Near cruise (1.1–1.3 target); simplified drag lands a bit above with crest bumps
    expect(speed).toBeGreaterThanOrEqual(1.0);
    expect(speed).toBeLessThanOrEqual(1.6);
    expect(speed).toBeLessThan((CRUISE_SPEED + MAX_SPEED) / 2);
    expect(speed).toBeLessThan(6);
    expect(CRUISE_SPEED).toBeCloseTo(1.2, 5);
    expect(MAX_SPEED).toBeCloseTo(2.2, 5);
    expect(BURST_SPEED).toBeLessThanOrEqual(MAX_SPEED);
  });
});
