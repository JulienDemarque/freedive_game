/**
 * Pure dolphin-kick math (no Three.js) — unit-tested for phase + speed pulses.
 *
 * Speeds from docs/game-tuning.md + freedive-physics.md:
 * cruise ~1.2 m/s, short bursts ≤~1.8, hard MAX_SPEED 2.2 (never 6–12).
 *
 * Undulation: λ ≈ 0.5 BL traveling wave + Julien fingertip-anchor pass —
 * hands nearly fixed in swim space, chest opens/closes, shoulders orbit
 * (arm↔body angle changes), shin→pocket→proximal colinear, distal tip flex.
 */

/** Sustain between dolphin-kick crests (m/s² along facing at full thrust). */
export const THRUST_FORCE = 5.0; // upper game-tuning band — clears surface buoyancy when aimed down
/** Crest shove before PULSE_SPEED_SCALE (short bump, not a jet). */
export const KICK_IMPULSE = 2.6;

/**
 * Target wavelength as a fraction of body length (nose→fin tip).
 * Julien band [0.45, 0.55]; ship 0.5 → half-wave every 0.25 BL (anti-phase).
 */
export const LAMBDA_BL = 0.5;
/** Chest station along the body (fraction of BL) — phase reference. */
export const CHEST_STATION = 0.1;

/**
 * Spatial lag from λ map: lag = 2π (s − s_chest) / λ.
 * With λ=0.5 BL → lag = 4π (s/BL − chest).
 */
export function lagFromStation(sFrac, chestFrac = CHEST_STATION, lambdaBl = LAMBDA_BL) {
  return (2 * Math.PI * (sFrac - chestFrac)) / lambdaBl;
}

/** Chest is the wave reference (lag 0). Station 0.10 BL. */
export const CHEST_LAG = 0;
/** Hips — station 0.35 BL → Δs=0.25 BL = λ/2 → ≈π (S-curve vs chest). */
export const HIPS_LAG = lagFromStation(0.35);
/** Knees/legs — station 0.55 BL. */
export const LEGS_LAG = lagFromStation(0.55);
/** Monofin pocket — station 0.80 BL (spatial map; not HIPS+π). */
export const MONOFIN_CREST_LAG = lagFromStation(0.8);
/** Fin tip — station 1.00 BL; pocket→tip lag ≈ 0.8π. */
export const TIP_LAG = lagFromStation(1.0);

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

/**
 * Undulation multipliers (× amp on local X unless noted).
 *
 * Fingertip-anchor pass (Julien):
 * - chest pitches + opens/closes; shoulders shift so arm angle vs body changes
 * - arms counter chest so fingertips stay near-fixed on the swim axis
 * - monofin pocket stays colinear with tibia (near-zero monofinX)
 * - curvature lives in tipOsc (distal blade), tipOsc >> legsX
 */
export const UNDULATION = Object.freeze({
  /**
   * Chest pitch — visible open S vs hips (reject frozen torso).
   * Kept below hipsX; shoulders must still reach the fingertip lock.
   */
  chestX: 0.32,
  /** Ribcage open/close — keep modest so torso doesn't read as a clown blob. */
  chestOpen: 0.16,
  /**
   * Shoulder orbit along streamline toward hands (position delta × amp).
   * MakeHuman uses a tiny Y-only slide on upper-arm roots (no clavicle).
   */
  shoulderShift: 0.06,
  hipsX: 0.36,
  /** Soft knee — quieter so shin→pocket stays a single line (wave lives in hips→fin). */
  legsX: 0.1,
  /** Pocket locked to shin/legs — do not break tibia→proximal colinearity. */
  monofinX: 0,
  /** Rest foil pre-curve so the blade never reads as a flat plate mid-phase. */
  tipBase: 0.18,
  /** Mid-blade lag — hermite mid-bump so curve isn't tip-only. */
  midOsc: 0.62,
  /**
   * Distal tip whip — hermite path keeps tibia colinear; this only scales tip Z.
   * High enough that side/fin cams read a flexible foil, not a stiff plate.
   */
  tipOsc: 0.95,
  /** Procedural fallback: armX ≈ −chestX·armCounter + shoulderShift·armFromShoulder */
  armCounter: 1.05,
  armFromShoulder: 1.2,
  armZBase: 0.003,
  armZOsc: 0.003,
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
 * Joint samples for the traveling wave (radians on local X unless noted).
 * Fingertips stay near-fixed: arms counter chest pitch while shoulders orbit.
 * Pocket stays tibia-colinear; tip carries distal blade flex.
 */
export function undulationSample(phase, amp) {
  const u = UNDULATION;
  const chestWave = Math.sin(phase - CHEST_LAG);
  // Shoulders trail the chest crest slightly so open/close leads the orbit.
  const shoulderWave = Math.sin(phase - CHEST_LAG - 0.22);
  const chestX = chestWave * amp * u.chestX;
  const shoulderShift = shoulderWave * amp * u.shoulderShift;
  return {
    chestX,
    chestOpen: chestWave * amp * u.chestOpen,
    shoulderShift,
    hipsX: Math.sin(phase - HIPS_LAG) * amp * u.hipsX,
    legsX: Math.sin(phase - LEGS_LAG) * amp * u.legsX,
    monofinX: Math.sin(phase - MONOFIN_CREST_LAG) * amp * u.monofinX,
    // Distal-only flex — never bake tipBase into mid (that V-hinged the ankle).
    midX: Math.sin(phase - TIP_LAG + 0.28) * amp * u.midOsc,
    tipX: Math.sin(phase - TIP_LAG) * amp * u.tipOsc + u.tipBase,
    // Counter chest so hands stay on swim axis; shoulder orbit changes arm↔body angle.
    armX: -chestX * u.armCounter + shoulderShift * u.armFromShoulder,
    armZ: u.armZBase + chestWave * amp * u.armZOsc,
  };
}
