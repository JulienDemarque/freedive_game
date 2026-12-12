/**
 * 2D flow consumers: plankton/jellyfish advection + optional flow viz.
 * Pure Canvas drawing helpers; samples shared sim flow-field.
 */

import {
  createFlowField,
  sampleFlow2D,
  diverFlowGain,
  clamp,
  smoothstep,
} from "../sim/index.js";

/** Shared field instance for the 2D view (cheap; no allocations per sample). */
export const flow2d = createFlowField();

/**
 * Seed a few procedural jellyfish for the side-view column.
 * Bell radius ~0.18–0.36 m vs ~1.85 m diver (realistic moon-jelly scale).
 * @param {() => number} rng
 * @param {number} [count]
 */
export function createJellyfish2d(rng, count = 6) {
  const jellies = [];
  for (let i = 0; i < count; i++) {
    const band = i % 3;
    const y =
      band === 0
        ? -(3 + rng() * 10)
        : band === 1
          ? -(14 + rng() * 18)
          : -(35 + rng() * 40);
    const hero = i < 3; // keep a few always near the diver
    jellies.push({
      x: (rng() - 0.5) * 40,
      y,
      // Bell radius ~12–20 cm (diameter ~24–40 cm) vs 1.85 m diver
      r: 0.12 + rng() * 0.08 + (i === 0 ? 0.03 : 0),
      phase: rng() * Math.PI * 2,
      pulseHz: 0.55 + rng() * 0.35,
      hue: 170 + rng() * 28,
      tentacles: 6 + Math.floor(rng() * 2),
      driftBias: 0.035 + rng() * 0.03,
      hero,
    });
  }
  return jellies;
}

/**
 * Advect snow flakes with the shared flow field + gentle rise.
 * Mutates particles in place.
 */
export function advectSnow2d(snow, dt, time, diverX, rng) {
  for (const p of snow) {
    const flow = flow2d.sample2D(p.x, p.y, time);
    const layerMul = p.layer === 0 ? 1 : 0.65;
    p.x += flow.vx * dt * layerMul;
    p.y += (p.vy * 0.35 + flow.vy * 0.55) * dt * layerMul;
    if (p.y > 1.2) {
      p.y = -148 - rng() * 8;
      p.x = diverX + (rng() - 0.5) * 52;
    }
    if (p.x < diverX - 36) p.x += 72;
    if (p.x > diverX + 36) p.x -= 72;
  }
}

/**
 * Advect jellyfish: flow + asymmetric pulse jet.
 * Hero jellies soft-leash near the diver so they stay readable.
 */
export function advectJellyfish2d(jellies, dt, time, diverX, diverY, rng) {
  for (const j of jellies) {
    const flow = flow2d.sample2D(j.x, j.y, time);
    const pulse = jellyPulse(time, j.phase, j.pulseHz);
    const speed = Math.hypot(flow.vx, flow.vy) + 1e-6;
    const ux = flow.vx / speed;
    const uy = flow.vy / speed;
    const swim = pulse * j.driftBias;
    j.x += (flow.vx - ux * swim * 0.35) * dt;
    j.y += (flow.vy + swim * 0.85 - uy * swim * 0.15) * dt;
    j.scale = 1 + pulse * 0.1;

    if (j.hero) {
      // Soft spring toward a side slot near the diver
      const slot = j._slot ?? 0;
      const tx = diverX + (slot === 0 ? -1.8 : slot === 1 ? 2.1 : 0.4);
      const ty = diverY + (slot === 0 ? 0.35 : slot === 1 ? -0.55 : 0.9);
      j.x += (tx - j.x) * Math.min(1, 0.55 * dt);
      j.y += (ty - j.y) * Math.min(1, 0.55 * dt);
    } else if (Math.abs(j.x - diverX) > 28 || Math.abs(j.y - diverY) > 22) {
      if (rng() < 0.015) {
        j.x = diverX + (rng() - 0.5) * 12;
        j.y = diverY + (rng() - 0.5) * 8;
        if (j.y > -0.5) j.y = -1.5 - rng() * 3;
      }
    }
    if (j.y > 0.15) j.y = -1.2 - rng() * 2;
  }
}

/** Asymmetric pulse envelope — fast contract, slow reopen. Duty ~35%. */
export function jellyPulse(time, phase, hz) {
  const cycle = ((time * hz + phase / (Math.PI * 2)) % 1 + 1) % 1;
  if (cycle < 0.32) {
    return Math.sin((cycle / 0.32) * Math.PI);
  }
  return 0.08 * Math.sin(((cycle - 0.32) / 0.68) * Math.PI);
}

/**
 * Draw procedural jellyfish — soft filled bell + glow + trailing tentacles.
 * Sized for a ~1.85 m diver; reads clearly against the cyan column.
 */
export function drawJellyfish2d(ctx, jellies, cam) {
  const { view, depth } = cam;
  const visibility = 1 - smoothstep(75, 105, depth);
  if (visibility < 0.04) return;

  for (const j of jellies) {
    if (j.y > view.top + 1.5 || j.y < view.bottom - 1.5) continue;
    if (j.x < view.left - 1.5 || j.x > view.right + 1.5) continue;

    const pulse = jellyPulse(cam.time ?? 0, j.phase, j.pulseHz);
    const scale = j.scale ?? 1 + pulse * 0.08;
    const r = j.r * scale;
    // World y-up (camera flips Y): dome toward +y (surface), tentacles hang −y (depth)
    // Shallow cyan is bright — lean more opaque so bells still pop
    const shallowBoost = 1 - smoothstep(0, 12, depth) * 0.15;
    const alpha = visibility * (0.98 + pulse * 0.02) * shallowBoost;

    ctx.save();
    ctx.translate(j.x, j.y);
    ctx.globalAlpha = alpha;

    const bw = r * (1.05 - pulse * 0.1);
    const bh = r * (0.72 + pulse * 0.14);

    // Soft glow behind bell
    const glow = ctx.createRadialGradient(0, bh * 0.1, 0, 0, 0, r * 2.4);
    glow.addColorStop(0, `hsla(${j.hue}, 65%, 92%, 0.7)`);
    glow.addColorStop(0.4, `hsla(${j.hue}, 55%, 78%, 0.35)`);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, bh * 0.05, r * 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Filled dome (toward surface / +y) — near-opaque so it isn't a wire outline
    ctx.beginPath();
    ctx.ellipse(0, 0, bw, bh, 0, Math.PI, 0, true);
    ctx.closePath();
    const bell = ctx.createLinearGradient(0, bh, 0, -bh * 0.2);
    bell.addColorStop(0, `hsla(${j.hue}, 55%, 96%, 1)`);
    bell.addColorStop(0.45, `hsla(${j.hue + 6}, 48%, 84%, 0.92)`);
    bell.addColorStop(1, `hsla(${j.hue + 12}, 42%, 68%, 0.55)`);
    ctx.fillStyle = bell;
    ctx.fill();
    ctx.strokeStyle = `hsla(${j.hue - 8}, 30%, 55%, 0.55)`;
    ctx.lineWidth = 0.035;
    ctx.stroke();

    // Oral arms under the bell rim
    ctx.beginPath();
    ctx.ellipse(0, -bh * 0.08, bw * 0.4, bh * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${j.hue + 10}, 50%, 85%, ${0.45 + pulse * 0.25})`;
    ctx.fill();

    // Tentacles hang downward (−y / deeper), sway with flow
    const t = cam.time ?? 0;
    const flow = flow2d.sample2D(j.x, j.y, t);
    const flowSway = clamp(flow.vx * 0.4, -0.28, 0.28);
    ctx.lineCap = "round";
    for (let i = 0; i < j.tentacles; i++) {
      const u = (i / Math.max(1, j.tentacles - 1) - 0.5) * bw * 1.3;
      const len = r * (2.2 + (i % 3) * 0.4) * (1 - pulse * 0.12);
      const sway = Math.sin(t * 1.5 + j.phase + i * 0.85) * 0.1 + flowSway;
      ctx.strokeStyle = `hsla(${j.hue}, 42%, 78%, ${0.7 - (i % 3) * 0.08})`;
      ctx.lineWidth = 0.028 + (i % 2) * 0.01;
      ctx.beginPath();
      ctx.moveTo(u * 0.4, -bh * 0.15);
      ctx.quadraticCurveTo(
        u + sway * 0.7,
        -bh * 0.35 - len * 0.35,
        u * 0.5 + sway * 1.6,
        -bh * 0.1 - len
      );
      ctx.stroke();
    }

    ctx.restore();
  }
}

/**
 * Subtle flow visualisation: short streak arrows on a coarse grid.
 */
export function drawFlowViz2d(ctx, cam, time, enabled) {
  if (!enabled) return;
  const { view, depth } = cam;
  const fade = 0.7 * (1 - smoothstep(55, 90, depth));
  if (fade < 0.04) return;

  const stepX = 3.0;
  const stepY = 2.6;
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = fade;

  for (let y = Math.floor(view.bottom / stepY) * stepY; y < view.top; y += stepY) {
    for (let x = Math.floor(view.left / stepX) * stepX; x < view.right; x += stepX) {
      const v = flow2d.sample2D(x, y, time);
      const speed = Math.hypot(v.vx, v.vy);
      if (speed < 0.02) continue;
      const len = clamp(speed * 3.4, 0.35, 1.35);
      const ux = v.vx / speed;
      const uy = v.vy / speed;
      const x1 = x + ux * len;
      const y1 = y + uy * len;
      ctx.strokeStyle = `rgba(210, 250, 240, ${0.35 + Math.min(0.4, speed * 1.2)})`;
      ctx.lineWidth = 0.055;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - ux * 0.22 + uy * 0.12, y1 - uy * 0.22 - ux * 0.12);
      ctx.lineTo(x1 - ux * 0.22 - uy * 0.12, y1 - uy * 0.22 + ux * 0.12);
      ctx.closePath();
      ctx.fillStyle = "rgba(220, 255, 245, 0.55)";
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Apply flow as a soft additive to diver velocity (2D).
 */
export function diverFlowDelta2d(x, y, depth, time, dt) {
  const flow = sampleFlow2D(x, y, time);
  const gain = diverFlowGain(depth, 0.5);
  return {
    dvx: flow.vx * gain * dt,
    dvy: flow.vy * gain * dt,
  };
}

/**
 * Focus a few jellies mid-frame beside the diver (not on HUD/control edges).
 */
export function focusJellyfish2d(jellies, diverX, diverY, rng) {
  let heroIdx = 0;
  for (let i = 0; i < jellies.length; i++) {
    const j = jellies[i];
    if (j.hero || i < 3) {
      j.hero = true;
      j._slot = heroIdx;
      const slot = heroIdx;
      // Mid-view slots: above, right, left-of-torso — keep in frame, clear of AIM/KICK
      j.x = diverX + (slot === 0 ? -0.3 : slot === 1 ? 1.9 : -1.7) + (rng() - 0.5) * 0.15;
      j.y = diverY + (slot === 0 ? 0.85 : slot === 1 ? 0.25 : -0.35) + (rng() - 0.5) * 0.1;
      if (j.y > -0.4) j.y = diverY - 0.6;
      heroIdx++;
    } else {
      j.x = diverX + ((i % 5) - 2) * 3.2 + (rng() - 0.5);
      j.y = diverY - 2.5 - (i % 3) * 1.8;
    }
  }
}
