/**
 * Side-view camera: follow diver in world meters, expose view AABB.
 */

import { damp, clamp } from "../core/math.js";
import { SURFACE_Y } from "../core/constants.js";

/** Pixels per world meter — ~1.85 m body should span most of a 390px phone width. */
export const PX_PER_M = 228;

/**
 * @returns {{ x: number, y: number, zoom: number, shakeOx: number, shakeOy: number }}
 */
export function createCamera2d() {
  return { x: 0, y: -1.2, zoom: 1, shakeOx: 0, shakeOy: 0 };
}

/**
 * Smooth follow with look-ahead.
 * @param {{ ox?: number, oy?: number }} [shake]
 */
export function updateCamera2d(cam, diver, dt, shake = null) {
  const lookUp = clamp(-diver.pitch, 0, 1);
  const speed = Math.hypot(diver.vx, diver.vy);
  const lead = 0.35 + Math.min(speed, 2) * 0.2;
  const targetX = diver.x + Math.cos(diver.pitch) * lead;
  const targetY =
    diver.y +
    0.05 +
    lookUp * Math.min(2.8, diver.depth * 0.18) -
    Math.sin(diver.pitch) * lead * 0.3;
  cam.x = damp(cam.x, targetX, 4.5, dt);
  cam.y = damp(cam.y, targetY, 4.5, dt);

  const zTarget = clamp(1.02 - speed * 0.025 - diver.depth * 0.001, 0.88, 1.12);
  cam.zoom = damp(cam.zoom, zTarget, 2.5, dt);

  cam.shakeOx = shake?.ox ?? 0;
  cam.shakeOy = shake?.oy ?? 0;
  return cam;
}

/**
 * Apply camera transform. Must include devicePixelRatio so the scene fills
 * the full backing store (avoids a bright unused strip on retina).
 */
export function applyCameraTransform(ctx, cam, cssW, cssH, dpr = 1) {
  const ppm = PX_PER_M * cam.zoom;
  const cx = cam.x + (cam.shakeOx || 0);
  const cy = cam.y + (cam.shakeOy || 0);
  ctx.setTransform(
    ppm * dpr,
    0,
    0,
    -ppm * dpr,
    (cssW / 2 - cx * ppm) * dpr,
    (cssH / 2 + cy * ppm) * dpr
  );
  return ppm;
}

/** Visible world AABB for culling / backdrop fill (CSS pixels / ppm). */
export function viewBounds(cam, cssW, cssH) {
  const ppm = PX_PER_M * cam.zoom;
  const halfW = cssW / (2 * ppm);
  const halfH = cssH / (2 * ppm);
  return {
    left: cam.x - halfW - 3,
    right: cam.x + halfW + 3,
    top: cam.y + halfH + 3,
    bottom: cam.y - halfH - 3,
    ppm,
  };
}

export function titleCameraY(time) {
  return SURFACE_Y - 1.1 + Math.sin(time * 0.7) * 0.05;
}
