/** FG-5 / Slice 3 public API — import from here in game.js wiring. */
export { createAtmosphere } from "./atmosphere.js";
export { createWorld } from "./world.js";
export { createAudioBed } from "./audio-bed.js";
export { createWaterSurface, createProceduralCaustics } from "./water-surface.js";
export { createLightShaft } from "./light-shafts.js";
export {
  detectQualityTier,
  qualityBudgets,
  qualityRelativeCost,
} from "./quality.js";
export {
  createKelpForest,
  createKelpBladeGeometry,
  updateKelpForest,
} from "./flora.js";
export {
  FLORA_BUDGET,
  bladeTris,
  estimateForestTris,
  floraWithinBudget,
} from "./flora-math.js";
export {
  GERSTNER_WAVES,
  gerstnerSteepnessSum,
  WATER_IOR,
  FRESNEL_F0,
  criticalCos,
  fresnelWaterExact,
  envMapBudgets,
} from "./water-surface-math.js";
export { createUnderwaterEnvMap } from "./underwater-envmap.js";
export * from "./helpers.js";
