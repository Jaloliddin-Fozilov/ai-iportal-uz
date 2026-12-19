'use client';

import type { StudioBeat, StudioProject } from './types';
import type { StudioTemplateId } from './templates';
import { pickLottiePresetForBeat } from './lottiePresets';

export interface ReferenceRenderContext {
  ctx: CanvasRenderingContext2D;
  project: StudioProject;
  beat: StudioBeat;
  beatIdx: number;
  totalBeats: number;
  tSec: number;
  totalDur: number;
  localT: number;
  beatProg: number;
  W: number;
  H: number;
  isVert: boolean;
  vScale: number;
  beatImg?: HTMLImageElement;
  logoImg?: HTMLImageElement;
  drawLottie?: (cx: number, cy: number, size: number, fallbackPreset?: string) => boolean;
}

const REFERENCE_IDS = new Set<StudioTemplateId>([
  'emerald-tech-explainer',
  'crimson-editorial-reels',
  'top-ranking-board',
  'anthropic-saas-motion',
  'cad-brand-blueprint',
  'tower-stats-3d',
]);

export function isReferenceTemplate(id?: string | null): boolean {
  return Boolean(id && REFERENCE_IDS.has(id as StudioTemplateId));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function rr(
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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1
) {
  const mw = img.naturalWidth || w;
  const mh = img.naturalHeight || h;
  const sc = Math.max(w / mw, h / mh) * zoom;
  const dw = mw * sc;
  const dh = mh * sc;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** Draw headline where the final 1-2 keywords glow in accent color (like v5 & v3!) */
function drawDualColorHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  baseColor: string,
  accentColor: string,
  fontFamily: string,
  accentItalic = false,
  accentFontFamily?: string
): number {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return y;
  const highlightStart = Math.max(1, words.length - (words.length >= 4 ? 2 : 1));

  ctx.font = `800 ${Math.round(fontSize)}px ${fontFamily}`;
  const lines: { text: string; idx: number }[][] = [];
  let row: { text: string; idx: number }[] = [];
  let rowW = 0;
  const spaceW = ctx.measureText(' ').width;

  words.forEach((word, idx) => {
    const isAcc = idx >= highlightStart;
    ctx.font = `${isAcc && accentItalic ? 'italic ' : ''}800 ${Math.round(fontSize)}px ${
      isAcc && accentFontFamily ? accentFontFamily : fontFamily
    }`;
    const ww = ctx.measureText(word).width;
    if (row.length && rowW + spaceW + ww > maxWidth) {
      lines.push(row);
      row = [{ text: word, idx }];
      rowW = ww;
    } else {
      row.push({ text: word, idx });
      rowW += (row.length > 1 ? spaceW : 0) + ww;
    }
  });
  if (row.length) lines.push(row);

  const lineH = fontSize * 1.18;
  lines.slice(0, 3).forEach((ln, li) => {
    let totalW = 0;
    const widths = ln.map((item) => {
      const isAcc = item.idx >= highlightStart;
      ctx.font = `${isAcc && accentItalic ? 'italic ' : ''}800 ${Math.round(fontSize)}px ${
        isAcc && accentFontFamily ? accentFontFamily : fontFamily
      }`;
      const w = ctx.measureText(item.text).width;
      totalW += w;
      return w;
    });
    totalW += Math.max(0, ln.length - 1) * spaceW;

    let cursorX = cx - totalW / 2;
    const ly = y + li * lineH;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ln.forEach((item, wi) => {
      const isAcc = item.idx >= highlightStart;
      ctx.font = `${isAcc && accentItalic ? 'italic ' : ''}800 ${Math.round(fontSize)}px ${
        isAcc && accentFontFamily ? accentFontFamily : fontFamily
      }`;
      ctx.fillStyle = isAcc ? accentColor : baseColor;
      ctx.fillText(item.text, cursorX, ly);
      cursorX += widths[wi] + spaceW;
    });
  });

  return y + Math.min(3, lines.length) * lineH;
}

/** Stroked chunky Reels headline (like v1 & v2!) */
function drawStrokedHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  fill: string,
  stroke = '#090d16',
  strokeWidth = 8
): number {
  ctx.font = `900 ${Math.round(fontSize)}px "Inter", "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  const lines = wrapLines(ctx, text.toUpperCase(), maxWidth, 2);
  lines.forEach((ln, i) => {
    const ly = y + i * (fontSize * 1.12);
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = stroke;
    ctx.strokeText(ln, cx, ly);
    ctx.fillStyle = fill;
    ctx.fillText(ln, cx, ly);
  });
  return y + lines.length * (fontSize * 1.12);
}

/** Draw realistic macOS window mockup frame (v3, v5, v6) */
function drawMacWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  dark: boolean,
  vScale: number
) {
  ctx.save();
  ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 36 * vScale;
  ctx.shadowOffsetY = 16 * vScale;
  rr(ctx, x, y, w, h, 18 * vScale);
  ctx.fillStyle = dark ? '#0d1512' : '#ffffff';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = dark ? 'rgba(52, 211, 153, 0.25)' : 'rgba(15, 23, 42, 0.12)';
  ctx.stroke();

  // Top bar traffic lights
  const barH = 38 * vScale;
  const dotY = y + barH / 2;
  const dotColors = ['#ef4444', '#f59e0b', '#22c55e'];
  dotColors.forEach((col, i) => {
    ctx.beginPath();
    ctx.arc(x + (22 + i * 18) * vScale, dotY, 5.2 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  });

  if (title) {
    ctx.font = `700 ${Math.round(14 * vScale)}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = dark ? '#fbbf24' : '#334155';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, x + 78 * vScale, dotY);
  }

  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + barH);
  ctx.lineTo(x + w, y + barH);
  ctx.stroke();
  ctx.restore();
}

/** Interactive typing Comment CTA Pill (v2, v3, v6) */
function drawCommentCtaBar(
  ctx: CanvasRenderingContext2D,
  keyword: string,
  cx: number,
  y: number,
  w: number,
  localT: number,
  vScale: number,
  accent: string,
  dark = false
) {
  const h = 58 * vScale;
  const x = cx - w / 2;
  const cleanKw = (keyword || 'START').slice(0, 18);
  const chars = Math.min(cleanKw.length, Math.max(1, Math.floor((localT / 1.1) * cleanKw.length)));
  const typed = cleanKw.slice(0, chars);
  const cursorOn = Math.floor(localT * 3) % 2 === 0;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 24 * vScale;
  ctx.shadowOffsetY = 10 * vScale;
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = dark ? '#181c24' : '#ffffff';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.12)';
  ctx.stroke();

  // Avatar dot
  ctx.beginPath();
  ctx.arc(x + 28 * vScale, y + h / 2, 16 * vScale, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  // Typed text + cursor
  ctx.font = `700 ${Math.round(20 * vScale)}px "Inter", system-ui, sans-serif`;
  ctx.fillStyle = dark ? '#ffffff' : '#111827';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${typed}${cursorOn ? '|' : ''}`, x + 58 * vScale, y + h / 2);

  // Send button circle
  const done = chars >= cleanKw.length;
  ctx.beginPath();
  ctx.arc(x + w - 28 * vScale, y + h / 2, 18 * vScale, 0, Math.PI * 2);
  ctx.fillStyle = done ? '#22c55e' : accent;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(16 * vScale)}px "Inter", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(done ? '✓' : '➤', x + w - 28 * vScale, y + h / 2 + 1);
  ctx.restore();
}

/** Hand-drawn marker oval around a rectangle (like v3 green circle!) */
function drawHandDrawnCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  prog: number,
  color: string,
  vScale: number
) {
  const p = clamp(prog, 0, 1);
  if (p <= 0.02) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5 * vScale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const steps = 42;
  const maxStep = Math.floor(steps * p);
  for (let i = 0; i <= maxStep; i++) {
    const a = -Math.PI * 0.6 + (i / steps) * Math.PI * 2.12;
    const wobble = 1 + Math.sin(a * 3) * 0.035;
    const px = cx + Math.cos(a) * rx * wobble;
    const py = cy + Math.sin(a) * ry * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

/** Animated pointer arrow cursor (v4 & v6) */
function drawPointerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vScale: number,
  clicking = false
) {
  ctx.save();
  ctx.translate(x, y);
  if (clicking) {
    ctx.beginPath();
    ctx.arc(0, 0, 18 * vScale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
    ctx.lineWidth = 3 * vScale;
    ctx.stroke();
  }
  ctx.scale(vScale, vScale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 24);
  ctx.lineTo(7, 18);
  ctx.lineTo(13, 28);
  ctx.lineTo(17, 26);
  ctx.lineTo(11, 16);
  ctx.lineTo(20, 15);
  ctx.closePath();
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// 1. EMERALD & GOLD TECH EXPLAINER (Inspired by v5.mp4)
// ============================================================================
function renderEmeraldTechExplainer(rc: ReferenceRenderContext) {
  const { ctx, beat, tSec, localT, beatProg, W, H, isVert, vScale, beatImg } = rc;
  const cx = W / 2;
  const padX = W * (isVert ? 0.07 : 0.08);
  const contentW = W - padX * 2;

  // 1. Deep forest-obsidian + rotating golden sunburst god-rays + floating gold sparks
  const bg = ctx.createRadialGradient(cx, H * 0.48, 0, cx, H * 0.48, Math.max(W, H) * 0.75);
  bg.addColorStop(0, '#17271d');
  bg.addColorStop(0.45, '#0b140f');
  bg.addColorStop(1, '#050907');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Rotating sunburst rays
  ctx.save();
  ctx.translate(cx, H * 0.48);
  ctx.rotate(tSec * 0.06);
  const rayCount = 24;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, Math.max(W, H) * 0.72, a, a + 0.075);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(245, 158, 11, 0.055)' : 'rgba(16, 185, 129, 0.035)';
    ctx.fill();
  }
  ctx.restore();

  // Golden star dust motes
  for (let m = 0; m < 28; m++) {
    const mx = ((Math.sin(m * 23.1) * 0.5 + 0.5) * W + Math.sin(tSec * 0.35 + m) * 14) % W;
    const my = (H - ((tSec * (12 + (m % 5) * 4) + m * 57) % (H + 30))) + 15;
    ctx.beginPath();
    ctx.arc(mx, my, (1.4 + (m % 3) * 0.9) * vScale, 0, Math.PI * 2);
    ctx.fillStyle = m % 2 === 0 ? 'rgba(251, 191, 36, 0.45)' : 'rgba(52, 211, 153, 0.35)';
    ctx.fill();
  }

  // 2. Top Dual-Color Headline (white + glowing amber keyword!)
  const headY = H * (isVert ? 0.13 : 0.09);
  const headSize = (isVert ? 42 : 48) * vScale;
  const enterY = (1 - easeOutExpo(localT / 0.45)) * 22 * vScale;
  ctx.save();
  ctx.translate(0, enterY);
  const afterHeadY = drawDualColorHeadline(
    ctx,
    beat.headline,
    cx,
    headY,
    contentW * 0.94,
    headSize,
    '#ffffff',
    '#fbbf24',
    '-apple-system, BlinkMacSystemFont, "Inter", sans-serif'
  );
  ctx.restore();

  const stageTop = afterHeadY + (isVert ? 38 : 26) * vScale;
  const stageH = H * (isVert ? 0.52 : 0.56);

  // 3. Archetype-specific rich Tech Explainer UI modules
  if (beat.archetype === 'bento_metrics') {
    // Rising emerald-to-gold animated bar chart inside dark-glass macOS card (v5 style!)
    const cardW = Math.min(contentW, isVert ? contentW : 820 * vScale);
    const cardH = Math.min(stageH, isVert ? 460 * vScale : 370 * vScale);
    const cardX = cx - cardW / 2;
    const cardY = stageTop;
    rr(ctx, cardX, cardY, cardW, cardH, 24 * vScale);
    ctx.fillStyle = 'rgba(13, 22, 18, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.28)';
    ctx.stroke();

    // Kicker pill top-left
    const px = cardX + 28 * vScale;
    rr(ctx, px, cardY + 24 * vScale, 190 * vScale, 32 * vScale, 16 * vScale);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.fill();
    ctx.font = `700 ${Math.round(14 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`↓  ${beat.kicker || 'NATIJALAR'}`, px + 14 * vScale, cardY + 40 * vScale);

    const metrics = beat.metrics && beat.metrics.length ? beat.metrics : [{ value: '100%', label: beat.subline || 'Tezkor', note: '' }];
    ctx.font = `900 ${Math.round((isVert ? 42 : 48) * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#fbbf24';
    ctx.textBaseline = 'top';
    ctx.fillText(metrics[0].value, px, cardY + 72 * vScale);
    ctx.font = `600 ${Math.round(18 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(metrics[0].label + (metrics[0].note ? ` — ${metrics[0].note}` : ''), px, cardY + 128 * vScale, cardW - 56 * vScale);

    // 9 glowing gradient rising bars
    const barCount = 9;
    const barAreaY = cardY + cardH - 32 * vScale;
    const maxBarH = cardH * 0.44;
    const gap = 10 * vScale;
    const barW = (cardW - 56 * vScale - gap * (barCount - 1)) / barCount;
    for (let i = 0; i < barCount; i++) {
      const p = easeOutExpo((localT - 0.15 - i * 0.07) / 0.55);
      const frac = 0.15 + Math.pow((i + 1) / barCount, 1.35) * 0.85;
      const bh = Math.max(8 * vScale, maxBarH * frac * p);
      const bx = px + i * (barW + gap);
      const by = barAreaY - bh;
      const bGrad = ctx.createLinearGradient(bx, by, bx, barAreaY);
      bGrad.addColorStop(0, '#fbbf24');
      bGrad.addColorStop(1, '#10b981');
      rr(ctx, bx, by, barW, bh, 8 * vScale);
      ctx.fillStyle = bGrad;
      ctx.fill();
    }
    return;
  }

  if (beat.archetype === 'countdown_hook') {
    // Glowing neon-mint radial progress ring + giant center counter (v5 18 GB RAM scene!)
    const cd = beat.countdown || { number: '18', unit: 'GB', label: beat.subline || 'Asosiy ko‘rsatkich' };
    const ringY = stageTop + stageH * 0.42;
    const radius = (isVert ? 115 : 108) * vScale;
    const arcProg = easeOutCubic(clamp(localT / 1.15, 0.04, 0.78));

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, ringY, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 14 * vScale;
    ctx.stroke();

    ctx.shadowColor = '#34d399';
    ctx.shadowBlur = 24 * vScale;
    ctx.beginPath();
    ctx.arc(cx, ringY, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * arcProg);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 14 * vScale;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Count up numeric prefix
    const numMatch = cd.number.match(/^(\d+(?:\.\d+)?)/);
    let shownNum = cd.number;
    if (numMatch) {
      const target = parseFloat(numMatch[1]);
      const cur = Math.round(target * easeOutCubic(clamp(localT / 1.0, 0, 1)));
      shownNum = `${cur}${cd.number.slice(numMatch[1].length)}`;
    }

    ctx.font = `900 ${Math.round(72 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shownNum, cx - 16 * vScale, ringY);
    ctx.font = `800 ${Math.round(24 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(cd.unit, cx + ctx.measureText(shownNum).width * 0.45 + 22 * vScale, ringY + 12 * vScale);

    ctx.font = `600 ${Math.round(22 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(cd.label || beat.subline, cx, ringY + radius + 44 * vScale);
    ctx.restore();
    return;
  }

  if (beat.archetype === 'comparison_split') {
    // Glowing VS Dual Cards (Emerald vs Warm Amber + central VS gold circle like v5!)
    const comp = beat.comparison || {
      leftTitle: 'Yangi yechim',
      leftPoints: ['100% lokal va bepul', 'Tezkor natija'],
      rightTitle: 'Oldingi usul',
      rightPoints: ['Pullik obuna', 'Sekin jarayon'],
    };
    const gap = 22 * vScale;
    const cardW = Math.min(contentW * 0.46, 360 * vScale);
    const cardH = Math.min(stageH * 0.72, 300 * vScale);
    const leftX = cx - cardW - gap / 2;
    const rightX = cx + gap / 2;
    const cy = stageTop + 26 * vScale;

    [
      { x: leftX, title: comp.leftTitle, pts: comp.leftPoints, border: '#34d399', bg: 'rgba(16, 48, 34, 0.85)', badge: '✓ TOP', badgeBg: '#22c55e' },
      { x: rightX, title: comp.rightTitle, pts: comp.rightPoints, border: '#f59e0b', bg: 'rgba(42, 30, 18, 0.85)', badge: '• OLD', badgeBg: '#7f1d1d' },
    ].forEach((side, si) => {
      const p = easeOutBack((localT - si * 0.14) / 0.5);
      ctx.save();
      ctx.translate(side.x + cardW / 2, cy + cardH / 2);
      ctx.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
      ctx.translate(-(side.x + cardW / 2), -(cy + cardH / 2));

      rr(ctx, side.x, cy, cardW, cardH, 24 * vScale);
      ctx.fillStyle = side.bg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = side.border;
      ctx.stroke();

      ctx.font = `800 ${Math.round(28 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(side.title, side.x + cardW / 2, cy + 44 * vScale, cardW - 28 * vScale);

      ctx.font = `500 ${Math.round(18 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#e2e8f0';
      side.pts.slice(0, 3).forEach((pt, pi) => {
        ctx.fillText(pt, side.x + cardW / 2, cy + 108 * vScale + pi * 36 * vScale, cardW - 32 * vScale);
      });

      // Floating tilted bottom pill
      ctx.save();
      ctx.translate(side.x + cardW / 2, cy + cardH + 26 * vScale);
      ctx.rotate(si === 0 ? -0.06 : 0.06);
      rr(ctx, -64 * vScale, -22 * vScale, 128 * vScale, 44 * vScale, 12 * vScale);
      ctx.fillStyle = side.badgeBg;
      ctx.fill();
      ctx.font = `900 ${Math.round(20 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = si === 0 ? '#052e16' : '#fecaca';
      ctx.textBaseline = 'middle';
      ctx.fillText(side.badge, 0, 0);
      ctx.restore();
      ctx.restore();
    });

    // Center glowing VS circle
    const vsScale = easeOutBack((localT - 0.1) / 0.45);
    ctx.save();
    ctx.translate(cx, cy + cardH / 2);
    ctx.scale(vsScale, vsScale);
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 24 * vScale;
    ctx.beginPath();
    ctx.arc(0, 0, 32 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `900 ${Math.round(22 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#090d16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', 0, 1);
    ctx.restore();
    return;
  }

  // Default / Hero / Steps / Outro: Dark-Emerald macOS Terminal/App Mockup with animated green checkmarks!
  const winW = Math.min(contentW, isVert ? contentW : 780 * vScale);
  const winH = Math.min(stageH * 0.8, isVert ? 340 * vScale : 310 * vScale);
  const winX = cx - winW / 2;
  const winY = stageTop + 14 * vScale;

  if (beat.archetype === 'photo_story_card' && beatImg) {
    drawMacWindow(ctx, winX, winY, winW, winH, beat.kicker || 'Preview', true, vScale);
    ctx.save();
    rr(ctx, winX + 12 * vScale, winY + 48 * vScale, winW - 24 * vScale, winH - 60 * vScale, 12 * vScale);
    ctx.clip();
    drawCover(ctx, beatImg, winX + 12 * vScale, winY + 48 * vScale, winW - 24 * vScale, winH - 60 * vScale, 1 + beatProg * 0.05);
    ctx.restore();
  } else {
    drawMacWindow(ctx, winX, winY, winW, winH, beat.kicker || 'iportal Studio', true, vScale);
    const items =
      beat.steps && beat.steps.length
        ? beat.steps.map((s) => `${s.title} — ${s.detail}`)
        : [
            beat.subline || 'Tezkor ishga tushdi',
            '100% lokal va xavfsiz',
            'Professional natija tayyor',
          ];

    items.slice(0, 3).forEach((line, idx) => {
      const p = easeOutExpo((localT - 0.25 - idx * 0.35) / 0.45);
      if (p <= 0.02) return;
      const ly = winY + (74 + idx * 66) * vScale;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.translate((1 - p) * -16 * vScale, 0);
      rr(ctx, winX + 24 * vScale, ly, winW - 48 * vScale, 50 * vScale, 12 * vScale);
      ctx.fillStyle = idx === 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? 'rgba(52, 211, 153, 0.45)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Green checkmark badge
      ctx.beginPath();
      ctx.arc(winX + 48 * vScale, ly + 25 * vScale, 12 * vScale, 0, Math.PI * 2);
      ctx.fillStyle = '#22c55e';
      ctx.fill();
      ctx.font = `900 ${Math.round(14 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#052e16';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', winX + 48 * vScale, ly + 26 * vScale);

      ctx.font = `600 ${Math.round(19 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.fillText(line, winX + 74 * vScale, ly + 25 * vScale, winW - 110 * vScale);
      ctx.restore();
    });

    // Floating glowing circular emerald badge on top-right corner of window (like v5 "$0"!)
    const badgePop = easeOutBack((localT - 0.3) / 0.5);
    ctx.save();
    ctx.translate(winX + winW - 22 * vScale, winY + 20 * vScale);
    ctx.scale(badgePop, badgePop);
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = 24 * vScale;
    ctx.beginPath();
    ctx.arc(0, 0, 38 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `900 ${Math.round(22 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#052e16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(beat.archetype === 'brand_logo_outro' ? 'GO' : 'PRO', 0, 1);
    ctx.restore();
  }

  if (rc.drawLottie) {
    const lp = beat.lottiePreset || pickLottiePresetForBeat(rc.project.prompt, `${beat.kicker} ${beat.headline}`, rc.beatIdx);
    rc.drawLottie(winX + winW - 56 * vScale, winY + 74 * vScale, 82 * vScale, lp);
  }

  // Bottom golden pill CTA on outro
  if (beat.archetype === 'brand_logo_outro') {
    const ctaW = Math.min(contentW * 0.85, 420 * vScale);
    rr(ctx, cx - ctaW / 2, winY + winH + 34 * vScale, ctaW, 56 * vScale, 28 * vScale);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.font = `800 ${Math.round(21 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#090d16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(beat.subline || 'ai.iportal.uz', cx, winY + winH + 62 * vScale);
  }
}

// ============================================================================
// 2. CRIMSON & WHITE KINETIC EDITORIAL REELS (Inspired by v3.mp4)
// ============================================================================
function renderCrimsonEditorialReels(rc: ReferenceRenderContext) {
  const { ctx, beat, beatIdx, tSec, localT, beatProg, W, H, isVert, vScale, beatImg } = rc;
  const cx = W / 2;
  const padX = W * 0.07;
  const contentW = W - padX * 2;

  // 1. Clean bright studio white canvas + faint square graph grid
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.045)';
  ctx.lineWidth = 1;
  const gStep = Math.round(44 * vScale);
  for (let x = 0; x < W; x += gStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += gStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Dramatic diagonal crimson geometric wedge on even/hook beats (exact v3 visual energy!)
  const hasWedge = beatIdx % 2 === 0;
  if (hasWedge) {
    const slide = easeOutExpo(localT / 0.5);
    ctx.save();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(W * (0.76 - (1 - slide) * 0.2), H * 0.16);
    ctx.lineTo(W * 0.94, H * 0.16);
    ctx.lineTo(W * 0.72, H * 0.92);
    ctx.lineTo(W * 0.42, H * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Floating geometric confetti shapes (*, +, ~, x)
  const shapes = [
    { x: W * 0.14, y: H * 0.14, col: '#dc2626', sym: '✳' },
    { x: W * 0.88, y: H * 0.24, col: '#111111', sym: '+' },
    { x: W * 0.1, y: H * 0.78, col: '#16a34a', sym: '✕' },
    { x: W * 0.86, y: H * 0.74, col: '#dc2626', sym: '✦' },
  ];
  shapes.forEach((s, i) => {
    ctx.save();
    ctx.translate(s.x, s.y + Math.sin(tSec * 2 + i) * 6 * vScale);
    ctx.rotate(tSec * 0.6 * (i % 2 === 0 ? 1 : -1));
    ctx.font = `900 ${Math.round(28 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = s.col;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.sym, 0, 0);
    ctx.restore();
  });

  // 2. Signature Dual-Font Editorial Headline (Bold Black Sans + Crimson Italic Serif!)
  const headY = H * (isVert ? 0.15 : 0.11);
  const afterHeadY = drawDualColorHeadline(
    ctx,
    beat.headline,
    cx,
    headY,
    contentW * 0.92,
    (isVert ? 46 : 54) * vScale,
    '#111111',
    '#dc2626',
    '"Inter", "Helvetica Neue", sans-serif',
    true,
    'Georgia, "Times New Roman", serif'
  );

  const stageY = afterHeadY + (isVert ? 34 : 24) * vScale;

  // 3. Archetype-specific v3 Kinetic Visuals
  if (beat.archetype === 'timeline_steps' || beat.archetype === 'isometric_stack') {
    // Smooth branching 3-node flowchart diagram (exact v3 icon branching diagram!)
    const steps = (beat.steps && beat.steps.length
      ? beat.steps
      : [
          { step: '01', title: 'Dastur', detail: '' },
          { step: '02', title: 'Mobil', detail: '' },
          { step: '03', title: 'Veb', detail: '' },
        ]
    ).slice(0, 3);

    const rootY = stageY + 26 * vScale;
    const nodeY = stageY + 180 * vScale;
    const drawP = easeOutCubic(clamp(localT / 0.9, 0, 1));

    // Top sparkle icon
    ctx.font = `900 ${Math.round(42 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#dc2626';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', cx, rootY);

    // Black label pill
    rr(ctx, cx - 120 * vScale, rootY + 34 * vScale, 240 * vScale, 36 * vScale, 10 * vScale);
    ctx.fillStyle = '#111111';
    ctx.fill();
    ctx.font = `800 ${Math.round(14 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText((beat.kicker || 'QADAMLAR').toUpperCase(), cx, rootY + 52 * vScale);

    const colors = ['#dc2626', '#2563eb', '#111111'];
    const spanW = Math.min(contentW * 0.85, 560 * vScale);
    steps.forEach((st, si) => {
      const nx = steps.length === 1 ? cx : cx - spanW / 2 + (si / (steps.length - 1)) * spanW;
      // Curved bezier branch line
      ctx.save();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 2.5 * vScale;
      ctx.beginPath();
      ctx.moveTo(cx, rootY + 70 * vScale);
      ctx.bezierCurveTo(cx, rootY + 125 * vScale, nx, nodeY - 60 * vScale, nx, nodeY - 40 * vScale);
      ctx.setLineDash([400 * vScale]);
      ctx.lineDashOffset = 400 * vScale * (1 - drawP);
      ctx.stroke();
      ctx.restore();

      const pop = easeOutBack((localT - 0.25 - si * 0.16) / 0.45);
      if (pop <= 0.02) return;
      ctx.save();
      ctx.translate(nx, nodeY);
      ctx.scale(pop, pop);
      const box = 76 * vScale;
      rr(ctx, -box / 2, -box / 2, box, box, 18 * vScale);
      ctx.fillStyle = colors[si % colors.length];
      ctx.fill();
      ctx.font = `900 ${Math.round(24 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.step, 0, 0);

      ctx.font = `700 ${Math.round(17 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#111111';
      ctx.fillText(st.title, 0, box / 2 + 24 * vScale, 160 * vScale);
      ctx.fillStyle = '#16a34a';
      ctx.font = `900 ${Math.round(16 * vScale)}px "Inter", sans-serif`;
      ctx.fillText('✓', 0, box / 2 + 48 * vScale);
      ctx.restore();
    });
    return;
  }

  if (beat.archetype === 'brand_logo_outro') {
    // Tilted Black + Red Sticker Blocks + Interactive Typing Comment Bar (exact v3 outro!)
    ctx.save();
    ctx.translate(cx, stageY + 46 * vScale);
    ctx.rotate(-0.04);
    rr(ctx, -165 * vScale, -32 * vScale, 330 * vScale, 64 * vScale, 12 * vScale);
    ctx.fillStyle = '#111111';
    ctx.fill();
    ctx.font = `900 ${Math.round(28 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((beat.kicker || 'IZOHLARDA').toUpperCase(), 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(cx, stageY + 124 * vScale);
    ctx.rotate(0.03);
    rr(ctx, -155 * vScale, -38 * vScale, 310 * vScale, 76 * vScale, 12 * vScale);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.font = `900 ${Math.round(34 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((beat.subline || 'START').toUpperCase().slice(0, 14), 0, 0);
    ctx.restore();

    drawCommentCtaBar(
      ctx,
      beat.subline || 'START',
      cx,
      stageY + 204 * vScale,
      Math.min(contentW * 0.88, 480 * vScale),
      localT,
      vScale,
      '#dc2626',
      false
    );
    return;
  }

  // White macOS Showcase Card + Animated Hand-Drawn Green Marker Highlight Circle!
  const cardW = Math.min(contentW, isVert ? contentW * 0.94 : 760 * vScale);
  const cardH = Math.min(H * 0.42, isVert ? 340 * vScale : 300 * vScale);
  const cardX = cx - cardW / 2;
  const cardY = stageY + 12 * vScale;
  drawMacWindow(ctx, cardX, cardY, cardW, cardH, beat.kicker || 'showcase', false, vScale);

  if (beatImg) {
    ctx.save();
    rr(ctx, cardX + 10 * vScale, cardY + 46 * vScale, cardW - 20 * vScale, cardH - 56 * vScale, 10 * vScale);
    ctx.clip();
    drawCover(ctx, beatImg, cardX + 10 * vScale, cardY + 46 * vScale, cardW - 20 * vScale, cardH - 56 * vScale, 1 + beatProg * 0.05);
    ctx.restore();
  } else {
    const highlightText =
      beat.metrics?.[0]?.value || beat.countdown?.number || beat.kicker || '100%';
    ctx.font = `900 ${Math.round((isVert ? 58 : 68) * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#2563eb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(highlightText, cx, cardY + cardH * 0.5);

    ctx.font = `600 ${Math.round(21 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#334155';
    const subL = wrapLines(ctx, beat.subline || beat.narration, cardW - 64 * vScale, 2);
    subL.forEach((ln, li) => ctx.fillText(ln, cx, cardY + cardH * 0.72 + li * 26 * vScale));

    // Hand-drawn green marker circle around big number (v3 signature!)
    drawHandDrawnCircle(
      ctx,
      cx,
      cardY + cardH * 0.5,
      Math.min(cardW * 0.36, 155 * vScale),
      58 * vScale,
      (localT - 0.3) / 0.75,
      '#16a34a',
      vScale
    );
  }

  if (rc.drawLottie && !(beat.archetype === 'photo_story_card' && beatImg)) {
    const lp = beat.lottiePreset || pickLottiePresetForBeat(rc.project.prompt, `${beat.kicker} ${beat.headline}`, beatIdx);
    rc.drawLottie(W - padX - 48 * vScale, H * 0.16, 86 * vScale, lp);
  }
}

// ============================================================================
// 3. TOP RANKING BILLBOARD (Inspired by v1.mp4)
// ============================================================================
function renderTopRankingBoard(rc: ReferenceRenderContext) {
  const { ctx, project, beat, beatIdx, tSec, totalDur, localT, beatProg, W, H, isVert, vScale, beatImg } = rc;
  const cx = W / 2;

  // 1. Warm bright stylized architectural backdrop (sky + tiled building facade + bright floor)
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#f4ebd9');
  sky.addColorStop(0.75, '#e8dac2');
  sky.addColorStop(1, '#cbb796');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stylized building window grid in background
  ctx.fillStyle = 'rgba(139, 118, 92, 0.14)';
  const winSize = 36 * vScale;
  for (let y = 70 * vScale; y < H * 0.72; y += 54 * vScale) {
    ctx.fillRect(14 * vScale, y, winSize, winSize * 1.1);
    ctx.fillRect(W - 14 * vScale - winSize, y, winSize, winSize * 1.1);
  }

  // Dark foreground stadium silhouettes at very bottom
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, H * 0.88, W, H * 0.12);

  // 2. Top HUD Bar: Left Ranking Pill + Right Live Ticking Countdown Timer!
  const hudY = H * 0.032;
  const pillH = 38 * vScale;
  ctx.save();
  rr(ctx, W * 0.04, hudY, Math.min(W * 0.58, 360 * vScale), pillH, pillH / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.font = `900 ${Math.round(15 * vScale)}px "Inter", sans-serif`;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`🏆 ${project.title.toUpperCase().slice(0, 22)}`, W * 0.06, hudY + pillH / 2 + 1);

  // Live countdown timer top-right (ticks down to 0:00 like v1!)
  const rem = Math.max(0, Math.ceil(totalDur - tSec));
  const remStr = `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
  const tw = 110 * vScale;
  rr(ctx, W * 0.96 - tw, hudY, tw, pillH, 10 * vScale);
  ctx.fillStyle = rem <= 5 ? '#dc2626' : '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `900 ${Math.round(18 * vScale)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(`⏱ ${remStr}`, W * 0.96 - tw / 2, hudY + pillH / 2 + 1);
  ctx.restore();

  // 3. Giant Navy & Gold Framed Stadium Billboard
  const boardW = W * (isVert ? 0.88 : 0.78);
  const boardH = H * (isVert ? 0.64 : 0.68);
  const boardX = cx - boardW / 2;
  const boardY = H * (isVert ? 0.11 : 0.13);

  // Billboard support legs
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(boardX + boardW * 0.16, boardY + boardH, 16 * vScale, H * 0.18);
  ctx.fillRect(boardX + boardW * 0.84 - 16 * vScale, boardY + boardH, 16 * vScale, H * 0.18);

  // Outer black casing + inner gold bezel + deep navy screen
  ctx.save();
  rr(ctx, boardX - 10 * vScale, boardY - 10 * vScale, boardW + 20 * vScale, boardH + 20 * vScale, 14 * vScale);
  ctx.fillStyle = '#0b1224';
  ctx.fill();
  rr(ctx, boardX, boardY, boardW, boardH, 8 * vScale);
  ctx.fillStyle = '#0e1a36';
  ctx.fill();
  ctx.lineWidth = 4 * vScale;
  ctx.strokeStyle = '#facc15';
  ctx.stroke();

  // Clip inside billboard
  ctx.save();
  rr(ctx, boardX + 3 * vScale, boardY + 3 * vScale, boardW - 6 * vScale, boardH - 6 * vScale, 6 * vScale);
  ctx.clip();

  // Background photo inside billboard if available
  if (beatImg) {
    drawCover(ctx, beatImg, boardX, boardY, boardW, boardH * 0.76, 1 + beatProg * 0.06);
    const scrim = ctx.createLinearGradient(0, boardY + boardH * 0.35, 0, boardY + boardH);
    scrim.addColorStop(0, 'rgba(14, 26, 54, 0.08)');
    scrim.addColorStop(0.65, 'rgba(14, 26, 54, 0.88)');
    scrim.addColorStop(1, '#0e1a36');
    ctx.fillStyle = scrim;
    ctx.fillRect(boardX, boardY, boardW, boardH);
  }

  // Top bold stroked yellow banner title inside billboard
  drawStrokedHeadline(
    ctx,
    beat.headline,
    cx,
    boardY + 24 * vScale,
    boardW - 44 * vScale,
    (isVert ? 34 : 38) * vScale,
    '#facc15',
    '#090d16',
    7 * vScale
  );

  // Tilted #Rank Sticker top-left of billboard
  const rankPop = easeOutBack((localT - 0.08) / 0.4);
  ctx.save();
  ctx.translate(boardX + 58 * vScale, boardY + 98 * vScale);
  ctx.rotate(-0.08);
  ctx.scale(rankPop, rankPop);
  rr(ctx, -40 * vScale, -22 * vScale, 80 * vScale, 44 * vScale, 12 * vScale);
  ctx.fillStyle = '#facc15';
  ctx.fill();
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = `900 ${Math.round(24 * vScale)}px "Inter", sans-serif`;
  ctx.fillStyle = '#090d16';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${beatIdx + 1}`, 0, 1);
  ctx.restore();

  // Center/Lower content inside billboard
  if (beat.archetype === 'comparison_split' || beat.archetype === 'bento_metrics') {
    // Rising 2-bar or 3-bar rating duel (like v1 Bibisara vs Afruza!)
    const bars =
      beat.archetype === 'bento_metrics' && beat.metrics?.length
        ? beat.metrics.slice(0, 3).map((m, i) => ({
            label: m.label,
            val: m.value,
            frac: 0.55 + ((i * 0.19) % 0.42),
            color: i === 0 ? '#3b82f6' : i === 1 ? '#f59e0b' : '#10b981',
          }))
        : [
            { label: beat.comparison?.leftTitle || '1-O‘RIN', val: '2537', frac: 0.92, color: '#3b82f6' },
            { label: beat.comparison?.rightTitle || '2-O‘RIN', val: '2445', frac: 0.76, color: '#f59e0b' },
          ];

    const baseY = boardY + boardH - 44 * vScale;
    const maxH = boardH * 0.44;
    const bw = Math.min(130 * vScale, (boardW - 90 * vScale) / bars.length - 20 * vScale);
    const totalW = bars.length * bw + (bars.length - 1) * 32 * vScale;
    const startX = cx - totalW / 2;

    bars.forEach((b, i) => {
      const p = easeOutExpo((localT - 0.18 - i * 0.15) / 0.65);
      const bh = Math.max(40 * vScale, maxH * b.frac * p);
      const bx = startX + i * (bw + 32 * vScale);
      rr(ctx, bx, baseY - bh, bw, bh, 12 * vScale);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = `900 ${Math.round(28 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(b.val, bx + bw / 2, baseY - bh + 14 * vScale, bw - 12 * vScale);

      rr(ctx, bx - 4 * vScale, baseY - 28 * vScale, bw + 8 * vScale, 28 * vScale, 6 * vScale);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.font = `800 ${Math.round(13 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#0f172a';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label.toUpperCase().slice(0, 12), bx + bw / 2, baseY - 14 * vScale);
    });
  } else {
    // Giant gold count-up score/metric + tilted pop-in fact sticker pill!
    const heroStat = beat.countdown?.number || beat.metrics?.[0]?.value || beat.kicker || `#${beatIdx + 1}`;
    drawStrokedHeadline(
      ctx,
      heroStat,
      cx,
      boardY + boardH * 0.56,
      boardW - 60 * vScale,
      (isVert ? 68 : 64) * vScale,
      '#facc15',
      '#090d16',
      10 * vScale
    );

    if (beat.subline) {
      const stickPop = easeOutBack((localT - 0.25) / 0.45);
      ctx.save();
      ctx.translate(cx, boardY + boardH * 0.82);
      ctx.rotate(-0.025);
      ctx.scale(stickPop, stickPop);
      const sw = Math.min(boardW * 0.84, 440 * vScale);
      rr(ctx, -sw / 2, -26 * vScale, sw, 52 * vScale, 14 * vScale);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = `900 ${Math.round(21 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#dc2626';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(beat.subline.toUpperCase().slice(0, 28), 0, 1);
      ctx.restore();
    }
  }

  ctx.restore();
  ctx.restore();
}

// ============================================================================
// 4. ANTHROPIC / MODERN SAAS MOTION DECK (Inspired by v6.mp4)
// ============================================================================
function renderAnthropicSaasMotion(rc: ReferenceRenderContext) {
  const { ctx, beat, beatIdx, tSec, localT, W, H, isVert, vScale } = rc;
  const cx = W / 2;
  const padX = W * 0.08;
  const contentW = W - padX * 2;

  // Dynamic 4-surface studio choreography per scene (Navy -> Cream -> Terracotta -> Deep Forest!)
  const surface = beatIdx % 4;
  const isLight = surface === 1;
  const bgColors = ['#0c1428', '#f4f1ea', '#d97757', '#0b463a'];
  const inkColors = ['#ffffff', '#141413', '#ffffff', '#f8fafc'];
  const accentColors = ['#93c5fd', '#141413', '#fef3c7', '#6ee7b7'];

  ctx.fillStyle = bgColors[surface];
  ctx.fillRect(0, 0, W, H);

  // Subtle surface atmosphere
  if (surface === 0) {
    // Rising cyan star-streaks (exact v6 "+$1 000" scene!)
    for (let i = 0; i < 16; i++) {
      const sx = ((Math.sin(i * 31.7) * 0.5 + 0.5) * W * 0.84) + W * 0.08;
      const sy = H - ((tSec * (80 + (i % 4) * 35) + i * 95) % (H * 0.7));
      const grad = ctx.createLinearGradient(sx, sy, sx, sy + 75 * vScale);
      grad.addColorStop(0, 'rgba(147, 197, 253, 0.8)');
      grad.addColorStop(1, 'transparent');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2 * vScale;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy + 75 * vScale);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, 3 * vScale, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
    }
  } else if (surface === 3) {
    // Subtle dark-forest UI grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    const gs = Math.round(42 * vScale);
    for (let x = 0; x < W; x += gs) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += gs) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }

  const ink = inkColors[surface];
  const acc = accentColors[surface];

  // Surface 0: Figma Selection Bounding Box around Giant Metric/Headline (v6 iconic "+$1 000" box!)
  if (surface === 0 || beat.archetype === 'countdown_hook' || beat.archetype === 'bento_metrics') {
    const boxW = Math.min(contentW * 0.88, 660 * vScale);
    const boxH = 148 * vScale;
    const bx = cx - boxW / 2;
    const by = H * 0.36 - boxH / 2;
    const p = easeOutExpo(localT / 0.5);

    ctx.save();
    ctx.strokeStyle = isLight ? '#141413' : '#ffffff';
    ctx.lineWidth = 2.2 * vScale;
    ctx.strokeRect(bx, by, boxW * p, boxH);

    // 4 Figma corner white square handles (□)
    const hs = 10 * vScale;
    ctx.fillStyle = isLight ? '#141413' : '#ffffff';
    [
      [bx, by],
      [bx + boxW * p, by],
      [bx, by + boxH],
      [bx + boxW * p, by + boxH],
    ].forEach(([hx, hy]) => {
      ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
    });

    const bigText = beat.metrics?.[0]?.value || beat.countdown?.number || beat.headline;
    ctx.font = `900 ${Math.round((isVert ? 54 : 66) * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bigText, cx, by + boxH / 2, boxW - 36 * vScale);

    // Sub-ribbon strip below selection box
    ctx.fillStyle = acc;
    ctx.fillRect(bx, by + boxH + 14 * vScale, boxW * p, 38 * vScale);
    ctx.font = `800 ${Math.round(16 * vScale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#0c1428';
    ctx.fillText((beat.kicker || beat.subline || 'PRO').toUpperCase(), cx, by + boxH + 33 * vScale, boxW - 24 * vScale);

    // Subline below
    ctx.font = `500 ${Math.round(22 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = isLight ? '#52525b' : '#cbd5e1';
    const subL = wrapLines(ctx, beat.subline || beat.headline, contentW * 0.85, 2);
    subL.forEach((ln, li) => ctx.fillText(ln, cx, by + boxH + 92 * vScale + li * 28 * vScale));
    ctx.restore();
    return;
  }

  // Surface 1 (Warm Cream): Classic Anthropic Serif Headline + Translucent Blue Highlight + Animated Cursor Clicking Button!
  if (surface === 1) {
    ctx.font = `700 ${Math.round(16 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#6b7280';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(beat.kicker || 'PLATFORM', cx, H * 0.22);

    const headSize = (isVert ? 52 : 62) * vScale;
    ctx.font = `600 ${Math.round(headSize)}px Georgia, "Times New Roman", serif`;
    const lines = wrapLines(ctx, beat.headline, contentW * 0.88, 3);
    let cy = H * 0.28;
    lines.forEach((ln, i) => {
      const lw = ctx.measureText(ln).width;
      if (i === lines.length - 1) {
        const hlW = lw * easeOutExpo((localT - 0.25) / 0.5);
        ctx.fillStyle = 'rgba(147, 197, 253, 0.55)';
        ctx.fillRect(cx - lw / 2 - 8 * vScale, cy + headSize * 0.12, hlW + 16 * vScale, headSize * 0.88);
      }
      ctx.fillStyle = '#141413';
      ctx.fillText(ln, cx, cy);
      cy += headSize * 1.15;
    });

    // Crisp Black CTA Button + Animated Pointer Cursor Clicking It!
    const btnW = 220 * vScale;
    const btnH = 54 * vScale;
    const btnX = cx - btnW / 2;
    const btnY = cy + 36 * vScale;
    const clickPhase = localT > 1.05 && localT < 1.3;
    ctx.save();
    if (clickPhase) {
      ctx.translate(cx, btnY + btnH / 2);
      ctx.scale(0.95, 0.95);
      ctx.translate(-cx, -(btnY + btnH / 2));
    }
    rr(ctx, btnX, btnY, btnW, btnH, 10 * vScale);
    ctx.fillStyle = '#141413';
    ctx.fill();
    ctx.font = `700 ${Math.round(19 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(beat.subline ? beat.subline.slice(0, 18) : 'Boshlash', cx, btnY + btnH / 2);
    ctx.restore();

    const curP = easeOutExpo(clamp((localT - 0.35) / 0.65, 0, 1));
    drawPointerCursor(
      ctx,
      cx + 120 * vScale * (1 - curP) + 28 * vScale,
      btnY + btnH + 90 * vScale * (1 - curP) - 10 * vScale,
      vScale,
      clickPhase
    );
    return;
  }

  // Surface 2 & 3 (Terracotta / Deep Forest): Bold Editorial Serif/Sans + Animated UI Form Card
  ctx.font = `700 ${Math.round(14 * vScale)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = acc;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`0${beatIdx + 1}  ·  ${(beat.kicker || 'QADAM').toUpperCase()}`, padX, H * 0.17);

  const headSize = (isVert ? 46 : 56) * vScale;
  ctx.font = `700 ${Math.round(headSize)}px ${surface === 2 ? 'Georgia, serif' : '"Inter", sans-serif'}`;
  ctx.fillStyle = ink;
  const hLines = wrapLines(ctx, beat.headline, contentW, 2);
  hLines.forEach((ln, i) => ctx.fillText(ln, padX, H * 0.22 + i * headSize * 1.15));

  // Animated UI Form/Browser Card
  const cardY = H * 0.44;
  const cardH = 210 * vScale;
  drawMacWindow(ctx, padX, cardY, contentW, cardH, beat.kicker || 'Workspace', false, vScale);
  const typedText = (beat.subline || beat.narration).slice(0, 32);
  const count = Math.min(typedText.length, Math.max(1, Math.floor((localT / 1.1) * typedText.length)));
  rr(ctx, padX + 24 * vScale, cardY + 62 * vScale, contentW - 48 * vScale, 54 * vScale, 10 * vScale);
  ctx.fillStyle = '#f3f4f6';
  ctx.fill();
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = `600 ${Math.round(20 * vScale)}px "Inter", sans-serif`;
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(typedText.slice(0, count) + '|', padX + 42 * vScale, cardY + 89 * vScale);

  // Progress bar inside card
  const barW = contentW - 48 * vScale;
  rr(ctx, padX + 24 * vScale, cardY + 144 * vScale, barW, 12 * vScale, 6 * vScale);
  ctx.fillStyle = '#e5e7eb';
  ctx.fill();
  rr(ctx, padX + 24 * vScale, cardY + 144 * vScale, barW * easeOutCubic(clamp(localT / 1.3, 0.1, 1)), 12 * vScale, 6 * vScale);
  ctx.fillStyle = bgColors[surface];
  ctx.fill();

  if (rc.drawLottie) {
    const lp = beat.lottiePreset || pickLottiePresetForBeat(rc.project.prompt, `${beat.kicker} ${beat.headline}`, beatIdx);
    rc.drawLottie(W - padX - 52 * vScale, H * 0.14, 92 * vScale, lp);
  }
}

// ============================================================================
// 5. CAD VECTOR BRAND STUDIO (Inspired by v4.mp4)
// ============================================================================
function renderCadBrandBlueprint(rc: ReferenceRenderContext) {
  const { ctx, project, beat, beatIdx, localT, W, H, isVert, vScale, logoImg } = rc;
  const cx = W / 2;

  // 1. Warm alabaster studio canvas OR 50/50 brand split on comparison/outro!
  const isSplit = beat.archetype === 'comparison_split' || beat.archetype === 'brand_logo_outro';
  if (isSplit) {
    ctx.fillStyle = '#f0ede4';
    ctx.fillRect(0, 0, W / 2, H);
    ctx.fillStyle = '#1d535c';
    ctx.fillRect(W / 2, 0, W / 2, H);
  } else {
    const g = ctx.createRadialGradient(cx, H * 0.45, 0, cx, H * 0.45, Math.max(W, H) * 0.72);
    g.addColorStop(0, '#f7f4ec');
    g.addColorStop(1, '#dfe7e6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Animated CAD Construction Guide Lines + Concentric Rings
  const guideP = easeOutExpo(localT / 0.85);
  ctx.save();
  ctx.strokeStyle = isSplit ? 'rgba(255,255,255,0.16)' : 'rgba(29, 83, 92, 0.22)';
  ctx.lineWidth = 1.2 * vScale;
  const cols = [0.22, 0.36, 0.5, 0.64, 0.78];
  cols.forEach((f, i) => {
    const x = W * f;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H * clamp(guideP * 1.3 - i * 0.08, 0, 1));
    ctx.stroke();
  });
  [0.24, 0.48, 0.72].forEach((f) => {
    const y = H * f;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W * guideP, y);
    ctx.stroke();
  });

  // Expanding precision circles behind artboard
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(cx, H * 0.48, r * 115 * vScale * (0.85 + 0.15 * guideP), 0, Math.PI * 2);
    ctx.strokeStyle = isSplit ? 'rgba(255,255,255,0.14)' : 'rgba(29, 83, 92, 0.13)';
    ctx.stroke();
  }
  ctx.restore();

  // 3. Floating CAD Artboard Sheet in Center
  const artW = W * (isVert ? 0.66 : 0.52);
  const artH = H * (isVert ? 0.46 : 0.54);
  const artX = cx - artW / 2;
  const artY = H * 0.23;

  if (!isSplit) {
    ctx.save();
    ctx.shadowColor = 'rgba(23, 56, 62, 0.14)';
    ctx.shadowBlur = 40 * vScale;
    ctx.shadowOffsetY = 18 * vScale;
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(artX, artY, artW, artH);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(29, 83, 92, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(artX, artY, artW, artH);

    // Subtle shaded guide columns inside artboard
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(artX + artW * 0.18, artY, artW * 0.12, artH);
    ctx.fillRect(artX + artW * 0.7, artY, artW * 0.12, artH);
    ctx.restore();
  }

  // 4. Floating Left Glass Tool Rail & Right Color Swatch Pill (v4 signature!)
  if (!isSplit) {
    const railW = 42 * vScale;
    const railH = 195 * vScale;
    const railX = Math.max(18 * vScale, artX - railW - 22 * vScale);
    const railY = artY + artH * 0.22;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.08)';
    ctx.shadowBlur = 18 * vScale;
    rr(ctx, railX, railY, railW, railH, 10 * vScale);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
    ctx.shadowBlur = 0;
    const tools = ['≡', '╱', '✒', '△', '◇', '■'];
    tools.forEach((sym, i) => {
      const ty = railY + (22 + i * 30) * vScale;
      if (i === 2) {
        rr(ctx, railX + 6 * vScale, ty - 13 * vScale, railW - 12 * vScale, 26 * vScale, 6 * vScale);
        ctx.fillStyle = '#1d535c';
        ctx.fill();
      }
      ctx.font = `700 ${Math.round(14 * vScale)}px "Inter", sans-serif`;
      ctx.fillStyle = i === 2 ? '#ffffff' : '#475569';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sym, railX + railW / 2, ty);
    });

    // Right color palette pill
    const swX = Math.min(W - railW - 18 * vScale, artX + artW + 22 * vScale);
    rr(ctx, swX, railY, railW, 165 * vScale, 10 * vScale);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
    ['#f0ede4', '#7dd3fc', '#1d535c', '#0f172a', '#d97757'].forEach((c, i) => {
      ctx.beginPath();
      ctx.arc(swX + railW / 2, railY + (24 + i * 29) * vScale, 10 * vScale, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    ctx.restore();
  }

  // 5. Center Artboard Content (Logo / Topic-Driven Lottie Animation / Fallback Vector Geometry)
  const lottieSize = 186 * vScale;
  const lottiePreset = beat.lottiePreset || pickLottiePresetForBeat(project.prompt, `${beat.kicker} ${beat.headline}`, rc.beatIdx);
  if (logoImg && beat.archetype === 'brand_logo_outro') {
    const s = 170 * vScale;
    rr(ctx, cx - s / 2, artY + artH * 0.2, s, s, 28 * vScale);
    ctx.fillStyle = '#faf8f2';
    ctx.fill();
    drawCover(ctx, logoImg, cx - s / 2 + 16 * vScale, artY + artH * 0.2 + 16 * vScale, s - 32 * vScale, s - 32 * vScale, 1);
  } else if (rc.drawLottie && rc.drawLottie(cx, artY + 136 * vScale, lottieSize, lottiePreset)) {
    // Topic-driven Lottie animation rendered inside the artboard!
  } else {
    // Draw animated geometric vector diamond mark tracing live with anchor nodes
    const traceP = clamp(localT / 1.4, 0, 1);
    const pts = [
      [cx, artY + 46 * vScale],
      [cx + 68 * vScale, artY + 94 * vScale],
      [cx + 68 * vScale, artY + 178 * vScale],
      [cx, artY + 226 * vScale],
      [cx - 68 * vScale, artY + 178 * vScale],
      [cx - 68 * vScale, artY + 94 * vScale],
      [cx, artY + 46 * vScale],
    ];
    const segFloat = traceP * (pts.length - 1);
    const segIdx = Math.min(pts.length - 2, Math.floor(segFloat));
    const segFrac = segFloat - segIdx;
    const penX = pts[segIdx][0] + (pts[segIdx + 1][0] - pts[segIdx][0]) * segFrac;
    const penY = pts[segIdx][1] + (pts[segIdx + 1][1] - pts[segIdx][1]) * segFrac;

    ctx.save();
    ctx.strokeStyle = isSplit ? '#facc15' : '#1d535c';
    ctx.lineWidth = 2.6 * vScale;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= segIdx; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(penX, penY);
    ctx.stroke();

    // Anchor square nodes (□)
    for (let i = 0; i <= segIdx; i++) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pts[i][0] - 4 * vScale, pts[i][1] - 4 * vScale, 8 * vScale, 8 * vScale);
      ctx.strokeRect(pts[i][0] - 4 * vScale, pts[i][1] - 4 * vScale, 8 * vScale, 8 * vScale);
    }
    ctx.restore();

    // Live Pen Tool Cursor + Dimension Tag ("146 px")
    if (!isSplit) {
      drawPointerCursor(ctx, penX, penY, vScale * 0.9);
      rr(ctx, penX + 18 * vScale, penY - 12 * vScale, 66 * vScale, 24 * vScale, 4 * vScale);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = `700 ${Math.round(11 * vScale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#17383e';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(110 + traceP * 48)} px`, penX + 51 * vScale, penY);
    }

    // Headline cleanly centered in lower half of artboard
    ctx.font = `800 ${Math.round((isVert ? 32 : 38) * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = isSplit ? '#ffffff' : '#17383e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const hLines = wrapLines(ctx, beat.headline.toUpperCase(), artW - 36 * vScale, 2);
    hLines.forEach((ln, i) => {
      if (isSplit) {
        rr(ctx, cx - artW * 0.48, artY + artH * 0.62 + i * 44 * vScale - 4, artW * 0.96, 42 * vScale, 6 * vScale);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      }
      ctx.fillText(ln, cx, artY + artH * 0.62 + i * 44 * vScale);
    });
  }

  // 6. Floating Top-Left Brand Tag & Bottom-Left Stage Label + Bottom-Right Monospace Coordinates (v4!)
  const drawHudCard = (x: number, y: number, w: number, h: number, top: string, bottom: string) => {
    ctx.save();
    ctx.shadowColor = 'rgba(23,56,62,0.1)';
    ctx.shadowBlur = 16 * vScale;
    rr(ctx, x, y, w, h, 8 * vScale);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `700 ${Math.round(11 * vScale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(top, x + 12 * vScale, y + 10 * vScale);
    ctx.font = `800 ${Math.round(16 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#17383e';
    ctx.fillText(bottom, x + 12 * vScale, y + 27 * vScale, w - 24 * vScale);
    ctx.restore();
  };

  drawHudCard(artX, artY - 72 * vScale, 210 * vScale, 54 * vScale, 'BRAND MARK · 2026', project.title.toUpperCase().slice(0, 16));
  drawHudCard(artX, artY + artH + 22 * vScale, 195 * vScale, 54 * vScale, `0${beatIdx + 1} / 0${rc.totalBeats}`, (beat.kicker || 'CONSTRUCTION').toUpperCase().slice(0, 14));
  drawHudCard(
    artX + artW - 180 * vScale,
    artY + artH + 22 * vScale,
    180 * vScale,
    54 * vScale,
    `X ${String(Math.round(240 + localT * 112)).padStart(4, '0')} Y ${String(Math.round(520 + Math.sin(localT) * 90)).padStart(4, '0')}`,
    `POINTS ${String(Math.min(13, Math.ceil(localT * 5))).padStart(2, '0')} / 13`
  );
}

// ============================================================================
// 6. 3D TOWER STATS & VIRAL DUEL (Inspired by v2.mp4)
// ============================================================================
function renderTowerStats3D(rc: ReferenceRenderContext) {
  const { ctx, beat, beatIdx, localT, W, H, isVert, vScale } = rc;
  const cx = W / 2;
  const padX = W * 0.06;
  const contentW = W - padX * 2;

  // 1. Bright daytime low-poly sky + stylized mountains + warm ground plane
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#3b82f6');
  sky.addColorStop(0.55, '#93c5fd');
  sky.addColorStop(0.78, '#fde68a');
  sky.addColorStop(1, '#d6c7b2');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stylized low-poly mountain silhouettes
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(0, H * 0.72);
  ctx.lineTo(W * 0.18, H * 0.56);
  ctx.lineTo(W * 0.36, H * 0.72);
  ctx.lineTo(W * 0.58, H * 0.52);
  ctx.lineTo(W * 0.82, H * 0.72);
  ctx.lineTo(W, H * 0.58);
  ctx.lineTo(W, H * 0.78);
  ctx.lineTo(0, H * 0.78);
  ctx.closePath();
  ctx.fill();

  // Ground perspective street
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, H * 0.74, W, H * 0.26);

  // 2. Animated 3D Isometric Stacked Block Towers rising cleanly!
  const isDuel = beat.archetype === 'comparison_split';
  const towers = isDuel
    ? [
        { x: W * 0.25, floors: 14, color: '#22c55e', side: '#15803d', label: beat.comparison?.leftTitle || '1-TOMON', stat: beat.comparison?.leftPoints?.[0] || '19 QAVAT' },
        { x: W * 0.75, floors: 14, color: '#8b5cf6', side: '#6d28d9', label: beat.comparison?.rightTitle || '2-TOMON', stat: beat.comparison?.rightPoints?.[0] || '19 QAVAT' },
      ]
    : (beat.metrics && beat.metrics.length
        ? beat.metrics.slice(0, 3).map((m, i) => ({
            x: W * (0.22 + i * 0.28),
            floors: 9 + ((i * 4 + beatIdx) % 7),
            color: ['#22c55e', '#8b5cf6', '#f59e0b'][i % 3],
            side: ['#15803d', '#6d28d9', '#b45309'][i % 3],
            label: m.label,
            stat: m.value,
          }))
        : [
            { x: W * 0.24, floors: 10, color: '#ec4899', side: '#be185d', label: 'A', stat: '14' },
            { x: W * 0.5, floors: 15, color: '#22c55e', side: '#15803d', label: beat.kicker || 'TOP', stat: '19' },
            { x: W * 0.76, floors: 12, color: '#8b5cf6', side: '#6d28d9', label: 'B', stat: '17' },
          ]);

  const baseY = H * 0.78;
  const blockH = 22 * vScale;
  const blockW = (isVert ? 68 : 82) * vScale;
  const sideW = 20 * vScale;

  towers.forEach((tw, ti) => {
    const riseP = easeOutExpo((localT - ti * 0.12) / 0.85);
    const activeFloors = Math.max(1, Math.round(tw.floors * riseP));
    for (let f = 0; f < activeFloors; f++) {
      const y = baseY - (f + 1) * blockH;
      // Front face
      ctx.fillStyle = f % 2 === 0 ? tw.color : '#f8fafc';
      ctx.fillRect(tw.x - blockW / 2, y, blockW, blockH - 1.5);
      // Isometric right depth face
      ctx.fillStyle = tw.side;
      ctx.beginPath();
      ctx.moveTo(tw.x + blockW / 2, y);
      ctx.lineTo(tw.x + blockW / 2 + sideW, y - 8 * vScale);
      ctx.lineTo(tw.x + blockW / 2 + sideW, y + blockH - 9.5 * vScale);
      ctx.lineTo(tw.x + blockW / 2, y + blockH - 1.5);
      ctx.closePath();
      ctx.fill();
      // Tiny dark windows
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(tw.x - blockW * 0.3, y + 5 * vScale, 12 * vScale, 10 * vScale);
      ctx.fillRect(tw.x + blockW * 0.08, y + 5 * vScale, 12 * vScale, 10 * vScale);
    }

    // Floating white callout pill above each tower!
    const topY = baseY - activeFloors * blockH - 36 * vScale;
    const tagW = 148 * vScale;
    rr(ctx, tw.x - tagW / 2, topY, tagW, 30 * vScale, 8 * vScale);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.font = `800 ${Math.round(13 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tw.label.slice(0, 14), tw.x, topY + 15 * vScale);

    // Big yellow stroked stat below tower
    drawStrokedHeadline(ctx, tw.stat, tw.x, baseY + 12 * vScale, 170 * vScale, 26 * vScale, '#facc15', '#090d16', 5 * vScale);
  });

  // Split divider + glowing orange VS badge on Duel
  if (isDuel) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 3 * vScale, 0, 6 * vScale, H);
    const vsPop = easeOutBack((localT - 0.15) / 0.45);
    ctx.save();
    ctx.translate(cx, H * 0.48);
    ctx.scale(vsPop, vsPop);
    rr(ctx, -32 * vScale, -32 * vScale, 64 * vScale, 64 * vScale, 18 * vScale);
    ctx.fillStyle = '#f97316';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = `900 ${Math.round(28 * vScale)}px "Inter", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', 0, 1);
    ctx.restore();
  }

  // 3. Chunky Top Impact Stroked Headline (Yellow + White like v2!)
  drawStrokedHeadline(
    ctx,
    beat.headline,
    cx,
    H * 0.085,
    contentW * 0.94,
    (isVert ? 48 : 54) * vScale,
    '#facc15',
    '#090d16',
    9 * vScale
  );

  // Outro interactive @nikingiz comment CTA bar!
  if (beat.archetype === 'brand_logo_outro') {
    drawCommentCtaBar(
      ctx,
      beat.subline ? `@${beat.subline.replace(/^@/, '')}` : '@nikingiz',
      cx,
      H * 0.56,
      Math.min(contentW * 0.88, 460 * vScale),
      localT,
      vScale,
      '#ec4899',
      false
    );
  }
}

/** Master router for the 6 flagship reference motion templates (supports per-beat templateId override) */
export function renderReferenceTemplateFrame(rc: ReferenceRenderContext): boolean {
  const effectiveTemplateId = rc.beat.templateId || rc.project.templateId;
  // Always let standard compositor render real video clips, interactive map routes,
  // AI-coded multi-layer SVG motion scenes, and full-bleed real photos
  // (except emerald-tech-explainer which has a dedicated photo layout)
  if (
    rc.beat.archetype === 'video_clip' ||
    rc.beat.archetype === 'map_route_flow' ||
    rc.beat.archetype === 'website_showcase' ||
    Boolean(rc.beat.svgLayers && rc.beat.svgLayers.length > 0) ||
    Boolean(
      rc.beat.imageDataUrl &&
        rc.beatImg &&
        rc.beat.archetype !== 'brand_logo_outro' &&
        effectiveTemplateId !== 'emerald-tech-explainer'
    )
  ) {
    return false;
  }
  switch (effectiveTemplateId) {
    case 'emerald-tech-explainer':
      renderEmeraldTechExplainer(rc);
      return true;
    case 'crimson-editorial-reels':
      renderCrimsonEditorialReels(rc);
      return true;
    case 'top-ranking-board':
      renderTopRankingBoard(rc);
      return true;
    case 'anthropic-saas-motion':
      renderAnthropicSaasMotion(rc);
      return true;
    case 'cad-brand-blueprint':
      renderCadBrandBlueprint(rc);
      return true;
    case 'tower-stats-3d':
      renderTowerStats3D(rc);
      return true;
    default:
      return false;
  }
}
