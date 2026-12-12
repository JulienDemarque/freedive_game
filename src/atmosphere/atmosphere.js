import * as THREE from "three";
import { createFlowField } from "../sim/index.js";
import { updateKelpForest } from "./flora.js";
import { detectQualityTier, qualityBudgets, qualityRelativeCost } from "./quality.js";
import { createUnderwaterEnvMap } from "./underwater-envmap.js";
import { createWorld } from "./world.js";
import {
  abyssGlowScale,
  causticFade,
  depthFactor,
  exposureAtDepth,
  fogColorAtDepth,
  fogDensityAtDepth,
  hemiColorAtDepth,
  lightFloor,
  midCausticFade,
  midGlowScale,
  midShaftFade,
  shaftFade,
  shaftTintAtDepth,
  snellWaveTilt,
  snellWindowOpacity,
  snowFarOpacity,
  snowFarSize,
  snowNearOpacity,
  snowNearSize,
  spectralMul,
  sunIntensityAtDepth,
} from "./helpers.js";

/**
 * FG-5 / Slice 3 — fog/light/color + world FX orchestration.
 * Character mesh/animation lives under src/character/ (monofin) — do not edit here.
 * Quality tier (Ultra-Water-inspired phone profile) lives in quality.js.
 */

/** Shared analytic flow — same field as 2D / sim (minimal wire-up). */
const flow3d = createFlowField();

function driftSnow(pts, dt, rise, drift, time, origin) {
  const arr = pts.geometry.attributes.position.array;
  const count = pts.userData.count;
  const span = pts.userData.depthSpan;
  const ox = origin?.x ?? 0;
  const oz = origin?.z ?? 0;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const wx = arr[i3] + ox;
    const wy = arr[i3 + 1];
    const wz = arr[i3 + 2] + oz;
    const v = flow3d.sample(wx, wy, wz, time);
    // Blend flow with a whisper of legacy rise so flakes still read as marine snow
    arr[i3] += v.vx * dt;
    arr[i3 + 1] += (v.vy * 0.65 + rise) * dt;
    arr[i3 + 2] += v.vz * dt;
    if (arr[i3 + 1] > 2) {
      arr[i3 + 1] = -span;
      arr[i3] = (Math.random() - 0.5) * 48;
      arr[i3 + 2] = (Math.random() - 0.5) * 48;
    }
  }
  pts.geometry.attributes.position.needsUpdate = true;
}

/**
 * @param {{
 *   scene: THREE.Scene,
 *   renderer: THREE.WebGLRenderer,
 *   surfaceY?: number,
 *   maxVisualDepth?: number,
 *   turbidity?: number,
 *   quality?: import('./quality.js').QualityTier,
 * }} opts
 */
export function createAtmosphere(opts) {
  const { scene, renderer, surfaceY = 0, maxVisualDepth = 150 } = opts;
  let turbidity = clampTurbidity(opts.turbidity ?? 0);
  const tier = opts.quality || detectQualityTier();
  const budgets = qualityBudgets(tier);

  const shallowFog = fogColorAtDepth(0, turbidity);
  renderer.setClearColor(shallowFog.hex, 1);
  scene.fog = new THREE.FogExp2(shallowFog.hex, fogDensityAtDepth(0, turbidity));

  // Ground lobe lifts monofin/rock undersides (avoid flat-black OTS fin)
  const hemi = new THREE.HemisphereLight(0xc8fff6, 0x1a3840, 1.05);
  scene.add(hemi);
  // Cool sun — warmth only in caustic discs, not the key light
  const sun = new THREE.DirectionalLight(0xe8f8ff, 1.45);
  sun.position.set(12, 55, 6);
  scene.add(sun);
  const deepFill = new THREE.AmbientLight(0x041018, 0.14);
  scene.add(deepFill);
  const shaftLight = new THREE.PointLight(0xd8fff8, 1.8, 70, 1.35);
  shaftLight.position.set(0, 4, 5);
  scene.add(shaftLight);
  const midGlow = new THREE.PointLight(0x3a8aaa, 0.45, 45, 1.8);
  midGlow.position.set(0, -22, 0);
  scene.add(midGlow);
  const abyssGlow = new THREE.PointLight(0x1a3a68, 0.28, 90, 2);
  abyssGlow.position.set(0, -80, 2);
  scene.add(abyssGlow);
  // Local fill so nearby rocks keep facet colour instead of crushing to black
  const rockFill = new THREE.PointLight(0x6ab8c8, 0.55, 28, 1.6);
  rockFill.position.set(0, -6, 4);
  scene.add(rockFill);

  renderer.toneMappingExposure = exposureAtDepth(0);
  // Ultra-Water mobile idea: lower resolution on low tier; hard-cap DPR
  if (typeof window !== "undefined") {
    const dpr = Math.min(window.devicePixelRatio || 1, budgets.pixelRatioCap);
    renderer.setPixelRatio(dpr);
  }

  const world = createWorld({ scene, surfaceY, quality: budgets });

  // Throttled underwater cubemap for Snell TIR (seabed / rocks / column)
  const envMap = createUnderwaterEnvMap({ renderer, scene, tier });
  envMap.setHiddenDuringCapture([
    world.surface,
    world.surfaceHalo,
    world.causticPlane,
    world.snowNear,
    world.snowFar,
    world.causticGroup,
    world.shaftGroup,
    world.depthRingGroup,
  ]);
  // Look-up QA may hide these for the main camera — still need them in the TIR cube
  envMap.setShownDuringCapture([world.seabed, world.kelpGroup, world.waterGroup]);
  const surfMat0 = world.surfaceMaterial ?? world.surface.material;
  if (surfMat0?.uniforms?.uEnvMap) {
    surfMat0.uniforms.uEnvMap.value = envMap.texture;
    surfMat0.uniforms.uEnvMix.value = budgets.envMapMix ?? envMap.budgets.envMix;
    surfMat0.uniforms.uEnvReady.value = 0;
  }

  function setTurbidity(value) {
    turbidity = clampTurbidity(value);
  }

  function update(depth, diverPos) {
    const t = depthFactor(depth, maxVisualDepth);
    const { hex } = fogColorAtDepth(depth, turbidity);
    scene.fog.color.setHex(hex);
    renderer.setClearColor(hex, 1);
    scene.fog.density = fogDensityAtDepth(depth, turbidity);

    const { mulB } = spectralMul(depth, turbidity);
    // Keep mid-column fill strong enough that seabed rocks keep shape (not black blobs)
    hemi.intensity = lightFloor(THREE.MathUtils.lerp(1.2, 0.32, t) * (0.85 + 0.15 * mulB), 0.34);
    hemi.color.setHex(hemiColorAtDepth(depth).hex);
    sun.intensity = Math.max(sunIntensityAtDepth(depth, turbidity), 0.22);
    // Cool sun grade — continuous, no warm/cold pop at 10 m
    const sunWarm = 1 - THREE.MathUtils.smoothstep(6, 14, depth);
    sun.color.setRGB(
      THREE.MathUtils.lerp(0xc8 / 255, 0xf2 / 255, sunWarm),
      THREE.MathUtils.lerp(0xe8 / 255, 0xfb / 255, sunWarm),
      1
    );
    // Dim blue fill — secondary to sun collapse (do not outshine mid)
    deepFill.intensity = lightFloor(THREE.MathUtils.lerp(0.18, 0.42, t), 0.22);
    renderer.toneMappingExposure = lightFloor(exposureAtDepth(depth), 0.55);

    const px = diverPos?.x ?? 0;
    const pz = diverPos?.z ?? 0;
    const tint = shaftTintAtDepth(depth, turbidity);
    shaftLight.color.setHex(tint.hex);
    shaftLight.intensity = THREE.MathUtils.lerp(2.0, 0, THREE.MathUtils.clamp(depth / 20, 0, 1));
    shaftLight.position.x = px * 0.2;
    shaftLight.position.z = pz * 0.2 + 4;
    midGlow.intensity = midGlowScale(depth);
    midGlow.position.set(px * 0.25, -22, pz * 0.25);
    abyssGlow.intensity = abyssGlowScale(depth);
    // Follow the diver into the abyss so 100–130 m stays readable.
    const abyssY = -Math.min(120, Math.max(48, depth * 0.85 + 10));
    abyssGlow.position.set(px * 0.2, abyssY, pz * 0.2 + 2);
    rockFill.intensity = lightFloor(THREE.MathUtils.lerp(0.7, 0.28, t), 0.28);
    rockFill.position.set(px * 0.15, -Math.min(depth + 4, 40), pz * 0.15 + 3);

    // Surface shader: Snell sky luminance + opacity from optics helpers
    const snellOp = snellWindowOpacity(depth, turbidity);
    const surfMat = world.surfaceMaterial ?? world.surface.material;
    if (surfMat?.uniforms) {
      const { mulB, mulG } = spectralMul(depth, turbidity);
      // Keep sky disc a bright porthole vs TIR at mid/deep (no inverted dark orb)
      surfMat.uniforms.uSkyLum.value = THREE.MathUtils.clamp(0.78 * mulB + 0.32 * mulG, 0.48, 1.05);
      surfMat.uniforms.uSkyZenith.value.setHex(depth < 12 ? 0xe8f6ff : depth < 20 ? 0xc8e0f0 : 0xa8c8e0);
      surfMat.uniforms.uSkyHorizon.value.setHex(depth < 12 ? 0xb8dce8 : depth < 20 ? 0x88b8c8 : 0x6a98a8);
      surfMat.uniforms.uTurbidity.value = turbidity;
      surfMat.uniforms.uDepth.value = depth;
      surfMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(snellOp + 0.2 * (1 - Math.min(1, depth / 18)), 0.04, 0.9);
      // Damped for nadir look-ups; oblique QA / play look-ups keep more ripple via shader
      if (surfMat.uniforms.uWaveTilt) {
        surfMat.uniforms.uWaveTilt.value = snellWaveTilt(depth, 0);
      }
      if (surfMat.uniforms.uEnvMix) {
        // Cube adds rock/kelp silhouette; procedural carries most of the mirror read
        const depthFade = 1 - Math.min(0.35, depth / 50);
        surfMat.uniforms.uEnvMix.value = (budgets.envMapMix ?? 0.85) * depthFade;
      }
      // Lit TIR under-color tracks fog/depth (not a black planet-cap void)
      const fogHex = fogColorAtDepth(depth, turbidity).hex;
      const fogCol = new THREE.Color(fogHex);
      const lift = 0.55 + 0.25 * (1 - Math.min(1, depth / 24));
      surfMat.uniforms.uUnderColor.value.setRGB(
        fogCol.r * lift * 0.55,
        fogCol.g * lift * 0.7,
        fogCol.b * lift * 0.75
      );
      world.surface.visible = depth < 35 || snellOp > 0.02;
    }
    // Halo stays off — Snell rim glitter / chroma own the edge look
    world.surfaceHalo.visible = false;

    const cFade = causticFade(depth, turbidity);
    const causMat = world.causticMaterial ?? world.causticPlane.material;
    if (causMat?.uniforms) {
      causMat.uniforms.uOpacity.value = 0.36 * cFade;
      causMat.uniforms.uContrast.value = THREE.MathUtils.lerp(1, 0.45, Math.min(1, depth / 22));
      causMat.uniforms.uTint.value.setHex(depth < 10 ? 0xc8fff8 : 0x88c8e0);
      if (causMat.uniforms.uDepth) causMat.uniforms.uDepth.value = depth;
    } else {
      world.causticPlane.material.opacity = 0.36 * cFade;
    }
    world.causticPlane.visible = depth < 28;

    world.snowNear.material.opacity = snowNearOpacity(depth, turbidity);
    world.snowNear.material.size = snowNearSize(depth);
    world.snowFar.material.opacity = snowFarOpacity(depth, turbidity);
    world.snowFar.material.size = snowFarSize(depth);

    const mcFade = midCausticFade(depth, turbidity);
    for (const disc of world.causticGroup.children) {
      const fade = disc.userData.mid ? mcFade : cFade;
      disc.material.opacity = disc.userData.baseOpacity * fade;
      disc.visible = fade > 0.02;
      // Tint: cyan-white shallow; blue-cyan mid; never warm deep
      if (!disc.userData.mid) {
        disc.material.color.setHex(depth < 10 ? 0xe0fff8 : 0xa8e0f0);
      } else {
        disc.material.color.setHex(0x88c8e0);
      }
    }
    const sFade = shaftFade(depth, turbidity);
    const msFade = midShaftFade(depth, turbidity);
    for (const shaft of world.shaftGroup.children) {
      const fade = shaft.userData.mid ? msFade : sFade;
      const mat = shaft.material;
      const base = shaft.userData.baseOpacity * fade;
      if (mat?.uniforms) {
        mat.uniforms.uOpacity.value = base;
        mat.uniforms.uDepth.value = depth;
        mat.uniforms.uTint.value.setHex(
          shaft.userData.mid ? tint.hex : shaftTintAtDepth(Math.min(depth, 8), turbidity).hex
        );
      } else if (mat) {
        mat.opacity = base;
        mat.color.setHex(
          shaft.userData.mid ? tint.hex : shaftTintAtDepth(Math.min(depth, 8), turbidity).hex
        );
      }
      shaft.visible = fade > 0.015;
    }

    for (const critter of world.fishGroup.children) {
      const u = critter.userData;
        if (u.kind === "jelly") {
        // Keep small bells readable; don't crush opacity into invisibility at mid depth
        const op = THREE.MathUtils.lerp(0.55, 0.22, t);
        for (let ci = 0; ci < critter.children.length; ci++) {
          const child = critter.children[ci];
          if (child.material) {
            child.material.opacity = op * (ci === 0 ? 1 : ci === 1 ? 0.75 : 0.55);
          }
        }
      } else if (critter.material && u.baseOpacity != null) {
        critter.material.opacity = THREE.MathUtils.lerp(u.baseOpacity, u.baseOpacity * 0.25, t);
      }
    }

    for (const ring of world.depthRingGroup.children) {
      const dy = Math.abs(-ring.position.y - depth);
      ring.material.opacity = THREE.MathUtils.clamp(0.14 - dy * 0.004, 0.02, 0.16);
    }
  }

  function updateFx(dt, time, diverPos) {
    const px = diverPos?.x ?? 0;
    const py = diverPos?.y ?? -5;
    const pz = diverPos?.z ?? 0;

    const surfMat = world.surfaceMaterial ?? world.surface.material;
    if (surfMat?.uniforms?.uTime) surfMat.uniforms.uTime.value = time;
    // Refresh underwater cubemap (throttled by tier). Keep seabed visible for capture.
    const didEnv = envMap.update(time, { x: px, y: py, z: pz });
    if (didEnv && surfMat?.uniforms?.uEnvReady) {
      surfMat.uniforms.uEnvReady.value = 1;
    }
    const causMat = world.causticMaterial ?? world.causticPlane.material;
    if (causMat?.uniforms?.uTime) causMat.uniforms.uTime.value = time;
    world.causticPlane.position.x = px * 0.15;
    world.causticPlane.position.z = pz * 0.15;
    world.surface.position.x = px * 0.04;
    world.surface.position.z = pz * 0.04;

    for (const disc of world.causticGroup.children) {
      const u = disc.userData;
      disc.position.y = u.baseY + Math.sin(time * u.speed + u.phase) * 0.35;
      disc.rotation.z = time * 0.045 + u.phase;
    }
    for (const shaft of world.shaftGroup.children) {
      const u = shaft.userData;
      shaft.rotation.z = Math.sin(time * u.sway + u.phase) * (u.mid ? 0.035 : 0.055);
      shaft.position.x += Math.sin(time * 0.12 + u.phase) * dt * 0.05;
      if (shaft.material?.uniforms?.uTime) shaft.material.uniforms.uTime.value = time;
    }
    updateKelpForest(world.kelpGroup, time, dt, diverPos);
    for (const critter of world.fishGroup.children) {
      const u = critter.userData;
      if (u.kind === "jelly") {
        // Advect from shared flow + weak pulse (replaces independent sine orbits)
        const v = flow3d.sample(
          critter.position.x,
          critter.position.y,
          critter.position.z,
          time
        );
        const pulse = Math.max(0, Math.sin(time * (0.7 + u.speed) + u.phase));
        const swim = 0.045 * pulse * pulse;
        critter.position.x += (v.vx + swim * 0.15) * dt;
        critter.position.y += (v.vy + swim * 0.7) * dt;
        critter.position.z += (v.vz + swim * 0.1) * dt;
        // Soft leash beside diver — avoid clustering on the camera frustum
        if (u.orbitId == null) u.orbitId = Math.floor(u.phase * 10) % 8;
        const ox = ((u.orbitId % 3) - 1) * 1.6;
        const oy = 0.5 - (u.orbitId % 3) * 0.45;
        const oz = 1.4 + (u.orbitId % 3) * 0.7; // slightly ahead of diver, clear of OTS cam
        const anchorX = px + ox;
        const anchorY = py + oy;
        const anchorZ = pz + oz;
        const dx = critter.position.x - anchorX;
        const dy = critter.position.y - anchorY;
        const dz = critter.position.z - anchorZ;
        const dist2 = dx * dx + dy * dy + dz * dz;
        if (dist2 > 120) {
          critter.position.x -= dx * 0.025;
          critter.position.y -= dy * 0.025;
          critter.position.z -= dz * 0.025;
        }
        if (critter.position.y > -0.8) critter.position.y = Math.min(-1.5, anchorY);
        const base = u.baseScale ?? 1;
        critter.scale.setScalar(base * (1 + pulse * 0.06));
      } else {
        const a = time * u.speed * 0.25 + u.phase;
        critter.position.x = Math.cos(a) * u.radius + px * 0.15;
        critter.position.z = Math.sin(a) * u.radius + pz * 0.15;
        critter.position.y = u.baseY + Math.sin(a * 2) * 0.65;
        critter.rotation.y = -a + Math.PI / 2;
      }
    }

    driftSnow(world.snowNear, dt, 0.04, 0.08, time, world.snowNear.position);
    driftSnow(world.snowFar, dt, 0.02, 0.04, time, world.snowFar.position);
    world.snowNear.position.x = px * 0.35;
    world.snowNear.position.z = pz * 0.35;
    world.snowFar.position.x = px * 0.2;
    world.snowFar.position.z = pz * 0.2;

    world.seabed.position.x = THREE.MathUtils.damp(world.seabed.position.x, px * 0.2, 0.8, dt);
    world.seabed.position.z = THREE.MathUtils.damp(world.seabed.position.z, pz * 0.2, 0.8, dt);
  }

  return {
    update,
    updateFx,
    world,
    envMap,
    /** Force a cubemap refresh (visual QA / look-up). Enables throttled updates. */
    refreshEnvMap(diverPos) {
      envMap.setEnabled(true);
      envMap.forceUpdate();
      const pos = diverPos || { x: 0, y: -5, z: 0 };
      const did = envMap.update(1e9, pos, { force: true });
      const surfMat = world.surfaceMaterial ?? world.surface.material;
      if (did && surfMat?.uniforms?.uEnvReady) surfMat.uniforms.uEnvReady.value = 1;
      return did;
    },
    /** Stop CubeCamera captures (normal OTS / after look-up QA). */
    setEnvMapEnabled(on) {
      envMap.setEnabled(on);
      if (!on) {
        const surfMat = world.surfaceMaterial ?? world.surface.material;
        if (surfMat?.uniforms?.uEnvReady) surfMat.uniforms.uEnvReady.value = 0;
      }
    },
    setTurbidity,
    getTurbidity: () => turbidity,
    quality: budgets,
    qualityTier: tier,
    relativeCost: qualityRelativeCost(tier),
    lights: { hemi, sun, deepFill, shaftLight, midGlow, abyssGlow, rockFill },
  };
}

function clampTurbidity(value) {
  return Math.min(1, Math.max(0, Number(value) || 0));
}
