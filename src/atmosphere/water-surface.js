import * as THREE from "three";
import { GERSTNER_WAVES } from "./water-surface-math.js";

export {
  WATER_IOR,
  FRESNEL_F0,
  GERSTNER_WAVES,
  gerstnerSteepnessSum,
} from "./water-surface-math.js";

/**
 * Phone-safe air–water interface: Gerstner swell + Snell / Fresnel underside.
 * Rank 1–2 from water-surface-gaming.md — no Water2 / FFT / SSR.
 *
 * Gerstner math after GPU Gems Ch.1 / CaffeineViking osgw gerstner.glsl (MIT).
 */

const VERT = /* glsl */ `
uniform float uTime;

varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vXZ;

// PlaneGeometry is XY with +Z normal; mesh rot.x=-PI/2 maps local Z → world Y.
// Displace in local space: (x,y) = horizontal, z = height.
// Wave table mirrors GERSTNER_WAVES in water-surface.js (6 components).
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

  disp += gerstnerLocal(xz, uTime, vec2(1.0, 0.0), 0.11, 0.45, 0.55, 1.15, nAccum);
  disp += gerstnerLocal(xz, uTime, normalize(vec2(0.707, 0.707)), 0.08, 0.40, 0.85, 1.45, nAccum);
  disp += gerstnerLocal(xz, uTime, normalize(vec2(-0.2, 0.98)), 0.06, 0.35, 1.05, 1.70, nAccum);
  disp += gerstnerLocal(xz, uTime, normalize(vec2(0.85, -0.53)), 0.05, 0.32, 1.35, 2.05, nAccum);
  disp += gerstnerLocal(xz, uTime, normalize(vec2(-0.65, 0.76)), 0.035, 0.28, 1.85, 2.40, nAccum);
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

uniform float uSkyLum;
uniform float uTurbidity;
uniform float uDepth;
uniform vec3 uUnderColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uOpacity;

varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vXZ;

const float IOR_W = 1.333;
const float F0 = 0.02;

float fresnelSchlick(vec3 N, vec3 V, float f0) {
  return f0 + (1.0 - f0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
}

// Exact-ish Fresnel water→air (Schlick fails at critical angle)
float fresnelWater(vec3 I, vec3 Nup) {
  float cosi = clamp(dot(-I, Nup), 0.0, 1.0);
  float k = 1.0 - IOR_W * IOR_W * (1.0 - cosi * cosi);
  if (k < 0.0) return 1.0;
  float cost = sqrt(k);
  float rs = (IOR_W * cosi - cost) / (IOR_W * cosi + cost);
  float rp = (cosi - IOR_W * cost) / (cosi + IOR_W * cost);
  return 0.5 * (rs * rs + rp * rp);
}

vec3 sampleSky(vec3 dir) {
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(h, 0.65));
  float sun = pow(max(dot(normalize(dir), normalize(vec3(0.25, 0.9, 0.15))), 0.0), 48.0);
  sky += vec3(1.0, 0.97, 0.9) * sun * 0.55 * uSkyLum;
  return sky;
}

void main() {
  vec3 Nup = normalize(vNormalW);
  // Plane normal +Y: front face = air side; back = underwater looking up
  bool fromBelow = !gl_FrontFacing;
  vec3 I = normalize(vWorldPos - cameraPosition);
  vec3 col;

  if (fromBelow) {
    // Water→air: normal into incident medium (water) = -Nup
    vec3 Nw = -Nup;
    vec3 T = refract(I, Nw, IOR_W);
    float F = fresnelWater(I, Nup);
    vec3 tir = uUnderColor + vec3(0.02, 0.045, 0.055) * uTurbidity;

    if (length(T) < 1e-4) {
      col = tir * (0.5 + 0.4 * uTurbidity);
    } else {
      vec3 sky = sampleSky(normalize(T)) * uSkyLum;
      col = mix(sky, tir, F);
    }
  } else {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float F = fresnelSchlick(Nup, V, F0);
    vec3 body = mix(vec3(0.12, 0.42, 0.48), vec3(0.05, 0.18, 0.28), clamp(uDepth / 12.0, 0.0, 1.0));
    vec3 refl = sampleSky(reflect(-V, Nup));
    col = mix(body, refl, F);
  }

  float radial = 1.0 - smoothstep(34.0, 40.0, length(vXZ));
  float alpha = uOpacity * radial;
  if (fromBelow) {
    alpha = clamp(max(alpha, 0.4 * uSkyLum) * radial, 0.0, 0.92);
  }

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
}
`;

/**
 * @param {{ surfaceY?: number, size?: number, segments?: number }} opts
 */
export function createWaterSurface(opts = {}) {
  const { surfaceY = 0, size = 80, segments = 72 } = opts;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyLum: { value: 1 },
      uTurbidity: { value: 0 },
      uDepth: { value: 0 },
      uOpacity: { value: 0.78 },
      uUnderColor: { value: new THREE.Color(0x041820) },
      uSkyZenith: { value: new THREE.Color(0xd8f4ff) },
      uSkyHorizon: { value: new THREE.Color(0x7ec9c4) },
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
    waveCount: GERSTNER_WAVES.length,
    segments,
  };

  return { mesh, material, waves: GERSTNER_WAVES };
}

/**
 * Procedural interference caustics (Rank 3a) — no canvas atlas, no Wallace RT.
 * @param {{ size?: number }} opts
 */
export function createProceduralCaustics(opts = {}) {
  const { size = 60 } = opts;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.36 },
      uTint: { value: new THREE.Color(0xc8fff8) },
      uContrast: { value: 1 },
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
      varying vec2 vXZ;

      void main() {
        vec2 xz = vXZ * 0.12;
        float caus = 0.0;
        for (float f = 1.0; f <= 4.0; f++) {
          caus += sin(xz.x * f * 1.1 + xz.y * f * 0.7 + uTime * 1.2);
          caus += sin(xz.x * f * 0.8 - xz.y * f * 1.3 - uTime * 0.9);
        }
        caus = pow(caus * 0.125 + 0.5, 3.0);
        caus = mix(0.35, caus, uContrast);
        float alpha = caus * uOpacity;
        gl_FragColor = vec4(uTint * (0.65 + 0.35 * caus), alpha);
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
