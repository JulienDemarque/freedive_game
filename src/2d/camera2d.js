/**
 * Side-view camera: follow diver in world meters, expose view AABB.
 */

import { damp, clamp } from "../core/math.js";
import { SURFACE_Y } from "../core/constants.js";
import { BODY_LEN_M } from "./diver.js";

/**
 * Pixels per world meter for full-body phone framing.
 * ~1.85 m body ≈ half a 390px phone width at zoom 1 — bigger than the early
 * prototype, with head→fin margin. Diagonal dives land near ~35–45% height.
 */
export const PX_PER_M = 145;

/** Default zoom for full-body / close-up e2e framing. */
export const ZOOM_FULL = 1.0;
export const ZOOM_CLOSE = 1.28;

/**
 * @returns {{ x: number, y: number, zoom: number, shakeOx: number, shakeOy: number }}
 */
export function createCamera2d() {
  return { x: 0, y: -1.2, zoom: 1, shakeOx: 0, shakeOy: 0 };
}

/**
 * Point the camera at a station along the diver so head→fin (or kick detail) sits in frame.
 * @param {"full"|"close"} [mode]
 */
export function frameCameraOnDiver(cam, diver, mode = "full", zoom = null) {
  // full → mid-body; close → pocket/mid-fin so tip stays in frame
  const focus = mode === "close" ? 0.68 : 0.5;
  const along = BODY_LEN_M * focus;
  cam.x = diver.x + Math.cos(diver.pitch) * along;
  cam.y = diver.y - Math.sin(diver.pitch) * along;
  cam.shakeOx = 0;
  cam.shakeOy = 0;
  if (zoom != null) cam.zoom = zoom;
  else cam.zoom = mode === "close" ? ZOOM_CLOSE : ZOOM_FULL;
  return cam;
}

/**
 * Smooth follow with look-ahead.
 * @param {{ ox?: number, oy?: number }} [shake]
 */
export function updateCamera2d(cam, diver, dt, shake = null) {
  const lookUp = clamp(-diver.pitch, 0, 1);
  const speed = Math.hypot(diver.vx, diver.vy);
  const lead = BODY_LEN_M * 0.45 + Math.min(speed, 2) * 0.15;
  const targetX = diver.x + Math.cos(diver.pitch) * lead;
  const targetY =
    diver.y +
    0.05 +
    lookUp * Math.min(2.8, diver.depth * 0.18) -
    Math.sin(diver.pitch) * lead * 0.35;
  cam.x = damp(cam.x, targetX, 4.5, dt);
  cam.y = damp(cam.y, targetY, 4.5, dt);

  const zTarget = clamp(1.0 - speed * 0.02 - diver.depth * 0.0008, 0.9, 1.08);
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
