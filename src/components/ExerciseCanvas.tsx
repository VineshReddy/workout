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

const W = 480;
const H = 310;
const FLOOR_Y = 278;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutSine(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * c) - 1) / 2;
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
  phaseProgress: number;
} {
  const holdEnd = Math.min(0.55, exertionRatio + 0.08);
  const returnEnd = 0.94;

  if (cycleT < exertionRatio) {
    const u = cycleT / exertionRatio;
    const p = easeInOutSine(u);
    return {
      p,
      glow: 0.25 + 0.75 * p,
      phase: 'exertion',
      phaseProgress: cycleT / holdEnd,
    };
  }
  if (cycleT < holdEnd) {
    return {
      p: 1,
      glow: 1,
      phase: 'exertion',
      phaseProgress: cycleT / holdEnd,
    };
  }
  if (cycleT < returnEnd) {
    const u = (cycleT - holdEnd) / (returnEnd - holdEnd);
    const p = 1 - easeInOutSine(u);
    return {
      p,
      glow: 0.14 + 0.52 * p,
      phase: 'return',
      phaseProgress: (cycleT - holdEnd) / (1 - holdEnd),
    };
  }
  return {
    p: 0,
    glow: 0.12,
    phase: 'return',
    phaseProgress: (cycleT - holdEnd) / (1 - holdEnd),
  };
}

// Drawing helpers
function drawBackdrop(ctx: CanvasRenderingContext2D) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0d0d11');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle technical grid
  ctx.strokeStyle = 'rgba(39, 39, 42, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 24; x < W; x += 32) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FLOOR_Y);
  }
  for (let y = 24; y < FLOOR_Y; y += 32) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();

  // Floor line
  const floorGrad = ctx.createLinearGradient(30, 0, W - 30, 0);
  floorGrad.addColorStop(0, 'rgba(39, 39, 42, 0)');
  floorGrad.addColorStop(0.2, '#3f3f46');
  floorGrad.addColorStop(0.8, '#3f3f46');
  floorGrad.addColorStop(1, 'rgba(39, 39, 42, 0)');
  ctx.strokeStyle = floorGrad;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, FLOOR_Y);
  ctx.lineTo(W - 24, FLOOR_Y);
  ctx.stroke();
}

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

function drawWeightStack(
  ctx: CanvasRenderingContext2D,
  x: number,
  bottomY: number,
  width: number,
  height: number,
  liftProgress: number,
  accent = '#06b6d4'
) {
  // Tower frame
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, x - 6, bottomY - height - 28, width + 12, height + 30, 6);
  ctx.stroke();

  // Guide rods
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + width * 0.25, bottomY - height - 24);
  ctx.lineTo(x + width * 0.25, bottomY);
  ctx.moveTo(x + width * 0.75, bottomY - height - 24);
  ctx.lineTo(x + width * 0.75, bottomY);
  ctx.stroke();

  // Base static plates
  const plateCount = 8;
  const plateH = 7;
  const gap = 2;
  const liftedCount = 4;
  const liftOffset = liftProgress * 34;

  for (let i = 0; i < plateCount; i++) {
    const isLifted = i >= plateCount - liftedCount;
    const py = bottomY - (i + 1) * (plateH + gap) - (isLifted ? liftOffset : 0);
    ctx.fillStyle = isLifted ? '#27272a' : '#18181b';
    ctx.strokeStyle = isLifted ? '#52525b' : '#27272a';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, x, py, width, plateH, 2);
    ctx.fill();
    ctx.stroke();

    if (i === plateCount - liftedCount) {
      // Pin selector highlight
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x + width * 0.5, py + plateH / 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPulleyWheel(ctx: CanvasRenderingContext2D, x: number, y: number, r = 8) {
  ctx.fillStyle = '#18181b';
  ctx.strokeStyle = '#71717a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#06b6d4';
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawCable(ctx: CanvasRenderingContext2D, points: Vec2[], activeGlow = 0) {
  ctx.save();
  ctx.strokeStyle = activeGlow > 0.45 ? '#22d3ee' : '#a1a1aa';
  ctx.lineWidth = 2;
  if (activeGlow > 0.5) {
    ctx.shadowColor = 'rgba(6, 182, 212, 0.5)';
    ctx.shadowBlur = 6;
  }
  ctx.beginPath();
  points.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawPad(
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
  ctx.fillStyle = '#27272a';
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMuscleGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  intensity: number,
  color: 'cyan' | 'emerald' = 'cyan',
  angle = 0
) {
  if (intensity <= 0.05) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const rgb = color === 'emerald' ? '16, 185, 129' : '6, 182, 212';
  const r = Math.max(rx, ry);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.65);
  grad.addColorStop(0, `rgba(${rgb}, ${Math.min(0.95, 0.35 + intensity * 0.6)})`);
  grad.addColorStop(0.55, `rgba(${rgb}, ${intensity * 0.35})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.6, ry * 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Core active fiber highlight
  ctx.fillStyle = `rgba(${rgb}, ${0.25 + intensity * 0.55})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  thickness: number,
  color = '#d4d4d8'
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawJoint(ctx: CanvasRenderingContext2D, pt: Vec2, r = 4.5, color = '#a1a1aa') {
  ctx.fillStyle = '#09090b';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawHead(ctx: CanvasRenderingContext2D, x: number, y: number, r = 13) {
  ctx.fillStyle = '#e4e4e7';
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawTorso(ctx: CanvasRenderingContext2D, hip: Vec2, shoulder: Vec2, thickness = 18) {
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = thickness;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hip.x, hip.y);
  ctx.lineTo(shoulder.x, shoulder.y);
  ctx.stroke();
}

function drawHandle(ctx: CanvasRenderingContext2D, x: number, y: number, glow = 0) {
  ctx.save();
  ctx.fillStyle = glow > 0.45 ? '#06b6d4' : '#71717a';
  if (glow > 0.45) {
    ctx.shadowColor = '#06b6d4';
    ctx.shadowBlur = 8;
  }
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Equipment-specific 14 upright exercise renderers
 */
function renderExerciseScene(
  ctx: CanvasRenderingContext2D,
  id: ExerciseDefinition['id'],
  p: number,
  glow: number
) {
  drawBackdrop(ctx);

  switch (id) {
    // 1. SEATED CHEST PRESS (Nautilus Multi-Press)
    case 'seated-chest-press': {
      // Weight stack behind seat
      drawWeightStack(ctx, 78, FLOOR_Y, 44, 150, p, '#06b6d4');

      // Machine frame
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(155, FLOOR_Y);
      ctx.lineTo(155, 84);
      ctx.lineTo(240, 84);
      ctx.moveTo(155, 206);
      ctx.lineTo(245, 206);
      ctx.moveTo(215, 206);
      ctx.lineTo(215, FLOOR_Y);
      ctx.stroke();

      // Seat + Backrest
      drawPad(ctx, 212, 198, 52, 14);
      drawPad(ctx, 180, 152, 14, 78, -0.05);

      // Pivoting press arm
      const pivot: Vec2 = { x: 215, y: 92 };
      const handleX = lerp(228, 308, p);
      const handleY = 148;
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y);
      ctx.lineTo(handleX - 6, handleY);
      ctx.stroke();
      drawPulleyWheel(ctx, pivot.x, pivot.y, 7);
      drawCable(ctx, [{ x: 100, y: 102 }, { x: 155, y: 86 }, pivot], glow);

      // Seated Figure
      const hip: Vec2 = { x: 204, y: 188 };
      const shoulder: Vec2 = { x: 196, y: 126 };
      const knee: Vec2 = { x: 262, y: 196 };
      const ankle: Vec2 = { x: 266, y: FLOOR_Y - 8 };

      drawLimb(ctx, hip, knee, 14, '#a1a1aa');
      drawLimb(ctx, knee, ankle, 11, '#a1a1aa');
      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 198, 96, 13);

      // Muscle highlights: Pecs (emerald) + Anterior Delts & Triceps (cyan)
      drawMuscleGlow(ctx, 210, 138, 16, 12, glow, 'emerald');
      drawMuscleGlow(ctx, 202, 124, 11, 10, glow * 0.85, 'cyan');

      // Arm IK to press handle
      const hand: Vec2 = { x: handleX, y: handleY };
      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 44, 42, 1);
      drawLimb(ctx, shoulder, elbow, 11, '#e4e4e7');
      drawLimb(ctx, elbow, hand, 10, '#e4e4e7');
      drawMuscleGlow(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2 + 4,
        11,
        7,
        glow * 0.75,
        'cyan'
      );
      drawJoint(ctx, shoulder, 4);
      drawJoint(ctx, elbow, 4);
      drawHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 2. SEATED SHOULDER PRESS (Nautilus Multi-Press)
    case 'seated-shoulder-press': {
      drawWeightStack(ctx, 78, FLOOR_Y, 44, 150, p, '#06b6d4');

      // Machine frame
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(155, FLOOR_Y);
      ctx.lineTo(155, 72);
      ctx.lineTo(222, 72);
      ctx.moveTo(155, 212);
      ctx.lineTo(248, 212);
      ctx.moveTo(216, 212);
      ctx.lineTo(216, FLOOR_Y);
      ctx.stroke();

      drawPad(ctx, 212, 204, 52, 14);
      drawPad(ctx, 184, 158, 14, 76);

      // Overhead lever arm
      const pivot: Vec2 = { x: 168, y: 120 };
      const hand: Vec2 = { x: lerp(218, 206, p), y: lerp(124, 56, p) };
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y);
      ctx.lineTo(hand.x, hand.y);
      ctx.stroke();
      drawPulleyWheel(ctx, pivot.x, pivot.y, 7);
      drawCable(ctx, [{ x: 100, y: 100 }, { x: 155, y: 74 }, pivot], glow);

      const hip: Vec2 = { x: 206, y: 194 };
      const shoulder: Vec2 = { x: 202, y: 132 };
      const knee: Vec2 = { x: 264, y: 202 };
      const ankle: Vec2 = { x: 268, y: FLOOR_Y - 8 };

      drawLimb(ctx, hip, knee, 14, '#a1a1aa');
      drawLimb(ctx, knee, ankle, 11, '#a1a1aa');
      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 204, 102, 13);

      // Deltoids glow
      drawMuscleGlow(ctx, shoulder.x + 2, shoulder.y - 3, 14, 13, glow, 'emerald');

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 40, 38, 1);
      drawLimb(ctx, shoulder, elbow, 11, '#e4e4e7');
      drawLimb(ctx, elbow, hand, 10, '#e4e4e7');
      drawMuscleGlow(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2,
        10,
        7,
        glow * 0.7,
        'cyan'
      );
      drawJoint(ctx, shoulder, 4);
      drawJoint(ctx, elbow, 4);
      drawHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 3. PEC FLY (Nautilus Pec Fly — upright front view)
    case 'pec-fly': {
      // Central Nautilus weight stack behind user
      drawWeightStack(ctx, 214, FLOOR_Y, 52, 148, p, '#10b981');

      // Overhead crossbar + cam pivots
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(132, 82);
      ctx.lineTo(348, 82);
      ctx.moveTo(155, 82);
      ctx.lineTo(155, FLOOR_Y);
      ctx.moveTo(325, 82);
      ctx.lineTo(325, FLOOR_Y);
      ctx.stroke();

      // Seat pad & vertical backrest
      drawPad(ctx, 240, 152, 34, 72);
      drawPad(ctx, 240, 204, 58, 14);

      // Seated front-facing figure
      const lHip: Vec2 = { x: 224, y: 196 };
      const rHip: Vec2 = { x: 256, y: 196 };
      const lKnee: Vec2 = { x: 210, y: 218 };
      const rKnee: Vec2 = { x: 270, y: 218 };
      drawLimb(ctx, lHip, lKnee, 13, '#a1a1aa');
      drawLimb(ctx, lKnee, { x: 212, y: FLOOR_Y - 8 }, 10, '#a1a1aa');
      drawLimb(ctx, rHip, rKnee, 13, '#a1a1aa');
      drawLimb(ctx, rKnee, { x: 268, y: FLOOR_Y - 8 }, 10, '#a1a1aa');

      // Torso (trapezoid front)
      ctx.fillStyle = '#e4e4e7';
      ctx.beginPath();
      ctx.moveTo(212, 126);
      ctx.lineTo(268, 126);
      ctx.lineTo(256, 198);
      ctx.lineTo(224, 198);
      ctx.closePath();
      ctx.fill();
      drawHead(ctx, 240, 95, 14);

      // Pec muscles glowing bilaterally
      drawMuscleGlow(ctx, 226, 142, 15, 11, glow, 'emerald');
      drawMuscleGlow(ctx, 254, 142, 15, 11, glow, 'emerald');

      // Sweeping fly arms
      const spreadX = lerp(94, 18, p);
      const handY = lerp(146, 154, p);
      const lHand: Vec2 = { x: 240 - spreadX, y: handY };
      const rHand: Vec2 = { x: 240 + spreadX, y: handY };

      // Machine vertical handles from overhead cams
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(155, 82);
      ctx.lineTo(lHand.x, 82);
      ctx.lineTo(lHand.x, lHand.y + 12);
      ctx.moveTo(325, 82);
      ctx.lineTo(rHand.x, 82);
      ctx.lineTo(rHand.x, rHand.y + 12);
      ctx.stroke();

      const lShoulder: Vec2 = { x: 214, y: 132 };
      const rShoulder: Vec2 = { x: 266, y: 132 };
      const lElbow: Vec2 = { x: lerp(176, 198, p), y: 152 };
      const rElbow: Vec2 = { x: lerp(304, 282, p), y: 152 };

      drawLimb(ctx, lShoulder, lElbow, 11, '#e4e4e7');
      drawLimb(ctx, lElbow, lHand, 10, '#e4e4e7');
      drawLimb(ctx, rShoulder, rElbow, 11, '#e4e4e7');
      drawLimb(ctx, rElbow, rHand, 10, '#e4e4e7');

      drawMuscleGlow(ctx, lShoulder.x, lShoulder.y, 10, 9, glow * 0.7, 'cyan');
      drawMuscleGlow(ctx, rShoulder.x, rShoulder.y, 10, 9, glow * 0.7, 'cyan');
      drawHandle(ctx, lHand.x, lHand.y, glow);
      drawHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 4. STANDING CABLE LATERAL RAISE (Matrix Functional Trainer - D-handle)
    case 'cable-lateral-raise': {
      // Matrix upright tower on left
      drawWeightStack(ctx, 64, FLOOR_Y, 40, 170, p, '#06b6d4');
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(126, 46);
      ctx.lineTo(126, FLOOR_Y);
      ctx.stroke();

      const lowPulley: Vec2 = { x: 132, y: 244 };
      drawPulleyWheel(ctx, lowPulley.x, lowPulley.y, 8);

      // Standing tall figure facing viewer
      const centerX = 256;
      const lFoot: Vec2 = { x: centerX - 18, y: FLOOR_Y - 6 };
      const rFoot: Vec2 = { x: centerX + 18, y: FLOOR_Y - 6 };
      drawLimb(ctx, { x: centerX - 12, y: 186 }, lFoot, 13, '#a1a1aa');
      drawLimb(ctx, { x: centerX + 12, y: 186 }, rFoot, 13, '#a1a1aa');

      ctx.fillStyle = '#e4e4e7';
      ctx.beginPath();
      ctx.moveTo(centerX - 24, 112);
      ctx.lineTo(centerX + 24, 112);
      ctx.lineTo(centerX + 16, 188);
      ctx.lineTo(centerX - 16, 188);
      ctx.closePath();
      ctx.fill();
      drawHead(ctx, centerX, 82, 13);

      // Stabilizing left arm holding upright / hip
      drawLimb(ctx, { x: centerX - 24, y: 118 }, { x: centerX - 38, y: 158 }, 10, '#a1a1aa');
      drawLimb(ctx, { x: centerX - 38, y: 158 }, { x: centerX - 20, y: 180 }, 9, '#a1a1aa');

      // Working right arm abducting out to shoulder height
      const rShoulder: Vec2 = { x: centerX + 24, y: 118 };
      const armAngle = lerp(Math.PI * 0.56, -0.04, p); // downward across -> horizontal
      const armLen = 78;
      const rElbow: Vec2 = {
        x: rShoulder.x + Math.cos(armAngle) * 40,
        y: rShoulder.y + Math.sin(armAngle) * 40,
      };
      const rHand: Vec2 = {
        x: rShoulder.x + Math.cos(armAngle - 0.08) * armLen,
        y: rShoulder.y + Math.sin(armAngle - 0.08) * armLen,
      };

      // Cable crosses smoothly from low pulley to D-handle
      drawCable(ctx, [{ x: 84, y: 110 }, { x: 126, y: 58 }, lowPulley, rHand], glow);

      // Glowing lateral delt!
      drawMuscleGlow(ctx, rShoulder.x + 5, rShoulder.y - 2, 15, 13, glow, 'emerald');
      drawMuscleGlow(ctx, rShoulder.x - 4, rShoulder.y - 10, 10, 7, glow * 0.55, 'cyan');

      drawLimb(ctx, rShoulder, rElbow, 11, '#e4e4e7');
      drawLimb(ctx, rElbow, rHand, 10, '#e4e4e7');
      drawJoint(ctx, rShoulder, 4);
      drawJoint(ctx, rElbow, 4);
      drawHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 5. LAT PULLDOWN (Matrix Functional Trainer - overhead pulley)
    case 'lat-pulldown': {
      // Matrix column on left + overhead arm
      drawWeightStack(ctx, 64, FLOOR_Y, 40, 168, p, '#06b6d4');
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(126, 40);
      ctx.lineTo(126, FLOOR_Y);
      ctx.moveTo(126, 44);
      ctx.lineTo(266, 44);
      ctx.stroke();

      const topPulley: Vec2 = { x: 256, y: 52 };
      drawPulleyWheel(ctx, 126, 48, 7);
      drawPulleyWheel(ctx, topPulley.x, topPulley.y, 8);

      // Bench seat + thigh hold pad
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(256, 212);
      ctx.lineTo(256, FLOOR_Y);
      ctx.stroke();
      drawPad(ctx, 256, 206, 56, 14);

      // Seated figure facing front-3/4
      const cx = 256;
      drawLimb(ctx, { x: cx - 12, y: 202 }, { x: cx - 26, y: 224 }, 13, '#a1a1aa');
      drawLimb(ctx, { x: cx - 26, y: 224 }, { x: cx - 24, y: FLOOR_Y - 6 }, 10, '#a1a1aa');
      drawLimb(ctx, { x: cx + 12, y: 202 }, { x: cx + 26, y: 224 }, 13, '#a1a1aa');
      drawLimb(ctx, { x: cx + 26, y: 224 }, { x: cx + 24, y: FLOOR_Y - 6 }, 10, '#a1a1aa');

      ctx.fillStyle = '#e4e4e7';
      ctx.beginPath();
      ctx.moveTo(cx - 26, 128);
      ctx.lineTo(cx + 26, 128);
      ctx.lineTo(cx + 16, 200);
      ctx.lineTo(cx - 16, 200);
      ctx.closePath();
      ctx.fill();
      drawHead(ctx, cx, 98, 13);

      // Glowing Lats on both sides of torso
      drawMuscleGlow(ctx, cx - 22, 156, 12, 22, glow, 'emerald', 0.15);
      drawMuscleGlow(ctx, cx + 22, 156, 12, 22, glow, 'emerald', -0.15);

      // Pulldown bar descending smoothly to upper chest
      const barY = lerp(74, 134, p);
      drawCable(ctx, [{ x: 84, y: 108 }, { x: 126, y: 48 }, topPulley, { x: cx, y: barY }], glow);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 58, barY + 6);
      ctx.lineTo(cx - 38, barY);
      ctx.lineTo(cx + 38, barY);
      ctx.lineTo(cx + 58, barY + 6);
      ctx.stroke();

      const lHand: Vec2 = { x: cx - 50, y: barY + 4 };
      const rHand: Vec2 = { x: cx + 50, y: barY + 4 };
      const lShoulder: Vec2 = { x: cx - 24, y: 132 };
      const rShoulder: Vec2 = { x: cx + 24, y: 132 };

      const lElbow = solveIK(lShoulder.x, lShoulder.y, lHand.x, lHand.y, 40, 38, -1);
      const rElbow = solveIK(rShoulder.x, rShoulder.y, rHand.x, rHand.y, 40, 38, 1);

      drawLimb(ctx, lShoulder, lElbow, 11, '#e4e4e7');
      drawLimb(ctx, lElbow, lHand, 10, '#e4e4e7');
      drawLimb(ctx, rShoulder, rElbow, 11, '#e4e4e7');
      drawLimb(ctx, rElbow, rHand, 10, '#e4e4e7');

      drawMuscleGlow(
        ctx,
        (lShoulder.x + lElbow.x) / 2,
        (lShoulder.y + lElbow.y) / 2,
        9,
        7,
        glow * 0.65,
        'cyan'
      );
      drawMuscleGlow(
        ctx,
        (rShoulder.x + rElbow.x) / 2,
        (rShoulder.y + rElbow.y) / 2,
        9,
        7,
        glow * 0.65,
        'cyan'
      );
      drawHandle(ctx, lHand.x, lHand.y, glow);
      drawHandle(ctx, rHand.x, rHand.y, glow);
      break;
    }

    // 6. SEATED / STANDING CABLE ROW (Matrix Functional Trainer - V-bar / D-handles)
    case 'cable-row': {
      drawWeightStack(ctx, 64, FLOOR_Y, 40, 170, p, '#06b6d4');
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(126, 46);
      ctx.lineTo(126, FLOOR_Y);
      ctx.stroke();

      const midPulley: Vec2 = { x: 132, y: 158 };
      drawPulleyWheel(ctx, midPulley.x, midPulley.y, 8);

      // Upright seated stool/bench
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(318, 212);
      ctx.lineTo(318, FLOOR_Y);
      ctx.stroke();
      drawPad(ctx, 318, 206, 54, 14);

      // Upright seated athlete facing left toward Matrix column
      const hip: Vec2 = { x: 318, y: 196 };
      const shoulder: Vec2 = { x: 318 + lerp(-4, 4, p), y: 132 };
      const knee: Vec2 = { x: 262, y: 204 };
      const ankle: Vec2 = { x: 254, y: FLOOR_Y - 8 };

      drawLimb(ctx, hip, knee, 14, '#a1a1aa');
      drawLimb(ctx, knee, ankle, 11, '#a1a1aa');
      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, shoulder.x, shoulder.y - 30, 13);

      // Glowing Mid-Back & Lats
      drawMuscleGlow(ctx, shoulder.x + 8, shoulder.y + 18, 14, 18, glow, 'emerald');
      drawMuscleGlow(ctx, shoulder.x + 10, shoulder.y + 4, 11, 10, glow * 0.75, 'cyan');

      // Handle pulling horizontally into lower ribs
      const hand: Vec2 = { x: lerp(234, 304, p), y: 158 };
      drawCable(ctx, [{ x: 84, y: 112 }, { x: 126, y: 58 }, midPulley, hand], glow);

      const elbow = solveIK(shoulder.x, shoulder.y, hand.x, hand.y, 44, 42, -1);
      drawLimb(ctx, shoulder, elbow, 11, '#e4e4e7');
      drawLimb(ctx, elbow, hand, 10, '#e4e4e7');
      drawMuscleGlow(
        ctx,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2,
        9,
        7,
        glow * 0.6,
        'cyan'
      );
      drawJoint(ctx, shoulder, 4);
      drawJoint(ctx, elbow, 4);
      drawHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 7. REAR DELT FLY (Nautilus Rear Delt — seated upright facing chest pad)
    case 'rear-delt-fly': {
      drawWeightStack(ctx, 74, FLOOR_Y, 44, 152, p, '#06b6d4');

      // Machine frame + chest pad facing left
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(154, 72);
      ctx.lineTo(154, FLOOR_Y);
      ctx.moveTo(154, 72);
      ctx.lineTo(276, 72);
      ctx.moveTo(268, 212);
      ctx.lineTo(268, FLOOR_Y);
      ctx.stroke();

      drawPad(ctx, 224, 152, 14, 66); // Chest pad
      drawPad(ctx, 268, 206, 52, 14); // Seat

      const pivot: Vec2 = { x: 222, y: 80 };
      drawPulleyWheel(ctx, pivot.x, pivot.y, 7);
      drawCable(ctx, [{ x: 96, y: 102 }, { x: 154, y: 74 }, pivot], glow);

      // Seated athlete facing left against chest pad
      const hip: Vec2 = { x: 266, y: 196 };
      const shoulder: Vec2 = { x: 252, y: 132 };
      const knee: Vec2 = { x: 214, y: 208 };
      const ankle: Vec2 = { x: 212, y: FLOOR_Y - 8 };

      drawLimb(ctx, hip, knee, 14, '#a1a1aa');
      drawLimb(ctx, knee, ankle, 11, '#a1a1aa');
      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 248, 100, 13);

      // Sweeping arm from front (left) wide & back (right)
      const hand: Vec2 = { x: lerp(176, 306, p), y: lerp(136, 142, p) };
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y);
      ctx.lineTo(hand.x, 80);
      ctx.lineTo(hand.x, hand.y + 10);
      ctx.stroke();

      // Rear delt & rhomboid glow
      drawMuscleGlow(ctx, shoulder.x + 8, shoulder.y + 2, 14, 12, glow, 'emerald');
      drawMuscleGlow(ctx, shoulder.x + 12, shoulder.y + 16, 12, 11, glow * 0.75, 'cyan');

      const elbow: Vec2 = { x: lerp(212, 286, p), y: lerp(138, 146, p) };
      drawLimb(ctx, shoulder, elbow, 11, '#e4e4e7');
      drawLimb(ctx, elbow, hand, 10, '#e4e4e7');
      drawJoint(ctx, shoulder, 4);
      drawJoint(ctx, elbow, 4);
      drawHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 8. CABLE BICEP CURL (Matrix Functional Trainer - curl bar / D-handles)
    case 'cable-bicep-curl': {
      drawWeightStack(ctx, 64, FLOOR_Y, 40, 170, p, '#06b6d4');
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(126, 46);
      ctx.lineTo(126, FLOOR_Y);
      ctx.stroke();

      const lowPulley: Vec2 = { x: 132, y: 248 };
      drawPulleyWheel(ctx, lowPulley.x, lowPulley.y, 8);

      // Standing tall facing left
      const hip: Vec2 = { x: 296, y: 184 };
      const shoulder: Vec2 = { x: 298, y: 114 };
      const knee: Vec2 = { x: 294, y: 232 };
      const ankle: Vec2 = { x: 298, y: FLOOR_Y - 6 };

      drawLimb(ctx, hip, knee, 14, '#a1a1aa');
      drawLimb(ctx, knee, ankle, 11, '#a1a1aa');
      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 296, 82, 13);

      // Upper arm pinned by ribs; forearm curls smoothly upward
      const elbow: Vec2 = { x: 290, y: 158 };
      const curlAngle = lerp(Math.PI * 0.62, -Math.PI * 0.68, p); // down-left -> up toward shoulder
      const forearmLen = 42;
      const hand: Vec2 = {
        x: elbow.x + Math.cos(curlAngle) * forearmLen,
        y: elbow.y + Math.sin(curlAngle) * forearmLen,
      };

      drawCable(ctx, [{ x: 84, y: 112 }, { x: 126, y: 58 }, lowPulley, hand], glow);

      // Glowing Biceps + Forearm
      drawMuscleGlow(ctx, 286, 138, 12, 16, glow, 'emerald');
      drawMuscleGlow(
        ctx,
        (elbow.x + hand.x) / 2,
        (elbow.y + hand.y) / 2,
        9,
        8,
        glow * 0.55,
        'cyan'
      );

      drawLimb(ctx, shoulder, elbow, 12, '#e4e4e7');
      drawLimb(ctx, elbow, hand, 10, '#e4e4e7');
      drawJoint(ctx, shoulder, 4);
      drawJoint(ctx, elbow, 4);
      drawHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 9. ROPE TRICEP PUSHDOWN (Matrix Functional Trainer - rope)
    case 'rope-tricep-pushdown': {
      drawWeightStack(ctx, 64, FLOOR_Y, 40, 170, p, '#06b6d4');
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(126, 42);
      ctx.lineTo(126, FLOOR_Y);
      ctx.moveTo(126, 46);
      ctx.lineTo(202, 46);
      ctx.stroke();

      const highPulley: Vec2 = { x: 196, y: 54 };
      drawPulleyWheel(ctx, 126, 48, 7);
      drawPulleyWheel(ctx, highPulley.x, highPulley.y, 8);

      // Standing upright facing left
      const hip: Vec2 = { x: 268, y: 184 };
      const shoulder: Vec2 = { x: 264, y: 114 };
      const knee: Vec2 = { x: 264, y: 232 };
      const ankle: Vec2 = { x: 268, y: FLOOR_Y - 6 };

      drawLimb(ctx, hip, knee, 14, '#a1a1aa');
      drawLimb(ctx, knee, ankle, 11, '#a1a1aa');
      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 260, 82, 13);

      // Elbows tucked by ribs; forearm presses rope downward
      const elbow: Vec2 = { x: 254, y: 158 };
      const angle = lerp(-Math.PI * 0.72, Math.PI * 0.48, p);
      const hand: Vec2 = {
        x: elbow.x + Math.cos(angle) * 42,
        y: elbow.y + Math.sin(angle) * 42,
      };

      // Cable + braided rope attachment
      const ropeKnot: Vec2 = { x: hand.x - 4, y: hand.y - 16 };
      drawCable(ctx, [{ x: 84, y: 108 }, { x: 126, y: 48 }, highPulley, ropeKnot], glow);
      ctx.strokeStyle = '#e4e4e7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ropeKnot.x, ropeKnot.y);
      ctx.lineTo(hand.x, hand.y + 4);
      ctx.stroke();

      // Glowing Triceps on back of upper arm
      drawMuscleGlow(ctx, 264, 138, 12, 17, glow, 'emerald');

      drawLimb(ctx, shoulder, elbow, 12, '#e4e4e7');
      drawLimb(ctx, elbow, hand, 10, '#e4e4e7');
      drawJoint(ctx, shoulder, 4);
      drawJoint(ctx, elbow, 4);
      drawHandle(ctx, hand.x, hand.y, glow);
      break;
    }

    // 10. LEG PRESS (Nautilus Leg Press)
    case 'leg-press': {
      drawWeightStack(ctx, 376, FLOOR_Y, 44, 150, p, '#10b981');

      // Horizontal sled track & machine frame
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(88, 244);
      ctx.lineTo(356, 244);
      ctx.moveTo(116, 244);
      ctx.lineTo(116, FLOOR_Y);
      ctx.moveTo(334, 244);
      ctx.lineTo(334, FLOOR_Y);
      ctx.stroke();

      // Seat moves slightly or footplate moves — Nautilus seated leg press sled travels smoothly
      const plateX = lerp(266, 326, p);
      // Footplate
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(plateX, 146);
      ctx.lineTo(plateX, 236);
      ctx.moveTo(plateX, 224);
      ctx.lineTo(plateX, 244);
      ctx.stroke();
      drawCable(
        ctx,
        [
          { x: plateX, y: 234 },
          { x: 356, y: 234 },
          { x: 398, y: 108 },
        ],
        glow
      );

      // Seat & supportive backrest
      drawPad(ctx, 158, 224, 58, 14);
      drawPad(ctx, 124, 178, 15, 78, -0.22);

      // Seated athlete
      const hip: Vec2 = { x: 158, y: 212 };
      const shoulder: Vec2 = { x: 136, y: 152 };
      const foot: Vec2 = { x: plateX - 6, y: 192 };

      const knee = solveIK(hip.x, hip.y, foot.x, foot.y, 72, 68, -1);

      drawTorso(ctx, hip, shoulder, 20);
      drawHead(ctx, 130, 120, 13);
      // Hands gripping side handles
      drawLimb(ctx, shoulder, { x: 152, y: 194 }, 10, '#a1a1aa');
      drawLimb(ctx, { x: 152, y: 194 }, { x: 174, y: 214 }, 9, '#a1a1aa');

      // Glowing Quads + Glutes
      drawMuscleGlow(
        ctx,
        (hip.x + knee.x) / 2,
        (hip.y + knee.y) / 2 - 6,
        24,
        13,
        glow,
        'emerald',
        Math.atan2(knee.y - hip.y, knee.x - hip.x)
      );
      drawMuscleGlow(ctx, hip.x - 8, hip.y + 2, 14, 12, glow * 0.75, 'cyan');

      drawLimb(ctx, hip, knee, 16, '#e4e4e7');
      drawLimb(ctx, knee, foot, 13, '#e4e4e7');
      drawJoint(ctx, hip, 4);
      drawJoint(ctx, knee, 5);
      drawHandle(ctx, foot.x, foot.y, glow);
      break;
    }

    // 11. CALF RAISE (Nautilus Leg Press / Calf Raise)
    case 'calf-raise': {
      drawWeightStack(ctx, 376, FLOOR_Y, 44, 150, p, '#10b981');

      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(88, 244);
      ctx.lineTo(356, 244);
      ctx.moveTo(116, 244);
      ctx.lineTo(116, FLOOR_Y);
      ctx.moveTo(334, 244);
      ctx.lineTo(334, FLOOR_Y);
      ctx.stroke();

      // Subtle sled travel driven by ankle plantar flexion
      const plateX = lerp(304, 326, p);
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(plateX, 152);
      ctx.lineTo(plateX, 236);
      ctx.stroke();
      drawCable(
        ctx,
        [
          { x: plateX, y: 234 },
          { x: 356, y: 234 },
          { x: 398, y: 108 },
        ],
        glow
      );

      drawPad(ctx, 158, 224, 58, 14);
      drawPad(ctx, 124, 178, 15, 78, -0.22);

      const hip: Vec2 = { x: 158, y: 212 };
      const shoulder: Vec2 = { x: 136, y: 152 };
      const knee: Vec2 = { x: 226, y: 204 };
      const ankle: Vec2 = { x: 292, y: 210 };
      const toe: Vec2 = { x: plateX - 4, y: lerp(194, 224, p) };

      drawTorso(ctx, hip, shoulder, 20);
      drawHead(ctx, 130, 120, 13);
      drawLimb(ctx, shoulder, { x: 156, y: 208 }, 10, '#a1a1aa');

      // Glowing Calf (Gastrocnemius & Soleus)
      drawMuscleGlow(ctx, (knee.x + ankle.x) / 2, (knee.y + ankle.y) / 2 + 8, 22, 11, glow, 'emerald');

      drawLimb(ctx, hip, knee, 16, '#d4d4d8');
      drawLimb(ctx, knee, ankle, 13, '#e4e4e7');
      drawLimb(ctx, ankle, toe, 10, '#22d3ee');
      drawJoint(ctx, knee, 4.5);
      drawJoint(ctx, ankle, 4.5, '#06b6d4');
      break;
    }

    // 12. LEG EXTENSION (Nautilus Leg Extension)
    case 'leg-extension': {
      drawWeightStack(ctx, 84, FLOOR_Y, 44, 150, p, '#06b6d4');

      // Machine frame
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(164, 198);
      ctx.lineTo(258, 198);
      ctx.moveTo(192, 198);
      ctx.lineTo(192, FLOOR_Y);
      ctx.moveTo(254, 198);
      ctx.lineTo(254, FLOOR_Y);
      ctx.stroke();

      drawPad(ctx, 212, 190, 62, 14);
      drawPad(ctx, 174, 144, 14, 74, -0.12);

      // Seated athlete
      const hip: Vec2 = { x: 196, y: 180 };
      const shoulder: Vec2 = { x: 186, y: 120 };
      const knee: Vec2 = { x: 254, y: 184 };

      // Extending lower leg from 90deg down -> straight horizontal
      const legAngle = lerp(Math.PI * 0.54, 0.04, p);
      const shinLen = 68;
      const ankle: Vec2 = {
        x: knee.x + Math.cos(legAngle) * shinLen,
        y: knee.y + Math.sin(legAngle) * shinLen,
      };

      // Pivoting machine lever arm + shin roller pad
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(knee.x, knee.y);
      ctx.lineTo(ankle.x + 4, ankle.y);
      ctx.stroke();
      drawPulleyWheel(ctx, knee.x, knee.y, 7);
      drawCable(ctx, [{ x: 106, y: 108 }, { x: 164, y: 198 }, knee], glow);

      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 184, 90, 13);
      drawLimb(ctx, shoulder, { x: 204, y: 174 }, 10, '#a1a1aa');

      // Glowing Quadriceps along top of thigh
      drawMuscleGlow(ctx, 224, 174, 24, 12, glow, 'emerald');

      drawLimb(ctx, hip, knee, 16, '#e4e4e7');
      drawLimb(ctx, knee, ankle, 13, '#e4e4e7');
      drawJoint(ctx, knee, 4.5);
      // Roller pad on front of shin
      drawHandle(ctx, ankle.x + Math.sin(legAngle) * 8, ankle.y - Math.cos(legAngle) * 8, glow);
      break;
    }

    // 13. SEATED LEG CURL (Nautilus Leg Curl)
    case 'seated-leg-curl': {
      drawWeightStack(ctx, 84, FLOOR_Y, 44, 150, p, '#06b6d4');

      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(164, 198);
      ctx.lineTo(258, 198);
      ctx.moveTo(192, 198);
      ctx.lineTo(192, FLOOR_Y);
      ctx.moveTo(254, 198);
      ctx.lineTo(254, FLOOR_Y);
      ctx.stroke();

      drawPad(ctx, 212, 190, 62, 14);
      drawPad(ctx, 174, 144, 14, 74, -0.08);

      const hip: Vec2 = { x: 196, y: 180 };
      const shoulder: Vec2 = { x: 188, y: 120 };
      const knee: Vec2 = { x: 254, y: 184 };

      // Curling lower leg from extended -> tucked under seat
      const legAngle = lerp(0.14, Math.PI * 0.66, p);
      const shinLen = 68;
      const ankle: Vec2 = {
        x: knee.x + Math.cos(legAngle) * shinLen,
        y: knee.y + Math.sin(legAngle) * shinLen,
      };

      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(knee.x, knee.y);
      ctx.lineTo(ankle.x, ankle.y);
      ctx.stroke();
      drawPulleyWheel(ctx, knee.x, knee.y, 7);
      drawCable(ctx, [{ x: 106, y: 108 }, { x: 164, y: 198 }, knee], glow);

      drawTorso(ctx, hip, shoulder, 19);
      drawHead(ctx, 186, 90, 13);
      drawLimb(ctx, shoulder, { x: 214, y: 162 }, 10, '#a1a1aa');

      // Glowing Hamstrings on underside of thigh
      drawMuscleGlow(ctx, 224, 191, 24, 11, glow, 'emerald');

      drawLimb(ctx, hip, knee, 16, '#e4e4e7');
      drawLimb(ctx, knee, ankle, 13, '#e4e4e7');
      // Lap bolster securing thighs
      drawPad(ctx, 234, 168, 22, 12);
      drawJoint(ctx, knee, 4.5);
      // Lower roller pad behind ankle
      drawHandle(ctx, ankle.x - Math.sin(legAngle) * 8, ankle.y + Math.cos(legAngle) * 8, glow);
      break;
    }

    // 14. LOWER BACK EXTENSION (Nautilus Lower Back — upright seated hip hinge)
    case 'lower-back-extension': {
      drawWeightStack(ctx, 82, FLOOR_Y, 44, 150, p, '#10b981');

      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(168, 206);
      ctx.lineTo(290, 206);
      ctx.moveTo(212, 206);
      ctx.lineTo(212, FLOOR_Y);
      ctx.moveTo(286, 206);
      ctx.lineTo(286, FLOOR_Y);
      ctx.stroke();

      drawPad(ctx, 220, 198, 56, 14); // Seat
      drawPad(ctx, 286, 248, 24, 10, -0.3); // Footrest

      const hip: Vec2 = { x: 218, y: 188 };
      const knee: Vec2 = { x: 268, y: 202 };
      const foot: Vec2 = { x: 284, y: 244 };

      // Slight controlled forward lean -> tall upright extension (strictly seated upright, no crunch)
      const torsoAngle = lerp(-Math.PI * 0.36, -Math.PI * 0.56, p);
      const torsoLen = 64;
      const shoulder: Vec2 = {
        x: hip.x + Math.cos(torsoAngle) * torsoLen,
        y: hip.y + Math.sin(torsoAngle) * torsoLen,
      };
      const padPos: Vec2 = {
        x: hip.x + Math.cos(torsoAngle) * 48 - 12,
        y: hip.y + Math.sin(torsoAngle) * 48,
      };

      // Back roller lever arm from hip pivot
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(hip.x - 10, hip.y);
      ctx.lineTo(padPos.x, padPos.y);
      ctx.stroke();
      drawPulleyWheel(ctx, hip.x - 10, hip.y, 7);
      drawCable(ctx, [{ x: 104, y: 108 }, { x: 168, y: 206 }, { x: hip.x - 10, y: hip.y }], glow);
      drawHandle(ctx, padPos.x, padPos.y, glow);

      drawLimb(ctx, hip, knee, 15, '#a1a1aa');
      drawLimb(ctx, knee, foot, 12, '#a1a1aa');

      // Glowing Erector Spinae & Glutes
      drawMuscleGlow(
        ctx,
        (hip.x + shoulder.x) / 2 - 8,
        (hip.y + shoulder.y) / 2 + 8,
        11,
        22,
        glow,
        'emerald',
        torsoAngle + Math.PI / 2
      );
      drawMuscleGlow(ctx, hip.x - 6, hip.y + 4, 12, 10, glow * 0.65, 'cyan');

      drawTorso(ctx, hip, shoulder, 19);
      drawHead(
        ctx,
        shoulder.x + Math.cos(torsoAngle) * 28,
        shoulder.y + Math.sin(torsoAngle) * 28,
        13
      );
      // Hands resting on side handles
      drawLimb(ctx, shoulder, { x: 222, y: 174 }, 10, '#d4d4d8');
      drawJoint(ctx, hip, 4.5);
      break;
    }
  }

  // Subtle corner apparatus badge
  ctx.fillStyle = 'rgba(24, 24, 27, 0.8)';
  drawRoundedRect(ctx, 12, 12, 168, 24, 6);
  ctx.fill();
  ctx.strokeStyle = '#27272a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 10px Inter, system-ui, sans-serif';
  ctx.fillText('60FPS FORM VISUALIZER', 22, 27);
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

  // Reset phase gently when switching exercise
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
      // Clamp dt to avoid jumps after tab backgrounding
      const dt = Math.min(0.05, Math.max(0, rawDt));

      if (isPlaying) {
        elapsedRef.current =
          (elapsedRef.current + dt * speed) % exercise.cycleDurationSec;
      }

      const cycleT = elapsedRef.current / exercise.cycleDurationSec;
      const { p, glow, phase, phaseProgress } = computeCycleState(
        cycleT,
        exercise.exertionRatio
      );

      renderExerciseScene(ctx, exercise.id, p, glow);

      // Update React breathing bar smoothly (~24fps is plenty for DOM bar, zero GC pressure)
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

    // Always draw at least one immediate frame (including when paused)
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      lastTsRef.current = null;
    };
  }, [exercise.id, exercise.cycleDurationSec, exercise.exertionRatio, isPlaying, speed]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-auto block rounded-xl border border-[#27272a] bg-[#09090b]"
      style={{ aspectRatio: `${W} / ${H}` }}
      aria-label={`Animated exercise demonstration for ${exercise.name}`}
    />
  );
};
