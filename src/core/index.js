/**
 * Core platform barrel — input, camera, HUD.
 * Pure physiology / physics re-exports are deprecated shims → prefer `src/sim/`.
 */

export * from "./math.js"; // shim → sim
export * from "./constants.js"; // shim → sim
export * from "./buoyancy.js"; // shim → sim
export * from "./breath.js"; // shim → sim
export * from "./physics.js"; // shim → sim
export * from "./input.js";
export * from "./camera.js";
export * from "./hud.js";
