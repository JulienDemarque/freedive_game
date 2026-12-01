import { describe, expect, it } from "vitest";
import {
  BURST_SPEED,
  CRUISE_SPEED,
  MAX_SPEED,
  MONOFIN_CREST_LAG,
  PULSE_SPEED_SCALE,
  THRUST_ACTIVE,
  advanceKickPhase,
  crestIndex,
  crestPulseSpeed,
  kickAmplitude,
  kickCadence,
  resolveKickThrust,
  softCapSpeed,
  sustainAccel,
  thrustScale,
  undulationSample,
} from "../src/character/kick-math.js";

describe("kickCadence / advanceKickPhase", () => {
  it("uses glide cadence when thrust is idle", () => {
    expect(kickCadence(0, 0)).toBe(1.6);
    expect(kickCadence(0.05, 5)).toBe(1.6);
  });

  it("raises cadence with thrust and speed when kicking", () => {
    expect(kickCadence(1, 2)).toBeGreaterThan(kickCadence(0, 0));
    expect(kickCadence(1, MAX_SPEED)).toBeGreaterThan(kickCadence(1, 0));
  });

  it("advances phase proportional to dt * cadence", () => {
    const dt = 1 / 60;
    expect(advanceKickPhase(0, 1, 0, dt)).toBeCloseTo(kickCadence(1, 0) * dt, 9);
  });
});

describe("kickAmplitude", () => {
  it("stays small on glide and grows with thrust", () => {
    expect(kickAmplitude(0, 0)).toBeLessThan(0.1);
    expect(kickAmplitude(1, 0)).toBeGreaterThan(kickAmplitude(0.2, 0));
  });
});

describe("crestIndex + speed pulses", () => {
  it("crest index steps once per half-cycle around monofin lag", () => {
    expect(crestIndex(MONOFIN_CREST_LAG + Math.PI)).toBe(crestIndex(MONOFIN_CREST_LAG) + 1);
  });

  it("sustain accel is zero below thrust threshold", () => {
    expect(sustainAccel(THRUST_ACTIVE, 0)).toBe(0);
    expect(sustainAccel(THRUST_ACTIVE + 0.01, 0)).toBeGreaterThan(0);
  });

  it("crest pulse is a short bump, not a jet", () => {
    const pulse = crestPulseSpeed(1, 0);
    expect(pulse).toBeGreaterThan(0);
    expect(pulse).toBeGreaterThan(PULSE_SPEED_SCALE * 0.5);
    expect(pulse).toBeLessThan(0.55);
  });

  it("freefall softens both sustain and pulse", () => {
    expect(thrustScale(1)).toBeLessThan(thrustScale(0));
    expect(sustainAccel(1, 1)).toBeLessThan(sustainAccel(1, 0));
    expect(crestPulseSpeed(1, 1)).toBeLessThan(crestPulseSpeed(1, 0));
  });

  it("resolveKickThrust fires once per new crest then sustains only", () => {
    const phase = MONOFIN_CREST_LAG + Math.PI * 0.5;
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
    expect(pulses).toBeGreaterThanOrEqual(4);
  });
});

describe("undulationSample", () => {
  it("lags monofin behind hips (traveling wave)", () => {
    const phase = 0.4;
    const amp = 1;
    const s = undulationSample(phase, amp);
    expect(s.chestX).not.toBe(s.hipsX);
    expect(s.hipsX).not.toBe(s.legsX);
    expect(s.legsX).not.toBe(s.monofinX);
    expect(s.monofinX).toBeCloseTo(Math.sin(phase - MONOFIN_CREST_LAG) * amp * 1.25, 9);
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
    expect(speed).toBeLessThan(6);
    expect(CRUISE_SPEED).toBeCloseTo(1.2, 5);
    expect(MAX_SPEED).toBeCloseTo(2.2, 5);
    expect(BURST_SPEED).toBeLessThanOrEqual(MAX_SPEED);
  });
});
