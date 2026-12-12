/**
 * Phone-safe air–water interface: Gerstner swell + physically based Snell underside.
 *
 * Per-pixel wave normals → Snell's law refract (n=1.333) + exact Fresnel.
 * Transmitted rays sample procedural sky (window wobbles with waves).
 * TIR samples a throttled low-res underwater cubemap (seabed / fog / rocks)
 * with procedural fallback — never a black void.
 *
 * Techniques guided by IanCadle/Ultra-Water (MIT) underwater underside path:
 * roughness-blurred critical edge, deep-water TIR colour, sun transmission
 * lobe — rewritten for our single ShaderMaterial (no FFT / planar RTs).
 *
 * Gerstner math after GPU Gems Ch.1 / CaffeineViking osgw gerstner.glsl (MIT).
 * See THIRD_PARTY_NOTICES.md.
 */

import * as THREE from "three";
import { GERSTNER_WAVES } from "./water-surface-math.js";

export {
  WATER_IOR,
  FRESNEL_F0,
  GERSTNER_WAVES,
  gerstnerSteepnessSum,
  criticalCos,
  fresnelWaterExact,
} from "./water-surface-math.js";

const VERT = /* glsl */ `
precision mediump float;

uniform float uTime;
uniform float uWaveCount; // 3–6 active Gerstner components

varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vXZ;
varying vec2 vGridXZ; // undeformed world xz — Snell disc must ignore Gerstner lateral warp

// PlaneGeometry is XY with +Z normal; mesh rot.x=-PI/2 maps local Z → world Y.
// Displace in local space: (x,y) = horizontal, z = height.
vec3 gerstnerLocal(vec2 xz, float t, vec2 D, float A, float Q, float w, float phi, inout vec3 nAccum) {
  float theta = dot(D, xz) * w + t * phi;
  float s = sin(theta);
  float c = cos(theta);
  vec3 disp = vec3(Q * A * D.x * c, Q * A * D.y * c, A * s);
  nAccum.x -= D.x * w * A * c;
  nAccum.y -= D.y * w * A * c;
  nAccum.z -= Q * w * A * s;
  return disp;
}

void main() {
  vec3 pos = position;
  vec2 xz = pos.xy;
  vec3 nAccum = vec3(0.0, 0.0, 1.0);
  vec3 disp = vec3(0.0);

  // Undeformed grid in world XZ for a clean Snell disc
  vec4 gridWorld = modelMatrix * vec4(position, 1.0);
  vGridXZ = gridWorld.xz;

  // Wave table mirrors GERSTNER_WAVES; uWaveCount trims for low tier
  disp += gerstnerLocal(xz, uTime, vec2(1.0, 0.0), 0.11, 0.45, 0.55, 1.15, nAccum);
  if (uWaveCount > 1.5)
    disp += gerstnerLocal(xz, uTime, normalize(vec2(0.707, 0.707)), 0.08, 0.40, 0.85, 1.45, nAccum);
  if (uWaveCount > 2.5)
    disp += gerstnerLocal(xz, uTime, normalize(vec2(-0.2, 0.98)), 0.06, 0.35, 1.05, 1.70, nAccum);
  if (uWaveCount > 3.5)
    disp += gerstnerLocal(xz, uTime, normalize(vec2(0.85, -0.53)), 0.05, 0.32, 1.35, 2.05, nAccum);
  if (uWaveCount > 4.5)
    disp += gerstnerLocal(xz, uTime, normalize(vec2(-0.65, 0.76)), 0.035, 0.28, 1.85, 2.40, nAccum);
  if (uWaveCount > 5.5)
    disp += gerstnerLocal(xz, uTime, normalize(vec2(0.4, 0.92)), 0.025, 0.25, 2.35, 2.85, nAccum);

  pos += disp;
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normalize(nAccum));
  vXZ = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAG = /* glsl */ `
precision mediump float;

uniform float uTime;
uniform float uSkyLum;
uniform float uTurbidity;
uniform float uDepth;
uniform vec3 uUnderColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uOpacity;
uniform float uGlitter;      // 0/1
uniform float uChroma;       // 0/1 chromatic fringe
uniform float uCloudOctaves; // 1–3
uniform float uUndersideCaus;// 0/1
uniform float uQuality;      // 0–1
uniform float uWaveTilt;     // 0–1: wave normal weight for Snell
uniform samplerCube uEnvMap; // underwater scene for TIR
uniform float uEnvMix;       // 0–1 cubemap vs procedural blanket
uniform float uEnvReady;     // 0/1 after first cubemap capture

varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vXZ;
varying vec2 vGridXZ;

const float IOR_W = 1.333;
const float IOR_R = 1.331;
const float IOR_B = 1.337;
const float N2 = IOR_W * IOR_W;
const float F0 = 0.02;
// Ultra-Water: cos(critical) = sqrt(1 - 1/n²) ≈ 0.6614
const float COS_CRIT = 0.6614;

float fresnelSchlick(vec3 N, vec3 V, float f0) {
  return f0 + (1.0 - f0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
}

float fresnelWater(vec3 I, vec3 Nup, float ior) {
  float cosi = clamp(dot(normalize(I), normalize(Nup)), 0.0, 1.0);
  float k = 1.0 - ior * ior * (1.0 - cosi * cosi);
  if (k < 0.0) return 1.0;
  float cost = sqrt(k);
  float rs = (ior * cosi - cost) / (ior * cosi + cost);
  float rp = (cosi - ior * cost) / (cosi + ior * cost);
  return 0.5 * (rs * rs + rp * rp);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

// Analytic Gerstner normal in world XZ (matches VERT wave table) — smooth, not mesh-faceted
void gerstnerNormalAccum(vec2 xz, float t, vec2 D, float A, float Q, float w, float phi, inout vec3 nAccum) {
  float theta = dot(D, xz) * w + t * phi;
  float c = cos(theta);
  float s = sin(theta);
  // World: X←D.x, Y←height, Z←D.y  (plane was XY then rot -PI/2)
  nAccum.x -= D.x * w * A * c;
  nAccum.z -= D.y * w * A * c;
  nAccum.y -= Q * w * A * s;
}

vec3 waveFieldNormal() {
  // Evaluate on undeformed grid so Snell cone stays coherent while rim wobbles
  vec2 xz = vGridXZ;
  vec3 nAccum = vec3(0.0, 1.0, 0.0);
  float t = uTime;
  gerstnerNormalAccum(xz, t, vec2(1.0, 0.0), 0.11, 0.45, 0.55, 1.15, nAccum);
  gerstnerNormalAccum(xz, t, normalize(vec2(0.707, 0.707)), 0.08, 0.40, 0.85, 1.45, nAccum);
  gerstnerNormalAccum(xz, t, normalize(vec2(-0.2, 0.98)), 0.06, 0.35, 1.05, 1.70, nAccum);
  if (uQuality > 0.35) {
    gerstnerNormalAccum(xz, t, normalize(vec2(0.85, -0.53)), 0.05, 0.32, 1.35, 2.05, nAccum);
  }
  if (uQuality > 0.7) {
    gerstnerNormalAccum(xz, t, normalize(vec2(-0.65, 0.76)), 0.035, 0.28, 1.85, 2.40, nAccum);
    gerstnerNormalAccum(xz, t, normalize(vec2(0.4, 0.92)), 0.025, 0.25, 2.35, 2.85, nAccum);
  }
  // Soft capillary — kept mild so Snell rim glitters without blobbing the disc
  float e = 0.18;
  vec2 p = xz * 0.9 + vec2(t * 0.18, -t * 0.14);
  float n0 = vnoise(p);
  float nx = vnoise(p + vec2(e, 0.0)) - n0;
  float nz = vnoise(p + vec2(0.0, e)) - n0;
  vec2 p2 = xz * 1.8 + vec2(-t * 0.22, t * 0.16);
  float n1 = vnoise(p2);
  nx += 0.35 * (vnoise(p2 + vec2(e, 0.0)) - n1);
  nz += 0.35 * (vnoise(p2 + vec2(0.0, e)) - n1);
  nAccum += vec3(nx, 0.0, nz) * mix(0.03, 0.06, uQuality);
  return normalize(nAccum);
}

float fbm2(vec2 p) {
  float a = 0.5 * vnoise(p);
  if (uCloudOctaves > 1.5) a += 0.25 * vnoise(p * 2.1 + 3.1);
  if (uCloudOctaves > 2.5) a += 0.125 * vnoise(p * 4.3 - 1.7);
  return a;
}

// Soft clamp so ACES never clips the disc to a white square
vec3 softClampSky(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  float lim = 1.15;
  if (peak > lim) c *= lim / peak;
  return c;
}

vec3 sampleSky(vec3 dir) {
  vec3 d = normalize(dir);
  float elev = clamp(d.y, -0.15, 1.0);
  // Snell compresses the full sky into the disc — horizon packs near the rim (low elev)
  float h = elev * 0.5 + 0.5;
  float nearHorizon = 1.0 - smoothstep(0.02, 0.42, elev);

  vec3 bandHorizon = vec3(0.55, 0.72, 0.82);
  vec3 bandMid = vec3(0.28, 0.52, 0.82);
  vec3 bandZenith = vec3(0.14, 0.36, 0.86);
  bandHorizon = mix(bandHorizon, uSkyHorizon * 0.85, 0.4);
  bandZenith = mix(bandZenith, uSkyZenith * 0.55, 0.35);
  vec3 sky = mix(bandHorizon, bandMid, smoothstep(0.05, 0.42, h));
  sky = mix(sky, bandZenith, smoothstep(0.4, 0.92, h));
  // Brighter, warmer compressed horizon band at the disc edge
  sky = mix(sky, vec3(0.72, 0.82, 0.9), nearHorizon * 0.55);

  // Sharper cloud sheets — higher frequency, harder edges
  vec2 cloudUv = d.xz / max(0.16, d.y + 0.25);
  cloudUv += vec2(uTime * 0.005, -uTime * 0.0035);
  float clouds = fbm2(cloudUv * 3.2);
  float cloudBody = smoothstep(0.42, 0.55, clouds);
  float cloudShade = fbm2(cloudUv * 5.5 + 9.0);
  float edge = smoothstep(0.4, 0.5, clouds) * (1.0 - smoothstep(0.52, 0.72, clouds));
  vec3 cloudLit = vec3(0.98, 0.99, 1.0);
  vec3 cloudDim = vec3(0.28, 0.4, 0.58);
  vec3 cloudCol = mix(cloudDim, cloudLit, cloudShade);
  float cloudMask = cloudBody * 0.95 * clamp(elev + 0.05, 0.0, 1.0);
  sky = mix(sky, cloudCol, cloudMask);
  sky += vec3(0.15, 0.16, 0.18) * edge * 0.5 * clamp(elev, 0.0, 1.0);

  if (uCloudOctaves > 1.5) {
    float streaks = fbm2(cloudUv * vec2(0.5, 3.6) + 2.5);
    streaks = smoothstep(0.48, 0.78, streaks);
    sky = mix(sky, vec3(0.85, 0.9, 0.98), streaks * 0.4 * clamp(elev, 0.0, 1.0));
  }

  // Soft sun — avoid a glass-orb specular ball inside the disc
  vec3 sunDir = normalize(vec3(0.28, 0.9, 0.18));
  float sunDot = max(dot(d, sunDir), 0.0);
  sky += vec3(1.0, 0.92, 0.72) * pow(sunDot, 180.0) * 0.22;
  sky += vec3(1.0, 0.88, 0.7) * pow(sunDot, 48.0) * 0.1;
  sky += vec3(0.95, 0.85, 0.7) * pow(sunDot, 10.0) * 0.04;
  // Radial sun glitter streaks (wave-warped)
  float az = atan(d.x, d.z);
  float streak = pow(max(sunDot, 0.0), 6.0)
               * (0.55 + 0.45 * sin(az * 14.0 + uTime * 1.2 + vXZ.x * 0.15));
  streak *= 0.6 + 0.4 * vnoise(vec2(az * 3.0, elev * 8.0) + uTime * 0.2);
  sky += vec3(1.0, 0.95, 0.85) * streak * 0.08 * (0.35 + 0.65 * nearHorizon);

  return softClampSky(max(sky, vec3(0.0)));
}

// Organic wave luminance (fbm + soft swell) — avoid honeycomb/cell grids
float surfaceRipple(vec3 Nup) {
  float tilt = length(Nup.xz);
  float swell = 0.55 * sin(vGridXZ.x * 0.35 + uTime * 0.7)
              + 0.45 * sin(dot(vGridXZ, vec2(0.65, 0.75)) * 0.42 - uTime * 0.85);
  float organic = fbm2(vGridXZ * 0.22 + uTime * 0.08) - 0.35;
  float fine = vnoise(vGridXZ * 0.55 + uTime * 0.15) - 0.5;
  return clamp(0.7 + 0.18 * clamp(Nup.y, 0.0, 1.0) - 0.22 * tilt + 0.18 * swell + 0.35 * organic + 0.1 * fine, 0.48, 1.25);
}

vec3 waveModulateSky(vec3 sky, vec3 Nup, vec3 Tdir) {
  float sunLean = clamp(dot(normalize(Nup), normalize(vec3(0.28, 0.9, 0.18))), 0.0, 1.0);
  float shade = surfaceRipple(Nup) + 0.14 * sunLean;
  vec3 cool = sky * vec3(0.88, 0.96, 1.1);
  vec3 warm = sky * vec3(1.08, 1.02, 0.92);
  sky = mix(cool, warm, sunLean * 0.55);
  // Gentle living warp — same family as oblique look-ups
  float ripple = 0.86 + 0.16 * vnoise(Tdir.xz * 3.2 + uTime * 0.18)
               + 0.08 * vnoise(Tdir.xz * 7.0 - uTime * 0.22);
  return softClampSky(sky * clamp(shade * ripple, 0.5, 1.25));
}

float undersideCaustic(vec2 xz, float t) {
  vec2 p = xz * 0.12;
  float caus = 0.0;
  for (float f = 1.0; f <= 4.0; f++) {
    caus += sin(p.x * f * 1.1 + p.y * f * 0.7 + t * 1.2);
    caus += sin(p.x * f * 0.8 - p.y * f * 1.3 - t * 0.9);
  }
  return pow(caus * 0.125 + 0.5, 3.0);
}

// Lit TIR mirror of water column + seabed (wavy reflected scene, not flat green wash)
vec3 snellBlanket(vec3 I, vec3 Nw, vec3 Nup) {
  vec3 R = reflect(I, Nw);
  R = normalize(mix(R, vec3(R.x, -max(abs(R.y), 0.4), R.z), 0.55));
  float up = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  // Dimmer than sky porthole; still clearly lit (never black / neon void)
  vec3 fogShallow = vec3(0.05, 0.14, 0.18);
  vec3 fogDeep = vec3(0.015, 0.05, 0.08);
  vec3 fog = mix(fogShallow, fogDeep, clamp(uDepth / 18.0, 0.0, 1.0));
  // Less under-color wash — let bed / caustics read instead of flat green
  fog = mix(fog, uUnderColor * 1.15, 0.28);
  vec3 tir = fog * (0.65 + 0.45 * up);

  // Readable seabed / rock / algae mirror (the “ring” divers see outside Snell)
  vec2 bedUv = R.xz * (1.05 + 0.04 * uDepth) + vGridXZ * 0.06;
  float dunes = fbm2(bedUv * 0.35 - 1.5);
  float sand = fbm2(bedUv * 1.2 + 2.0);
  float ridges = fbm2(bedUv * 2.8 + 5.0);
  float rocks = smoothstep(0.48, 0.74, fbm2(bedUv * 2.2 + 9.0));
  float pebbles = smoothstep(0.58, 0.86, fbm2(bedUv * 5.5 - 3.0));
  float flora = smoothstep(0.35, 0.7, fbm2(bedUv * 1.6 - uTime * 0.02));
  // Looking “down” the reflected ray → more bed; toward surface horizon → lighter water
  float bedAmt = (1.0 - up) * 0.7 + 0.5;
  vec3 sandCol = vec3(0.18, 0.3, 0.26);
  vec3 rockCol = vec3(0.08, 0.14, 0.16);
  vec3 floraCol = vec3(0.1, 0.26, 0.14);
  vec3 bedCol = mix(sandCol, rockCol, rocks * 0.8);
  bedCol = mix(bedCol, floraCol, flora * 0.6 * (1.0 - clamp(uDepth / 28.0, 0.0, 1.0)));
  bedCol *= 0.55 + 0.55 * sand + 0.4 * ridges + 0.25 * pebbles;
  tir = mix(tir, bedCol, clamp(bedAmt * 0.95, 0.0, 0.92));
  float horizon = smoothstep(0.12, 0.65, up) * (0.3 + 0.7 * dunes);
  tir += fog * horizon * 0.45;
  tir += vec3(0.03, 0.08, 0.1) * (0.35 + 0.65 * uTurbidity);

  float rip = surfaceRipple(Nup);
  // Strong wavy mirror — same living surface as oblique look-ups
  float ripAmt = mix(0.55, 0.4, clamp(Nup.y, 0.0, 1.0));
  tir *= mix(1.0 - ripAmt, 1.0 + ripAmt, clamp(rip, 0.0, 1.0));
  // Fine + mid caustic shimmer on the TIR blanket (beat flat green wash)
  float caus = undersideCaustic(vGridXZ * 0.35, uTime);
  float caus2 = undersideCaustic(vGridXZ * 0.9 + 3.1, uTime * 1.15);
  float caus3 = undersideCaustic(vGridXZ * 1.6 - 1.7, uTime * 0.8);
  tir += fog * caus * 0.75 * (0.35 + 0.65 * (1.0 - up));
  tir += vec3(0.12, 0.24, 0.26) * caus2 * 0.45;
  tir += vec3(0.08, 0.18, 0.2) * caus3 * 0.32 * (0.45 + 0.55 * (1.0 - up));
  // Darker troughs between caustics so the mirror reads as wavy, not milky
  tir *= mix(0.72, 1.12, clamp(caus * 0.55 + caus2 * 0.45, 0.0, 1.0));
  // Wave-tilted luminance streaks (reflected swell)
  float swell = 0.5 + 0.5 * sin(dot(vGridXZ, vec2(0.55, 0.72)) * 0.6 - uTime * 1.15);
  float swell2 = 0.5 + 0.5 * sin(dot(vGridXZ, vec2(-0.4, 0.85)) * 0.9 + uTime * 0.85);
  tir *= 0.68 + 0.24 * swell * (0.45 + 0.55 * length(Nup.xz)) + 0.18 * swell2;
  float fall = exp(-uDepth * 0.025);
  tir *= mix(0.65, 1.0, fall);
  return max(tir, fog * 0.45);
}

// Soft-blurred cubemap sample (cheap; hides 16–64² face blockiness)
vec3 sampleEnvSoft(vec3 dir) {
  vec3 d = normalize(dir);
  vec3 col = textureCube(uEnvMap, d).rgb;
  if (uQuality > 0.35) {
    float s = mix(0.04, 0.022, uQuality);
    vec3 t1 = normalize(cross(d, vec3(0.0, 1.0, 0.02)));
    if (length(t1) < 1e-3) t1 = vec3(1.0, 0.0, 0.0);
    vec3 t2 = normalize(cross(d, t1));
    col += textureCube(uEnvMap, normalize(d + t1 * s)).rgb;
    col += textureCube(uEnvMap, normalize(d - t1 * s)).rgb;
    col += textureCube(uEnvMap, normalize(d + t2 * s)).rgb;
    col += textureCube(uEnvMap, normalize(d - t2 * s)).rgb;
    col *= 0.2;
  }
  return col;
}

// Cubemap TIR: seabed / rocks / column, fogged; procedural dominates to avoid cube artifacts
vec3 sampleTir(vec3 I, vec3 Nw, vec3 Nup) {
  vec3 R = reflect(I, Nw);
  // Bias reflection toward the bed so the mirror ring shows rocks/sand, not only fog column
  R = normalize(mix(R, vec3(R.x, -max(abs(R.y), 0.35), R.z), 0.45));
  vec3 procedural = snellBlanket(I, Nw, Nup);
  if (uEnvReady < 0.5 || uEnvMix < 0.01) return procedural;
  vec3 env = sampleEnvSoft(R);
  // Kill near-black cube voids / snow sparkles → lean on fog color
  float luma = dot(env, vec3(0.3, 0.5, 0.2));
  env = mix(uUnderColor * 1.6, env, smoothstep(0.02, 0.18, luma));
  float vis = exp(-uDepth * 0.038) * (0.5 + 0.5 * uEnvMix);
  env = mix(uUnderColor * 1.5, env, clamp(vis, 0.25, 0.9));
  float envRip = mix(1.0, surfaceRipple(Nup), 0.55);
  env *= envRip;
  // Cube adds rock/kelp silhouette into the mirror (avoid flat green wash)
  float mixW = clamp(uEnvMix * mix(0.45, 0.7, uQuality), 0.0, 0.78);
  return mix(procedural, env, mixW);
}

void main() {
  vec3 Nbase = normalize(vNormalW);
  bool fromBelow = cameraPosition.y < vWorldPos.y + 0.05;
  vec3 I = normalize(vWorldPos - cameraPosition);
  vec3 col;

  if (fromBelow) {
    // Mostly-round Snell disc with animated polar rim wobble (~8% radius).
    // Oblique keeps fuller Gerstner; nadir must NOT read as a glass orb.
    vec3 Nflat = vec3(0.0, 1.0, 0.0);
    vec3 Nwave = waveFieldNormal();
    vec3 Nmesh = Nbase;
    if (Nmesh.y < 0.0) Nmesh = -Nmesh;
    Nwave = normalize(mix(Nwave, Nmesh, 0.12));

    float nadir = smoothstep(0.62, 0.95, max(I.y, 0.0));
    // Keep enough wave weight at nadir for living rim + sky warp
    float tilt = clamp(uWaveTilt, 0.22, 0.58) * mix(1.0, 0.72, nadir);

    float cosiFlat = clamp(dot(normalize(I), Nflat), 0.0, 1.0);
    // Polar edge ripple — visibly ~8–10% of radius, multi-frequency glitter edge
    float az = atan(I.x, I.z);
    float edgeRip =
      0.07 * sin(az * 3.0 + uTime * 1.05) +
      0.045 * sin(az * 6.0 - uTime * 1.55) +
      0.032 * sin(az * 10.0 + uTime * 2.1) +
      0.02 * sin(az * 16.0 - uTime * 2.7 + vnoise(vGridXZ * 0.1 + uTime * 0.12) * 6.28);
    edgeRip *= mix(0.9, 1.2, nadir);
    // Map polar ripple onto critical cosine so the disc radius visibly breathes (~9%)
    float cosCritW = COS_CRIT * (1.0 - clamp(edgeRip, -0.16, 0.16) * 0.85);
    float cosiBase = cosiFlat + edgeRip * 0.05;

    float rimProx = 1.0 - smoothstep(cosCritW - 0.12, cosCritW + 0.05, cosiBase);
    float waveW = tilt * mix(0.32, 1.0, rimProx);
    vec3 Nup = normalize(mix(Nflat, Nwave, waveW));
    vec3 Nw = -Nup;

    float cosiWave = clamp(dot(normalize(I), Nup), 0.0, 1.0);
    // Sharper edge so polar wobble reads (soft edges wash into an orb)
    float edgeW = mix(0.012, 0.008, uQuality);
    // Window mask follows polar-rippled critical (not a perfect orb circle)
    float winRipple = smoothstep(cosCritW - edgeW, cosCritW + edgeW, cosiFlat);
    float winWave = smoothstep(COS_CRIT - edgeW * 1.15, COS_CRIT + edgeW, cosiWave);
    // Nadir: rippled polar mask owns the silhouette
    float win = mix(winWave, winRipple, mix(0.4, 0.78, nadir));

    float cosi = mix(cosiWave, cosiBase, mix(0.3, 0.55, nadir));
    float Fflat = fresnelWater(I, Nflat, IOR_W);
    float Fwave = fresnelWater(I, Nup, IOR_W);
    float F = mix(Fwave, Fflat, mix(0.25, 0.4, nadir));
    // Soften F outside the rippled window so the edge is the win mask, not a hard orb
    F = mix(1.0, F, win);
    float Ttrans = 1.0 - F;

    // Gentle sky warp — living water surface, same family as oblique look-ups
    vec3 NwRefr = -normalize(mix(Nflat, Nwave, mix(0.55, 0.85, rimProx) * mix(1.0, 0.85, nadir)));
    vec3 Tr = refract(I, NwRefr, IOR_R);
    vec3 Tb = refract(I, NwRefr, IOR_B);
    vec3 Tdir = refract(I, NwRefr, IOR_W);
    bool transmit = length(Tdir) > 1e-4 && win > 0.001;

    vec3 tir = sampleTir(I, Nw, Nup);
    vec3 sky = tir;

    if (transmit) {
      vec3 dirR = length(Tr) > 1e-4 ? normalize(Tr) : normalize(Tdir);
      vec3 dirB = length(Tb) > 1e-4 ? normalize(Tb) : dirR;
      vec3 dirM = length(Tdir) > 1e-4 ? normalize(Tdir) : normalize(-Nw);
      if (uChroma > 0.5) {
        vec3 skyR = sampleSky(dirR);
        vec3 skyB = sampleSky(dirB);
        sky = vec3(skyR.r, 0.5 * (skyR.g + skyB.g), skyB.b);
      } else {
        sky = sampleSky(dirM);
      }
      // Gentle sky distortion (wave-warped, not static glass)
      sky = waveModulateSky(sky, mix(Nup, Nflat, nadir * 0.12), dirM);
      // Snell packs horizon to the disc rim
      float snellT = clamp((cosi - cosCritW) / max(1.0 - cosCritW, 1e-3), 0.0, 1.0);
      float rimFade = 1.0 - snellT;
      vec3 horizonBand = mix(uSkyHorizon * 1.05, vec3(0.88, 0.92, 0.98), 0.55);
      sky = mix(sky, horizonBand, rimFade * rimFade * 0.45);
      float etendue = mix(1.05, N2, 0.28);
      float skyGain = max(uSkyLum, 0.55) * etendue * max(pow(max(Ttrans, 0.0), 0.85), 0.35);
      sky *= skyGain;
      sky *= mix(1.15, 0.78, clamp(uDepth / 22.0, 0.0, 1.0));
      float skyLum = dot(sky, vec3(0.3, 0.5, 0.2));
      float tirLum = dot(tir, vec3(0.3, 0.5, 0.2));
      if (skyLum < tirLum * 1.35) {
        sky *= (tirLum * 1.35) / max(skyLum, 1e-3);
      }
      sky = softClampSky(sky);
    }

    // Window mask owns the silhouette; Fresnel softens inside
    col = mix(tir, sky, win * (1.0 - F * 0.28));

    // Broken glitter flecks along the rippled rim — avoid continuous glow-ring orb
    float nearCrit = exp(-pow((cosiFlat - cosCritW) / 0.038, 2.0));
    float rim = nearCrit * (0.35 + 0.65 * win) * (0.35 + 0.65 * rimProx);
    float rimBreak = 0.2 + 0.8 * vnoise(vXZ * 28.0 + uTime * 2.8);
    float rimBreak2 = 0.25 + 0.75 * vnoise(vXZ * 48.0 - uTime * 3.4);
    float fleck = rimBreak * rimBreak2;
    col += vec3(0.82, 0.94, 1.0) * rim * fleck * 0.11 * max(uSkyLum, 0.5);
    if (uChroma > 0.5) {
      vec3 warm = col * vec3(1.12, 0.96, 0.88);
      vec3 cool = col * vec3(0.9, 0.98, 1.1);
      float side = clamp((cosi - cosCritW) / 0.05, -1.0, 1.0);
      col = mix(col, mix(warm, cool, side * 0.5 + 0.5), rim * fleck * 0.4);
    }

    if (uGlitter > 0.5) {
      float g0 = vnoise(vXZ * 3.2 + vec2(uTime * 0.35, -uTime * 0.28));
      float g1 = vnoise(vXZ * 6.5 - vec2(uTime * 0.5, uTime * 0.2));
      float g2 = vnoise(vXZ * 16.0 + uTime * 3.4);
      float sheen = smoothstep(0.55, 0.88, g0) * smoothstep(0.4, 0.75, g1);
      sheen = max(sheen, pow(smoothstep(0.78, 0.97, g2), 5.0));
      float glitterGate = rim * fleck * (0.35 + 0.65 * pow(max(dot(Nup, normalize(vec3(0.28, 0.9, 0.18))), 0.0), 2.0));
      col += vec3(0.98, 0.99, 1.0) * sheen * glitterGate * max(uSkyLum, 0.5) * 0.7;
    }

    if (uUndersideCaus > 0.5) {
      float caus = undersideCaustic(vXZ, uTime);
      float causM = undersideCaustic(vGridXZ * 0.55 + 2.3, uTime * 0.9);
      float sunAlign = pow(max(dot(normalize(-I), normalize(vec3(0.28, 0.9, 0.18))), 0.0), 3.5);
      // Stronger caustic flecks on the mirror (kill flat green wash)
      float causGate = (0.45 + 0.55 * Ttrans) * uSkyLum * (0.35 + 0.65 * sunAlign)
                     * (1.0 - smoothstep(18.0, 28.0, uDepth));
      col += vec3(0.5, 0.78, 0.9) * caus * causGate * mix(0.08, 0.14, nadir);
      col += vec3(0.12, 0.28, 0.3) * causM * (0.12 + 0.18 * (1.0 - win)) * mix(0.7, 1.0, nadir);
    }

    // Living surface luminance on disc + mirror (same family as oblique shots)
    float rip = surfaceRipple(Nup);
    rip = mix(rip, mix(1.0, rip, 0.88), nadir);
    col *= rip;
    col = softClampSky(col);
  } else {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float F = fresnelSchlick(Nbase, V, F0);
    vec3 body = mix(vec3(0.12, 0.42, 0.48), vec3(0.05, 0.18, 0.28), clamp(uDepth / 12.0, 0.0, 1.0));
    vec3 refl = sampleSky(reflect(-V, Nbase));
    float tiltAmt = length(Nbase.xz);
    body *= 0.85 + 0.25 * clamp(Nbase.y, 0.0, 1.0) - 0.15 * tiltAmt;
    col = mix(body, refl, F);
  }

  // Large plane (~220): keep underside opaque well past wide-FOV Snell framing
  float radial = 1.0 - smoothstep(95.0, 108.0, length(vGridXZ));
  float alpha = uOpacity * radial;
  if (fromBelow) {
    alpha = clamp(0.998 * radial, 0.0, 1.0);
  }

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.995));
}
`;

/**
 * @param {{
 *   surfaceY?: number, size?: number, segments?: number,
 *   waveCount?: number, glitter?: boolean, chromaticFringe?: boolean,
 *   cloudOctaves?: number, undersideCaustics?: boolean, quality?: number,
 *   envMap?: THREE.CubeTexture | null, envMix?: number,
 * }} opts
 */
export function createWaterSurface(opts = {}) {
  const {
    surfaceY = 0,
    size = 80,
    segments = 72,
    waveCount = GERSTNER_WAVES.length,
    glitter = true,
    chromaticFringe = true,
    cloudOctaves = 3,
    undersideCaustics = true,
    quality = 1,
    envMap = null,
    envMix = 0.85,
  } = opts;

  // Placeholder cube so samplerCube is always bound before first capture
  const placeholder = new THREE.CubeTexture();
  placeholder.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyLum: { value: 1 },
      uTurbidity: { value: 0 },
      uDepth: { value: 0 },
      uOpacity: { value: 0.78 },
      uUnderColor: { value: new THREE.Color(0x041820) },
      uSkyZenith: { value: new THREE.Color(0xf2fbff) },
      uSkyHorizon: { value: new THREE.Color(0xb8e4ec) },
      uWaveCount: { value: waveCount },
      uGlitter: { value: glitter ? 1 : 0 },
      uChroma: { value: chromaticFringe ? 1 : 0 },
      uCloudOctaves: { value: cloudOctaves },
      uUndersideCaus: { value: undersideCaustics ? 1 : 0 },
      uQuality: { value: quality },
      uWaveTilt: { value: 0.34 },
      uEnvMap: { value: envMap || placeholder },
      uEnvMix: { value: envMix },
      uEnvReady: { value: envMap ? 1 : 0 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = surfaceY + 0.04;
  mesh.frustumCulled = false;
  mesh.userData = {
    kind: "waterSurface",
    waveCount,
    segments,
  };

  return { mesh, material, waves: GERSTNER_WAVES };
}

/**
 * Procedural interference caustics — Rank 3a, wave-modulated + depth falloff.
 * Area-ratio splat (Ultra-Water / Wallace) skipped on phone; this sells the nets.
 * @param {{ size?: number, loops?: number, quality?: number }} opts
 */
export function createProceduralCaustics(opts = {}) {
  const { size = 60, loops = 4, quality = 1 } = opts;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.36 },
      uTint: { value: new THREE.Color(0xc8fff8) },
      uContrast: { value: 1 },
      uDepth: { value: 0 },
      uLoops: { value: loops },
      uQuality: { value: quality },
    },
    vertexShader: /* glsl */ `
      varying vec2 vXZ;
      void main() {
        vXZ = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uTint;
      uniform float uContrast;
      uniform float uDepth;
      uniform float uLoops;
      uniform float uQuality;
      varying vec2 vXZ;

      void main() {
        vec2 xz = vXZ * 0.12;
        // Slow Gerstner-ish drift so nets ride the swell (Ultra-Water wave coupling)
        xz += 0.035 * vec2(sin(uTime * 0.35 + xz.y), cos(uTime * 0.28 + xz.x));
        float caus = 0.0;
        for (float f = 1.0; f <= 4.0; f++) {
          if (f > uLoops) break;
          caus += sin(xz.x * f * 1.1 + xz.y * f * 0.7 + uTime * 1.2);
          caus += sin(xz.x * f * 0.8 - xz.y * f * 1.3 - uTime * 0.9);
        }
        caus = pow(caus * 0.125 + 0.5, 3.0);
        // Secondary ridge for sharper filaments on high/med
        if (uQuality > 0.35) {
          float ridge = abs(sin(xz.x * 3.2 + uTime * 0.7) * cos(xz.y * 2.8 - uTime * 0.55));
          caus = mix(caus, max(caus, pow(1.0 - ridge, 4.0)), 0.35);
        }
        caus = mix(0.35, caus, uContrast);
        // Depth colour falloff — residual to ~25 m
        float depthFade = exp(-uDepth * 0.055) * (1.0 - smoothstep(22.0, 28.0, uDepth));
        float alpha = caus * uOpacity * depthFade;
        vec3 tint = mix(uTint, uTint * vec3(0.55, 0.85, 1.15), smoothstep(0.0, 18.0, uDepth));
        gl_FragColor = vec4(tint * (0.65 + 0.35 * caus), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.6;
  mesh.userData = { kind: "proceduralCaustics" };
  return { mesh, material };
}
