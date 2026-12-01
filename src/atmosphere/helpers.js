/**
 * Pure atmosphere helpers (Slice 3 / FG-5).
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

export function depthFactor(depth, maxVisualDepth = 90) {
  const linear = clamp(depth / maxVisualDepth, 0, 1);
  return Math.pow(linear, 0.7);
}

/** Band weights for 5 / 25 / 50 m place identity */
export function depthBands(depth) {
  return {
    t: depthFactor(depth),
    shallow: smoothstep(0, 12, depth),
    mid: smoothstep(12, 32, depth),
    deep: smoothstep(32, 62, depth),
    abyss: smoothstep(48, 88, depth),
  };
}

/**
 * Fog clear/fog RGB for Laya-like surface→abyss story.
 * @returns {{ r: number, g: number, b: number, hex: number }}
 */
export function fogColorAtDepth(depth) {
  const { t, shallow, mid, deep } = depthBands(depth);
  const r = lerpChannel(0x7e, 0x02, clamp(shallow * 0.35 + mid * 0.45 + deep, 0, 1));
  const gRaw = lerpChannel(0xcf, 0x0a, Math.pow(t, 0.88));
  const bRaw = lerpChannel(0xd4, 0x1c, Math.pow(t, 0.7));
  const g = clamp(Math.round(gRaw - mid * 18 + deep * 4), 0, 255);
  const b = clamp(Math.round(bRaw + mid * 12 + deep * 18), 0, 255);
  return { r, g, b, hex: (r << 16) | (g << 8) | b };
}

export function fogDensityAtDepth(depth) {
  const { mid, abyss } = depthBands(depth);
  const fogT = smoothstep(2, 58, depth);
  return lerp(0.014, 0.052, fogT) * (1 + mid * 0.12) * (1 - abyss * 0.22);
}

export function snowNearOpacity(depth) {
  const { t, mid } = depthBands(depth);
  return lerp(0.58, 0.1, t) * (1 + mid * 0.35);
}

export function snowNearSize(depth) {
  return lerp(0.1, 0.045, depthFactor(depth));
}

export function snowFarOpacity(depth) {
  const { mid, deep } = depthBands(depth);
  return lerp(0.22, 0.18, mid) * (1 - deep * 0.35) + deep * 0.12;
}

export function snowFarSize(depth) {
  const { deep } = depthBands(depth);
  return lerp(0.04, 0.06, deep);
}

/** Surface god-ray opacity scale 0..1 */
export function shaftFade(depth) {
  return clamp(1 - depth / 20, 0, 1);
}

/** Mid-column beam scale — peaks near ~22 m */
export function midShaftFade(depth) {
  return clamp(1 - Math.abs(depth - 22) / 16, 0, 1) * 0.75;
}

export function causticFade(depth) {
  return clamp(1 - depth / 15, 0, 1);
}

export function midCausticFade(depth) {
  return clamp(1 - Math.abs(depth - 18) / 14, 0, 1) * 0.55;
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
  return lerp(0.15, 0.75, rise) * fall;
}

/** Abyss fill — starts earlier (~28 m) so ~40 m never goes black */
export function abyssGlowScale(depth) {
  return smoothstep(28, 48, depth) * 0.7;
}

/** Keep diver readable: hemi/ambient/exposure never collapse mid-column */
export function lightFloor(value, floor) {
  return Math.max(value, floor);
}

/** Combined mid+abyss glow contribution — used to guard the 35–45 m hole */
export function columnGlowTotal(depth) {
  return midGlowScale(depth) + abyssGlowScale(depth);
}
