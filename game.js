import * as THREE from "three";
import { createAtmosphere, createAudioBed, snellWaveTilt } from "./src/atmosphere/index.js";
import {
  createDiver,
  applyDiverOrientation as orientDiver,
  applyKickThrust,
  updateDolphinKick,
  updateIdleFlutter,
  softCapSpeed,
} from "./src/character/index.js";
import {
  SURFACE_Y,
  MAX_VISUAL_DEPTH,
  HR_SURFACE,
  OTS_CAM_OFFSET,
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
  stepSteer,
  integrateVelocity,
  clampVerticalBounds,
  clampRadialBounds,
  isUnderwater,
  stepBreath,
  updateOverTheShoulderCamera,
  freefallBlend,
} from "./src/core/index.js";
import {
  DEFAULT_PROFILE_ID,
  PROFILE_STORAGE_KEY,
  getProfile,
  normalizeProfileId,
  sampleFlow,
} from "./src/sim/index.js";

// Tunables / buoyancy / breath live in src/core — see docs/freedive-physics.md
// and docs/game-tuning.md (cruise ≪ 6 m/s; lung compression floors at RV).

// --- DOM / HUD ---
const canvas = document.getElementById("c");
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
  depth: 0,
  maxDepth: 0,
  velocity: new THREE.Vector3(),
  kickPhase: 0,
  lastKickCrest: -1,
  time: 0,
  yaw: 0,
  pitch: 0.35, // nose slightly down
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

const webglFallback = document.getElementById("webgl-fallback");
const webglFallbackCopy = document.getElementById("webgl-fallback-copy");
const webglRetryBtn = document.getElementById("webgl-retry-btn");

/** @type {boolean} */
let contextLost = false;
/** @type {boolean} */
let webglAvailable = true;
/** @type {boolean} */
let loopPaused = false;
/** @type {number} */
let rafId = 0;

function showWebglFallback(message) {
  if (webglFallbackCopy && message) webglFallbackCopy.textContent = message;
  webglFallback?.classList.remove("hidden");
  hint?.classList.add("hidden");
  fail?.classList.add("hidden");
  // Never leave a dead Dive / Try again as the primary CTA under a blank canvas.
  if (startBtn) startBtn.disabled = true;
  if (retryBtn) retryBtn.disabled = true;
  document.body.classList.add("webgl-lost");
}

function hideWebglFallback() {
  webglFallback?.classList.add("hidden");
  document.body.classList.remove("webgl-lost");
  if (diver && startBtn) startBtn.disabled = false;
  if (retryBtn) retryBtn.disabled = false;
  if (!state.playing && !state.dead) hint?.classList.remove("hidden");
}

function tryRestoreWebgl() {
  try {
    const gl = renderer?.getContext?.();
    const ext = gl?.getExtension?.("WEBGL_lose_context");
    if (ext) {
      ext.restoreContext();
      return true;
    }
  } catch (_) {
    /* fall through to reload */
  }
  return false;
}

/** @type {THREE.WebGLRenderer | null} */
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!renderer.getContext()) {
    throw new Error("WebGL context unavailable");
  }
} catch (err) {
  webglAvailable = false;
  console.error("[bootstrap] WebGL unavailable", err);
  showWebglFallback(
    "This browser can't run the 3D dive (WebGL unavailable). Retry, or try the 2D side view."
  );
}

if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x86d4c8, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 420);
camera.position.set(0, 2.4, 5.2);

// Slice 3: atmosphere/world modules (see OWNERSHIP.md). Monofin owns diver below.
const atmosphere = renderer
  ? createAtmosphere({
      scene,
      renderer,
      surfaceY: SURFACE_Y,
      maxVisualDepth: MAX_VISUAL_DEPTH,
    })
  : null;
const audioBed = createAudioBed();
audioBed.bindMuteButton();

if (canvas && webglAvailable) {
  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      contextLost = true;
      showWebglFallback("Graphics paused. Tap retry to restore the dive.");
    },
    false
  );
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      contextLost = false;
      if (renderer) {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        resize();
      }
      hideWebglFallback();
    },
    false
  );
}

webglRetryBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  if (!webglAvailable) {
    location.reload();
    return;
  }
  if (!tryRestoreWebgl()) location.reload();
});

// ========== DIVER ========== (src/character — human GLB + Depth monofin)
/** @type {THREE.Object3D} */
let diver;
/** @type {ReturnType<typeof createDiver> extends Promise<infer T> ? T['joints'] : never} */
let diverJoints;

// Camera helpers (OTS — framing math lives in src/core/camera.js)
const camPos = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const lookSmooth = new THREE.Vector3();
const tmp = new THREE.Vector3();
const kickAccel = new THREE.Vector3();
const forward = new THREE.Vector3();
let lookReady = false;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (renderer && !contextLost) renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
if (renderer) resize();

// ========== INPUT ==========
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
  if (!state.playing || state.dead || contextLost || !webglAvailable) return;
  if (
    e.target.closest &&
    (e.target.closest(".panel") ||
      e.target.closest("#mute-btn") ||
      e.target.closest("#webgl-fallback"))
  ) {
    return;
  }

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
  state.velocity.set(0, -0.5, 0);
  state.kickPhase = 0;
  state.lastKickCrest = -1;
  state.yaw = 0;
  state.pitch = 0.4;
  lookReady = false;
  diver.position.set(0, -1.2, 0);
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
  updateHud();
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

startBtn.disabled = true;
startBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (!diver || !webglAvailable || contextLost) return;
  audioBed.start();
  resetDive();
});
retryBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (!diver || !webglAvailable || contextLost) return;
  audioBed.start();
  resetDive();
});

function updateHud() {
  refreshHud(hud, {
    o2: state.o2,
    co2: state.co2,
    hr: state.hr,
    mdr: state.mdr,
    depth: state.depth,
    diveTime: state.diveTime,
    speed: state.velocity.length(),
  });
}

function applyDiverOrientation() {
  orientDiver(diver, state, input.thrust);
}

function getForward(out) {
  out.set(0, 0, -1).applyQuaternion(diver.quaternion);
  return out;
}

function updateDiverAnim(dt) {
  // Visual QA locks a streamline pose (no kick fold that reads as toy arms)
  if (qaCameraMode) {
    state.kickPhase = 0;
    updateDolphinKick(diverJoints, state, 0, 0);
    return;
  }
  updateDolphinKick(diverJoints, state, input.thrust, dt);
}

/** Visual-QA override: null = normal OTS, "ots" = locked closer OTS, "lookup" = Snell. */
let qaCameraMode = null;
/** Degrees off nadir for look-up (0 = straight up, 30 / 60 = oblique). */
let qaLookTilt = 0;

function updateCamera(dt) {
  if (qaCameraMode === "lookup" && diver) {
    // Wide FOV so ~97° Snell disc sits IN a field of lit TIR mirror (not a planet filling the frame).
    const d = Math.max(2.5, state.depth);
    const tiltRad = (qaLookTilt || 0) * (Math.PI / 180);
    const bias = d * 0.18;
    camera.position.set(diver.position.x, diver.position.y + 0.12, diver.position.z);
    // lookTilt=0 → nadir up; 30/60 → oblique through the window into the mirror ring
    if (tiltRad < 0.02) {
      camera.up.set(0, 0, -1);
      camera.lookAt(
        diver.position.x + bias * 0.55,
        Math.min(0.8, diver.position.y + d * 0.85),
        diver.position.z + bias * 0.35
      );
      // Wider than Snell (~97°) so TIR mirror fills the frame (not a glass-orb disc)
      camera.fov = Math.min(155, 138 + d * 1.2);
    } else {
      // Oblique: keep lookAt on the surface plane so we don't fall off into clear-color void
      camera.up.set(0, 1, 0);
      const lateral = Math.tan(tiltRad) * d * 1.15;
      camera.lookAt(
        diver.position.x + lateral,
        0.02,
        diver.position.z + bias * 0.2
      );
      camera.fov = Math.min(118, 92 + d * 0.55 + (1.0 - Math.min(tiltRad / 1.2, 1.0)) * 18);
    }
    camera.updateProjectionMatrix();
    if (renderer) {
      renderer.toneMappingExposure = Math.min(renderer.toneMappingExposure, 0.85);
      // Clear matches dim TIR teal (not bright cyan) if mesh edge is ever visible
      renderer.setClearColor(0x0a2830, 1);
    }
    if (scene?.fog) scene.fog.color.setHex(0x0a2830);
    const w = atmosphere?.world;
    if (w?.causticGroup) w.causticGroup.visible = false;
    if (w?.shaftGroup) w.shaftGroup.visible = false;
    if (w?.causticPlane) w.causticPlane.visible = false;
    if (w?.fishGroup) w.fishGroup.visible = false;
    if (w?.kelpGroup) w.kelpGroup.visible = false;
    if (w?.depthRingGroup) w.depthRingGroup.visible = false;
    if (w?.waterGroup) w.waterGroup.visible = false;
    // Hide seabed from main camera (opaque water covers FOV); cubemap still captures it
    if (w?.seabed) w.seabed.visible = false;
    lookReady = false;
    return;
  }
  if (qaCameraMode === "ots" && diver) {
    // Locked closer OTS — readable monofin silhouette + column / surface
    camera.up.set(0, 1, 0);
    tmp.set(0.55, 1.45, 2.15).applyQuaternion(diver.quaternion);
    camera.position.copy(diver.position).add(tmp);
    forward.set(0, 0, -1).applyQuaternion(diver.quaternion);
    lookTarget.copy(diver.position).add(forward.multiplyScalar(1.55));
    // Mild upward bias so body + monofin silhouette reads (not pure foreshorten)
    lookTarget.y += Math.min(0.9, 0.35 + state.depth * 0.02);
    camera.lookAt(lookTarget);
    camera.fov = 42;
    camera.updateProjectionMatrix();
    const w = atmosphere?.world;
    if (w?.causticGroup) w.causticGroup.visible = true;
    if (w?.shaftGroup) w.shaftGroup.visible = true;
    if (w?.causticPlane) w.causticPlane.visible = state.depth < 28;
    if (w?.fishGroup) w.fishGroup.visible = true;
    if (w?.seabed) w.seabed.visible = true;
    if (w?.kelpGroup) w.kelpGroup.visible = true;
    if (w?.depthRingGroup) w.depthRingGroup.visible = true;
    if (w?.waterGroup) w.waterGroup.visible = true;
    lookReady = false;
    return;
  }
  lookReady = updateOverTheShoulderCamera({
    camera,
    diverPosition: diver.position,
    diverQuaternion: diver.quaternion,
    forward,
    velocityLength: state.velocity.length(),
    depth: state.depth,
    dt,
    lookReady,
    camOffset: OTS_CAM_OFFSET,
    tmp,
    camPos,
    lookTarget,
    lookSmooth,
  });
}

function updatePhysics(dt) {
  const steered = stepSteer(state.yaw, state.pitch, input.steerX, input.steerY, dt);
  state.yaw = steered.yaw;
  state.pitch = steered.pitch;
  applyDiverOrientation();

  const depth = Math.max(0, -diver.position.y);
  state.depth = depth;
  state.maxDepth = Math.max(state.maxDepth, depth);

  getForward(forward);

  // Speed authority = character only (conflict-triage): kick thrust + softCapSpeed.
  // Core integrateVelocity keeps buoyancy / freefall / drag; thrust:0 so hot
  // THRUST_FORCE=14 / MAX_SPEED=12 in src/core are not the monofin path.
  const prevCrest = state.lastKickCrest;
  kickAccel.set(0, 0, 0);
  applyKickThrust({
    state,
    thrust: input.thrust,
    forward,
    accel: kickAccel,
    freefallScale: freefallBlend(depth),
  });
  if (state.lastKickCrest !== prevCrest && state.lastKickCrest >= 0) {
    pulseKickFeedback(hud, input.thrust);
  }
  state.velocity.addScaledVector(kickAccel, dt);

  integrateVelocity({
    velocity: state.velocity,
    forward,
    thrust: 0,
    depth,
    pitch: state.pitch,
    dt,
    tmp,
  });

  // game-tuning.md: cruise ~1.2, MAX_SPEED 2.2 — single soft-cap (not also retuning core)
  const rawSpeed = state.velocity.length();
  const capped = softCapSpeed(rawSpeed);
  if (rawSpeed > capped && rawSpeed > 1e-6) {
    state.velocity.multiplyScalar(capped / rawSpeed);
  }

  diver.position.addScaledVector(state.velocity, dt);
  clampVerticalBounds(diver.position, state.velocity);
  clampRadialBounds(diver.position, state.velocity);

  const next = stepBreath(
    {
      o2: state.o2,
      co2: state.co2,
      diveTime: state.diveTime,
      mdr: state.mdr,
      hr: state.hr,
    },
    {
      underwater: isUnderwater(diver.position.y),
      thrust: input.thrust,
      depth,
      dt,
      ascending: state.velocity.y > 0.05,
      profileId: state.profileId,
    }
  );
  state.o2 = next.o2;
  state.co2 = next.co2;
  state.diveTime = next.diveTime;
  state.mdr = next.mdr;
  state.hr = next.hr;
  if (next.blackout) failDive();
}

function updateFx(dt) {
  atmosphere?.updateFx(dt, state.time, diver.position);
}

const clock = new THREE.Clock();

function frame() {
  rafId = requestAnimationFrame(frame);
  if (contextLost || !renderer || !diver || loopPaused) return;

  const dt = Math.min(clock.getDelta(), 0.05);
  state.time += dt;

  if (state.playing && !state.dead) {
    pollKeyboard();
    updatePhysics(dt);
    updateDiverAnim(dt);
    state.coachElapsed += dt;
    updateCoach(hud, state.coachElapsed);
  } else if (!state.playing && !state.dead) {
    diver.position.y = -1.0 + Math.sin(state.time * 1.1) * 0.08;
    state.pitch = 0.25 + Math.sin(state.time * 0.7) * 0.05;
    state.yaw = Math.sin(state.time * 0.25) * 0.35;
    applyDiverOrientation();
    updateIdleFlutter(diverJoints, state.time);
  }

  const depthNow = Math.max(0, -diver.position.y);
  atmosphere?.update(depthNow, diver.position);
  // atmosphere.update always writes nadir tilt — re-apply QA oblique after it
  if (qaCameraMode === "lookup") {
    const surfQa =
      atmosphere?.world?.surfaceMaterial ?? atmosphere?.world?.surface?.material;
    if (surfQa?.uniforms?.uWaveTilt) {
      surfQa.uniforms.uWaveTilt.value = snellWaveTilt(depthNow, qaLookTilt);
    }
  }
  updateCamera(dt);
  updateFx(dt);
  updateHud();
  if (audioBed.started) audioBed.update(depthNow);

  try {
    renderer.render(scene, camera);
  } catch (err) {
    console.error("[bootstrap] render failed", err);
    contextLost = true;
    showWebglFallback("Graphics paused. Tap retry to restore the dive.");
  }
}

async function boot() {
  if (!webglAvailable || !renderer) return;
  const created = await createDiver();
  diver = created.root;
  diverJoints = created.joints;
  scene.add(diver);
  if (created.source) {
    console.info(`[character] diver source: ${created.source}`);
  }
  // Keep diver / snow / FX out of the TIR cubemap
  atmosphere?.envMap?.setHiddenDuringCapture([
    atmosphere.world.surface,
    atmosphere.world.surfaceHalo,
    atmosphere.world.causticPlane,
    atmosphere.world.snowNear,
    atmosphere.world.snowFar,
    atmosphere.world.causticGroup,
    atmosphere.world.shaftGroup,
    atmosphere.world.depthRingGroup,
    diver,
  ]);
  atmosphere?.envMap?.setShownDuringCapture([
    atmosphere.world.seabed,
    atmosphere.world.kelpGroup,
    atmosphere.world.waterGroup,
  ]);
  if (!contextLost) startBtn.disabled = false;

  atmosphere?.update(1, diver.position);
  applyDiverOrientation();
  updateCamera(1);
  frame();
}

boot().catch((err) => {
  console.error("[character] failed to boot diver", err);
  showWebglFallback(
    "Couldn't start the dive. Tap retry, or try the 2D side view."
  );
});

/** Playwright / CI hooks — not used by gameplay. */
window.__depth3d = {
  ready: () => Boolean(diver) && startBtn && !startBtn.disabled,
  getState: () => ({
    playing: state.playing,
    dead: state.dead,
    o2: state.o2,
    co2: state.co2,
    hr: state.hr,
    depth: state.depth,
    maxDepth: state.maxDepth,
    diveTime: state.diveTime,
    yaw: state.yaw,
    pitch: state.pitch,
    speed: state.velocity.length(),
    profileId: state.profileId,
    profile: getProfile(state.profileId).id,
    qaCameraMode,
    contextLost,
    webglAvailable,
  }),
  /** Force physiology fields for fast blackout / recovery stories. */
  setBreath({ o2, co2, hr, diveTime, mdr } = {}) {
    if (o2 != null) state.o2 = o2;
    if (co2 != null) state.co2 = co2;
    if (hr != null) state.hr = hr;
    if (diveTime != null) state.diveTime = diveTime;
    if (mdr != null) state.mdr = mdr;
    updateHud();
  },
  setProfile(id) {
    const next = normalizeProfileId(id);
    state.profileId = next;
    writeStoredProfileId(next);
    setProfileVisual(hud, next);
    return next;
  },
  setPose({ depth, yaw, pitch, zeroVelocity = false } = {}) {
    if (!diver) return;
    if (depth != null) {
      state.depth = depth;
      state.maxDepth = Math.max(state.maxDepth, depth);
      diver.position.y = -depth;
    }
    if (yaw != null) state.yaw = yaw;
    if (pitch != null) state.pitch = pitch;
    if (zeroVelocity) state.velocity.set(0, 0, 0);
    applyDiverOrientation();
    updateHud();
  },
  /**
   * Visual QA framing for water-port shots.
   * mode: "ots" | "lookup"; lookTilt degrees off nadir (0/30/60);
   * hideHud cleans chrome for media.
   */
  setVisualQa({
    depth,
    mode = "ots",
    yaw = 0.35,
    pitch = 0.55,
    lookTilt = 0,
    hideHud = true,
  } = {}) {
    if (!diver) return;
    if (!state.playing) {
      state.playing = true;
      state.dead = false;
      document.body.classList.add("playing");
      document.body.classList.remove("dead");
      hint?.classList.add("hidden");
      fail?.classList.add("hidden");
      controlsEl?.classList.remove("hidden");
      touchHint?.classList.add("hidden");
      speedReadout?.classList.remove("hidden-until-play");
    }
    qaCameraMode = mode === "lookup" ? "lookup" : mode === "ots" ? "ots" : null;
    qaLookTilt = Number(lookTilt) || 0;
    if (depth != null) {
      state.depth = depth;
      state.maxDepth = Math.max(state.maxDepth, depth);
      // Open-water column away from reef/rock clutter for readable OTS proof shots
      const ox = mode === "ots" ? -6 : 0;
      const oz = mode === "ots" ? 10 : 0;
      diver.position.set(ox, -depth, oz);
    }
    state.yaw = yaw;
    state.pitch = pitch;
    state.velocity.set(0, 0, 0);
    // Freeze kick mid-streamline so OTS reads spear arms + lit fin (not undulation fold)
    state.kickPhase = 0;
    input.thrust = 0;
    if (diverJoints) updateDolphinKick(diverJoints, state, 0, 0);
    applyDiverOrientation();
    lookReady = false;
    atmosphere?.update(state.depth, diver.position);
    // Oblique look-ups keep fuller Gerstner; nadir uses damped tilt (round Snell disc)
    const surfQa =
      atmosphere?.world?.surfaceMaterial ?? atmosphere?.world?.surface?.material;
    if (surfQa?.uniforms?.uWaveTilt) {
      surfQa.uniforms.uWaveTilt.value = snellWaveTilt(state.depth, qaLookTilt);
    }
    // CubeCamera only for look-up (OTS stays on procedural TIR — keeps CI/rAF free)
    if (qaCameraMode === "lookup") {
      atmosphere?.refreshEnvMap?.(diver.position);
    } else {
      atmosphere?.setEnvMapEnabled?.(false);
    }
    updateCamera(1 / 60);
    updateHud();
    if (hideHud) {
      document.getElementById("hud")?.classList.add("hidden");
      document.getElementById("controls")?.classList.add("hidden");
      document.getElementById("mute-btn")?.classList.add("hidden");
      document.getElementById("touch-hint")?.classList.add("hidden");
      document.getElementById("coach")?.classList.add("hidden");
    }
  },
  clearVisualQa() {
    qaCameraMode = null;
    qaLookTilt = 0;
    atmosphere?.setEnvMapEnabled?.(false);
    document.getElementById("hud")?.classList.remove("hidden");
    lookReady = false;
  },
  /** Atmosphere hook for e2e / QA (env map budgets, tier). */
  getAtmosphereMeta() {
    const surf =
      atmosphere?.world?.surfaceMaterial ?? atmosphere?.world?.surface?.material;
    const depthMeta = Math.max(0, -(diver?.position?.y ?? state.depth));
    // Prefer QA-authored tilt so e2e isn't racing atmosphere.update's nadir write
    const waveTilt =
      qaCameraMode === "lookup"
        ? snellWaveTilt(depthMeta, qaLookTilt)
        : (surf?.uniforms?.uWaveTilt?.value ?? null);
    return {
      quality: atmosphere?.qualityTier,
      relativeCost: atmosphere?.relativeCost,
      envMapSize: atmosphere?.envMap?.budgets?.size,
      envMapIntervalSec: atmosphere?.envMap?.budgets?.intervalSec,
      envReady: Boolean(surf?.uniforms?.uEnvReady?.value),
      waveTilt,
    };
  },
  /** Camera + diver framing for look-pass e2e (OTS readability). */
  getFramingMeta() {
    if (!diver || !camera) return null;
    const dist = camera.position.distanceTo(diver.position);
    return {
      camDist: dist,
      fov: camera.fov,
      diverScale: diver.scale?.x ?? 1,
      mode: qaCameraMode,
    };
  },
  forceBlackout() {
    state.o2 = 0;
    failDive();
  },
  /** QA / e2e: simulate GPU context loss (WEBGL_lose_context). */
  loseContext() {
    const gl = renderer?.getContext?.();
    const ext = gl?.getExtension?.("WEBGL_lose_context");
    if (!ext) throw new Error("WEBGL_lose_context unavailable");
    ext.loseContext();
  },
  /** QA / e2e: restore after loseContext (or reload path). */
  restoreContext() {
    return tryRestoreWebgl();
  },
  isContextLost: () => contextLost || !webglAvailable,
  /** Pause sim/render (e2e): SwiftShader ~few fps starves Playwright click actionability. */
  setPaused(paused) {
    loopPaused = Boolean(paused);
    if (!loopPaused) clock.getDelta();
  },
  isPaused: () => loopPaused,
  toggleMute() {
    audioBed.toggleMute();
  },
  /** Drive steer/thrust without relying on OS key repeat in headless CI. */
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
    // Mark pointers busy so pollKeyboard does not overwrite e2e input.
    if (thrust != null) input.thrustId = -1;
    if (steerX != null || steerY != null) input.stickId = -1;
  },
  clearInput() {
    clearAxes(input);
    input.stickId = input.thrustId = null;
    setStickVisual(hud, 0, 0);
    setThrustVisual(hud, 0);
  },
  /** Shared sim flow sampler (m/s) for e2e / QA. */
  getFlowSample(x = 0, y = -5, z = 0, t = state.time) {
    return sampleFlow(x, y, z, t);
  },
  /** Jellyfish world positions after flow advection. */
  getJellies() {
    const group = atmosphere?.world?.fishGroup;
    if (!group) return [];
    const out = [];
    for (const c of group.children) {
      if (c.userData?.kind !== "jelly") continue;
      out.push({
        x: c.position.x,
        y: c.position.y,
        z: c.position.z,
      });
    }
    return out;
  },
  /** QA: pull a few small jellyfish beside the diver (no giant scale / no cam clip). */
  focusJellies() {
    const group = atmosphere?.world?.fishGroup;
    if (!group || !diver) return 0;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(diver.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(diver.quaternion);
    let n = 0;
    for (const c of group.children) {
      if (c.userData?.kind !== "jelly") continue;
      const u = c.userData;
      // Beside diver, slightly ahead — silhouettes against open water, clear of OTS cam
      const side = (n % 2 === 0 ? 1.15 : -1.35) * (1 + (n % 3) * 0.25);
      const ahead = 1.1 + (n % 3) * 0.55;
      const up = 0.55 - (n % 3) * 0.35;
      c.position
        .copy(diver.position)
        .addScaledVector(forward, ahead)
        .addScaledVector(right, side);
      c.position.y += up;
      u.baseX = c.position.x;
      u.baseY = c.position.y;
      u.baseZ = c.position.z;
      u.orbitId = n;
      const base = u.baseScale ?? 1;
      c.scale.setScalar(base);
      c.visible = true;
      // Keep readable against fog for proof shots
      for (const child of c.children) {
        if (child.material && child.material.opacity != null) {
          child.material.opacity = Math.max(child.material.opacity, 0.35);
        }
      }
      n++;
    }
    return n;
  },
};
