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
  depthBands,
  snowNearOpacity,
  snowFarOpacity,
} from "../atmosphere/helpers.js";
import { SURFACE_Y, MAX_VISUAL_DEPTH, clamp, smoothstep } from "../sim/index.js";
import {
  createJellyfish2d,
  advectSnow2d,
  advectJellyfish2d,
  drawFlowViz2d,
  focusJellyfish2d,
} from "./flow-life.js";

export { drawJellyfish2d } from "./flow-life.js";

/**
 * Create world render state (particles + seeded silhouette offsets).
 */
export function createWorld2d(seed = 42) {
  const rng = mulberry32(seed);
  const snow = [];
  for (let i = 0; i < 320; i++) {
    snow.push({
      x: (rng() - 0.5) * 70,
      y: -rng() * MAX_VISUAL_DEPTH,
      // Keep dots tiny — large bright discs read as "white ellipses" on phone
      r: 0.006 + rng() * 0.016,
      vy: 0.03 + rng() * 0.2,
      layer: rng() < 0.55 ? 0 : 1,
    });
  }
  const jellies = createJellyfish2d(rng, 7);

  // Kelp / frond silhouettes — include a shallow band so surface frames aren't empty
  const kelp = [];
  for (let i = 0; i < 56; i++) {
    const band = i % 5;
    const baseY =
      band === 0
        ? -(0.8 + rng() * 10)
        : band === 1
          ? -(10 + rng() * 16)
          : band === 2
            ? -(26 + rng() * 22)
            : band === 3
              ? -(50 + rng() * 35)
              : -(95 + rng() * 45);
    kelp.push({
      x: (rng() - 0.5) * 58,
      baseY,
      h: 4.5 + rng() * 12,
      phase: rng() * Math.PI * 2,
      lean: (rng() - 0.5) * 0.6,
      band: band <= 1 ? 0 : band === 2 ? 1 : 2,
      near: band === 0,
    });
  }

  const rocks = [];
  for (let i = 0; i < 26; i++) {
    const band = i % 4;
    const y =
      band === 0
        ? -(8 + rng() * 16)
        : band === 1
          ? -(24 + rng() * 24)
          : band === 2
            ? -(50 + rng() * 40)
            : -(100 + rng() * 40);
    rocks.push({
      x: (rng() - 0.5) * 62,
      y,
      w: 1.6 + rng() * 4.8,
      h: 1.0 + rng() * 3.0,
      layer: rng() < 0.45 ? 0 : 1,
    });
  }

  // Soft columns for distant parallax mass (not hard edges)
  const pillars = [];
  for (let i = 0; i < 14; i++) {
    pillars.push({
      x: (rng() - 0.5) * 70,
      w: 1.2 + rng() * 3.4,
      top: -(rng() * 8),
      bot: -(40 + rng() * 50),
      phase: rng() * Math.PI * 2,
    });
  }

  const shafts = Array.from({ length: 8 }, (_, i) => ({
    x: -18 + i * 5.2 + (rng() - 0.5) * 1.1,
    width: 0.7 + rng() * 1.35,
    phase: rng() * Math.PI * 2,
  }));

  return { snow, kelp, rocks, pillars, shafts, jellies, time: 0, rng, flowViz: false };
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function updateWorld2d(world, dt, diverX, diverY = -5) {
  world.time += dt;
  advectSnow2d(world.snow, dt, world.time, diverX, world.rng);
  if (world.jellies?.length) {
    advectJellyfish2d(world.jellies, dt, world.time, diverX, diverY, world.rng);
  }
}

/**
 * Reseed snow / pull silhouettes toward the diver so frozen e2e frames
 * aren't empty when the global particle field is sparse.
 */
export function focusWorld2d(world, diverX, diverY) {
  const rng = world.rng;
  for (let i = 0; i < world.snow.length; i++) {
    const p = world.snow[i];
    const spreadX = 4 + (i % 7) * 1.1;
    const spreadY = 3.5 + (i % 5) * 0.9;
    p.x = diverX + (rng() - 0.5) * spreadX * 2.4;
    p.y = diverY + (rng() - 0.5) * spreadY * 2.2;
    if (p.y > SURFACE_Y - 0.15) p.y = SURFACE_Y - 0.2 - rng() * 2;
  }
  // Nudge a few kelp into the view cone
  for (let i = 0; i < world.kelp.length; i++) {
    const k = world.kelp[i];
    if (i % 3 !== 0) continue;
    k.x = diverX + ((i % 9) - 4) * (2.2 + (i % 4) * 0.4) + (rng() - 0.5) * 0.6;
    const want = diverY - 2 - (i % 5) * 1.4;
    k.baseY = Math.min(k.baseY, want);
  }
  for (let i = 0; i < world.pillars.length; i++) {
    const p = world.pillars[i];
    p.x = diverX + ((i % 7) - 3) * 4.5 + (rng() - 0.5);
    p.top = diverY + 3 + (i % 3);
    p.bot = diverY - 14 - (i % 5) * 2;
  }
  for (let i = 0; i < world.shafts.length; i++) {
    const s = world.shafts[i];
    s.x = diverX + ((i % 8) - 3.5) * 1.7 + (rng() - 0.5) * 0.3;
  }
  if (world.jellies?.length) {
    focusJellyfish2d(world.jellies, diverX, diverY, rng);
  }
}

export const PARALLAX = Object.freeze({
  backplate: { x: 0.05, y: 0.08 },
  far: { x: 0.22, y: 0.18 },
  mid: { x: 0.55, y: 0.5 },
  near: { x: 1.2, y: 1.15 },
});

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

  drawDepthColumn(ctx, left, right, top, bottom, depth);
  drawBackplatePillars(ctx, world, cam);
  drawSurfaceSheen(ctx, cam);
  drawShafts(ctx, world, cam);
  drawCaustics(ctx, world, cam);

  const far = parallaxShift(cam.diverX, cam.diverY, PARALLAX.far);
  ctx.save();
  ctx.translate(far.dx, far.dy);
  drawRocks(ctx, world.rocks.filter((r) => r.layer === 0), depth, 0.45, world.time);
  drawKelpBand(ctx, world, depth, cam.diverY, 0, true);
  drawKelpBand(ctx, world, depth, cam.diverY, depth > 40 ? 2 : -1, true);
  ctx.restore();

  const mid = parallaxShift(cam.diverX, cam.diverY, PARALLAX.mid);
  ctx.save();
  ctx.translate(mid.dx, mid.dy);
  drawKelpBand(ctx, world, depth, cam.diverY, 0, false);
  drawKelpBand(ctx, world, depth, cam.diverY, 1, false);
  if (depth > 28) drawKelpBand(ctx, world, depth, cam.diverY, 2, false);
  drawRocks(ctx, world.rocks.filter((r) => r.layer === 1), depth, 0.8, world.time);
  ctx.restore();

  drawSeabed(ctx, left, right, depth);
  drawSnow(ctx, world, depth, cam);
  // Jellyfish drawn after the diver in bootstrap so bells aren't buried under the sprite
  drawFlowViz2d(ctx, cam, world.time, Boolean(world.flowViz));

  if (pitch < -0.15 && depth < 35) {
    const lookUp = smoothstep(-0.15, -0.9, pitch) * (1 - smoothstep(8, 35, depth));
    if (lookUp > 0.02) {
      ctx.save();
      ctx.globalAlpha = lookUp * 0.32;
      const g = ctx.createLinearGradient(0, Math.min(top, SURFACE_Y + 1), 0, SURFACE_Y - 3);
      g.addColorStop(0, "rgba(160, 220, 235, 0.4)");
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(left - 6, top + 2, right - left + 12, Math.max(1, SURFACE_Y - top + 4));
      ctx.restore();
    }
  }

  if (bands.deep > 0.1) {
    ctx.save();
    ctx.globalAlpha = bands.deep * 0.5;
    const vig = ctx.createRadialGradient(cam.diverX, cam.diverY, 1.2, cam.diverX, cam.diverY, 16);
    vig.addColorStop(0, "transparent");
    vig.addColorStop(1, "#020810");
    ctx.fillStyle = vig;
    ctx.fillRect(left - 6, bottom - 6, right - left + 12, top - bottom + 12);
    ctx.restore();
  }
}

/** Depth-true column with horizontal richness so edges don't read as flat panels. */
function drawDepthColumn(ctx, left, right, top, bottom, depth) {
  const pad = 20;
  const g = ctx.createLinearGradient(0, top + 1, 0, bottom - 1);
  const stops = 12;
  for (let i = 0; i <= stops; i++) {
    const t = i / stops;
    const y = top + (bottom - top) * t;
    const d = Math.max(0, -y);
    const c = fogColorAtDepth(d);
    g.addColorStop(clamp(t, 0, 1), `rgb(${c.r},${c.g},${c.b})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(left - pad, bottom - pad, right - left + pad * 2, top - bottom + pad * 2);

  // Wide soft dark lateral falloff (avoid a hard bright/dark edge line)
  const side = ctx.createLinearGradient(left, 0, right, 0);
  side.addColorStop(0, "rgba(2, 18, 28, 0.16)");
  side.addColorStop(0.18, "transparent");
  side.addColorStop(0.82, "transparent");
  side.addColorStop(1, "rgba(2, 18, 28, 0.16)");
  ctx.fillStyle = side;
  ctx.fillRect(left - pad, bottom - pad, right - left + pad * 2, top - bottom + pad * 2);

  // Extra vertical richness: cool→deep band even in a short frustum
  const lift = ctx.createLinearGradient(0, top, 0, bottom);
  lift.addColorStop(0, "rgba(180, 235, 230, 0.12)");
  lift.addColorStop(0.35, "transparent");
  lift.addColorStop(0.7, "rgba(10, 50, 70, 0.08)");
  lift.addColorStop(1, "rgba(4, 20, 32, 0.18)");
  ctx.fillStyle = lift;
  ctx.fillRect(left - pad, bottom - pad, right - left + pad * 2, top - bottom + pad * 2);

  if (top > SURFACE_Y - 10 && bottom < SURFACE_Y + 3) {
    const wash = ctx.createLinearGradient(0, SURFACE_Y + 0.2, 0, SURFACE_Y - 7);
    wash.addColorStop(0, "rgba(150, 225, 220, 0.32)");
    wash.addColorStop(0.45, "rgba(80, 175, 185, 0.14)");
    wash.addColorStop(1, "transparent");
    ctx.fillStyle = wash;
    ctx.fillRect(left - pad, SURFACE_Y - 7, right - left + pad * 2, 9);
  }
}

/** Distant mass — soft vertical silhouettes for parallax volume. */
function drawBackplatePillars(ctx, world, cam) {
  const shift = parallaxShift(cam.diverX, cam.diverY, PARALLAX.backplate);
  const depth = cam.depth;
  const alpha = 0.18 + 0.22 * (1 - smoothstep(0, 60, depth));
  ctx.save();
  ctx.translate(shift.dx, shift.dy);
  ctx.globalAlpha = Math.max(alpha, depth > 45 ? 0.28 : alpha);
  for (const p of world.pillars) {
    const sway = Math.sin(world.time * 0.15 + p.phase) * 0.35;
    const x = p.x + sway;
    const g = ctx.createLinearGradient(x, p.top, x, p.bot);
    if (depth < 18) {
      g.addColorStop(0, "rgba(20, 90, 95, 0.0)");
      g.addColorStop(0.25, "rgba(18, 78, 82, 0.6)");
      g.addColorStop(1, "rgba(8, 40, 48, 0.18)");
    } else if (depth < 40) {
      g.addColorStop(0, "rgba(10, 45, 70, 0.0)");
      g.addColorStop(0.3, "rgba(8, 36, 58, 0.7)");
      g.addColorStop(1, "rgba(4, 16, 28, 0.22)");
    } else {
      g.addColorStop(0, "rgba(6, 18, 32, 0.05)");
      g.addColorStop(0.3, "rgba(4, 14, 26, 0.85)");
      g.addColorStop(1, "rgba(1, 6, 12, 0.35)");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - p.w * 0.5, p.top);
    ctx.lineTo(x + p.w * 0.5, p.top);
    ctx.lineTo(x + p.w * 0.85, p.bot);
    ctx.lineTo(x - p.w * 0.65, p.bot);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Soft surface shimmer — no Snell sky-egg ellipses. */
function drawSurfaceSheen(ctx, cam) {
  const { depth, view, diverX } = cam;
  if (SURFACE_Y < view.bottom - 1 || SURFACE_Y > view.top + 5) return;
  const opacity = snellWindowOpacity(depth);
  if (opacity < 0.02 && depth > 12) return;
  const t = cam.time ?? 0;
  const alpha = clamp(opacity * 0.35 * smoothstep(0.3, 5, depth) + (1 - smoothstep(0, 4, depth)) * 0.18, 0, 0.4);
  if (alpha < 0.03) return;

  // Inset from frustum edges so AA strokes never chalk the canvas rim
  const left = view.left + 0.8;
  const right = view.right - 0.8;

  ctx.save();
  ctx.globalAlpha = alpha;
  // Horizontal caustic-ish band under the surface — never a white oval
  const band = ctx.createLinearGradient(0, SURFACE_Y + 0.15, 0, SURFACE_Y - 1.8);
  band.addColorStop(0, "rgba(150, 220, 225, 0.35)");
  band.addColorStop(0.45, "rgba(90, 175, 190, 0.12)");
  band.addColorStop(1, "transparent");
  ctx.fillStyle = band;
  ctx.fillRect(left, SURFACE_Y - 1.8, right - left, 2.2);

  ctx.globalAlpha = alpha * 0.55;
  ctx.strokeStyle = "rgba(170, 235, 225, 0.4)";
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  let started = false;
  for (let x = left; x <= right; x += 0.25) {
    const yy =
      SURFACE_Y +
      Math.sin(x * 1.1 + t * 1.5) * 0.06 +
      Math.sin((x + diverX) * 0.35 + t * 0.8) * 0.04;
    if (!started) {
      ctx.moveTo(x, yy);
      started = true;
    } else ctx.lineTo(x, yy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawShafts(ctx, world, cam) {
  const { depth, view } = cam;
  const fade = shaftFade(depth) + midShaftFade(depth);
  if (fade < 0.02) return;
  const tint = shaftTintAtDepth(depth);

  ctx.save();
  // source-over avoids chalk hotspots that "lighter" left on phone frames
  ctx.globalCompositeOperation = "source-over";
  for (const s of world.shafts) {
    const sway = Math.sin(world.time * 0.35 + s.phase) * 1.0;
    const x0 = s.x + sway + cam.diverX * 0.1;
    if (x0 < view.left + 0.4 || x0 > view.right - 0.4) continue;
    const topY = Math.min(SURFACE_Y, view.top + 2);
    const botY = Math.max(view.bottom - 1, SURFACE_Y - 22);
    const edgeDist = Math.min(Math.abs(x0 - view.left), Math.abs(x0 - view.right));
    const edgeSoft = smoothstep(0.6, 3.2, edgeDist);
    const alpha = fade * (0.28 + 0.12 * Math.sin(world.time * 0.5 + s.phase)) * edgeSoft;

    const g = ctx.createLinearGradient(x0, topY, x0 + s.width * 0.2, botY);
    g.addColorStop(0, `rgba(${tint.r},${tint.g},${tint.b},${alpha})`);
    g.addColorStop(0.3, `rgba(${tint.r},${tint.g},${tint.b},${alpha * 0.45})`);
    g.addColorStop(1, `rgba(${tint.r},${tint.g},${tint.b},0)`);

    // Soft trapezoid with feathered sides (avoid hard graphic bands)
    ctx.beginPath();
    ctx.moveTo(x0 - s.width * 0.55, topY);
    ctx.lineTo(x0 + s.width * 0.55, topY);
    ctx.lineTo(x0 + s.width * 1.35, botY);
    ctx.lineTo(x0 - s.width * 0.2, botY);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.globalAlpha = 1;
    ctx.fill();
  }
  ctx.restore();
}

/** Soft caustic mesh — thin wavy ribbons, not white egg ellipses. */
function drawCaustics(ctx, world, cam) {
  const fade = causticFade(cam.depth) + midCausticFade(cam.depth) * 0.7;
  if (fade < 0.04) return;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.lineCap = "round";
  const t = world.time;
  const y0 = Math.min(SURFACE_Y - 0.5, cam.view.top - 0.3);
  const y1 = Math.max(cam.view.bottom + 0.3, SURFACE_Y - 16);

  for (let i = 0; i < 11; i++) {
    const baseX = cam.diverX - 10 + i * 2.0;
    ctx.globalAlpha = fade * (0.22 + 0.1 * Math.sin(t * 0.7 + i));
    ctx.strokeStyle = "rgba(130, 210, 205, 0.85)";
    ctx.lineWidth = 0.05 + (i % 3) * 0.014;
    ctx.beginPath();
    let started = false;
    for (let y = y0; y >= y1; y -= 0.28) {
      const x =
        baseX +
        Math.sin(y * 0.85 + t * 0.75 + i * 1.2) * 0.55 +
        Math.sin(y * 2.0 + t * 1.05) * 0.2;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawKelpBand(ctx, world, depth, diverY, bandFilter, farPass) {
  if (bandFilter < 0) return;
  for (const k of world.kelp) {
    if (k.band !== bandFilter) continue;
    if (farPass && !k.near && k.band === 0) continue;
    const midY = k.baseY + k.h * 0.5;
    if (Math.abs(midY - diverY) > 18) continue;

    const nearSurface = k.band === 0;
    const visibility =
      (nearSurface ? 1 - smoothstep(32, 58, depth) : 1 - smoothstep(75, 95, depth)) *
      (0.65 + 0.35 * (1 - smoothstep(0, 50, depth)));
    if (visibility < 0.05) continue;

    ctx.save();
    ctx.globalAlpha = visibility * (farPass ? 0.7 : 1);
    ctx.strokeStyle = nearSurface ? "#145a48" : depth < 40 ? "#103840" : "#091e26";
    ctx.lineWidth = farPass ? 0.28 : 0.16;
    ctx.lineCap = "round";
    ctx.beginPath();
    const segments = 12;
    for (let i = 0; i <= segments; i++) {
      const tt = i / segments;
      const yy = k.baseY + k.h * tt;
      const wave =
        Math.sin(world.time * 0.75 + k.phase + tt * 3.2) * (0.4 + tt * 1.25) +
        k.lean * tt * 3.0;
      const xx = k.x + wave;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();

    if (!farPass) {
      ctx.lineWidth = 0.18;
      ctx.strokeStyle = nearSurface
        ? "rgba(40, 120, 85, 0.5)"
        : "rgba(22, 60, 65, 0.45)";
      for (let i = 3; i < segments; i += 3) {
        const tt = i / segments;
        const yy = k.baseY + k.h * tt;
        const wave =
          Math.sin(world.time * 0.75 + k.phase + tt * 3.2) * (0.4 + tt * 1.25) +
          k.lean * tt * 3.0;
        const xx = k.x + wave;
        const side = i % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.quadraticCurveTo(xx + side * 0.4, yy + 0.12, xx + side * 0.22, yy + 0.5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function drawNearForeground(ctx, world, cam) {
  const near = parallaxShift(cam.diverX, cam.diverY, PARALLAX.near);
  ctx.save();
  ctx.translate(near.dx, near.dy);
  let drawn = 0;
  for (const k of world.kelp) {
    if (k.band !== 0 || drawn >= 6) continue;
    if (Math.abs(k.x - cam.diverX) > 14) continue;
    drawn++;
    ctx.globalAlpha = 0.26;
    ctx.strokeStyle = "#0b3830";
    ctx.lineWidth = 0.26;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const tt = i / 8;
      const yy = cam.diverY - 3 + tt * 8;
      const xx = k.x * 0.22 + Math.sin(world.time + tt * 2 + k.phase) * 0.5;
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
    const shade = depth < 20 ? 34 : depth < 40 ? 18 : 10;
    ctx.fillStyle = `rgb(${shade},${shade + 11},${shade + 16})`;
    ctx.beginPath();
    ctx.moveTo(r.x - r.w, r.y);
    ctx.lineTo(r.x - r.w * 0.45, r.y - r.h);
    ctx.lineTo(r.x + r.w * 0.25, r.y - r.h * 0.75);
    ctx.lineTo(r.x + r.w * 0.9, r.y - r.h * 0.35);
    ctx.lineTo(r.x + r.w, r.y);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha *= 0.28;
    ctx.fillStyle = `rgba(90, 140, 150, ${0.08 + 0.07 * Math.sin(time + r.x)})`;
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
  ctx.fillRect(left - 6, bedY - 8, right - left + 12, 14);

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

function drawSnow(ctx, world, depth, cam) {
  const deepBoost = smoothstep(35, 70, depth) * 0.2;
  const nearA = Math.max(snowNearOpacity(depth) * 0.55, 0.1 * (1 - smoothstep(0, 75, depth))) + deepBoost;
  const farA = Math.max(snowFarOpacity(depth) * 0.5, 0.07) + deepBoost * 0.7;
  for (const p of world.snow) {
    if (p.y > cam.view.top + 1 || p.y < cam.view.bottom - 1) continue;
    if (p.x < cam.view.left - 2 || p.x > cam.view.right + 2) continue;
    const a = (p.layer === 0 ? nearA : farA);
    if (a < 0.02) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(0.45, a);
    ctx.fillStyle = depth > 35 ? "#8aa4ae" : "#a8d4cc";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (depth > 40 ? 1.1 : 1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawScreenVeil(ctx, w, h, depth) {
  const fog = fogColorAtDepth(depth);
  ctx.save();
  const topGlow = 1 - smoothstep(0, 18, depth);
  if (topGlow > 0.02) {
    const g = ctx.createRadialGradient(w * 0.5, 0, 0, w * 0.5, 0, h * 0.5);
    g.addColorStop(0, `rgba(150, 230, 215, ${0.1 * topGlow})`);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const deep = smoothstep(28, 70, depth);
  if (deep > 0.02) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.08, w * 0.5, h * 0.55, h * 0.9);
    g.addColorStop(0, "transparent");
    g.addColorStop(1, `rgba(1, 6, 12, ${0.55 * deep})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const bottom = ctx.createLinearGradient(0, h * 0.8, 0, h);
  bottom.addColorStop(0, "transparent");
  bottom.addColorStop(1, "rgba(2, 10, 16, 0.14)");
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 0, w, h);

  // Soft dark side vignette — wide falloff so it never reads as a 1px strip
  const side = ctx.createLinearGradient(0, 0, w, 0);
  side.addColorStop(0, "rgba(2, 12, 20, 0.14)");
  side.addColorStop(0.06, "transparent");
  side.addColorStop(0.94, "transparent");
  side.addColorStop(1, "rgba(2, 12, 20, 0.14)");
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, w, h);

  ctx.globalAlpha = 0.04;
  ctx.fillStyle = `rgb(${fog.r},${fog.g},${fog.b})`;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Screen-space fog fill — kills right-edge strip before camera transform. */
export function fillScreenFog(ctx, w, h, depth) {
  const fog = fogColorAtDepth(depth);
  ctx.fillStyle = `rgb(${fog.r},${fog.g},${fog.b})`;
  ctx.fillRect(0, 0, w, h);
}

