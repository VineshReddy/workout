import React, { useEffect, useRef } from 'react';
import { ExerciseDefinition } from '../types';

export interface BreathingState {
  phase: 'exertion' | 'return';
  /** 0..1 progress within the current breathing phase */
  phaseProgress: number;
  /** 0..1 rep contraction intensity */
  effort: number;
}

interface ExerciseCanvasProps {
  exercise: ExerciseDefinition;
  isPlaying: boolean;
  speed: number;
  onPhaseUpdate?: (state: BreathingState) => void;
}

interface Vec2 {
  x: number;
  y: number;
}

const W = 560;
const H = 350;
const FLOOR_Y = 312;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Analytic 2-bone inverse kinematics solver so hands/feet stay locked onto handles & pads.
 */
function solveIK(
  ax: number,
  ay: number,
  tx: number,
  ty: number,
  len1: number,
  len2: number,
  bendSign: 1 | -1
): Vec2 {
  const dx = tx - ax;
  const dy = ty - ay;
  const rawDist = Math.hypot(dx, dy);
  const maxDist = Math.max(1, len1 + len2 - 0.5);
  const minDist = Math.abs(len1 - len2) + 0.5;
  const d = Math.max(minDist, Math.min(maxDist, rawDist));

  const a = (len1 * len1 - len2 * len2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, len1 * len1 - a * a));

  const ux = rawDist > 0.0001 ? dx / rawDist : 1;
  const uy = rawDist > 0.0001 ? dy / rawDist : 0;

  const midX = ax + a * ux;
  const midY = ay + a * uy;

  return {
    x: midX + bendSign * h * -uy,
    y: midY + bendSign * h * ux,
  };
}

function computeCycleState(cycleT: number, exertionRatio: number): {
  p: number;
  glow: number;
  phase: 'exertion' | 'return';
  stage: 'DRIVE' | 'SQUEEZE' | 'RETURN';
  phaseProgress: number;
} {
  const holdEnd = Math.min(0.56, exertionRatio + 0.09);
  const returnEnd = 0.94;

  if (cycleT < exertionRatio) {
    const u = cycleT / exertionRatio;
    const p = easeInOutCubic(u);
    return {
      p,
      glow: 0.25 + 0.75 * p,
      phase: 'exertion',
      stage: 'DRIVE',
      phaseProgress: cycleT / holdEnd,
    };
  }
  if (cycleT < holdEnd) {
    return {
      p: 1,
      glow: 1,
      phase: 'exertion',
      stage: 'SQUEEZE',
      phaseProgress: cycleT / holdEnd,
    };
  }
  if (cycleT < returnEnd) {
    const u = (cycleT - holdEnd) / (returnEnd - holdEnd);
    const p = 1 - easeInOutCubic(u);
    return {
      p,
      glow: 0.14 + 0.52 * p,
      phase: 'return',
      stage: 'RETURN',
      phaseProgress: (cycleT - holdEnd) / (1 - holdEnd),
    };
  }
  return {
    p: 0,
    glow: 0.12,
    phase: 'return',
    stage: 'RETURN',
    phaseProgress: (cycleT - holdEnd) / (1 - holdEnd),
  };
}

// ---------- Low-level Studio & Anatomical Primitives ----------

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStudioBackdrop(ctx: CanvasRenderingContext2D, glow: number) {
  // Deep athletic studio gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f1016');
  bg.addColorStop(0.75, '#09090d');
  bg.addColorStop(1, '#060608');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Overhead studio radial spotlight
  const spot = ctx.createRadialGradient(W * 0.5, 65, 20, W * 0.5, 165, 290);
  spot.addColorStop(0, `rgba(6, 182, 212, ${0.06 + glow * 0.04})`);
  spot.addColorStop(0.6, 'rgba(24, 24, 27, 0.15)');
  spot.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, W, FLOOR_Y);

  // Subtle architectural grid
  ctx.strokeStyle = 'rgba(63, 63, 70, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 28; x < W; x += 40) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FLOOR_Y);
  }
  for (let y = 32; y < FLOOR_Y; y += 40) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();

  // Floor reflection ellipse
  const floorGlow = ctx.createRadialGradient(
    W * 0.5,
    FLOOR_Y + 4,
    10,
    W * 0.5,
    FLOOR_Y + 4,
    240
  );
  floorGlow.addColorStop(0, 'rgba(6, 182, 212, 0.12)');
  floorGlow.addColorStop(1, 'rgba(6, 182, 212, 0)');
  ctx.fillStyle = floorGlow;
  ctx.beginPath();
  ctx.ellipse(W * 0.5, FLOOR_Y + 4, 230, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gym floor horizon
  const floorLine = ctx.createLinearGradient(20, 0, W - 20, 0);
  floorLine.addColorStop(0, 'rgba(63, 63, 70, 0)');
  floorLine.addColorStop(0.15, '#3f3f46');
  floorLine.addColorStop(0.5, '#52525b');
  floorLine.addColorStop(0.85, '#3f3f46');
  floorLine.addColorStop(1, 'rgba(63, 63, 70, 0)');
  ctx.strokeStyle = floorLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(20, FLOOR_Y);
  ctx.lineTo(W - 20, FLOOR_Y);
  ctx.stroke();
}

/** Metallic structural gym frame beam with highlight edge */
function drawSteelBeam(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  width = 8
) {
  ctx.save();
  ctx.lineCap = 'round';
  // Shadow/outline
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = width + 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Brushed gunmetal core
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Specular metallic highlight
  ctx.strokeStyle = 'rgba(161, 161, 170, 0.35)';
  ctx.lineWidth = Math.max(1.5, width * 0.25);
  ctx.beginPath();
  ctx.moveTo(a.x - 1, a.y - 1);
  ctx.lineTo(b.x - 1, b.y - 1);
  ctx.stroke();
  ctx.restore();
}

/** Rubber foot cap on floor */
function drawFloorFoot(ctx: CanvasRenderingContext2D, x: number, width = 22) {
  ctx.fillStyle = '#27272a';
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, x - width / 2, FLOOR_Y - 6, width, 6, 3);
  ctx.fill();
  ctx.stroke();
}

/** Realistic stitched leather gym pad */
function drawCushionPad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angle = 0
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, '#323238');
  grad.addColorStop(0.5, '#222227');
  grad.addColorStop(1, '#16161a');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 7);
  ctx.fill();
  ctx.stroke();

  // Subtle top leather highlight
  ctx.strokeStyle = 'rgba(228, 228, 231, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 6, -h / 2 + 2.5);
  ctx.lineTo(w / 2 - 6, -h / 2 + 2.5);
  ctx.stroke();
  ctx.restore();
}

/** Realistic Nautilus/Matrix weight stack with chrome rods & glowing pin */
function drawWeightStack(
  ctx: CanvasRenderingContext2D,
  x: number,
  bottomY: number,
  width: number,
  height: number,
  liftProgress: number,
  accent = '#06b6d4'
) {
  // Shroud backing
  ctx.fillStyle = 'rgba(24, 24, 27, 0.85)';
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, x - 9, bottomY - height - 30, width + 18, height + 30, 8);
  ctx.fill();
  ctx.stroke();

  // Chrome guide rods
  ctx.strokeStyle = '#71717a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + width * 0.22, bottomY - height - 24);
  ctx.lineTo(x + width * 0.22, bottomY - 4);
  ctx.moveTo(x + width * 0.78, bottomY - height - 24);
  ctx.lineTo(x + width * 0.78, bottomY - 4);
  ctx.stroke();

  // Weight plates
  const plateCount = 9;
  const plateH = 8;
  const gap = 2.5;
  const liftedCount = 5;
  const liftOffset = liftProgress * 38;

  for (let i = 0; i < plateCount; i++) {
    const isLifted = i >= plateCount - liftedCount;
    const py = bottomY - 6 - (i + 1) * (plateH + gap) - (isLifted ? liftOffset : 0);

    const pGrad = ctx.createLinearGradient(x, py, x + width, py);
    pGrad.addColorStop(0, isLifted ? '#27272a' : '#18181b');
    pGrad.addColorStop(0.5, isLifted ? '#3a3a42' : '#222227');
    pGrad.addColorStop(1, isLifted ? '#232328' : '#161619');

    ctx.fillStyle = pGrad;
    ctx.strokeStyle = isLifted ? '#52525b' : '#27272a';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, x, py, width, plateH, 2.5);
    ctx.fill();
    ctx.stroke();

    // Glowing pin on bottom lifted plate
    if (i === plateCount - liftedCount) {
      ctx.save();
      ctx.fillStyle = accent;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(x + width * 0.5, py + plateH / 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Selector rod rising with top plate
  const topPlateY =
    bottomY - 6 - plateCount * (plateH + gap) - liftOffset;
  ctx.strokeStyle = '#a1a1aa';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x + width * 0.5, topPlateY);
  ctx.lineTo(x + width * 0.5, bottomY - height - 26);
  ctx.stroke();
}

/** Rotating spoked pulley wheel */
function drawSpinningPulley(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r = 9,
  spinAngle = 0
) {
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = '#18181b';
  ctx.strokeStyle = '#71717a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating spokes
  ctx.rotate(spinAngle);
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -(r - 2), Math.sin(a) * -(r - 2));
    ctx.lineTo(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2));
    ctx.stroke();
  }

  // Cyan axle hub
  ctx.fillStyle = '#06b6d4';
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Tensioned steel cable */
function drawCable(ctx: CanvasRenderingContext2D, points: Vec2[], glow = 0) {
  ctx.save();
  ctx.strokeStyle = glow > 0.45 ? '#22d3ee' : '#a1a1aa';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  if (glow > 0.45) {
    ctx.shadowColor = 'rgba(6, 182, 212, 0.55)';
    ctx.shadowBlur = 7;
  }
  ctx.beginPath();
  points.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();
  ctx.restore();
}

/** Dotted range-of-motion trajectory path + animated direction chevron */
function drawMotionGuide(
  ctx: CanvasRenderingContext2D,
  start: Vec2,
  end: Vec2,
  phase: 'exertion' | 'return',
  p: number
) {
  ctx.save();
  ctx.strokeStyle =
    phase === 'exertion'
      ? 'rgba(6, 182, 212, 0.35)'
      : 'rgba(16, 185, 129, 0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Endpoint markers
  ctx.fillStyle = 'rgba(113, 113, 122, 0.5)';
  ctx.beginPath();
  ctx.arc(start.x, start.y, 3, 0, Math.PI * 2);
  ctx.arc(end.x, end.y, 3, 0, Math.PI * 2);
  ctx.fill();

  // Animated directional chevron traveling slightly ahead along motion vector
  const dir = phase === 'exertion' ? 1 : -1;
  const arrowT = Math.max(0.15, Math.min(0.85, p + dir * 0.14));
  const ax = lerp(start.x, end.x, arrowT);
  const ay = lerp(start.y, end.y, arrowT);
  const angle = Math.atan2(end.y - start.y, end.x - start.x) + (dir < 0 ? Math.PI : 0);

  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.strokeStyle = phase === 'exertion' ? '#22d3ee' : '#34d399';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, -5);
  ctx.lineTo(3, 0);
  ctx.lineTo(-5, 5);
  ctx.stroke();
  ctx.restore();
}

/** Tapered anatomical limb segment (broader at proximal muscle belly, narrower at distal joint) */
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  rStart: number,
  rEnd: number,
  depth: 'front' | 'back' = 'front'
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;

  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);

  // Subtle muscle contour bulge at 35% along segment
  const midX = len * 0.36;
  const bulge = Math.max(rStart, rEnd) * 1.14;

  const fillGrad = ctx.createLinearGradient(0, -bulge, 0, bulge);
  if (depth === 'front') {
    fillGrad.addColorStop(0, '#f4f4f5');
    fillGrad.addColorStop(0.55, '#d4d4d8');
    fillGrad.addColorStop(1, '#a1a1aa');
  } else {
    fillGrad.addColorStop(0, '#71717a');
    fillGrad.addColorStop(1, '#3f3f46');
  }

  ctx.fillStyle = fillGrad;
  ctx.strokeStyle = depth === 'front' ? '#52525b' : '#27272a';
  ctx.lineWidth = 1.2;

  ctx.beginPath();
  ctx.arc(0, 0, rStart, Math.PI * 0.5, Math.PI * 1.5);
  ctx.quadraticCurveTo(midX, -bulge, len, -rEnd);
  ctx.arc(len, 0, rEnd, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.quadraticCurveTo(midX, bulge, 0, rStart);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Sculpted athletic side-profile torso */
function drawSideTorso(
  ctx: CanvasRenderingContext2D,
  hip: Vec2,
  shoulder: Vec2,
  facing: 1 | -1
) {
  const dx = shoulder.x - hip.x;
  const dy = shoulder.y - hip.y;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(hip.x, hip.y);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(0, -16, 0, 16);
  grad.addColorStop(0, '#e4e4e7');
  grad.addColorStop(0.55, '#c4c4cc');
  grad.addColorStop(1, '#8b8b96');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.3;

  // Front chest contour faces `facing` side (normal = -facing in rotated frame where +x is up)
  const chestDir = facing === 1 ? 1 : -1;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  // Spine side
  ctx.quadraticCurveTo(len * 0.5, -13 * chestDir, len, -12 * chestDir);
  // Shoulder cap
  ctx.arc(len, 0, 12, -Math.PI * 0.5 * chestDir, Math.PI * 0.5 * chestDir, chestDir < 0);
  // Chest / ribcage contour
  ctx.quadraticCurveTo(len * 0.65, 16 * chestDir, len * 0.2, 11 * chestDir);
  ctx.lineTo(0, 10 * chestDir);
  ctx.arc(0, 0, 10, Math.PI * 0.5 * chestDir, -Math.PI * 0.5 * chestDir, chestDir < 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle athletic tank-top accent band
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(len * 0.12, -8);
  ctx.lineTo(len * 0.12, 8);
  ctx.stroke();
  ctx.restore();
}

/** Sculpted athletic front-facing V-taper torso */
function drawFrontTorso(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  shoulderY: number,
  hipY: number,
  shoulderHalfW = 30,
  waistHalfW = 19
) {
  const grad = ctx.createLinearGradient(
    centerX - shoulderHalfW,
    shoulderY,
    centerX + shoulderHalfW,
    hipY
  );
  grad.addColorStop(0, '#d4d4d8');
  grad.addColorStop(0.5, '#f4f4f5');
  grad.addColorStop(1, '#a1a1aa');

  ctx.save();
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.4;

  ctx.beginPath();
  ctx.moveTo(centerX - shoulderHalfW, shoulderY + 4);
  ctx.quadraticCurveTo(centerX, shoulderY - 8, centerX + shoulderHalfW, shoulderY + 4);
  ctx.quadraticCurveTo(centerX + shoulderHalfW - 2, (shoulderY + hipY) * 0.55, centerX + waistHalfW, hipY);
  ctx.quadraticCurveTo(centerX, hipY + 7, centerX - waistHalfW, hipY);
  ctx.quadraticCurveTo(centerX - shoulderHalfW + 2, (shoulderY + hipY) * 0.55, centerX - shoulderHalfW, shoulderY + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle sternum centerline
  ctx.strokeStyle = 'rgba(82, 82, 91, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(centerX, shoulderY + 8);
  ctx.lineTo(centerX, hipY - 8);
  ctx.stroke();
  ctx.restore();
}

/** Sculpted athletic head + neck */
function drawAthleticHead(
  ctx: CanvasRenderingContext2D,
  neckBase: Vec2,
  headCenter: Vec2,
  r = 14
) {
  // Neck
  drawTaperedLimb(ctx, neckBase, headCenter, 6, 5.5, 'front');

  const grad = ctx.createRadialGradient(
    headCenter.x - 4,
    headCenter.y - 4,
    2,
    headCenter.x,
    headCenter.y,
    r + 2
  );
  grad.addColorStop(0, '#fafafa');
  grad.addColorStop(0.7, '#d4d4d8');
  grad.addColorStop(1, '#9ca3af');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(headCenter.x, headCenter.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** Athletic sneaker */
function drawShoe(
  ctx: CanvasRenderingContext2D,
  ankle: Vec2,
  dir: 1 | -1,
  angle = 0
) {
  ctx.save();
  ctx.translate(ankle.x, ankle.y);
  ctx.rotate(angle);
  ctx.fillStyle = '#27272a';
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-6 * dir, -3);
  ctx.lineTo(15 * dir, 1);
  ctx.quadraticCurveTo(19 * dir, 5, 16 * dir, 7);
  ctx.lineTo(-8 * dir, 7);
  ctx.quadraticCurveTo(-10 * dir, 3, -6 * dir, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Striated glowing target muscle overlay */
function drawMuscleEnergy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  intensity: number,
  tier: 'primary' | 'secondary' = 'primary',
  angle = 0
) {
  if (intensity <= 0.05) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const rgb = tier === 'primary' ? '16, 185, 129' : '6, 182, 212';
  const maxR = Math.max(rx, ry);

  // Outer energy bloom
  const bloom = ctx.createRadialGradient(0, 0, 1, 0, 0, maxR * 1.9);
  bloom.addColorStop(0, `rgba(${rgb}, ${Math.min(0.95, 0.35 + intensity * 0.6)})`);
  bloom.addColorStop(0.45, `rgba(${rgb}, ${intensity * 0.42})`);
  bloom.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.8, ry * 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Contoured muscle core
  ctx.fillStyle = `rgba(${rgb}, ${0.28 + intensity * 0.58})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.82, ry * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle fiber striations when contracting
  if (intensity > 0.35) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.35})`;
    ctx.lineWidth = 1;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-rx * 0.55, i * ry * 0.28);
      ctx.quadraticCurveTo(0, i * ry * 0.28 - 1.5, rx * 0.55, i * ry * 0.28);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawJointCap(ctx: CanvasRenderingContext2D, pt: Vec2, r = 4.2) {
  ctx.fillStyle = '#18181b';
  ctx.strokeStyle = '#a1a1aa';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawGripHandle(ctx: CanvasRenderingContext2D, x: number, y: number, glow = 0) {
  ctx.save();
  ctx.fillStyle = glow > 0.45 ? '#22d3ee' : '#94a3b8';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.5;
  if (glow > 0.45) {
    ctx.shadowColor = '#06b6d4';
    ctx.shadowBlur = 10;
  }
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawStudioHUD(
  ctx: CanvasRenderingContext2D,
  exercise: ExerciseDefinition,
  p: number,
  stage: 'DRIVE' | 'SQUEEZE' | 'RETURN'
) {
  // Top-left dynamic equipment brand pill
  const label = (exercise.brand || 'CUSTOM EXERCISE').toUpperCase().slice(0, 22);
  ctx.font = '700 10px Inter, system-ui, sans-serif';
  const pillW = Math.min(185, Math.max(120, ctx.measureText(label).width + 36));

  ctx.fillStyle = 'rgba(24, 24, 27, 0.85)';
  ctx.strokeStyle = '#27272a';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 14, 14, pillW, 24, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle =
    exercise.brand === 'Nautilus Instinct'
      ? '#10b981'
      : exercise.brand === 'Matrix Functional Trainer'
        ? '#06b6d4'
        : '#34d399';
  ctx.beginPath();
  ctx.arc(26, 26, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d4d4d8';
  ctx.fillText(label, 35, 29.5);

  // Top-right live tension meter + stage pill
  ctx.fillStyle = 'rgba(24, 24, 27, 0.85)';
  ctx.strokeStyle = '#27272a';
  drawRoundedRect(ctx, W - 160, 14, 146, 32, 7);
  ctx.fill();
  ctx.stroke();

  const stageColor =
    stage === 'SQUEEZE'
      ? '#34d399'
      : stage === 'DRIVE'
        ? '#22d3ee'
        : '#a1a1aa';
  ctx.fillStyle = stageColor;
  ctx.font = '700 9.5px Inter, system-ui, sans-serif';
  ctx.fillText(stage, W - 150, 27);

  ctx.fillStyle = '#71717a';
  ctx.font = '600 9.5px Inter, system-ui, sans-serif';
  ctx.fillText(`${Math.round(p * 100)}%`, W - 44, 27);

  // Mini tension progress track
  ctx.fillStyle = '#27272a';
  drawRoundedRect(ctx, W - 150, 33, 126, 5, 2.5);
  ctx.fill();

  const fillGrad = ctx.createLinearGradient(W - 150, 0, W - 24, 0);
  fillGrad.addColorStop(0, '#06b6d4');
  fillGrad.addColorStop(1, '#10b981');
  ctx.fillStyle = fillGrad;
  drawRoundedRect(ctx, W - 150, 33, Math.max(6, 126 * p), 5, 2.5);
  ctx.fill();

  // Bottom-left subtle muscle legend
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(22, H - 14, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 10px Inter, system-ui, sans-serif';
  ctx.fillText('Primary', 30, H - 10.5);

  ctx.fillStyle = '#06b6d4';
  ctx.beginPath();
  ctx.arc(82, H - 14, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText('Secondary', 90, H - 10.5);
}

function drawDumbbell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle = 0,
  glow = 0,
  scale = 1
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Knurled chrome handle
  ctx.fillStyle = '#a1a1aa';
  drawRoundedRect(ctx, -12, -2.5, 24, 5, 2);
  ctx.fill();

  // Rubber round dumbbell heads
  ctx.fillStyle = '#18181b';
  ctx.strokeStyle = glow > 0.45 ? '#22d3ee' : '#52525b';
  ctx.lineWidth = 1.6;
  if (glow > 0.45) {
    ctx.shadowColor = 'rgba(6, 182, 212, 0.5)';
    ctx.shadowBlur = 7;
  }
  drawRoundedRect(ctx, -18, -10, 8, 20, 3);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, 10, -10, 8, 20, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ---------- 36 Equipment-Specific Upright Exercise Scenes ----------

function resolveSceneKey(exercise: ExerciseDefinition): string {
  if (exercise.animationPreset) return exercise.animationPreset;
  const known = new Set([
    'seated-chest-press',
    'seated-shoulder-press',
    'pec-fly',
    'cable-lateral-raise',
    'lat-pulldown',
    'cable-row',
    'rear-delt-fly',
    'cable-bicep-curl',
    'rope-tricep-pushdown',
    'leg-press',
    'calf-raise',
    'leg-extension',
    'seated-leg-curl',
    'lower-back-extension',
    'incline-db-press',
    'seated-db-shoulder-press',
    'db-lateral-raise',
    'band-lateral-raise',
    'pull-ups',
    'power-tower-chest-dips',
    'one-arm-db-row',
    'trx-inverted-row',
    'cable-face-pull',
    'db-bicep-curl',
    'overhead-cable-tricep-ext',
    'db-overhead-tricep-ext',
    'db-goblet-squat',
    'supported-sissy-squat',
    'db-rdl',
    'cable-glute-kickback',
    'standing-db-calf-raise',
    'incline-treadmill-walk',
    'climbmill-intervals',
    'battle-rope-waves',
    'nexersys-boxing',
    'spin-bike-ride',
  ]);
  if (known.has(exercise.id)) return exercise.id;
  if (exercise.category === 'Push') return 'seated-chest-press';
  if (exercise.category === 'Pull') return 'cable-row';
  return 'leg-press';
}

function renderExerciseScene(
  ctx: CanvasRenderingContext2D,
  exercise: ExerciseDefinition,
  p: number,
  glow: number,
  phase: 'exertion' | 'return',
  stage: 'DRIVE' | 'SQUEEZE' | 'RETURN'
) {
  drawStudioBackdrop(ctx, glow);
  const spin = p * Math.PI * 3.2;

  switch (resolveSceneKey(exercise)) {
    // 1. SEATED CHEST PRESS (Nautilus Multi-Press)
    case 'seated-chest-press': {
      drawWeightStack(ctx, 76, FLOOR_Y, 50, 174, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 168, y: FLOOR_Y - 4 }, { x: 168, y: 86 }, 9);
      drawSteelBeam(ctx, { x: 168, y: 86 }, { x: 280, y: 86 }, 8);
      drawSteelBeam(ctx, { x: 168, y: 232 }, { x: 286, y: 232 }, 8);
      drawSteelBeam(ctx, { x: 244, y: 232 }, { x: 244, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 168);
      drawFloorFoot(ctx, 244);

      drawCushionPad(ctx, 240, 222, 66, 16);
      drawCushionPad(ctx, 198, 166, 16, 94, -0.06);

      const pivot: Vec2 = { x: 244, y: 94 };
      const handStart: Vec2 = { x: 256, y: 162 };
      const handEnd: Vec2 = { x: 356, y: 162 };
      const hand: Vec2 = { x: lerp(handStart.x, handEnd.x, p), y: 162 };

      drawCable(ctx, [{ x: 101, y: 112 }, { x: 168, y: 88 }, pivot], glow);
      drawSteelBeam(ctx, pivot, { x: hand.x - 8, y: hand.y }, 7);
      drawSpinningPulley(ctx, pivot.x, pivot.y, 9, spin);

      drawMotionGuide(ctx, { x: handStart.x, y: 186 }, { x: handEnd.x, y: 186 }, phase, p);

      const hip: Vec2 = { x: 226, y: 210 };
      const shoulder: Vec2 = { x: 218, y: 138 };
      const knee: Vec2 = { x: 298, y: 218 };
      const ankle: Vec2 = { x: 302, y: FLOOR_Y - 8 };

      // Back limb for depth
      drawTaperedLimb(ctx, { x: hip.x + 4, y: hip.y + 2 }, { x: knee.x + 5, y: knee.y + 2 }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x + 5, y: knee.y + 2 }, { x: ankle.x + 5, y: ankle.y }, 8, 5, 'back');

      // Front leg
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, 1);

      // Torso & head
      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 222, y: 100 }, 14.5);

      // Active Muscles: Pecs (primary) + Front Delt & Tricep (secondary)
      drawMuscleEnergy(ctx, 236, 152, 18, 13, glow, 'primary', -0.15);
      drawMuscleEnergy(ctx, 224, 136, 12, 11, glow * 0.8, 'secondary');

      // Press arm IK
      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 52, 50, 1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawMuscleEnergy(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2 + 5,
        13,
        8,
        glow * 0.72,
        'secondary',
        Math.atan2(elbow.y - shoulder.y, elbow.x - shoulder.x)
      );
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 2. SEATED SHOULDER PRESS (Nautilus Multi-Press)
    case 'seated-shoulder-press': {
      drawWeightStack(ctx, 76, FLOOR_Y, 50, 174, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 168, y: FLOOR_Y - 4 }, { x: 168, y: 74 }, 9);
      drawSteelBeam(ctx, { x: 168, y: 74 }, { x: 256, y: 74 }, 8);
      drawSteelBeam(ctx, { x: 168, y: 236 }, { x: 288, y: 236 }, 8);
      drawSteelBeam(ctx, { x: 244, y: 236 }, { x: 244, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 168);
      drawFloorFoot(ctx, 244);

      drawCushionPad(ctx, 240, 226, 66, 16);
      drawCushionPad(ctx, 202, 174, 16, 92);

      const pivot: Vec2 = { x: 184, y: 132 };
      const handStart: Vec2 = { x: 248, y: 140 };
      const handEnd: Vec2 = { x: 236, y: 60 };
      const hand: Vec2 = {
        x: lerp(handStart.x, handEnd.x, p),
        y: lerp(handStart.y, handEnd.y, p),
      };

      drawCable(ctx, [{ x: 101, y: 112 }, { x: 168, y: 76 }, pivot], glow);
      drawSteelBeam(ctx, pivot, hand, 7);
      drawSpinningPulley(ctx, pivot.x, pivot.y, 9, spin);

      drawMotionGuide(ctx, { x: 274, y: handStart.y }, { x: 262, y: handEnd.y }, phase, p);

      const hip: Vec2 = { x: 228, y: 214 };
      const shoulder: Vec2 = { x: 224, y: 144 };
      const knee: Vec2 = { x: 298, y: 222 };
      const ankle: Vec2 = { x: 302, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, { x: hip.x + 4, y: hip.y + 2 }, { x: knee.x + 5, y: knee.y + 2 }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x + 5, y: knee.y + 2 }, { x: ankle.x + 5, y: ankle.y }, 8, 5, 'back');
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 226, y: 106 }, 14.5);

      // Deltoids (primary)
      drawMuscleEnergy(ctx, shoulder.x + 3, shoulder.y - 3, 16, 14, glow, 'primary');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 46, 44, 1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawMuscleEnergy(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2,
        12,
        8,
        glow * 0.72,
        'secondary',
        Math.atan2(elbow.y - shoulder.y, elbow.x - shoulder.x)
      );
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 3. PEC FLY (Nautilus Pec Fly — front sculpted view)
    case 'pec-fly': {
      const cx = W * 0.5;
      drawWeightStack(ctx, cx - 28, FLOOR_Y, 56, 174, p, '#10b981');

      // Overhead Nautilus bridge & side uprights
      drawSteelBeam(ctx, { x: cx - 122, y: 84 }, { x: cx + 122, y: 84 }, 8);
      drawSteelBeam(ctx, { x: cx - 102, y: 84 }, { x: cx - 102, y: FLOOR_Y - 4 }, 8);
      drawSteelBeam(ctx, { x: cx + 102, y: 84 }, { x: cx + 102, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, cx - 102);
      drawFloorFoot(ctx, cx + 102);

      drawCushionPad(ctx, cx, 168, 42, 86);
      drawCushionPad(ctx, cx, 232, 74, 16);

      // Seated legs
      drawTaperedLimb(ctx, { x: cx - 18, y: 224 }, { x: cx - 36, y: 248 }, 12, 9, 'front');
      drawTaperedLimb(ctx, { x: cx - 36, y: 248 }, { x: cx - 34, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawTaperedLimb(ctx, { x: cx + 18, y: 224 }, { x: cx + 36, y: 248 }, 12, 9, 'front');
      drawTaperedLimb(ctx, { x: cx + 36, y: 248 }, { x: cx + 34, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawShoe(ctx, { x: cx - 34, y: FLOOR_Y - 8 }, -1);
      drawShoe(ctx, { x: cx + 34, y: FLOOR_Y - 8 }, 1);

      drawFrontTorso(ctx, cx, 134, 224, 33, 21);
      drawAthleticHead(ctx, { x: cx, y: 132 }, { x: cx, y: 100 }, 15);

      // Bilateral Pec Energy Glow
      drawMuscleEnergy(ctx, cx - 17, 156, 17, 12, glow, 'primary', 0.15);
      drawMuscleEnergy(ctx, cx + 17, 156, 17, 12, glow, 'primary', -0.15);

      // Sweeping fly arms
      const spreadX = lerp(114, 22, p);
      const handY = lerp(162, 172, p);
      const lHand: Vec2 = { x: cx - spreadX, y: handY };
      const rHand: Vec2 = { x: cx + spreadX, y: handY };

      drawMotionGuide(ctx, { x: cx - 110, y: 196 }, { x: cx - 26, y: 196 }, phase, p);
      drawMotionGuide(ctx, { x: cx + 110, y: 196 }, { x: cx + 26, y: 196 }, phase, p);

      // Pivoting machine fly arms
      drawSteelBeam(ctx, { x: cx - 102, y: 84 }, { x: lHand.x, y: 84 }, 6);
      drawSteelBeam(ctx, { x: lHand.x, y: 84 }, { x: lHand.x, y: lHand.y + 14 }, 6);
      drawSteelBeam(ctx, { x: cx + 102, y: 84 }, { x: rHand.x, y: 84 }, 6);
      drawSteelBeam(ctx, { x: rHand.x, y: 84 }, { x: rHand.x, y: rHand.y + 14 }, 6);
      drawSpinningPulley(ctx, cx - 102, 84, 8, spin);
      drawSpinningPulley(ctx, cx + 102, 84, 8, -spin);

      const lShoulder: Vec2 = { x: cx - 32, y: 142 };
      const rShoulder: Vec2 = { x: cx + 32, y: 142 };
      const lElbow: Vec2 = { x: lerp(cx - 76, cx - 48, p), y: 168 };
      const rElbow: Vec2 = { x: lerp(cx + 76, cx + 48, p), y: 168 };

      drawTaperedLimb(ctx, lShoulder, lElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, lElbow, lHand, 7.5, 5.5, 'front');
      drawTaperedLimb(ctx, rShoulder, rElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, rElbow, rHand, 7.5, 5.5, 'front');

      drawMuscleEnergy(ctx, lShoulder.x, lShoulder.y, 11, 10, glow * 0.65, 'secondary');
      drawMuscleEnergy(ctx, rShoulder.x, rShoulder.y, 11, 10, glow * 0.65, 'secondary');
      drawGripHandle(ctx, lHand.x, lHand.y, glow);
      drawGripHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 4. STANDING CABLE LATERAL RAISE (Matrix Functional Trainer - D-handle)
    case 'cable-lateral-raise': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 136, 26);

      // Adjustable pulley carriage at low notch
      const lowPulley: Vec2 = { x: 144, y: 274 };
      drawSpinningPulley(ctx, 136, 62, 7, spin);
      drawSpinningPulley(ctx, lowPulley.x, lowPulley.y, 9, spin);

      // Standing athletic figure facing front
      const cx = 294;
      drawTaperedLimb(ctx, { x: cx - 14, y: 204 }, { x: cx - 22, y: 258 }, 12, 8.5, 'front');
      drawTaperedLimb(ctx, { x: cx - 22, y: 258 }, { x: cx - 24, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawTaperedLimb(ctx, { x: cx + 14, y: 204 }, { x: cx + 22, y: 258 }, 12, 8.5, 'front');
      drawTaperedLimb(ctx, { x: cx + 22, y: 258 }, { x: cx + 24, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawShoe(ctx, { x: cx - 24, y: FLOOR_Y - 8 }, -1);
      drawShoe(ctx, { x: cx + 24, y: FLOOR_Y - 8 }, 1);

      drawFrontTorso(ctx, cx, 120, 206, 30, 19);
      drawAthleticHead(ctx, { x: cx, y: 118 }, { x: cx, y: 86 }, 14.5);

      // Stabilizing left arm on hip
      drawTaperedLimb(ctx, { x: cx - 28, y: 128 }, { x: cx - 46, y: 170 }, 9, 7, 'back');
      drawTaperedLimb(ctx, { x: cx - 46, y: 170 }, { x: cx - 22, y: 196 }, 7, 5, 'back');

      // Working right arm abducting cleanly out to shoulder height
      const rShoulder: Vec2 = { x: cx + 29, y: 128 };
      const startAngle = Math.PI * 0.56;
      const endAngle = -0.02;
      const armAngle = lerp(startAngle, endAngle, p);
      const rElbow: Vec2 = {
        x: rShoulder.x + Math.cos(armAngle) * 48,
        y: rShoulder.y + Math.sin(armAngle) * 48,
      };
      const rHand: Vec2 = {
        x: rShoulder.x + Math.cos(armAngle - 0.06) * 92,
        y: rShoulder.y + Math.sin(armAngle - 0.06) * 92,
      };

      const guideStart: Vec2 = {
        x: rShoulder.x + Math.cos(startAngle) * 96,
        y: rShoulder.y + Math.sin(startAngle) * 96,
      };
      const guideEnd: Vec2 = {
        x: rShoulder.x + Math.cos(endAngle) * 96,
        y: rShoulder.y + Math.sin(endAngle) * 96,
      };
      drawMotionGuide(ctx, guideStart, guideEnd, phase, p);

      drawCable(ctx, [{ x: 86, y: 116 }, { x: 136, y: 62 }, lowPulley, rHand], glow);

      // Glowing Lateral Deltoid (primary) + Upper Trap (secondary)
      drawMuscleEnergy(ctx, rShoulder.x + 5, rShoulder.y - 2, 16, 14, glow, 'primary');
      drawMuscleEnergy(ctx, rShoulder.x - 10, rShoulder.y - 12, 12, 7, glow * 0.55, 'secondary', -0.3);

      drawTaperedLimb(ctx, rShoulder, rElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, rElbow, rHand, 7.5, 5.5, 'front');
      drawJointCap(ctx, rShoulder, 4.5);
      drawJointCap(ctx, rElbow, 4);
      drawGripHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 5. LAT PULLDOWN (Matrix Functional Trainer - overhead pulley)
    case 'lat-pulldown': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 136, y: 42 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 320, y: 48 }, 8);
      drawFloorFoot(ctx, 136, 26);

      const cx = 304;
      const topPulley: Vec2 = { x: cx, y: 56 };
      drawSpinningPulley(ctx, 136, 52, 8, spin);
      drawSpinningPulley(ctx, topPulley.x, topPulley.y, 9, spin);

      // Seated bench + leg hold
      drawSteelBeam(ctx, { x: cx, y: 238 }, { x: cx, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, cx, 36);
      drawCushionPad(ctx, cx, 230, 70, 16);

      // Seated athlete legs
      drawTaperedLimb(ctx, { x: cx - 16, y: 224 }, { x: cx - 34, y: 250 }, 12, 9, 'front');
      drawTaperedLimb(ctx, { x: cx - 34, y: 250 }, { x: cx - 32, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawTaperedLimb(ctx, { x: cx + 16, y: 224 }, { x: cx + 34, y: 250 }, 12, 9, 'front');
      drawTaperedLimb(ctx, { x: cx + 34, y: 250 }, { x: cx + 32, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawShoe(ctx, { x: cx - 32, y: FLOOR_Y - 8 }, -1);
      drawShoe(ctx, { x: cx + 32, y: FLOOR_Y - 8 }, 1);

      drawFrontTorso(ctx, cx, 138, 224, 33, 20);
      drawAthleticHead(ctx, { x: cx, y: 136 }, { x: cx, y: 104 }, 14.5);

      // Bilateral Lat Energy Glow
      drawMuscleEnergy(ctx, cx - 25, 174, 14, 24, glow, 'primary', 0.18);
      drawMuscleEnergy(ctx, cx + 25, 174, 14, 24, glow, 'primary', -0.18);

      const barStartY = 76;
      const barEndY = 148;
      const barY = lerp(barStartY, barEndY, p);

      drawMotionGuide(ctx, { x: cx + 82, y: barStartY + 6 }, { x: cx + 82, y: barEndY + 6 }, phase, p);
      drawCable(ctx, [{ x: 86, y: 114 }, { x: 136, y: 52 }, topPulley, { x: cx, y: barY }], glow);

      // Wide ergonomic lat bar
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 72, barY + 8);
      ctx.lineTo(cx - 46, barY);
      ctx.lineTo(cx + 46, barY);
      ctx.lineTo(cx + 72, barY + 8);
      ctx.stroke();

      const lHand: Vec2 = { x: cx - 60, y: barY + 5 };
      const rHand: Vec2 = { x: cx + 60, y: barY + 5 };
      const lShoulder: Vec2 = { x: cx - 31, y: 144 };
      const rShoulder: Vec2 = { x: cx + 31, y: 144 };

      const lElbow = solveIK(lShoulder.x, lShoulder.y, lHand.x, lHand.y, 46, 44, -1);
      const rElbow = solveIK(rShoulder.x, rShoulder.y, rHand.x, rHand.y, 46, 44, 1);

      drawTaperedLimb(ctx, lShoulder, lElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, lElbow, lHand, 7.5, 5.5, 'front');
      drawTaperedLimb(ctx, rShoulder, rElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, rElbow, rHand, 7.5, 5.5, 'front');

      drawMuscleEnergy(
        ctx,
        (lShoulder.x + lElbow.x) / 2,
        (lShoulder.y + lElbow.y) / 2,
        10,
        8,
        glow * 0.65,
        'secondary'
      );
      drawMuscleEnergy(
        ctx,
        (rShoulder.x + rElbow.x) / 2,
        (rShoulder.y + rElbow.y) / 2,
        10,
        8,
        glow * 0.65,
        'secondary'
      );
      drawGripHandle(ctx, lHand.x, lHand.y, glow);
      drawGripHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 6. SEATED / STANDING CABLE ROW (Matrix Functional Trainer - V-bar/D-handles)
    case 'cable-row': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 136, 26);

      const midPulley: Vec2 = { x: 144, y: 176 };
      drawSpinningPulley(ctx, 136, 60, 7, spin);
      drawSpinningPulley(ctx, midPulley.x, midPulley.y, 9, spin);

      // Upright bench
      drawSteelBeam(ctx, { x: 374, y: 236 }, { x: 374, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 374, 34);
      drawCushionPad(ctx, 374, 228, 66, 16);

      const hip: Vec2 = { x: 374, y: 214 };
      const shoulder: Vec2 = { x: 374 + lerp(-4, 5, p), y: 142 };
      const knee: Vec2 = { x: 304, y: 224 };
      const ankle: Vec2 = { x: 294, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, { x: hip.x - 4, y: hip.y + 2 }, { x: knee.x - 5, y: knee.y + 2 }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x - 5, y: knee.y + 2 }, { x: ankle.x - 5, y: ankle.y }, 8, 5, 'back');
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x - 2, y: shoulder.y - 36 }, 14.5);

      // Mid-back & Lats (primary) + Rear Delt (secondary)
      drawMuscleEnergy(ctx, shoulder.x + 10, shoulder.y + 22, 15, 22, glow, 'primary');
      drawMuscleEnergy(ctx, shoulder.x + 10, shoulder.y + 4, 12, 11, glow * 0.72, 'secondary');

      const handStart: Vec2 = { x: 274, y: 176 };
      const handEnd: Vec2 = { x: 356, y: 176 };
      const hand: Vec2 = { x: lerp(handStart.x, handEnd.x, p), y: 176 };

      drawMotionGuide(ctx, { x: handStart.x, y: 198 }, { x: handEnd.x, y: 198 }, phase, p);
      drawCable(ctx, [{ x: 86, y: 114 }, { x: 136, y: 60 }, midPulley, hand], glow);

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 52, 50, -1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawMuscleEnergy(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2,
        11,
        8,
        glow * 0.65,
        'secondary'
      );
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 7. REAR DELT FLY (Nautilus Rear Delt)
    case 'rear-delt-fly': {
      drawWeightStack(ctx, 74, FLOOR_Y, 50, 174, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 168, y: 80 }, { x: 168, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 168, y: 80 }, { x: 320, y: 80 }, 8);
      drawSteelBeam(ctx, { x: 310, y: 236 }, { x: 310, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 168);
      drawFloorFoot(ctx, 310);

      drawCushionPad(ctx, 258, 170, 16, 78); // Chest pad
      drawCushionPad(ctx, 310, 228, 64, 16); // Seat

      const pivot: Vec2 = { x: 256, y: 88 };
      drawCable(ctx, [{ x: 99, y: 110 }, { x: 168, y: 82 }, pivot], glow);
      drawSpinningPulley(ctx, pivot.x, pivot.y, 9, spin);

      const hip: Vec2 = { x: 308, y: 216 };
      const shoulder: Vec2 = { x: 292, y: 146 };
      const knee: Vec2 = { x: 246, y: 228 };
      const ankle: Vec2 = { x: 244, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, { x: hip.x - 4, y: hip.y + 2 }, { x: knee.x - 5, y: knee.y + 2 }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x - 5, y: knee.y + 2 }, { x: ankle.x - 5, y: ankle.y }, 8, 5, 'back');
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: 286, y: 108 }, 14.5);

      const handStart: Vec2 = { x: 198, y: 150 };
      const handEnd: Vec2 = { x: 360, y: 156 };
      const hand: Vec2 = {
        x: lerp(handStart.x, handEnd.x, p),
        y: lerp(handStart.y, handEnd.y, p),
      };

      drawMotionGuide(ctx, { x: handStart.x, y: 176 }, { x: handEnd.x, y: 176 }, phase, p);

      // Sweeping overhead handle arm
      drawSteelBeam(ctx, pivot, { x: hand.x, y: 88 }, 6);
      drawSteelBeam(ctx, { x: hand.x, y: 88 }, { x: hand.x, y: hand.y + 12 }, 6);

      // Rear Delt (primary) & Rhomboids (secondary)
      drawMuscleEnergy(ctx, shoulder.x + 9, shoulder.y + 2, 16, 13, glow, 'primary');
      drawMuscleEnergy(ctx, shoulder.x + 14, shoulder.y + 18, 13, 12, glow * 0.75, 'secondary');

      const elbow: Vec2 = { x: lerp(244, 334, p), y: lerp(152, 160, p) };
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 8. CABLE BICEP CURL (Matrix Functional Trainer - curl bar / D-handles)
    case 'cable-bicep-curl': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 136, 26);

      const lowPulley: Vec2 = { x: 144, y: 278 };
      drawSpinningPulley(ctx, 136, 60, 7, spin);
      drawSpinningPulley(ctx, lowPulley.x, lowPulley.y, 9, spin);

      // Standing upright facing left
      const hip: Vec2 = { x: 344, y: 204 };
      const shoulder: Vec2 = { x: 346, y: 124 };
      const knee: Vec2 = { x: 340, y: 258 };
      const ankle: Vec2 = { x: 346, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, { x: hip.x + 5, y: hip.y }, { x: knee.x + 6, y: knee.y }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x + 6, y: knee.y }, { x: ankle.x + 6, y: ankle.y }, 8, 5, 'back');
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: 344, y: 88 }, 14.5);

      // Upper arm pinned by ribs; forearm curls cleanly
      const elbow: Vec2 = { x: 336, y: 174 };
      const startA = Math.PI * 0.62;
      const endA = -Math.PI * 0.68;
      const curlAngle = lerp(startA, endA, p);
      const forearmLen = 48;
      const hand: Vec2 = {
        x: elbow.x + Math.cos(curlAngle) * forearmLen,
        y: elbow.y + Math.sin(curlAngle) * forearmLen,
      };

      drawMotionGuide(
        ctx,
        { x: elbow.x + Math.cos(startA) * 56, y: elbow.y + Math.sin(startA) * 56 },
        { x: elbow.x + Math.cos(endA) * 56, y: elbow.y + Math.sin(endA) * 56 },
        phase,
        p
      );

      drawCable(ctx, [{ x: 86, y: 114 }, { x: 136, y: 60 }, lowPulley, hand], glow);

      // Glowing Bicep (primary) + Forearm (secondary)
      drawMuscleEnergy(ctx, 333, 150, 13, 18, glow, 'primary');
      drawMuscleEnergy(
        ctx,
        (elbow.x + hand.x) / 2,
        (elbow.y + hand.y) / 2,
        11,
        8,
        glow * 0.6,
        'secondary',
        curlAngle
      );

      drawTaperedLimb(ctx, shoulder, elbow, 10.5, 8, 'front');
      drawTaperedLimb(ctx, elbow, hand, 8, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 9. ROPE TRICEP PUSHDOWN (Matrix Functional Trainer - rope)
    case 'rope-tricep-pushdown': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 136, y: 42 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 232, y: 48 }, 8);
      drawFloorFoot(ctx, 136, 26);

      const highPulley: Vec2 = { x: 224, y: 56 };
      drawSpinningPulley(ctx, 136, 52, 8, spin);
      drawSpinningPulley(ctx, highPulley.x, highPulley.y, 9, spin);

      // Standing upright facing left
      const hip: Vec2 = { x: 312, y: 204 };
      const shoulder: Vec2 = { x: 308, y: 124 };
      const knee: Vec2 = { x: 308, y: 258 };
      const ankle: Vec2 = { x: 312, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, { x: hip.x + 5, y: hip.y }, { x: knee.x + 6, y: knee.y }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x + 6, y: knee.y }, { x: ankle.x + 6, y: ankle.y }, 8, 5, 'back');
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: 304, y: 88 }, 14.5);

      // Elbows locked at ribs; forearm drives rope downward
      const elbow: Vec2 = { x: 296, y: 174 };
      const startA = -Math.PI * 0.72;
      const endA = Math.PI * 0.48;
      const angle = lerp(startA, endA, p);
      const hand: Vec2 = {
        x: elbow.x + Math.cos(angle) * 48,
        y: elbow.y + Math.sin(angle) * 48,
      };

      drawMotionGuide(
        ctx,
        { x: elbow.x + Math.cos(startA) * 58, y: elbow.y + Math.sin(startA) * 58 },
        { x: elbow.x + Math.cos(endA) * 58, y: elbow.y + Math.sin(endA) * 58 },
        phase,
        p
      );

      const ropeKnot: Vec2 = { x: hand.x - 4, y: hand.y - 18 };
      drawCable(ctx, [{ x: 86, y: 112 }, { x: 136, y: 52 }, highPulley, ropeKnot], glow);

      // Braided black/white tricep rope attachment with rubber end cap
      ctx.strokeStyle = '#e4e4e7';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ropeKnot.x, ropeKnot.y);
      ctx.lineTo(hand.x, hand.y + 6);
      ctx.stroke();

      // Triceps Energy Glow (posterior upper arm)
      drawMuscleEnergy(ctx, 308, 152, 13, 19, glow, 'primary');

      drawTaperedLimb(ctx, shoulder, elbow, 10.5, 8, 'front');
      drawTaperedLimb(ctx, elbow, hand, 8, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 10. LEG PRESS (Nautilus Leg Press)
    case 'leg-press': {
      drawWeightStack(ctx, 442, FLOOR_Y, 50, 174, p, '#10b981');

      // Heavy sled track & supports
      drawSteelBeam(ctx, { x: 96, y: 274 }, { x: 422, y: 274 }, 9);
      drawSteelBeam(ctx, { x: 130, y: 274 }, { x: 130, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 396, y: 274 }, { x: 396, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 130, 28);
      drawFloorFoot(ctx, 396, 28);

      const plateStartX = 310;
      const plateEndX = 382;
      const plateX = lerp(plateStartX, plateEndX, p);

      drawMotionGuide(ctx, { x: plateStartX, y: 146 }, { x: plateEndX, y: 146 }, phase, p);

      // Footplate sled
      drawSteelBeam(ctx, { x: plateX, y: 162 }, { x: plateX, y: 266 }, 9);
      drawSteelBeam(ctx, { x: plateX, y: 256 }, { x: plateX, y: 274 }, 8);
      drawCable(
        ctx,
        [{ x: plateX, y: 264 }, { x: 422, y: 264 }, { x: 467, y: 112 }],
        glow
      );
      drawSpinningPulley(ctx, 420, 264, 8, spin);

      // Seat + supportive angled backrest
      drawCushionPad(ctx, 182, 250, 72, 16);
      drawCushionPad(ctx, 140, 198, 17, 94, -0.24);

      const hip: Vec2 = { x: 182, y: 236 };
      const shoulder: Vec2 = { x: 154, y: 168 };
      const foot: Vec2 = { x: plateX - 10, y: 214 };

      const knee = solveIK(hip.x, hip.y, foot.x, foot.y, 86, 80, -1);

      // Back leg for depth
      drawTaperedLimb(ctx, { x: hip.x + 4, y: hip.y - 3 }, { x: knee.x + 5, y: knee.y - 4 }, 13, 9, 'back');
      drawTaperedLimb(ctx, { x: knee.x + 5, y: knee.y - 4 }, { x: foot.x + 2, y: foot.y - 4 }, 9, 6, 'back');

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 146, y: 132 }, 14.5);

      // Gripping side handles
      drawTaperedLimb(ctx, shoulder, { x: 174, y: 216 }, 9, 7, 'front');
      drawTaperedLimb(ctx, { x: 174, y: 216 }, { x: 200, y: 242 }, 7, 5, 'front');

      // Quads (primary) + Glutes (secondary)
      const thighAngle = Math.atan2(knee.y - hip.y, knee.x - hip.x);
      drawMuscleEnergy(
        ctx,
        (hip.x + knee.x) / 2,
        (hip.y + knee.y) / 2 - 7,
        28,
        14,
        glow,
        'primary',
        thighAngle
      );
      drawMuscleEnergy(ctx, hip.x - 9, hip.y + 3, 16, 13, glow * 0.78, 'secondary');

      drawTaperedLimb(ctx, hip, knee, 14.5, 10, 'front');
      drawTaperedLimb(ctx, knee, foot, 10, 6.5, 'front');
      drawShoe(ctx, foot, 1, -Math.PI * 0.5);
      drawJointCap(ctx, hip, 4.5);
      drawJointCap(ctx, knee, 5);
      break;
    }

    // 11. CALF RAISE (Nautilus Leg Press / Calf Raise)
    case 'calf-raise': {
      drawWeightStack(ctx, 442, FLOOR_Y, 50, 174, p, '#10b981');

      drawSteelBeam(ctx, { x: 96, y: 274 }, { x: 422, y: 274 }, 9);
      drawSteelBeam(ctx, { x: 130, y: 274 }, { x: 130, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 396, y: 274 }, { x: 396, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 130, 28);
      drawFloorFoot(ctx, 396, 28);

      const plateStartX = 352;
      const plateEndX = 382;
      const plateX = lerp(plateStartX, plateEndX, p);

      drawMotionGuide(ctx, { x: plateStartX, y: 152 }, { x: plateEndX, y: 152 }, phase, p);

      drawSteelBeam(ctx, { x: plateX, y: 168 }, { x: plateX, y: 266 }, 9);
      drawCable(
        ctx,
        [{ x: plateX, y: 264 }, { x: 422, y: 264 }, { x: 467, y: 112 }],
        glow
      );
      drawSpinningPulley(ctx, 420, 264, 8, spin);

      drawCushionPad(ctx, 182, 250, 72, 16);
      drawCushionPad(ctx, 140, 198, 17, 94, -0.24);

      const hip: Vec2 = { x: 182, y: 236 };
      const shoulder: Vec2 = { x: 154, y: 168 };
      const knee: Vec2 = { x: 264, y: 226 };
      const ankle: Vec2 = { x: 338, y: 232 };

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 146, y: 132 }, 14.5);
      drawTaperedLimb(ctx, shoulder, { x: 180, y: 230 }, 9, 6.5, 'front');

      // Glowing Calf (Gastrocnemius & Soleus — primary)
      drawMuscleEnergy(
        ctx,
        (knee.x + ankle.x) / 2 - 4,
        (knee.y + ankle.y) / 2 + 10,
        26,
        12,
        glow,
        'primary',
        0.08
      );

      drawTaperedLimb(ctx, hip, knee, 14, 10, 'front');
      drawTaperedLimb(ctx, knee, ankle, 11, 6.5, 'front');
      // Plantar-flexing foot against bottom edge of footplate
      const ankleFlexAngle = lerp(-Math.PI * 0.56, -Math.PI * 0.22, p);
      drawShoe(ctx, { x: ankle.x + 4, y: ankle.y }, 1, ankleFlexAngle);
      drawJointCap(ctx, knee, 4.5);
      drawJointCap(ctx, ankle, 4.5);
      break;
    }

    // 12. LEG EXTENSION (Nautilus Leg Extension)
    case 'leg-extension': {
      drawWeightStack(ctx, 84, FLOOR_Y, 50, 174, p, '#06b6d4');

      drawSteelBeam(ctx, { x: 184, y: 224 }, { x: 298, y: 224 }, 9);
      drawSteelBeam(ctx, { x: 218, y: 224 }, { x: 218, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 292, y: 224 }, { x: 292, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 218, 26);
      drawFloorFoot(ctx, 292, 26);

      drawCushionPad(ctx, 240, 214, 74, 16);
      drawCushionPad(ctx, 194, 162, 16, 88, -0.14);

      const hip: Vec2 = { x: 222, y: 202 };
      const shoulder: Vec2 = { x: 208, y: 134 };
      const knee: Vec2 = { x: 292, y: 208 };

      const startA = Math.PI * 0.54;
      const endA = 0.04;
      const legAngle = lerp(startA, endA, p);
      const shinLen = 78;
      const ankle: Vec2 = {
        x: knee.x + Math.cos(legAngle) * shinLen,
        y: knee.y + Math.sin(legAngle) * shinLen,
      };

      drawMotionGuide(
        ctx,
        { x: knee.x + Math.cos(startA) * 90, y: knee.y + Math.sin(startA) * 90 },
        { x: knee.x + Math.cos(endA) * 90, y: knee.y + Math.sin(endA) * 90 },
        phase,
        p
      );

      // Pivoting shin lever arm
      drawCable(ctx, [{ x: 109, y: 112 }, { x: 184, y: 224 }, knee], glow);
      drawSteelBeam(ctx, knee, { x: ankle.x + 6, y: ankle.y }, 6.5);
      drawSpinningPulley(ctx, knee.x, knee.y, 9, spin);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 204, y: 98 }, 14.5);
      drawTaperedLimb(ctx, shoulder, { x: 230, y: 196 }, 9, 6.5, 'front');

      // Glowing Quadriceps (primary)
      drawMuscleEnergy(ctx, 256, 196, 28, 13, glow, 'primary', 0.06);

      drawTaperedLimb(ctx, hip, knee, 14, 10, 'front');
      drawTaperedLimb(ctx, knee, ankle, 10, 6.5, 'front');
      drawShoe(ctx, ankle, 1, legAngle - Math.PI * 0.45);
      drawJointCap(ctx, knee, 5);
      // Cushioned shin roller pad
      drawGripHandle(
        ctx,
        ankle.x + Math.sin(legAngle) * 10,
        ankle.y - Math.cos(legAngle) * 10,
        glow
      );
      break;
    }

    // 13. SEATED LEG CURL (Nautilus Leg Curl)
    case 'seated-leg-curl': {
      drawWeightStack(ctx, 84, FLOOR_Y, 50, 174, p, '#06b6d4');

      drawSteelBeam(ctx, { x: 184, y: 224 }, { x: 298, y: 224 }, 9);
      drawSteelBeam(ctx, { x: 218, y: 224 }, { x: 218, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 292, y: 224 }, { x: 292, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 218, 26);
      drawFloorFoot(ctx, 292, 26);

      drawCushionPad(ctx, 240, 214, 74, 16);
      drawCushionPad(ctx, 194, 162, 16, 88, -0.08);

      const hip: Vec2 = { x: 222, y: 202 };
      const shoulder: Vec2 = { x: 212, y: 134 };
      const knee: Vec2 = { x: 292, y: 208 };

      const startA = 0.14;
      const endA = Math.PI * 0.66;
      const legAngle = lerp(startA, endA, p);
      const shinLen = 78;
      const ankle: Vec2 = {
        x: knee.x + Math.cos(legAngle) * shinLen,
        y: knee.y + Math.sin(legAngle) * shinLen,
      };

      drawMotionGuide(
        ctx,
        { x: knee.x + Math.cos(startA) * 90, y: knee.y + Math.sin(startA) * 90 },
        { x: knee.x + Math.cos(endA) * 90, y: knee.y + Math.sin(endA) * 90 },
        phase,
        p
      );

      drawCable(ctx, [{ x: 109, y: 112 }, { x: 184, y: 224 }, knee], glow);
      drawSteelBeam(ctx, knee, { x: ankle.x, y: ankle.y }, 6.5);
      drawSpinningPulley(ctx, knee.x, knee.y, 9, spin);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 210, y: 98 }, 14.5);
      drawTaperedLimb(ctx, shoulder, { x: 244, y: 182 }, 9, 6.5, 'front');

      // Glowing Hamstrings (primary) + Calves (secondary)
      drawMuscleEnergy(ctx, 256, 214, 28, 12, glow, 'primary', 0.06);
      drawMuscleEnergy(
        ctx,
        (knee.x + ankle.x) / 2,
        (knee.y + ankle.y) / 2,
        14,
        8,
        glow * 0.5,
        'secondary',
        legAngle
      );

      drawTaperedLimb(ctx, hip, knee, 14, 10, 'front');
      drawTaperedLimb(ctx, knee, ankle, 10, 6.5, 'front');
      drawShoe(ctx, ankle, 1, legAngle - Math.PI * 0.45);
      // Lap bolster pad
      drawCushionPad(ctx, 268, 190, 26, 14);
      drawJointCap(ctx, knee, 5);
      // Rear ankle roller pad
      drawGripHandle(
        ctx,
        ankle.x - Math.sin(legAngle) * 10,
        ankle.y + Math.cos(legAngle) * 10,
        glow
      );
      break;
    }

    // 14. LOWER BACK EXTENSION (Nautilus Lower Back — upright seated hip hinge)
    case 'lower-back-extension': {
      drawWeightStack(ctx, 82, FLOOR_Y, 50, 174, p, '#10b981');

      drawSteelBeam(ctx, { x: 188, y: 232 }, { x: 336, y: 232 }, 9);
      drawSteelBeam(ctx, { x: 240, y: 232 }, { x: 240, y: FLOOR_Y - 4 }, 9);
      drawSteelBeam(ctx, { x: 328, y: 232 }, { x: 328, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 240, 26);
      drawFloorFoot(ctx, 328, 26);

      drawCushionPad(ctx, 250, 222, 68, 16);
      drawCushionPad(ctx, 328, 276, 28, 12, -0.3);

      const hip: Vec2 = { x: 248, y: 210 };
      const knee: Vec2 = { x: 306, y: 224 };
      const foot: Vec2 = { x: 326, y: 270 };

      const startA = -Math.PI * 0.36;
      const endA = -Math.PI * 0.56;
      const torsoAngle = lerp(startA, endA, p);
      const torsoLen = 74;
      const shoulder: Vec2 = {
        x: hip.x + Math.cos(torsoAngle) * torsoLen,
        y: hip.y + Math.sin(torsoAngle) * torsoLen,
      };
      const padPos: Vec2 = {
        x: hip.x + Math.cos(torsoAngle) * 54 - 14,
        y: hip.y + Math.sin(torsoAngle) * 54,
      };

      drawMotionGuide(
        ctx,
        { x: hip.x + Math.cos(startA) * 92, y: hip.y + Math.sin(startA) * 92 },
        { x: hip.x + Math.cos(endA) * 92, y: hip.y + Math.sin(endA) * 92 },
        phase,
        p
      );

      // Hip pivot roller lever arm
      const pivot: Vec2 = { x: hip.x - 14, y: hip.y };
      drawCable(ctx, [{ x: 107, y: 112 }, { x: 188, y: 232 }, pivot], glow);
      drawSteelBeam(ctx, pivot, padPos, 6.5);
      drawSpinningPulley(ctx, pivot.x, pivot.y, 9, spin);
      drawGripHandle(ctx, padPos.x, padPos.y, glow);

      drawTaperedLimb(ctx, hip, knee, 13.5, 9.5, 'front');
      drawTaperedLimb(ctx, knee, foot, 9.5, 6, 'front');
      drawShoe(ctx, foot, 1, 0.35);

      // Erector Spinae (primary) & Glutes (secondary)
      drawMuscleEnergy(
        ctx,
        (hip.x + shoulder.x) / 2 - 10,
        (hip.y + shoulder.y) / 2 + 8,
        12,
        24,
        glow,
        'primary',
        torsoAngle + Math.PI / 2
      );
      drawMuscleEnergy(ctx, hip.x - 8, hip.y + 4, 14, 11, glow * 0.7, 'secondary');

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(
        ctx,
        shoulder,
        {
          x: shoulder.x + Math.cos(torsoAngle) * 34,
          y: shoulder.y + Math.sin(torsoAngle) * 34,
        },
        14.5
      );
      drawTaperedLimb(ctx, shoulder, { x: 254, y: 196 }, 9, 6.5, 'front');
      drawJointCap(ctx, hip, 4.5);
      break;
    }

    // 15. INCLINE DUMBBELL PRESS (Matrix Adjustable Bench + Dumbbells)
    case 'incline-db-press': {
      // Matrix adjustable bench frame on 35° incline
      drawSteelBeam(ctx, { x: 162, y: FLOOR_Y - 4 }, { x: 196, y: 238 }, 8);
      drawSteelBeam(ctx, { x: 184, y: 238 }, { x: 320, y: 238 }, 8);
      drawSteelBeam(ctx, { x: 304, y: 238 }, { x: 304, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 162, 24);
      drawFloorFoot(ctx, 304, 24);

      drawCushionPad(ctx, 272, 228, 62, 14, 0.14); // Seat
      drawCushionPad(ctx, 204, 184, 16, 102, -0.55); // 35-deg incline backrest

      const hip: Vec2 = { x: 258, y: 218 };
      const shoulder: Vec2 = { x: 204, y: 162 };
      const knee: Vec2 = { x: 326, y: 234 };
      const ankle: Vec2 = { x: 332, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, hip, knee, 13, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 9, 5.5, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 180, y: 132 }, 14.5);

      const handStart: Vec2 = { x: 232, y: 158 };
      const handEnd: Vec2 = { x: 244, y: 74 };
      const hand: Vec2 = {
        x: lerp(handStart.x, handEnd.x, p),
        y: lerp(handStart.y, handEnd.y, p),
      };

      drawMotionGuide(ctx, { x: 274, y: handStart.y }, { x: 282, y: handEnd.y }, phase, p);
      drawMuscleEnergy(ctx, 224, 174, 18, 12, glow, 'primary', -0.45);
      drawMuscleEnergy(ctx, 206, 162, 12, 11, glow * 0.8, 'secondary');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 46, 46, 1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawDumbbell(ctx, hand.x, hand.y, 0.1, glow, 1.05);
      break;
    }

    // 16. SEATED DUMBBELL SHOULDER PRESS (Upright Adjustable Bench + Dumbbells)
    case 'seated-db-shoulder-press': {
      drawSteelBeam(ctx, { x: 210, y: 234 }, { x: 320, y: 234 }, 8);
      drawSteelBeam(ctx, { x: 222, y: 234 }, { x: 222, y: FLOOR_Y - 4 }, 8);
      drawSteelBeam(ctx, { x: 306, y: 234 }, { x: 306, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 222, 24);
      drawFloorFoot(ctx, 306, 24);

      drawCushionPad(ctx, 272, 224, 66, 15);
      drawCushionPad(ctx, 232, 168, 16, 94, -0.1);

      const hip: Vec2 = { x: 262, y: 212 };
      const shoulder: Vec2 = { x: 252, y: 142 };
      const knee: Vec2 = { x: 330, y: 222 };
      const ankle: Vec2 = { x: 334, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, hip, knee, 13, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 9, 5.5, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 254, y: 104 }, 14.5);

      const handStart: Vec2 = { x: 264, y: 136 };
      const handEnd: Vec2 = { x: 258, y: 56 };
      const hand: Vec2 = {
        x: lerp(handStart.x, handEnd.x, p),
        y: lerp(handStart.y, handEnd.y, p),
      };

      drawMotionGuide(ctx, { x: 298, y: handStart.y }, { x: 294, y: handEnd.y }, phase, p);
      drawMuscleEnergy(ctx, shoulder.x + 2, shoulder.y - 4, 16, 14, glow, 'primary');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 44, 44, 1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawDumbbell(ctx, hand.x, hand.y, 0, glow, 1.0);
      break;
    }

    // 17. DUMBBELL & RESISTANCE BAND LATERAL RAISE (Standing front symmetric view)
    case 'db-lateral-raise':
    case 'band-lateral-raise': {
      const isBand = resolveSceneKey(exercise) === 'band-lateral-raise';
      const cx = W * 0.5;

      drawTaperedLimb(ctx, { x: cx - 14, y: 204 }, { x: cx - 20, y: 258 }, 12, 8.5, 'front');
      drawTaperedLimb(ctx, { x: cx - 20, y: 258 }, { x: cx - 22, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawTaperedLimb(ctx, { x: cx + 14, y: 204 }, { x: cx + 20, y: 258 }, 12, 8.5, 'front');
      drawTaperedLimb(ctx, { x: cx + 20, y: 258 }, { x: cx + 22, y: FLOOR_Y - 8 }, 8.5, 5.5, 'front');
      drawShoe(ctx, { x: cx - 22, y: FLOOR_Y - 8 }, -1);
      drawShoe(ctx, { x: cx + 22, y: FLOOR_Y - 8 }, 1);

      drawFrontTorso(ctx, cx, 120, 206, 30, 19);
      drawAthleticHead(ctx, { x: cx, y: 118 }, { x: cx, y: 86 }, 14.5);

      const startA = Math.PI * 0.46;
      const endA = 0.02;
      const a = lerp(startA, endA, p);

      const lShoulder: Vec2 = { x: cx - 29, y: 128 };
      const rShoulder: Vec2 = { x: cx + 29, y: 128 };
      const lElbow: Vec2 = { x: lShoulder.x - Math.cos(a) * 44, y: lShoulder.y + Math.sin(a) * 44 };
      const rElbow: Vec2 = { x: rShoulder.x + Math.cos(a) * 44, y: rShoulder.y + Math.sin(a) * 44 };
      const lHand: Vec2 = { x: lShoulder.x - Math.cos(a - 0.06) * 86, y: lShoulder.y + Math.sin(a - 0.06) * 86 };
      const rHand: Vec2 = { x: rShoulder.x + Math.cos(a - 0.06) * 86, y: rShoulder.y + Math.sin(a - 0.06) * 86 };

      drawMotionGuide(
        ctx,
        { x: rShoulder.x + Math.cos(startA) * 94, y: rShoulder.y + Math.sin(startA) * 94 },
        { x: rShoulder.x + Math.cos(endA) * 94, y: rShoulder.y + Math.sin(endA) * 94 },
        phase,
        p
      );

      if (isBand) {
        // Elastic resistance band looped under both shoes to both hands
        ctx.save();
        ctx.strokeStyle = glow > 0.45 ? '#10b981' : '#06b6d4';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(lHand.x, lHand.y);
        ctx.lineTo(cx - 22, FLOOR_Y - 3);
        ctx.lineTo(cx + 22, FLOOR_Y - 3);
        ctx.lineTo(rHand.x, rHand.y);
        ctx.stroke();
        ctx.restore();
      }

      drawMuscleEnergy(ctx, lShoulder.x - 4, lShoulder.y - 2, 15, 13, glow, 'primary');
      drawMuscleEnergy(ctx, rShoulder.x + 4, rShoulder.y - 2, 15, 13, glow, 'primary');

      drawTaperedLimb(ctx, lShoulder, lElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, lElbow, lHand, 7.5, 5.5, 'front');
      drawTaperedLimb(ctx, rShoulder, rElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, rElbow, rHand, 7.5, 5.5, 'front');

      if (!isBand) {
        drawDumbbell(ctx, lHand.x, lHand.y, Math.PI * 0.5 - a, glow, 0.9);
        drawDumbbell(ctx, rHand.x, rHand.y, a - Math.PI * 0.5, glow, 0.9);
      } else {
        drawGripHandle(ctx, lHand.x, lHand.y, glow);
        drawGripHandle(ctx, rHand.x, rHand.y, glow);
      }
      break;
    }

    // 18. PULL-UPS (TAG Power Tower / Matrix Pull-Up Bar)
    case 'pull-ups': {
      const cx = W * 0.5;
      // TAG Power Tower upright uprights & overhead pull-up bar
      drawSteelBeam(ctx, { x: cx - 104, y: FLOOR_Y - 4 }, { x: cx - 104, y: 66 }, 9);
      drawSteelBeam(ctx, { x: cx + 104, y: FLOOR_Y - 4 }, { x: cx + 104, y: 66 }, 9);
      drawSteelBeam(ctx, { x: cx - 118, y: 68 }, { x: cx + 118, y: 68 }, 7);
      drawFloorFoot(ctx, cx - 104, 28);
      drawFloorFoot(ctx, cx + 104, 28);

      const liftY = lerp(0, -68, p);
      const shoulderY = 178 + liftY;
      const hipY = 254 + liftY;

      drawMotionGuide(ctx, { x: cx + 82, y: 178 }, { x: cx + 82, y: 110 }, phase, p);

      // Suspended crossed/bent legs
      drawTaperedLimb(ctx, { x: cx - 12, y: hipY }, { x: cx - 18, y: hipY + 46 }, 11, 8, 'front');
      drawTaperedLimb(ctx, { x: cx + 12, y: hipY }, { x: cx + 18, y: hipY + 46 }, 11, 8, 'front');

      drawFrontTorso(ctx, cx, shoulderY, hipY, 32, 20);
      drawAthleticHead(ctx, { x: cx, y: shoulderY - 2 }, { x: cx, y: shoulderY - 34 }, 14.5);

      // Bilateral Lat Energy Glow
      drawMuscleEnergy(ctx, cx - 25, shoulderY + 34, 15, 25, glow, 'primary', 0.16);
      drawMuscleEnergy(ctx, cx + 25, shoulderY + 34, 15, 25, glow, 'primary', -0.16);

      const lHand: Vec2 = { x: cx - 54, y: 68 };
      const rHand: Vec2 = { x: cx + 54, y: 68 };
      const lShoulder: Vec2 = { x: cx - 30, y: shoulderY + 6 };
      const rShoulder: Vec2 = { x: cx + 30, y: shoulderY + 6 };

      const lElbow = solveIK(lShoulder.x, lShoulder.y, lHand.x, lHand.y, 56, 56, -1);
      const rElbow = solveIK(rShoulder.x, rShoulder.y, rHand.x, rHand.y, 56, 56, 1);

      drawTaperedLimb(ctx, lShoulder, lElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, lElbow, lHand, 7.5, 5.5, 'front');
      drawTaperedLimb(ctx, rShoulder, rElbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, rElbow, rHand, 7.5, 5.5, 'front');
      drawMuscleEnergy(ctx, (lShoulder.x + lElbow.x) / 2, (lShoulder.y + lElbow.y) / 2, 10, 8, glow * 0.7, 'secondary');
      drawMuscleEnergy(ctx, (rShoulder.x + rElbow.x) / 2, (rShoulder.y + rElbow.y) / 2, 10, 8, glow * 0.7, 'secondary');
      drawGripHandle(ctx, lHand.x, lHand.y, glow);
      drawGripHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 19. CHEST DIPS (TAG Power Tower Parallel Dip Bars)
    case 'power-tower-chest-dips': {
      // Power Tower upright & horizontal dip bar
      drawSteelBeam(ctx, { x: 186, y: FLOOR_Y - 4 }, { x: 186, y: 74 }, 9);
      drawSteelBeam(ctx, { x: 186, y: 174 }, { x: 314, y: 174 }, 8);
      drawFloorFoot(ctx, 186, 30);

      const liftY = lerp(38, -14, p);
      const hand: Vec2 = { x: 276, y: 174 };
      const shoulder: Vec2 = { x: 288, y: 136 + liftY };
      const hip: Vec2 = { x: 266, y: 204 + liftY };
      const knee: Vec2 = { x: 278, y: 256 + liftY * 0.5 };

      drawMotionGuide(ctx, { x: 344, y: 174 }, { x: 344, y: 122 }, phase, p);

      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, { x: 252, y: knee.y + 34 }, 8.5, 5.5, 'front');

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x + 12, y: shoulder.y - 34 }, 14.5);

      // Lower Pecs & Triceps Glow
      drawMuscleEnergy(ctx, shoulder.x + 8, shoulder.y + 18, 16, 12, glow, 'primary');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 44, 44, -1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawMuscleEnergy(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2,
        12,
        9,
        glow * 0.85,
        'secondary'
      );
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 20. ONE-ARM DUMBBELL ROW (Matrix Adjustable Bench + Dumbbell)
    case 'one-arm-db-row': {
      // Flat Matrix bench
      drawSteelBeam(ctx, { x: 162, y: 234 }, { x: 326, y: 234 }, 8);
      drawSteelBeam(ctx, { x: 178, y: 234 }, { x: 178, y: FLOOR_Y - 4 }, 8);
      drawSteelBeam(ctx, { x: 310, y: 234 }, { x: 310, y: FLOOR_Y - 4 }, 8);
      drawFloorFoot(ctx, 178, 22);
      drawFloorFoot(ctx, 310, 22);
      drawCushionPad(ctx, 244, 224, 172, 16);

      // Athlete leaning forward with braced hand on bench & planted outside leg
      const hip: Vec2 = { x: 318, y: 176 };
      const shoulder: Vec2 = { x: 242, y: 158 };
      const ankle: Vec2 = { x: 344, y: FLOOR_Y - 8 };
      const knee: Vec2 = { x: 328, y: 244 };

      // Supporting knee on bench (back depth)
      drawTaperedLimb(ctx, hip, { x: 288, y: 214 }, 11, 8, 'back');
      // Supporting arm braced on bench (back depth)
      drawTaperedLimb(ctx, shoulder, { x: 204, y: 216 }, 9, 6.5, 'back');

      // Planted outside leg
      drawTaperedLimb(ctx, hip, knee, 13, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 9, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: 206, y: 146 }, 14);

      const handStart: Vec2 = { x: 252, y: 256 };
      const handEnd: Vec2 = { x: 296, y: 190 };
      const hand: Vec2 = {
        x: lerp(handStart.x, handEnd.x, p),
        y: lerp(handStart.y, handEnd.y, p),
      };

      drawMotionGuide(ctx, { x: 224, y: handStart.y }, { x: 268, y: handEnd.y }, phase, p);
      drawMuscleEnergy(ctx, 276, 164, 22, 13, glow, 'primary', 0.2);

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 48, 48, 1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawDumbbell(ctx, hand.x, hand.y, 0.08, glow, 1.05);
      break;
    }

    // 21. TRX SUSPENSION ROW (Overhead TRX Straps)
    case 'trx-inverted-row': {
      const anchor: Vec2 = { x: 164, y: 36 };
      drawSteelBeam(ctx, { x: 120, y: 32 }, { x: 220, y: 32 }, 7);

      const ankle: Vec2 = { x: 208, y: FLOOR_Y - 8 };
      const bodyAngle = lerp(-0.48, -0.96, p); // leaned back -> pulled tall to handles
      const hip: Vec2 = {
        x: ankle.x + Math.cos(bodyAngle) * 114,
        y: ankle.y + Math.sin(bodyAngle) * 114,
      };
      const shoulder: Vec2 = {
        x: hip.x + Math.cos(bodyAngle) * 74,
        y: hip.y + Math.sin(bodyAngle) * 74,
      };
      const hand: Vec2 = {
        x: lerp(272, 232, p),
        y: lerp(180, 146, p),
      };

      // Yellow/black TRX webbing strap
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(hand.x, hand.y);
      ctx.stroke();
      ctx.restore();

      drawMotionGuide(ctx, { x: 356, y: 206 }, { x: 300, y: 124 }, phase, p);

      drawTaperedLimb(ctx, hip, ankle, 12.5, 7, 'front');
      drawShoe(ctx, ankle, -1, -0.5);
      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(
        ctx,
        shoulder,
        {
          x: shoulder.x + Math.cos(bodyAngle) * 32,
          y: shoulder.y + Math.sin(bodyAngle) * 32,
        },
        14
      );

      drawMuscleEnergy(ctx, shoulder.x + 10, shoulder.y + 14, 15, 20, glow, 'primary', bodyAngle);
      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 46, 44, -1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 22. CABLE FACE PULL (Matrix High Pulley + Rope to Forehead)
    case 'cable-face-pull': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 136, 26);

      const pulley: Vec2 = { x: 144, y: 106 };
      drawSpinningPulley(ctx, 136, 60, 7, spin);
      drawSpinningPulley(ctx, pulley.x, pulley.y, 9, spin);

      const hip: Vec2 = { x: 356, y: 204 };
      const shoulder: Vec2 = { x: 358, y: 124 };
      const knee: Vec2 = { x: 348, y: 258 };
      const ankle: Vec2 = { x: 354, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: 356, y: 88 }, 14.5);

      const handStart: Vec2 = { x: 266, y: 112 };
      const handEnd: Vec2 = { x: 342, y: 92 };
      const hand: Vec2 = {
        x: lerp(handStart.x, handEnd.x, p),
        y: lerp(handStart.y, handEnd.y, p),
      };

      drawMotionGuide(ctx, { x: handStart.x, y: 76 }, { x: handEnd.x, y: 66 }, phase, p);
      drawCable(ctx, [{ x: 86, y: 114 }, { x: 136, y: 60 }, pulley, hand], glow);

      drawMuscleEnergy(ctx, shoulder.x + 8, shoulder.y - 2, 16, 13, glow, 'primary');
      drawMuscleEnergy(ctx, shoulder.x + 12, shoulder.y + 16, 13, 12, glow * 0.72, 'secondary');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 46, 44, -1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 23. STANDING DUMBBELL BICEP / HAMMER CURL (Free Weights)
    case 'db-bicep-curl': {
      const hip: Vec2 = { x: 274, y: 204 };
      const shoulder: Vec2 = { x: 276, y: 124 };
      const knee: Vec2 = { x: 274, y: 258 };
      const ankle: Vec2 = { x: 276, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, { x: hip.x - 5, y: hip.y }, { x: knee.x - 5, y: knee.y }, 11, 8, 'back');
      drawTaperedLimb(ctx, { x: knee.x - 5, y: knee.y }, { x: ankle.x - 5, y: ankle.y }, 8, 5, 'back');
      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 278, y: 88 }, 14.5);

      const elbow: Vec2 = { x: 282, y: 174 };
      const startA = Math.PI * 0.42;
      const endA = -Math.PI * 0.34;
      const curlA = lerp(startA, endA, p);
      const hand: Vec2 = {
        x: elbow.x + Math.cos(curlA) * 48,
        y: elbow.y + Math.sin(curlA) * 48,
      };

      drawMotionGuide(
        ctx,
        { x: elbow.x + Math.cos(startA) * 60, y: elbow.y + Math.sin(startA) * 60 },
        { x: elbow.x + Math.cos(endA) * 60, y: elbow.y + Math.sin(endA) * 60 },
        phase,
        p
      );

      drawMuscleEnergy(ctx, 286, 150, 14, 18, glow, 'primary');
      drawMuscleEnergy(ctx, (elbow.x + hand.x) / 2, (elbow.y + hand.y) / 2, 11, 8, glow * 0.6, 'secondary', curlA);

      drawTaperedLimb(ctx, shoulder, elbow, 10.5, 8, 'front');
      drawTaperedLimb(ctx, elbow, hand, 8, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      drawDumbbell(ctx, hand.x, hand.y, curlA + Math.PI * 0.5, glow, 1.0);
      break;
    }

    // 24. OVERHEAD TRICEP EXTENSION (Cable Rope & Dumbbell Long-Head Stretch)
    case 'overhead-cable-tricep-ext':
    case 'db-overhead-tricep-ext': {
      const isCable = resolveSceneKey(exercise) === 'overhead-cable-tricep-ext';
      const baseX = isCable ? 316 : 276;

      if (isCable) {
        drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#06b6d4');
        drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 136, y: FLOOR_Y - 4 }, 9);
        drawFloorFoot(ctx, 136, 26);
        drawSpinningPulley(ctx, 136, 60, 7, spin);
        drawSpinningPulley(ctx, 144, 140, 9, spin);
      }

      const hip: Vec2 = { x: baseX, y: 204 };
      const shoulder: Vec2 = { x: baseX + 4, y: 124 };
      const knee: Vec2 = { x: baseX + 6, y: 258 };
      const ankle: Vec2 = { x: baseX, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, hip, knee, 12.5, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 8.5, 5.5, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x + 4, y: 88 }, 14.5);

      // Upper arm pointed high overhead; forearm extends smoothly from behind head to straight up/forward
      const elbow: Vec2 = { x: shoulder.x + 12, y: 78 };
      const startA = Math.PI * 0.88; // behind head (deep long-head stretch)
      const endA = isCable ? -0.18 : -Math.PI * 0.45; // extended straight overhead/forward
      const extA = lerp(startA, endA, p);
      const hand: Vec2 = {
        x: elbow.x + Math.cos(extA) * 46,
        y: elbow.y + Math.sin(extA) * 46,
      };

      drawMotionGuide(
        ctx,
        { x: elbow.x + Math.cos(startA) * 56, y: elbow.y + Math.sin(startA) * 56 },
        { x: elbow.x + Math.cos(endA) * 56, y: elbow.y + Math.sin(endA) * 56 },
        phase,
        p
      );

      if (isCable) {
        drawCable(ctx, [{ x: 86, y: 114 }, { x: 136, y: 60 }, { x: 144, y: 140 }, hand], glow);
      }

      // Blazing Long Head of Triceps along underside of raised upper arm
      drawMuscleEnergy(ctx, shoulder.x + 2, 102, 13, 21, glow, 'primary', 0.25);

      drawTaperedLimb(ctx, shoulder, elbow, 10.5, 8, 'front');
      drawTaperedLimb(ctx, elbow, hand, 8, 5.5, 'front');
      drawJointCap(ctx, shoulder, 4.5);
      drawJointCap(ctx, elbow, 4);
      if (isCable) {
        drawGripHandle(ctx, hand.x, hand.y, glow);
      } else {
        drawDumbbell(ctx, hand.x, hand.y, extA, glow, 1.0);
      }
      break;
    }

    // 25. DUMBBELL GOBLET SQUAT (Standing Free-Weight Squat)
    case 'db-goblet-squat': {
      const ankle: Vec2 = { x: 274, y: FLOOR_Y - 8 };
      // p=0 is bottom squat (effort drives UP to p=1 standing tall!)
      const hip: Vec2 = { x: lerp(226, 272, p), y: lerp(244, 186, p) };
      const knee: Vec2 = { x: lerp(304, 278, p), y: lerp(246, 250, p) };
      const shoulder: Vec2 = { x: hip.x + lerp(28, 4, p), y: hip.y - lerp(66, 78, p) };

      drawMotionGuide(ctx, { x: 344, y: 178 }, { x: 344, y: 108 }, phase, p);

      // Back leg depth
      drawTaperedLimb(ctx, { x: hip.x - 5, y: hip.y }, { x: knee.x - 5, y: knee.y }, 12, 8.5, 'back');
      drawTaperedLimb(ctx, { x: knee.x - 5, y: knee.y }, { x: ankle.x - 5, y: ankle.y }, 8.5, 5.5, 'back');

      // Quads & Glutes Energy Glow
      drawMuscleEnergy(
        ctx,
        (hip.x + knee.x) / 2,
        (hip.y + knee.y) / 2 - 6,
        24,
        13,
        glow,
        'primary',
        Math.atan2(knee.y - hip.y, knee.x - hip.x)
      );
      drawMuscleEnergy(ctx, hip.x - 10, hip.y + 4, 16, 13, glow * 0.85, 'secondary');

      drawTaperedLimb(ctx, hip, knee, 14, 10, 'front');
      drawTaperedLimb(ctx, knee, ankle, 10, 6, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x + 8, y: shoulder.y - 34 }, 14.5);

      // Hands cupping vertical dumbbell tightly at chest
      const hand: Vec2 = { x: shoulder.x + 26, y: shoulder.y + 20 };
      const elbow: Vec2 = { x: shoulder.x + 6, y: shoulder.y + 40 };
      drawTaperedLimb(ctx, shoulder, elbow, 9.5, 7, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7, 5.5, 'front');
      drawDumbbell(ctx, hand.x + 4, hand.y, Math.PI * 0.5, glow, 1.1);
      break;
    }

    // 26. SUPPORTED SISSY SQUAT (Wheeled TAG Sissy Squat Station)
    case 'supported-sissy-squat': {
      // TAG Sissy Squat wheeled base, foot plate & shin bolster pad
      drawSteelBeam(ctx, { x: 204, y: FLOOR_Y - 6 }, { x: 344, y: FLOOR_Y - 6 }, 8);
      drawSteelBeam(ctx, { x: 266, y: FLOOR_Y - 6 }, { x: 266, y: 244 }, 8);
      drawCushionPad(ctx, 256, 248, 22, 16); // Rear calf/shin bolster
      drawCushionPad(ctx, 294, 294, 20, 12); // Front ankle roller

      const ankle: Vec2 = { x: 280, y: FLOOR_Y - 12 };
      const knee: Vec2 = { x: 274, y: 248 };
      // Hips & torso stay straight-aligned leaning cleanly back -> extending upright
      const thighA = lerp(-Math.PI * 0.86, -Math.PI * 0.52, p);
      const hip: Vec2 = {
        x: knee.x + Math.cos(thighA) * 76,
        y: knee.y + Math.sin(thighA) * 76,
      };
      const shoulder: Vec2 = {
        x: hip.x + Math.cos(thighA + 0.12) * 72,
        y: hip.y + Math.sin(thighA + 0.12) * 72,
      };

      drawMotionGuide(ctx, { x: 186, y: 196 }, { x: 272, y: 102 }, phase, p);

      drawMuscleEnergy(
        ctx,
        (hip.x + knee.x) / 2 + 4,
        (hip.y + knee.y) / 2 - 4,
        26,
        13,
        glow,
        'primary',
        thighA
      );

      drawTaperedLimb(ctx, knee, ankle, 10, 6.5, 'front');
      drawTaperedLimb(ctx, hip, knee, 14, 10, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x + 4, y: shoulder.y - 32 }, 14.5);
      // Arms crossed at chest for balance
      drawTaperedLimb(ctx, shoulder, { x: shoulder.x + 22, y: shoulder.y + 24 }, 9, 6.5, 'front');
      drawJointCap(ctx, knee, 5);
      break;
    }

    // 27. DUMBBELL ROMANIAN DEADLIFT (RDL — Standing Hip Hinge)
    case 'db-rdl': {
      const ankle: Vec2 = { x: 274, y: FLOOR_Y - 8 };
      const knee: Vec2 = { x: 272, y: 248 };
      // p=0 is hinged stretch, p=1 is tall hip extension lockout
      const hip: Vec2 = { x: lerp(236, 272, p), y: lerp(188, 182, p) };
      const torsoA = lerp(-0.14, -Math.PI * 0.5, p);
      const shoulder: Vec2 = {
        x: hip.x + Math.cos(torsoA) * 76,
        y: hip.y + Math.sin(torsoA) * 76,
      };

      drawMotionGuide(ctx, { x: 354, y: 244 }, { x: 320, y: 184 }, phase, p);

      // Glowing Hamstrings (primary) & Glutes (secondary)
      drawMuscleEnergy(ctx, (hip.x + knee.x) / 2 - 10, (hip.y + knee.y) / 2, 13, 26, glow, 'primary', 0.2);
      drawMuscleEnergy(ctx, hip.x - 10, hip.y + 4, 16, 13, glow * 0.85, 'secondary');

      drawTaperedLimb(ctx, hip, knee, 14, 10, 'front');
      drawTaperedLimb(ctx, knee, ankle, 10, 6, 'front');
      drawShoe(ctx, ankle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(
        ctx,
        shoulder,
        {
          x: shoulder.x + Math.cos(torsoA) * 32,
          y: shoulder.y + Math.sin(torsoA) * 32,
        },
        14
      );

      // Arms hang straight down keeping dumbbells close to legs
      const hand: Vec2 = { x: shoulder.x + 6, y: shoulder.y + 84 };
      drawTaperedLimb(ctx, shoulder, { x: shoulder.x + 4, y: shoulder.y + 44 }, 9.5, 7, 'front');
      drawTaperedLimb(ctx, { x: shoulder.x + 4, y: shoulder.y + 44 }, hand, 7, 5.5, 'front');
      drawDumbbell(ctx, hand.x, hand.y, 0.1, glow, 1.05);
      break;
    }

    // 28. STANDING CABLE GLUTE KICKBACK (Matrix Low Pulley + Ankle Strap)
    case 'cable-glute-kickback': {
      drawWeightStack(ctx, 64, FLOOR_Y, 44, 198, p, '#10b981');
      drawSteelBeam(ctx, { x: 136, y: 48 }, { x: 136, y: FLOOR_Y - 4 }, 9);
      drawFloorFoot(ctx, 136, 26);

      const lowPulley: Vec2 = { x: 144, y: 280 };
      drawSpinningPulley(ctx, 136, 60, 7, spin);
      drawSpinningPulley(ctx, lowPulley.x, lowPulley.y, 9, spin);

      // Athlete standing facing column holding frame upright
      const hip: Vec2 = { x: 256, y: 194 };
      const shoulder: Vec2 = { x: 242, y: 122 };
      const standKnee: Vec2 = { x: 254, y: 252 };
      const standAnkle: Vec2 = { x: 256, y: FLOOR_Y - 8 };

      // Standing leg
      drawTaperedLimb(ctx, hip, standKnee, 12.5, 9, 'back');
      drawTaperedLimb(ctx, standKnee, standAnkle, 8.5, 5.5, 'back');
      drawShoe(ctx, standAnkle, -1);

      // Working leg sweeping straight back
      const kickA = lerp(Math.PI * 0.52, Math.PI * 0.16, p);
      const workKnee: Vec2 = {
        x: hip.x + Math.cos(kickA) * 58,
        y: hip.y + Math.sin(kickA) * 58,
      };
      const workAnkle: Vec2 = {
        x: hip.x + Math.cos(kickA - 0.05) * 112,
        y: hip.y + Math.sin(kickA - 0.05) * 112,
      };

      drawMotionGuide(
        ctx,
        { x: hip.x + Math.cos(Math.PI * 0.52) * 118, y: hip.y + Math.sin(Math.PI * 0.52) * 118 },
        { x: hip.x + Math.cos(Math.PI * 0.16) * 118, y: hip.y + Math.sin(Math.PI * 0.16) * 118 },
        phase,
        p
      );
      drawCable(ctx, [{ x: 86, y: 114 }, { x: 136, y: 60 }, lowPulley, workAnkle], glow);

      // Blazing Glute Energy
      drawMuscleEnergy(ctx, hip.x + 12, hip.y + 4, 18, 15, glow, 'primary');

      drawTaperedLimb(ctx, hip, workKnee, 13.5, 9.5, 'front');
      drawTaperedLimb(ctx, workKnee, workAnkle, 9.5, 6, 'front');
      drawShoe(ctx, workAnkle, -1, kickA - Math.PI * 0.5);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x - 6, y: 88 }, 14.5);
      // Holding Matrix upright frame for balance
      drawTaperedLimb(ctx, shoulder, { x: 190, y: 140 }, 9, 7, 'front');
      drawTaperedLimb(ctx, { x: 190, y: 140 }, { x: 140, y: 134 }, 7, 5.5, 'front');
      drawGripHandle(ctx, workAnkle.x, workAnkle.y, glow);
      break;
    }

    // 29. STANDING DUMBBELL CALF RAISE (Step Platform + Dumbbells)
    case 'standing-db-calf-raise': {
      // Raised studio step platform
      drawCushionPad(ctx, 276, FLOOR_Y - 10, 96, 20);

      const liftY = lerp(6, -18, p);
      const ankle: Vec2 = { x: 274, y: FLOOR_Y - 26 + liftY };
      const knee: Vec2 = { x: 274, y: 234 + liftY };
      const hip: Vec2 = { x: 274, y: 174 + liftY };
      const shoulder: Vec2 = { x: 276, y: 102 + liftY };

      drawMotionGuide(ctx, { x: 334, y: 180 }, { x: 334, y: 146 }, phase, p);

      drawMuscleEnergy(ctx, 266, 256 + liftY, 12, 22, glow, 'primary');
      drawTaperedLimb(ctx, hip, knee, 13.5, 9.5, 'front');
      drawTaperedLimb(ctx, knee, ankle, 10.5, 6, 'front');
      drawShoe(ctx, ankle, 1, lerp(-0.18, 0.36, p));

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: 278, y: 66 + liftY }, 14.5);

      const hand: Vec2 = { x: 278, y: 184 + liftY };
      drawTaperedLimb(ctx, shoulder, { x: 276, y: 144 + liftY }, 9.5, 7, 'front');
      drawTaperedLimb(ctx, { x: 276, y: 144 + liftY }, hand, 7, 5.5, 'front');
      drawDumbbell(ctx, hand.x, hand.y, 0.08, glow, 1.0);
      break;
    }

    // 30. INCLINE TREADMILL WALK & CLIMBMILL STAIR CLIMBER
    case 'incline-treadmill-walk':
    case 'climbmill-intervals': {
      const isStairs = resolveSceneKey(exercise) === 'climbmill-intervals';
      const stride = Math.sin(p * Math.PI * 2);

      // Console & handrails
      drawSteelBeam(ctx, { x: 344, y: FLOOR_Y - 4 }, { x: 360, y: 112 }, 9);
      drawSteelBeam(ctx, { x: 360, y: 112 }, { x: 318, y: 124 }, 7);
      drawCushionPad(ctx, 354, 106, 36, 18, -0.45); // Touchscreen console

      if (isStairs) {
        // Animated stair steps
        const stepShift = (p * 3) % 1;
        for (let i = 0; i < 4; i++) {
          const sx = 200 + (i - stepShift) * 34;
          const sy = FLOOR_Y - 12 - (i - stepShift) * 24;
          if (sy < FLOOR_Y && sy > 200) {
            drawCushionPad(ctx, sx, sy, 42, 10);
          }
        }
      } else {
        // Inclined treadmill deck
        drawSteelBeam(ctx, { x: 162, y: FLOOR_Y - 6 }, { x: 356, y: FLOOR_Y - 36 }, 12);
        drawFloorFoot(ctx, 174, 24);
        drawFloorFoot(ctx, 344, 24);
      }

      const hip: Vec2 = { x: 266, y: 182 - Math.abs(stride) * 6 };
      const shoulder: Vec2 = { x: 272, y: 110 - Math.abs(stride) * 6 };

      const fKnee: Vec2 = { x: hip.x + stride * 26 + 8, y: hip.y + 52 - Math.max(0, stride) * 16 };
      const fAnkle: Vec2 = { x: hip.x + stride * 42, y: FLOOR_Y - 26 - Math.max(0, stride) * 24 };
      const bKnee: Vec2 = { x: hip.x - stride * 26 + 8, y: hip.y + 52 - Math.max(0, -stride) * 16 };
      const bAnkle: Vec2 = { x: hip.x - stride * 42, y: FLOOR_Y - 26 - Math.max(0, -stride) * 24 };

      drawTaperedLimb(ctx, hip, bKnee, 12, 8.5, 'back');
      drawTaperedLimb(ctx, bKnee, bAnkle, 8.5, 5.5, 'back');
      drawShoe(ctx, bAnkle, 1);

      drawMuscleEnergy(ctx, (hip.x + fKnee.x) / 2, (hip.y + fKnee.y) / 2, 16, 20, 0.4 + glow * 0.4, 'primary');
      drawTaperedLimb(ctx, hip, fKnee, 13, 9, 'front');
      drawTaperedLimb(ctx, fKnee, fAnkle, 9, 5.5, 'front');
      drawShoe(ctx, fAnkle, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x + 4, y: shoulder.y - 34 }, 14.5);

      // Swinging athletic arm
      const hand: Vec2 = { x: shoulder.x - stride * 28 + 18, y: shoulder.y + 54 };
      const elbow: Vec2 = { x: shoulder.x - stride * 18, y: shoulder.y + 42 };
      drawTaperedLimb(ctx, shoulder, elbow, 9.5, 7, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7, 5, 'front');
      break;
    }

    // 31. SPIN BIKE RIDE (ProForm / Schwinn Spin Bike)
    case 'spin-bike-ride': {
      // Spin bike frame + spinning flywheel
      drawSteelBeam(ctx, { x: 184, y: FLOOR_Y - 6 }, { x: 368, y: FLOOR_Y - 6 }, 8);
      drawSteelBeam(ctx, { x: 222, y: FLOOR_Y - 6 }, { x: 222, y: 196 }, 8);
      drawSteelBeam(ctx, { x: 222, y: 244 }, { x: 334, y: 244 }, 8);
      drawSteelBeam(ctx, { x: 334, y: 244 }, { x: 344, y: 146 }, 8);
      drawSteelBeam(ctx, { x: 344, y: 146 }, { x: 320, y: 142 }, 6);
      drawCushionPad(ctx, 222, 190, 32, 12); // Saddle

      // Flywheel
      drawSpinningPulley(ctx, 344, 248, 34, p * Math.PI * 6);

      const crankCenter: Vec2 = { x: 266, y: 254 };
      const pedalAngle = p * Math.PI * 2;
      const pedal: Vec2 = {
        x: crankCenter.x + Math.cos(pedalAngle) * 26,
        y: crankCenter.y + Math.sin(pedalAngle) * 26,
      };

      const hip: Vec2 = { x: 226, y: 182 };
      const shoulder: Vec2 = { x: 268, y: 122 };
      const knee = solveIK(hip.x, hip.y, pedal.x, pedal.y, 64, 62, -1);

      drawMuscleEnergy(ctx, (hip.x + knee.x) / 2, (hip.y + knee.y) / 2 - 4, 20, 12, 0.35 + glow * 0.5, 'primary');
      drawTaperedLimb(ctx, hip, knee, 13.5, 9.5, 'front');
      drawTaperedLimb(ctx, knee, pedal, 9.5, 6, 'front');
      drawShoe(ctx, pedal, 1);

      drawSideTorso(ctx, hip, shoulder, 1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x + 16, y: shoulder.y - 30 }, 14);
      drawTaperedLimb(ctx, shoulder, { x: 300, y: 144 }, 9, 6.5, 'front');
      drawTaperedLimb(ctx, { x: 300, y: 144 }, { x: 324, y: 142 }, 6.5, 5, 'front');
      break;
    }

    // 32. BATTLE ROPE WAVES (Live Sinusoidal Rope Physics!)
    case 'battle-rope-waves': {
      const anchor: Vec2 = { x: 84, y: FLOOR_Y - 10 };
      drawFloorFoot(ctx, anchor.x, 22);

      // Athletic quarter-squat stance facing left
      const hip: Vec2 = { x: 392, y: 214 };
      const shoulder: Vec2 = { x: 368, y: 144 };
      const knee: Vec2 = { x: 374, y: 262 };
      const ankle: Vec2 = { x: 388, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, hip, knee, 13.5, 9.5, 'front');
      drawTaperedLimb(ctx, knee, ankle, 9.5, 6, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x - 10, y: shoulder.y - 32 }, 14.5);

      const wavePhase = p * Math.PI * 4;
      const handY = 192 + Math.sin(wavePhase) * 28;
      const hand: Vec2 = { x: 326, y: handY };

      // Dynamic animated wave traveling down thick battle rope
      ctx.save();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(6, 182, 212, 0.45)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const rx = lerp(hand.x, anchor.x, t);
        const baseY = lerp(hand.y, anchor.y, t);
        const amp = (1 - t * 0.65) * 26;
        const ry = baseY + Math.sin(wavePhase - t * Math.PI * 3.5) * amp;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
      ctx.restore();

      drawMuscleEnergy(ctx, shoulder.x - 4, shoulder.y + 4, 15, 13, 0.45 + glow * 0.5, 'primary');
      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 44, 42, -1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');
      drawGripHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 33. NEXERSYS INTERACTIVE BOXING ROUNDS
    case 'nexersys-boxing': {
      // Nexersys interactive strike pad tower on left
      drawSteelBeam(ctx, { x: 148, y: FLOOR_Y - 4 }, { x: 148, y: 74 }, 11);
      drawFloorFoot(ctx, 148, 48);
      drawCushionPad(ctx, 174, 126, 28, 34); // Head target pad
      drawCushionPad(ctx, 176, 176, 30, 38); // Body target pad

      // Impact flash ring when punch lands
      if (p > 0.78) {
        ctx.save();
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(192, 126, 12 + (p - 0.78) * 60, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const hip: Vec2 = { x: 318, y: 204 };
      const shoulder: Vec2 = { x: 308 - p * 12, y: 124 };
      const knee: Vec2 = { x: 304, y: 256 };
      const ankle: Vec2 = { x: 312, y: FLOOR_Y - 8 };

      drawTaperedLimb(ctx, hip, knee, 13, 9, 'front');
      drawTaperedLimb(ctx, knee, ankle, 9, 5.5, 'front');
      drawShoe(ctx, ankle, -1);

      drawSideTorso(ctx, hip, shoulder, -1);
      drawAthleticHead(ctx, shoulder, { x: shoulder.x - 6, y: 88 }, 14.5);

      // Punching straight jab/cross extending to target pad
      const hand: Vec2 = { x: lerp(270, 194, p), y: lerp(132, 126, p) };
      drawMotionGuide(ctx, { x: 270, y: 106 }, { x: 196, y: 106 }, phase, p);
      drawMuscleEnergy(ctx, shoulder.x - 4, shoulder.y + 4, 15, 13, glow, 'primary');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 50, 50, -1);
      drawTaperedLimb(ctx, shoulder, elbow, 10, 7.5, 'front');
      drawTaperedLimb(ctx, elbow, hand, 7.5, 5.5, 'front');

      // Boxing glove
      ctx.fillStyle = '#06b6d4';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  drawStudioHUD(ctx, exercise, p, stage);
}

export const ExerciseCanvas: React.FC<ExerciseCanvasProps> = ({
  exercise,
  isPlaying,
  speed,
  onPhaseUpdate,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const elapsedRef = useRef<number>(0);
  const lastTsRef = useRef<number | null>(null);
  const onPhaseUpdateRef = useRef(onPhaseUpdate);
  onPhaseUpdateRef.current = onPhaseUpdate;

  useEffect(() => {
    elapsedRef.current = 0;
    lastTsRef.current = null;
  }, [exercise.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let lastEmit = 0;

    const renderFrame = (ts: number) => {
      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
      }
      const rawDt = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;
      const dt = Math.min(0.05, Math.max(0, rawDt));

      if (isPlaying) {
        elapsedRef.current =
          (elapsedRef.current + dt * speed) % exercise.cycleDurationSec;
      }

      const cycleT = elapsedRef.current / exercise.cycleDurationSec;
      const { p, glow, phase, stage, phaseProgress } = computeCycleState(
        cycleT,
        exercise.exertionRatio
      );

      renderExerciseScene(ctx, exercise, p, glow, phase, stage);

      if (onPhaseUpdateRef.current && ts - lastEmit >= 40) {
        lastEmit = ts;
        onPhaseUpdateRef.current({
          phase,
          phaseProgress,
          effort: p,
        });
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      lastTsRef.current = null;
    };
  }, [exercise, isPlaying, speed]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-auto block rounded-xl border border-[#27272a] bg-[#09090b] shadow-inner"
      style={{ aspectRatio: `${W} / ${H}` }}
      aria-label={`Animated exercise demonstration for ${exercise.name}`}
    />
  );
};
