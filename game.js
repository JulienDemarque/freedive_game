import * as THREE from "three";
import {
  SURFACE_Y,
  MAX_VISUAL_DEPTH,
  HR_SURFACE,
  CAM_OFFSET,
  clamp,
  lerp,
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
renderer.setClearColor(0x6eb8bc, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x6eb8bc, 0.024);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 260);
camera.position.set(0, 2.4, 5.2);

const hemi = new THREE.HemisphereLight(0xb8f0ea, 0x041820, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xe8fff8, 1.25);
sun.position.set(10, 48, 8);
scene.add(sun);
const deepFill = new THREE.AmbientLight(0x061018, 0.18);
scene.add(deepFill);
const shaftLight = new THREE.PointLight(0xc8fff4, 1.5, 60, 1.5);
shaftLight.position.set(0, 3, 4);
scene.add(shaftLight);

// ========== WORLD ==========
function makeGradientTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#c8f7f0");
  grad.addColorStop(0.06, "#6ecfd0");
  grad.addColorStop(0.18, "#2a9aaa");
  grad.addColorStop(0.38, "#145870");
  grad.addColorStop(0.58, "#0a3048");
  grad.addColorStop(0.78, "#051828");
  grad.addColorStop(1, "#010308");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const waterGroup = new THREE.Group();
scene.add(waterGroup);

const column = new THREE.Mesh(
  new THREE.CylinderGeometry(32, 40, 130, 56, 1, true),
  new THREE.MeshBasicMaterial({
    map: makeGradientTexture(),
    side: THREE.BackSide,
    fog: false,
  })
);
column.position.y = -62;
waterGroup.add(column);

const surface = new THREE.Mesh(
  new THREE.CircleGeometry(48, 64),
  new THREE.MeshBasicMaterial({
    color: 0xc8fff8,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
);
surface.rotation.x = -Math.PI / 2;
surface.position.y = SURFACE_Y + 0.04;
scene.add(surface);

// Caustic plane (animated texture)
function makeCausticTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(200,255,245,${0.04 + Math.random() * 0.08})`;
    g.beginPath();
    g.ellipse(
      Math.random() * 128,
      Math.random() * 128,
      4 + Math.random() * 14,
      2 + Math.random() * 6,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const causticTex = makeCausticTexture();
const causticPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshBasicMaterial({
    map: causticTex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
causticPlane.rotation.x = -Math.PI / 2;
causticPlane.position.y = -0.6;
scene.add(causticPlane);

// Soft caustic discs
const causticGroup = new THREE.Group();
scene.add(causticGroup);
for (let i = 0; i < 16; i++) {
  const r = 1.0 + Math.random() * 2.6;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(r, 20),
    new THREE.MeshBasicMaterial({
      color: 0xd7fff8,
      transparent: true,
      opacity: 0.05 + Math.random() * 0.06,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.set((Math.random() - 0.5) * 22, -0.4 - Math.random() * 12, (Math.random() - 0.5) * 22);
  disc.userData = {
    baseY: disc.position.y,
    baseOpacity: disc.material.opacity,
    speed: 0.18 + Math.random() * 0.4,
    phase: Math.random() * Math.PI * 2,
  };
  causticGroup.add(disc);
}

// God-ray shafts
const shaftGroup = new THREE.Group();
scene.add(shaftGroup);
for (let i = 0; i < 9; i++) {
  const h = 12 + Math.random() * 18;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 1.4 + Math.random(), h, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xe8fff8,
      transparent: true,
      opacity: 0.04 + Math.random() * 0.035,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  shaft.position.set((Math.random() - 0.5) * 16, -h * 0.42, (Math.random() - 0.5) * 16);
  shaft.userData = {
    baseOpacity: shaft.material.opacity,
    sway: 0.06 + Math.random() * 0.1,
    phase: Math.random() * Math.PI * 2,
  };
  shaftGroup.add(shaft);
}

// Seabed relief
const seabed = new THREE.Group();
scene.add(seabed);
const bedMat = new THREE.MeshStandardMaterial({
  color: 0x0c2430,
  roughness: 0.95,
  metalness: 0.05,
  flatShading: true,
});
// Mid-column ledges + deep rocks (readable during a normal dive, not only at 80 m)
for (let i = 0; i < 36; i++) {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.9 + Math.random() * 2.4, 0),
    bedMat
  );
  const ang = Math.random() * Math.PI * 2;
  const rad = 8 + Math.random() * 20;
  const y = -12 - Math.random() * 55; // spread through the water column
  rock.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
  rock.rotation.set(Math.random(), Math.random(), Math.random());
  rock.scale.set(1 + Math.random(), 0.45 + Math.random() * 0.9, 1 + Math.random());
  seabed.add(rock);
}
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(52, 48),
  new THREE.MeshStandardMaterial({ color: 0x050e14, roughness: 1, metalness: 0 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -92;
seabed.add(floor);

// Kelp strands
const kelpGroup = new THREE.Group();
scene.add(kelpGroup);
const kelpMat = new THREE.MeshStandardMaterial({
  color: 0x1a5a48,
  roughness: 0.7,
  metalness: 0.05,
  flatShading: true,
});
for (let i = 0; i < 26; i++) {
  const strand = new THREE.Group();
  const ang = Math.random() * Math.PI * 2;
  const rad = 7 + Math.random() * 16;
  // Root depths ~12–45 m so kelp shows mid-dive
  strand.position.set(Math.cos(ang) * rad, -12 - Math.random() * 33, Math.sin(ang) * rad);
  const segments = 5 + Math.floor(Math.random() * 4);
  let y = 0;
  for (let s = 0; s < segments; s++) {
    const leaf = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.12 + Math.random() * 0.08, 2.2 + Math.random(), 3, 6),
      kelpMat
    );
    leaf.position.y = y + 1.2;
    leaf.rotation.z = (Math.random() - 0.5) * 0.4;
    leaf.rotation.x = (Math.random() - 0.5) * 0.2;
    strand.add(leaf);
    y += 2.1;
  }
  strand.userData = { phase: Math.random() * Math.PI * 2, sway: 0.3 + Math.random() * 0.5 };
  kelpGroup.add(strand);
}

// Soft fish silhouettes
const fishGroup = new THREE.Group();
scene.add(fishGroup);
const fishMat = new THREE.MeshBasicMaterial({
  color: 0x7ecad8,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
});
for (let i = 0; i < 14; i++) {
  const fish = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 5), fishMat.clone());
  fish.rotation.z = -Math.PI / 2;
  fish.position.set(
    (Math.random() - 0.5) * 24,
    -8 - Math.random() * 55,
    (Math.random() - 0.5) * 24
  );
  fish.userData = {
    speed: 0.6 + Math.random() * 1.4,
    radius: 4 + Math.random() * 10,
    phase: Math.random() * Math.PI * 2,
    baseY: fish.position.y,
  };
  fishGroup.add(fish);
}

// Particles
const particleCount = 1200;
const pPos = new Float32Array(particleCount * 3);
for (let i = 0; i < particleCount; i++) {
  pPos[i * 3] = (Math.random() - 0.5) * 48;
  pPos[i * 3 + 1] = -Math.random() * 100;
  pPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
}
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
const particles = new THREE.Points(
  pGeo,
  new THREE.PointsMaterial({
    color: 0xd8f6f4,
    size: 0.07,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })
);
scene.add(particles);

for (let d = 10; d <= 70; d += 10) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(11 + d * 0.04, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0x7ecad0, transparent: true, opacity: 0.1 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -d;
  scene.add(ring);
}

// ========== DIVER ==========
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
  resetDive();
});
retryBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  resetDive();
});

// Atmosphere helpers stay here until src/atmosphere/ lands (FG-5).
function depthFactor(depth) {
  const linear = clamp(depth / MAX_VISUAL_DEPTH, 0, 1);
  return Math.pow(linear, 0.7);
}

function lerpChannel(a, b, t) {
  return Math.round(lerp(a, b, t));
}

function updateAtmosphere(depth) {
  const t = depthFactor(depth);
  const r = lerpChannel(0x6e, 0x01, t);
  const g = lerpChannel(0xb8, 0x06, Math.pow(t, 0.9));
  const b = lerpChannel(0xbc, 0x10, Math.pow(t, 0.75));
  const color = (r << 16) | (g << 8) | b;
  scene.fog.color.setHex(color);
  renderer.setClearColor(color, 1);

  const fogT = THREE.MathUtils.smoothstep(depth, 2, 55);
  const abyss = THREE.MathUtils.smoothstep(depth, 50, 85);
  scene.fog.density = THREE.MathUtils.lerp(0.016, 0.058, fogT) * (1 - abyss * 0.2);

  hemi.intensity = THREE.MathUtils.lerp(1.0, 0.18, t);
  sun.intensity = THREE.MathUtils.lerp(1.4, 0.08, Math.pow(t, 0.85));
  // Keep a readable floor of light so the diver never vanishes into pure black
  deepFill.intensity = THREE.MathUtils.lerp(0.1, 0.55, t);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 0.72, t);
  shaftLight.intensity = THREE.MathUtils.lerp(1.7, 0, THREE.MathUtils.clamp(depth / 26, 0, 1));

  surface.material.opacity = THREE.MathUtils.lerp(0.45, 0.01, Math.min(1, depth / 20));
  causticPlane.material.opacity = THREE.MathUtils.lerp(0.25, 0, Math.min(1, depth / 16));
  causticPlane.visible = depth < 18;
  particles.material.opacity = THREE.MathUtils.lerp(0.55, 0.12, t);

  const causticFade = THREE.MathUtils.clamp(1 - depth / 16, 0, 1);
  for (const disc of causticGroup.children) {
    disc.material.opacity = disc.userData.baseOpacity * causticFade;
    disc.visible = causticFade > 0.02;
  }
  const shaftFade = THREE.MathUtils.clamp(1 - depth / 22, 0, 1);
  for (const shaft of shaftGroup.children) {
    shaft.material.opacity = shaft.userData.baseOpacity * shaftFade;
    shaft.visible = shaftFade > 0.02;
  }

  for (const fish of fishGroup.children) {
    fish.material.opacity = THREE.MathUtils.lerp(0.35, 0.08, t);
  }
}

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
  causticTex.offset.x = (causticTex.offset.x + dt * 0.03) % 1;
  causticTex.offset.y = (causticTex.offset.y + dt * 0.02) % 1;
  causticPlane.position.x = diver.position.x * 0.15;
  causticPlane.position.z = diver.position.z * 0.15;

  for (const disc of causticGroup.children) {
    const u = disc.userData;
    disc.position.y = u.baseY + Math.sin(state.time * u.speed + u.phase) * 0.3;
    disc.rotation.z = state.time * 0.04 + u.phase;
  }
  for (const shaft of shaftGroup.children) {
    const u = shaft.userData;
    shaft.rotation.z = Math.sin(state.time * u.sway + u.phase) * 0.05;
  }
  for (const strand of kelpGroup.children) {
    const u = strand.userData;
    strand.rotation.z = Math.sin(state.time * u.sway + u.phase) * 0.12;
    strand.rotation.x = Math.cos(state.time * u.sway * 0.7 + u.phase) * 0.08;
  }
  for (const fish of fishGroup.children) {
    const u = fish.userData;
    const a = state.time * u.speed * 0.25 + u.phase;
    fish.position.x = Math.cos(a) * u.radius;
    fish.position.z = Math.sin(a) * u.radius;
    fish.position.y = u.baseY + Math.sin(a * 2) * 0.6;
    fish.rotation.y = -a + Math.PI / 2;
  }

  const arr = particles.geometry.attributes.position.array;
  for (let i = 0; i < particleCount; i++) {
    arr[i * 3 + 1] += dt * 0.12;
    if (arr[i * 3 + 1] > 2) arr[i * 3 + 1] = -100;
  }
  particles.geometry.attributes.position.needsUpdate = true;

  // Keep world interest near diver horizontally
  kelpGroup.position.x = THREE.MathUtils.damp(kelpGroup.position.x, diver.position.x * 0.3, 1, dt);
  kelpGroup.position.z = THREE.MathUtils.damp(kelpGroup.position.z, diver.position.z * 0.3, 1, dt);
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

  updateAtmosphere(Math.max(0, -diver.position.y));
  updateCamera(dt);
  updateFx(dt);
  updateHud();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

updateAtmosphere(1);
applyDiverOrientation();
updateCamera(1);
frame();
