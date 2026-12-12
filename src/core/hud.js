import { clamp } from "./math.js";

/** First-dive coach beats — teach controls without a docs wall. */
export const COACH_BEATS = [
  { id: "thrust", until: 3.2, text: "Hold right pad — dolphin kick" },
  { id: "aim", until: 6.4, text: "Left stick aims your dive" },
  { id: "urge", until: 10, text: "Watch Urge · surface before Breath hits zero" },
];

/** Coach window length (seconds). After this, HUD stays quiet. */
export const COACH_WINDOW_SEC = 10;

/**
 * Bind HUD element refs once.
 * @param {Document} doc
 */
export function bindHud(doc = document) {
  return {
    o2Fill: doc.getElementById("o2-fill"),
    co2Fill: doc.getElementById("co2-fill"),
    breathMeter: doc.getElementById("breath-meter"),
    urgeMeter: doc.getElementById("urge-meter"),
    hrPulse: doc.getElementById("hr-pulse"),
    hrBpm: doc.getElementById("hr-bpm"),
    depthEl: doc.getElementById("depth-m"),
    diveTimeEl: doc.getElementById("dive-s"),
    timeReadout: doc.getElementById("time-readout"),
    speedEl: doc.getElementById("speed-ms"),
    speedReadout: doc.getElementById("speed-readout"),
    profilePicker: doc.getElementById("profile-picker"),
    hint: doc.getElementById("hint"),
    fail: doc.getElementById("fail"),
    failDepth: doc.getElementById("fail-depth"),
    failCopy: doc.getElementById("fail-copy"),
    touchHint: doc.getElementById("touch-hint"),
    coach: doc.getElementById("coach"),
    kickFlash: doc.getElementById("kick-flash"),
    controlsEl: doc.getElementById("controls"),
    stickKnob: doc.getElementById("stick-knob"),
    thrustFill: doc.getElementById("thrust-fill"),
    thrustZone: doc.getElementById("thrust-zone"),
    startBtn: doc.getElementById("start-btn"),
    retryBtn: doc.getElementById("retry-btn"),
  };
}

export function setStickVisual(hud, x, y) {
  const max = 32;
  if (hud.stickKnob) {
    hud.stickKnob.style.transform = `translate(${x * max}px, ${y * max}px)`;
  }
}

export function setThrustVisual(hud, t) {
  const clamped = clamp(t, 0, 1);
  if (hud.thrustFill) {
    hud.thrustFill.style.height = `${Math.round(clamped * 100)}%`;
  }
  document.body.classList.toggle("thrusting", clamped > 0.05);
}

/**
 * Pick coach copy for elapsed dive time (0..COACH_WINDOW_SEC).
 * @param {number} diveElapsedSec
 * @returns {{ id: string, text: string } | null}
 */
export function coachStep(diveElapsedSec) {
  if (!(diveElapsedSec >= 0) || diveElapsedSec >= COACH_WINDOW_SEC) return null;
  for (const beat of COACH_BEATS) {
    if (diveElapsedSec < beat.until) {
      return { id: beat.id, text: beat.text };
    }
  }
  return null;
}

/**
 * Fail / blackout teaching copy from physiology at death.
 * @param {{ o2?: number, co2?: number, depth?: number }} state
 */
export function failCopyFor(state = {}) {
  const co2 = clamp(state.co2 ?? 0, 0, 1);
  const depth = Math.max(0, state.depth ?? 0);
  if (co2 >= 0.72) {
    return "Urge spiked and Breath ran out. When Urge climbs, turn up and kick for air.";
  }
  if (depth >= 22) {
    return "Deep free-fall ate your Breath. Aim up earlier and save a few kicks for the climb.";
  }
  return "Breath hit zero before the surface. Glide up when Urge rises — don't wait for blackout.";
}

/**
 * Update the coach chip. Returns whether a coach beat is visible.
 * @param {ReturnType<typeof bindHud>} hud
 * @param {number} diveElapsedSec
 */
export function updateCoach(hud, diveElapsedSec) {
  const step = coachStep(diveElapsedSec);
  if (!hud.coach) return Boolean(step);
  if (!step) {
    hud.coach.classList.add("hidden");
    hud.coach.textContent = "";
    hud.coach.dataset.beat = "";
    return false;
  }
  hud.coach.classList.remove("hidden");
  if (hud.coach.dataset.beat !== step.id) {
    hud.coach.dataset.beat = step.id;
    hud.coach.textContent = step.text;
  }
  return true;
}

/**
 * Apply fail panel copy + max depth.
 * @param {ReturnType<typeof bindHud>} hud
 * @param {{ o2?: number, co2?: number, depth?: number, maxDepth?: number }} state
 */
export function showFail(hud, state) {
  const maxDepth = state.maxDepth ?? state.depth ?? 0;
  if (hud.failDepth) hud.failDepth.textContent = Number(maxDepth).toFixed(1);
  if (hud.failCopy) hud.failCopy.textContent = failCopyFor(state);
  if (hud.fail) hud.fail.classList.remove("hidden");
}

/**
 * Kick crest haptic + visual pulse (phone vibration when allowed).
 * @param {ReturnType<typeof bindHud>} hud
 * @param {number} thrust 0..1
 * @param {{
 *   vibrate?: (pattern: number | number[]) => void,
 *   body?: { classList: { add: Function, remove: Function } },
 *   setTimeout?: typeof setTimeout,
 * } | null} [host]
 */
export function pulseKickFeedback(hud, thrust, host = null) {
  const strength = clamp(thrust, 0, 1);
  if (strength < 0.05) return false;

  const nav =
    host && "vibrate" in host
      ? host
      : typeof navigator !== "undefined"
        ? navigator
        : null;
  const body =
    host?.body ??
    (typeof document !== "undefined" ? document.body : null);
  const schedule =
    host?.setTimeout ??
    (typeof window !== "undefined" ? window.setTimeout.bind(window) : setTimeout);

  if (hud.thrustZone) {
    hud.thrustZone.classList.remove("kick-pulse");
    // Force reflow so repeated crests re-trigger the animation.
    void hud.thrustZone.offsetWidth;
    hud.thrustZone.classList.add("kick-pulse");
  }
  if (hud.kickFlash) {
    hud.kickFlash.classList.remove("show");
    void hud.kickFlash.offsetWidth;
    hud.kickFlash.classList.add("show");
  }

  if (body?.classList) {
    body.classList.add("kick-crest");
    schedule(() => body.classList.remove("kick-crest"), 140);
  }

  if (nav && typeof nav.vibrate === "function") {
    const ms = Math.round(12 + strength * 22);
    try {
      nav.vibrate(ms);
    } catch (_) {
      /* ignore unsupported / blocked vibration */
    }
  }
  return true;
}

/**
 * Sync profile picker buttons to the active id.
 * @param {ReturnType<typeof bindHud>} hud
 * @param {string} profileId
 */
export function setProfileVisual(hud, profileId) {
  const picker = hud.profilePicker;
  if (!picker) return;
  for (const btn of picker.querySelectorAll("[data-profile]")) {
    const on = btn.getAttribute("data-profile") === profileId;
    btn.setAttribute("aria-checked", on ? "true" : "false");
    btn.classList.toggle("active", on);
  }
}

/**
 * Refresh meters from gameplay state.
 * @param {ReturnType<typeof bindHud>} hud
 * @param {{ o2: number, co2: number, hr: number, mdr: number, depth: number, speed: number, diveTime?: number }} state
 */
export function updateHud(hud, state) {
  const o2 = clamp(state.o2, 0, 1);
  const co2 = clamp(state.co2, 0, 1);

  if (hud.o2Fill) {
    hud.o2Fill.style.transform = `scaleX(${o2})`;
    hud.o2Fill.classList.toggle("low", o2 < 0.28);
  }
  if (hud.co2Fill) {
    hud.co2Fill.style.transform = `scaleX(${co2})`;
    hud.co2Fill.classList.toggle("high", co2 > 0.62);
  }
  if (hud.breathMeter) {
    hud.breathMeter.classList.toggle("critical", o2 < 0.28);
  }
  if (hud.urgeMeter) {
    hud.urgeMeter.classList.toggle("critical", co2 > 0.62);
  }

  document.body.classList.toggle("breath-low", o2 < 0.28);
  document.body.classList.toggle("urge-high", co2 > 0.62);

  const bpm = Math.round(state.hr);
  if (hud.hrBpm) hud.hrBpm.textContent = String(bpm);
  if (hud.hrPulse) {
    hud.hrPulse.classList.toggle("deep", state.mdr > 0.45);
    const period = clamp(60 / Math.max(bpm, 1), 0.55, 1.35);
    hud.hrPulse.style.animationDuration = `${period.toFixed(2)}s`;
  }

  if (hud.depthEl) hud.depthEl.textContent = state.depth.toFixed(1);
  if (hud.diveTimeEl && state.diveTime != null) {
    hud.diveTimeEl.textContent = String(Math.max(0, Math.floor(state.diveTime)));
  }
  if (hud.speedEl) hud.speedEl.textContent = state.speed.toFixed(1);
}
