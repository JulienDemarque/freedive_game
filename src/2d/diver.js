/**
 * Sprite-based 2D freediver — concept-art body + monofin deformed by kick-math.
 * Local space: +X along body (fingertips → fin tip), +Y ventral for the traveling wave.
 *
 * Body and monofin PNGs under /assets/2d/ are mesh-stripped along the undulation
 * centerline (amplitude grows chest → tip; fingertips stay quiet).
 */

import { undulationSample, UNDULATION, lerp, clamp } from "../sim/index.js";

/** Body length in world meters (fingertips → fin tip). */
export const BODY_LEN_M = 1.85;

export const STATIONS = Object.freeze({
  fingertips: 0.0,
  hands: 0.05,
  head: 0.12,
  shoulders: 0.2,
  chest: 0.26,
  waist: 0.36,
  hips: 0.45,
  knees: 0.58,
  ankles: 0.7,
  pocket: 0.78,
  midFin: 0.89,
  finTip: 1.0,
});

/**
 * Body UV stops before the painted toes (uMax) so monofin pockets own the feet.
 * Fin starts slightly before the ankle station for a solid overlap.
 */
const BODY_END_S = STATIONS.ankles;
const BODY_U_MAX = 0.84; // ankle joint in the body sprite (toes excluded)
const FIN_START_S = STATIONS.ankles - 0.015;

const BODY_URL = "/assets/2d/diver-body.png";
const FIN_URL = "/assets/2d/monofin.png";

/** @type {HTMLImageElement | null} */
let bodyImg = null;
/** @type {HTMLImageElement | null} */
let finImg = null;
/** @type {Promise<{ body: HTMLImageElement, fin: HTMLImageElement }> | null} */
let loadPromise = null;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/** Prefetch body + monofin sprites (idempotent). */
export function loadDiverSprites() {
  if (!loadPromise) {
    loadPromise = Promise.all([loadImage(BODY_URL), loadImage(FIN_URL)]).then(
      ([body, fin]) => {
        bodyImg = body;
        finImg = fin;
        return { body, fin };
      }
    );
  }
  return loadPromise;
}

export function spritesReady() {
  return Boolean(bodyImg && finImg && bodyImg.complete && finImg.complete);
}

export function buildCenterline(phase, amp, bodyLen = BODY_LEN_M) {
  const u = undulationSample(phase, amp);
  const torso = bodyLen * 0.14;
  const caudal = bodyLen * 0.5;
  const offsets = {
    [STATIONS.fingertips]: u.chestX * torso * 0.02 + u.armX * torso * 0.05,
    [STATIONS.hands]: u.chestX * torso * 0.03 + u.armX * torso * 0.07,
    [STATIONS.head]: u.chestX * torso * 0.08,
    [STATIONS.shoulders]: u.chestX * torso * 0.2 + u.shoulderShift * torso * 0.35,
    [STATIONS.chest]: u.chestX * torso * 0.3,
    [STATIONS.waist]: lerp(u.chestX, u.hipsX, 0.3) * torso * 0.55,
    [STATIONS.hips]: u.hipsX * torso * 0.95,
    [STATIONS.knees]: u.hipsX * torso * 0.3 + u.legsX * caudal * 0.55,
    [STATIONS.ankles]: u.legsX * caudal * 0.9,
    [STATIONS.pocket]: (u.legsX * 0.35 + u.monofinX) * caudal,
    [STATIONS.midFin]: (u.legsX * 0.12 + u.midX) * caudal,
    [STATIONS.finTip]: u.tipX * caudal,
  };

  const stations = Object.values(STATIONS).sort((a, b) => a - b);
  return stations.map((s) => ({
    s,
    x: s * bodyLen,
    y: offsets[s] ?? 0,
    open: u.chestOpen,
    armX: u.armX,
    shoulderShift: u.shoulderShift,
  }));
}

export function lateralAt(centerline, sFrac) {
  if (!centerline.length) return 0;
  if (sFrac <= centerline[0].s) return centerline[0].y;
  for (let i = 1; i < centerline.length; i++) {
    const a = centerline[i - 1];
    const b = centerline[i];
    if (sFrac <= b.s) {
      const t = (sFrac - a.s) / Math.max(1e-6, b.s - a.s);
      const u = t * t * (3 - 2 * t);
      return lerp(a.y, b.y, u);
    }
  }
  return centerline[centerline.length - 1].y;
}

function pointAt(centerline, sFrac, bodyLen = BODY_LEN_M) {
  return { x: sFrac * bodyLen, y: lateralAt(centerline, sFrac) };
}

function tangentAt(centerline, sFrac, bodyLen = BODY_LEN_M, eps = 0.012) {
  const a = pointAt(centerline, clamp(sFrac - eps, 0, 1), bodyLen);
  const b = pointAt(centerline, clamp(sFrac + eps, 0, 1), bodyLen);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * Draw a textured ribbon along the spine.
 * Consecutive slices share chord endpoints (pa→pb) so the strip does not tear.
 * half-height uses the mapped world span (not full body length) to keep aspect.
 */
function drawMeshStrip(ctx, img, cl, bodyLen, s0, s1, slices, opts = {}) {
  if (!img) return;
  const {
    u0 = 0,
    u1 = 1,
    halfHeightScale = 1,
  } = opts;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!(iw > 0 && ih > 0)) return;

  const spanWorld = Math.max(1e-4, (s1 - s0) * bodyLen);
  const halfH = ((ih / iw) * spanWorld * 0.5) * halfHeightScale;

  for (let i = 0; i < slices; i++) {
    const tA = i / slices;
    const tB = (i + 1) / slices;
    // modest overlap hides chord/UV seams without exploding height
    const pad = 0.35 / slices;
    const ta = Math.max(0, tA - (i === 0 ? 0 : pad));
    const tb = Math.min(1, tB + (i === slices - 1 ? 0 : pad));
    const sa = lerp(s0, s1, ta);
    const sb = lerp(s0, s1, tb);
    const pa = pointAt(cl, sa, bodyLen);
    const pb = pointAt(cl, sb, bodyLen);
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const segLen = Math.hypot(dx, dy) || 1e-4;
    const angle = Math.atan2(dy, dx);

    const ua = lerp(u0, u1, ta);
    const ub = lerp(u0, u1, tb);
    const sx = ua * iw;
    const sw = Math.max(1, (ub - ua) * iw);

    ctx.save();
    // Anchor at pa so consecutive slices share the boundary at pb of the previous
    ctx.translate(pa.x, pa.y);
    ctx.rotate(angle);
    ctx.drawImage(img, sx, 0, sw, ih, 0, -halfH, segLen, halfH * 2);
    ctx.restore();
  }
}

function depthTint(depth) {
  const t = clamp(depth / 55, 0, 1);
  const a = 0.06 + t * 0.26;
  return `rgba(4, 28, 48, ${a.toFixed(3)})`;
}

function drawSoftShadow(ctx, cl, bodyLen, s0, s1) {
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = "rgba(0, 8, 16, 0.9)";
  ctx.lineWidth = 0.065;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n);
    const p = pointAt(cl, s, bodyLen);
    const t = tangentAt(cl, s, bodyLen);
    const ox = p.x - t.y * 0.018 + 0.012;
    const oy = p.y + t.x * 0.018 + 0.02;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawRimLight(ctx, cl, bodyLen, s0, s1) {
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.strokeStyle = "rgba(170, 230, 240, 0.5)";
  ctx.lineWidth = 0.011;
  ctx.lineCap = "round";
  ctx.beginPath();
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n);
    const p = pointAt(cl, s, bodyLen);
    const t = tangentAt(cl, s, bodyLen);
    const ox = p.x + t.y * 0.055;
    const oy = p.y - t.x * 0.055;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, pitch: number, phase: number, amp: number, depth?: number }} diver
 */
export function drawDiver(ctx, diver) {
  const { x, y, pitch, phase, amp } = diver;
  const depth = diver.depth ?? Math.max(0, -y);
  const bodyLen = BODY_LEN_M;
  const cl = buildCenterline(phase, amp, bodyLen);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-pitch);

  if (!spritesReady()) {
    drawProceduralFallback(ctx, cl, bodyLen);
    ctx.restore();
    return;
  }

  drawSoftShadow(ctx, cl, bodyLen, STATIONS.hands, STATIONS.finTip);

  // Monofin first — pockets sit at the ankle cut of the body
  drawMeshStrip(ctx, finImg, cl, bodyLen, FIN_START_S, STATIONS.finTip, 8, {
    u0: 0.02,
    u1: 0.98,
    halfHeightScale: 1.18,
  });

  // Body ends at ankles (toes cropped via BODY_U_MAX) so pockets read as worn
  drawMeshStrip(ctx, bodyImg, cl, bodyLen, STATIONS.fingertips, BODY_END_S, 16, {
    u0: 0.02,
    u1: BODY_U_MAX,
    halfHeightScale: 1.02,
  });

  // Soft depth veil along the silhouette (no per-slice source-atop banding)
  ctx.save();
  ctx.globalAlpha = 0.15 + clamp(depth / 55, 0, 1) * 0.35;
  ctx.strokeStyle = depthTint(depth);
  ctx.lineWidth = 0.09;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const s = i / 20;
    const p = pointAt(cl, s, bodyLen);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();

  drawRimLight(ctx, cl, bodyLen, STATIONS.head, STATIONS.hips);

  ctx.restore();
}

function drawProceduralFallback(ctx, cl, bodyLen) {
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    const p = pointAt(cl, s, bodyLen);
    const w = 0.04 + Math.sin(Math.PI * s) * 0.05;
    if (i === 0) ctx.moveTo(p.x, p.y - w);
    else ctx.lineTo(p.x, p.y - w);
  }
  for (let i = 24; i >= 0; i--) {
    const s = i / 24;
    const p = pointAt(cl, s, bodyLen);
    const w = 0.04 + Math.sin(Math.PI * s) * 0.05;
    ctx.lineTo(p.x, p.y + w);
  }
  ctx.closePath();
  ctx.fillStyle = "#0a1c24";
  ctx.fill();
}

export function idleAmp(time) {
  return 0.045 + Math.sin(time * 1.3) * 0.01;
}

export function frameFocus(mode = "full") {
  return mode === "close" ? 0.68 : 0.5;
}

export { UNDULATION };
