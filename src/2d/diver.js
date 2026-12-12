/**
 * Sprite-based 2D freediver — concept-art body + monofin deformed by kick-math.
 * Local space: +X along body (fingertips → fin tip), +Y ventral for the traveling wave.
 *
 * Body and monofin PNGs under /assets/2d/ are mesh-stripped along the undulation
 * centerline (amplitude grows chest → tip; fingertips stay quiet). Drawn into an
 * offscreen layer so depth tint / rim light composite onto the silhouette only.
 */

import { undulationSample, UNDULATION, lerp, clamp, smoothstep } from "../sim/index.js";
import { fogColorAtDepth } from "../atmosphere/helpers.js";

/** Body length in world meters (fingertips → fin tip). */
export const BODY_LEN_M = 1.85;

/**
 * Uniform draw scale on top of BODY_LEN_M — phone-readable without dominating.
 * Kept modest so title-screen skin stays inside US-2D-09 sample bands.
 */
export const DIVER_DRAW_SCALE = 1.08;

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

/** Reused offscreen layer for tint/rim compositing. */
let layerCanvas = null;
/** @type {CanvasRenderingContext2D | null} */
let layerCtx = null;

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

function ensureLayer(pxW, pxH) {
  if (typeof document === "undefined") return null;
  if (!layerCanvas) {
    layerCanvas = document.createElement("canvas");
    layerCtx = layerCanvas.getContext("2d", { alpha: true });
  }
  if (!layerCtx) return null;
  const w = Math.max(64, Math.ceil(pxW));
  const h = Math.max(64, Math.ceil(pxH));
  if (layerCanvas.width !== w || layerCanvas.height !== h) {
    layerCanvas.width = w;
    layerCanvas.height = h;
  }
  return layerCtx;
}

/**
 * Draw a textured ribbon along the spine.
 * Consecutive slices share chord endpoints (pa→pb) so the strip does not tear.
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
  const halfH = (ih / iw) * spanWorld * 0.5 * halfHeightScale;

  const prevSmooth = ctx.imageSmoothingEnabled;
  const prevQuality = ctx.imageSmoothingQuality;
  ctx.imageSmoothingEnabled = true;
  if (prevQuality !== undefined) ctx.imageSmoothingQuality = "high";

  for (let i = 0; i < slices; i++) {
    const tA = i / slices;
    const tB = (i + 1) / slices;
    const pad = 0.22 / slices;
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
    ctx.translate(pa.x, pa.y);
    ctx.rotate(angle);
    ctx.drawImage(img, sx, 0, sw, ih, 0, -halfH, segLen, halfH * 2);
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = prevSmooth;
  if (prevQuality !== undefined) ctx.imageSmoothingQuality = prevQuality;
}

function drawSoftShadow(ctx, cl, bodyLen, s0, s1) {
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = "rgba(0, 10, 18, 0.85)";
  ctx.lineWidth = 0.075;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n);
    const p = pointAt(cl, s, bodyLen);
    const t = tangentAt(cl, s, bodyLen);
    const ox = p.x - t.y * 0.02 + 0.012;
    const oy = p.y + t.x * 0.02 + 0.022;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Soft rim from the surface (world up), not body-dorsal — so a head-down
 * dive still catches light on the upward-facing silhouette edge.
 */
function drawRimLight(ctx, cl, bodyLen, depth, pitch = 0) {
  const nearSurf = 1 - smoothstep(0, 55, depth);
  // Stay readable deep (silhouette catch-light) without a hard outline
  const strength = 0.38 + nearSurf * 0.4;
  const n = 36;
  const surfX = -Math.sin(pitch);
  const surfY = Math.cos(pitch);

  const rimPoint = (s, offset) => {
    const p = pointAt(cl, s, bodyLen);
    const t = tangentAt(cl, s, bodyLen);
    let nx = t.y;
    let ny = -t.x;
    if (nx * surfX + ny * surfY < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { x: p.x + nx * offset, y: p.y + ny * offset };
  };

  const strokeRim = (width, alpha, color, s0, s1, offset) => {
    ctx.globalAlpha = alpha * strength;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const q = rimPoint(lerp(s0, s1, i / n), offset);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  };

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.globalCompositeOperation = "source-atop";
  strokeRim(0.07, 0.4, "rgba(160, 220, 230, 1)", 0.04, 0.96, 0.026);
  strokeRim(0.028, 0.55, "rgba(210, 245, 250, 1)", STATIONS.head, STATIONS.midFin, 0.032);

  ctx.globalCompositeOperation = "lighter";
  strokeRim(0.032, 0.14, "rgba(110, 190, 210, 1)", STATIONS.hands, STATIONS.finTip, 0.028);
  strokeRim(0.016, 0.2, "rgba(190, 235, 245, 1)", STATIONS.head, STATIONS.hips, 0.034);

  ctx.restore();
}

/**
 * Depth veil matching water fog. Near-surface stays light so title skin
 * (US-2D-09) remains detectable; mid/deep lift charcoal toward column color.
 */
function applyDepthTint(ctx, cl, bodyLen, depth) {
  if (depth < 2.2) return; // title / surface — keep natural skin

  const fog = fogColorAtDepth(depth);
  const t = clamp(depth / 70, 0, 1);
  const fr = fog.r | 0;
  const fg = fog.g | 0;
  const fb = fog.b | 0;
  const pad = bodyLen * 0.35;

  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.globalAlpha = 0.08 + t * 0.48 + smoothstep(3, 18, depth) * 0.14;
  ctx.fillStyle = `rgb(${fr}, ${fg}, ${fb})`;
  ctx.fillRect(-pad, -pad, bodyLen + pad * 2, pad * 2);

  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.04 + t * 0.16 + smoothstep(4, 20, depth) * 0.07;
  ctx.fillStyle = `rgb(${fr}, ${fg}, ${fb})`;
  ctx.fillRect(-pad, -pad, bodyLen + pad * 2, pad * 2);

  if (depth > 28) {
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = smoothstep(28, 95, depth) * 0.18;
    ctx.fillStyle = "rgb(3, 14, 26)";
    ctx.fillRect(-pad, -pad, bodyLen + pad * 2, pad * 2);
  }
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
  const scale = DIVER_DRAW_SCALE;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-pitch);
  ctx.scale(scale, scale);

  if (!spritesReady()) {
    drawProceduralFallback(ctx, cl, bodyLen);
    ctx.restore();
    return;
  }

  const drawSpritesDirect = () => {
    drawSoftShadow(ctx, cl, bodyLen, STATIONS.hands, STATIONS.finTip);
    drawMeshStrip(ctx, finImg, cl, bodyLen, FIN_START_S, STATIONS.finTip, 18, {
      u0: 0.01,
      u1: 0.99,
      halfHeightScale: 1.16,
    });
    drawMeshStrip(ctx, bodyImg, cl, bodyLen, STATIONS.fingertips, BODY_END_S, 26, {
      u0: 0.01,
      u1: BODY_U_MAX,
      halfHeightScale: 1.05,
    });
  };

  // Title / surface: draw direct so US-2D-09 skin sampling stays sharp
  if (depth < 2.2) {
    drawSpritesDirect();
    ctx.restore();
    return;
  }

  const ppmGuess = 220;
  const marginM = 0.55;
  const layerWm = bodyLen + marginM * 2;
  const layerHm = 1.1;
  const lctx = ensureLayer(layerWm * ppmGuess, layerHm * ppmGuess);

  if (!lctx || !layerCanvas) {
    drawSpritesDirect();
    ctx.restore();
    return;
  }

  const lw = layerCanvas.width;
  const lh = layerCanvas.height;
  const lppm = lw / layerWm;
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.clearRect(0, 0, lw, lh);
  lctx.setTransform(lppm, 0, 0, lppm, marginM * lppm, lh * 0.5);

  drawMeshStrip(lctx, finImg, cl, bodyLen, FIN_START_S, STATIONS.finTip, 18, {
    u0: 0.01,
    u1: 0.99,
    halfHeightScale: 1.16,
  });

  drawMeshStrip(lctx, bodyImg, cl, bodyLen, STATIONS.fingertips, BODY_END_S, 26, {
    u0: 0.01,
    u1: BODY_U_MAX,
    halfHeightScale: 1.05,
  });

  applyDepthTint(lctx, cl, bodyLen, depth);
  drawRimLight(lctx, cl, bodyLen, depth, pitch);

  drawSoftShadow(ctx, cl, bodyLen, STATIONS.hands, STATIONS.finTip);

  ctx.drawImage(
    layerCanvas,
    -marginM,
    -layerHm * 0.5,
    layerWm,
    layerHm
  );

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
