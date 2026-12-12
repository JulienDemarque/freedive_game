/**
 * Shared analytic water flow field — pure, deterministic, phone-cheap.
 *
 * Composition (m/s, world space with y-up, surface at y≈0, underwater y<0):
 *   v = orbit (Airy from wave set) + Stokes drift + ambient + M2/S2 tide
 *
 * Wave params mirror atmosphere GERSTNER_WAVES (D xz, A m, w=k, phi=ω).
 * Keep copies in sync when surface waves change; sim must not import atmosphere.
 *
 * Tide: real M2/S2 periods documented below; `tideTimeScale` compresses them for
 * gameplay (default 360 → ~2 real minutes per M2 cycle). Magnitudes stay
 * realistic (cm/s … ~0.5 m/s near surface).
 */

import { clamp, smoothstep } from "./math.js";

/** Real astronomical periods (seconds). */
export const M2_PERIOD_S = 12.4206 * 3600; // 44714.16
export const S2_PERIOD_S = 12.0 * 3600; // 43200

/**
 * Game clock multiplier for tide phase: wallSeconds * scale = tideSeconds.
 * 360 → one M2 cycle in ~124 wall seconds (~2 min). Documented for designers.
 */
export const DEFAULT_TIDE_TIME_SCALE = 360;

/**
 * Calm free-dive defaults — mirror GERSTNER_WAVES (atmosphere/water-surface-math).
 * D = unit direction in xz, A = amp (m), w = wavenumber k (1/m), phi = ω (rad/s).
 */
export const DEFAULT_FLOW_WAVES = Object.freeze([
  Object.freeze({ D: Object.freeze([1.0, 0.0]), A: 0.11, w: 0.55, phi: 1.15 }),
  Object.freeze({ D: Object.freeze([0.707, 0.707]), A: 0.08, w: 0.85, phi: 1.45 }),
  Object.freeze({ D: Object.freeze([-0.2, 0.98]), A: 0.06, w: 1.05, phi: 1.7 }),
  Object.freeze({ D: Object.freeze([0.85, -0.53]), A: 0.05, w: 1.35, phi: 2.05 }),
  Object.freeze({ D: Object.freeze([-0.65, 0.76]), A: 0.035, w: 1.85, phi: 2.4 }),
  Object.freeze({ D: Object.freeze([0.4, 0.92]), A: 0.025, w: 2.35, phi: 2.85 }),
]);

/** @typedef {{ D: readonly [number, number], A: number, w: number, phi: number }} FlowWave */

/**
 * @typedef {object} FlowFieldConfig
 * @property {readonly FlowWave[]} [waves]
 * @property {readonly [number, number, number]} [ambient] mean current U0 (m/s) at surface
 * @property {number} [ambientDecayM] e-folding depth for ambient/tide (m)
 * @property {number} [m2Amp] M2 horizontal current amplitude (m/s)
 * @property {readonly [number, number]} [m2Dir] unit xz direction for M2
 * @property {number} [m2Phase] phase offset (rad)
 * @property {number} [s2Amp] S2 amplitude (m/s)
 * @property {readonly [number, number]} [s2Dir]
 * @property {number} [s2Phase]
 * @property {number} [m2ElevAmp] surface elevation amp (m) for η_tide
 * @property {number} [s2ElevAmp]
 * @property {number} [tideTimeScale] wall→tide time multiplier
 * @property {number} [orbitScale] scale orbital contribution (1 = physical)
 * @property {number} [stokesScale]
 * @property {boolean} [enableOrbit]
 * @property {boolean} [enableStokes]
 * @property {boolean} [enableAmbient]
 * @property {boolean} [enableTide]
 */

/**
 * Depth attenuation for non-orbit currents: 1 at surface, →0 deep.
 * @param {number} y world up (≤0 underwater)
 * @param {number} decayM
 */
export function depthAttenuation(y, decayM = 28) {
  const depth = Math.max(0, -y);
  if (decayM <= 1e-6) return depth <= 0 ? 1 : 0;
  return Math.exp(-depth / decayM);
}

/**
 * Create a reusable flow sampler.
 * @param {FlowFieldConfig} [config]
 */
export function createFlowField(config = {}) {
  const waves = config.waves ?? DEFAULT_FLOW_WAVES;
  const ambient = config.ambient ?? [0.12, 0, 0.04]; // ~0.13 m/s near surface
  const ambientDecayM = config.ambientDecayM ?? 28;
  const m2Amp = config.m2Amp ?? 0.18;
  const m2Dir = config.m2Dir ?? [0.92, 0.39];
  const m2Phase = config.m2Phase ?? 0.4;
  const s2Amp = config.s2Amp ?? 0.07;
  const s2Dir = config.s2Dir ?? [0.85, -0.53];
  const s2Phase = config.s2Phase ?? 1.1;
  const m2ElevAmp = config.m2ElevAmp ?? 0.45;
  const s2ElevAmp = config.s2ElevAmp ?? 0.18;
  const tideTimeScale = config.tideTimeScale ?? DEFAULT_TIDE_TIME_SCALE;
  const orbitScale = config.orbitScale ?? 1;
  const stokesScale = config.stokesScale ?? 1;
  const enableOrbit = config.enableOrbit !== false;
  const enableStokes = config.enableStokes !== false;
  const enableAmbient = config.enableAmbient !== false;
  const enableTide = config.enableTide !== false;

  const omegaM2 = (2 * Math.PI) / M2_PERIOD_S;
  const omegaS2 = (2 * Math.PI) / S2_PERIOD_S;

  /**
   * Sample world velocity at (x,y,z) and wall time t (seconds).
   * @returns {{ vx: number, vy: number, vz: number }}
   */
  function sample(x, y, z, t) {
    let vx = 0;
    let vy = 0;
    let vz = 0;

    const yClamp = Math.min(y, 0.05); // slight above-surface clamp for orbits

    if (enableOrbit || enableStokes) {
      for (let i = 0; i < waves.length; i++) {
        const wave = waves[i];
        const k = wave.w;
        const omega = wave.phi;
        const A = wave.A;
        const dx = wave.D[0];
        const dz = wave.D[1];
        const theta = k * (dx * x + dz * z) - omega * t;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const decay = Math.exp(k * yClamp); // e^{kz} with z_phys = y

        if (enableOrbit) {
          const amp = A * omega * decay * orbitScale;
          vx += amp * dx * cosT;
          vz += amp * dz * cosT;
          vy += amp * sinT;
        }

        if (enableStokes) {
          // Deep-water Stokes: ω k A² e^{2kz} along D
          const stokes = omega * k * A * A * Math.exp(2 * k * yClamp) * stokesScale;
          vx += stokes * dx;
          vz += stokes * dz;
        }
      }
    }

    const atten = depthAttenuation(yClamp, ambientDecayM);

    if (enableAmbient) {
      vx += ambient[0] * atten;
      vy += ambient[1] * atten;
      vz += ambient[2] * atten;
    }

    if (enableTide) {
      const tt = t * tideTimeScale;
      const m2 = Math.cos(omegaM2 * tt - m2Phase) * m2Amp * atten;
      const s2 = Math.cos(omegaS2 * tt - s2Phase) * s2Amp * atten;
      vx += m2 * m2Dir[0] + s2 * s2Dir[0];
      vz += m2 * m2Dir[1] + s2 * s2Dir[1];
    }

    return { vx, vy, vz };
  }

  /**
   * Side-view helper: dive plane (x horizontal, y up). Ignores z=0.
   * @returns {{ vx: number, vy: number }}
   */
  function sample2D(x, y, t) {
    const v = sample(x, y, 0, t);
    return { vx: v.vx, vy: v.vy };
  }

  /**
   * Tide (+ optional wave-crest estimate) surface elevation (m).
   * Wave term is a cheap sum of Airy η for debug / viz — not the Gerstner mesh.
   */
  function surfaceElevation(x, z, t, { includeWaves = false } = {}) {
    let eta = 0;
    if (enableTide) {
      const tt = t * tideTimeScale;
      eta +=
        m2ElevAmp * Math.cos(omegaM2 * tt - m2Phase) +
        s2ElevAmp * Math.cos(omegaS2 * tt - s2Phase);
    }
    if (includeWaves) {
      for (let i = 0; i < waves.length; i++) {
        const wave = waves[i];
        const theta = wave.w * (wave.D[0] * x + wave.D[1] * z) - wave.phi * t;
        eta += wave.A * Math.cos(theta);
      }
    }
    return eta;
  }

  function debugParams() {
    return {
      waveCount: waves.length,
      ambient: [...ambient],
      ambientDecayM,
      m2Amp,
      s2Amp,
      m2PeriodS: M2_PERIOD_S,
      s2PeriodS: S2_PERIOD_S,
      tideTimeScale,
      wallSecondsPerM2: M2_PERIOD_S / tideTimeScale,
      enableOrbit,
      enableStokes,
      enableAmbient,
      enableTide,
    };
  }

  return {
    sample,
    sample2D,
    surfaceElevation,
    debugParams,
  };
}

/** Shared default field for the thin `sampleFlow` API. */
const _defaultField = createFlowField();

/**
 * Sample the default free-dive flow field.
 * @param {number} x
 * @param {number} y world up
 * @param {number} z
 * @param {number} t wall time (s)
 * @returns {{ vx: number, vy: number, vz: number }}
 */
export function sampleFlow(x, y, z, t) {
  return _defaultField.sample(x, y, z, t);
}

/**
 * 2D plane sample from the default field.
 * @returns {{ vx: number, vy: number }}
 */
export function sampleFlow2D(x, y, t) {
  return _defaultField.sample2D(x, y, t);
}

/**
 * Soft coupling gain so flow never steals monofin authority.
 * Near surface: up to `maxGain`; deeper: slightly less readable push.
 * @param {number} depthM
 * @param {number} [maxGain]
 */
export function diverFlowGain(depthM, maxGain = 0.55) {
  const d = Math.max(0, depthM);
  const near = 1 - 0.35 * smoothstep(0, 40, d);
  return clamp(maxGain * near, 0, 1);
}
