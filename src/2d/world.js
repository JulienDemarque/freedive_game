/**
 * Canvas2D underwater world — Laya-adjacent depth look for the 2D prototype.
 * Uses pure atmosphere helpers for depth identity (fog, shafts, caustics, Snell).
 */

import {
  fogColorAtDepth,
  shaftFade,
  midShaftFade,
  causticFade,
  midCausticFade,
  shaftTintAtDepth,
  snellWindowOpacity,
  snellWindowRadius,
  depthBands,
  snowNearOpacity,
  snowFarOpacity,
} from "../atmosphere/helpers.js";
import { SURFACE_Y, MAX_VISUAL_DEPTH } from "../core/constants.js";
import { clamp, smoothstep } from "../core/math.js";

/**
 * @typedef {{ x: number, y: number, r: number, vy: number, layer: number }} SnowParticle
 */

/**
 * Create world render state (particles + seeded silhouette offsets).
 */
export function createWorld2d(seed = 42) {
  const rng = mulberry32(seed);
  /** @type {SnowParticle[]} */
  const snow = [];
  for (let i = 0; i < 110; i++) {
    snow.push({
      x: (rng() - 0.5) * 80,
      y: -rng() * MAX_VISUAL_DEPTH,
      r: 0.025 + rng() * 0.07,
      vy: 0.05 + rng() * 0.22,
      layer: rng() < 0.45 ? 0 : 1,
    });
  }

  // Kelp forests at multiple depth bands so mid-column has flora
  const kelp = [];
  for (let i = 0; i < 28; i++) {
    const band = i % 3;
    const baseY =
      band === 0
        ? -(8 + rng() * 18)
        : band === 1
          ? -(28 + rng() * 22)
          : -(55 + rng() * 28);
    kelp.push({
      x: (rng() - 0.5) * 70,
      baseY,
      h: 6 + rng() * 12,
      phase: rng() * Math.PI * 2,
      lean: (rng() - 0.5) * 0.5,
      band,
    });
  }

  const rocks = [];
  for (let i = 0; i < 16; i++) {
    const band = i % 3;
    const y =
      band === 0
        ? -(14 + rng() * 16)
        : band === 1
          ? -(32 + rng() * 20)
          : -(58 + rng() * 26);
    rocks.push({
      x: (rng() - 0.5) * 75,
      y,
      w: 2.2 + rng() * 5.5,
      h: 1.4 + rng() * 3.2,
      layer: rng() < 0.5 ? 0 : 1,
    });
  }

  const shafts = Array.from({ length: 8 }, (_, i) => ({
    x: -24 + i * 7 + (rng() - 0.5) * 1.5,
    width: 1.4 + rng() * 2.2,
    phase: rng() * Math.PI * 2,
  }));

  return { snow, kelp, rocks, shafts, time: 0, rng };
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function updateWorld2d(world, dt, diverX) {
  world.time += dt;
  for (const p of world.snow) {
    p.y += p.vy * dt * (p.layer === 0 ? 1 : 0.55);
    p.x += Math.sin(world.time * 0.4 + p.y) * 0.15 * dt;
    if (p.y > SURFACE_Y + 1) {
      p.y = -MAX_VISUAL_DEPTH - world.rng() * 5;
      p.x = diverX + (world.rng() - 0.5) * 50;
    }
  }
}

/**
 * Parallax scroll factors for the vertical water column
 * (agent-sprite-forge parallax-backgrounds, adapted for depth dive).
 */
export const PARALLAX = Object.freeze({
  backplate: { x: 0.05, y: 0.08 },
  far: { x: 0.22, y: 0.18 },
  mid: { x: 0.55, y: 0.5 },
  near: { x: 1.2, y: 1.15 },
});

/** World draw position for a parallax layer given camera center. */
export function parallaxShift(camX, camY, factor) {
  return {
    dx: camX * (1 - factor.x),
    dy: camY * (1 - factor.y),
  };
}

/**
 * Draw the full underwater backdrop in world meters (ctx already camera-transformed).
 */
export function drawWorld2d(ctx, world, cam) {
  const { depth, view, pitch } = cam;
  const { left, right, top, bottom } = view;
  const bands = depthBands(depth);
  cam.time = world.time;

  // backplate — atmosphere (nearly screen-locked)
  drawDepthColumn(ctx, left, right, top, bottom, depth);
  drawSnellWindow(ctx, cam);
  drawShafts(ctx, world, cam);
  drawCaustics(ctx, world, cam);

  // far silhouettes (quiet contrast)
  const far = parallaxShift(cam.diverX, cam.diverY, PARALLAX.far);
  ctx.save();
  ctx.translate(far.dx, far.dy);
  drawRocks(ctx, world.rocks.filter((r) => r.layer === 0), depth, 0.35, world.time);
  drawKelpBand(ctx, world, depth, cam.diverY, depth > 40 ? 2 : 0);
  ctx.restore();

  // mid flora / rocks
  const mid = parallaxShift(cam.diverX, cam.diverY, PARALLAX.mid);
  ctx.save();
  ctx.translate(mid.dx, mid.dy);
  drawKelpBand(ctx, world, depth, cam.diverY, 1);
  if (depth > 35) drawKelpBand(ctx, world, depth, cam.diverY, 2);
  drawRocks(ctx, world.rocks.filter((r) => r.layer === 1), depth, 0.7, world.time);
  ctx.restore();

  drawSeabed(ctx, left, right, depth);
  drawSnow(ctx, world, depth);

  if (pitch < -0.15 && depth < 35) {
    const lookUp = smoothstep(-0.15, -0.9, pitch) * (1 - smoothstep(8, 35, depth));
    if (lookUp > 0.02) {
      ctx.save();
      ctx.globalAlpha = lookUp * 0.4;
      const g = ctx.createLinearGradient(0, Math.min(top, SURFACE_Y + 2), 0, SURFACE_Y - depth * 0.25);
      g.addColorStop(0, "rgba(210, 248, 255, 0.65)");
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(left, top, right - left, Math.max(1, SURFACE_Y - top + 4));
      ctx.restore();
    }
  }

  if (bands.deep > 0.1) {
    ctx.save();
    ctx.globalAlpha = bands.deep * 0.5;
    const vig = ctx.createRadialGradient(
      cam.diverX,
      cam.diverY,
      2,
      cam.diverX,
      cam.diverY,
      30
    );
    vig.addColorStop(0, "transparent");
    vig.addColorStop(1, "#020810");
    ctx.fillStyle = vig;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.restore();
  }
}

/** Smooth vertical water column — no discrete bands. */
function drawDepthColumn(ctx, left, right, top, bottom, depth) {
  const cNear = fogColorAtDepth(Math.max(0, depth - 6));
  const cCam = fogColorAtDepth(depth);
  const cFar = fogColorAtDepth(depth + 14);
  const cSurface = fogColorAtDepth(Math.min(depth, 3));

  // Base fill at camera depth
  ctx.fillStyle = `rgb(${cCam.r},${cCam.g},${cCam.b})`;
  ctx.fillRect(left - 2, bottom - 2, right - left + 4, top - bottom + 4);

  // Smooth vertical gradient toward surface (brighter) and abyss (darker)
  const g = ctx.createLinearGradient(0, SURFACE_Y + 1, 0, Math.min(bottom, -depth - 18));
  g.addColorStop(0, `rgb(${cSurface.r},${cSurface.g},${cSurface.b})`);
  g.addColorStop(0.22, `rgb(${cNear.r},${cNear.g},${cNear.b})`);
  g.addColorStop(0.55, `rgb(${cCam.r},${cCam.g},${cCam.b})`);
  g.addColorStop(1, `rgb(${cFar.r},${cFar.g},${cFar.b})`);
  ctx.fillStyle = g;
  ctx.fillRect(left - 2, bottom - 2, right - left + 4, top - bottom + 4);

  // Soft surface aqua wash
  if (top > SURFACE_Y - 14) {
    const wash = ctx.createLinearGradient(0, SURFACE_Y + 0.4, 0, SURFACE_Y - 10);
    wash.addColorStop(0, "rgba(126, 201, 196, 0.55)");
    wash.addColorStop(0.45, "rgba(80, 160, 170, 0.18)");
    wash.addColorStop(1, "transparent");
    ctx.fillStyle = wash;
    ctx.fillRect(left, SURFACE_Y - 10, right - left, 12);
  }
}

function drawSnellWindow(ctx, cam) {
  const { depth, diverX, view, pitch } = cam;
  const opacity = snellWindowOpacity(depth);
  if (opacity < 0.02) return;
  // Skip if surface is far outside the vertical view
  if (SURFACE_Y < view.bottom - 2 || SURFACE_Y > view.top + 8) return;

  const radius = snellWindowRadius(Math.max(depth, 0.8));
  const lookBoost = pitch < 0 ? smoothstep(0, -0.8, pitch) * 0.4 : 0;
  const alpha = clamp(opacity + lookBoost, 0, 0.95);
  const t = cam.time ?? 0;
  const cx = diverX;
  const cy = SURFACE_Y + 0.2;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Dark TIR outside critical angle
  const tir = ctx.createRadialGradient(cx, cy, radius * 0.5, cx, cy, radius * 1.5);
  tir.addColorStop(0, "transparent");
  tir.addColorStop(0.55, "transparent");
  tir.addColorStop(0.82, "rgba(0, 10, 18, 0.5)");
  tir.addColorStop(1, "rgba(0, 4, 10, 0.8)");
  ctx.fillStyle = tir;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius * 1.55, radius * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bright circular window with sky content
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius * 0.78, radius * 0.36, 0, 0, Math.PI * 2);
  const sky = ctx.createLinearGradient(cx, cy - radius * 0.36, cx, cy + radius * 0.2);
  sky.addColorStop(0, "rgba(235, 250, 255, 0.98)");
  sky.addColorStop(0.35, "rgba(120, 190, 220, 0.9)");
  sky.addColorStop(0.7, "rgba(40, 110, 160, 0.7)");
  sky.addColorStop(1, "rgba(15, 50, 80, 0.25)");
  ctx.fillStyle = sky;
  ctx.fill();

  // Soft cloud blobs (not stacked bars)
  ctx.globalAlpha = alpha * 0.5;
  for (let i = 0; i < 5; i++) {
    const ox = Math.sin(t * 0.15 + i * 1.9) * radius * 0.35;
    const oy = Math.cos(t * 0.12 + i * 1.1) * radius * 0.08;
    ctx.beginPath();
    ctx.ellipse(
      cx + ox,
      cy - radius * 0.08 + oy,
      radius * (0.12 + (i % 3) * 0.05),
      radius * 0.035,
      Math.sin(t + i) * 0.3,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    ctx.fill();
  }

  // Rim diffraction glitter
  ctx.globalAlpha = alpha * 0.85;
  ctx.strokeStyle = "rgba(210, 255, 245, 0.7)";
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius * 0.78, radius * 0.36, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Speckle highlights on rim
  ctx.globalAlpha = alpha * 0.55;
  ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 0.2;
    const rx = Math.cos(a) * radius * 0.78;
    const ry = Math.sin(a) * radius * 0.36;
    ctx.beginPath();
    ctx.arc(cx + rx, cy + ry, 0.05 + (i % 3) * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Surface shimmer line
  if (SURFACE_Y <= view.top + 1 && SURFACE_Y >= view.bottom - 1) {
    ctx.save();
    ctx.globalAlpha = 0.45 * (1 - smoothstep(0, 18, depth));
    ctx.strokeStyle = "rgba(190, 250, 235, 0.55)";
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    for (let x = view.left; x <= view.right; x += 0.35) {
      const yy = SURFACE_Y + Math.sin(x * 0.9 + t * 1.6) * 0.1;
      if (x === view.left) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawShafts(ctx, world, cam) {
  const { depth, view } = cam;
  const fade = shaftFade(depth) + midShaftFade(depth);
  if (fade < 0.02) return;
  const tint = shaftTintAtDepth(depth);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const s of world.shafts) {
    const sway = Math.sin(world.time * 0.35 + s.phase) * 1.4;
    const x0 = s.x + sway + cam.diverX * 0.15;
    const topY = Math.min(SURFACE_Y, view.top + 1);
    const botY = Math.max(view.bottom, SURFACE_Y - 32);
    const alpha = fade * (0.1 + 0.12 * Math.sin(world.time * 0.5 + s.phase));

    const g = ctx.createLinearGradient(x0, topY, x0 + s.width * 0.35, botY);
    g.addColorStop(0, `rgba(${tint.r},${tint.g},${tint.b},${alpha})`);
    g.addColorStop(0.4, `rgba(${tint.r},${tint.g},${tint.b},${alpha * 0.4})`);
    g.addColorStop(1, `rgba(${tint.r},${tint.g},${tint.b},0)`);

    ctx.beginPath();
    ctx.moveTo(x0 - s.width * 0.55, topY);
    ctx.lineTo(x0 + s.width * 0.55, topY);
    ctx.lineTo(x0 + s.width * 1.8, botY);
    ctx.lineTo(x0 - s.width * 0.15, botY);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();
}

function drawCaustics(ctx, world, cam) {
  const fade = causticFade(cam.depth) + midCausticFade(cam.depth);
  if (fade < 0.03) return;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = fade * 0.32;
  const t = world.time;
  for (let i = 0; i < 14; i++) {
    const x = cam.diverX + Math.sin(t * 0.45 + i * 1.15) * 14 + (i - 7) * 2.2;
    const y = SURFACE_Y - 1.5 - (i % 5) * 2.2 - Math.cos(t * 0.6 + i) * 0.9;
    if (y < cam.view.bottom - 1 || y > cam.view.top + 1) continue;
    ctx.beginPath();
    ctx.ellipse(x, y, 2.1 + (i % 3) * 0.5, 0.4, Math.sin(t + i) * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(210, 255, 235, 0.65)";
    ctx.fill();
  }
  ctx.restore();
}

/** Draw kelp for one depth band (0 shallow, 1 mid, 2 deep). */
function drawKelpBand(ctx, world, depth, diverY, bandFilter) {
  for (const k of world.kelp) {
    if (k.band !== bandFilter) continue;
    const midY = k.baseY + k.h * 0.5;
    if (Math.abs(midY - diverY) > 24) continue;

    const nearSurface = k.band === 0;
    const visibility =
      (nearSurface ? 1 - smoothstep(25, 45, depth) : 1 - smoothstep(70, 95, depth)) *
      (0.5 + 0.4 * (1 - smoothstep(0, 50, depth)));
    if (visibility < 0.05) continue;

    ctx.save();
    ctx.globalAlpha = visibility;
    ctx.strokeStyle = nearSurface ? "#1c6a52" : depth < 40 ? "#143a40" : "#0a2228";
    ctx.lineWidth = 0.14;
    ctx.lineCap = "round";
    ctx.beginPath();
    const segments = 12;
    for (let i = 0; i <= segments; i++) {
      const tt = i / segments;
      const yy = k.baseY + k.h * tt;
      const wave =
        Math.sin(world.time * 0.75 + k.phase + tt * 3.2) * (0.45 + tt * 1.3) +
        k.lean * tt * 3.2;
      const xx = k.x + wave;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();

    ctx.lineWidth = 0.4;
    ctx.strokeStyle = nearSurface
      ? "rgba(40, 120, 85, 0.6)"
      : "rgba(20, 55, 60, 0.55)";
    for (let i = 2; i < segments; i += 2) {
      const tt = i / segments;
      const yy = k.baseY + k.h * tt;
      const wave =
        Math.sin(world.time * 0.75 + k.phase + tt * 3.2) * (0.45 + tt * 1.3) +
        k.lean * tt * 3.2;
      const xx = k.x + wave;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.quadraticCurveTo(xx + 0.9, yy + 0.35, xx + 0.55, yy + 1.0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Near-foreground fronds (scroll faster than gameplay). */
export function drawNearForeground(ctx, world, cam) {
  const near = parallaxShift(cam.diverX, cam.diverY, PARALLAX.near);
  ctx.save();
  ctx.translate(near.dx, near.dy);
  // Only a few tall fronds as framing
  let drawn = 0;
  for (const k of world.kelp) {
    if (k.band !== 0 || drawn >= 4) continue;
    if (Math.abs(k.x - cam.diverX) > 14) continue;
    drawn++;
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = "#0e3a32";
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const tt = i / 8;
      const yy = cam.diverY - 4 + tt * 10;
      const xx = k.x * 0.3 + Math.sin(world.time + tt * 2 + k.phase) * 0.6;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawRocks(ctx, rocks, depth, alphaScale, time) {
  const visibility = 1 - smoothstep(70, 95, depth);
  if (visibility < 0.04) return;
  for (const r of rocks) {
    ctx.save();
    ctx.globalAlpha = visibility * alphaScale;
    const shade = depth < 25 ? 32 : depth < 45 ? 18 : 10;
    ctx.fillStyle = `rgb(${shade},${shade + 10},${shade + 16})`;
    ctx.beginPath();
    ctx.moveTo(r.x - r.w, r.y);
    ctx.lineTo(r.x - r.w * 0.45, r.y - r.h);
    ctx.lineTo(r.x + r.w * 0.25, r.y - r.h * 0.75);
    ctx.lineTo(r.x + r.w * 0.9, r.y - r.h * 0.35);
    ctx.lineTo(r.x + r.w, r.y);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = `rgba(90, 140, 150, ${0.12 + 0.1 * Math.sin(time + r.x)})`;
    ctx.fill();
    ctx.restore();
  }
}

function drawSeabed(ctx, left, right, depth) {
  const bedY = -MAX_VISUAL_DEPTH + 2;
  if (depth < 55) return;
  const alpha = smoothstep(55, 85, depth);
  ctx.save();
  ctx.globalAlpha = alpha * 0.9;
  const g = ctx.createLinearGradient(0, bedY - 8, 0, bedY + 4);
  g.addColorStop(0, "transparent");
  g.addColorStop(0.5, "rgba(4, 12, 18, 0.75)");
  g.addColorStop(1, "rgba(2, 6, 10, 0.95)");
  ctx.fillStyle = g;
  ctx.fillRect(left, bedY - 8, right - left, 14);

  ctx.fillStyle = "#0a1218";
  ctx.beginPath();
  ctx.moveTo(left, bedY + 2);
  for (let x = left; x <= right; x += 1.5) {
    ctx.lineTo(x, bedY - 0.5 - Math.sin(x * 0.3) * 0.8 - Math.sin(x * 0.11) * 1.2);
  }
  ctx.lineTo(right, bedY + 4);
  ctx.lineTo(left, bedY + 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSnow(ctx, world, depth) {
  const nearA = snowNearOpacity(depth);
  const farA = snowFarOpacity(depth);
  for (const p of world.snow) {
    const a = (p.layer === 0 ? nearA : farA) * 0.85;
    if (a < 0.02) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "#d0f0ea";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawScreenVeil(ctx, w, h, depth) {
  const fog = fogColorAtDepth(depth);
  ctx.save();
  const topGlow = 1 - smoothstep(0, 20, depth);
  if (topGlow > 0.02) {
    const g = ctx.createRadialGradient(w * 0.5, 0, 0, w * 0.5, 0, h * 0.55);
    g.addColorStop(0, `rgba(180, 245, 220, ${0.14 * topGlow})`);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const deep = smoothstep(30, 70, depth);
  if (deep > 0.02) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.1, w * 0.5, h * 0.55, h * 0.85);
    g.addColorStop(0, "transparent");
    g.addColorStop(1, `rgba(1, 6, 12, ${0.55 * deep})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = `rgb(${fog.r},${fog.g},${fog.b})`;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
