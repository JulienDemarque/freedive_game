import * as THREE from "three";
import { createAtmosphere, createAudioBed } from "./src/atmosphere/index.js";
import {
  SURFACE_Y,
  MAX_VISUAL_DEPTH,
  HR_SURFACE,
  CAM_OFFSET,
  createInputState,
  stickFromPointer,
  thrustFromPointer,
  keyboardAxes,
  clearAxes,
  bindHud,
  setStickVisual,
  setThrustVisual,
  updateHud as refreshHud,
  stepSteer,
  integrateVelocity,
  clampVerticalBounds,
  clampRadialBounds,
  isUnderwater,
  stepBreath,
  updateOverTheShoulderCamera,
} from "./src/core/index.js";

// Tunables / buoyancy / breath live in src/core — see docs/freedive-physics.md
// and docs/game-tuning.md (cruise ≪ 6 m/s; lung compression floors at RV).

// --- DOM / HUD ---
const canvas = document.getElementById("c");
const hud = bindHud();
const {
  speedReadout,
  hint,
  fail,
  failDepth,
  touchHint,
  controlsEl,
  startBtn,
  retryBtn,
} = hud;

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

const input = createInputState();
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

// Camera helpers (OTS — framing math lives in src/core/camera.js)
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
  setStickVisual(hud, 0, 0);
  setThrustVisual(hud, 0);
  updateHud();
}

function failDive() {
  state.dead = true;
  state.playing = false;
  input.thrust = 0;
  setThrustVisual(hud, 0);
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

function updateHud() {
  refreshHud(hud, {
    o2: state.o2,
    co2: state.co2,
    hr: state.hr,
    mdr: state.mdr,
    depth: state.depth,
    speed: state.velocity.length(),
  });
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
  lookReady = updateOverTheShoulderCamera({
    camera,
    diverPosition: diver.position,
    diverQuaternion: diver.quaternion,
    forward,
    velocityLength: state.velocity.length(),
    depth: state.depth,
    dt,
    lookReady,
    camOffset: CAM_OFFSET,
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
  integrateVelocity({
    velocity: state.velocity,
    forward,
    thrust: input.thrust,
    depth,
    pitch: state.pitch,
    dt,
    tmp,
  });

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
