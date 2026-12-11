/**
 * Crisp vector 2D freediver — human streamline + monofin, kick-math undulation.
 * Local space: +X along body (fingertips → fin tip), +Y ventral for the traveling wave.
 *
 * Phone-scale human read (not a tube): stacked hands + fingertips forward, skin head
 * with mask tucked between thick forward arms, wide shoulders/chest, pinched waist,
 * hips, two separate legs into the foot pocket. Skin breaks the dark suit.
 */

import { undulationSample, UNDULATION, lerp } from "../sim/index.js";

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

const SKIN = "#e8c9a4";
const SKIN_SHADOW = "#c49a72";
const SUIT_HI = "#2a6a78";
const SUIT_MID = "#0e2c38";
const SUIT_LO = "#061418";
const SUIT_ARM = "#3a7a88";
const SUIT_ARM_EDGE = "rgba(230, 250, 245, 0.55)";

/**
 * Exaggerated human width envelope for phone readability.
 * Shoulders clearly widest; waist pinched; legs taper into pocket.
 */
const WIDTH_KEYS = [
  [0.0, 0.02],
  [0.05, 0.038],
  [0.12, 0.065],
  [0.2, 0.165], // shoulders — widest human cue
  [0.26, 0.14], // chest
  [0.36, 0.05], // hard waist pinch (must read at close zoom)
  [0.45, 0.118], // hips
  [0.58, 0.082],
  [0.7, 0.052],
  [0.78, 0.06],
  [0.89, 0.15],
  [1.0, 0.02],
];

function widthAt(s) {
  if (s <= WIDTH_KEYS[0][0]) return WIDTH_KEYS[0][1];
  for (let i = 1; i < WIDTH_KEYS.length; i++) {
    const [s1, w1] = WIDTH_KEYS[i - 1];
    const [s2, w2] = WIDTH_KEYS[i];
    if (s <= s2) {
      const t = (s - s1) / Math.max(1e-6, s2 - s1);
      const u = t * t * (3 - 2 * t);
      return lerp(w1, w2, u);
    }
  }
  return WIDTH_KEYS[WIDTH_KEYS.length - 1][1];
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

function outlineBand(ctx, cl, bodyLen, s0, s1, samples, widthFn) {
  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const s = lerp(s0, s1, i / samples);
    const p = pointAt(cl, s, bodyLen);
    const w = widthFn(s);
    if (i === 0) ctx.moveTo(p.x, p.y - w);
    else ctx.lineTo(p.x, p.y - w);
  }
  for (let i = samples; i >= 0; i--) {
    const s = lerp(s0, s1, i / samples);
    const p = pointAt(cl, s, bodyLen);
    const w = widthFn(s);
    ctx.lineTo(p.x, p.y + w);
  }
  ctx.closePath();
}

function fillSuitGradient(ctx, bodyLen, x0, x1) {
  const g = ctx.createLinearGradient(bodyLen * x0, -0.2, bodyLen * x1, 0.2);
  g.addColorStop(0, SUIT_HI);
  g.addColorStop(0.45, SUIT_MID);
  g.addColorStop(1, SUIT_LO);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "rgba(6, 22, 30, 0.6)";
  ctx.lineWidth = 0.014;
  ctx.stroke();
}

export function drawDiver(ctx, diver) {
  const { x, y, pitch, phase, amp } = diver;
  const bodyLen = BODY_LEN_M;
  const cl = buildCenterline(phase, amp, bodyLen);
  const sample = cl.find((p) => p.s === STATIONS.chest) || cl[0];

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-pitch);

  drawMonofinBlade(ctx, cl, bodyLen);
  drawTorso(ctx, cl, bodyLen);
  drawTwoLegs(ctx, cl, bodyLen);
  drawFootPocket(ctx, cl, bodyLen);
  drawArmsForward(ctx, cl, bodyLen, sample);
  drawHeadAndMask(ctx, cl, bodyLen);
  drawHandsForward(ctx, cl, bodyLen);
  drawSuitPanels(ctx, cl, bodyLen);

  ctx.restore();
}

/** Torso only — neck to hips — so legs can read as separate limbs. */
function drawTorso(ctx, cl, bodyLen) {
  outlineBand(
    ctx,
    cl,
    bodyLen,
    STATIONS.shoulders - 0.02,
    STATIONS.hips + 0.02,
    36,
    (s) => widthAt(s)
  );
  fillSuitGradient(ctx, bodyLen, 0.18, 0.5);
}

/** Two distinct thigh→shin volumes that meet at the pocket (breaks the tube). */
function drawTwoLegs(ctx, cl, bodyLen) {
  for (const side of [-1, 1]) {
    ctx.beginPath();
    // Outer edge hips → ankles
    for (let i = 0; i <= 16; i++) {
      const s = lerp(STATIONS.hips, STATIONS.ankles, i / 16);
      const p = pointAt(cl, s, bodyLen);
      const half = widthAt(s);
      const outer = half * 0.98;
      const yy = p.y + side * outer;
      if (i === 0) ctx.moveTo(p.x, yy);
      else ctx.lineTo(p.x, yy);
    }
    // Into pocket outer
    const pocket = pointAt(cl, STATIONS.pocket, bodyLen);
    ctx.lineTo(pocket.x + 0.01, pocket.y + side * widthAt(STATIONS.pocket) * 0.9);
    // Inner edge back — wider cleft so two legs read at close zoom
    for (let i = 16; i >= 0; i--) {
      const s = lerp(STATIONS.hips, STATIONS.ankles, i / 16);
      const p = pointAt(cl, s, bodyLen);
      const half = widthAt(s);
      const cleft = lerp(0.028, 0.01, i / 16);
      const inner = Math.max(cleft, half * 0.05);
      const yy = p.y + side * inner;
      ctx.lineTo(p.x, yy);
    }
    ctx.closePath();
    fillSuitGradient(ctx, bodyLen, 0.45, 0.75);

    // Bright medial seam so two legs are obvious
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const s = lerp(STATIONS.hips + 0.02, STATIONS.ankles, i / 14);
      const p = pointAt(cl, s, bodyLen);
      const half = widthAt(s);
      const yy = p.y + side * Math.max(0.02, half * 0.16);
      if (i === 0) ctx.moveTo(p.x, yy);
      else ctx.lineTo(p.x, yy);
    }
    ctx.strokeStyle = "rgba(180, 240, 230, 0.55)";
    ctx.lineWidth = 0.013;
    ctx.stroke();
  }

  // Dark cleft between thighs (negative space cue)
  ctx.beginPath();
  for (let i = 0; i <= 12; i++) {
    const s = lerp(STATIONS.hips + 0.015, STATIONS.knees + 0.04, i / 12);
    const p = pointAt(cl, s, bodyLen);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "rgba(2, 10, 14, 0.55)";
  ctx.lineWidth = 0.022;
  ctx.lineCap = "round";
  ctx.stroke();
}

function drawFootPocket(ctx, cl, bodyLen) {
  const ankle = pointAt(cl, STATIONS.ankles, bodyLen);
  const pocket = pointAt(cl, STATIONS.pocket, bodyLen);
  ctx.beginPath();
  ctx.moveTo(ankle.x - 0.01, ankle.y - widthAt(STATIONS.ankles));
  ctx.lineTo(pocket.x + 0.03, pocket.y - widthAt(STATIONS.pocket) * 1.15);
  ctx.lineTo(pocket.x + 0.03, pocket.y + widthAt(STATIONS.pocket) * 1.15);
  ctx.lineTo(ankle.x - 0.01, ankle.y + widthAt(STATIONS.ankles));
  ctx.closePath();
  ctx.fillStyle = "#040c10";
  ctx.fill();
  ctx.strokeStyle = "rgba(60, 130, 140, 0.5)";
  ctx.lineWidth = 0.01;
  ctx.stroke();
}

/**
 * Thick arms past the head — lighter suit + bright edge so they don't melt into torso.
 */
function drawArmsForward(ctx, cl, bodyLen, sample) {
  const shift = (sample?.shoulderShift ?? 0) * bodyLen * 0.15;
  const armWave = (sample?.armX ?? 0) * bodyLen * 0.08;
  const shoulder = pointAt(cl, STATIONS.shoulders, bodyLen);
  const head = pointAt(cl, STATIONS.head, bodyLen);
  const hands = pointAt(cl, STATIONS.hands, bodyLen);
  const sW = widthAt(STATIONS.shoulders);

  for (const side of [-1, 1]) {
    const outerRoot = side * (sW * 0.92);
    const innerRoot = side * (sW * 0.38);
    // Leave a visible air gap beside the skull
    const headClear = widthAt(STATIONS.head) + 0.055;
    const wristHalf = 0.038;

    ctx.beginPath();
    ctx.moveTo(shoulder.x + 0.02 + shift * 0.1, shoulder.y + outerRoot);
    ctx.lineTo(shoulder.x - 0.01 + shift * 0.1, shoulder.y + innerRoot);
    // Inner edge past head toward wrists (gap from skull)
    ctx.quadraticCurveTo(
      head.x + 0.01,
      head.y + side * headClear,
      hands.x + 0.04,
      hands.y + side * wristHalf * 0.55
    );
    // Wrist tip
    ctx.lineTo(hands.x - 0.01, hands.y + side * wristHalf);
    // Outer edge back — thick sleeve
    ctx.quadraticCurveTo(
      head.x - 0.04,
      head.y + side * (headClear + 0.055),
      shoulder.x + 0.02 + shift * 0.1 + armWave * side * 0.05,
      shoulder.y + outerRoot
    );
    ctx.closePath();

    const ag = ctx.createLinearGradient(shoulder.x, shoulder.y + side * 0.1, hands.x, hands.y);
    ag.addColorStop(0, SUIT_ARM);
    ag.addColorStop(0.7, "#2a5a68");
    ag.addColorStop(1, "#1a3a48");
    ctx.fillStyle = ag;
    ctx.fill();
    ctx.strokeStyle = SUIT_ARM_EDGE;
    ctx.lineWidth = 0.014;
    ctx.stroke();
    ctx.strokeStyle = "rgba(4, 16, 22, 0.65)";
    ctx.lineWidth = 0.01;
    ctx.stroke();
  }
}

function drawHandsForward(ctx, cl, bodyLen) {
  const hands = pointAt(cl, STATIONS.hands, bodyLen);
  const tips = pointAt(cl, STATIONS.fingertips, bodyLen);

  // Large stacked hands — must read at ~phone DPR
  ctx.beginPath();
  ctx.ellipse(hands.x + 0.012, hands.y, 0.085, 0.055, 0, 0, Math.PI * 2);
  ctx.fillStyle = SKIN;
  ctx.fill();
  ctx.strokeStyle = "rgba(50, 32, 22, 0.55)";
  ctx.lineWidth = 0.012;
  ctx.stroke();

  // Slight second-hand offset
  ctx.beginPath();
  ctx.ellipse(hands.x + 0.005, hands.y + 0.012, 0.07, 0.04, 0.15, 0, Math.PI * 2);
  ctx.fillStyle = SKIN_SHADOW;
  ctx.fill();

  // Fingertips pointing forward (toward smaller x)
  ctx.beginPath();
  ctx.moveTo(tips.x - 0.02, tips.y);
  ctx.lineTo(hands.x - 0.02, hands.y - 0.048);
  ctx.lineTo(hands.x - 0.02, hands.y + 0.048);
  ctx.closePath();
  ctx.fillStyle = SKIN;
  ctx.fill();
  ctx.strokeStyle = "rgba(50, 32, 22, 0.45)";
  ctx.lineWidth = 0.008;
  ctx.stroke();

  ctx.strokeStyle = "rgba(70, 45, 30, 0.45)";
  ctx.lineWidth = 0.007;
  for (const dy of [-0.022, -0.007, 0.007, 0.022]) {
    ctx.beginPath();
    ctx.moveTo(hands.x - 0.03, hands.y + dy);
    ctx.lineTo(tips.x - 0.005, tips.y + dy * 0.3);
    ctx.stroke();
  }
}

function drawHeadAndMask(ctx, cl, bodyLen) {
  const head = pointAt(cl, STATIONS.head, bodyLen);
  ctx.save();
  ctx.translate(head.x, head.y);

  // Large skull between the sleeves
  ctx.beginPath();
  ctx.ellipse(0.008, 0, 0.095, 0.088, 0, 0, Math.PI * 2);
  ctx.fillStyle = SKIN;
  ctx.fill();
  ctx.strokeStyle = "rgba(50, 32, 22, 0.5)";
  ctx.lineWidth = 0.013;
  ctx.stroke();

  // Suit hood fringe at the nape
  ctx.beginPath();
  ctx.ellipse(-0.028, 0.012, 0.068, 0.062, 0.25, Math.PI * 0.65, Math.PI * 1.95);
  ctx.strokeStyle = SUIT_MID;
  ctx.lineWidth = 0.032;
  ctx.lineCap = "round";
  ctx.stroke();

  // Mask frame — high contrast
  ctx.beginPath();
  ctx.ellipse(0.045, -0.012, 0.062, 0.048, -0.12, 0, Math.PI * 2);
  ctx.fillStyle = "#0a1218";
  ctx.fill();
  ctx.strokeStyle = "rgba(200, 230, 220, 0.35)";
  ctx.lineWidth = 0.008;
  ctx.stroke();

  // Dual lens
  ctx.beginPath();
  ctx.ellipse(0.042, -0.022, 0.032, 0.024, -0.12, 0, Math.PI * 2);
  ctx.ellipse(0.058, 0.004, 0.03, 0.022, -0.12, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(0.02, -0.04, 0.085, 0.03);
  glass.addColorStop(0, "rgba(230, 250, 255, 0.98)");
  glass.addColorStop(0.35, "rgba(70, 150, 170, 0.85)");
  glass.addColorStop(1, "rgba(8, 35, 50, 0.95)");
  ctx.fillStyle = glass;
  ctx.fill();

  // Nose pocket
  ctx.beginPath();
  ctx.moveTo(0.09, 0.012);
  ctx.quadraticCurveTo(0.115, 0.03, 0.082, 0.05);
  ctx.strokeStyle = "#060c10";
  ctx.lineWidth = 0.016;
  ctx.stroke();

  // Strap
  ctx.beginPath();
  ctx.moveTo(0.01, -0.055);
  ctx.quadraticCurveTo(-0.05, -0.02, -0.02, 0.05);
  ctx.strokeStyle = "rgba(20, 30, 36, 0.7)";
  ctx.lineWidth = 0.012;
  ctx.stroke();

  ctx.restore();
}

function drawSuitPanels(ctx, cl, bodyLen) {
  ctx.beginPath();
  for (let i = 0; i <= 18; i++) {
    const s = lerp(STATIONS.chest, STATIONS.hips + 0.04, i / 18);
    const p = pointAt(cl, s, bodyLen);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "rgba(160, 230, 215, 0.4)";
  ctx.lineWidth = 0.01;
  ctx.stroke();

  const chest = pointAt(cl, STATIONS.chest, bodyLen);
  const waist = pointAt(cl, STATIONS.waist, bodyLen);
  ctx.beginPath();
  ctx.moveTo(chest.x - 0.015, chest.y - widthAt(STATIONS.chest) * 0.58);
  ctx.lineTo(waist.x, waist.y - widthAt(STATIONS.waist) * 0.7);
  ctx.strokeStyle = "rgba(200, 240, 230, 0.28)";
  ctx.lineWidth = 0.008;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(chest.x - 0.015, chest.y + widthAt(STATIONS.chest) * 0.58);
  ctx.lineTo(waist.x, waist.y + widthAt(STATIONS.waist) * 0.7);
  ctx.stroke();

  const hip = pointAt(cl, STATIONS.hips, bodyLen);
  ctx.beginPath();
  ctx.ellipse(hip.x, hip.y, 0.045, widthAt(STATIONS.hips) * 0.58, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(120, 190, 180, 0.32)";
  ctx.lineWidth = 0.008;
  ctx.stroke();
}

function drawMonofinBlade(ctx, cl, bodyLen) {
  const pocket = pointAt(cl, STATIONS.pocket, bodyLen);
  const mid = pointAt(cl, STATIONS.midFin, bodyLen);
  const tip = pointAt(cl, STATIONS.finTip, bodyLen);
  const ankle = pointAt(cl, STATIONS.ankles, bodyLen);

  ctx.beginPath();
  ctx.moveTo(pocket.x - 0.015, pocket.y - 0.058);
  ctx.quadraticCurveTo(mid.x + 0.01, mid.y - 0.175, tip.x, tip.y);
  ctx.quadraticCurveTo(mid.x + 0.01, mid.y + 0.175, pocket.x - 0.015, pocket.y + 0.058);
  ctx.closePath();

  const blade = ctx.createLinearGradient(pocket.x, pocket.y, tip.x, tip.y);
  blade.addColorStop(0, "#245868");
  blade.addColorStop(0.4, "#1aa8b0");
  blade.addColorStop(0.75, "#6ad4c6");
  blade.addColorStop(1, "#b8fff0");
  ctx.fillStyle = blade;
  ctx.fill();
  ctx.strokeStyle = "rgba(220, 255, 245, 0.35)";
  ctx.lineWidth = 0.011;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(ankle.x + 0.015, ankle.y);
  ctx.lineTo(pocket.x, pocket.y);
  ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
  ctx.strokeStyle = "rgba(8, 36, 44, 0.5)";
  ctx.lineWidth = 0.018;
  ctx.stroke();
}

export function idleAmp(time) {
  return 0.045 + Math.sin(time * 1.3) * 0.01;
}

export function frameFocus(mode = "full") {
  return mode === "close" ? 0.68 : 0.5;
}

export { UNDULATION };
