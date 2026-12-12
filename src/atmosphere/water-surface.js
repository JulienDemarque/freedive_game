/**
 * Phone-safe air–water interface: Gerstner swell + Snell / Fresnel underside.
 *
 * Beyond #17 / looking-up-surface-optics: n²T sky, dark TIR mirror, capillary
 * rim glitter, chromatic ~0.5° fringe, underside caustic shimmer, cloud bands,
 * wave-modulated shade.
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
uniform float uWaveTilt;     // 0–1: how much Gerstner/capillary tilt Snell normals

varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vXZ;
varying vec2 vGridXZ;

const float IOR_W = 1.333;
const float IOR_R = 1.331;
const float IOR_B = 1.337;
const float N2 = IOR_W * IOR_W;
const float F0 = 0.02;
// Ultra-Water: cos(critical) = sqrt(1 - 1/n²) ≈ 0.6614 — blur window edge by roughness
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

vec3 capillaryNormal(vec3 Nup) {
  // Soft low-freq capillary tilt — gentle disc ripple, not jagged silhouette
  float e = 0.22;
  vec2 p = vXZ * 0.85 + vec2(uTime * 0.18, -uTime * 0.14);
  float n0 = vnoise(p);
  float nx = vnoise(p + vec2(e, 0.0)) - n0;
  float nz = vnoise(p + vec2(0.0, e)) - n0;
  vec2 p2 = vXZ * 1.7 + vec2(-uTime * 0.22, uTime * 0.16);
  float n1 = vnoise(p2);
  nx += 0.35 * (vnoise(p2 + vec2(e, 0.0)) - n1);
  nz += 0.35 * (vnoise(p2 + vec2(0.0, e)) - n1);
  return normalize(Nup + vec3(nx, 0.0, nz) * 0.08);
}

// Soft polar ripple — gentle wave lobes on the critical rim
float snellPolarRipple(vec2 xzCam) {
  float ang = atan(xzCam.y, xzCam.x);
  return 0.006 * sin(ang * 2.0 + uTime * 0.35)
       + 0.004 * sin(ang * 3.0 - uTime * 0.5)
       + 0.002 * sin(ang * 5.0 + uTime * 0.2);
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

  // Tame sun + glitter streaks toward the rim
  vec3 sunDir = normalize(vec3(0.28, 0.9, 0.18));
  float sunDot = max(dot(d, sunDir), 0.0);
  sky += vec3(1.0, 0.92, 0.72) * pow(sunDot, 320.0) * 0.4;
  sky += vec3(1.0, 0.88, 0.7) * pow(sunDot, 72.0) * 0.14;
  sky += vec3(0.95, 0.85, 0.7) * pow(sunDot, 12.0) * 0.05;
  // Radial sun glitter streaks (wave-warped)
  float az = atan(d.x, d.z);
  float streak = pow(max(sunDot, 0.0), 6.0)
               * (0.55 + 0.45 * sin(az * 14.0 + uTime * 1.2 + vXZ.x * 0.15));
  streak *= 0.6 + 0.4 * vnoise(vec2(az * 3.0, elev * 8.0) + uTime * 0.2);
  sky += vec3(1.0, 0.95, 0.85) * streak * 0.08 * (0.35 + 0.65 * nearHorizon);

  return softClampSky(max(sky, vec3(0.0)));
}

// High-contrast wave luminance — must be obvious across disc AND mirror
float surfaceRipple(vec3 Nup) {
  float tilt = length(Nup.xz);
  float w1 = sin(vGridXZ.x * 0.7 + uTime * 1.15);
  float w2 = sin(dot(vGridXZ, vec2(0.71, 0.71)) * 1.05 - uTime * 1.35);
  float w3 = sin(dot(vGridXZ, vec2(-0.4, 0.92)) * 1.55 + uTime * 0.95);
  float swell = 0.5 * w1 + 0.35 * w2 + 0.25 * w3;
  float fine = vnoise(vGridXZ * 0.9 + uTime * 0.22) - 0.5;
  // Remap to a wide luminance range so ripples survive softClamp/ACES
  return clamp(0.62 + 0.2 * clamp(Nup.y, 0.0, 1.0) - 0.28 * tilt + 0.28 * swell + 0.14 * fine, 0.4, 1.35);
}

vec3 waveModulateSky(vec3 sky, vec3 Nup, vec3 Tdir) {
  float sunLean = clamp(dot(normalize(Nup), normalize(vec3(0.28, 0.9, 0.18))), 0.0, 1.0);
  float shade = surfaceRipple(Nup) + 0.12 * sunLean;
  vec3 cool = sky * vec3(0.9, 0.97, 1.08);
  vec3 warm = sky * vec3(1.06, 1.02, 0.94);
  sky = mix(cool, warm, sunLean * 0.5);
  float ripple = 0.9 + 0.12 * vnoise(Tdir.xz * 2.8 + uTime * 0.14);
  return softClampSky(sky * clamp(shade * ripple, 0.55, 1.2));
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

// Dim lit TIR mirror of water + seabed (darker than sky disc, never flat cyan void)
vec3 snellBlanket(vec3 I, vec3 Nw, vec3 Nup) {
  vec3 R = reflect(I, Nw);
  float up = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 fogShallow = vec3(0.08, 0.26, 0.3);
  vec3 fogDeep = vec3(0.025, 0.09, 0.14);
  vec3 fog = mix(fogShallow, fogDeep, clamp(uDepth / 18.0, 0.0, 1.0));
  fog = mix(fog, uUnderColor * 1.8, 0.35);
  vec3 tir = fog * (0.85 + 0.45 * up);

  vec2 bedUv = R.xz * 1.5 + vGridXZ * 0.07;
  float bed = fbm2(bedUv * 1.3);
  float ridges = fbm2(bedUv * 2.8 + 4.0);
  float dunes = fbm2(bedUv * 0.5 - 2.0);
  float horizon = smoothstep(0.05, 0.65, up) * (0.35 + 0.65 * dunes);
  bed = smoothstep(0.18, 0.62, bed) * (0.3 + 0.7 * ridges);
  tir += vec3(0.1, 0.24, 0.26) * bed * 1.15;
  tir += vec3(0.12, 0.26, 0.3) * horizon * 0.85;
  tir += vec3(0.04, 0.1, 0.12) * (0.4 + 0.6 * uTurbidity);

  float rip = surfaceRipple(Nup);
  tir *= rip;
  float fall = exp(-uDepth * 0.03);
  tir *= mix(0.5, 1.0, fall);
  return max(tir, fog * 0.4);
}

void main() {
  vec3 Nbase = normalize(vNormalW);
  bool fromBelow = cameraPosition.y < vWorldPos.y + 0.05;
  vec3 I = normalize(vWorldPos - cameraPosition);
  vec3 col;

  if (fromBelow) {
    // Analytic Snell disc on undeformed grid + capillary/Gerstner ripple normals
    // so waves read across BOTH sky disc and lit TIR mirror (no planet-cap void).
    vec3 Nflat = vec3(0.0, 1.0, 0.0);
    // Blend soft capillary with mesh Gerstner for visible ripples without ragging the disc
    vec3 Nsoft = capillaryNormal(Nflat);
    vec3 Nwave = normalize(mix(Nsoft, Nbase, 0.35));
    float tilt = clamp(uWaveTilt, 0.2, 0.55);
    vec3 Nup = normalize(mix(Nflat, Nwave, tilt));
    vec3 Nw = -Nup;

    vec2 xzCam = vGridXZ - cameraPosition.xz;
    vec3 hitFlat = vec3(vGridXZ.x, 0.0, vGridXZ.y);
    vec3 Iflat = normalize(hitFlat - cameraPosition);
    float cosi = clamp(dot(Iflat, Nflat), 0.0, 1.0);
    // Artistic depth: slightly smaller effective window deeper (plus FOV in QA)
    float depthShrink = smoothstep(4.0, 18.0, uDepth) * 0.045;
    float cosCrit = COS_CRIT + snellPolarRipple(xzCam) + depthShrink;
    float fw = fwidth(cosi);
    float edgeW = max(mix(0.04, 0.028, uQuality), fw * 1.4);
    float win = smoothstep(cosCrit - edgeW, cosCrit + edgeW * 0.35, cosi);

    float F = fresnelWater(Iflat, Nup, IOR_W);
    float Ttrans = 1.0 - F;
    vec3 tir = snellBlanket(Iflat, Nw, Nup);

    vec3 Tr = refract(Iflat, Nw, IOR_R);
    vec3 Tb = refract(Iflat, Nw, IOR_B);
    vec3 Tdir = refract(Iflat, Nw, IOR_W);

    vec3 sky = tir;
    if (length(Tdir) > 1e-4 && win > 0.001) {
      vec3 dirR = length(Tr) > 1e-4 ? normalize(Tr) : normalize(Tdir);
      vec3 dirB = length(Tb) > 1e-4 ? normalize(Tb) : dirR;
      vec3 dirM = normalize(Tdir);
      vec3 skyR = sampleSky(dirR);
      vec3 skyB = sampleSky(dirB);
      if (uChroma > 0.5) {
        sky = vec3(skyR.r, 0.5 * (skyR.g + skyB.g), skyB.b);
      } else {
        sky = sampleSky(dirM);
      }
      sky = waveModulateSky(sky, Nup, dirM);
      // Compressed horizon near the critical rim (Snell packs horizon to the edge)
      float snellT = clamp((cosi - cosCrit) / max(1.0 - cosCrit, 1e-3), 0.0, 1.0);
      float rimProx = 1.0 - snellT;
      vec3 horizonBand = mix(uSkyHorizon * 0.95, vec3(0.82, 0.88, 0.95), 0.5);
      sky = mix(sky, horizonBand, rimProx * rimProx * 0.7);
      float etendue = mix(1.0, N2, 0.18);
      float rimT = pow(max(Ttrans, 0.0), 0.95);
      // Keep sky brighter than TIR at all depths (no inverted planet-cap)
      float skyGain = max(uSkyLum, 0.42) * etendue * max(rimT, 0.2);
      sky *= skyGain;
      sky *= mix(1.0, 0.55, clamp(uDepth / 22.0, 0.0, 1.0)); // dimmer deeper, still > mirror
      sky = softClampSky(sky);
    }

    // Soft refraction mix — wide falloff, no neon planet cutout
    float edgeBlend = smoothstep(cosCrit - edgeW * 4.0, cosCrit + edgeW * 1.4, cosi);
    float fMix = smoothstep(0.3, 0.85, F) * 0.45;
    col = mix(sky, tir, fMix);
    col = mix(tir, col, edgeBlend);

    // Thin bright rim (very subtle — avoid glowing planet ring)
    float rimDist = abs(cosi - cosCrit) / max(edgeW, 1e-4);
    float rim = exp(-rimDist * rimDist * 5.0) * edgeBlend * (1.0 - smoothstep(0.8, 1.0, edgeBlend));
    col += vec3(0.7, 0.9, 1.05) * rim * 0.18;
    if (uChroma > 0.5) {
      vec3 warm = col * vec3(1.1, 0.95, 0.9);
      vec3 cool = col * vec3(0.92, 0.97, 1.08);
      float side = clamp((cosi - cosCrit) / edgeW, -1.0, 1.0);
      col = mix(col, mix(warm, cool, side * 0.5 + 0.5), rim * 0.35);
    }

    if (uGlitter > 0.5) {
      float rimBand = exp(-rimDist * rimDist * 3.0) * edgeBlend;
      float g0 = vnoise(vGridXZ * 2.4 + vec2(uTime * 0.22, -uTime * 0.16));
      float sheen = smoothstep(0.52, 0.88, g0) * 0.4;
      col += vec3(0.92, 0.97, 1.0) * sheen * rimBand * uSkyLum * 0.14;
    }

    if (uUndersideCaus > 0.5) {
      float caus = undersideCaustic(vXZ, uTime);
      float sunAlign = pow(max(dot(normalize(-Iflat), normalize(vec3(0.28, 0.9, 0.18))), 0.0), 4.0);
      float causGate = Ttrans * uSkyLum * (0.35 + 0.65 * sunAlign) * (1.0 - smoothstep(14.0, 22.0, uDepth));
      // Soft shimmer only — avoid honeycomb cell pattern on the TIR field
      col += vec3(0.55, 0.82, 0.92) * caus * causGate * 0.045;
    }

    // Continuous high-contrast ripples over disc + mirror (survive tone map)
    float rip = surfaceRipple(Nup);
    col *= rip;
    col = softClampSky(col);
  } else {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float F = fresnelSchlick(Nbase, V, F0);
    vec3 body = mix(vec3(0.12, 0.42, 0.48), vec3(0.05, 0.18, 0.28), clamp(uDepth / 12.0, 0.0, 1.0));
    vec3 refl = sampleSky(reflect(-V, Nbase));
    float tilt = length(Nbase.xz);
    body *= 0.85 + 0.25 * clamp(Nbase.y, 0.0, 1.0) - 0.15 * tilt;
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
  } = opts;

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
      uWaveTilt: { value: 0.28 },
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
