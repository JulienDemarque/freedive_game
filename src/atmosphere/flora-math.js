/**
 * Pure flora budgets (no Three.js) — unit-tested phone caps.
 * Keep createKelpForest() in flora.js under these ceilings.
 */

/** Hard phone ceilings for the whole kelp/algae forest */
export const FLORA_BUDGET = Object.freeze({
  maxPlants: 36,
  /** Diamond cross-section blade: lengthSegs * 4 * 2 tris */
  maxBladeLengthSegs: 5,
  maxBladeTris: 40,
  /** Low radial cylinder stipe segment */
  maxStipeRadial: 5,
  maxStipeTris: 20,
  maxHoldfastTris: 20,
  /** Soft scene budget for flora alone */
  maxTotalTris: 12_000,
});

/**
 * Estimate tris for one solid blade (open tube, no caps).
 * @param {number} lengthSegs
 */
export function bladeTris(lengthSegs = FLORA_BUDGET.maxBladeLengthSegs) {
  return lengthSegs * 4 * 2;
}

/**
 * Estimate tris for a cylinder stipe (open ends).
 * @param {number} radial
 * @param {number} heightSegs
 */
export function stipeTris(radial = FLORA_BUDGET.maxStipeRadial, heightSegs = 1) {
  return radial * heightSegs * 2;
}

/**
 * Forest tris from plant mix. Tall kelp: holdfast + segs*(stipe+blades).
 * Tufts: holdfast + blades only.
 */
export function estimateForestTris({
  tallCount = 24,
  tuftCount = 12,
  segsPerTall = 3,
  bladesPerSeg = 2,
  bladesPerTuft = 5,
  lengthSegs = FLORA_BUDGET.maxBladeLengthSegs,
  stipeRadial = FLORA_BUDGET.maxStipeRadial,
  holdfastTris = FLORA_BUDGET.maxHoldfastTris,
} = {}) {
  const bTris = bladeTris(lengthSegs);
  const sTris = stipeTris(stipeRadial, 1);
  const tall =
    tallCount *
    (holdfastTris + segsPerTall * (sTris + bladesPerSeg * bTris));
  const tufts = tuftCount * (holdfastTris + bladesPerTuft * bTris);
  return tall + tufts;
}

export function floraWithinBudget(tris = estimateForestTris()) {
  return tris <= FLORA_BUDGET.maxTotalTris;
}
