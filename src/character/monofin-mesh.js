import * as THREE from "three";

/**
 * Depth-owned crescent monofin blade (procedural).
 * Shape in anatomical XY: width ±X, length down −Y. Thin in Z.
 * Do NOT rotate into XZ — that made the old horizontal “thigh plate”.
 */
export function makeMonofinBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.02);
  shape.lineTo(0.16, 0);
  shape.bezierCurveTo(0.38, -0.04, 0.52, -0.22, 0.56, -0.52);
  shape.bezierCurveTo(0.32, -0.44, 0.14, -0.4, 0, -0.38);
  shape.bezierCurveTo(-0.14, -0.4, -0.32, -0.44, -0.56, -0.52);
  shape.bezierCurveTo(-0.52, -0.22, -0.38, -0.04, -0.16, 0);
  shape.lineTo(0, 0.02);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geo.translate(0, 0, -0.01);
  return geo;
}

/**
 * Long proximal plate (neck → mid-blade) stays on `monofin` so shin → pocket →
 * proximal read as one straight line when monofinX ≈ 0.
 */
export function makeMonofinProximalBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.02);
  shape.lineTo(0.15, 0);
  shape.bezierCurveTo(0.28, -0.03, 0.36, -0.12, 0.34, -0.34);
  shape.lineTo(-0.34, -0.34);
  shape.bezierCurveTo(-0.34, -0.1, -0.28, -0.03, -0.15, 0);
  shape.lineTo(0, 0.02);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.01);
  return geo;
}

/** Short mid-blade segment under the first flex hinge. */
export function makeMonofinMidBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(0.26, 0);
  shape.lineTo(0.3, -0.14);
  shape.lineTo(-0.3, -0.14);
  shape.lineTo(-0.26, 0);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.009);
  return geo;
}

/**
 * Distal crescent in tip-local space — outer flex lives here.
 */
export function makeMonofinDistalBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(0.24, 0);
  shape.bezierCurveTo(0.44, -0.04, 0.54, -0.18, 0.56, -0.38);
  shape.bezierCurveTo(0.32, -0.32, 0.12, -0.28, 0, -0.26);
  shape.bezierCurveTo(-0.12, -0.28, -0.32, -0.32, -0.56, -0.38);
  shape.bezierCurveTo(-0.54, -0.18, -0.44, -0.04, -0.24, 0);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.translate(0, 0, -0.009);
  return geo;
}

/** Shared materials for Depth monofin (body suit materials stay with the mesh). */
export function createMonofinMaterials() {
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x0e2a34,
    roughness: 0.38,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x1a4a58,
    roughness: 0.32,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x2a6a78,
    roughness: 0.45,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  return { finMat, bladeMat, tipMat };
}

/**
 * Hierarchy: pocket + neck + proximal on `monofin` (tibia line);
 * `mid` then `tip` carry progressive distal flex so the blade curves.
 * @returns {{ monofin: THREE.Group, mid: THREE.Group, tip: THREE.Group }}
 */
export function createMonofinAssembly() {
  const { finMat, bladeMat, tipMat } = createMonofinMaterials();

  const monofin = new THREE.Group();
  monofin.name = "Monofin";

  const footPocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.16, 4, 10), finMat);
  footPocket.position.set(0, 0.1, 0);
  footPocket.scale.set(1.85, 1.05, 0.85);
  monofin.add(footPocket);

  const finNeck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.1), finMat);
  finNeck.position.set(0, -0.03, 0);
  monofin.add(finNeck);

  const proximalBlade = new THREE.Mesh(makeMonofinProximalBlade(), bladeMat);
  proximalBlade.name = "MonofinProximalBlade";
  proximalBlade.position.set(0, -0.04, 0);
  proximalBlade.scale.set(0.95, 1.0, 1);
  monofin.add(proximalBlade);

  // First distal hinge — well past pocket/proximal so tibia line stays readable.
  const mid = new THREE.Group();
  mid.name = "MonofinMid";
  mid.position.set(0, -0.38, 0);
  monofin.add(mid);

  const midBlade = new THREE.Mesh(makeMonofinMidBlade(), bladeMat);
  midBlade.name = "MonofinMidBlade";
  midBlade.position.set(0, 0.01, 0);
  mid.add(midBlade);

  // Outer tip hinge — stronger lag/amp for readable distal curve.
  const tip = new THREE.Group();
  tip.name = "MonofinTip";
  tip.position.set(0, -0.14, 0);
  mid.add(tip);

  const distalBlade = new THREE.Mesh(makeMonofinDistalBlade(), tipMat);
  distalBlade.name = "MonofinDistalBlade";
  distalBlade.position.set(0, 0.01, 0);
  tip.add(distalBlade);

  return { monofin, mid, tip };
}
