import * as THREE from "three";
import { createKelpForest } from "./flora.js";
import { createLightShaft } from "./light-shafts.js";
import { qualityBudgets } from "./quality.js";
import { createProceduralCaustics, createWaterSurface } from "./water-surface.js";

/**
 * FG-5 / Slice 3 — ocean column environment (not the diver).
 * Surface = Gerstner + Snell/Fresnel shader (see water-surface.js).
 * Mesh counts / segments follow qualityBudgets (Ultra-Water-style phone profile).
 */

function makeGradientTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  // Abyss Horizon: warm foam → twilight → cold mid → near-black
  grad.addColorStop(0, "#f0ffe8");
  grad.addColorStop(0.04, "#b8f0d8");
  grad.addColorStop(0.1, "#6ed4c4");
  grad.addColorStop(0.18, "#3aa8b0");
  grad.addColorStop(0.28, "#1e7890");
  grad.addColorStop(0.4, "#145868");
  grad.addColorStop(0.55, "#0c3858");
  grad.addColorStop(0.7, "#071e38");
  grad.addColorStop(0.85, "#040e1c");
  grad.addColorStop(1, "#010308");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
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

/**
 * @param {{
 *   scene: import('three').Scene,
 *   surfaceY?: number,
 *   quality?: import('./quality.js').QualityTier | ReturnType<typeof qualityBudgets>,
 * }} opts
 */
export function createWorld(opts) {
  const { scene, surfaceY = 0 } = opts;
  const budgets =
    opts.quality && typeof opts.quality === "object" && "surfaceSegments" in opts.quality
      ? opts.quality
      : qualityBudgets(opts.quality || "high");
  const qNorm = budgets.tier === "low" ? 0.25 : budgets.tier === "medium" ? 0.6 : 1;

  const waterGroup = new THREE.Group();
  scene.add(waterGroup);

  // Tall enough for MAX_VISUAL_DEPTH ≈ 150 m (elite CWT range + margin).
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 48, 210, budgets.tier === "low" ? 32 : 64, 1, true),
    new THREE.MeshBasicMaterial({
      map: makeGradientTexture(),
      side: THREE.BackSide,
      fog: false,
    })
  );
  column.position.y = -100;
  waterGroup.add(column);

  const waterSurface = createWaterSurface({
    surfaceY,
    size: 220,
    segments: budgets.surfaceSegments,
    waveCount: budgets.gerstnerWaves,
    glitter: budgets.glitter,
    chromaticFringe: budgets.chromaticFringe,
    cloudOctaves: budgets.cloudOctaves,
    undersideCaustics: budgets.undersideCaustics,
    quality: qNorm,
  });
  const surface = waterSurface.mesh;
  scene.add(surface);

  const surfaceHalo = new THREE.Mesh(
    new THREE.RingGeometry(10, 22, 40),
    new THREE.MeshBasicMaterial({
      color: 0xc8f0f8,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  surfaceHalo.rotation.x = -Math.PI / 2;
  surfaceHalo.position.y = surfaceY + 0.01;
  surfaceHalo.visible = false;
  scene.add(surfaceHalo);

  const proceduralCaustics = createProceduralCaustics({
    size: 60,
    loops: budgets.causticLoops,
    quality: qNorm,
  });
  const causticPlane = proceduralCaustics.mesh;
  scene.add(causticPlane);

  const causticGroup = new THREE.Group();
  scene.add(causticGroup);
  for (let i = 0; i < budgets.causticDiscs; i++) {
    const r = 0.9 + Math.random() * 3.2;
    const deepish = i > budgets.causticDiscs * 0.65;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, budgets.tier === "low" ? 12 : 22),
      new THREE.MeshBasicMaterial({
        color: deepish ? 0x88c8e0 : 0xe0fff8,
        transparent: true,
        opacity: (deepish ? 0.035 : 0.065) + Math.random() * 0.05,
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
  for (let i = 0; i < budgets.shallowShafts; i++) {
    const h = 14 + Math.random() * 24;
    const shaft = createLightShaft({
      h,
      topR: 0.07 + Math.random() * 0.14,
      botR: 1.1 + Math.random() * 1.8,
      y: -h * 0.38,
      opacity: 0.028 + Math.random() * 0.022,
      color: 0xe8fff8,
      mid: false,
      quality: qNorm,
    });
    shaft.position.x = (Math.random() - 0.5) * 18;
    shaft.position.z = (Math.random() - 0.5) * 18;
    shaftGroup.add(shaft);
  }
  for (let i = 0; i < budgets.midShafts; i++) {
    const h = 10 + Math.random() * 14;
    const shaft = createLightShaft({
      h,
      topR: 0.05,
      botR: 0.65 + Math.random() * 0.85,
      y: -18 - Math.random() * 14 - h * 0.3,
      opacity: 0.01 + Math.random() * 0.01,
      color: 0x6ab0c8,
      mid: true,
      quality: qNorm,
    });
    shaft.position.x = (Math.random() - 0.5) * 14;
    shaft.position.z = (Math.random() - 0.5) * 14;
    shaftGroup.add(shaft);
  }

  const seabed = new THREE.Group();
  scene.add(seabed);
  // Lit rock palette — teal / sand / olive so facets read through fog (not black blobs)
  const makeRockMat = (color, emissive) =>
    new THREE.MeshLambertMaterial({
      color,
      emissive,
      emissiveIntensity: 0.55,
      flatShading: true,
    });
  const bedMat = makeRockMat(0x2a6870, 0x143848);
  const deepBedMat = makeRockMat(0x1e5060, 0x102838);
  const rockMats = [
    makeRockMat(0x3a7880, 0x1a4050),
    makeRockMat(0x4a8070, 0x204838),
    makeRockMat(0x5a8870, 0x284838),
    makeRockMat(0x3a6888, 0x183850),
    makeRockMat(0x688878, 0x284840),
    makeRockMat(0x2e6070, 0x143040),
  ];
  const deepRockMats = [
    makeRockMat(0x2a5870, 0x142838),
    makeRockMat(0x306080, 0x183048),
    makeRockMat(0x245060, 0x102030),
  ];
  const coralMat = new THREE.MeshLambertMaterial({
    color: 0x4a9088,
    emissive: 0x184038,
    emissiveIntensity: 0.4,
    flatShading: true,
  });
  const abyssCoralMat = new THREE.MeshLambertMaterial({
    color: 0x3a6888,
    emissive: 0x102838,
    emissiveIntensity: 0.42,
    flatShading: true,
  });

  const bedSeg = budgets.tier === "low" ? 40 : 72;
  seabed.add(makeTerrainDisk(54, bedSeg, 3.2, -148, deepBedMat));
  seabed.add(makeTerrainDisk(28, Math.max(24, bedSeg - 24), 2.4, -38, bedMat));
  const reef = new THREE.Mesh(
    new THREE.IcosahedronGeometry(9, 1),
    makeRockMat(0x246058, 0x0c2828)
  );
  reef.position.set(10, -16, -8);
  reef.scale.set(1.6, 0.55, 1.35);
  seabed.add(reef);

  const rockCount = budgets.tier === "low" ? 24 : budgets.tier === "medium" ? 32 : 40;
  for (let i = 0; i < rockCount; i++) {
    const deep = i > rockCount * 0.58;
    const mats = deep ? deepRockMats : rockMats;
    const detail = i % 3 === 0 ? 1 : 0;
    const rock = new THREE.Mesh(
      detail
        ? new THREE.IcosahedronGeometry(0.55 + Math.random() * 1.6, 1)
        : new THREE.DodecahedronGeometry(0.55 + Math.random() * 1.8, 0),
      mats[i % mats.length]
    );
    const ang = Math.random() * Math.PI * 2;
    const rad = 7 + Math.random() * 20;
    rock.position.set(
      Math.cos(ang) * rad,
      deep ? -55 - Math.random() * 85 : -8 - Math.random() * 32,
      Math.sin(ang) * rad
    );
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    // Milder scale — fewer frame-dominating slabs
    rock.scale.set(
      0.85 + Math.random() * 0.75,
      0.45 + Math.random() * 0.85,
      0.85 + Math.random() * 0.75
    );
    seabed.add(rock);
  }

  const coralCount = budgets.tier === "low" ? 14 : budgets.tier === "medium" ? 22 : 28;
  for (let i = 0; i < coralCount; i++) {
    const deep = i > coralCount * 0.55;
    const blob = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.35 + Math.random() * 0.7, 0),
      deep ? abyssCoralMat : coralMat
    );
    const ang = Math.random() * Math.PI * 2;
    const rad = 5 + Math.random() * 18;
    blob.position.set(
      Math.cos(ang) * rad,
      deep ? -60 - Math.random() * 70 : -10 - Math.random() * 26,
      Math.sin(ang) * rad
    );
    blob.scale.set(1, 1.4 + Math.random(), 1);
    seabed.add(blob);
  }

  const { kelpGroup } = createKelpForest({ scene });
  if (budgets.kelpScale < 0.99) {
    kelpGroup.scale.setScalar(budgets.kelpScale);
  }

  const fishGroup = new THREE.Group();
  scene.add(fishGroup);
  const fishCount = budgets.tier === "low" ? 12 : 22;
  for (let i = 0; i < fishCount; i++) {
    const deep = i > fishCount * 0.65;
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
      deep ? -40 - Math.random() * 90 : -4 - Math.random() * 30,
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
  // Bell diameter ~20–40 cm (radius 0.10–0.20) — readable on phone vs ~1.8 m diver.
  const jellyCount = budgets.tier === "low" ? 3 : 4;
  for (let i = 0; i < jellyCount; i++) {
    const jelly = new THREE.Group();
    const rareLarge = i === 0;
    const bellR = rareLarge ? 0.18 + Math.random() * 0.02 : 0.1 + Math.random() * 0.06;
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(bellR, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshBasicMaterial({
        color: 0xd8faff,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    jelly.add(bell);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(bellR * 0.42, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({
        color: 0xf4fffe,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    core.position.y = bellR * 0.05;
    jelly.add(core);
    // Thin tentacle strands (avoid fat cones that read as giant domes)
    const tentMat = new THREE.MeshBasicMaterial({
      color: 0xb0e0ec,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const tentCount = 6;
    for (let t = 0; t < tentCount; t++) {
      const ang = (t / tentCount) * Math.PI * 2;
      const len = bellR * (2.6 + (t % 3) * 0.55);
      const tent = new THREE.Mesh(
        new THREE.CylinderGeometry(bellR * 0.045, bellR * 0.012, len, 4),
        tentMat
      );
      tent.position.set(
        Math.cos(ang) * bellR * 0.4,
        -bellR * 0.4 - len * 0.45,
        Math.sin(ang) * bellR * 0.4
      );
      jelly.add(tent);
    }
    jelly.position.set(
      (Math.random() - 0.5) * 14,
      -8 - Math.random() * 36,
      (Math.random() - 0.5) * 14
    );
    jelly.userData = {
      kind: "jelly",
      speed: 0.25 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
      baseScale: 1,
      bellR,
      baseY: jelly.position.y,
      baseX: jelly.position.x,
      baseZ: jelly.position.z,
    };
    fishGroup.add(jelly);
  }

  const snowNear = makeSnow(budgets.snowNear, 0.09, 0.55, 0xe8fff8, 42, 155);
  const snowFar = makeSnow(budgets.snowFar, 0.045, 0.28, 0xa8d0d8, 56, 160);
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
    { d: 100, opacity: 0.04, color: 0x122848 },
    { d: 130, opacity: 0.035, color: 0x0c1830 },
  ]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(12 + band.d * 0.05, 0.04, 8, budgets.tier === "low" ? 32 : 56),
      new THREE.MeshBasicMaterial({ color: band.color, transparent: true, opacity: band.opacity })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -band.d;
    depthRingGroup.add(ring);
  }

  return {
    surface,
    surfaceMaterial: waterSurface.material,
    surfaceHalo,
    snellWindow: null,
    snellBlanket: null,
    causticPlane,
    causticMaterial: proceduralCaustics.material,
    causticTex: null,
    causticGroup,
    shaftGroup,
    waterGroup,
    seabed,
    kelpGroup,
    fishGroup,
    snowNear,
    snowFar,
    depthRingGroup,
    quality: budgets,
  };
}
