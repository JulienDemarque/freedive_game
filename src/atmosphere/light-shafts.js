/**
 * Volumetric-looking god-ray cones for the dive column.
 *
 * Approach guided by Ultra-Water underwater shafts (Henyey–Greenstein
 * single-scatter lit through wave caustics) — we keep Mesh cylinders + a
 * phone-safe fragment flicker instead of half-res ray marches / RTs.
 *
 * Copyright (c) 2026 Humpalumps / IanCadle Ultra-Water — MIT; adapted ideas only.
 * See THIRD_PARTY_NOTICES.md.
 */

import * as THREE from "three";

const SHAFT_VERT = /* glsl */ `
varying vec2 vUv;
varying float vAlong;
void main() {
  vUv = uv;
  // Cylinder: y from -0.5..0.5 → 0 at top (surface) to 1 at bottom
  vAlong = 1.0 - (position.y + 0.5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHAFT_FRAG = /* glsl */ `
precision mediump float;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uTint;
uniform float uDepth;
uniform float uCausticMod;
uniform float uQuality; // 0 low … 1 high

varying vec2 vUv;
varying float vAlong;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Soft interference — same family as procedural caustics (wave caustic proxy)
float causticField(vec2 p, float t) {
  float caus = 0.0;
  float lim = mix(2.0, 4.0, uQuality);
  for (float f = 1.0; f <= 4.0; f++) {
    if (f > lim) break;
    caus += sin(p.x * f * 1.15 + p.y * f * 0.72 + t * 1.15);
    caus += sin(p.x * f * 0.78 - p.y * f * 1.25 - t * 0.88);
  }
  return pow(caus * 0.125 + 0.5, 2.6);
}

void main() {
  // Radial soft falloff from cylinder axis (uv.x around)
  float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;
  radial = pow(smoothstep(0.0, 1.0, radial), 1.35);

  // Beer–Lambert-ish dim along the shaft (brighter near surface)
  float along = smoothstep(1.0, 0.05, vAlong);
  float depthKill = exp(-uDepth * 0.045) * (1.0 - smoothstep(18.0, 28.0, uDepth));

  vec2 cp = vec2(vUv.x * 6.0, vAlong * 4.0 + uTime * 0.12);
  float caus = causticField(cp, uTime);
  // Ultra-Water idea: shafts lit through the same caustic field
  float flicker = mix(0.72, 1.18, caus);
  flicker = mix(1.0, flicker, uCausticMod);

  // Edge sparkle when high quality (cheap glitter along the cone)
  float spark = 0.0;
  if (uQuality > 0.45) {
    spark = pow(hash21(floor(cp * 18.0) + floor(uTime * 2.5)), 14.0) * 0.35;
  }

  float alpha = uOpacity * radial * along * depthKill * flicker;
  alpha += spark * uOpacity * radial * 0.4;
  vec3 col = uTint * (0.75 + 0.35 * caus + spark);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.55));
}
`;

/**
 * @param {{
 *   h: number, topR: number, botR: number, y: number,
 *   opacity: number, color: number, mid?: boolean,
 *   quality?: number,
 * }} opts
 */
export function createLightShaft(opts) {
  const {
    h,
    topR,
    botR,
    y,
    opacity,
    color,
    mid = false,
    quality = 1,
  } = opts;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uTint: { value: new THREE.Color(color) },
      uDepth: { value: 0 },
      uCausticMod: { value: mid ? 0.55 : 1 },
      uQuality: { value: quality },
    },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });

  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(topR, botR, h, 10, 1, true),
    material
  );
  mesh.position.y = y;
  mesh.userData = {
    kind: "lightShaft",
    baseOpacity: opacity,
    sway: 0.05 + Math.random() * 0.1,
    phase: Math.random() * Math.PI * 2,
    mid: !!mid,
    material,
  };
  return mesh;
}
