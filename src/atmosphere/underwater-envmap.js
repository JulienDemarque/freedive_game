/**
 * Low-res throttled underwater cubemap for Snell TIR reflections.
 * Captures seabed / rocks / fog column so the mirror ring is not black.
 * Phone tiers: tiny faces + long refresh interval (Ultra-Water mobile idea).
 */

import * as THREE from "three";
import { envMapBudgets } from "./water-surface-math.js";

export { envMapBudgets };

/**
 * @param {{
 *   renderer: THREE.WebGLRenderer,
 *   scene: THREE.Scene,
 *   tier?: string,
 * }} opts
 */
export function createUnderwaterEnvMap(opts) {
  const { renderer, scene } = opts;
  const budgets = envMapBudgets(opts.tier || "high");

  const cubeRT = new THREE.WebGLCubeRenderTarget(budgets.size, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const cubeCam = new THREE.CubeCamera(budgets.near, budgets.far, cubeRT);
  cubeCam.renderOrder = -1;

  let lastUpdate = -1e9;
  // Off by default: CubeCamera.update is 6 scene passes and starves SwiftShader CI
  // once the #45 column/seabed grew. Enable only for look-up / explicit refresh.
  let forceNext = false;
  let enabled = false;
  /** @type {THREE.Object3D[]} */
  let hideList = [];
  /** @type {THREE.Object3D[]} */
  let showList = [];

  /**
   * Objects to hide while capturing (water surface, diver) — avoid recursion.
   * @param {THREE.Object3D[]} objs
   */
  function setHiddenDuringCapture(objs) {
    hideList = objs.filter(Boolean);
  }

  /**
   * Objects that must be visible in the cubemap (seabed etc.) even if look-up QA hid them.
   * @param {THREE.Object3D[]} objs
   */
  function setShownDuringCapture(objs) {
    showList = objs.filter(Boolean);
  }

  /**
   * Gate throttled captures. Procedural TIR covers normal OTS; look-up enables this.
   * @param {boolean} on
   */
  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) forceNext = true;
  }

  /**
   * @param {number} timeSec
   * @param {THREE.Vector3 | {x:number,y:number,z:number}} position
   * @param {{ force?: boolean }} [opts]
   */
  function update(timeSec, position, opts = {}) {
    const force = opts.force || forceNext;
    if (!enabled && !force) return false;
    if (!force && timeSec - lastUpdate < budgets.intervalSec) return false;
    lastUpdate = timeSec;
    forceNext = false;
    enabled = true;

    const prevHide = hideList.map((o) => o.visible);
    const prevShow = showList.map((o) => o.visible);
    for (const o of hideList) o.visible = false;
    for (const o of showList) o.visible = true;

    const px = position.x ?? 0;
    const py = position.y ?? -5;
    const pz = position.z ?? 0;
    // Slightly above the diver, still underwater — sees bed + column + flora
    cubeCam.position.set(px, Math.min(py + 1.2, -0.8), pz);

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = true;
    try {
      cubeCam.update(renderer, scene);
    } finally {
      renderer.autoClear = prevAutoClear;
      hideList.forEach((o, i) => {
        o.visible = prevHide[i];
      });
      showList.forEach((o, i) => {
        o.visible = prevShow[i];
      });
    }
    return true;
  }

  function forceUpdate() {
    forceNext = true;
  }

  function dispose() {
    cubeRT.dispose();
  }

  return {
    texture: cubeRT.texture,
    cubeCam,
    budgets,
    update,
    forceUpdate,
    setEnabled,
    setHiddenDuringCapture,
    setShownDuringCapture,
    dispose,
    get enabled() {
      return enabled;
    },
    get lastUpdate() {
      return lastUpdate;
    },
  };
}
