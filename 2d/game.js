/**
 * Depth 2D — side-view Canvas2D bootstrap.
 * Reuses core physiology / input / HUD and character kick-math.
 * Does not touch the 3D game path.
 */

import {
  createWorld2d,
  updateWorld2d,
  drawWorld2d,
  drawJellyfish2d,
  drawScreenVeil,
  fillScreenFog,
  focusWorld2d,
  drawNearForeground,
  createCamera2d,
  updateCamera2d,
  frameCameraOnDiver,
  applyCameraTransform,
  viewBounds,
  stepPitch2d,
  stepPhysics2d,
  isUnderwater2d,
  drawDiver,
  idleAmp,
  STATIONS,
  BODY_LEN_M,
  loadDiverSprites,
  spritesReady,
  createJuice2d,
  addCrestJuice,
  updateJuice2d,
  shakeOffset,
  drawJuice2d,
} from "../src/2d/index.js";
import {
  HR_SURFACE,
  createInputState,
  stickFromPointer,
  thrustFromPointer,
  keyboardAxes,
  clearAxes,
  bindHud,
  setStickVisual,
  setThrustVisual,
  setProfileVisual,
  updateHud as refreshHud,
  updateCoach,
  showFail,
  pulseKickFeedback,
  stepBreath,
} from "../src/core/index.js";
import {
  DEFAULT_PROFILE_ID,
  PROFILE_STORAGE_KEY,
  getProfile,
  normalizeProfileId,
  sampleFlow2D,
} from "../src/sim/index.js";

const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
const hud = bindHud();
const {
  speedReadout,
  timeReadout,
  hint,
  fail,
  touchHint,
  controlsEl,
  startBtn,
  retryBtn,
  profilePicker,
} = hud;

function readStoredProfileId() {
  try {
    return normalizeProfileId(localStorage.getItem(PROFILE_STORAGE_KEY));
  } catch {
    return DEFAULT_PROFILE_ID;
  }
}

function writeStoredProfileId(id) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, id);
  } catch {
    /* private mode / blocked storage */
  }
}

const state = {
  playing: false,
  dead: false,
  o2: 1,
  co2: 0,
  diveTime: 0,
  coachElapsed: 0,
  mdr: 0,
  hr: HR_SURFACE,
  depth: 1.2,
  maxDepth: 1.2,
  x: 0,
  y: -1.2,
  vx: 0,
  vy: -0.2,
  pitch: 0.4,
  kickPhase: 0,
  lastKickCrest: -1,
  amp: 0.06,
  time: 0,
  profileId: readStoredProfileId(),
};

setProfileVisual(hud, state.profileId);

if (profilePicker) {
  profilePicker.addEventListener("click", (e) => {
    const btn = e.target.closest?.("[data-profile]");
    if (!btn || state.playing) return;
    const next = normalizeProfileId(btn.getAttribute("data-profile"));
    state.profileId = next;
    writeStoredProfileId(next);
    setProfileVisual(hud, next);
  });
}

const input = createInputState();
const keys = new Set();
/** @type {ReturnType<typeof createWorld2d>} */
let world = createWorld2d(7);
const cam = createCamera2d();
const juice = createJuice2d();

/** When true, sim time / world / juice do not advance (stable e2e snapshots). */
let frozen = false;
let e2eSeed = 7;

let cssW = 1;
let cssH = 1;
let dpr = 1;

function replaceWorld(seed) {
  const next = createWorld2d(seed);
  world.snow = next.snow;
  world.kelp = next.kelp;
  world.rocks = next.rocks;
  world.pillars = next.pillars;
  world.shafts = next.shafts;
  world.jellies = next.jellies;
  world.time = next.time;
  world.rng = next.rng;
  world.flowViz = next.flowViz;
  e2eSeed = seed;
  syncFlowVizBtn();
}

const flowVizBtn = document.getElementById("flow-viz-btn");

function syncFlowVizBtn() {
  if (!flowVizBtn) return;
  const on = Boolean(world.flowViz);
  flowVizBtn.setAttribute("aria-pressed", on ? "true" : "false");
  flowVizBtn.classList.toggle("active", on);
}

if (flowVizBtn) {
  flowVizBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    world.flowViz = !world.flowViz;
    syncFlowVizBtn();
  });
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cssW = window.innerWidth;
  cssH = window.innerHeight;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
}
window.addEventListener("resize", resize);
resize();

if (new URLSearchParams(location.search).has("e2e")) {
  document.body.classList.add("e2e");
}

// ========== INPUT (same phone split as 3D) ==========
function pointerInRect(clientX, clientY, el) {
  const r = el.getBoundingClientRect();
  return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

function updateStickFromEvent(clientX, clientY) {
  const base = document.getElementById("stick-base");
  const { x, y } = stickFromPointer(clientX, clientY, base.getBoundingClientRect());
  input.steerX = x;
  input.steerY = y;
  setStickVisual(hud, x, y);
}

function updateThrustFromEvent(clientY) {
  const track = document.getElementById("thrust-track");
  const t = thrustFromPointer(clientY, track.getBoundingClientRect());
  input.thrust = t;
  setThrustVisual(hud, t);
}

function onPointerDown(e) {
  if (!state.playing || state.dead) return;
  if (e.target.closest && e.target.closest(".panel")) return;
  // Don't steal Flow toggle (left chrome) into Aim stick
  if (e.target.closest && e.target.closest("#flow-viz-btn")) return;

  const stickZone = document.getElementById("stick-zone");
  const thrustZone = document.getElementById("thrust-zone");

  if (pointerInRect(e.clientX, e.clientY, stickZone) || e.clientX < window.innerWidth * 0.45) {
    input.stickId = e.pointerId;
    updateStickFromEvent(e.clientX, e.clientY);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
  } else if (pointerInRect(e.clientX, e.clientY, thrustZone) || e.clientX >= window.innerWidth * 0.55) {
    input.thrustId = e.pointerId;
    updateThrustFromEvent(e.clientY);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
  }
  e.preventDefault();
}

function onPointerMove(e) {
  if (!state.playing || state.dead) return;
  if (e.pointerId === input.stickId) updateStickFromEvent(e.clientX, e.clientY);
  if (e.pointerId === input.thrustId) updateThrustFromEvent(e.clientY);
}

function onPointerUp(e) {
  if (e.pointerId === input.stickId) {
    input.stickId = null;
    input.steerX = 0;
    input.steerY = 0;
    setStickVisual(hud, 0, 0);
  }
  if (e.pointerId === input.thrustId) {
    input.thrustId = null;
    input.thrust = 0;
    setThrustVisual(hud, 0);
  }
}

window.addEventListener("pointerdown", onPointerDown, { passive: false });
window.addEventListener("pointermove", onPointerMove, { passive: false });
window.addEventListener("pointerup", onPointerUp, { passive: false });
window.addEventListener("pointercancel", onPointerUp, { passive: false });

window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  keys.clear();
  clearAxes(input);
  setStickVisual(hud, 0, 0);
  setThrustVisual(hud, 0);
});

function pollKeyboard() {
  const axes = keyboardAxes(keys, input);
  if (input.stickId == null) {
    input.steerX = axes.steerX;
    input.steerY = axes.steerY;
    setStickVisual(hud, axes.steerX, axes.steerY);
  }
  if (input.thrustId == null) {
    input.thrust = axes.thrust;
    setThrustVisual(hud, axes.thrust);
  }
}

function resetDive() {
  state.playing = true;
  state.dead = false;
  state.o2 = 1;
  state.co2 = 0;
  state.diveTime = 0;
  state.coachElapsed = 0;
  state.mdr = 0;
  state.hr = HR_SURFACE;
  state.depth = 1.2;
  state.maxDepth = 1.2;
  state.x = 0;
  state.y = -1.2;
  state.vx = 0.15;
  state.vy = -0.45;
  state.pitch = 0.45;
  state.kickPhase = 0;
  state.lastKickCrest = -1;
  state.amp = 0.08;
  hint.classList.add("hidden");
  fail.classList.add("hidden");
  touchHint.classList.remove("hidden");
  controlsEl.classList.remove("hidden");
  controlsEl.setAttribute("aria-hidden", "false");
  speedReadout.classList.add("show");
  timeReadout?.classList.add("show");
  input.steerX = input.steerY = input.thrust = 0;
  input.stickId = input.thrustId = null;
  setStickVisual(hud, 0, 0);
  setThrustVisual(hud, 0);
  updateCoach(hud, 0);
  document.body.classList.add("playing");
  document.body.classList.remove("dead");
  syncHud();
}

function failDive() {
  state.dead = true;
  state.playing = false;
  input.thrust = 0;
  setThrustVisual(hud, 0);
  showFail(hud, {
    o2: state.o2,
    co2: state.co2,
    depth: state.depth,
    maxDepth: state.maxDepth,
  });
  touchHint.classList.add("hidden");
  if (hud.coach) hud.coach.classList.add("hidden");
  controlsEl.classList.add("hidden");
  controlsEl.setAttribute("aria-hidden", "true");
  document.body.classList.remove("playing");
  document.body.classList.add("dead");
}

startBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  resetDive();
});
retryBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  resetDive();
});

function syncHud() {
  refreshHud(hud, {
    o2: state.o2,
    co2: state.co2,
    hr: state.hr,
    mdr: state.mdr,
    depth: state.depth,
    diveTime: state.diveTime,
    speed: Math.hypot(state.vx, state.vy),
  });
}

function updatePhysics(dt) {
  state.pitch = stepPitch2d(state.pitch, input.steerX, input.steerY, dt);

  const prevCrest = state.lastKickCrest;
  const next = stepPhysics2d({
    x: state.x,
    y: state.y,
    vx: state.vx,
    vy: state.vy,
    pitch: state.pitch,
    thrust: input.thrust,
    kickPhase: state.kickPhase,
    lastKickCrest: state.lastKickCrest,
    dt,
    time: state.time,
    applyFlow: true,
  });

  state.x = next.x;
  state.y = next.y;
  state.vx = next.vx;
  state.vy = next.vy;
  state.kickPhase = next.kickPhase;
  state.lastKickCrest = next.lastKickCrest;
  state.amp = next.amp;
  state.depth = next.depth;
  state.maxDepth = Math.max(state.maxDepth, state.depth);

  if (next.fired && next.lastKickCrest !== prevCrest && next.lastKickCrest >= 0) {
    pulseKickFeedback(hud, input.thrust);
    addCrestJuice(juice, input.thrust, {
      x: state.x,
      y: state.y,
      pitch: state.pitch,
    });
  }

  const breath = stepBreath(
    {
      o2: state.o2,
      co2: state.co2,
      diveTime: state.diveTime,
      mdr: state.mdr,
      hr: state.hr,
    },
    {
      underwater: isUnderwater2d(state.y),
      thrust: input.thrust,
      depth: state.depth,
      dt,
      ascending: state.vy > 0.05,
      profileId: state.profileId,
    }
  );
  state.o2 = breath.o2;
  state.co2 = breath.co2;
  state.diveTime = breath.diveTime;
  state.mdr = breath.mdr;
  state.hr = breath.hr;
  if (breath.blackout) failDive();
}

function render() {
  // Identity + device pixels — never leave a 1px gap on rounded CSS×DPR sizes
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  fillScreenFog(ctx, canvas.width, canvas.height, state.depth);

  const view = viewBounds(cam, cssW, cssH);
  applyCameraTransform(ctx, cam, cssW, cssH, dpr);

  drawWorld2d(ctx, world, {
    depth: state.depth,
    diverX: state.x,
    diverY: state.y,
    pitch: state.pitch,
    view,
    time: state.time,
  });

  drawDiver(ctx, {
    x: state.x,
    y: state.y,
    pitch: state.pitch,
    phase: state.kickPhase,
    amp: state.amp,
    thrust: input.thrust,
  });

  if (world.jellies?.length) {
    drawJellyfish2d(ctx, world.jellies, {
      depth: state.depth,
      diverX: state.x,
      diverY: state.y,
      pitch: state.pitch,
      view,
      time: world.time,
    });
  }

  drawJuice2d(ctx, juice);
  drawNearForeground(ctx, world, {
    depth: state.depth,
    diverX: state.x,
    diverY: state.y,
    pitch: state.pitch,
    view,
    time: state.time,
  });

  // Screen-space veil in CSS pixel units (scaled by dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScreenVeil(ctx, cssW, cssH, state.depth);

  // Soft-darken outermost device pixel (never fog-tint — shallow fog chalks a strip)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "rgba(2, 14, 22, 0.12)";
  ctx.fillRect(canvas.width - 1, 0, 1, canvas.height);
  ctx.fillRect(0, 0, 1, canvas.height);
}

let last = performance.now();

function frame(now) {
  const dt = frozen ? 0 : Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!frozen) state.time += dt;

  if (!frozen && state.playing && !state.dead) {
    pollKeyboard();
    updatePhysics(dt);
    state.coachElapsed += dt;
    updateCoach(hud, state.coachElapsed);
  } else if (!frozen && !state.playing && !state.dead) {
    // Title idle bob
    state.y = -1.05 + Math.sin(state.time * 1.1) * 0.08;
    state.pitch = 0.28 + Math.sin(state.time * 0.7) * 0.06;
    state.x = Math.sin(state.time * 0.25) * 0.35;
    state.kickPhase += dt * 1.6;
    state.amp = idleAmp(state.time);
    state.depth = Math.max(0, -state.y);
  }

  if (!frozen) {
    updateWorld2d(world, dt, state.x, state.y);
    updateJuice2d(juice, dt);
    updateCamera2d(
      cam,
      {
        x: state.x,
        y: state.y,
        pitch: state.pitch,
        depth: state.depth,
        vx: state.vx,
        vy: state.vy,
      },
      dt,
      shakeOffset(juice, state.time)
    );
  }

  render();
  syncHud();
  requestAnimationFrame(frame);
}

/**
 * Visual QA / e2e hooks — scripts/e2e-2d.mjs + capture-2d.mjs
 * freeze() + setPose() make phone-viewport snapshots deterministic.
 */
loadDiverSprites().catch((err) => {
  console.error("2D diver sprites failed to load", err);
});

window.__depth2d = {
  ready: () => Boolean(startBtn) && spritesReady(),
  getState: () => ({
    ...state,
    thrust: input.thrust,
    frozen,
    seed: e2eSeed,
    worldTime: world.time,
    sprites: spritesReady(),
    flowViz: Boolean(world.flowViz),
    jellyCount: world.jellies?.length ?? 0,
  }),
  setFlowViz(on) {
    world.flowViz = Boolean(on);
    syncFlowVizBtn();
    return world.flowViz;
  },
  getFlowSample(x = state.x, y = state.y, t = state.time) {
    return sampleFlow2D(x, y, t);
  },
  getJellies: () =>
    (world.jellies || []).map((j) => ({ x: j.x, y: j.y, r: j.r })),
  /** Human streamline station fractions (fingertips → fin tip). */
  getAnatomy: () => ({
    stations: { ...STATIONS },
    bodyLenM: BODY_LEN_M,
    sprites: spritesReady(),
    renderer: "sprite-mesh",
  }),
  start: () => {
    frozen = false;
    resetDive();
  },
  setBreath({ o2, co2, hr, diveTime, mdr } = {}) {
    if (o2 != null) state.o2 = o2;
    if (co2 != null) state.co2 = co2;
    if (hr != null) state.hr = hr;
    if (diveTime != null) state.diveTime = diveTime;
    if (mdr != null) state.mdr = mdr;
    syncHud();
  },
  setProfile(id) {
    const next = normalizeProfileId(id);
    state.profileId = next;
    writeStoredProfileId(next);
    setProfileVisual(hud, next);
    return next;
  },
  forceBlackout() {
    state.o2 = 0;
    failDive();
  },
  setInput({ steerX, steerY, thrust } = {}) {
    if (steerX != null) input.steerX = steerX;
    if (steerY != null) input.steerY = steerY;
    if (thrust != null) {
      input.thrust = thrust;
      setThrustVisual(hud, thrust);
    }
    if (steerX != null || steerY != null) {
      setStickVisual(hud, input.steerX, input.steerY);
    }
    if (thrust != null) input.thrustId = -1;
    if (steerX != null || steerY != null) input.stickId = -1;
  },
  clearInput() {
    clearAxes(input);
    input.stickId = input.thrustId = null;
    setStickVisual(hud, 0, 0);
    setThrustVisual(hud, 0);
  },

  /**
   * Freeze sim clock and reseed world for stable screenshots.
   * @param {{ time?: number, seed?: number, hideHudChrome?: boolean }} [opts]
   */
  freeze(opts = {}) {
    const seed = opts.seed ?? 7;
    const time = opts.time ?? 2.5;
    replaceWorld(seed);
    world.time = time;
    state.time = time;
    juice.trauma = 0;
    juice.bubbles.length = 0;
    frozen = true;
    if (opts.hideHudChrome !== false) {
      if (hud.coach) {
        hud.coach.classList.add("hidden");
        hud.coach.textContent = "";
      }
      touchHint.classList.add("hidden");
    }
    return { frozen: true, seed, time };
  },
  unfreeze() {
    frozen = false;
  },
  /**
   * @param {{ frame?: "full"|"close", zoom?: number }} [opts]
   *   frame "full" (default) — head→fin tip with margin; "close" — kick detail.
   */
  setPose({ depth, pitch, phase, thrust, amp, x, zoom, frame, playing } = {}) {
    if (playing !== false && !state.playing) resetDive();
    if (frozen) {
      // resetDive re-shows coach/hint — keep e2e frames clean
      if (hud.coach) {
        hud.coach.classList.add("hidden");
        hud.coach.textContent = "";
      }
      touchHint.classList.add("hidden");
    }
    if (depth != null) {
      state.depth = depth;
      state.y = -depth;
      state.maxDepth = Math.max(state.maxDepth, depth);
    }
    if (pitch != null) state.pitch = pitch;
    if (phase != null) state.kickPhase = phase;
    if (amp != null) state.amp = amp;
    if (x != null) state.x = x;
    if (thrust != null) {
      input.thrust = thrust;
      setThrustVisual(hud, thrust);
    }
    state.vx = Math.cos(state.pitch) * 1.1;
    state.vy = -Math.sin(state.pitch) * 1.1;
    const mode = frame === "close" ? "close" : "full";
    frameCameraOnDiver(
      cam,
      { x: state.x, y: state.y, pitch: state.pitch },
      mode,
      zoom
    );
    focusWorld2d(world, state.x, state.y);
  },
  /** Title-screen pose without starting a dive. */
  setTitlePose({ time = 2.5, seed = 7 } = {}) {
    frozen = false;
    document.body.classList.remove("playing", "dead");
    state.playing = false;
    state.dead = false;
    hint.classList.remove("hidden");
    fail.classList.add("hidden");
    controlsEl.classList.add("hidden");
    touchHint.classList.add("hidden");
    if (hud.coach) hud.coach.classList.add("hidden");
    speedReadout.classList.remove("show");
    this.freeze({ time, seed, hideHudChrome: true });
    state.x = 0;
    state.y = -1.05;
    state.depth = 1.05;
    state.pitch = 0.32;
    state.kickPhase = 1.1;
    state.amp = 0.06;
    state.vx = 0;
    state.vy = 0;
    frameCameraOnDiver(cam, { x: state.x, y: state.y, pitch: state.pitch }, "full", 0.92);
  },
};

requestAnimationFrame(frame);
