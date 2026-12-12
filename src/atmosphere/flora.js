import * as THREE from "three";
import { FLORA_BUDGET } from "./flora-math.js";

/**
 * FG-5 flora — solid 3D kelp / algae meshes (no plane sprites).
 * Shared low-poly geometries + articulated segment sway for phone.
 */

const BLADE_LENGTH_SEGS = FLORA_BUDGET.maxBladeLengthSegs;
const STIPE_RADIAL = FLORA_BUDGET.maxStipeRadial;

/**
 * Solid kelp blade: diamond cross-section extruded along Y with width envelope + curl.
 * Real volume (not a billboard) — ~lengthSegs×8 tris.
 */
export function createKelpBladeGeometry({
  length = 2.2,
  lengthSegs = BLADE_LENGTH_SEGS,
  halfWidth = 0.34,
  // Thick enough to read as volume on phone OTS (not paper cards)
  halfThick = 0.062,
  curl = 0.28,
} = {}) {
  const ring = 4;
  const vertCount = (lengthSegs + 1) * ring;
  const positions = new Float32Array(vertCount * 3);
  const indices = [];

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const y = t * length;
    // Wide mid/upper leaf, taper tip & pinche at holdfast join
    const belly = Math.sin(Math.PI * Math.min(1, t * 1.02));
    const tip = t > 0.88 ? (1 - t) / 0.12 : 1;
    const w = halfWidth * (0.16 + 0.84 * belly) * tip;
    const th = halfThick * (0.55 + 0.55 * belly);
    const wave = Math.sin(t * Math.PI * 2.4) * halfWidth * 0.08;
    const bend = Math.sin(t * Math.PI) * curl;

    const pts = [
      [bend + w + wave, y, 0],
      [bend, y, th],
      [bend - w - wave, y, 0],
      [bend, y, -th],
    ];
    for (let r = 0; r < ring; r++) {
      const idx = (i * ring + r) * 3;
      positions[idx] = pts[r][0];
      positions[idx + 1] = pts[r][1];
      positions[idx + 2] = pts[r][2];
    }
  }

  for (let i = 0; i < lengthSegs; i++) {
    for (let r = 0; r < ring; r++) {
      const a = i * ring + r;
      const b = i * ring + ((r + 1) % ring);
      const c = (i + 1) * ring + r;
      const d = (i + 1) * ring + ((r + 1) % ring);
      indices.push(a, c, b, b, c, d);
    }
  }

  // Tip cap (closes the diamond)
  const tipBase = lengthSegs * ring;
  const tipCenter = vertCount; // will append
  const tipPositions = new Float32Array((vertCount + 1) * 3);
  tipPositions.set(positions);
  const lastY = length;
  const tipBend = Math.sin(Math.PI) * curl;
  tipPositions[vertCount * 3] = tipBend;
  tipPositions[vertCount * 3 + 1] = lastY + halfWidth * 0.12;
  tipPositions[vertCount * 3 + 2] = 0;
  for (let r = 0; r < ring; r++) {
    indices.push(tipBase + r, tipCenter, tipBase + ((r + 1) % ring));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(tipPositions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Thin stipe tube — shared across forest. */
export function createKelpStipeGeometry({
  radius = 0.07,
  height = 1.65,
  radial = STIPE_RADIAL,
} = {}) {
  return new THREE.CylinderGeometry(radius * 0.75, radius, height, radial, 1, false);
}

/** Rocky holdfast blob. */
export function createHoldfastGeometry() {
  return new THREE.IcosahedronGeometry(0.28, 0);
}

function makeFloraMaterials() {
  // Brighter silhouette greens so flora reads through fog (Abyss Horizon)
  return {
    blades: [
      new THREE.MeshStandardMaterial({
        color: 0x2a8a62,
        roughness: 0.72,
        metalness: 0.04,
        flatShading: true,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x1c6a50,
        roughness: 0.78,
        metalness: 0.04,
        flatShading: true,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x124848,
        roughness: 0.86,
        metalness: 0.05,
        flatShading: true,
      }),
      // Olive algae tufts
      new THREE.MeshStandardMaterial({
        color: 0x3a7a48,
        roughness: 0.8,
        metalness: 0.03,
        flatShading: true,
      }),
    ],
    // Rocky holdfast — lit teal-grey so pads aren't black blobs under fog
    holdfast: new THREE.MeshLambertMaterial({
      color: 0x3a6870,
      emissive: 0x183840,
      emissiveIntensity: 0.45,
      flatShading: true,
    }),
  };
}

/**
 * Build shared geometry kit once per forest.
 * Blade variants differ by curl / width so clones don't look stamped.
 */
function createGeometryKit() {
  return {
    blades: [
      createKelpBladeGeometry({ length: 2.35, halfWidth: 0.36, curl: 0.32, halfThick: 0.068 }),
      createKelpBladeGeometry({ length: 1.9, halfWidth: 0.28, curl: 0.18, halfThick: 0.055 }),
      createKelpBladeGeometry({ length: 2.7, halfWidth: 0.42, curl: 0.42, halfThick: 0.075 }),
      createKelpBladeGeometry({ length: 1.45, halfWidth: 0.24, curl: 0.12, halfThick: 0.048 }),
    ],
    stipe: createKelpStipeGeometry({ radius: 0.09 }),
    holdfast: createHoldfastGeometry(),
    shortBlade: createKelpBladeGeometry({
      length: 1.1,
      halfWidth: 0.22,
      curl: 0.2,
      halfThick: 0.05,
      lengthSegs: 4,
    }),
  };
}

function attachBlade(parent, geo, mat, { y, yaw, lean, scaleY = 1, scaleX = 1 }) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.rotation.y = yaw;
  mesh.rotation.z = lean;
  mesh.rotation.x = (Math.random() - 0.5) * 0.2;
  mesh.scale.set(scaleX, scaleY, 0.9 + Math.random() * 0.25);
  parent.add(mesh);
  return mesh;
}

/** Tall articulated kelp: holdfast + stacked stipe/blade segments. */
function createTallKelp(kit, mats, band) {
  const bladeMat = mats.blades[band];
  const root = new THREE.Group();
  const hold = new THREE.Mesh(kit.holdfast, mats.holdfast);
  hold.scale.set(1.1 + Math.random() * 0.6, 0.55 + Math.random() * 0.35, 1.1 + Math.random() * 0.5);
  hold.position.y = 0.05;
  root.add(hold);

  const segs = 3 + (band === 0 ? 1 : 0);
  const segments = [];
  let cursor = root;
  let yAlong = 0.2;

  for (let s = 0; s < segs; s++) {
    const seg = new THREE.Group();
    seg.position.y = s === 0 ? yAlong : 1.55 + Math.random() * 0.25;
    cursor.add(seg);

    const stipe = new THREE.Mesh(kit.stipe, bladeMat);
    stipe.position.y = 0.82;
    stipe.scale.set(
      0.95 + Math.random() * 0.4,
      0.9 + Math.random() * 0.25,
      0.95 + Math.random() * 0.4
    );
    seg.add(stipe);

    const bladeCount = 2 + (s === segs - 1 ? 1 : 0);
    for (let b = 0; b < bladeCount; b++) {
      const geo = kit.blades[(s + b) % kit.blades.length];
      attachBlade(seg, geo, bladeMat, {
        y: 0.55 + b * 0.55 + Math.random() * 0.2,
        yaw: (b / bladeCount) * Math.PI * 2 + Math.random() * 0.4,
        lean: (Math.random() - 0.5) * 0.55,
        scaleY: 0.85 + Math.random() * 0.45,
        scaleX: 0.75 + Math.random() * 0.5,
      });
    }

    segments.push(seg);
    cursor = seg;
  }

  root.userData = {
    kind: "kelp",
    segments,
    phase: Math.random() * Math.PI * 2,
    sway: 0.32 + Math.random() * 0.5,
  };
  return root;
}

/** Short bushy algae tuft — solid blades only, no plane cards. */
function createAlgaeTuft(kit, mats, deep) {
  const bladeMat = deep ? mats.blades[2] : mats.blades[3];
  const root = new THREE.Group();
  const hold = new THREE.Mesh(kit.holdfast, mats.holdfast);
  hold.scale.set(0.7 + Math.random() * 0.5, 0.4 + Math.random() * 0.25, 0.7 + Math.random() * 0.5);
  root.add(hold);

  const blades = 4 + Math.floor(Math.random() * 3);
  for (let b = 0; b < blades; b++) {
    const geo = b % 2 === 0 ? kit.shortBlade : kit.blades[3];
    attachBlade(root, geo, bladeMat, {
      y: 0.12 + Math.random() * 0.15,
      yaw: (b / blades) * Math.PI * 2 + Math.random() * 0.35,
      lean: 0.35 + Math.random() * 0.55,
      scaleY: 0.7 + Math.random() * 0.55,
      scaleX: 0.65 + Math.random() * 0.55,
    });
  }

  root.userData = {
    kind: "algae",
    segments: [root],
    phase: Math.random() * Math.PI * 2,
    sway: 0.45 + Math.random() * 0.4,
  };
  return root;
}

/**
 * @param {{ scene: import('three').Scene }} opts
 * @returns {{ kelpGroup: import('three').Group }}
 */
export function createKelpForest(opts) {
  const { scene } = opts;
  const kelpGroup = new THREE.Group();
  scene.add(kelpGroup);

  const mats = makeFloraMaterials();
  const kit = createGeometryKit();

  const tallCount = 24;
  const tuftCount = 12;

  for (let i = 0; i < tallCount; i++) {
    const band = i % 3;
    const plant = createTallKelp(kit, mats, band);
    const ang = Math.random() * Math.PI * 2;
    const rad = 5 + Math.random() * 18;
    const rootY =
      band === 0 ? -8 - Math.random() * 10 : band === 1 ? -18 - Math.random() * 16 : -32 - Math.random() * 18;
    plant.position.set(Math.cos(ang) * rad, rootY, Math.sin(ang) * rad);
    plant.rotation.y = Math.random() * Math.PI * 2;
    const stretch = 0.9 + Math.random() * 0.35;
    plant.scale.setScalar(stretch);
    kelpGroup.add(plant);
  }

  for (let i = 0; i < tuftCount; i++) {
    const deep = i > 7;
    const plant = createAlgaeTuft(kit, mats, deep);
    const ang = Math.random() * Math.PI * 2;
    const rad = 4 + Math.random() * 16;
    plant.position.set(
      Math.cos(ang) * rad,
      deep ? -36 - Math.random() * 22 : -10 - Math.random() * 20,
      Math.sin(ang) * rad
    );
    plant.rotation.y = Math.random() * Math.PI * 2;
    plant.scale.setScalar(0.85 + Math.random() * 0.45);
    kelpGroup.add(plant);
  }

  kelpGroup.userData.floraKit = kit;
  kelpGroup.userData.floraMats = mats;
  return { kelpGroup };
}

/** Articulated current sway — per-segment undulation (viscosity-damped). */
export function updateKelpForest(kelpGroup, time, dt, diverPos) {
  const px = diverPos?.x ?? 0;
  const pz = diverPos?.z ?? 0;

  for (const plant of kelpGroup.children) {
    const u = plant.userData;
    if (!u?.segments) continue;
    const n = u.segments.length;
    for (let i = 0; i < n; i++) {
      const seg = u.segments[i];
      const w = (i + 1) / n;
      const amp = u.kind === "algae" ? 0.12 : 0.1;
      seg.rotation.z = Math.sin(time * u.sway + u.phase + i * 0.55) * amp * (0.55 + w);
      seg.rotation.x = Math.cos(time * u.sway * 0.72 + u.phase + i * 0.4) * amp * 0.65 * (0.55 + w);
    }
  }

  kelpGroup.position.x = THREE.MathUtils.damp(kelpGroup.position.x, px * 0.35, 1, dt);
  kelpGroup.position.z = THREE.MathUtils.damp(kelpGroup.position.z, pz * 0.35, 1, dt);
}
