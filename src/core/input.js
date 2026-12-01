import { clamp } from "./math.js";

/**
 * @returns {{ steerX: number, steerY: number, thrust: number, stickId: number|null, thrustId: number|null }}
 */
export function createInputState() {
  return {
    steerX: 0,
    steerY: 0,
    thrust: 0,
    stickId: null,
    thrustId: null,
  };
}

/** Normalize stick deltas into a unit disc. */
export function normalizeStick(x, y) {
  const len = Math.hypot(x, y) || 1;
  if (len > 1) {
    return { x: x / len, y: y / len };
  }
  return { x, y };
}

/**
 * Stick vector from pointer vs base element rect.
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ left: number, top: number, width: number, height: number }} rect
 */
export function stickFromPointer(clientX, clientY, rect) {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const x = (clientX - cx) / (rect.width * 0.42);
  const y = (clientY - cy) / (rect.height * 0.42);
  return normalizeStick(x, y);
}

/**
 * Thrust 0..1 from pointer Y on a vertical track (top = full).
 * @param {number} clientY
 * @param {{ top: number, height: number }} rect
 */
export function thrustFromPointer(clientY, rect) {
  return 1 - clamp((clientY - rect.top) / rect.height, 0, 1);
}

/**
 * Keyboard steer/thrust when touch pointers are idle.
 * @param {Set<string>} keys
 * @param {{ stickId: number|null, thrustId: number|null }} input
 */
export function keyboardAxes(keys, input) {
  let steerX = 0;
  let steerY = 0;
  let thrust = 0;

  if (input.stickId == null) {
    if (keys.has("ArrowLeft") || keys.has("KeyA")) steerX -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) steerX += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) steerY -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) steerY += 1;
  }

  if (input.thrustId == null) {
    thrust = keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1 : 0;
  }

  return { steerX, steerY, thrust };
}

export function clearAxes(input) {
  input.steerX = 0;
  input.steerY = 0;
  input.thrust = 0;
  input.stickId = null;
  input.thrustId = null;
}
