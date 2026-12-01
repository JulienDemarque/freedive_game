/**
 * Pure dolphin-kick math (no Three.js) — unit-tested for phase + speed pulses.
 *
 * Speeds from docs/game-tuning.md + freedive-physics.md:
 * cruise ~1.2 m/s, short bursts ≤~1.8, hard MAX_SPEED 2.2 (never 6–12).
 */

/** Sustain between dolphin-kick crests (m/s² along facing at full thrust). */
export const THRUST_FORCE = 5.0; // upper game-tuning band — clears surface buoyancy when aimed down
/** Crest shove before PULSE_SPEED_SCALE (short bump, not a jet). */
export const KICK_IMPULSE = 3.2;
/** Phase lag where the monofin blade crest fires (matches undulation). */
export const MONOFIN_CREST_LAG = 1.55;
/** Thrust above this applies sustain + crest logic. */
export const THRUST_ACTIVE = 0.02;
/** Thrust above this drives a full visual kick (vs glide flutter). */
export const KICK_VISUAL = 0.08;
/** Converts crest impulse into along-facing speed delta. */
export const PULSE_SPEED_SCALE = 0.085;

/** Steady monofin cruise target (m/s) — game-tuning.md. */
export const CRUISE_SPEED = 1.2;
/** Absolute velocity soft/hard ceiling (m/s) — MAX_SPEED ≈ 2.2. */
export const MAX_SPEED = 2.2;
/** Alias used by soft-cap asymptote (same as MAX_SPEED). */
export const PEAK_SPEED = MAX_SPEED;
/** Comfortable short kick burst ceiling before soft-cap bites hard. */
export const BURST_SPEED = 1.8;

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Freefall softens climb thrust (1 at surface band → 0.72 deep). */
export function thrustScale(freefallScale) {
  return lerp(1, 0.72, freefallScale);
}

/** Kick cadence (phase units per second). */
export function kickCadence(thrust, speed) {
  if (thrust > KICK_VISUAL) {
    // Couple lightly to speed so cadence stays readable in the 0–2.5 m/s band
    return 3.2 + thrust * 3.2 + Math.min(speed, PEAK_SPEED) * 0.18;
  }
  return 1.6;
}

/** Undulation amplitude. */
export function kickAmplitude(thrust, speed) {
  if (thrust > KICK_VISUAL) {
    return 0.22 + thrust * 0.55;
  }
  return 0.05 + Math.min(speed, CRUISE_SPEED) * 0.02;
}

/** Advance traveling-wave phase. */
export function advanceKickPhase(phase, thrust, speed, dt) {
  return phase + dt * kickCadence(thrust, speed);
}

/** Discrete crest index for monofin whip (fires once per half-cycle). */
export function crestIndex(phase) {
  return Math.floor((phase - MONOFIN_CREST_LAG + Math.PI * 0.5) / Math.PI);
}

/** Continuous sustain accel magnitude along facing. */
export function sustainAccel(thrust, freefallScale) {
  if (thrust <= THRUST_ACTIVE) return 0;
  return THRUST_FORCE * thrust * thrustScale(freefallScale);
}

/** Crest pulse speed delta along facing (0 if not a new crest). */
export function crestPulseSpeed(thrust, freefallScale) {
  if (thrust <= THRUST_ACTIVE) return 0;
  const scale = thrustScale(freefallScale);
  const pulse = KICK_IMPULSE * thrust * scale * (0.75 + thrust * 0.35);
  return pulse * PULSE_SPEED_SCALE;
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
      pulse: crestPulseSpeed(thrust, freefallScale),
      lastKickCrest: crest,
      fired: true,
    };
  }
  return { sustain, pulse: 0, lastKickCrest, fired: false };
}

/**
 * Joint rotation samples for the traveling wave (radians on local X unless noted).
 */
export function undulationSample(phase, amp) {
  return {
    chestX: Math.sin(phase) * amp * 0.18,
    hipsX: Math.sin(phase - 0.55) * amp * 0.55,
    legsX: Math.sin(phase - 1.05) * amp * 0.85,
    monofinX: Math.sin(phase - MONOFIN_CREST_LAG) * amp * 1.25,
    tipX: 0.15 + Math.sin(phase - 1.85) * amp * 0.55,
    armX: Math.sin(phase + 0.3) * amp * 0.04,
    armZ: 0.015 + Math.sin(phase) * amp * 0.015,
  };
}
