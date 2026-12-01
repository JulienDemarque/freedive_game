import * as THREE from "three";

/**
 * FG-5 / Slice 3 — ocean column environment (not the diver).
 */

function makeGradientTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#e2fff8");
  grad.addColorStop(0.05, "#8ee8df");
  grad.addColorStop(0.12, "#4ec4c8");
  grad.addColorStop(0.22, "#2a8aaa");
  grad.addColorStop(0.36, "#186878");
  grad.addColorStop(0.5, "#0e4060");
  grad.addColorStop(0.66, "#082848");
  grad.addColorStop(0.82, "#041428");
  grad.addColorStop(1, "#01040c");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCausticTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 48; i++) {
    g.fillStyle = `rgba(200,255,245,${0.04 + Math.random() * 0.09})`;
    g.beginPath();
    g.ellipse(
      Math.random() * 128,
      Math.random() * 128,
      4 + Math.random() * 14,
      2 + Math.random() * 6,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTerrainDisk(radius, segments, heightAmp, yBase, mat) {
  const geo = new THREE.CircleGeometry(radius, segments);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getY(i);
    const n =
      Math.sin(x * 0.18) * Math.cos(z * 0.14) * heightAmp +
      Math.sin(x * 0.41 + z * 0.27) * heightAmp * 0.45;
    pos.setZ(i, n);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yBase;
  return mesh;
}

function makeSnow(count, size, opacity, color, spreadXZ, depthSpan) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spreadXZ;
    pos[i * 3 + 1] = -Math.random() * depthSpan;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spreadXZ;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  pts.userData = { count, depthSpan };
  return pts;
}

/** @param {{ scene: import('three').Scene, surfaceY?: number }} opts */
export function createWorld(opts) {
  const { scene, surfaceY = 0 } = opts;

  const waterGroup = new THREE.Group();
  scene.add(waterGroup);

  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 44, 140, 64, 1, true),
    new THREE.MeshBasicMaterial({
      map: makeGradientTexture(),
      side: THREE.BackSide,
      fog: false,
    })
  );
  column.position.y = -66;
  waterGroup.add(column);

  const surface = new THREE.Mesh(
    new THREE.CircleGeometry(52, 72),
    new THREE.MeshBasicMaterial({
      color: 0xd8fff8,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = surfaceY + 0.04;
  scene.add(surface);

  const surfaceHalo = new THREE.Mesh(
    new THREE.RingGeometry(6, 28, 64),
    new THREE.MeshBasicMaterial({
      color: 0xe8fff8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  surfaceHalo.rotation.x = -Math.PI / 2;
  surfaceHalo.position.y = surfaceY + 0.02;
  scene.add(surfaceHalo);

  const causticTex = makeCausticTexture();
  const causticPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshBasicMaterial({
      map: causticTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  causticPlane.rotation.x = -Math.PI / 2;
  causticPlane.position.y = -0.6;
  scene.add(causticPlane);

  const causticGroup = new THREE.Group();
  scene.add(causticGroup);
  for (let i = 0; i < 22; i++) {
    const r = 0.9 + Math.random() * 3.2;
    const deepish = i > 14;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, 22),
      new THREE.MeshBasicMaterial({
        color: deepish ? 0xa8e8f0 : 0xe0fff8,
        transparent: true,
        opacity: (deepish ? 0.03 : 0.055) + Math.random() * 0.05,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(
      (Math.random() - 0.5) * 24,
      deepish ? -10 - Math.random() * 16 : -0.3 - Math.random() * 10,
      (Math.random() - 0.5) * 24
    );
    disc.userData = {
      baseY: disc.position.y,
      baseOpacity: disc.material.opacity,
      speed: 0.16 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
      mid: deepish,
    };
    causticGroup.add(disc);
  }

  const shaftGroup = new THREE.Group();
  scene.add(shaftGroup);
  function addShaft({ h, topR, botR, y, spread, opacity, color, mid }) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(topR, botR, h, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    shaft.position.set((Math.random() - 0.5) * spread, y, (Math.random() - 0.5) * spread);
    shaft.userData = {
      baseOpacity: opacity,
      sway: 0.05 + Math.random() * 0.1,
      phase: Math.random() * Math.PI * 2,
      mid: !!mid,
    };
    shaftGroup.add(shaft);
  }
  for (let i = 0; i < 12; i++) {
    const h = 14 + Math.random() * 22;
    addShaft({
      h,
      topR: 0.08 + Math.random() * 0.12,
      botR: 1.2 + Math.random() * 1.6,
      y: -h * 0.38,
      spread: 18,
      opacity: 0.045 + Math.random() * 0.04,
      color: 0xeafef8,
      mid: false,
    });
  }
  for (let i = 0; i < 7; i++) {
    const h = 10 + Math.random() * 14;
    addShaft({
      h,
      topR: 0.06,
      botR: 0.7 + Math.random() * 0.9,
      y: -18 - Math.random() * 14 - h * 0.3,
      spread: 14,
      opacity: 0.028 + Math.random() * 0.025,
      color: 0xb8e8f0,
      mid: true,
    });
  }

  const seabed = new THREE.Group();
  scene.add(seabed);
  const bedMat = new THREE.MeshStandardMaterial({
    color: 0x0e2a38,
    roughness: 0.95,
    metalness: 0.04,
    flatShading: true,
  });
  const deepBedMat = new THREE.MeshStandardMaterial({
    color: 0x071820,
    roughness: 1,
    metalness: 0.02,
    flatShading: true,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0x2a5a58,
    roughness: 0.85,
    metalness: 0.05,
    flatShading: true,
  });
  const abyssCoralMat = new THREE.MeshStandardMaterial({
    color: 0x1a3858,
    roughness: 0.9,
    metalness: 0.08,
    flatShading: true,
  });

  seabed.add(makeTerrainDisk(54, 72, 3.2, -90, deepBedMat));
  seabed.add(makeTerrainDisk(28, 48, 2.4, -38, bedMat));
  const reef = new THREE.Mesh(
    new THREE.IcosahedronGeometry(9, 1),
    new THREE.MeshStandardMaterial({
      color: 0x164850,
      roughness: 0.92,
      metalness: 0.05,
      flatShading: true,
    })
  );
  reef.position.set(10, -16, -8);
  reef.scale.set(1.6, 0.55, 1.35);
  seabed.add(reef);

  for (let i = 0; i < 48; i++) {
    const deep = i > 28;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.7 + Math.random() * 2.8, 0),
      deep ? deepBedMat : bedMat
    );
    const ang = Math.random() * Math.PI * 2;
    const rad = 6 + Math.random() * 22;
    rock.position.set(
      Math.cos(ang) * rad,
      deep ? -40 - Math.random() * 45 : -8 - Math.random() * 32,
      Math.sin(ang) * rad
    );
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.scale.set(1 + Math.random(), 0.4 + Math.random() * 1.1, 1 + Math.random());
    seabed.add(rock);
  }

  for (let i = 0; i < 28; i++) {
    const deep = i > 16;
    const blob = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.35 + Math.random() * 0.7, 0),
      deep ? abyssCoralMat : coralMat
    );
    const ang = Math.random() * Math.PI * 2;
    const rad = 5 + Math.random() * 18;
    blob.position.set(
      Math.cos(ang) * rad,
      deep ? -42 - Math.random() * 30 : -10 - Math.random() * 26,
      Math.sin(ang) * rad
    );
    blob.scale.set(1, 1.4 + Math.random(), 1);
    seabed.add(blob);
  }

  const kelpGroup = new THREE.Group();
  scene.add(kelpGroup);
  const kelpMats = [
    new THREE.MeshStandardMaterial({ color: 0x1f6a52, roughness: 0.72, metalness: 0.04, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x164a40, roughness: 0.78, metalness: 0.04, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x0e3a38, roughness: 0.85, metalness: 0.05, flatShading: true }),
  ];
  for (let i = 0; i < 42; i++) {
    const strand = new THREE.Group();
    const ang = Math.random() * Math.PI * 2;
    const rad = 5 + Math.random() * 18;
    const band = i % 3;
    const rootY =
      band === 0 ? -8 - Math.random() * 10 : band === 1 ? -18 - Math.random() * 16 : -32 - Math.random() * 18;
    strand.position.set(Math.cos(ang) * rad, rootY, Math.sin(ang) * rad);
    const mat = kelpMats[band];
    const segments = 6 + Math.floor(Math.random() * 5);
    let y = 0;
    for (let s = 0; s < segments; s++) {
      const leaf = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.1 + Math.random() * 0.1, 1.8 + Math.random() * 1.2, 3, 6),
        mat
      );
      leaf.position.y = y + 1.0;
      leaf.rotation.z = (Math.random() - 0.5) * 0.55;
      leaf.rotation.x = (Math.random() - 0.5) * 0.28;
      leaf.scale.x = 0.7 + Math.random() * 0.8;
      strand.add(leaf);
      if (s % 2 === 0) {
        const frond = new THREE.Mesh(
          new THREE.PlaneGeometry(0.55 + Math.random() * 0.5, 1.1 + Math.random() * 0.6),
          mat
        );
        frond.position.set((Math.random() - 0.5) * 0.3, y + 1.2, (Math.random() - 0.5) * 0.2);
        frond.rotation.y = Math.random() * Math.PI;
        frond.rotation.z = (Math.random() - 0.5) * 0.4;
        strand.add(frond);
      }
      y += 1.85 + Math.random() * 0.4;
    }
    strand.userData = { phase: Math.random() * Math.PI * 2, sway: 0.35 + Math.random() * 0.55 };
    kelpGroup.add(strand);
  }

  const fishGroup = new THREE.Group();
  scene.add(fishGroup);
  for (let i = 0; i < 22; i++) {
    const deep = i > 14;
    const fish = new THREE.Mesh(
      new THREE.ConeGeometry(0.14 + Math.random() * 0.1, 0.55 + Math.random() * 0.35, 5),
      new THREE.MeshBasicMaterial({
        color: deep ? 0x5a88b0 : 0x8ed4e0,
        transparent: true,
        opacity: deep ? 0.18 : 0.3,
        depthWrite: false,
      })
    );
    fish.rotation.z = -Math.PI / 2;
    fish.position.set(
      (Math.random() - 0.5) * 26,
      deep ? -35 - Math.random() * 40 : -4 - Math.random() * 30,
      (Math.random() - 0.5) * 26
    );
    fish.userData = {
      kind: "fish",
      speed: 0.55 + Math.random() * 1.5,
      radius: 4 + Math.random() * 11,
      phase: Math.random() * Math.PI * 2,
      baseY: fish.position.y,
      baseOpacity: fish.material.opacity,
    };
    fishGroup.add(fish);
  }
  for (let i = 0; i < 8; i++) {
    const jelly = new THREE.Group();
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.35 + Math.random() * 0.25, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({
        color: 0xa8d8e8,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      })
    );
    jelly.add(bell);
    const trail = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 1.2 + Math.random() * 0.8, 5, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x88c0d0,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    trail.position.y = -0.7;
    jelly.add(trail);
    jelly.position.set((Math.random() - 0.5) * 20, -20 - Math.random() * 45, (Math.random() - 0.5) * 20);
    jelly.userData = {
      kind: "jelly",
      speed: 0.25 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
      baseY: jelly.position.y,
      baseX: jelly.position.x,
      baseZ: jelly.position.z,
    };
    fishGroup.add(jelly);
  }

  const snowNear = makeSnow(900, 0.09, 0.55, 0xe8fff8, 42, 95);
  const snowFar = makeSnow(700, 0.045, 0.28, 0xa8d0d8, 56, 100);
  scene.add(snowNear);
  scene.add(snowFar);

  const depthRingGroup = new THREE.Group();
  scene.add(depthRingGroup);
  for (const band of [
    { d: 5, opacity: 0.14, color: 0xa8e8e0 },
    { d: 15, opacity: 0.11, color: 0x6ec8c8 },
    { d: 25, opacity: 0.1, color: 0x4aa0b0 },
    { d: 40, opacity: 0.08, color: 0x3a78a0 },
    { d: 50, opacity: 0.07, color: 0x2a5888 },
    { d: 70, opacity: 0.05, color: 0x1a3860 },
  ]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(12 + band.d * 0.05, 0.04, 8, 56),
      new THREE.MeshBasicMaterial({ color: band.color, transparent: true, opacity: band.opacity })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -band.d;
    depthRingGroup.add(ring);
  }

  return {
    surface,
    surfaceHalo,
    causticTex,
    causticPlane,
    causticGroup,
    shaftGroup,
    seabed,
    kelpGroup,
    fishGroup,
    snowNear,
    snowFar,
    depthRingGroup,
  };
}
