import * as THREE from "three";

/**
 * Depth-owned long-blade monofin — continuous path-morphed foil (no bone kinks).
 * Soft rubber pocket + calf sleeve share one surface. Phone-safe (~1.8k tris).
 * Local −Y = tipward at rest; kick bends the centerline into a smooth cubic.
 *
 * Human-readable: pocket→tip ≈ 0.55, tip span ≈ 0.7.
 */

const LEN = 0.6;
// Calf fairing covers ankle→shin so the locked path-morph (not the Lathe boot)
// owns the continuous tibia silhouette into the blade.
const CALF = 0.22;
const SEG_U = 36;
const SEG_V = 18;
const SHIN_HALF = 0.06; // thin under-boot fairing (Lathe is the rubber volume)
const POCKET_HALF = 0.1;

function halfSpan(t) {
  // Thin under-boot plank → carbon flare (Lathe owns the pocket silhouette).
  if (t < 0.18) return THREE.MathUtils.lerp(POCKET_HALF, 0.2, t / 0.18);
  if (t < 0.48) return THREE.MathUtils.lerp(0.2, 0.34, (t - 0.18) / 0.3);
  if (t < 0.78) return THREE.MathUtils.lerp(0.34, 0.41, (t - 0.48) / 0.3);
  const u = (t - 0.78) / 0.22;
  return 0.41 - u * 0.016;
}

function thickness(t) {
  // Path stays thin proximally — rubber volume is the Lathe boot.
  if (t < 0.2) return THREE.MathUtils.lerp(0.045, 0.035, t / 0.2);
  if (t < 0.42) return THREE.MathUtils.lerp(0.035, 0.018, (t - 0.2) / 0.22);
  return Math.max(0.005, 0.018 * (1 - (t - 0.42) * 0.95));
}

function foilZ(v, thick) {
  const edge = 1 - Math.abs(v);
  return thick * 0.5 * (0.4 + 0.6 * Math.pow(Math.max(edge, 0), 0.55));
}

/** Oval boot cross-section — volume for side cams without a sausage blob. */
function bootZ(v, thick) {
  const ee = Math.sqrt(Math.max(0, 1 - v * v));
  return thick * 0.5 * (0.7 * ee + 0.3);
}

/**
 * Sample a smooth kick centerline in the monofin local XY plane.
 * t∈[0,1] along blade; midX/tipX in radians bend the path (no discrete hinges).
 */
function smooth01(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function centerlineAt(t, midX, tipX) {
  // Hermite foil path: proximal locked to tibia (z=0, z'=0), amplitude grows
  // toward the tip. Avoids the old sin(angle)*arc wedge that V-hinged at the
  // pocket. Side cams on +X read the sagittal whip as a continuous arc.
  // Longer proximal lock → longer readable tibia line before the foil arcs.
  const lockEnd = 0.4;
  const arc = t * LEN;
  if (t <= lockEnd) {
    return { x: 0, y: -arc, z: 0, angle: 0 };
  }
  const span = 1 - lockEnd;
  const u = (t - lockEnd) / span; // 0..1 along distal blade
  // Hermite: z(0)=0, z'(0)=0; tip end + gentle mid bulge (SHIP'd as polish-06).
  const tipDisp = Math.sin(tipX) * LEN * 1.15;
  const midDisp = Math.sin(midX) * LEN * 0.7;
  const tipEase = u * u * (3 - 2 * u); // 0→1, zero derivative at 0
  const midBump = u * u * (1 - u) * 4; // peaks mid-distal
  const z = tipDisp * tipEase + midDisp * midBump;
  const dzdu =
    tipDisp * (6 * u - 6 * u * u) + midDisp * (8 * u - 12 * u * u);
  const angle = Math.atan2(dzdu / span, -LEN);
  // Keep tipward length on −Y (no foreshortening that reads as ankle kink).
  return { x: 0, y: -arc, z, angle };
}

/**
 * Build rest-pose geometry + store grid metadata for path morphing.
 */
export function makeMonofinSkinnedGeometry() {
  // Kept name for callers; geometry is morph-driven, not skinned.
  return makeMonofinPathGeometry();
}

export function makeMonofinPathGeometry() {
  const positions = [];
  const uvs = [];
  const indices = [];
  const meta = []; // per top-row vertex: {t, v, zSign} for morph

  const yStart = CALF;
  const yEnd = -LEN;
  const totalSpan = yStart - yEnd;

  function addSurface(zSign) {
    for (let i = 0; i <= SEG_U; i++) {
      const y = yStart - (i / SEG_U) * totalSpan;
      const tBlade = y >= 0 ? 0 : -y / LEN;
      for (let j = 0; j <= SEG_V; j++) {
        const v = (j / SEG_V) * 2 - 1;
        const t = THREE.MathUtils.clamp(tBlade, 0, 1);
        let hs;
        let thick;
        if (y > 0) {
          // Short under-boot fairing — do not inflate a path-morph sock.
          const blend = 1 - y / CALF;
          const s = blend * blend * (3 - 2 * blend);
          hs = THREE.MathUtils.lerp(SHIN_HALF, POCKET_HALF, s);
          thick = THREE.MathUtils.lerp(0.05, 0.042, s);
        } else {
          hs = halfSpan(t);
          thick = thickness(t);
        }
        let spanScale = 1;
        if (t > 0.84 && y <= 0) {
          const u = (t - 0.84) / 0.16;
          const notch = Math.pow(1 - Math.abs(v), 1.8);
          spanScale = 1 - u * 0.28 * (1 - notch);
        }
        const x = v * hs * spanScale;
        const useBoot = y > 0 || t < 0.28;
        // Mild heel bias — too much made a ventral V-crease under +X cams.
        const heel = useBoot ? thick * 0.08 * (1 - Math.min(1, t / 0.28)) : 0;
        const zHalf = useBoot ? bootZ(v, thick) : foilZ(v, thick);
        const z = zSign * zHalf + heel;
        positions.push(x, y, z);
        uvs.push(i / SEG_U, (v + 1) * 0.5);
        meta.push({
          t: y > 0 ? 0 : t,
          v,
          zSign,
          xRest: x,
          yRest: y,
          zRest: z,
          calf: y > 0,
        });
      }
    }
  }

  addSurface(1);
  const bottomOffset = (SEG_U + 1) * (SEG_V + 1);
  addSurface(-1);

  function gridIndex(surface, i, j) {
    return surface * bottomOffset + i * (SEG_V + 1) + j;
  }

  for (let surface = 0; surface < 2; surface++) {
    for (let i = 0; i < SEG_U; i++) {
      for (let j = 0; j < SEG_V; j++) {
        const a = gridIndex(surface, i, j);
        const b = gridIndex(surface, i + 1, j);
        const c = gridIndex(surface, i + 1, j + 1);
        const d = gridIndex(surface, i, j + 1);
        if (surface === 0) indices.push(a, b, d, b, c, d);
        else indices.push(a, d, b, b, d, c);
      }
    }
  }
  for (let i = 0; i < SEG_U; i++) {
    for (const j of [0, SEG_V]) {
      const aTop = gridIndex(0, i, j);
      const bTop = gridIndex(0, i + 1, j);
      const aBot = gridIndex(1, i, j);
      const bBot = gridIndex(1, i + 1, j);
      if (j === 0) indices.push(aTop, aBot, bTop, bTop, aBot, bBot);
      else indices.push(aTop, bTop, aBot, bTop, bBot, aBot);
    }
  }
  for (const i of [0, SEG_U]) {
    for (let j = 0; j < SEG_V; j++) {
      const aTop = gridIndex(0, i, j);
      const bTop = gridIndex(0, i, j + 1);
      const aBot = gridIndex(1, i, j);
      const bBot = gridIndex(1, i, j + 1);
      if (i === 0) indices.push(aTop, bTop, aBot, bTop, bBot, aBot);
      else indices.push(aTop, aBot, bTop, bTop, aBot, bBot);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userMeta = meta;
  return { geometry, length: LEN };
}

/** Morph blade vertices along a smooth kick curve. */
export function morphMonofinBlade(geometry, midX, tipX) {
  const meta = geometry.userMeta;
  if (!meta) return;
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < meta.length; i++) {
    const m = meta[i];
    // Calf sleeve stays locked to tibia line (rest pose).
    if (m.calf) {
      pos.setXYZ(i, m.xRest, m.yRest, m.zRest);
      continue;
    }
    // Proximal hard-lock through ~40% blade — hermite path owns the distal arc.
    // Never foreshorten the boot into an ankle V-hinge when the tip whips.
    const lock = 1 - smooth01(0.34, 0.48, m.t);
    if (lock > 0.995) {
      pos.setXYZ(i, m.xRest, m.yRest, m.zRest);
      continue;
    }
    const c = centerlineAt(m.t, midX, tipX);
    const hs = halfSpan(m.t);
    let spanScale = 1;
    if (m.t > 0.84) {
      const u = (m.t - 0.84) / 0.16;
      const notch = Math.pow(1 - Math.abs(m.v), 1.8);
      spanScale = 1 - u * 0.28 * (1 - notch);
    }
    const thick = thickness(m.t);
    const useBoot = m.t < 0.28;
    const heel = useBoot ? thick * 0.08 * (1 - m.t / 0.28) : 0;
    const zHalf = useBoot ? bootZ(m.v, thick) : foilZ(m.v, thick);
    // Local foil frame follows path tangent (rotate X/Z around bend).
    const ca = Math.cos(c.angle);
    const sa = Math.sin(c.angle);
    const x = m.v * hs * spanScale;
    const zLocal = m.zSign * zHalf + heel;
    // Rotate foil offset in YZ by path angle so thickness stays normal to blade.
    const yOff = -zLocal * sa;
    const zOff = zLocal * ca;
    const mx = x;
    const my = c.y + yOff;
    const mz = c.z + zOff;
    if (lock > 0.001) {
      pos.setXYZ(
        i,
        THREE.MathUtils.lerp(mx, m.xRest, lock),
        THREE.MathUtils.lerp(my, m.yRest, lock),
        THREE.MathUtils.lerp(mz, m.zRest, lock)
      );
    } else {
      pos.setXYZ(i, mx, my, mz);
    }
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

export function makeMonofinBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.02);
  shape.lineTo(0.16, 0);
  shape.bezierCurveTo(0.3, -0.04, 0.38, -0.14, 0.4, -0.32);
  shape.bezierCurveTo(0.26, -0.4, 0.1, -0.36, 0, -0.3);
  shape.bezierCurveTo(-0.1, -0.36, -0.26, -0.4, -0.4, -0.32);
  shape.bezierCurveTo(-0.38, -0.14, -0.3, -0.04, -0.16, 0);
  shape.lineTo(0, 0.02);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geo.translate(0, 0, -0.01);
  return geo;
}

export function makeMonofinProximalBlade() {
  return makeMonofinBlade();
}

export function makeMonofinRibBlade(halfW = 0.3, len = 0.14) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(halfW * 0.65, 0);
  shape.lineTo(halfW, -len);
  shape.lineTo(-halfW, -len);
  shape.lineTo(-halfW * 0.65, 0);
  shape.lineTo(0, 0.01);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.01);
  return geo;
}

export function makeMonofinMidBlade() {
  return makeMonofinRibBlade(0.3, 0.14);
}

export function makeMonofinDistalHalf(sign = 1) {
  const s = Math.sign(sign) || 1;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(s * 0.2, 0);
  shape.bezierCurveTo(s * 0.32, -0.05, s * 0.38, -0.14, s * 0.4, -0.3);
  shape.bezierCurveTo(s * 0.28, -0.36, s * 0.12, -0.36, s * 0.04, -0.28);
  shape.lineTo(0, -0.24);
  shape.lineTo(0, 0.01);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.01);
  return geo;
}

export function makeMonofinDistalBlade() {
  return makeMonofinBlade();
}

export function makeMonofinPocketShell() {
  return makeMonofinBlade();
}

export function createMonofinMaterials() {
  // Phong navy + fog-tint emissive + specular rim (never flat black under OTS).
  // Standard+metal crushed to black without envMap — keep Phong.
  const finMat = new THREE.MeshPhongMaterial({
    color: 0x3a6280,
    emissive: 0x2a5068,
    emissiveIntensity: 0.92,
    specular: 0xd8f4ff,
    shininess: 72,
    side: THREE.DoubleSide,
  });
  const bladeMat = new THREE.MeshPhongMaterial({
    color: 0x355e7a,
    emissive: 0x284858,
    emissiveIntensity: 0.88,
    specular: 0xc8ecf8,
    shininess: 78,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  return { finMat, bladeMat, tipMat: bladeMat };
}

/**
 * Drive path-morph fin (or legacy bone chain fallback).
 */
export function applyFinCurve(joints, midX, tipX) {
  if (joints.morphFin && joints.finGeometry) {
    morphMonofinBlade(joints.finGeometry, midX, tipX);
    // Keep tip marker on the curve for cameras.
    if (joints.tip) {
      const c = centerlineAt(1, midX, tipX);
      joints.tip.position.set(0, c.y, c.z);
    }
    if (joints.mid) {
      const c = centerlineAt(0.55, midX, tipX);
      joints.mid.position.set(0, c.y, c.z);
    }
    return;
  }
  if (joints.finChain && joints.finChain.length >= 3) {
    const [midA, midB, tip] = joints.finChain;
    midA.rotation.x = midX * 0.45;
    midB.rotation.x = midX * 0.55;
    tip.rotation.x = tipX;
    return;
  }
  if (joints.mid) joints.mid.rotation.x = midX;
  if (joints.tip) joints.tip.rotation.x = tipX;
}

/**
 * Continuous path-morphed monofin.
 * @returns {{
 *   monofin: THREE.Group,
 *   mid: THREE.Object3D,
 *   tip: THREE.Object3D,
 *   finGeometry: THREE.BufferGeometry,
 *   morphFin: true,
 * }}
 */
/**
 * Molded rubber foot pocket — lathed heel-cup profile (not a sphere/capsule).
 * Non-morphing so tip whip never foreshortens the boot into an ankle V.
 */
function makeRubberPocketBoot(mat) {
  // Compact rubber volume around the ankles only. A long rigid Lathe past the
  // pocket exit read as an ankle V against the morphing blade — keep the
  // continuous tibia→blade silhouette on the path-morph (proximal hard-lock).
  const profile = [
    new THREE.Vector2(0.03, 0.2),
    new THREE.Vector2(0.055, 0.12),
    new THREE.Vector2(0.078, 0.04),
    new THREE.Vector2(0.085, 0.0),
    new THREE.Vector2(0.07, -0.05),
    new THREE.Vector2(0.04, -0.09),
    new THREE.Vector2(0.015, -0.11),
    new THREE.Vector2(0.0, -0.12),
  ];
  const geo = new THREE.LatheGeometry(profile, 28);
  const boot = new THREE.Mesh(geo, mat);
  boot.name = "MonofinFootPocket";
  // Wide enough for both adducted ankles on a single shin-centerline mount.
  boot.scale.set(2.2, 0.95, 0.85);
  boot.position.set(0, 0.06, 0.0);
  return boot;
}

export function createMonofinAssembly() {
  const { bladeMat, finMat } = createMonofinMaterials();
  const { geometry } = makeMonofinPathGeometry();

  const colors = [];
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y >= 0 ? 0 : THREE.MathUtils.clamp(-y / LEN, 0, 1);
    // Proximal stays readable navy under OTS close-up; tip lifts toward cyan carbon.
    if (y > 0 || t < 0.24) colors.push(1.35, 1.45, 1.55);
    else if (t < 0.48) {
      const u = (t - 0.24) / 0.24;
      colors.push(
        THREE.MathUtils.lerp(1.35, 1.25, u),
        THREE.MathUtils.lerp(1.45, 1.55, u),
        THREE.MathUtils.lerp(1.55, 1.7, u)
      );
    } else {
      const u = (t - 0.48) / 0.52;
      colors.push(
        THREE.MathUtils.lerp(1.25, 1.15, u),
        THREE.MathUtils.lerp(1.55, 1.65, u),
        THREE.MathUtils.lerp(1.7, 1.85, u)
      );
    }
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

  const monofin = new THREE.Group();
  monofin.name = "Monofin";

  // Rubber pocket: lit navy with soft specular (OTS foreground — never black blob)
  const bootMat = finMat.clone();
  bootMat.color.set(0x3a6078);
  bootMat.emissive.set(0x2a4858);
  bootMat.emissiveIntensity = 0.9;
  bootMat.specular.set(0xc0e8f0);
  bootMat.shininess = 48;
  monofin.add(makeRubberPocketBoot(bootMat));

  // Path-morph blade (thin proximal — boot carries rubber volume).
  const mesh = new THREE.Mesh(geometry, bladeMat);
  mesh.name = "MonofinBladeSkinned";
  mesh.frustumCulled = false;
  monofin.add(mesh);

  // Camera / joint markers (positions updated by applyFinCurve).
  const mid = new THREE.Group();
  mid.name = "MonofinMid";
  mid.position.set(0, -0.34, 0);
  monofin.add(mid);

  const tip = new THREE.Group();
  tip.name = "MonofinTip";
  tip.position.set(0, -LEN, 0);
  monofin.add(tip);

  const tipEdge = new THREE.Group();
  tipEdge.name = "MonofinTipEdge";
  tip.add(tipEdge);

  // Rest pose foil — readable curve even at low kick amp (never a flat plate).
  morphMonofinBlade(geometry, 0.16, 0.28);

  return {
    monofin,
    mid,
    tip,
    finGeometry: geometry,
    morphFin: true,
  };
}
