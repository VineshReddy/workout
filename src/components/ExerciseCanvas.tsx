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

// ---------- 14 Equipment-Specific Upright Exercise Scenes ----------

function resolveSceneKey(exercise: ExerciseDefinition): string {
  if (exercise.animationPreset) return exercise.animationPreset;
  // Built-in IDs render their exact custom scene; unknown future IDs gracefully map by category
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
