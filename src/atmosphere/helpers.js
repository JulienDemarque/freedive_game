/**
 * Pure atmosphere helpers (Slice 3 / FG-5).
 * Optics retune: Jerlov IA-ish RGB Kd grade, fog bands, caustic/shaft fades.
 * No Three.js — unit-tested depth identity curves.
 */

/** @param {number} a @param {number} b @param {number} t */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** @param {number} x @param {number} min @param {number} max */
export function clamp(x, min, max) {
  return Math.min(max, Math.max(min, x));
}

/** Hermite smoothstep */
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerpChannel(a, b, t) {
  return Math.round(lerp(a, b, t));
}

/** Jerlov IA-ish diffuse attenuation proxies (per meter) + beam c */
export const OPTICS = {
  KD_R: 0.28,
  KD_G: 0.045,
  KD_B: 0.018,
  C_BEAM: 0.055,
  /**
   * Ultra-Water "clear" absorption (linear RGB / m) — look reference for
   * depth colour falloff; Depth still grades fog via KD_* above.
   * @see https://github.com/IanCadle/Ultra-Water (MIT)
   */
  ABSORB_R: 0.4,
  ABSORB_G: 0.062,
  ABSORB_B: 0.032,
};

/**
 * Beer–Lambert RGB transmittance using Ultra-Water-style absorption.
 * Used for shaft/caustic tint lean; fog stays on Jerlov KD_*.
 * @returns {{ tR: number, tG: number, tB: number }}
 */
export function absorptionTransmittance(depth) {
  const z = Math.max(0, depth);
  return {
    tR: Math.exp(-OPTICS.ABSORB_R * z),
    tG: Math.exp(-OPTICS.ABSORB_G * z),
    tB: Math.exp(-OPTICS.ABSORB_B * z),
  };
}

/** Beer–Lambert transmittance */
export function transmission(kd, z) {
  return Math.exp(-kd * Math.max(0, z));
}

/**
 * RGB spectral multipliers at depth.
 * turbidity ∈ [0,1]: 0 = clear IA, 1 ≈ light coastal (greener, thicker).
 * @returns {{ mulR: number, mulG: number, mulB: number }}
 */
export function spectralMul(depth, turbidity = 0) {
  const t = clamp(turbidity, 0, 1);
  // Boost G less than B early → greener coastal shift
  const kdR = OPTICS.KD_R * (1 + 0.7 * t);
  const kdG = OPTICS.KD_G * (1 + 0.5 * t);
  const kdB = OPTICS.KD_B * (1 + 0.95 * t);
  return {
    mulR: transmission(kdR, depth),
    mulG: transmission(kdG, depth),
    mulB: transmission(kdB, depth),
  };
}

export function depthFactor(depth, maxVisualDepth = 150) {
  const linear = clamp(depth / maxVisualDepth, 0, 1);
  return Math.pow(linear, 0.7);
}

/** Band weights for 5 / 25 / 50 / 130 m place identity */
export function depthBands(depth) {
  return {
    t: depthFactor(depth),
    shallow: smoothstep(0, 12, depth),
    mid: smoothstep(12, 32, depth),
    deep: smoothstep(32, 62, depth),
    abyss: smoothstep(48, 130, depth),
  };
}

/**
 * Fog clear/fog RGB from RGB Kd exponentials (cool cyan shallow → cobalt → near-black blue).
 * Chrominance from spectral shares; luminance keyed to §3 place brightness.
 * Warmth stays out of the water body (caustic discs only).
 * @param {number} depth
 * @param {number} [turbidity=0]
 * @returns {{ r: number, g: number, b: number, hex: number }}
 */
export function fogColorAtDepth(depth, turbidity = 0) {
  const { mulR, mulG, mulB } = spectralMul(depth, turbidity);
  const sum = Math.max(mulR + mulG + mulB, 1e-6);
  let shareR = mulR / sum;
  let shareG = mulG / sum;
  let shareB = mulB / sum;

  // Near-surface aqua bias (#7EC9C4-ish shares) before full spectral rebalance
  const surfBias = 1 - smoothstep(0, 10, depth);
  shareR = lerp(shareR, 0.24, surfBias);
  shareG = lerp(shareG, 0.39, surfBias);
  shareB = lerp(shareB, 0.37, surfBias);

  // Continuous luminance — nested smoothsteps avoid the old 5/25/50 knot banding
  const z = Math.max(0, depth);
  let lum = lerp(205, 168, smoothstep(0, 10, z));
  lum = lerp(lum, 78, smoothstep(10, 24, z));
  lum = lerp(lum, 28, smoothstep(24, 48, z));
  lum = lerp(lum, 10, smoothstep(48, 85, z));
  lum = lerp(lum, 5, smoothstep(85, 140, z));

  let r = shareR * lum * 3;
  let g = shareG * lum * 3;
  let b = shareB * lum * 3;

  // Soft pull toward #030B14 so abyss stays blue residual, not purple/grey
  const deepMix = smoothstep(40, 110, depth);
  r = lerp(r, 0x03, deepMix);
  g = lerp(g, 0x0b, deepMix);
  b = lerp(b, 0x14, deepMix);

  // Optional turbidity: coastal green shift (peak moves toward ~550 nm)
  const turb = clamp(turbidity, 0, 1);
  if (turb > 0) {
    const midKeep = smoothstep(4, 18, depth) * (1 - smoothstep(40, 70, depth));
    g += turb * (28 * midKeep + 8);
    b -= turb * 14 * midKeep;
    r += turb * 3 * midKeep * (1 - smoothstep(10, 22, depth));
  }

  r = clamp(Math.round(r), 0, 255);
  g = clamp(Math.round(g), 0, 255);
  b = clamp(Math.round(b), 0, 255);
  return { r, g, b, hex: (r << 16) | (g << 8) | b };
}

/**
 * FogExp2 density bands (visibility feel). Do not open abyss fog.
 * @param {number} depth
 * @param {number} [turbidity=0]
 */
export function fogDensityAtDepth(depth, turbidity = 0) {
  // One continuous density ramp (no hard band edges in the volume grade)
  const z = Math.max(0, depth);
  // Slightly softer mid density so rocks keep colour before fog crush
  let density = lerp(0.01, 0.014, smoothstep(0, 14, z));
  density = lerp(density, 0.024, smoothstep(14, 36, z));
  density = lerp(density, 0.033, smoothstep(36, 62, z));
  density = lerp(density, 0.042, smoothstep(62, 140, z));
  density *= 1 + 0.6 * clamp(turbidity, 0, 1);
  return density;
}

/**
 * Wave-normal weight for Snell window mapping.
 * Straight-up (lookTilt≈0) stays mostly round; 30°/60° keep fuller rim ripple.
 * @param {number} depth
 * @param {number} [lookTiltDeg=0] degrees off nadir
 */
export function snellWaveTilt(depth, lookTiltDeg = 0) {
  const z = Math.max(0, depth);
  const base = clamp(0.36 + z / 200, 0.36, 0.5);
  const tilt = Math.abs(lookTiltDeg);
  // Nadir keeps moderate tilt (shader damps further); ≥28° → full base for oblique
  const oblique = smoothstep(6, 28, tilt);
  return base * lerp(0.72, 1, oblique);
}

export function snowNearOpacity(depth, turbidity = 0) {
  const { t, mid } = depthBands(depth);
  const base = lerp(0.58, 0.1, t) * (1 + mid * 0.35);
  return base * (1 + 0.35 * clamp(turbidity, 0, 1));
}

export function snowNearSize(depth) {
  return lerp(0.1, 0.045, depthFactor(depth));
}

export function snowFarOpacity(depth, turbidity = 0) {
  const { mid, deep } = depthBands(depth);
  const base = lerp(0.22, 0.18, mid) * (1 - deep * 0.35) + deep * 0.12;
  return base * (1 + 0.25 * clamp(turbidity, 0, 1));
}

export function snowFarSize(depth) {
  const { deep } = depthBands(depth);
  return lerp(0.04, 0.06, deep);
}

/**
 * Surface god-ray opacity scale — e^{-z/14} die-off (bright cones gone by twilight).
 * @param {number} depth
 * @param {number} [turbidity=0]
 */
export function shaftFade(depth, turbidity = 0) {
  const physical = Math.exp(-depth / 14);
  // Soft cut past free-fall / twilight so mid shafts own that band
  const cut = 1 - smoothstep(16, 24, depth);
  const turbBoost = 1 + 0.8 * clamp(turbidity, 0, 1);
  return clamp(physical * cut * turbBoost, 0, 1);
}

/**
 * Mid-column beams — peak ~22 m but dim + intended for blue tint (≤0.35× surface).
 * @param {number} depth
 * @param {number} [turbidity=0]
 */
export function midShaftFade(depth, turbidity = 0) {
  // Wider / slightly brighter mid beams so ~15 m still reads shafts (Ultra-Water presence)
  const envelope = clamp(1 - Math.abs(depth - 18) / 18, 0, 1);
  const turbBoost = 1 + 0.8 * clamp(turbidity, 0, 1);
  return envelope * 0.42 * turbBoost;
}

/** Soft residual caustics through ~25 m (gone by ~28). Turbidity softens contrast. */
export function causticFade(depth, turbidity = 0) {
  const fade = clamp(1 - depth / 28, 0, 1);
  const beam = transmission(OPTICS.C_BEAM, depth);
  const contrast = 1 - 0.5 * clamp(turbidity, 0, 1);
  return fade * lerp(1, beam, 0.45) * contrast;
}

/** Mid caustic peak ~12–18 m at ≤0.35 of surface opacity */
export function midCausticFade(depth, turbidity = 0) {
  const envelope = clamp(1 - Math.abs(depth - 15) / 12, 0, 1);
  const contrast = 1 - 0.5 * clamp(turbidity, 0, 1);
  return envelope * 0.35 * contrast;
}

/**
 * Shaft / sun tint from depth transmission (white→cyan→blue-only).
 * @returns {{ r: number, g: number, b: number, hex: number }}
 */
export function shaftTintAtDepth(depth, turbidity = 0) {
  const { mulR, mulG, mulB } = spectralMul(depth, turbidity);
  // Shallow: cyan-white; past ~8 m kill warm; mid: blue-filtered
  const warmCut = 1 - smoothstep(6, 12, depth);
  const r = clamp(Math.round(0xe8 * mulR * (0.55 + 0.45 * warmCut)), 0, 255);
  const g = clamp(Math.round(0xf8 * mulG), 0, 255);
  const b = clamp(Math.round(0xff * Math.max(mulB, 0.35)), 0, 255);
  return { r, g, b, hex: (r << 16) | (g << 8) | b };
}

/** Sun intensity ∝ T(KD_B) * T(C_BEAM) */
export function sunIntensityAtDepth(depth, turbidity = 0) {
  const { mulB } = spectralMul(depth, turbidity);
  const beam = transmission(OPTICS.C_BEAM * (1 + 0.6 * clamp(turbidity, 0, 1)), depth);
  return clamp(1.55 * mulB * beam, 0.05, 1.7);
}

/** Mild eye-adapt exposure — floor ~0.45 at elite depths, not a second sun */
export function exposureAtDepth(depth) {
  const f = clamp(depth / 90, 0, 1);
  return lerp(1.18, 0.45, Math.pow(f, 0.85));
}

/**
 * Hemisphere key color — smooth cool grade (no discrete 16/36 m swaps).
 * @returns {{ r: number, g: number, b: number, hex: number }}
 */
export function hemiColorAtDepth(depth) {
  const z = Math.max(0, depth);
  const shallow = { r: 0xc8, g: 0xff, b: 0xf6 };
  const mid = { r: 0x6a, g: 0xb0, b: 0xc8 };
  const deep = { r: 0x3a, g: 0x68, b: 0x90 };
  const tMid = smoothstep(8, 22, z);
  const tDeep = smoothstep(22, 48, z);
  const r = Math.round(lerp(lerp(shallow.r, mid.r, tMid), deep.r, tDeep));
  const g = Math.round(lerp(lerp(shallow.g, mid.g, tMid), deep.g, tDeep));
  const b = Math.round(lerp(lerp(shallow.b, mid.b, tMid), deep.b, tDeep));
  return { r, g, b, hex: (r << 16) | (g << 8) | b };
}

/**
 * Snell's window luminance (same ~97° angle; brightness falls with Kd).
 * @param {number} depth
 * @param {number} [turbidity=0]
 */
export function snellWindowOpacity(depth, turbidity = 0) {
  const { mulB, mulG } = spectralMul(depth, turbidity);
  const lum = 0.55 * mulB + 0.25 * mulG;
  // Readable near surface; negligible deep
  const near = 1 - smoothstep(0, 28, depth);
  const blanket = 0.04 * clamp(turbidity, 0, 1); // brighter TIR with turbidity
  return clamp(lum * near * 0.85 + blanket * near, 0, 0.9);
}

/** Physical window radius on surface plane ≈ depth * tan(48.6°) */
export function snellWindowRadius(depth) {
  const tanCrit = Math.tan((48.6 * Math.PI) / 180); // ≈ 1.13
  return clamp(Math.max(depth, 0.35) * tanCrit, 0.8, 22);
}

/** Soft audio lowpass target Hz by depth */
export function audioFilterHz(depth) {
  return lerp(520, 180, clamp(depth / 55, 0, 1));
}

export function audioVolumeAtDepth(depth) {
  return lerp(0.9, 0.55, clamp(depth / 60, 0, 1));
}

/** Distinct place tags for tests / debug */
export function placeIdentity(depth) {
  if (depth < 12) return "shallow";
  if (depth < 35) return "mid";
  return "deep";
}

/** Mid-column point-light scale — fades after ~38 m (crossfades into abyss) */
export function midGlowScale(depth) {
  const rise = smoothstep(10, 28, depth);
  const fall = 1 - smoothstep(38, 58, depth);
  return lerp(0.15, 0.55, rise) * fall;
}

/** Abyss fill — dim blue readability floor (secondary to sun collapse) */
export function abyssGlowScale(depth) {
  const rise = smoothstep(28, 48, depth);
  const deepHold = 0.55 + 0.2 * smoothstep(70, 130, depth);
  return rise * deepHold;
}

/** Keep diver readable: hemi/ambient/exposure never collapse mid-column */
export function lightFloor(value, floor) {
  return Math.max(value, floor);
}

/** Combined mid+abyss glow contribution — used to guard the 35–45 m hole */
export function columnGlowTotal(depth) {
  return midGlowScale(depth) + abyssGlowScale(depth);
}
