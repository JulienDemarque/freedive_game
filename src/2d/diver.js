/**
 * Crisp vector 2D freediver — streamline + monofin, kick-math undulation.
 * Local space: +X along body (head → fin), +Y ventral for the traveling wave.
 *
 * Visual rule: one continuous dark tube, mostly straight through the torso;
 * wave amplitude grows toward the tip. No kinked waist, no tan arm stroke.
 */

import { undulationSample, UNDULATION } from "../character/kick-math.js";
import { lerp } from "../core/math.js";

/** Body length in world meters (nose → fin tip). */
export const BODY_LEN_M = 1.85;

export const STATIONS = Object.freeze({
  nose: 0.0,
  head: 0.05,
  chest: 0.12,
  waist: 0.26,
  hips: 0.36,
  hands: 0.42,
  knees: 0.55,
  ankles: 0.72,
  pocket: 0.8,
  midFin: 0.9,
  finTip: 1.0,
});

/** Smooth width envelope (meters half-width) — no step jumps that kink the silhouette. */
const WIDTH_KEYS = [
  [0.0, 0.026],
  [0.04, 0.078],
  [0.1, 0.1],
  [0.2, 0.098],
  [0.32, 0.088],
  [0.42, 0.076],
  [0.55, 0.062],
  [0.68, 0.05],
  [0.76, 0.046],
  [0.82, 0.055],
  [0.9, 0.135],
  [1.0, 0.018],
];

function widthAt(s) {
  if (s <= WIDTH_KEYS[0][0]) return WIDTH_KEYS[0][1];
  for (let i = 1; i < WIDTH_KEYS.length; i++) {
    const [s1, w1] = WIDTH_KEYS[i - 1];
    const [s2, w2] = WIDTH_KEYS[i];
    if (s <= s2) {
      const t = (s - s1) / Math.max(1e-6, s2 - s1);
      // Smoothstep so outline doesn't crease at key stations
      const u = t * t * (3 - 2 * t);
      return lerp(w1, w2, u);
    }
  }
  return WIDTH_KEYS[WIDTH_KEYS.length - 1][1];
}

/**
 * Centerline: torso lateral gain kept tiny; caudal stations carry the wave.
 */
export function buildCenterline(phase, amp, bodyLen = BODY_LEN_M) {
  const u = undulationSample(phase, amp);
  const torso = bodyLen * 0.12;
  const caudal = bodyLen * 0.48;
  const offsets = {
    [STATIONS.nose]: u.chestX * torso * 0.02,
    [STATIONS.head]: u.chestX * torso * 0.04,
    [STATIONS.chest]: u.chestX * torso * 0.2,
    [STATIONS.waist]: lerp(u.chestX, u.hipsX, 0.25) * torso * 0.45,
    [STATIONS.hips]: u.hipsX * torso * 0.85,
    [STATIONS.hands]: u.chestX * torso * 0.03,
    [STATIONS.knees]: u.hipsX * torso * 0.35 + u.legsX * caudal * 0.55,
    [STATIONS.ankles]: u.legsX * caudal * 0.85,
    [STATIONS.pocket]: (u.legsX * 0.3 + u.monofinX) * caudal,
    [STATIONS.midFin]: (u.legsX * 0.1 + u.midX) * caudal,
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

/**
 * Draw a smooth closed outline along the centerline from s0→s1.
 */
function outlineTube(ctx, cl, bodyLen, s0, s1, samples, widthScale = 1) {
  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const s = lerp(s0, s1, i / samples);
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s) * widthScale;
    if (i === 0) ctx.moveTo(p.x, p.y - w);
    else ctx.lineTo(p.x, p.y - w);
  }
  for (let i = samples; i >= 0; i--) {
    const s = lerp(s0, s1, i / samples);
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s) * widthScale;
    ctx.lineTo(p.x, p.y + w);
  }
  ctx.closePath();
}

export function drawDiver(ctx, diver) {
  const { x, y, pitch, phase, amp } = diver;
  const bodyLen = BODY_LEN_M;
  const cl = buildCenterline(phase, amp, bodyLen);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-pitch);

  // Fin blade first (under), then one continuous tube through the pocket —
  // avoids a 3-piece slab (body | pocket | blade).
  drawMonofinBlade(ctx, cl, bodyLen);

  outlineTube(ctx, cl, bodyLen, 0.0, 0.82, 56, 1);
  const suit = ctx.createLinearGradient(0, -0.14, bodyLen * 0.6, 0.14);
  suit.addColorStop(0, "#1a3c48");
  suit.addColorStop(0.45, "#0b222c");
  suit.addColorStop(1, "#143038");
  ctx.fillStyle = suit;
  ctx.fill();
  ctx.strokeStyle = "rgba(20, 36, 44, 0.45)";
  ctx.lineWidth = 0.012;
  ctx.stroke();

  // Quiet dorsal seam
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const s = lerp(0.06, 0.78, i / 24);
    const p = pointAt(cl, s, bodyLen);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "rgba(90, 160, 150, 0.14)";
  ctx.lineWidth = 0.006;
  ctx.stroke();

  drawArmRidge(ctx, cl, bodyLen);
  drawHead(ctx, cl, bodyLen);

  // Soft specular along dorsal edge
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const s = (i / 40) * 0.72;
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s);
    if (i === 0) ctx.moveTo(p.x, p.y - w * 0.72);
    else ctx.lineTo(p.x, p.y - w * 0.72);
  }
  ctx.strokeStyle = "rgba(220, 245, 240, 0.22)";
  ctx.lineWidth = 0.01;
  ctx.stroke();

  ctx.restore();
}

function drawHead(ctx, cl, bodyLen) {
  // Tube already forms the hood — only paint mask glass so the neck never kinks
  const head = pointAt(cl, STATIONS.head, bodyLen);
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.beginPath();
  ctx.ellipse(0.048, -0.006, 0.036, 0.024, -0.08, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(0.03, -0.028, 0.08, 0.02);
  glass.addColorStop(0, "rgba(180, 225, 235, 0.75)");
  glass.addColorStop(0.5, "rgba(40, 95, 115, 0.65)");
  glass.addColorStop(1, "rgba(10, 35, 50, 0.8)");
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.restore();
}

/** Suit-colored arm ridge — never a separate tan limb. */
function drawArmRidge(ctx, cl, bodyLen) {
  const shoulder = pointAt(cl, STATIONS.chest, bodyLen);
  const hand = pointAt(cl, STATIONS.hands, bodyLen);
  const sW = widthAt(STATIONS.chest);

  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y + sW * 0.4);
  ctx.quadraticCurveTo(
    (shoulder.x + hand.x) * 0.5,
    (shoulder.y + hand.y) * 0.5 + sW * 0.35,
    hand.x + 0.02,
    hand.y + 0.01
  );
  ctx.quadraticCurveTo(
    (shoulder.x + hand.x) * 0.5,
    (shoulder.y + hand.y) * 0.5 + sW * 0.55,
    shoulder.x - 0.01,
    shoulder.y + sW * 0.7
  );
  ctx.closePath();
  ctx.fillStyle = "#0f2830";
  ctx.fill();
}

/** Blade only — pocket is part of the body tube so the silhouette stays one piece. */
function drawMonofinBlade(ctx, cl, bodyLen) {
  const pocket = pointAt(cl, STATIONS.pocket, bodyLen);
  const mid = pointAt(cl, STATIONS.midFin, bodyLen);
  const tip = pointAt(cl, STATIONS.finTip, bodyLen);

  ctx.beginPath();
  ctx.moveTo(pocket.x - 0.02, pocket.y - 0.05);
  ctx.quadraticCurveTo(mid.x + 0.01, mid.y - 0.16, tip.x, tip.y);
  ctx.quadraticCurveTo(mid.x + 0.01, mid.y + 0.16, pocket.x - 0.02, pocket.y + 0.05);
  ctx.closePath();

  const blade = ctx.createLinearGradient(pocket.x, pocket.y, tip.x, tip.y);
  blade.addColorStop(0, "#245868");
  blade.addColorStop(0.4, "#1aa8b0");
  blade.addColorStop(0.75, "#6ad4c6");
  blade.addColorStop(1, "#b8fff0");
  ctx.fillStyle = blade;
  ctx.fill();
  ctx.strokeStyle = "rgba(220, 255, 245, 0.28)";
  ctx.lineWidth = 0.01;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pocket.x, pocket.y);
  ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
  ctx.strokeStyle = "rgba(8, 36, 44, 0.4)";
  ctx.lineWidth = 0.014;
  ctx.stroke();
}

export function idleAmp(time) {
  return 0.045 + Math.sin(time * 1.3) * 0.01;
}

export function frameFocus(mode = "full") {
  return mode === "close" ? 0.78 : 0.5;
}

export { UNDULATION };
