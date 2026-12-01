import { clamp } from "./math.js";

/**
 * Bind HUD element refs once.
 * @param {Document} doc
 */
export function bindHud(doc = document) {
  return {
    o2Fill: doc.getElementById("o2-fill"),
    co2Fill: doc.getElementById("co2-fill"),
    hrPulse: doc.getElementById("hr-pulse"),
    hrBpm: doc.getElementById("hr-bpm"),
    depthEl: doc.getElementById("depth-m"),
    speedEl: doc.getElementById("speed-ms"),
    speedReadout: doc.getElementById("speed-readout"),
    hint: doc.getElementById("hint"),
    fail: doc.getElementById("fail"),
    failDepth: doc.getElementById("fail-depth"),
    touchHint: doc.getElementById("touch-hint"),
    controlsEl: doc.getElementById("controls"),
    stickKnob: doc.getElementById("stick-knob"),
    thrustFill: doc.getElementById("thrust-fill"),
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
 * Refresh meters from gameplay state.
 * @param {ReturnType<typeof bindHud>} hud
 * @param {{ o2: number, co2: number, hr: number, mdr: number, depth: number, speed: number }} state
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

  const bpm = Math.round(state.hr);
  if (hud.hrBpm) hud.hrBpm.textContent = String(bpm);
  if (hud.hrPulse) {
    hud.hrPulse.classList.toggle("deep", state.mdr > 0.45);
    const period = clamp(60 / Math.max(bpm, 1), 0.55, 1.35);
    hud.hrPulse.style.animationDuration = `${period.toFixed(2)}s`;
  }

  if (hud.depthEl) hud.depthEl.textContent = state.depth.toFixed(1);
  if (hud.speedEl) hud.speedEl.textContent = state.speed.toFixed(1);
}
