/**
 * Crisp vector 2D freediver — streamline + monofin, kick-math undulation.
 * Local space: +X along body (head → fin), +Y ventral (belly) for side-view wave.
 */

import { undulationSample, UNDULATION } from "../character/kick-math.js";
import { lerp } from "../core/math.js";

/** Body length in world meters (nose → fin tip). */
export const BODY_LEN_M = 1.85;

/**
 * Station fractions along BL (aligned with kick-math CHEST/HIPS/…).
 * tipHands ≈ mid-thigh for arms-along-torso streamline (fingertips nearly fixed).
 */
export const STATIONS = Object.freeze({
  nose: 0.0,
  head: 0.05,
  chest: 0.12,
  waist: 0.26,
  hips: 0.36,
  hands: 0.42, // fingertips along torso (fixed in swim space)
  knees: 0.55,
  ankles: 0.72,
  pocket: 0.8,
  midFin: 0.9,
  finTip: 1.0,
});

/**
 * Build centerline points in local meters for a given undulation sample.
 */
export function buildCenterline(phase, amp, bodyLen = BODY_LEN_M) {
  const u = undulationSample(phase, amp);
  // Slightly exaggerated vs 3D joint radians so the S-curve reads at phone scale
  const scale = bodyLen * 0.72;
  const offsets = {
    [STATIONS.nose]: u.chestX * scale * 0.08,
    [STATIONS.head]: u.chestX * scale * 0.18,
    [STATIONS.chest]: u.chestX * scale,
    [STATIONS.waist]: lerp(u.chestX, u.hipsX, 0.5) * scale,
    [STATIONS.hips]: u.hipsX * scale,
    // Hands counter chest so fingertips stay near-fixed
    [STATIONS.hands]: u.chestX * scale * 0.05 + u.armX * scale * 0.15,
    [STATIONS.knees]: u.legsX * scale,
    [STATIONS.ankles]: u.legsX * scale * 0.9,
    [STATIONS.pocket]: (u.legsX * 0.35 + u.monofinX) * scale,
    [STATIONS.midFin]: (u.legsX * 0.12 + u.midX) * scale,
    [STATIONS.finTip]: u.tipX * scale,
  };

  const open = u.chestOpen * bodyLen * 0.35;
  const stations = Object.values(STATIONS).sort((a, b) => a - b);

  return stations.map((s) => {
    const along = s * bodyLen;
    let lat = offsets[s] ?? 0;
    if (Math.abs(s - STATIONS.chest) < 0.08) lat += open * 0.25;
    return {
      s,
      x: along,
      y: lat,
      open: u.chestOpen,
      armX: u.armX,
      shoulderShift: u.shoulderShift,
    };
  });
}

export function lateralAt(centerline, sFrac) {
  if (!centerline.length) return 0;
  if (sFrac <= centerline[0].s) return centerline[0].y;
  for (let i = 1; i < centerline.length; i++) {
    const a = centerline[i - 1];
    const b = centerline[i];
    if (sFrac <= b.s) {
      const t = (sFrac - a.s) / Math.max(1e-6, b.s - a.s);
      return lerp(a.y, b.y, t);
    }
  }
  return centerline[centerline.length - 1].y;
}

function pointAt(centerline, sFrac, bodyLen = BODY_LEN_M) {
  return { x: sFrac * bodyLen, y: lateralAt(centerline, sFrac) };
}

function widthAt(s) {
  if (s < 0.03) return 0.035;
  if (s < 0.09) return 0.095;
  if (s < 0.2) return 0.125;
  if (s < 0.38) return 0.105;
  if (s < 0.55) return 0.075;
  if (s < 0.72) return 0.06;
  if (s < 0.8) return 0.055;
  if (s < 0.92) return 0.16;
  return 0.025;
}

/**
 * Draw the diver in world space. Camera already applied to ctx (meters → px).
 */
export function drawDiver(ctx, diver) {
  const { x, y, pitch, phase, amp } = diver;
  const bodyLen = BODY_LEN_M;
  const cl = buildCenterline(phase, amp, bodyLen);
  const sample = cl.find((p) => p.s === STATIONS.chest) || cl[0];

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-pitch);

  // Soft wake shadow — keep low so it doesn't read as a floating oval
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = "#021018";
  ctx.beginPath();
  ctx.ellipse(bodyLen * 0.5, 0.08, bodyLen * 0.32, 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawMonofin(ctx, cl, bodyLen);

  // Body silhouette through ankles
  const samples = 32;
  const bodyEnd = 0.76;
  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const s = (i / samples) * bodyEnd;
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s);
    if (i === 0) ctx.moveTo(p.x, p.y - w);
    else ctx.lineTo(p.x, p.y - w);
  }
  for (let i = samples; i >= 0; i--) {
    const s = (i / samples) * bodyEnd;
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s);
    ctx.lineTo(p.x, p.y + w);
  }
  ctx.closePath();

  const skin = ctx.createLinearGradient(0, -0.22, 0, 0.28);
  skin.addColorStop(0, "#e0ccb0");
  skin.addColorStop(0.45, "#c9a888");
  skin.addColorStop(1, "#8a6a4e");
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = "rgba(35, 24, 16, 0.6)";
  ctx.lineWidth = 0.02;
  ctx.stroke();

  // Wetsuit
  ctx.beginPath();
  const suitStart = 0.09;
  const suitEnd = 0.74;
  for (let i = 0; i <= 20; i++) {
    const s = lerp(suitStart, suitEnd, i / 20);
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s) * 0.94;
    if (i === 0) ctx.moveTo(p.x, p.y - w);
    else ctx.lineTo(p.x, p.y - w);
  }
  for (let i = 20; i >= 0; i--) {
    const s = lerp(suitStart, suitEnd, i / 20);
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s) * 0.94;
    ctx.lineTo(p.x, p.y + w);
  }
  ctx.closePath();
  const suit = ctx.createLinearGradient(0, -0.16, bodyLen * 0.55, 0.16);
  suit.addColorStop(0, "#1c4250");
  suit.addColorStop(0.45, "#0c2430");
  suit.addColorStop(1, "#163440");
  ctx.fillStyle = suit;
  ctx.fill();

  // Seam line
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const s = lerp(suitStart, suitEnd, i / 16);
    const p = pointAt(cl, s, bodyLen);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "rgba(90, 160, 150, 0.25)";
  ctx.lineWidth = 0.01;
  ctx.stroke();

  // Chest open highlight
  const chest = pointAt(cl, STATIONS.chest, bodyLen);
  const openAmt = sample?.open ?? 0;
  ctx.save();
  ctx.globalAlpha = 0.25 + Math.abs(openAmt) * 2.8;
  ctx.fillStyle = "#7ae0d0";
  ctx.beginPath();
  ctx.ellipse(chest.x, chest.y, 0.09, 0.06 + Math.abs(openAmt) * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawArmsAlongTorso(ctx, cl, bodyLen, sample);
  drawHead(ctx, cl, bodyLen);

  // Specular edge
  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const s = (i / samples) * 0.72;
    const p = pointAt(cl, s, bodyLen);
    const w = widthAt(s);
    if (i === 0) ctx.moveTo(p.x, p.y - w * 0.72);
    else ctx.lineTo(p.x, p.y - w * 0.72);
  }
  ctx.strokeStyle = "rgba(230, 250, 245, 0.32)";
  ctx.lineWidth = 0.014;
  ctx.stroke();

  ctx.restore();
}

function drawHead(ctx, cl, bodyLen) {
  const head = pointAt(cl, STATIONS.head, bodyLen);
  ctx.save();
  ctx.translate(head.x, head.y);

  // Skull
  ctx.beginPath();
  ctx.ellipse(0.015, 0, 0.1, 0.085, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#d2b892";
  ctx.fill();
  ctx.strokeStyle = "rgba(40, 28, 18, 0.45)";
  ctx.lineWidth = 0.012;
  ctx.stroke();

  // Mask skirt
  ctx.beginPath();
  ctx.ellipse(0.05, -0.01, 0.062, 0.042, -0.12, 0, Math.PI * 2);
  ctx.fillStyle = "#1a2830";
  ctx.fill();

  // Mask glass
  ctx.beginPath();
  ctx.ellipse(0.058, -0.012, 0.048, 0.032, -0.12, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(0.03, -0.04, 0.1, 0.03);
  glass.addColorStop(0, "rgba(200, 240, 250, 0.9)");
  glass.addColorStop(0.45, "rgba(50, 110, 130, 0.8)");
  glass.addColorStop(1, "rgba(15, 45, 65, 0.95)");
  ctx.fillStyle = glass;
  ctx.fill();

  // Nose pocket
  ctx.beginPath();
  ctx.moveTo(0.09, 0.01);
  ctx.quadraticCurveTo(0.12, 0.03, 0.08, 0.05);
  ctx.strokeStyle = "#152028";
  ctx.lineWidth = 0.018;
  ctx.stroke();

  ctx.restore();
}

/** Arms pressed along torso; fingertips near hips (streamline). */
function drawArmsAlongTorso(ctx, cl, bodyLen, sample) {
  const shift = (sample?.shoulderShift ?? 0) * bodyLen * 0.55;
  const armWave = (sample?.armX ?? 0) * bodyLen * 0.35;
  const shoulder = pointAt(cl, STATIONS.chest, bodyLen);
  const elbow = pointAt(cl, STATIONS.waist, bodyLen);
  const hand = pointAt(cl, STATIONS.hands, bodyLen);

  // Thick arm lozenge hugging the ventral torso (not overhead streamline)
  const sW = widthAt(STATIONS.chest);
  ctx.beginPath();
  ctx.moveTo(shoulder.x - 0.02 + shift * 0.25, shoulder.y + sW * 0.55);
  ctx.lineTo(shoulder.x + 0.04 + shift * 0.25, shoulder.y + sW * 0.05);
  ctx.quadraticCurveTo(
    elbow.x + 0.02,
    elbow.y + 0.02 + armWave * 0.3,
    hand.x + 0.04,
    hand.y - 0.01 + armWave * 0.15
  );
  ctx.quadraticCurveTo(
    elbow.x - 0.01,
    elbow.y + 0.09 + armWave * 0.35,
    shoulder.x - 0.02 + shift * 0.25,
    shoulder.y + sW * 0.55
  );
  ctx.closePath();
  ctx.fillStyle = "#c4a07a";
  ctx.fill();
  ctx.strokeStyle = "rgba(40, 28, 18, 0.45)";
  ctx.lineWidth = 0.012;
  ctx.stroke();

  // Hand / fingertip near hip — fixed anchor cue
  ctx.beginPath();
  ctx.ellipse(hand.x + 0.03, hand.y + 0.02 + armWave * 0.12, 0.05, 0.03, 0.15, 0, Math.PI * 2);
  ctx.fillStyle = "#b89068";
  ctx.fill();
}

function drawMonofin(ctx, cl, bodyLen) {
  const pocket = pointAt(cl, STATIONS.pocket, bodyLen);
  const mid = pointAt(cl, STATIONS.midFin, bodyLen);
  const tip = pointAt(cl, STATIONS.finTip, bodyLen);
  const ankle = pointAt(cl, STATIONS.ankles, bodyLen);

  // Foot pocket (plantarflexed feet into fin)
  ctx.beginPath();
  ctx.moveTo(ankle.x - 0.02, ankle.y - 0.055);
  ctx.lineTo(pocket.x + 0.03, pocket.y - 0.08);
  ctx.lineTo(pocket.x + 0.05, pocket.y + 0.08);
  ctx.lineTo(ankle.x - 0.02, ankle.y + 0.055);
  ctx.closePath();
  ctx.fillStyle = "#1a3038";
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
  ctx.lineWidth = 0.012;
  ctx.stroke();

  // Blade foil — pocket colinear with shin, tip curves
  ctx.beginPath();
  ctx.moveTo(pocket.x, pocket.y - 0.07);
  ctx.quadraticCurveTo(mid.x + 0.02, mid.y - 0.2, tip.x, tip.y);
  ctx.quadraticCurveTo(mid.x + 0.02, mid.y + 0.2, pocket.x, pocket.y + 0.07);
  ctx.closePath();

  const blade = ctx.createLinearGradient(pocket.x, pocket.y, tip.x, tip.y);
  blade.addColorStop(0, "#245868");
  blade.addColorStop(0.4, "#1aa8b0");
  blade.addColorStop(0.75, "#6ad4c6");
  blade.addColorStop(1, "#b8fff0");
  ctx.fillStyle = blade;
  ctx.fill();
  ctx.strokeStyle = "rgba(220, 255, 245, 0.4)";
  ctx.lineWidth = 0.014;
  ctx.stroke();

  // Spine
  ctx.beginPath();
  ctx.moveTo(pocket.x + 0.03, pocket.y);
  ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
  ctx.strokeStyle = "rgba(8, 36, 44, 0.5)";
  ctx.lineWidth = 0.022;
  ctx.stroke();

  // Leading-edge highlight
  ctx.beginPath();
  ctx.moveTo(pocket.x + 0.02, pocket.y - 0.05);
  ctx.quadraticCurveTo(mid.x, mid.y - 0.12, tip.x - 0.05, tip.y - 0.02);
  ctx.strokeStyle = "rgba(200, 255, 240, 0.35)";
  ctx.lineWidth = 0.01;
  ctx.stroke();
}

export function idleAmp(time) {
  return 0.05 + Math.sin(time * 1.3) * 0.012;
}

export { UNDULATION };
