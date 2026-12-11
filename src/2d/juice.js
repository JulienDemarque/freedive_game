/**
 * Restrained juice for the 2D dive (game-feel / juice-principles).
 * Kick crest only — calm freedive, not arcade spam.
 * Trauma shake follows Eiserloh: shake ∝ trauma²; decays in real time.
 */

import { clamp } from "../core/math.js";

/** @returns {{ trauma: number, reduceMotion: boolean, bubbles: {x:number,y:number,vx:number,vy:number,life:number,r:number}[] }} */
export function createJuice2d() {
  const reduceMotion =
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  return {
    trauma: 0,
    reduceMotion,
    bubbles: [],
  };
}

/** Crest pulse — small/medium tier (game-feel table). */
export function addCrestJuice(juice, thrust, diver) {
  if (juice.reduceMotion) return;
  const t = clamp(thrust, 0, 1);
  if (t < 0.05) return;
  // small–medium trauma; dolphin kick every ~0.5s so keep soft
  juice.trauma = clamp(juice.trauma + 0.12 + t * 0.08, 0, 0.55);
  // Bubble puff at fin tip region
  const tipX = diver.x + Math.cos(diver.pitch) * 1.6;
  const tipY = diver.y - Math.sin(diver.pitch) * 1.6;
  for (let i = 0; i < 5 + Math.floor(t * 4); i++) {
    if (juice.bubbles.length > 48) juice.bubbles.shift();
    juice.bubbles.push({
      x: tipX + (Math.random() - 0.5) * 0.35,
      y: tipY + (Math.random() - 0.5) * 0.25,
      vx: (Math.random() - 0.5) * 0.4,
      vy: 0.35 + Math.random() * 0.55,
      life: 0.45 + Math.random() * 0.4,
      r: 0.03 + Math.random() * 0.05,
    });
  }
}

export function updateJuice2d(juice, dt) {
  // Decay trauma in real time (game-feel gotcha: don't freeze during hit-stop)
  const decay = 1.4;
  juice.trauma = Math.max(0, juice.trauma - decay * dt);
  for (let i = juice.bubbles.length - 1; i >= 0; i--) {
    const b = juice.bubbles[i];
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 0.15 * dt;
    if (b.life <= 0) juice.bubbles.splice(i, 1);
  }
}

/**
 * Camera shake offset in world meters (visual only — never mutates sim).
 * @returns {{ ox: number, oy: number }}
 */
export function shakeOffset(juice, time) {
  if (juice.reduceMotion || juice.trauma <= 0) return { ox: 0, oy: 0 };
  const shake = juice.trauma * juice.trauma;
  const t = time * 30;
  return {
    ox: 0.09 * shake * Math.sin(t * 1.7),
    oy: 0.06 * shake * Math.sin(t * 2.3),
  };
}

/** Draw crest bubbles in world space (after diver). */
export function drawJuice2d(ctx, juice) {
  if (!juice.bubbles.length) return;
  ctx.save();
  for (const b of juice.bubbles) {
    ctx.globalAlpha = clamp(b.life * 1.4, 0, 0.55);
    ctx.strokeStyle = "rgba(200, 245, 240, 0.85)";
    ctx.lineWidth = 0.015;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
