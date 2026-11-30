import * as THREE from "three";

const canvas = document.getElementById("c");
const o2Fill = document.getElementById("o2-fill");
const depthEl = document.getElementById("depth-m");
const hint = document.getElementById("hint");
const fail = document.getElementById("fail");
const failDepth = document.getElementById("fail-depth");
const touchHint = document.getElementById("touch-hint");
const startBtn = document.getElementById("start-btn");
const retryBtn = document.getElementById("retry-btn");

const SURFACE_Y = 0;
const FREEFALL_DEPTH = 22; // meters — soft free-fall threshold
const MAX_VISUAL_DEPTH = 90;
const O2_DRAIN_PER_SEC = 0.045; // ~22s full dive if continuous
const O2_RECOVER_PER_SEC = 0.22;
const KICK_FORCE = 9.5;
const BUOYANCY_SURFACE = 3.2;
const BUOYANCY_DEEP = -4.8; // negative = sinks
const DRAG = 1.35;
const MAX_SPEED = 14;

const state = {
  playing: false,
  dead: false,
  kicking: false,
  o2: 1,
  depth: 0,
  maxDepth: 0,
  vy: 0,
  kickPhase: 0,
  time: 0,
};

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x7ec8c3, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x7ec8c3, 0.028);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 220);
camera.position.set(0, 2.4, 5.2);

const hemi = new THREE.HemisphereLight(0xb8f0ea, 0x062a3a, 0.85);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xe8fff8, 1.15);
sun.position.set(8, 40, 12);
scene.add(sun);

const deepFill = new THREE.AmbientLight(0x061018, 0.15);
scene.add(deepFill);

// --- Ocean column ---
const waterGroup = new THREE.Group();
scene.add(waterGroup);

function makeGradientTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#9fe8df");
  grad.addColorStop(0.12, "#3aa8b8");
  grad.addColorStop(0.35, "#14607a");
  grad.addColorStop(0.65, "#0a2f45");
  grad.addColorStop(1, "#02060c");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const columnGeo = new THREE.CylinderGeometry(28, 34, 120, 48, 1, true);
const columnMat = new THREE.MeshBasicMaterial({
  map: makeGradientTexture(),
  side: THREE.BackSide,
  fog: false,
});
const column = new THREE.Mesh(columnGeo, columnMat);
column.position.y = -58;
waterGroup.add(column);

// Surface plane (looking up from below)
const surfaceGeo = new THREE.CircleGeometry(40, 48);
const surfaceMat = new THREE.MeshBasicMaterial({
  color: 0xb6fff4,
  transparent: true,
  opacity: 0.35,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const surface = new THREE.Mesh(surfaceGeo, surfaceMat);
surface.rotation.x = -Math.PI / 2;
surface.position.y = SURFACE_Y + 0.02;
scene.add(surface);

// Soft caustic-ish light discs near surface
const causticGroup = new THREE.Group();
scene.add(causticGroup);
for (let i = 0; i < 12; i++) {
  const r = 1.2 + Math.random() * 2.4;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(r, 24),
    new THREE.MeshBasicMaterial({
      color: 0xd7fff8,
      transparent: true,
      opacity: 0.06 + Math.random() * 0.05,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(
    (Math.random() - 0.5) * 18,
    -0.4 - Math.random() * 8,
    (Math.random() - 0.5) * 18
  );
  disc.userData = {
    baseY: disc.position.y,
    speed: 0.2 + Math.random() * 0.4,
    phase: Math.random() * Math.PI * 2,
  };
  causticGroup.add(disc);
}

// Particulates / marine snow
const particleCount = 900;
const pPos = new Float32Array(particleCount * 3);
for (let i = 0; i < particleCount; i++) {
  pPos[i * 3] = (Math.random() - 0.5) * 40;
  pPos[i * 3 + 1] = -Math.random() * 100;
  pPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
}
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
const particles = new THREE.Points(
  pGeo,
  new THREE.PointsMaterial({
    color: 0xcdeff0,
    size: 0.08,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  })
);
scene.add(particles);

// Soft depth markers (rings)
for (let d = 10; d <= 70; d += 10) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(10 + d * 0.05, 0.04, 8, 48),
    new THREE.MeshBasicMaterial({
      color: 0x7ecad0,
      transparent: true,
      opacity: 0.12,
    })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -d;
  scene.add(ring);
}

// --- Diver (simple stylized mesh) ---
const diver = new THREE.Group();
scene.add(diver);

const skin = new THREE.MeshStandardMaterial({
  color: 0xc48a6a,
  roughness: 0.7,
  metalness: 0.05,
});
const suit = new THREE.MeshStandardMaterial({
  color: 0x1b3a48,
  roughness: 0.55,
  metalness: 0.1,
});
const accent = new THREE.MeshStandardMaterial({
  color: 0x2ec4b6,
  roughness: 0.4,
  metalness: 0.2,
});
const finMat = new THREE.MeshStandardMaterial({
  color: 0x16323c,
  roughness: 0.45,
  metalness: 0.15,
});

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

// Arms
const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.35, 4, 8), suit);
leftArm.position.set(-0.38, 0.25, 0.05);
leftArm.rotation.z = 0.35;
diver.add(leftArm);
const rightArm = leftArm.clone();
rightArm.position.x = 0.38;
rightArm.rotation.z = -0.35;
diver.add(rightArm);

// Legs + fins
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

diver.position.set(0, -0.8, 0);
diver.rotation.x = 0.15; // slight head-down dive posture

// Camera follow offsets (over-the-shoulder)
const camOffset = new THREE.Vector3(0.55, 1.15, 3.6);
const lookOffset = new THREE.Vector3(0.1, 0.2, -4.5);
const camPos = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const tmp = new THREE.Vector3();

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

function setKicking(on) {
  state.kicking = on && state.playing && !state.dead;
  document.body.classList.toggle("kicking", state.kicking);
}

function onPointerDown(e) {
  e.preventDefault();
  if (!state.playing || state.dead) return;
  setKicking(true);
}
function onPointerUp(e) {
  e.preventDefault();
  setKicking(false);
}

canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
window.addEventListener("pointerup", onPointerUp, { passive: false });
window.addEventListener("pointercancel", onPointerUp, { passive: false });
window.addEventListener("blur", () => setKicking(false));

// Keyboard for desktop testing
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" || e.code === "ArrowDown") {
    e.preventDefault();
    setKicking(true);
  }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "Space" || e.code === "ArrowDown") {
    e.preventDefault();
    setKicking(false);
  }
});

function resetDive() {
  state.playing = true;
  state.dead = false;
  state.o2 = 1;
  state.depth = 0.8;
  state.maxDepth = 0.8;
  state.vy = -0.4;
  state.kickPhase = 0;
  diver.position.set(0, -0.8, 0);
  diver.rotation.set(0.2, 0, 0);
  hint.classList.add("hidden");
  fail.classList.add("hidden");
  touchHint.classList.remove("hidden");
  setKicking(false);
  updateHud();
}

function failDive() {
  state.dead = true;
  state.playing = false;
  setKicking(false);
  failDepth.textContent = state.maxDepth.toFixed(1);
  fail.classList.remove("hidden");
  touchHint.classList.add("hidden");
}

startBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  resetDive();
});
retryBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  resetDive();
});

function depthFactor(depth) {
  // 0 at surface → 1 deep
  return THREE.MathUtils.clamp(depth / MAX_VISUAL_DEPTH, 0, 1);
}

function freefallBlend(depth) {
  // Soft ramp into free-fall after threshold
  return THREE.MathUtils.smoothstep(depth, FREEFALL_DEPTH - 4, FREEFALL_DEPTH + 8);
}

function updateAtmosphere(depth) {
  const t = depthFactor(depth);
  const r = THREE.MathUtils.lerp(0x7e, 0x02, t);
  const g = THREE.MathUtils.lerp(0xc8, 0x06, t);
  const b = THREE.MathUtils.lerp(0xc3, 0x0c, Math.pow(t, 0.85));
  const color = (r << 16) | (g << 8) | b;
  scene.fog.color.setHex(color);
  renderer.setClearColor(color, 1);
  // denser fog deeper
  scene.fog.density = THREE.MathUtils.lerp(0.022, 0.055, t);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.12, t);
  sun.intensity = THREE.MathUtils.lerp(1.2, 0.05, t);
  deepFill.intensity = THREE.MathUtils.lerp(0.08, 0.35, t);
  surface.material.opacity = THREE.MathUtils.lerp(0.4, 0.02, Math.min(1, depth / 25));
  particles.material.opacity = THREE.MathUtils.lerp(0.5, 0.18, t);
}

function updateHud() {
  const pct = THREE.MathUtils.clamp(state.o2, 0, 1);
  o2Fill.style.transform = `scaleX(${pct})`;
  o2Fill.classList.toggle("low", pct < 0.28);
  depthEl.textContent = state.depth.toFixed(1);
}

function updateDiverAnim(dt) {
  const kick = state.kicking ? 1 : 0;
  state.kickPhase += dt * (4.5 + kick * 6);
  const amp = 0.15 + kick * 0.55;
  const swing = Math.sin(state.kickPhase) * amp;
  leftLeg.rotation.x = swing;
  rightLeg.rotation.x = -swing * 0.85;
  leftArm.rotation.x = -swing * 0.25;
  rightArm.rotation.x = swing * 0.25;

  // Pitch: more horizontal when gliding deep, nose down when kicking
  const targetPitch = THREE.MathUtils.lerp(0.05, 0.55, kick) + freefallBlend(state.depth) * 0.25;
  diver.rotation.x = THREE.MathUtils.damp(diver.rotation.x, targetPitch, 4, dt);
  // slight roll while kicking
  const targetRoll = Math.sin(state.kickPhase * 0.5) * kick * 0.08;
  diver.rotation.z = THREE.MathUtils.damp(diver.rotation.z, targetRoll, 5, dt);
}

function updateCamera(dt) {
  // Over-the-shoulder: offset in diver local space, ease toward target
  tmp.copy(camOffset);
  tmp.applyQuaternion(diver.quaternion);
  camPos.copy(diver.position).add(tmp);
  // when deep / freefalling, pull camera a bit farther back
  const pull = 1 + freefallBlend(state.depth) * 0.35;
  camPos.z = diver.position.z + camOffset.z * pull;

  lookAt.copy(diver.position).add(lookOffset);
  lookAt.y += -0.2 - freefallBlend(state.depth) * 0.8;

  camera.position.x = THREE.MathUtils.damp(camera.position.x, camPos.x, 3.5, dt);
  camera.position.y = THREE.MathUtils.damp(camera.position.y, camPos.y, 3.5, dt);
  camera.position.z = THREE.MathUtils.damp(camera.position.z, camPos.z, 3.5, dt);
  camera.lookAt(lookAt);
}

function updatePhysics(dt) {
  const depth = Math.max(0, -diver.position.y);
  state.depth = depth;
  state.maxDepth = Math.max(state.maxDepth, depth);

  const ff = freefallBlend(depth);
  const buoyancy = THREE.MathUtils.lerp(BUOYANCY_SURFACE, BUOYANCY_DEEP, ff);

  let ax = 0;
  // kick pushes deeper (negative Y)
  if (state.kicking) {
    // in freefall, less kick needed — still helps a bit
    const kickScale = THREE.MathUtils.lerp(1, 0.35, ff);
    ax -= KICK_FORCE * kickScale;
  }
  ax += buoyancy;

  state.vy += ax * dt;
  // quadratic-ish drag
  const drag = DRAG * (1 + Math.abs(state.vy) * 0.08);
  state.vy -= state.vy * drag * dt;
  state.vy = THREE.MathUtils.clamp(state.vy, -MAX_SPEED, MAX_SPEED * 0.65);

  diver.position.y += state.vy * dt;

  // Soft surface clamp — can't leave water much
  if (diver.position.y > SURFACE_Y - 0.35) {
    diver.position.y = SURFACE_Y - 0.35;
    if (state.vy > 0) state.vy *= 0.2;
  }

  // Soft bottom
  if (diver.position.y < -MAX_VISUAL_DEPTH) {
    diver.position.y = -MAX_VISUAL_DEPTH;
    if (state.vy < 0) state.vy = 0;
  }

  // Slight horizontal drift for life
  diver.position.x = Math.sin(state.time * 0.35) * 0.15;
  diver.position.z = Math.cos(state.time * 0.22) * 0.1;

  // Breath
  const underwater = diver.position.y < SURFACE_Y - 0.4;
  if (underwater) {
    // drain faster when kicking hard
    const effort = state.kicking ? 1.35 : 1;
    state.o2 -= O2_DRAIN_PER_SEC * effort * dt;
  } else {
    state.o2 += O2_RECOVER_PER_SEC * dt;
  }
  state.o2 = THREE.MathUtils.clamp(state.o2, 0, 1);

  if (state.o2 <= 0) {
    failDive();
  }
}

function updateFx(dt) {
  for (const disc of causticGroup.children) {
    const u = disc.userData;
    disc.position.y = u.baseY + Math.sin(state.time * u.speed + u.phase) * 0.35;
    disc.rotation.z = state.time * 0.05 + u.phase;
  }
  // drift particles slowly upward relative to diver
  const arr = particles.geometry.attributes.position.array;
  for (let i = 0; i < particleCount; i++) {
    arr[i * 3 + 1] += dt * 0.15;
    if (arr[i * 3 + 1] > 2) arr[i * 3 + 1] = -100;
  }
  particles.geometry.attributes.position.needsUpdate = true;
}

const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  state.time += dt;

  if (state.playing && !state.dead) {
    updatePhysics(dt);
    updateDiverAnim(dt);
  } else if (!state.playing && !state.dead) {
    // idle bob at surface before start
    diver.position.y = -0.7 + Math.sin(state.time * 1.2) * 0.08;
    diver.rotation.x = 0.12 + Math.sin(state.time * 0.8) * 0.04;
    leftLeg.rotation.x = Math.sin(state.time * 1.5) * 0.08;
    rightLeg.rotation.x = -Math.sin(state.time * 1.5) * 0.08;
  }

  updateAtmosphere(Math.max(0, -diver.position.y));
  updateCamera(dt);
  updateFx(dt);
  updateHud();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Initial camera framing
updateAtmosphere(0.8);
updateCamera(1);
frame();
