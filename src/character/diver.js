import * as THREE from "three";

/**
 * Procedural monofin freediver — readable OTS silhouette.
 * Hierarchy: chest → hips → legs → monofin (traveling-wave dolphin kick joints).
 */
function makeMonofinBlade() {
  const shape = new THREE.Shape();
  // Crescent monofin: wide tips, scooped trailing edge
  shape.moveTo(0, 0.05);
  shape.lineTo(0.22, 0.02);
  shape.bezierCurveTo(0.55, -0.05, 0.72, -0.28, 0.78, -0.62);
  shape.bezierCurveTo(0.55, -0.48, 0.28, -0.42, 0, -0.4);
  shape.bezierCurveTo(-0.28, -0.42, -0.55, -0.48, -0.78, -0.62);
  shape.bezierCurveTo(-0.72, -0.28, -0.55, -0.05, -0.22, 0.02);
  shape.lineTo(0, 0.05);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.rotateX(-Math.PI / 2);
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
 *     tip: THREE.Mesh,
 *     leftArm: THREE.Group,
 *     rightArm: THREE.Group,
 *   }
 * }}
 */
export function createMonofinDiver() {
  const root = new THREE.Group();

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

  const chest = new THREE.Group();
  chest.position.y = 0.12;
  root.add(chest);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.48, 6, 14), suit);
  torso.position.y = 0.12;
  chest.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 16), skin);
  head.position.y = 0.62;
  chest.add(head);

  const hood = new THREE.Mesh(
    new THREE.SphereGeometry(0.195, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    suit
  );
  hood.position.y = 0.64;
  chest.add(hood);

  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.11), maskFrame);
  mask.position.set(0, 0.62, 0.13);
  chest.add(mask);
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.055, 0.035), lensMat);
  lens.position.set(0, 0.62, 0.185);
  chest.add(lens);

  // Streamlined arms locked forward (classic monofin posture)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.16, 0.42, 0.02);
  chest.add(leftArm);
  const leftUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 4, 8), suit);
  leftUpper.position.set(-0.02, 0.18, 0.08);
  leftUpper.rotation.x = -1.15;
  leftUpper.rotation.z = 0.12;
  leftArm.add(leftUpper);
  const leftFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.26, 4, 8), suit);
  leftFore.position.set(-0.02, 0.42, 0.22);
  leftFore.rotation.x = -1.35;
  leftArm.add(leftFore);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.16, 0.42, 0.02);
  chest.add(rightArm);
  const rightUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 4, 8), suit);
  rightUpper.position.set(0.02, 0.18, 0.08);
  rightUpper.rotation.x = -1.15;
  rightUpper.rotation.z = -0.12;
  rightArm.add(rightUpper);
  const rightFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.26, 4, 8), suit);
  rightFore.position.set(0.02, 0.42, 0.22);
  rightFore.rotation.x = -1.35;
  rightArm.add(rightFore);

  const hands = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), suit);
  hands.position.set(0, 0.58, 0.34);
  hands.scale.set(1.4, 0.7, 0.85);
  chest.add(hands);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 8, 22), accent);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = -0.18;
  chest.add(belt);

  const hips = new THREE.Group();
  hips.position.y = -0.22;
  root.add(hips);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.12, 4, 12), suit);
  pelvis.position.y = -0.02;
  hips.add(pelvis);

  // Legs glued together — monofin dolphin kick, not alternating flutter
  const legs = new THREE.Group();
  legs.position.y = -0.18;
  hips.add(legs);

  const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.38, 5, 12), suit);
  thigh.position.y = -0.22;
  thigh.scale.set(1.15, 1, 0.95);
  legs.add(thigh);

  const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.34, 5, 10), suit);
  shin.position.y = -0.58;
  shin.scale.set(1.05, 1, 0.9);
  legs.add(shin);

  const footPocket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.22), finMat);
  footPocket.position.set(0, -0.82, 0.04);
  footPocket.rotation.x = 0.2;
  legs.add(footPocket);

  const monofin = new THREE.Group();
  monofin.position.set(0, -0.88, 0.06);
  legs.add(monofin);

  const finNeck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.16), finMat);
  finNeck.position.set(0, -0.04, 0.04);
  monofin.add(finNeck);

  const blade = new THREE.Mesh(makeMonofinBlade(), bladeMat);
  blade.position.set(0, -0.08, 0.02);
  blade.scale.set(1.05, 1, 1.15);
  monofin.add(blade);

  // Trailing-edge tip joint (narrow — avoid the old 1.35-wide plate across the thighs)
  const tip = new THREE.Group();
  tip.position.set(0, -0.02, -0.52);
  monofin.add(tip);
  const tipEdge = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.012, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0x2a6a78,
      roughness: 0.45,
      metalness: 0.2,
      side: THREE.DoubleSide,
    })
  );
  tipEdge.position.set(0, 0, -0.08);
  tip.add(tipEdge);

  root.position.set(0, -1.2, 0);

  return {
    root,
    joints: { chest, hips, legs, monofin, tip, leftArm, rightArm },
  };
}
