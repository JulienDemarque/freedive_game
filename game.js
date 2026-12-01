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
const KICK_IMPULSE = 28; // shove at each fin peak while holding
const KICK_SUSTAIN = 5.5; // coast force between peaks (avg ≈ prior continuous kick)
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
  lastKickCrest: -1,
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

// Soft shaft from the surface — intensity falls with depth
const shaftLight = new THREE.PointLight(0xc8fff4, 1.4, 55, 1.6);
shaftLight.position.set(0, 2.5, 2);
scene.add(shaftLight);

// --- Ocean column ---
const waterGroup = new THREE.Group();
scene.add(waterGroup);

function makeGradientTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#b6f2ea");
  grad.addColorStop(0.08, "#5ec4c8");
  grad.addColorStop(0.22, "#2a8aaa");
  grad.addColorStop(0.4, "#14607a");
  grad.addColorStop(0.62, "#0a2f45");
  grad.addColorStop(0.82, "#041420");
  grad.addColorStop(1, "#01040a");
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
for (let i = 0; i < 18; i++) {
  const r = 1.0 + Math.random() * 2.8;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(r, 24),
    new THREE.MeshBasicMaterial({
      color: 0xd7fff8,
      transparent: true,
      opacity: 0.05 + Math.random() * 0.07,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(
    (Math.random() - 0.5) * 20,
    -0.3 - Math.random() * 14,
    (Math.random() - 0.5) * 20
  );
  disc.userData = {
    baseY: disc.position.y,
    baseOpacity: disc.material.opacity,
    speed: 0.18 + Math.random() * 0.45,
    phase: Math.random() * Math.PI * 2,
    drift: 0.4 + Math.random() * 0.8,
  };
  causticGroup.add(disc);
}

// Vertical god-ray shafts (near surface only)
const shaftGroup = new THREE.Group();
scene.add(shaftGroup);
for (let i = 0; i < 7; i++) {
  const h = 10 + Math.random() * 16;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 1.1 + Math.random() * 0.9, h, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xdffff8,
      transparent: true,
      opacity: 0.035 + Math.random() * 0.03,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  shaft.position.set(
    (Math.random() - 0.5) * 14,
    -h * 0.45 - Math.random() * 2,
    (Math.random() - 0.5) * 14
  );
  shaft.userData = {
    baseOpacity: shaft.material.opacity,
    sway: 0.08 + Math.random() * 0.12,
    phase: Math.random() * Math.PI * 2,
  };
  shaftGroup.add(shaft);
}

// Particulates / marine snow
const particleCount = 1100;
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

// Camera follow (over-the-shoulder) — spring toward local offset + velocity look-ahead
const camOffset = new THREE.Vector3(0.62, 1.05, 3.85);
const lookOffset = new THREE.Vector3(0.15, 0.15, -5.2);
const camPos = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const lookSmooth = new THREE.Vector3();
const tmp = new THREE.Vector3();
const velAhead = new THREE.Vector3();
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

function setKicking(on) {
  state.kicking = on && state.playing && !state.dead;
  document.body.classList.toggle("kicking", state.kicking);
  if (state.kicking) {
    // Reset crest tracking so the next fin peak fires an impulse promptly
    state.lastKickCrest = -1;
  }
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
  state.lastKickCrest = -1;
  lookReady = false;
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
  // Non-linear: linger in turquoise, then drop toward abyss
  const linear = THREE.MathUtils.clamp(depth / MAX_VISUAL_DEPTH, 0, 1);
  return Math.pow(linear, 0.72);
}

function freefallBlend(depth) {
  // Soft ramp into free-fall after threshold
  return THREE.MathUtils.smoothstep(depth, FREEFALL_DEPTH - 4, FREEFALL_DEPTH + 8);
}

function lerpChannel(a, b, t) {
  return Math.round(THREE.MathUtils.lerp(a, b, t));
}

function updateAtmosphere(depth) {
  const t = depthFactor(depth);
  // Shallow turquoise → mid cobalt → deep near-black with a cool bias
  const r = lerpChannel(0x7e, 0x01, t);
  const g = lerpChannel(0xc8, 0x05, Math.pow(t, 0.9));
  const b = lerpChannel(0xc3, 0x0e, Math.pow(t, 0.75));
  const color = (r << 16) | (g << 8) | b;
  scene.fog.color.setHex(color);
  renderer.setClearColor(color, 1);

  // Density: clear near surface, thick mid-water, slightly thinner abyss (void feel)
  const fogT = THREE.MathUtils.smoothstep(depth, 2, 55);
  const abyss = THREE.MathUtils.smoothstep(depth, 50, 85);
  scene.fog.density = THREE.MathUtils.lerp(0.018, 0.062, fogT) * (1 - abyss * 0.18);

  hemi.intensity = THREE.MathUtils.lerp(0.95, 0.08, t);
  hemi.color.setRGB(
    THREE.MathUtils.lerp(0.72, 0.12, t),
    THREE.MathUtils.lerp(0.94, 0.22, t),
    THREE.MathUtils.lerp(0.92, 0.32, t)
  );
  sun.intensity = THREE.MathUtils.lerp(1.35, 0.03, Math.pow(t, 0.85));
  deepFill.intensity = THREE.MathUtils.lerp(0.06, 0.42, t);

  // Surface shaft follows the column and fades with depth
  shaftLight.position.y = SURFACE_Y + 2.5;
  shaftLight.intensity = THREE.MathUtils.lerp(1.6, 0.0, THREE.MathUtils.clamp(depth / 28, 0, 1));
  shaftLight.distance = THREE.MathUtils.lerp(55, 18, t);

  surface.material.opacity = THREE.MathUtils.lerp(0.42, 0.015, Math.min(1, depth / 22));
  particles.material.opacity = THREE.MathUtils.lerp(0.55, 0.14, t);
  particles.material.size = THREE.MathUtils.lerp(0.09, 0.045, t);

  const causticFade = THREE.MathUtils.clamp(1 - depth / 18, 0, 1);
  for (const disc of causticGroup.children) {
    disc.material.opacity = disc.userData.baseOpacity * causticFade;
    disc.visible = causticFade > 0.02;
  }
  const shaftFade = THREE.MathUtils.clamp(1 - depth / 24, 0, 1);
  for (const shaft of shaftGroup.children) {
    shaft.material.opacity = shaft.userData.baseOpacity * shaftFade;
    shaft.visible = shaftFade > 0.02;
  }
}

function updateHud() {
  const pct = THREE.MathUtils.clamp(state.o2, 0, 1);
  o2Fill.style.transform = `scaleX(${pct})`;
  o2Fill.classList.toggle("low", pct < 0.28);
  depthEl.textContent = state.depth.toFixed(1);
}

function updateDiverAnim(dt) {
  const kick = state.kicking ? 1 : 0;
  // Hold: strong kick cadence; release: slow glide flutter
  const cadence = kick ? 5.8 : 2.2;
  state.kickPhase += dt * cadence;
  const amp = 0.1 + kick * 0.62;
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
  const ff = freefallBlend(state.depth);
  const speed = Math.abs(state.vy);
  const diveSign = state.vy < 0 ? 1 : -0.35;

  // Shoulder offset in diver space; pull back when deep / fast
  tmp.copy(camOffset);
  tmp.z *= 1 + ff * 0.4 + Math.min(speed, 10) * 0.025;
  tmp.y += ff * 0.15;
  tmp.applyQuaternion(diver.quaternion);
  camPos.copy(diver.position).add(tmp);

  // Look ahead along dive direction so the camera leads the motion
  velAhead.set(0, -diveSign * (0.6 + speed * 0.18 + ff * 1.1), 0);
  lookTarget.copy(diver.position).add(lookOffset).add(velAhead);
  lookTarget.x += diver.position.x * 0.2;

  if (!lookReady) {
    lookSmooth.copy(lookTarget);
    camera.position.copy(camPos);
    lookReady = true;
  } else {
    // Slightly laggy follow — cinematic, still readable character
    const posLambda = 4.2 + Math.min(speed, 8) * 0.15;
    const lookLambda = 5.5;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, camPos.x, posLambda, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, camPos.y, posLambda, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, camPos.z, posLambda, dt);
    lookSmooth.x = THREE.MathUtils.damp(lookSmooth.x, lookTarget.x, lookLambda, dt);
    lookSmooth.y = THREE.MathUtils.damp(lookSmooth.y, lookTarget.y, lookLambda, dt);
    lookSmooth.z = THREE.MathUtils.damp(lookSmooth.z, lookTarget.z, lookLambda, dt);
  }

  camera.lookAt(lookSmooth);
  // Subtle FOV breathe with speed / depth
  const targetFov = 52 + Math.min(speed, 10) * 0.35 + ff * 3;
  camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 3, dt);
  camera.updateProjectionMatrix();
}

function updatePhysics(dt) {
  const depth = Math.max(0, -diver.position.y);
  state.depth = depth;
  state.maxDepth = Math.max(state.maxDepth, depth);

  const ff = freefallBlend(depth);
  const buoyancy = THREE.MathUtils.lerp(BUOYANCY_SURFACE, BUOYANCY_DEEP, ff);

  let ax = buoyancy;

  if (state.kicking) {
    // Impulse on each fin crest — readable kick timing, then light sustain
    const crest = Math.floor((state.kickPhase + Math.PI * 0.5) / Math.PI);
    const kickScale = THREE.MathUtils.lerp(1, 0.4, ff);
    if (crest !== state.lastKickCrest) {
      state.lastKickCrest = crest;
      state.vy -= KICK_IMPULSE * kickScale * 0.085; // discrete shove
    }
    ax -= KICK_SUSTAIN * kickScale;
  }

  state.vy += ax * dt;
  // quadratic-ish drag — stronger coast when not kicking
  const dragMul = state.kicking ? 1 : 1.15;
  const drag = DRAG * dragMul * (1 + Math.abs(state.vy) * 0.08);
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
    disc.position.x += Math.sin(state.time * u.drift + u.phase) * dt * 0.15;
    disc.rotation.z = state.time * 0.05 + u.phase;
  }
  for (const shaft of shaftGroup.children) {
    const u = shaft.userData;
    shaft.rotation.z = Math.sin(state.time * u.sway + u.phase) * 0.04;
    shaft.position.x += Math.sin(state.time * 0.15 + u.phase) * dt * 0.08;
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
