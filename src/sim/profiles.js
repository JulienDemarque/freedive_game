/**
 * Diver physiology profiles — lung / blood / muscle O₂ stores + apnea economy.
 * Feel targets: docs/freedive-physics.md §4, docs/game-tuning.md breath band.
 * Not a medical model.
 */

export const DEFAULT_PROFILE_ID = "beginner";
/** localStorage key used by 3D/2D bootstraps (sim stays DOM-free). */
export const PROFILE_STORAGE_KEY = "depth.diverProfile";

/**
 * @typedef {object} DiverProfile
 * @property {string} id
 * @property {string} label
 * @property {number} lungVolumeL TLC (liters) — lung O₂ store scale
 * @property {number} o2StoreScale Combined usable O₂ (lungs+blood+muscle) vs beginner
 * @property {number} metabolicRate Resting tissue O₂ demand multiplier
 * @property {number} glideMetabolic Fraction of metabolic rate while not kicking
 * @property {number} thrustMetabolic Extra load at full kick (before kickEfficiency)
 * @property {number} kickEfficiency Higher = less O₂ per unit thrust
 * @property {number} mdrO2Spare Max MDR O₂-sparing fraction (0..1)
 * @property {number} mdrCo2Ease MDR easing of CO₂ urge
 * @property {number} co2RiseScale CO₂ production relative to O₂ use
 * @property {number} co2Tolerance Higher = slower urge climb
 * @property {number} blackoutO2 Blackout when normalized O₂ ≤ this
 * @property {number} spleenBonus Delayed hematocrit / spleen O₂ unlock (fraction)
 */

/** @type {Readonly<Record<string, Readonly<DiverProfile>>>} */
export const DIVER_PROFILES = Object.freeze({
  beginner: Object.freeze({
    id: "beginner",
    label: "Beginner",
    lungVolumeL: 5.0,
    o2StoreScale: 1.0,
    metabolicRate: 1.0,
    glideMetabolic: 0.52,
    thrustMetabolic: 0.95,
    kickEfficiency: 0.9,
    mdrO2Spare: 0.36,
    mdrCo2Ease: 0.14,
    co2RiseScale: 1.2,
    co2Tolerance: 1.0,
    blackoutO2: 0.03,
    spleenBonus: 0.04,
  }),
  intermediate: Object.freeze({
    id: "intermediate",
    label: "Intermediate",
    lungVolumeL: 6.2,
    o2StoreScale: 1.45,
    metabolicRate: 0.82,
    glideMetabolic: 0.46,
    thrustMetabolic: 0.8,
    kickEfficiency: 1.05,
    mdrO2Spare: 0.42,
    mdrCo2Ease: 0.18,
    co2RiseScale: 1.05,
    co2Tolerance: 1.2,
    blackoutO2: 0.028,
    spleenBonus: 0.06,
  }),
  pro: Object.freeze({
    id: "pro",
    label: "Pro",
    lungVolumeL: 7.8,
    o2StoreScale: 2.35,
    metabolicRate: 0.68,
    glideMetabolic: 0.4,
    thrustMetabolic: 0.7,
    kickEfficiency: 1.2,
    mdrO2Spare: 0.5,
    mdrCo2Ease: 0.22,
    co2RiseScale: 0.9,
    co2Tolerance: 1.4,
    blackoutO2: 0.025,
    spleenBonus: 0.08,
  }),
});

/** @returns {Readonly<DiverProfile>[]} */
export function listProfiles() {
  return Object.values(DIVER_PROFILES);
}

/**
 * @param {string | null | undefined} id
 * @returns {string}
 */
export function normalizeProfileId(id) {
  if (id && Object.prototype.hasOwnProperty.call(DIVER_PROFILES, id)) return id;
  return DEFAULT_PROFILE_ID;
}

/**
 * @param {string | null | undefined} id
 * @returns {Readonly<DiverProfile>}
 */
export function getProfile(id) {
  return DIVER_PROFILES[normalizeProfileId(id)];
}
