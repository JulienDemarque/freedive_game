import * as THREE from "three";

/**
 * Procedural monofin freediver — readable OTS human+fin profile.
 *
 * Anatomical build is Y-up (head +Y, feet −Y, face −Z, back +Z), then wrapped
 * in a swim-pose group with rotation.x = −π/2 so:
 *   head (+Y) → root −Z  = swim forward (matches getForward 0,0,-1)
 *   feet (−Y) → root +Z  = trailing (OTS camera sits on +Z)
 *   back (+Z) → root +Y  = up (CAM_OFFSET.y looks over the shoulder)
 *
 * Without that pose offset, an upright mesh stays ~90° off thrust/aim — the
 * “body direction all messed up” bug after Abyss Horizon #12.
 *
 * Hierarchy: chest → hips → legs → monofin (traveling-wave dolphin kick joints).
 */
function makeMonofinBlade() {
  // Shape in anatomical XY: width ±X, length down −Y below the feet. Thin in Z.
  // Do NOT rotate into XZ — that made the old horizontal “thigh plate / disk”.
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
 * @returns {{
 *   root: THREE.Group,
 *   joints: {
 *     chest: THREE.Group,
 *     hips: THREE.Group,
 *     legs: THREE.Group,
 *     monofin: THREE.Group,
 *     tip: THREE.Group,
 *     leftArm: THREE.Group,
 *     rightArm: THREE.Group,
 *   }
 * }}
 */
export function createMonofinDiver() {
  const root = new THREE.Group();

  // Maps anatomical Y-up build onto root −Z forward / +Z trail / +Y back-up.
  // Nudge toward −Z so the fin is less camera-filling in OTS framing.
  const swimPose = new THREE.Group();
  swimPose.rotation.x = -Math.PI / 2;
  swimPose.position.z = -0.35;
  root.add(swimPose);

  const skin = new THREE.MeshStandardMaterial({ color: 0xc48a6a, roughness: 0.68, metalness: 0.05 });
  const suit = new THREE.MeshStandardMaterial({ color: 0x143642, roughness: 0.52, metalness: 0.12 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x2ec4b6, roughness: 0.4, metalness: 0.22 });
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
  const maskFrame = new THREE.MeshStandardMaterial({ color: 0x0c1216, roughness: 0.28, metalness: 0.45 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x6ecfff,
    roughness: 0.12,
    metalness: 0.65,
    transparent: true,
    opacity: 0.55,
  });

  // --- Chest / head (anatomical: face toward −Z, head toward +Y) ---
  const chest = new THREE.Group();
  chest.position.y = 0.12;
  swimPose.add(chest);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), suit);
  shoulders.position.set(0, 0.36, 0.02);
  shoulders.scale.set(1.4, 0.48, 0.78);
  chest.add(shoulders);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.4, 6, 14), suit);
  torso.position.y = 0.08;
  torso.scale.set(1.1, 1, 0.74);
  chest.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), skin);
  head.position.set(0, 0.56, -0.02);
  head.scale.set(0.95, 1.05, 1.05);
  chest.add(head);

  const hood = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    suit
  );
  hood.position.set(0, 0.58, -0.015);
  chest.add(hood);

  // Mask on the anatomical face (−Z → belly-down after swim pose)
  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.085), maskFrame);
  mask.position.set(0, 0.56, -0.13);
  chest.add(mask);
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.045, 0.028), lensMat);
  lens.position.set(0, 0.56, -0.175);
  chest.add(lens);

  // Streamline: arms nearly fused on the centerline past the head (not rabbit ears)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.05, 0.4, 0.02);
  chest.add(leftArm);
  const leftUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 8), suit);
  leftUpper.position.set(0.02, 0.24, -0.02);
  leftUpper.rotation.z = 0.03;
  leftArm.add(leftUpper);
  const leftFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.28, 4, 8), suit);
  leftFore.position.set(0.03, 0.54, -0.04);
  leftFore.rotation.z = 0.04;
  leftArm.add(leftFore);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.05, 0.4, 0.02);
  chest.add(rightArm);
  const rightUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 8), suit);
  rightUpper.position.set(-0.02, 0.24, -0.02);
  rightUpper.rotation.z = -0.03;
  rightArm.add(rightUpper);
  const rightFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.28, 4, 8), suit);
  rightFore.position.set(-0.03, 0.54, -0.04);
  rightFore.rotation.z = -0.04;
  rightArm.add(rightFore);

  const hands = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), suit);
  hands.position.set(0, 0.82, -0.05);
  hands.scale.set(1.45, 0.6, 0.75);
  chest.add(hands);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.026, 8, 22), accent);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = -0.16;
  chest.add(belt);

  // --- Hips / merged legs / monofin ---
  const hips = new THREE.Group();
  hips.position.y = -0.2;
  swimPose.add(hips);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.12, 4, 12), suit);
  pelvis.position.y = -0.02;
  pelvis.scale.set(1.12, 1, 0.86);
  hips.add(pelvis);

  const legs = new THREE.Group();
  legs.position.y = -0.14;
  hips.add(legs);

  const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.34, 5, 12), suit);
  thigh.position.y = -0.2;
  thigh.scale.set(1.18, 1, 0.88);
  legs.add(thigh);

  const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 5, 10), suit);
  shin.position.y = -0.52;
  shin.scale.set(1.02, 1, 0.84);
  legs.add(shin);

  const footPocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.06, 4, 10), finMat);
  footPocket.position.set(0, -0.74, 0);
  footPocket.scale.set(1.55, 0.7, 1.1);
  legs.add(footPocket);

  const monofin = new THREE.Group();
  monofin.position.set(0, -0.78, 0);
  legs.add(monofin);

  const finNeck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.1), finMat);
  finNeck.position.set(0, -0.03, 0);
  monofin.add(finNeck);

  const blade = new THREE.Mesh(makeMonofinBlade(), bladeMat);
  blade.position.set(0, -0.04, 0);
  blade.scale.set(0.95, 1.0, 1);
  monofin.add(blade);

  const tip = new THREE.Group();
  tip.position.set(0, -0.42, 0);
  monofin.add(tip);
  const tipEdge = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.035, 0.012),
    new THREE.MeshStandardMaterial({
      color: 0x2a6a78,
      roughness: 0.45,
      metalness: 0.2,
      side: THREE.DoubleSide,
    })
  );
  tipEdge.position.set(0, -0.06, 0);
  tip.add(tipEdge);

  root.position.set(0, -1.2, 0);

  return {
    root,
    joints: { chest, hips, legs, monofin, tip, leftArm, rightArm },
  };
}
