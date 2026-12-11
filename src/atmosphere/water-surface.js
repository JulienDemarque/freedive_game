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

varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vXZ;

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
  float e = 0.12;
  vec2 p = vXZ * 2.4 + vec2(uTime * 0.32, -uTime * 0.24);
  float n0 = vnoise(p);
  float nx = vnoise(p + vec2(e, 0.0)) - n0;
  float nz = vnoise(p + vec2(0.0, e)) - n0;
  if (uGlitter > 0.5) {
    vec2 p2 = vXZ * 5.8 + vec2(-uTime * 0.5, uTime * 0.38);
    float n1 = vnoise(p2);
    nx += 0.4 * (vnoise(p2 + vec2(e, 0.0)) - n1);
    nz += 0.4 * (vnoise(p2 + vec2(0.0, e)) - n1);
  }
  return normalize(Nup + vec3(nx, 0.0, nz) * 0.22);
}

float fbm2(vec2 p) {
  float a = 0.5 * vnoise(p);
  if (uCloudOctaves > 1.5) a += 0.25 * vnoise(p * 2.1 + 3.1);
  if (uCloudOctaves > 2.5) a += 0.125 * vnoise(p * 4.3 - 1.7);
  return a;
}

vec3 sampleSky(vec3 dir) {
  vec3 d = normalize(dir);
  float elev = clamp(d.y, -0.2, 1.0);
  float h = elev * 0.5 + 0.5;

  vec3 bandHorizon = vec3(0.55, 0.72, 0.82);
  vec3 bandMid = vec3(0.42, 0.68, 0.88);
  vec3 bandZenith = vec3(0.28, 0.52, 0.92);
  bandHorizon = mix(bandHorizon, uSkyHorizon, 0.35);
  bandZenith = mix(bandZenith, uSkyZenith * 0.65, 0.4);
  vec3 sky = mix(bandHorizon, bandMid, smoothstep(0.12, 0.5, h));
  sky = mix(sky, bandZenith, smoothstep(0.48, 0.92, h));

  vec2 cloudUv = d.xz / max(0.18, d.y + 0.4);
  cloudUv += vec2(uTime * 0.01, -uTime * 0.007);
  float clouds = fbm2(cloudUv * 1.35);
  clouds = smoothstep(0.32, 0.68, clouds);
  float cloudShade = fbm2(cloudUv * 2.8 + 8.0);
  vec3 cloudCol = mix(vec3(0.95, 0.97, 1.0), vec3(0.55, 0.66, 0.82), cloudShade);
  float cloudMask = clouds * 0.72 * clamp(elev + 0.2, 0.0, 1.0);
  sky = mix(sky, cloudCol, cloudMask);

  if (uCloudOctaves > 1.5) {
    float streaks = fbm2(cloudUv * vec2(0.55, 2.6) + 2.5);
    streaks = smoothstep(0.5, 0.82, streaks);
    sky = mix(sky, vec3(0.88, 0.93, 1.0), streaks * 0.35 * clamp(elev, 0.0, 1.0));
  }

  vec3 sunDir = normalize(vec3(0.28, 0.9, 0.18));
  float sunDot = max(dot(d, sunDir), 0.0);
  sky += vec3(1.0, 0.96, 0.85) * pow(sunDot, 56.0) * 0.85;
  sky += vec3(1.0, 0.94, 0.82) * pow(sunDot, 10.0) * 0.12;
  // Soft GGX-ish sun transmission lobe (Ultra-Water underside idea, cheap)
  float aT = mix(0.08, 0.04, uQuality);
  float dT = sunDot * sunDot * (aT * aT - 1.0) + 1.0;
  sky += vec3(1.0, 0.97, 0.9) * (aT * aT) / max(3.14159 * dT * dT, 1e-4) * 0.18;

  sky += vec3(0.1, 0.12, 0.1) * pow(1.0 - clamp(elev, 0.0, 1.0), 2.2);
  return max(sky, vec3(0.0));
}

// Wave-driven shade: Gerstner normal tilt paints the Snell disc
vec3 waveModulateSky(vec3 sky, vec3 Nup, vec3 Tdir) {
  float tilt = length(Nup.xz);
  float facing = clamp(Nup.y, 0.0, 1.0);
  float sunLean = clamp(dot(normalize(Nup), normalize(vec3(0.28, 0.9, 0.18))), 0.0, 1.0);
  float shade = 0.55 + 0.32 * facing + 0.38 * sunLean - 0.28 * tilt;
  vec3 cool = sky * vec3(0.78, 0.94, 1.14);
  vec3 warm = sky * vec3(1.14, 1.05, 0.88);
  sky = mix(cool, warm, sunLean);
  float ripple = 0.78 + 0.32 * vnoise(Tdir.xz * 5.5 + uTime * 0.18);
  ripple *= 0.88 + 0.24 * vnoise(vXZ * 0.35 + uTime * 0.08);
  // Extra crest banding so looking up never reads as a flat sticker
  float bands = 0.9 + 0.18 * sin(vXZ.x * 0.55 + uTime * 0.4) * sin(vXZ.y * 0.4 - uTime * 0.25);
  return sky * clamp(shade, 0.4, 1.4) * ripple * bands;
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

vec3 snellBlanket(vec3 I, vec3 Nw) {
  vec3 R = reflect(I, Nw);
  float up = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  // Ultra-Water deep colour: scatter * ambient + sun * view lean
  vec3 tir = uUnderColor * (0.22 + 0.78 * up);
  tir += vec3(0.012, 0.035, 0.045) * uTurbidity;
  tir *= (0.42 + 0.58 * uTurbidity);
  float deep = clamp(1.0 - R.y, 0.0, 1.0);
  tir *= mix(1.0, 0.4, deep * (1.0 - 0.7 * uTurbidity));
  // Depth colour falloff on the blanket (Beer–Lambert lean)
  float fall = exp(-uDepth * 0.018);
  tir *= mix(0.55, 1.0, fall);
  return tir;
}

void main() {
  vec3 Nbase = normalize(vNormalW);
  bool fromBelow = cameraPosition.y < vWorldPos.y + 0.05;
  vec3 I = normalize(vWorldPos - cameraPosition);
  vec3 col;

  if (fromBelow) {
    vec3 Nup = capillaryNormal(Nbase);
    vec3 Nw = -Nup;
    float F = fresnelWater(I, Nup, IOR_W);
    float Ttrans = 1.0 - F;
    vec3 tir = snellBlanket(I, Nw);

    vec3 Tr = refract(I, Nw, IOR_R);
    vec3 Tb = refract(I, Nw, IOR_B);
    vec3 Tdir = refract(I, Nw, IOR_W);

    // Roughness-blurred critical edge (Ultra-Water win = smoothstep(COS_CRIT ± edge))
    float cosi = clamp(dot(normalize(I), normalize(Nup)), 0.0, 1.0);
    float edgeW = mix(0.06, 0.028, uQuality);
    float win = smoothstep(COS_CRIT - edgeW, COS_CRIT + edgeW, cosi);

    bool fullTir = length(Tdir) < 1e-4 && win < 0.02;

    if (fullTir) {
      col = tir;
    } else {
      vec3 dirR = length(Tr) > 1e-4 ? normalize(Tr) : normalize(-Nw);
      vec3 dirB = length(Tb) > 1e-4 ? normalize(Tb) : dirR;
      vec3 dirM = length(Tdir) > 1e-4 ? normalize(Tdir) : normalize(-Nw);
      vec3 skyR = sampleSky(dirR);
      vec3 skyB = sampleSky(dirB);
      vec3 sky;
      if (uChroma > 0.5) {
        sky = vec3(skyR.r, 0.5 * (skyR.g + skyB.g), skyB.b);
      } else {
        sky = sampleSky(dirM);
      }
      sky = waveModulateSky(sky, Nup, dirM);
      float etendue = mix(1.0, N2, 0.45);
      sky *= uSkyLum * etendue * max(Ttrans, 0.02);
      // Depth falloff on the sky disc itself (Jerlov-ish)
      sky *= exp(-uDepth * 0.012);
      col = mix(sky, tir, F);
      col = mix(tir, col, clamp(win, 0.0, 1.0));

      if (uChroma > 0.5) {
        float fringe = step(length(Tb), 1e-4) * step(1e-4, length(Tr));
        col = mix(col, mix(tir, vec3(skyR.r * uSkyLum * N2 * 0.45, 0.03, 0.025), 0.65), fringe * 0.9);
      }
    }

    if (uGlitter > 0.5) {
      float edge = smoothstep(0.72, 0.9, F) * (1.0 - smoothstep(0.95, 0.999, F));
      float spark = pow(hash21(floor(vXZ * 36.0) + floor(uTime * 3.0)), 12.0);
      spark += 0.55 * pow(hash21(floor(vXZ * 52.0) - floor(uTime * 4.0)), 16.0);
      spark += 0.25 * pow(hash21(floor(vXZ * 70.0) + floor(uTime * 5.5)), 10.0);
      col += vec3(0.92, 0.97, 1.0) * spark * edge * uSkyLum * 1.55;
    }

    if (uUndersideCaus > 0.5) {
      float caus = undersideCaustic(vXZ, uTime);
      float sunAlign = pow(max(dot(normalize(-I), normalize(vec3(0.28, 0.9, 0.18))), 0.0), 3.5);
      float causGate = Ttrans * uSkyLum * (0.35 + 0.65 * sunAlign) * (1.0 - smoothstep(16.0, 24.0, uDepth));
      col += vec3(0.7, 0.92, 1.0) * caus * causGate * 0.16;
    }
  } else {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float F = fresnelSchlick(Nbase, V, F0);
    vec3 body = mix(vec3(0.12, 0.42, 0.48), vec3(0.05, 0.18, 0.28), clamp(uDepth / 12.0, 0.0, 1.0));
    vec3 refl = sampleSky(reflect(-V, Nbase));
    // Wave-modulated topside shade
    float tilt = length(Nbase.xz);
    body *= 0.85 + 0.25 * clamp(Nbase.y, 0.0, 1.0) - 0.15 * tilt;
    col = mix(body, refl, F);
  }

  float radial = 1.0 - smoothstep(34.0, 40.0, length(vXZ));
  float alpha = uOpacity * radial;
  if (fromBelow) {
    alpha = clamp(max(alpha, 0.88) * radial, 0.0, 0.99);
  }

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.99));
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
