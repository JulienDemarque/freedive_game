/**
 * Pure dolphin-kick math (no Three.js) — unit-tested for phase + speed pulses.
 *
 * Speeds from docs/game-tuning.md + freedive-physics.md:
 * cruise ~1.2 m/s, short bursts ≤~1.8, hard MAX_SPEED 2.2 (never 6–12).
 *
 * Biomechanics (docs/dolphin-kick-biomechanics.md): C1 traveling wave with
 * hip→fin near anti-phase, tip-aligned crest pulses (downbeat > upbeat),
 * amplitude soft-cap + speed compaction, quiet chest/arms, freedive cadence.
 */

/** Sustain between dolphin-kick crests (m/s² along facing at full thrust). */
export const THRUST_FORCE = 5.0; // upper game-tuning band — clears surface buoyancy when aimed down
/** Crest shove before PULSE_SPEED_SCALE (short bump, not a jet). */
export const KICK_IMPULSE = 2.6;
/** Chest is the wave reference (lag 0). */
export const CHEST_LAG = 0;
/** Hips seed the caudal wave under the ribs. */
export const HIPS_LAG = 0.55;
/** Knees/legs sit between hips and fin. */
export const LEGS_LAG = 1.2;
/**
 * Monofin lag — hip→fin ≈ π (anti-phase whip). Clamp φ_hip→fin ∈ [2.8, 3.5].
 * Live was 1.55 (Δφ≈1.0, whole-body rock).
 */
export const MONOFIN_CREST_LAG = HIPS_LAG + Math.PI;
/** Blade flex past the foot pocket (small positive lag after monofin). */
export const TIP_LAG = MONOFIN_CREST_LAG + 0.35;
/** Thrust above this applies sustain + crest logic. */
export const THRUST_ACTIVE = 0.02;
/** Thrust above this drives a full visual kick (vs glide flutter). */
export const KICK_VISUAL = 0.08;
/** Converts crest impulse into along-facing speed delta. */
export const PULSE_SPEED_SCALE = 0.085;
/** Downbeat (tip ventral) pulse weight — stronger useful shove. */
export const CREST_DOWNBEAT_WEIGHT = 0.7;
/** Upbeat (tip dorsal) pulse weight — weaker return. */
export const CREST_UPBEAT_WEIGHT = 0.3;

/** Steady monofin cruise target (m/s) — game-tuning.md. */
export const CRUISE_SPEED = 1.2;
/** Absolute velocity soft/hard ceiling (m/s) — MAX_SPEED ≈ 2.2. */
export const MAX_SPEED = 2.2;
/** Alias used by soft-cap asymptote (same as MAX_SPEED). */
export const PEAK_SPEED = MAX_SPEED;
/** Comfortable short kick burst ceiling before soft-cap bites hard. */
export const BURST_SPEED = 1.8;

/** Proximal→distal undulation multipliers (× amp on local X). */
export const UNDULATION = Object.freeze({
  chestX: 0.12,
  hipsX: 0.42,
  legsX: 0.82,
  monofinX: 1.2,
  tipBase: 0.12,
  tipOsc: 0.58,
  armX: 0.025,
  armZBase: 0.008,
  armZOsc: 0.01,
});

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

function saturate(t) {
  return Math.min(1, Math.max(0, t));
}

/** Freefall softens climb thrust (1 at surface band → 0.72 deep). */
export function thrustScale(freefallScale) {
  return lerp(1, 0.72, freefallScale);
}

/**
 * Kick cadence (phase units per second).
 * Full-cycle Hz = cadence / 2π. Freedive cruise ≈ 0.85–1.25 Hz; burst ≤ ~1.45 Hz.
 */
export function kickCadence(thrust, speed) {
  if (thrust <= KICK_VISUAL) {
    // Glide flutter ~0.25 Hz (1.3–2.2 rad/s band)
    return 1.6;
  }
  // Target ~1.0 Hz at thrust 1; light speed coupling; hard soft-cap ≤1.45 Hz
  const thrustHz = 0.55 + thrust * 0.45;
  const speedBoost = Math.min(speed, BURST_SPEED) * 0.05;
  const hz = Math.min(1.45, thrustHz + speedBoost);
  return hz * Math.PI * 2;
}

/**
 * Undulation amplitude (radians before joint multipliers).
 * Mid-thrust plateau + soft-cap vs thrust; tighter amp as speed rises (elite pattern).
 */
export function kickAmplitude(thrust, speed) {
  if (thrust <= KICK_VISUAL) {
    // Glide flutter 0.04–0.08
    const glide = 0.05 + Math.min(speed, CRUISE_SPEED) * 0.015;
    return Math.min(0.08, Math.max(0.04, glide));
  }
  // Soft-cap: rises fast then plateaus ≤0.48 (never linear 0.22+0.55·thrust)
  const t = saturate(thrust);
  const base = 0.25 + 0.21 * (1 - Math.exp(-2.5 * t));
  // Speed compaction above cruise → slightly tighter kick
  const speedT = saturate((speed - CRUISE_SPEED) / (BURST_SPEED - CRUISE_SPEED));
  const compact = lerp(1, 0.78, speedT);
  return Math.min(0.48, base * compact);
}

/** Advance traveling-wave phase. */
export function advanceKickPhase(phase, thrust, speed, dt) {
  return phase + dt * kickCadence(thrust, speed);
}

/**
 * Discrete crest index aligned to tip extrema (ventral/dorsal turning points).
 * Even index → tip ventral (downbeat); odd → tip dorsal (upbeat).
 * Fires twice per 2π with asymmetric pulse weights.
 */
export function crestIndex(phase) {
  return Math.floor((phase - TIP_LAG + Math.PI * 0.5) / Math.PI);
}

/** Pulse weight for a crest index (downbeat stronger than upbeat). */
export function crestPulseWeight(crest) {
  // crestIndex steps at tip extrema: even = sin(phase−TIP_LAG) → −1 (ventral)
  return crest % 2 === 0 ? CREST_DOWNBEAT_WEIGHT : CREST_UPBEAT_WEIGHT;
}

/** Continuous sustain accel magnitude along facing. */
export function sustainAccel(thrust, freefallScale) {
  if (thrust <= THRUST_ACTIVE) return 0;
  return THRUST_FORCE * thrust * thrustScale(freefallScale);
}

/**
 * Crest pulse speed delta along facing (0 if not a new crest).
 * @param {number} [crest=0] crest index for down/up weighting
 */
export function crestPulseSpeed(thrust, freefallScale, crest = 0) {
  if (thrust <= THRUST_ACTIVE) return 0;
  const scale = thrustScale(freefallScale);
  const pulse = KICK_IMPULSE * thrust * scale * (0.75 + thrust * 0.35);
  // Weights average 0.5; ×2 keeps mean impulse ≈ pre-asymmetry strength
  const weight = crestPulseWeight(crest) * 2;
  return pulse * PULSE_SPEED_SCALE * weight;
}

/**
 * Soft speed limiter: linear below cruise, asymptotic toward MAX_SPEED,
 * then hard-clamped at MAX_SPEED (2.2).
 */
export function softCapSpeed(speed) {
  if (!(speed > 0)) return 0;
  if (speed <= CRUISE_SPEED) return speed;
  // Hard ceiling for absurd inputs / crest stacks (game-tuning MAX_SPEED = 2.2)
  if (speed >= MAX_SPEED) return MAX_SPEED;
  const over = speed - CRUISE_SPEED;
  const room = Math.max(1e-6, MAX_SPEED - CRUISE_SPEED);
  return CRUISE_SPEED + room * (1 - Math.exp(-over / room));
}

/**
 * Resolve one physics step of kick thrust without mutating vectors.
 * @returns {{ sustain: number, pulse: number, lastKickCrest: number, fired: boolean }}
 */
export function resolveKickThrust(kickPhase, lastKickCrest, thrust, freefallScale) {
  if (thrust <= THRUST_ACTIVE) {
    return { sustain: 0, pulse: 0, lastKickCrest: -1, fired: false };
  }

  const sustain = sustainAccel(thrust, freefallScale);
  const crest = crestIndex(kickPhase);
  if (crest !== lastKickCrest) {
    return {
      sustain,
      pulse: crestPulseSpeed(thrust, freefallScale, crest),
      lastKickCrest: crest,
      fired: true,
    };
  }
  return { sustain, pulse: 0, lastKickCrest, fired: false };
}

/**
 * Joint rotation samples for the traveling wave (radians on local X unless noted).
 * Proximal quiet / distal whip — elite streamline ratios.
 */
export function undulationSample(phase, amp) {
  const u = UNDULATION;
  return {
    chestX: Math.sin(phase - CHEST_LAG) * amp * u.chestX,
    hipsX: Math.sin(phase - HIPS_LAG) * amp * u.hipsX,
    legsX: Math.sin(phase - LEGS_LAG) * amp * u.legsX,
    monofinX: Math.sin(phase - MONOFIN_CREST_LAG) * amp * u.monofinX,
    tipX: u.tipBase + Math.sin(phase - TIP_LAG) * amp * u.tipOsc,
    armX: Math.sin(phase + 0.3) * amp * u.armX,
    armZ: u.armZBase + Math.sin(phase) * amp * u.armZOsc,
  };
}
