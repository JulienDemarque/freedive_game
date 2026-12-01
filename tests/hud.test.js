import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COACH_BEATS,
  COACH_WINDOW_SEC,
  coachStep,
  failCopyFor,
  pulseKickFeedback,
  updateCoach,
} from "../src/core/hud.js";

function fakeEl(initialClass = "") {
  const classes = new Set(initialClass.split(/\s+/).filter(Boolean));
  return {
    textContent: "",
    dataset: {},
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, force) => {
        const on = force ?? !classes.has(name);
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
    },
    offsetWidth: 1,
  };
}

describe("coachStep", () => {
  it("covers the first 10 seconds with ordered beats", () => {
    expect(coachStep(0)?.id).toBe("thrust");
    expect(coachStep(3)?.id).toBe("thrust");
    expect(coachStep(3.2)?.id).toBe("aim");
    expect(coachStep(6.3)?.id).toBe("aim");
    expect(coachStep(6.4)?.id).toBe("urge");
    expect(coachStep(9.9)?.id).toBe("urge");
    expect(coachStep(COACH_WINDOW_SEC)).toBeNull();
    expect(coachStep(12)).toBeNull();
  });

  it("keeps beats contiguous through the coach window", () => {
    expect(COACH_BEATS.at(-1)?.until).toBe(COACH_WINDOW_SEC);
    for (let t = 0; t < COACH_WINDOW_SEC; t += 0.25) {
      expect(coachStep(t)).not.toBeNull();
    }
  });
});

describe("failCopyFor", () => {
  it("teaches urge when CO₂ spiked", () => {
    const copy = failCopyFor({ co2: 0.8, depth: 12 });
    expect(copy.toLowerCase()).toContain("urge");
  });

  it("teaches free-fall climb when deep", () => {
    const copy = failCopyFor({ co2: 0.2, depth: 28 });
    expect(copy.toLowerCase()).toMatch(/free-fall|climb|deep/);
  });

  it("falls back to breath / surface coaching", () => {
    const copy = failCopyFor({ co2: 0.2, depth: 8 });
    expect(copy.toLowerCase()).toContain("breath");
    expect(copy.toLowerCase()).toMatch(/surface|urge/);
  });
});

describe("updateCoach", () => {
  it("writes beat text and hides after the window", () => {
    const coach = fakeEl("hidden");
    const hud = { coach };

    expect(updateCoach(hud, 1)).toBe(true);
    expect(coach.classList.contains("hidden")).toBe(false);
    expect(coach.textContent).toMatch(/kick/i);
    expect(coach.dataset.beat).toBe("thrust");

    expect(updateCoach(hud, 11)).toBe(false);
    expect(coach.classList.contains("hidden")).toBe(true);
    expect(coach.textContent).toBe("");
  });
});

describe("pulseKickFeedback", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("pulses thrust visuals and vibrates on crest", () => {
    vi.useFakeTimers();
    const thrustZone = fakeEl();
    const kickFlash = fakeEl();
    const body = fakeEl();
    const vibrate = vi.fn();
    const hud = { thrustZone, kickFlash };

    expect(pulseKickFeedback(hud, 0.8, { vibrate, body, setTimeout })).toBe(true);
    expect(thrustZone.classList.contains("kick-pulse")).toBe(true);
    expect(kickFlash.classList.contains("show")).toBe(true);
    expect(body.classList.contains("kick-crest")).toBe(true);
    expect(vibrate).toHaveBeenCalledOnce();
    expect(vibrate.mock.calls[0][0]).toBeGreaterThan(10);

    vi.advanceTimersByTime(140);
    expect(body.classList.contains("kick-crest")).toBe(false);
  });

  it("ignores tiny thrust", () => {
    const vibrate = vi.fn();
    expect(pulseKickFeedback({}, 0.01, { vibrate })).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
  });
});
