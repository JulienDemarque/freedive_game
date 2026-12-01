import * as THREE from "three";

/**
 * Depth-owned crescent monofin (procedural).
 *
 * Scale (shin ≈ 0.5): pocket → tip ≈ 0.55–0.7, tip span ≈ 0.7.
 * Readable from the side: thick pocket + slight blade dihedral so pure
 * +X cameras still catch planform (not a paper stick).
 * Local −Y = tipward. Proximal tibia-locked; mid+tip flex only.
 */

export function makeMonofinBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.02);
  shape.lineTo(0.14, 0);
  shape.bezierCurveTo(0.3, -0.03, 0.4, -0.14, 0.42, -0.36);
  shape.bezierCurveTo(0.28, -0.42, 0.12, -0.38, 0, -0.32);
  shape.bezierCurveTo(-0.12, -0.38, -0.28, -0.42, -0.42, -0.36);
  shape.bezierCurveTo(-0.4, -0.14, -0.3, -0.03, -0.14, 0);
  shape.lineTo(0, 0.02);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 22,
  });
  geo.translate(0, 0, -0.014);
  return geo;
}

/** Short stiff root — shin → pocket → proximal colinear. */
export function makeMonofinProximalBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.12);
  shape.lineTo(0.11, 0.1);
  shape.lineTo(0.17, -0.02);
  shape.lineTo(0.19, -0.14);
  shape.lineTo(-0.19, -0.14);
  shape.lineTo(-0.17, -0.02);
  shape.lineTo(-0.11, 0.1);
  shape.lineTo(0, 0.12);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.005,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.translate(0, 0, -0.02);
  return geo;
}

export function makeMonofinRibBlade(halfW = 0.28, len = 0.14) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(halfW * 0.7, 0);
  shape.lineTo(halfW, -len);
  shape.lineTo(-halfW, -len);
  shape.lineTo(-halfW * 0.7, 0);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.014);
  return geo;
}

export function makeMonofinMidBlade() {
  return makeMonofinRibBlade(0.3, 0.14);
}

/** Half of a swallowtail (mirrored for ±X dihedral wings). */
export function makeMonofinDistalHalf(sign = 1) {
  const s = Math.sign(sign) || 1;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(s * 0.2, 0);
  shape.bezierCurveTo(s * 0.32, -0.04, s * 0.38, -0.14, s * 0.4, -0.3);
  shape.bezierCurveTo(s * 0.3, -0.36, s * 0.14, -0.36, s * 0.04, -0.28);
  shape.lineTo(0, -0.24);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.translate(0, 0, -0.013);
  return geo;
}

/** Full swallowtail (flat) — used by tests / callers that want one mesh. */
export function makeMonofinDistalBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(0.2, 0);
  shape.bezierCurveTo(0.32, -0.04, 0.38, -0.14, 0.4, -0.3);
  shape.bezierCurveTo(0.3, -0.36, 0.14, -0.36, 0.04, -0.28);
  shape.lineTo(0, -0.24);
  shape.lineTo(-0.04, -0.28);
  shape.bezierCurveTo(-0.14, -0.36, -0.3, -0.36, -0.4, -0.3);
  shape.bezierCurveTo(-0.38, -0.14, -0.32, -0.04, -0.2, 0);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 22,
  });
  geo.translate(0, 0, -0.013);
  return geo;
}

export function createMonofinMaterials() {
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x0c2430,
    roughness: 0.42,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x1a4a58,
    roughness: 0.34,
    metalness: 0.32,
    side: THREE.DoubleSide,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x2a6a78,
    roughness: 0.4,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  return { finMat, bladeMat, tipMat };
}

/**
 * Realistic monofin: boot pocket + short tibia root + mid + dihedral crescent.
 *
 * @returns {{ monofin: THREE.Group, mid: THREE.Group, tip: THREE.Group }}
 */
export function createMonofinAssembly() {
  const { finMat, bladeMat, tipMat } = createMonofinMaterials();

  const monofin = new THREE.Group();
  monofin.name = "Monofin";

  // Boot-like pocket — thick, wide, readable from every angle.
  const footPocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.12),
    finMat
  );
  footPocket.name = "MonofinFootPocket";
  footPocket.position.set(0, 0.03, 0.01);
  monofin.add(footPocket);

  const heel = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), finMat);
  heel.name = "MonofinHeel";
  heel.position.set(0, 0.08, 0.03);
  heel.scale.set(1.7, 0.75, 0.9);
  monofin.add(heel);

  const toeCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.08, 0.09),
    finMat
  );
  toeCap.name = "MonofinToeCap";
  toeCap.position.set(0, -0.04, 0.005);
  monofin.add(toeCap);

  // Short stiff root (tibia line).
  const proximalBlade = new THREE.Mesh(makeMonofinProximalBlade(), bladeMat);
  proximalBlade.name = "MonofinProximalBlade";
  monofin.add(proximalBlade);

  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.056, 0.2, 12),
    bladeMat
  );
  sleeve.name = "MonofinShinSleeve";
  sleeve.position.set(0, 0.12, 0);
  monofin.add(sleeve);

  // Distal hinge.
  const tip = new THREE.Group();
  tip.name = "MonofinTip";
  tip.position.set(0, -0.14, 0);
  monofin.add(tip);

  // Mid rib — mild static pre-curve; tipOsc does the whip.
  const midSeg = new THREE.Group();
  midSeg.name = "MonofinMid";
  midSeg.position.set(0, 0.004, 0);
  midSeg.rotation.x = 0.06;
  tip.add(midSeg);
  midSeg.add(new THREE.Mesh(makeMonofinRibBlade(0.28, 0.13), bladeMat));

  const tipEdge = new THREE.Group();
  tipEdge.name = "MonofinTipEdge";
  tipEdge.position.set(0, -0.13, 0);
  midSeg.add(tipEdge);

  const tipPre = new THREE.Group();
  tipPre.rotation.x = 0.08;
  tipEdge.add(tipPre);

  // Dihedral wings (±Y roll) so side cameras catch planform, not pure edge.
  const DIHEDRAL = 0.22; // ~12.5°
  const wingL = new THREE.Group();
  wingL.rotation.y = DIHEDRAL;
  tipPre.add(wingL);
  const halfL = new THREE.Mesh(makeMonofinDistalHalf(-1), tipMat);
  halfL.name = "MonofinDistalL";
  wingL.add(halfL);

  const wingR = new THREE.Group();
  wingR.rotation.y = -DIHEDRAL;
  tipPre.add(wingR);
  const halfR = new THREE.Mesh(makeMonofinDistalHalf(1), tipMat);
  halfR.name = "MonofinDistalR";
  wingR.add(halfR);

  return { monofin, mid: tipEdge, tip };
}
