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
 * @param {() => number} rng
 * @param {number} [count]
 */
export function createJellyfish2d(rng, count = 8) {
  const jellies = [];
  for (let i = 0; i < count; i++) {
    const band = i % 4;
    const y =
      band === 0
        ? -(2 + rng() * 8)
        : band === 1
          ? -(12 + rng() * 16)
          : band === 2
            ? -(30 + rng() * 28)
            : -(65 + rng() * 40);
    jellies.push({
      x: (rng() - 0.5) * 48,
      y,
      // Readable on phone: ~0.55–1.0 m bell
      r: 0.55 + rng() * 0.45,
      phase: rng() * Math.PI * 2,
      pulseHz: 0.55 + rng() * 0.35,
      hue: 168 + rng() * 40,
      tentacles: 5 + Math.floor(rng() * 3),
      driftBias: 0.03 + rng() * 0.04,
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
    // Rise + weak vertical flow (particles should still read as marine snow)
    p.y += (p.vy * 0.35 + flow.vy * 0.55) * dt * layerMul;
    if (p.y > 1.2) {
      p.y = -148 - rng() * 8;
      p.x = diverX + (rng() - 0.5) * 52;
    }
    // Soft wrap horizontally around diver
    if (p.x < diverX - 36) p.x += 72;
    if (p.x > diverX + 36) p.x -= 72;
  }
}

/**
 * Advect jellyfish: flow + asymmetric pulse jet along +y / slightly up-current.
 */
export function advectJellyfish2d(jellies, dt, time, diverX, diverY, rng) {
  for (const j of jellies) {
    const flow = flow2d.sample2D(j.x, j.y, time);
    const pulse = jellyPulse(time, j.phase, j.pulseHz);
    // Weak counter-current bias (Rhizostoma-style) so blooms stay readable
    const speed = Math.hypot(flow.vx, flow.vy) + 1e-6;
    const ux = flow.vx / speed;
    const uy = flow.vy / speed;
    const swim = pulse * j.driftBias;
    j.x += (flow.vx - ux * swim * 0.35) * dt;
    j.y += (flow.vy + swim * 0.85 - uy * swim * 0.15) * dt;
    j.scale = 1 + pulse * 0.12;

    // Keep a few near the diver for readability; respawn distant ones
    if (Math.abs(j.x - diverX) > 28 || Math.abs(j.y - diverY) > 22) {
      if (rng() < 0.02) {
        j.x = diverX + (rng() - 0.5) * 14;
        j.y = diverY + (rng() - 0.5) * 10 - 2;
        if (j.y > -0.4) j.y = -1.5 - rng() * 4;
      }
    }
    if (j.y > 0.2) j.y = -2 - rng() * 3;
  }
}

/** Asymmetric pulse envelope — fast contract, slow reopen. Duty ~35%. */
export function jellyPulse(time, phase, hz) {
  const cycle = ((time * hz + phase / (Math.PI * 2)) % 1 + 1) % 1;
  if (cycle < 0.32) {
    // thrust
    return Math.sin((cycle / 0.32) * Math.PI);
  }
  return 0.08 * Math.sin(((cycle - 0.32) / 0.68) * Math.PI);
}

/**
 * Draw procedural jellyfish sprites (translucent bell + trailing tentacles).
 */
export function drawJellyfish2d(ctx, jellies, cam) {
  const { view, depth } = cam;
  const visibility = 1 - smoothstep(70, 100, depth);
  if (visibility < 0.04) return;

  for (const j of jellies) {
    if (j.y > view.top + 2 || j.y < view.bottom - 2) continue;
    if (j.x < view.left - 2 || j.x > view.right + 2) continue;

    const pulse = jellyPulse(cam.time ?? 0, j.phase, j.pulseHz);
    const scale = j.scale ?? 1 + pulse * 0.1;
    const r = j.r * scale;
    const alpha = visibility * (0.72 + pulse * 0.2);

    ctx.save();
    ctx.translate(j.x, j.y);
    ctx.globalAlpha = alpha;

    // Soft glow disc
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.85);
    glow.addColorStop(0, `hsla(${j.hue}, 60%, 82%, 0.55)`);
    glow.addColorStop(0.5, `hsla(${j.hue}, 48%, 68%, 0.22)`);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.85, 0, Math.PI * 2);
    ctx.fill();

    // Bell (half-dome) — brighter so it reads against cyan column
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (1.05 - pulse * 0.08), r * (0.72 + pulse * 0.1), 0, Math.PI, 0, true);
    ctx.closePath();
    const bell = ctx.createLinearGradient(0, -r, 0, r * 0.4);
    bell.addColorStop(0, `hsla(${j.hue}, 55%, 88%, 0.85)`);
    bell.addColorStop(0.55, `hsla(${j.hue + 8}, 45%, 70%, 0.45)`);
    bell.addColorStop(1, `hsla(${j.hue + 12}, 40%, 55%, 0.18)`);
    ctx.fillStyle = bell;
    ctx.fill();
    ctx.strokeStyle = `hsla(${j.hue}, 45%, 78%, 0.55)`;
    ctx.lineWidth = 0.035;
    ctx.stroke();

    // Tentacles
    ctx.lineCap = "round";
    ctx.strokeStyle = `hsla(${j.hue}, 40%, 72%, 0.55)`;
    ctx.lineWidth = 0.04;
    const t = cam.time ?? 0;
    for (let i = 0; i < j.tentacles; i++) {
      const u = (i / (j.tentacles - 1) - 0.5) * r * 1.4;
      const len = r * (1.4 + (i % 3) * 0.25) * (1 - pulse * 0.15);
      ctx.beginPath();
      ctx.moveTo(u * 0.55, r * 0.15);
      const sway = Math.sin(t * 1.4 + j.phase + i * 0.7) * 0.18;
      ctx.quadraticCurveTo(u + sway, r * 0.55 + pulse * 0.1, u * 0.7 + sway * 1.4, len);
      ctx.stroke();
    }

    ctx.restore();
  }
}

/**
 * Subtle flow visualisation: short streak arrows on a coarse grid.
 * Kept thin/bright so they don't read as kelp shafts.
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
      // tiny arrow head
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
 * Returns { dvx, dvy } to add after physics integrate, or fold into step.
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
 * Focus a few jellies near the diver for e2e / title frames.
 */
export function focusJellyfish2d(jellies, diverX, diverY, rng) {
  for (let i = 0; i < jellies.length; i++) {
    const j = jellies[i];
    // Keep most jellies in-frame for readable flow storytelling
    if (i > 5) continue;
    j.x = diverX + ((i % 5) - 2) * 2.4 + (rng() - 0.5) * 0.35;
    j.y = diverY + 1.1 - (i % 4) * 1.65 + (rng() - 0.5) * 0.25;
    if (j.y > -0.5) j.y = diverY - 1.4 - (i % 3) * 0.6;
  }
}
