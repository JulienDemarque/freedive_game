import * as THREE from "three";
import { createWorld } from "./world.js";
import {
  abyssGlowScale,
  causticFade,
  depthFactor,
  fogColorAtDepth,
  fogDensityAtDepth,
  lightFloor,
  midCausticFade,
  midGlowScale,
  midShaftFade,
  shaftFade,
  snowFarOpacity,
  snowFarSize,
  snowNearOpacity,
  snowNearSize,
} from "./helpers.js";

/**
 * FG-5 / Slice 3 — fog/light/color + world FX orchestration.
 * Character mesh/animation lives under src/character/ (monofin) — do not edit here.
 */

function driftSnow(pts, dt, rise, drift, time) {
  const arr = pts.geometry.attributes.position.array;
  const count = pts.userData.count;
  const span = pts.userData.depthSpan;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    arr[i3] += Math.sin(time * 0.2 + i) * drift * dt;
    arr[i3 + 1] += rise * dt;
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
 * }} opts
 */
export function createAtmosphere(opts) {
  const { scene, renderer, surfaceY = 0, maxVisualDepth = 90 } = opts;

  renderer.setClearColor(0x86d4c8, 1);
  scene.fog = new THREE.FogExp2(0x86d4c8, 0.018);

  const hemi = new THREE.HemisphereLight(0xd8ffe8, 0x031018, 1.08);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff8e8, 1.55);
  sun.position.set(12, 55, 6);
  scene.add(sun);
  const deepFill = new THREE.AmbientLight(0x04101a, 0.16);
  scene.add(deepFill);
  const shaftLight = new THREE.PointLight(0xf0ffe0, 2.0, 70, 1.35);
  shaftLight.position.set(0, 4, 5);
  scene.add(shaftLight);
  const midGlow = new THREE.PointLight(0x3a8aaa, 0.55, 45, 1.8);
  midGlow.position.set(0, -22, 0);
  scene.add(midGlow);
  const abyssGlow = new THREE.PointLight(0x1a3a68, 0.35, 55, 2);
  abyssGlow.position.set(0, -48, 2);
  scene.add(abyssGlow);

  renderer.toneMappingExposure = 1.12;

  const world = createWorld({ scene, surfaceY });

  function update(depth, diverPos) {
    const t = depthFactor(depth, maxVisualDepth);
    const { hex } = fogColorAtDepth(depth);
    scene.fog.color.setHex(hex);
    renderer.setClearColor(hex, 1);
    scene.fog.density = fogDensityAtDepth(depth);

    hemi.intensity = lightFloor(THREE.MathUtils.lerp(1.18, 0.2, t), 0.26);
    hemi.color.setHex(depth < 16 ? 0xd8ffe8 : depth < 36 ? 0x6ab0c0 : 0x3a6890);
    sun.intensity = THREE.MathUtils.lerp(1.65, 0.08, Math.pow(t, 0.8));
    sun.color.setHex(depth < 12 ? 0xfff8e8 : 0xe8f4ff);
    deepFill.intensity = lightFloor(THREE.MathUtils.lerp(0.1, 0.58, t), 0.3);
    renderer.toneMappingExposure = lightFloor(THREE.MathUtils.lerp(1.22, 0.68, t), 0.78);

    const px = diverPos?.x ?? 0;
    const pz = diverPos?.z ?? 0;
    // God rays die by twilight (~18–22 m)
    shaftLight.intensity = THREE.MathUtils.lerp(2.2, 0, THREE.MathUtils.clamp(depth / 20, 0, 1));
    shaftLight.position.x = px * 0.2;
    shaftLight.position.z = pz * 0.2 + 4;
    // Crossfade mid → abyss so ~40 m never drops to a black hole (playtest regression)
    midGlow.intensity = midGlowScale(depth);
    midGlow.position.set(px * 0.25, -22, pz * 0.25);
    abyssGlow.intensity = abyssGlowScale(depth);
    abyssGlow.position.set(px * 0.2, -48, pz * 0.2 + 2);

    world.surface.material.opacity = THREE.MathUtils.lerp(0.52, 0.01, Math.min(1, depth / 18));
    world.surfaceHalo.material.opacity = THREE.MathUtils.lerp(0.18, 0, Math.min(1, depth / 14));
    world.surfaceHalo.visible = depth < 16;
    world.causticPlane.material.opacity = THREE.MathUtils.lerp(0.4, 0, Math.min(1, depth / 16));
    world.causticPlane.visible = depth < 18;

    world.snowNear.material.opacity = snowNearOpacity(depth);
    world.snowNear.material.size = snowNearSize(depth);
    world.snowFar.material.opacity = snowFarOpacity(depth);
    world.snowFar.material.size = snowFarSize(depth);

    const cFade = causticFade(depth);
    const mcFade = midCausticFade(depth);
    for (const disc of world.causticGroup.children) {
      const fade = disc.userData.mid ? mcFade : cFade;
      disc.material.opacity = disc.userData.baseOpacity * fade;
      disc.visible = fade > 0.02;
    }
    const sFade = shaftFade(depth);
    const msFade = midShaftFade(depth);
    for (const shaft of world.shaftGroup.children) {
      const fade = shaft.userData.mid ? msFade : sFade;
      shaft.material.opacity = shaft.userData.baseOpacity * fade;
      shaft.visible = fade > 0.015;
    }

    for (const critter of world.fishGroup.children) {
      const u = critter.userData;
      if (u.kind === "jelly") {
        const op = THREE.MathUtils.lerp(0.2, 0.06, t);
        for (const child of critter.children) {
          if (child.material) child.material.opacity = op * (child === critter.children[0] ? 1 : 0.65);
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
    const pz = diverPos?.z ?? 0;

    world.causticTex.offset.x = (world.causticTex.offset.x + dt * 0.035) % 1;
    world.causticTex.offset.y = (world.causticTex.offset.y + dt * 0.022) % 1;
    world.causticPlane.position.x = px * 0.15;
    world.causticPlane.position.z = pz * 0.15;
    world.surfaceHalo.rotation.z = time * 0.02;

    for (const disc of world.causticGroup.children) {
      const u = disc.userData;
      disc.position.y = u.baseY + Math.sin(time * u.speed + u.phase) * 0.35;
      disc.rotation.z = time * 0.045 + u.phase;
    }
    for (const shaft of world.shaftGroup.children) {
      const u = shaft.userData;
      shaft.rotation.z = Math.sin(time * u.sway + u.phase) * (u.mid ? 0.035 : 0.055);
      shaft.position.x += Math.sin(time * 0.12 + u.phase) * dt * 0.05;
    }
    for (const strand of world.kelpGroup.children) {
      const u = strand.userData;
      strand.rotation.z = Math.sin(time * u.sway + u.phase) * 0.16;
      strand.rotation.x = Math.cos(time * u.sway * 0.7 + u.phase) * 0.1;
    }
    for (const critter of world.fishGroup.children) {
      const u = critter.userData;
      if (u.kind === "jelly") {
        const a = time * u.speed + u.phase;
        critter.position.x = u.baseX + Math.sin(a) * 1.8;
        critter.position.z = u.baseZ + Math.cos(a * 0.7) * 1.8;
        critter.position.y = u.baseY + Math.sin(a * 1.4) * 1.1;
        critter.scale.setScalar(1 + Math.sin(a * 2.2) * 0.06);
      } else {
        const a = time * u.speed * 0.25 + u.phase;
        critter.position.x = Math.cos(a) * u.radius + px * 0.15;
        critter.position.z = Math.sin(a) * u.radius + pz * 0.15;
        critter.position.y = u.baseY + Math.sin(a * 2) * 0.65;
        critter.rotation.y = -a + Math.PI / 2;
      }
    }

    driftSnow(world.snowNear, dt, 0.14, 0.08, time);
    driftSnow(world.snowFar, dt, 0.07, 0.04, time);
    world.snowNear.position.x = px * 0.35;
    world.snowNear.position.z = pz * 0.35;
    world.snowFar.position.x = px * 0.2;
    world.snowFar.position.z = pz * 0.2;

    world.kelpGroup.position.x = THREE.MathUtils.damp(world.kelpGroup.position.x, px * 0.35, 1, dt);
    world.kelpGroup.position.z = THREE.MathUtils.damp(world.kelpGroup.position.z, pz * 0.35, 1, dt);
    world.seabed.position.x = THREE.MathUtils.damp(world.seabed.position.x, px * 0.2, 0.8, dt);
    world.seabed.position.z = THREE.MathUtils.damp(world.seabed.position.z, pz * 0.2, 0.8, dt);
  }

  return { update, updateFx, world, lights: { hemi, sun, deepFill, shaftLight, midGlow, abyssGlow } };
}
