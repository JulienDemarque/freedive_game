import * as THREE from "three";
import { createAtmosphere, createAudioBed } from "./src/atmosphere/index.js";

// --- DOM ---
const canvas = document.getElementById("c");
const o2Fill = document.getElementById("o2-fill");
const co2Fill = document.getElementById("co2-fill");
const hrPulse = document.getElementById("hr-pulse");
const hrBpm = document.getElementById("hr-bpm");
const depthEl = document.getElementById("depth-m");
const speedEl = document.getElementById("speed-ms");
const speedReadout = document.getElementById("speed-readout");
const hint = document.getElementById("hint");
const fail = document.getElementById("fail");
const failDepth = document.getElementById("fail-depth");
const touchHint = document.getElementById("touch-hint");
const controlsEl = document.getElementById("controls");
const stickKnob = document.getElementById("stick-knob");
const thrustFill = document.getElementById("thrust-fill");
const startBtn = document.getElementById("start-btn");
const retryBtn = document.getElementById("retry-btn");

// --- Tunables ---
const SURFACE_Y = 0;
const FREEFALL_DEPTH = 22; // neutral → negative band
const MAX_VISUAL_DEPTH = 90;
const O2_DRAIN_PER_SEC = 0.04; // base; MDR / thrust modulate
const O2_RECOVER_PER_SEC = 0.24;
const CO2_RISE_PER_SEC = 0.036; // urge builds slower than O₂ empties
const CO2_RECOVER_PER_SEC = 0.32; // dumps fast at surface
const HR_SURFACE = 72;
const HR_MDR_FLOOR = 48; // mild bradycardia feel, not medical
const THRUST_FORCE = 14;
const BUOYANCY_SURFACE = 3.2; // clearly positive near surface
const BUOYANCY_NEUTRAL = 0.05; // near-zero around ~22 m
const BUOYANCY_DEEP = -3.8; // clearly negative past free-fall
const DRAG = 1.15;
const MAX_SPEED = 12;
const STEER_RATE = 1.55; // rad/s at full stick

const state = {
  playing: false,
  dead: false,
  o2: 1,
  co2: 0,
  diveTime: 0,
  mdr: 0,
  hr: HR_SURFACE,
  depth: 0,
  maxDepth: 0,
  velocity: new THREE.Vector3(),
  kickPhase: 0,
  time: 0,
  yaw: 0,
  pitch: 0.35, // nose slightly down
};

/** @type {{ steerX: number, steerY: number, thrust: number, stickId: number|null, thrustId: number|null }} */
const input = {
  steerX: 0,
  steerY: 0,
  thrust: 0,
  stickId: null,
  thrustId: null,
};

const keys = new Set();

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x7ecfd4, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 280);
camera.position.set(0, 2.4, 5.2);

// Slice 3: atmosphere/world modules (see OWNERSHIP.md). Monofin owns diver below.
const atmosphere = createAtmosphere({
  scene,
  renderer,
  surfaceY: SURFACE_Y,
  maxVisualDepth: MAX_VISUAL_DEPTH,
});
const audioBed = createAudioBed();
audioBed.bindMuteButton();

// ========== DIVER ========== (monofin worker owns mesh + kick anim)
const diver = new THREE.Group();
scene.add(diver);

const skin = new THREE.MeshStandardMaterial({ color: 0xc48a6a, roughness: 0.7, metalness: 0.05 });
const suit = new THREE.MeshStandardMaterial({ color: 0x1b3a48, roughness: 0.55, metalness: 0.1 });
const accent = new THREE.MeshStandardMaterial({ color: 0x2ec4b6, roughness: 0.4, metalness: 0.2 });
const finMat = new THREE.MeshStandardMaterial({ color: 0x16323c, roughness: 0.45, metalness: 0.15 });

const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.55, 6, 12), suit);
torso.position.y = 0.15;
diver.add(torso);
const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), skin);
head.position.y = 0.72;
diver.add(head);
const mask = new THREE.Mesh(
  new THREE.BoxGeometry(0.28, 0.1, 0.12),
  new THREE.MeshStandardMaterial({ color: 0x11181c, roughness: 0.3, metalness: 0.4 })
);
mask.position.set(0, 0.72, 0.14);
diver.add(mask);
const lens = new THREE.Mesh(
  new THREE.BoxGeometry(0.22, 0.06, 0.04),
  new THREE.MeshStandardMaterial({
    color: 0x7ad7ff,
    roughness: 0.15,
    metalness: 0.6,
    transparent: true,
    opacity: 0.55,
  })
);
lens.position.set(0, 0.72, 0.2);
diver.add(lens);

const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.35, 4, 8), suit);
leftArm.position.set(-0.38, 0.25, 0.05);
leftArm.rotation.z = 0.35;
diver.add(leftArm);
const rightArm = leftArm.clone();
rightArm.position.x = 0.38;
rightArm.rotation.z = -0.35;
diver.add(rightArm);

const leftLeg = new THREE.Group();
leftLeg.position.set(-0.12, -0.35, 0);
const leftThigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.35, 4, 8), suit);
leftThigh.position.y = -0.2;
leftLeg.add(leftThigh);
const leftFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.55), finMat);
leftFin.position.set(0, -0.52, 0.18);
leftFin.rotation.x = -0.15;
leftLeg.add(leftFin);
diver.add(leftLeg);
const rightLeg = leftLeg.clone();
rightLeg.position.x = 0.12;
diver.add(rightLeg);

const belt = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 20), accent);
belt.rotation.x = Math.PI / 2;
belt.position.y = -0.05;
diver.add(belt);

diver.position.set(0, -1.2, 0);

// Camera helpers
const camOffset = new THREE.Vector3(0.7, 1.05, 4.1);
const lookOffset = new THREE.Vector3(0.15, 0.1, -5.5);
const camPos = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const lookSmooth = new THREE.Vector3();
const tmp = new THREE.Vector3();
const forward = new THREE.Vector3();
let lookReady = false;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ========== INPUT ==========
function setStickVisual(x, y) {
  const max = 32;
  stickKnob.style.transform = `translate(${x * max}px, ${y * max}px)`;
}
function setThrustVisual(t) {
  thrustFill.style.height = `${Math.round(THREE.MathUtils.clamp(t, 0, 1) * 100)}%`;
  document.body.classList.toggle("thrusting", t > 0.05);
}

function pointerInRect(clientX, clientY, el) {
  const r = el.getBoundingClientRect();
  return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

function updateStickFromEvent(clientX, clientY) {
  const base = document.getElementById("stick-base");
  const r = base.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let x = (clientX - cx) / (r.width * 0.42);
  let y = (clientY - cy) / (r.height * 0.42);
  const len = Math.hypot(x, y) || 1;
  if (len > 1) {
    x /= len;
    y /= len;
  }
  input.steerX = x;
  input.steerY = y;
  setStickVisual(x, y);
}

function updateThrustFromEvent(clientY) {
  const track = document.getElementById("thrust-track");
  const r = track.getBoundingClientRect();
  const t = 1 - THREE.MathUtils.clamp((clientY - r.top) / r.height, 0, 1);
  input.thrust = t;
  setThrustVisual(t);
}

function onPointerDown(e) {
  if (!state.playing || state.dead) return;
  if (e.target.closest && e.target.closest(".panel")) return;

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
    setStickVisual(0, 0);
  }
  if (e.pointerId === input.thrustId) {
    input.thrustId = null;
    input.thrust = 0;
    setThrustVisual(0);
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
  input.steerX = 0;
  input.steerY = 0;
  input.thrust = 0;
  input.stickId = null;
  input.thrustId = null;
  setStickVisual(0, 0);
  setThrustVisual(0);
});

function pollKeyboard() {
  if (input.stickId == null) {
    let sx = 0;
    let sy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) sx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) sx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) sy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) sy += 1;
    input.steerX = sx;
    input.steerY = sy;
    setStickVisual(sx, sy);
  }
  if (input.thrustId == null) {
    const t = keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1 : 0;
    input.thrust = t;
    setThrustVisual(t);
  }
}

function resetDive() {
  state.playing = true;
  state.dead = false;
  state.o2 = 1;
  state.co2 = 0;
  state.diveTime = 0;
  state.mdr = 0;
  state.hr = HR_SURFACE;
  state.depth = 1.2;
  state.maxDepth = 1.2;
  state.velocity.set(0, -0.5, 0);
  state.kickPhase = 0;
  state.yaw = 0;
  state.pitch = 0.4;
  lookReady = false;
  diver.position.set(0, -1.2, 0);
  hint.classList.add("hidden");
  fail.classList.add("hidden");
  touchHint.classList.remove("hidden");
  controlsEl.classList.remove("hidden");
  speedReadout.classList.add("show");
  input.steerX = input.steerY = input.thrust = 0;
  input.stickId = input.thrustId = null;
  setStickVisual(0, 0);
  setThrustVisual(0);
  updateHud();
}

function failDive() {
  state.dead = true;
  state.playing = false;
  input.thrust = 0;
  setThrustVisual(0);
  failDepth.textContent = state.maxDepth.toFixed(1);
  fail.classList.remove("hidden");
  touchHint.classList.add("hidden");
  controlsEl.classList.add("hidden");
}

startBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  audioBed.start();
  resetDive();
});
retryBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  audioBed.start();
  resetDive();
});

function depthFactor(depth) {
  const linear = THREE.MathUtils.clamp(depth / MAX_VISUAL_DEPTH, 0, 1);
  return Math.pow(linear, 0.7);
}
function freefallBlend(depth) {
  // Clearer neutral → negative around ~22 m (0 below ~18, ~0.5 at 22, ~1 by ~28)
  return THREE.MathUtils.smoothstep(depth, FREEFALL_DEPTH - 4, FREEFALL_DEPTH + 6);
}

function buoyancyAt(depth) {
  const ff = freefallBlend(depth);
  // Two-stage: float → near-neutral at band, then clearly sink
  if (ff < 0.5) {
    return THREE.MathUtils.lerp(BUOYANCY_SURFACE, BUOYANCY_NEUTRAL, ff / 0.5);
  }
  return THREE.MathUtils.lerp(BUOYANCY_NEUTRAL, BUOYANCY_DEEP, (ff - 0.5) / 0.5);
}

function mdrLevel(depth, diveTime) {
  // Mild mammalian dive reflex: depth + time → O₂ sparing / slower HR feel
  const depthPart = THREE.MathUtils.smoothstep(depth, 4, 28);
  const timePart = THREE.MathUtils.smoothstep(diveTime, 2, 18);
  return THREE.MathUtils.clamp(depthPart * 0.55 + timePart * 0.45, 0, 1);
}

function updateHud() {
  const o2 = THREE.MathUtils.clamp(state.o2, 0, 1);
  const co2 = THREE.MathUtils.clamp(state.co2, 0, 1);
  o2Fill.style.transform = `scaleX(${o2})`;
  o2Fill.classList.toggle("low", o2 < 0.28);
  co2Fill.style.transform = `scaleX(${co2})`;
  co2Fill.classList.toggle("high", co2 > 0.62);

  const bpm = Math.round(state.hr);
  hrBpm.textContent = String(bpm);
  hrPulse.classList.toggle("deep", state.mdr > 0.45);
  const period = THREE.MathUtils.clamp(60 / Math.max(bpm, 1), 0.55, 1.35);
  hrPulse.style.animationDuration = `${period.toFixed(2)}s`;

  depthEl.textContent = state.depth.toFixed(1);
  speedEl.textContent = state.velocity.length().toFixed(1);
}

function applyDiverOrientation() {
  // Local +Y is "up the body"; swim forward is local -Y when pitched... 
  // We use yaw (Y) and pitch (X) so local +Z is nose? Simpler: diver faces -Z as forward.
  diver.rotation.order = "YXZ";
  diver.rotation.y = state.yaw;
  diver.rotation.x = state.pitch;
  diver.rotation.z = Math.sin(state.kickPhase * 0.5) * input.thrust * 0.06;
}

function getForward(out) {
  // Facing along -Z in local space after YXZ rotation
  out.set(0, 0, -1).applyQuaternion(diver.quaternion);
  return out;
}

function updateDiverAnim(dt) {
  const kick = input.thrust > 0.08 ? 1 : 0;
  state.kickPhase += dt * (2.4 + kick * 5.2);
  const amp = 0.08 + kick * 0.6;
  const swing = Math.sin(state.kickPhase) * amp;
  leftLeg.rotation.x = swing;
  rightLeg.rotation.x = -swing * 0.85;
  leftArm.rotation.x = -swing * 0.2;
  rightArm.rotation.x = swing * 0.2;
}

function updateCamera(dt) {
  const speed = state.velocity.length();
  const ff = freefallBlend(state.depth);

  tmp.copy(camOffset);
  tmp.z *= 1 + ff * 0.35 + Math.min(speed, 10) * 0.03;
  tmp.applyQuaternion(diver.quaternion);
  camPos.copy(diver.position).add(tmp);

  getForward(forward);
  lookTarget.copy(diver.position).add(forward.multiplyScalar(4.5 + speed * 0.25));
  lookTarget.y += -0.2 - ff * 0.5;

  if (!lookReady) {
    lookSmooth.copy(lookTarget);
    camera.position.copy(camPos);
    lookReady = true;
  } else {
    const posL = 4.4 + Math.min(speed, 8) * 0.12;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, camPos.x, posL, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, camPos.y, posL, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, camPos.z, posL, dt);
    lookSmooth.x = THREE.MathUtils.damp(lookSmooth.x, lookTarget.x, 5.5, dt);
    lookSmooth.y = THREE.MathUtils.damp(lookSmooth.y, lookTarget.y, 5.5, dt);
    lookSmooth.z = THREE.MathUtils.damp(lookSmooth.z, lookTarget.z, 5.5, dt);
  }
  camera.lookAt(lookSmooth);
  camera.fov = THREE.MathUtils.damp(camera.fov, 52 + Math.min(speed, 10) * 0.4 + ff * 2.5, 3, dt);
  camera.updateProjectionMatrix();
}

function updatePhysics(dt) {
  // Steer
  state.yaw -= input.steerX * STEER_RATE * dt;
  state.pitch += input.steerY * STEER_RATE * 0.85 * dt;
  state.pitch = THREE.MathUtils.clamp(state.pitch, -1.15, 1.35);
  applyDiverOrientation();

  const depth = Math.max(0, -diver.position.y);
  state.depth = depth;
  state.maxDepth = Math.max(state.maxDepth, depth);
  const ff = freefallBlend(depth);

  getForward(forward);
  const accel = tmp.set(0, 0, 0);

  // Thrust along facing (Laya-like — aim up + thrust to climb out of free-fall)
  if (input.thrust > 0.02) {
    const thrustScale = THREE.MathUtils.lerp(1, 0.72, ff); // sink helps descent; climb still works
    accel.addScaledVector(forward, THRUST_FORCE * input.thrust * thrustScale);
  }

  // Buoyancy on world up — clearer neutral → negative around ~22 m
  accel.y += buoyancyAt(depth);

  // Soft free-fall assist when pitched down deep (glide, not forced blackout)
  if (ff > 0 && state.pitch > 0.2) {
    accel.y -= ff * 2.4 * state.pitch;
  }

  state.velocity.addScaledVector(accel, dt);

  // Drag — slightly less in free-fall so negative buoyancy is felt when gliding
  const dragMul = (input.thrust > 0.05 ? 1 : 1.12) * THREE.MathUtils.lerp(1, 0.9, ff);
  const drag = DRAG * (1 + state.velocity.length() * 0.07) * dragMul;
  state.velocity.multiplyScalar(Math.max(0, 1 - drag * dt));
  if (state.velocity.length() > MAX_SPEED) {
    state.velocity.setLength(MAX_SPEED);
  }

  diver.position.addScaledVector(state.velocity, dt);

  // Soft surface
  if (diver.position.y > SURFACE_Y - 0.4) {
    diver.position.y = SURFACE_Y - 0.4;
    if (state.velocity.y > 0) state.velocity.y *= 0.15;
  }
  if (diver.position.y < -MAX_VISUAL_DEPTH) {
    diver.position.y = -MAX_VISUAL_DEPTH;
    if (state.velocity.y < 0) state.velocity.y = 0;
  }

  // Soft radial bounds
  const radial = Math.hypot(diver.position.x, diver.position.z);
  if (radial > 22) {
    const s = 22 / radial;
    diver.position.x *= s;
    diver.position.z *= s;
    state.velocity.x *= 0.5;
    state.velocity.z *= 0.5;
  }

  // Breath + mammalian dive reflex (feel, not medical sim)
  const underwater = diver.position.y < SURFACE_Y - 0.45;
  const thrusting = input.thrust > 0.08;
  if (underwater) {
    state.diveTime += dt;
    state.mdr = mdrLevel(depth, state.diveTime);
    const effort = 1 + input.thrust * 0.5;
    const spare = 1 - state.mdr * 0.32; // MDR O₂-sparing
    state.o2 -= O2_DRAIN_PER_SEC * effort * spare * dt;
    const urge = 1 - state.mdr * 0.18;
    state.co2 += CO2_RISE_PER_SEC * effort * urge * dt;
  } else {
    state.diveTime = Math.max(0, state.diveTime - dt * 1.8);
    state.mdr = THREE.MathUtils.damp(state.mdr, 0, 3.5, dt);
    state.o2 += O2_RECOVER_PER_SEC * dt;
    state.co2 -= CO2_RECOVER_PER_SEC * dt;
  }
  state.o2 = THREE.MathUtils.clamp(state.o2, 0, 1);
  state.co2 = THREE.MathUtils.clamp(state.co2, 0, 1);

  // HR feel: surface ~72 → MDR floor; thrust bumps it a bit
  const targetHr =
    THREE.MathUtils.lerp(HR_SURFACE, HR_MDR_FLOOR, state.mdr) +
    (thrusting && underwater ? 8 : 0) -
    state.co2 * 4;
  state.hr = THREE.MathUtils.damp(state.hr, targetHr, 2.2, dt);

  if (state.o2 <= 0) failDive();
}

function updateFx(dt) {
  atmosphere.updateFx(dt, state.time, diver.position);
}

const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  state.time += dt;

  if (state.playing && !state.dead) {
    pollKeyboard();
    updatePhysics(dt);
    updateDiverAnim(dt);
  } else if (!state.playing && !state.dead) {
    diver.position.y = -1.0 + Math.sin(state.time * 1.1) * 0.08;
    state.pitch = 0.25 + Math.sin(state.time * 0.7) * 0.05;
    state.yaw = Math.sin(state.time * 0.25) * 0.35;
    applyDiverOrientation();
    leftLeg.rotation.x = Math.sin(state.time * 1.4) * 0.08;
    rightLeg.rotation.x = -Math.sin(state.time * 1.4) * 0.08;
  }

  const depthNow = Math.max(0, -diver.position.y);
  atmosphere.update(depthNow, diver.position);
  updateCamera(dt);
  updateFx(dt);
  updateHud();
  if (audioBed.started) audioBed.update(depthNow);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

atmosphere.update(1, diver.position);
applyDiverOrientation();
updateCamera(1);
frame();
