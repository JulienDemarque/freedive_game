/**
 * Side-view camera: follow diver in world meters, expose view AABB.
 */

import { damp, clamp } from "../core/math.js";
import { SURFACE_Y } from "../core/constants.js";

/** Pixels per world meter (phone-first framing — diver readable on ~390px width). */
export const PX_PER_M = 92;

/**
 * @returns {{ x: number, y: number, zoom: number }}
 */
export function createCamera2d() {
  return { x: 0, y: -1.2, zoom: 1, shakeOx: 0, shakeOy: 0 };
}

/**
 * Smooth follow with look-ahead (html-game-generator / camera-systems).
 * Looking up (pitch < 0) bias frame toward surface / Snell window.
 * @param {{ ox?: number, oy?: number }} [shake] visual-only trauma offset
 */
export function updateCamera2d(cam, diver, dt, shake = null) {
  const lookUp = clamp(-diver.pitch, 0, 1);
  const speed = Math.hypot(diver.vx, diver.vy);
  // Lead along facing + velocity so kick direction reads ahead of the diver
  const lead = 0.45 + Math.min(speed, 2) * 0.25;
  const targetX = diver.x + Math.cos(diver.pitch) * lead;
  const targetY =
    diver.y +
    0.1 +
    lookUp * Math.min(3.5, diver.depth * 0.22) -
    Math.sin(diver.pitch) * lead * 0.35;
  cam.x = damp(cam.x, targetX, 4.5, dt);
  cam.y = damp(cam.y, targetY, 4.5, dt);

  const zTarget = clamp(1.05 - speed * 0.03 - diver.depth * 0.0012, 0.85, 1.15);
  cam.zoom = damp(cam.zoom, zTarget, 2.5, dt);

  cam.shakeOx = shake?.ox ?? 0;
  cam.shakeOy = shake?.oy ?? 0;
  return cam;
}

/**
 * Apply camera transform to ctx (world meters → screen).
 * Shake writes offset only — never mutates sim positions (game-feel).
 */
export function applyCameraTransform(ctx, cam, cssW, cssH) {
  const ppm = PX_PER_M * cam.zoom;
  const cx = cam.x + (cam.shakeOx || 0);
  const cy = cam.y + (cam.shakeOy || 0);
  ctx.setTransform(ppm, 0, 0, -ppm, cssW / 2 - cx * ppm, cssH / 2 + cy * ppm);
  return ppm;
}

/** Visible world AABB for culling / backdrop fill. */
export function viewBounds(cam, cssW, cssH) {
  const ppm = PX_PER_M * cam.zoom;
  const halfW = cssW / (2 * ppm);
  const halfH = cssH / (2 * ppm);
  return {
    left: cam.x - halfW - 2,
    right: cam.x + halfW + 2,
    top: cam.y + halfH + 2, // world +Y up → top of screen is higher Y
    bottom: cam.y - halfH - 2,
    ppm,
  };
}

/** Keep surface readable on title screen. */
export function titleCameraY(time) {
  return SURFACE_Y - 1.1 + Math.sin(time * 0.7) * 0.05;
}
