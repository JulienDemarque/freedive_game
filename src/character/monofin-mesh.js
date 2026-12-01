import * as THREE from "three";

/**
 * Depth-owned crescent monofin blade (procedural).
 * Shape in anatomical XY: width ±X, length down −Y. Thin in Z.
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
 * Long straight tibia-line fairing. Overlaps shin/pocket and ends at the
 * distal hinge so shin → pocket → proximal stay one straight silhouette.
 */
export function makeMonofinProximalBlade() {
  // Long rectangular fairing: extends well up the shin so the TOP silhouette
  // is one continuous edge (no pocket dip that reads as an ankle hinge).
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.55);
  shape.lineTo(0.08, 0.54);
  shape.lineTo(0.18, 0.4);
  shape.lineTo(0.26, 0.1);
  shape.lineTo(0.3, -0.82);
  shape.lineTo(-0.3, -0.82);
  shape.lineTo(-0.26, 0.1);
  shape.lineTo(-0.18, 0.4);
  shape.lineTo(-0.08, 0.54);
  shape.lineTo(0, 0.55);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.002,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.translate(0, 0, -0.01);
  return geo;
}

/** Short rib used for the multi-segment distal curve. */
export function makeMonofinRibBlade(halfW = 0.4, len = 0.16) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(halfW * 0.92, 0);
  shape.lineTo(halfW, -len);
  shape.lineTo(-halfW, -len);
  shape.lineTo(-halfW * 0.92, 0);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: 6,
  });
  geo.translate(0, 0, -0.007);
  return geo;
}

export function makeMonofinMidBlade() {
  return makeMonofinRibBlade(0.42, 0.17);
}

export function makeMonofinDistalBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(0.36, 0);
  shape.bezierCurveTo(0.58, -0.12, 0.7, -0.34, 0.72, -0.7);
  shape.bezierCurveTo(0.42, -0.58, 0.14, -0.48, 0, -0.46);
  shape.bezierCurveTo(-0.14, -0.48, -0.42, -0.58, -0.72, -0.7);
  shape.bezierCurveTo(-0.7, -0.34, -0.58, -0.12, -0.36, 0);
  shape.lineTo(0, 0.01);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 22,
  });
  geo.translate(0, 0, -0.007);
  return geo;
}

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
 * Shin-line fairing locked on `monofin`. Distal stack under `tip` is a
 * multi-segment static pre-curve (kick does not overwrite those children).
 * tipOsc whips the whole distal stack; midOsc adds outer lag on tipEdge.
 *
 * @returns {{ monofin: THREE.Group, mid: THREE.Group, tip: THREE.Group }}
 */
export function createMonofinAssembly() {
  const { finMat, bladeMat, tipMat } = createMonofinMaterials();

  const monofin = new THREE.Group();
  monofin.name = "Monofin";

  const proximalBlade = new THREE.Mesh(makeMonofinProximalBlade(), bladeMat);
  proximalBlade.name = "MonofinProximalBlade";
  monofin.add(proximalBlade);

  // Thin calf sleeve flush with the proximal plate — no proud pocket blob.
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.5, 12), bladeMat);
  sleeve.name = "MonofinShinSleeve";
  sleeve.position.set(0, 0.28, 0);
  monofin.add(sleeve);

  // Flat pocket marker only — keep Z thinner than the proximal plate so it
  // cannot create a top-silhouette dip at the ankle.
  const footPocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.016), finMat);
  footPocket.name = "MonofinFootPocket";
  footPocket.position.set(0, 0.08, 0);
  monofin.add(footPocket);

  // Animated distal hinge — past the long straight fairing.
  const tip = new THREE.Group();
  tip.name = "MonofinTip";
  tip.position.set(0, -0.82, 0);
  monofin.add(tip);

  // Multi-segment static pre-curve (~1.05 rad) — many small ribs so the
  // tip reads as a progressive arc, not one polygonal mid-blade fold.
  const preBends = [0.14, 0.16, 0.18, 0.2, 0.22];
  const ribHalfW = [0.38, 0.4, 0.42, 0.44, 0.46];
  let cursor = tip;
  for (let i = 0; i < preBends.length; i++) {
    const seg = new THREE.Group();
    seg.name = i === 0 ? "MonofinMid" : `MonofinPreCurve${i}`;
    seg.position.set(0, i === 0 ? 0.01 : -0.12, 0);
    seg.rotation.x = preBends[i];
    cursor.add(seg);
    const rib = new THREE.Mesh(makeMonofinRibBlade(ribHalfW[i], 0.125), bladeMat);
    rib.position.set(0, 0.004, 0);
    seg.add(rib);
    cursor = seg;
  }

  // Outer animated lag (joints.mid) + crescent tip.
  const tipEdge = new THREE.Group();
  tipEdge.name = "MonofinTipEdge";
  tipEdge.position.set(0, -0.12, 0);
  cursor.add(tipEdge);

  const tipPre = new THREE.Group();
  tipPre.rotation.x = 0.28;
  tipEdge.add(tipPre);

  const distalBlade = new THREE.Mesh(makeMonofinDistalBlade(), tipMat);
  distalBlade.name = "MonofinDistalBlade";
  distalBlade.position.set(0, 0.01, 0);
  distalBlade.scale.set(1.05, 1.15, 1);
  tipPre.add(distalBlade);

  // tip = main distal whip (tipOsc); mid = outer lag (midOsc)
  return { monofin, mid: tipEdge, tip };
}
