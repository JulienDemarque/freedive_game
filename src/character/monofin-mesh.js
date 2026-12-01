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

/** Proximal stub (neck → mid) — optional mid-blade plate on the pocket. */
export function makeMonofinProximalBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.02);
  shape.lineTo(0.14, 0);
  shape.bezierCurveTo(0.26, -0.02, 0.3, -0.08, 0.28, -0.14);
  shape.lineTo(-0.28, -0.14);
  shape.bezierCurveTo(-0.3, -0.08, -0.26, -0.02, -0.14, 0);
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

/**
 * Distal crescent in tip-local space (majority of the visible blade).
 * Parenting under tip makes tipX read as blade flex past the pocket.
 */
export function makeMonofinDistalBlade() {
  return makeMonofinBlade();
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
 * Build monofin hierarchy: pocket + neck (+ short proximal) on `monofin`;
 * main crescent under `tip` so tip rotation curves the blade vs the pocket.
 * Parent the returned `monofin` group under feet / legs.
 * @returns {{ monofin: THREE.Group, tip: THREE.Group }}
 */
export function createMonofinAssembly() {
  const { finMat, bladeMat, tipMat } = createMonofinMaterials();

  const monofin = new THREE.Group();
  monofin.name = "Monofin";

  // Elongated pocket for plantarflexed feet: long along blade axis (local Y),
  // wide ±X for both feet, thin in Z — not a standing-heel bulb.
  const footPocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.16, 4, 10), finMat);
  footPocket.position.set(0, 0.1, 0);
  footPocket.scale.set(1.85, 1.05, 0.85);
  monofin.add(footPocket);

  const finNeck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.1), finMat);
  finNeck.position.set(0, -0.03, 0);
  monofin.add(finNeck);

  // Short proximal plate stays with the pocket (neck → mid).
  const proximalBlade = new THREE.Mesh(makeMonofinProximalBlade(), bladeMat);
  proximalBlade.name = "MonofinProximalBlade";
  proximalBlade.position.set(0, -0.04, 0);
  proximalBlade.scale.set(0.95, 1.0, 1);
  monofin.add(proximalBlade);

  // Tip hinge just past the neck — whole distal crescent flexes with tipX.
  const tip = new THREE.Group();
  tip.name = "MonofinTip";
  tip.position.set(0, -0.12, 0);
  monofin.add(tip);

  const distalBlade = new THREE.Mesh(makeMonofinDistalBlade(), tipMat);
  distalBlade.name = "MonofinDistalBlade";
  // Blade geometry origin at the neck line; tip sits at the flex hinge.
  distalBlade.position.set(0, 0.02, 0);
  distalBlade.scale.set(0.95, 1.0, 1);
  tip.add(distalBlade);

  return { monofin, tip };
}
