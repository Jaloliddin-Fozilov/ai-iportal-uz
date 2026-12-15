import type { SKRSContext2D, Image } from '@napi-rs/canvas';

export type StudioMarkKind =
  | 'diamond_monogram'
  | 'coffee_mark'
  | 'rocket_mark'
  | 'shield_mark'
  | 'prism_mark'
  | 'spark_mark';

export interface StudioPalette {
  isLight: boolean;
  bg1: string;
  bg2: string;
  bg3: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  mutedText: string;
  cardBg: string;
  cardBorder: string;
  pillText: string;
}

export interface StudioSceneInput {
  brandName: string;
  badge?: string;
  title: string;
  subtitle?: string;
  highlight?: string;
  statValue?: string;
  stepIndex: number;
  totalSteps: number;
  markKind?: StudioMarkKind;
  userLogo?: Image;
  stageMode?: 'guides' | 'pen' | 'reflect' | 'reveal' | 'blueprint';
  p: number;
  tGlobal: number;
  w: number;
  h: number;
  palette: StudioPalette;
  fontFn: (weight: 'normal' | 'bold', px: number, mono?: boolean) => string;
}

interface VectorMarkSpec {
  leftHalf: [number, number][];
  /** Additional interior cutout or second half-polygon */
  innerCut?: [number, number][];
  guidesX: number[];
  guidesY: number[];
  diagonals: [number, number, number, number][];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const k = clamp01(t);
  return 1 - Math.pow(1 - k, 3);
}

function easeOutBack(t: number): number {
  const k = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}

export function inferStudioMarkFromTopic(prompt: string): StudioMarkKind {
  const t = prompt.toLowerCase();
  if (/(kofe|qahva|coffee|espresso|latte|kafe|choy)/.test(t)) return 'coffee_mark';
  if (/(raketa|kosmos|rocket|startup|launch|speed|tez)/.test(t)) return 'rocket_mark';
  if (/(xavfsiz|himoya|bank|fintech|shield|security|moliya|crypto)/.test(t)) return 'shield_mark';
  if (/(ai\b|intellekt|neural|olmos|prism|data|cloud|studio)/.test(t)) return 'prism_mark';
  if (/(energiya|spark|flash|kuch|motiv|sport|energy|brand|logo|hh)/.test(t)) return 'diamond_monogram';
  return 'diamond_monogram';
}

/**
 * Geometric normalized coordinates in [-1..1] for left-half vector paths (mirrored across X=0).
 */
function getMarkSpec(kind: StudioMarkKind): VectorMarkSpec {
  if (kind === 'coffee_mark') {
    return {
      leftHalf: [
        [0, -0.82],
        [-0.58, -0.82],
        [-0.52, -0.05],
        [-0.36, 0.34],
        [0, 0.42],
        [0, 0.56],
        [-0.64, 0.56],
        [-0.50, 0.78],
        [0, 0.78],
      ],
      innerCut: [
        [-0.36, -0.62],
        [-0.08, -0.62],
        [-0.08, -0.18],
        [-0.32, -0.18],
      ],
      guidesX: [-0.64, -0.52, -0.36, -0.08, 0.08, 0.36, 0.52, 0.64],
      guidesY: [-0.82, -0.62, -0.18, 0.34, 0.56, 0.78],
      diagonals: [
        [-0.75, -0.82, 0.75, 0.82],
        [0.75, -0.82, -0.75, 0.82],
      ],
    };
  }
  if (kind === 'rocket_mark') {
    return {
      leftHalf: [
        [0, -0.95],
        [-0.22, -0.52],
        [-0.28, 0.08],
        [-0.58, 0.42],
        [-0.52, 0.72],
        [-0.22, 0.52],
        [-0.12, 0.85],
        [0, 0.65],
      ],
      guidesX: [-0.58, -0.28, -0.22, 0.22, 0.28, 0.58],
      guidesY: [-0.95, -0.52, 0.08, 0.42, 0.72, 0.85],
      diagonals: [
        [0, -0.95, -0.78, 0.45],
        [0, -0.95, 0.78, 0.45],
      ],
    };
  }
  if (kind === 'shield_mark') {
    return {
      leftHalf: [
        [0, -0.88],
        [-0.66, -0.64],
        [-0.66, -0.02],
        [-0.46, 0.46],
        [0, 0.88],
        [0, 0.58],
        [-0.34, 0.24],
        [-0.38, -0.38],
        [0, -0.54],
      ],
      guidesX: [-0.66, -0.38, -0.12, 0.12, 0.38, 0.66],
      guidesY: [-0.88, -0.64, -0.38, 0.24, 0.58, 0.88],
      diagonals: [
        [-0.66, -0.64, 0.66, 0.64],
        [0.66, -0.64, -0.66, 0.64],
      ],
    };
  }
  if (kind === 'prism_mark') {
    return {
      leftHalf: [
        [0, -0.92],
        [-0.62, -0.34],
        [-0.62, 0.34],
        [0, 0.92],
        [0, 0.46],
        [-0.28, 0.18],
        [-0.28, -0.18],
        [0, -0.46],
      ],
      guidesX: [-0.62, -0.28, -0.06, 0.06, 0.28, 0.62],
      guidesY: [-0.92, -0.46, -0.18, 0.18, 0.46, 0.92],
      diagonals: [
        [-0.74, -0.52, 0.74, 0.52],
        [0.74, -0.52, -0.74, 0.52],
      ],
    };
  }
  if (kind === 'spark_mark') {
    return {
      leftHalf: [
        [0, -0.92],
        [-0.18, -0.26],
        [-0.76, 0],
        [-0.18, 0.26],
        [0, 0.92],
      ],
      guidesX: [-0.76, -0.34, -0.18, 0.18, 0.34, 0.76],
      guidesY: [-0.92, -0.26, 0, 0.26, 0.92],
      diagonals: [
        [-0.76, -0.76, 0.76, 0.76],
        [0.76, -0.76, -0.76, 0.76],
      ],
    };
  }
  // Default: 'diamond_monogram' — Crisp Swiss vertical-pillar architectural emblem (HH-inspired geometric craft)
  return {
    leftHalf: [
      [-0.08, -0.88],
      [-0.26, -0.68],
      [-0.26, -0.08],
      [-0.48, -0.24],
      [-0.48, -0.48],
      [-0.68, -0.28],
      [-0.68, 0.48],
      [-0.48, 0.68],
      [-0.48, 0.12],
      [-0.26, 0.28],
      [-0.26, 0.68],
      [-0.08, 0.88],
    ],
    guidesX: [-0.68, -0.48, -0.26, -0.08, 0.08, 0.26, 0.48, 0.68],
    guidesY: [-0.88, -0.48, -0.24, 0.12, 0.48, 0.88],
    diagonals: [
      [-0.78, -0.18, 0.08, -0.98],
      [-0.78, 0.38, 0.08, 0.98],
      [0.78, -0.18, -0.08, -0.98],
      [0.78, 0.38, -0.08, 0.98],
    ],
  };
}

function roundRect(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCardWithShadow(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fillColor: string,
  borderColor: string,
  scale: number
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 28 * scale;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 14 * scale;
  ctx.fillStyle = fillColor;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.2 * scale;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.restore();
}

function drawContainedLogo(
  ctx: SKRSContext2D,
  img: Image,
  cx: number,
  cy: number,
  maxSize: number,
  alpha = 1
): { drawW: number; drawH: number } {
  const iw = Math.max(1, img.width || 1);
  const ih = Math.max(1, img.height || 1);
  const ratio = Math.min(maxSize / iw, maxSize / ih);
  const drawW = iw * ratio;
  const drawH = ih * ratio;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();
  return { drawW, drawH };
}

/**
 * Draws huge subtle architectural wireframe geometry behind the artboard.
 */
function drawBackdropArchitecture(
  ctx: SKRSContext2D,
  spec: VectorMarkSpec,
  cx: number,
  cy: number,
  size: number,
  scale: number,
  strokeColor: string
): void {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.4 * scale;

  const drawPoly = (pts: [number, number][], mirror = false) => {
    ctx.beginPath();
    pts.forEach(([nx, ny], i) => {
      const px = cx + (mirror ? -nx : nx) * size;
      const py = cy + ny * size;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
  };

  drawPoly(spec.leftHalf, false);
  drawPoly(spec.leftHalf, true);

  ctx.beginPath();
  ctx.arc(cx + size * 0.62, cy + size * 0.42, size * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawToolDock(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  scale: number,
  activeIdx: number,
  palette: StudioPalette,
  p: number
): void {
  const dockW = 46 * scale;
  const itemH = 44 * scale;
  const count = 5;
  const dockH = count * itemH + 14 * scale;
  const enter = easeOutBack(clamp01((p - 0.04) / 0.2));

  ctx.save();
  ctx.globalAlpha = clamp01(enter);
  ctx.translate(0, (1 - clamp01(enter)) * 18 * scale);

  const cardFill = palette.isLight ? 'rgba(255,255,255,0.96)' : 'rgba(20, 28, 38, 0.92)';
  const cardEdge = palette.isLight ? 'rgba(20,34,40,0.08)' : 'rgba(255,255,255,0.14)';
  drawCardWithShadow(ctx, x, y, dockW, dockH, 12 * scale, cardFill, cardEdge, scale);

  for (let i = 0; i < count; i++) {
    const ix = x + dockW / 2;
    const iy = y + 7 * scale + i * itemH + itemH / 2;
    const isAct = i === activeIdx;

    if (isAct) {
      ctx.fillStyle = palette.primary;
      roundRect(ctx, x + 6 * scale, iy - 17 * scale, dockW - 12 * scale, 34 * scale, 8 * scale);
      ctx.fill();
    }

    ctx.strokeStyle = isAct ? palette.pillText : palette.mutedText;
    ctx.fillStyle = isAct ? palette.pillText : palette.mutedText;
    ctx.lineWidth = 1.6 * scale;

    if (i === 0) {
      // Menu / grid bars
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(ix - 8 * scale, iy + b * 5 * scale);
        ctx.lineTo(ix + 8 * scale, iy + b * 5 * scale);
        ctx.stroke();
      }
    } else if (i === 1) {
      // Diagonal line tool
      ctx.beginPath();
      ctx.moveTo(ix - 7 * scale, iy + 7 * scale);
      ctx.lineTo(ix + 7 * scale, iy - 7 * scale);
      ctx.stroke();
    } else if (i === 2) {
      // Pen nib
      ctx.beginPath();
      ctx.moveTo(ix, iy - 9 * scale);
      ctx.lineTo(ix + 6 * scale, iy + 2 * scale);
      ctx.lineTo(ix, iy + 8 * scale);
      ctx.lineTo(ix - 6 * scale, iy + 2 * scale);
      ctx.closePath();
      ctx.stroke();
    } else if (i === 3) {
      // Reflect triangles
      ctx.beginPath();
      ctx.moveTo(ix - 2 * scale, iy - 7 * scale);
      ctx.lineTo(ix - 8 * scale, iy + 6 * scale);
      ctx.lineTo(ix - 2 * scale, iy + 6 * scale);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ix + 2 * scale, iy - 7 * scale);
      ctx.lineTo(ix + 8 * scale, iy + 6 * scale);
      ctx.lineTo(ix + 2 * scale, iy + 6 * scale);
      ctx.closePath();
      ctx.stroke();
    } else {
      // Shape / rounded rect
      roundRect(ctx, ix - 7 * scale, iy - 7 * scale, 14 * scale, 14 * scale, 3 * scale);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPaletteRail(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  scale: number,
  palette: StudioPalette,
  p: number
): void {
  const railW = 46 * scale;
  const swatches = palette.isLight
    ? ['#f4f1ea', '#d8e7eb', palette.primary, '#142228', palette.secondary]
    : [palette.text, palette.accent, palette.primary, palette.secondary, palette.bg2];
  const step = 34 * scale;
  const railH = swatches.length * step + 18 * scale;
  const enter = easeOutBack(clamp01((p - 0.08) / 0.2));

  ctx.save();
  ctx.globalAlpha = clamp01(enter);
  ctx.translate(0, (1 - clamp01(enter)) * 18 * scale);
  const cardFill = palette.isLight ? 'rgba(255,255,255,0.96)' : 'rgba(20, 28, 38, 0.92)';
  const cardEdge = palette.isLight ? 'rgba(20,34,40,0.08)' : 'rgba(255,255,255,0.14)';
  drawCardWithShadow(ctx, x, y, railW, railH, 12 * scale, cardFill, cardEdge, scale);

  swatches.forEach((col, idx) => {
    const sy = y + 24 * scale + idx * step;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x + railW / 2, sy, 13 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });
  ctx.restore();
}

function drawStudioCursor(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  badgeText: string,
  badgeBg: string,
  badgeFg: string,
  scale: number
): void {
  ctx.save();
  // Soft reticle behind cursor
  ctx.strokeStyle = 'rgba(27, 77, 84, 0.28)';
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.arc(x, y, 14 * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp cursor arrow pointer
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 12 * scale, y + 10 * scale);
  ctx.lineTo(x + 5 * scale, y + 11 * scale);
  ctx.lineTo(x + 2 * scale, y + 17 * scale);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();

  if (badgeText) {
    ctx.font = 'bold ' + Math.round(12 * scale) + 'px sans-serif';
    const tw = ctx.measureText(badgeText).width + 18 * scale;
    const th = 22 * scale;
    const bx = x + 14 * scale;
    const by = y + 16 * scale;
    ctx.fillStyle = badgeBg;
    roundRect(ctx, bx, by, tw, th, 6 * scale);
    ctx.fill();
    ctx.fillStyle = badgeFg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bx + tw / 2, by + th / 2);
  }
  ctx.restore();
}

function drawStudioHudCards(params: {
  ctx: SKRSContext2D;
  w: number;
  h: number;
  scale: number;
  boardX: number;
  boardY: number;
  boardW: number;
  boardH: number;
  brandName: string;
  subtitleTag: string;
  stepNum: number;
  totalSteps: number;
  stageLabel: string;
  coordX: number;
  coordY: number;
  counterLabel: string;
  p: number;
  palette: StudioPalette;
  fontFn: (weight: 'normal' | 'bold', px: number, mono?: boolean) => string;
}): void {
  const {
    ctx,
    scale,
    boardX,
    boardY,
    boardW,
    boardH,
    brandName,
    subtitleTag,
    stepNum,
    totalSteps,
    stageLabel,
    coordX,
    coordY,
    counterLabel,
    p,
    palette,
    fontFn,
  } = params;

  const cardFill = palette.isLight ? 'rgba(255,255,255,0.96)' : 'rgba(18, 25, 36, 0.92)';
  const cardEdge = palette.isLight ? 'rgba(20,34,40,0.08)' : 'rgba(255,255,255,0.14)';

  // Top-left brand identity pill above artboard
  const topW = Math.min(boardW * 0.72, 230 * scale);
  const topH = 54 * scale;
  const topX = boardX - 18 * scale;
  const topY = boardY - topH - 22 * scale;
  drawCardWithShadow(ctx, topX, topY, topW, topH, 10 * scale, cardFill, cardEdge, scale);
  ctx.save();
  ctx.fillStyle = palette.text;
  ctx.font = fontFn('bold', Math.round(16 * scale), true);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(brandName.toUpperCase().slice(0, 16), topX + 16 * scale, topY + 11 * scale);
  ctx.fillStyle = palette.mutedText;
  ctx.font = fontFn('normal', Math.round(10 * scale), true);
  ctx.fillText(subtitleTag.toUpperCase().slice(0, 26), topX + 16 * scale, topY + 32 * scale);
  ctx.restore();

  // Bottom-left progress stage pill
  const blW = Math.min(boardW * 0.62, 224 * scale);
  const blH = 68 * scale;
  const blX = boardX - 12 * scale;
  const blY = boardY + boardH + 22 * scale;
  drawCardWithShadow(ctx, blX, blY, blW, blH, 10 * scale, cardFill, cardEdge, scale);
  ctx.save();
  ctx.fillStyle = palette.mutedText;
  ctx.font = fontFn('normal', Math.round(11 * scale), true);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`0${stepNum} / 0${totalSteps}`, blX + 14 * scale, blY + 11 * scale);

  ctx.fillStyle = palette.secondary;
  roundRect(ctx, blX + blW - 22 * scale, blY + 11 * scale, 9 * scale, 9 * scale, 2 * scale);
  ctx.fill();

  ctx.fillStyle = palette.text;
  ctx.font = fontFn('bold', Math.round(20 * scale), false);
  ctx.fillText(stageLabel.toUpperCase().slice(0, 14), blX + 14 * scale, blY + 27 * scale);

  // Slim progress track inside card bottom
  ctx.fillStyle = palette.isLight ? 'rgba(20,34,40,0.08)' : 'rgba(255,255,255,0.12)';
  roundRect(ctx, blX + 14 * scale, blY + blH - 11 * scale, blW - 28 * scale, 3 * scale, 1.5 * scale);
  ctx.fill();
  ctx.fillStyle = palette.primary;
  roundRect(ctx, blX + 14 * scale, blY + blH - 11 * scale, Math.max(8 * scale, (blW - 28 * scale) * clamp01(p * 1.1)), 3 * scale, 1.5 * scale);
  ctx.fill();
  ctx.restore();

  // Bottom-right live monospace coordinate telemetry pill
  const brW = 152 * scale;
  const brH = 54 * scale;
  const brX = boardX + boardW - brW + 18 * scale;
  const brY = blY + 16 * scale;
  drawCardWithShadow(ctx, brX, brY, brW, brH, 10 * scale, cardFill, cardEdge, scale);
  ctx.save();
  ctx.fillStyle = palette.mutedText;
  ctx.font = fontFn('normal', Math.round(11 * scale), true);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const cxStr = String(Math.round(coordX)).padStart(4, '0');
  const cyStr = String(Math.round(coordY)).padStart(4, '0');
  ctx.fillText(`X ${cxStr} Y ${cyStr}`, brX + 13 * scale, brY + 11 * scale);
  ctx.fillStyle = palette.text;
  ctx.font = fontFn('bold', Math.round(11 * scale), true);
  ctx.fillText(counterLabel, brX + 13 * scale, brY + 29 * scale);
  ctx.restore();
}

/**
 * 1. BLUEPRINT_DRAFT / VECTOR_CONSTRUCT — Live Architectural Workspace with 3D Artboard,
 *    Shooting Hairline Guides, Active Tool Dock, Pen Path Construction, Hatching & Symmetry Reflection!
 */
export function renderStudioDraftOrConstruct(ctx: SKRSContext2D, input: StudioSceneInput): void {
  const { w, h, p, tGlobal, palette, fontFn, brandName, badge, title, stepIndex, totalSteps } = input;
  const scale = Math.min(w, h) / 720;
  const markKind = input.markKind || 'diamond_monogram';
  const spec = getMarkSpec(markKind);
  const mode = input.stageMode || 'pen';

  const artW = w * 0.58;
  const artH = h * 0.44;
  const artX = w * 0.51 - artW / 2;
  const artY = h * 0.48 - artH / 2;
  const artCx = artX + artW / 2;
  const artCy = artY + artH / 2;
  const markSize = Math.min(artW, artH) * 0.40;

  // Giant architectural backdrop wireframes
  drawBackdropArchitecture(
    ctx,
    spec,
    w * 0.56,
    h * 0.48,
    Math.min(w, h) * 0.46,
    scale,
    palette.isLight ? 'rgba(27, 77, 84, 0.14)' : 'rgba(255, 255, 255, 0.08)'
  );

  // Subtle perspective tilt breathing gently like a physical tabletop camera
  const tilt = (mode === 'guides' ? -0.022 : 0.012) + Math.sin(tGlobal * 0.9) * 0.008;

  ctx.save();
  ctx.translate(artCx, artCy);
  ctx.transform(1, tilt, tilt * -0.5, 1, 0, 0);
  ctx.translate(-artCx, -artCy);

  const boardFill = palette.isLight ? '#fcfaf5' : '#101824';
  const boardBorder = palette.isLight ? 'rgba(20, 34, 40, 0.09)' : 'rgba(255, 255, 255, 0.14)';
  drawCardWithShadow(ctx, artX, artY, artW, artH, 4 * scale, boardFill, boardBorder, scale);

  // Subtle vertical blue-tinted construction grid columns (like reference Studio UI)
  const stripeReveal = mode === 'guides' ? easeOutCubic(clamp01((p - 0.15) / 0.45)) : 1;
  if (stripeReveal > 0.01) {
    ctx.save();
    ctx.globalAlpha = stripeReveal * (palette.isLight ? 0.55 : 0.14);
    ctx.fillStyle = palette.isLight ? '#d8e7eb' : palette.primary;
    const cols = [-0.58, -0.17, 0.17, 0.58];
    const colW = markSize * 0.18;
    cols.forEach((cxNorm) => {
      const sx = artCx + cxNorm * markSize - colW / 2;
      ctx.fillRect(sx, artY + 4 * scale, colW, artH - 8 * scale);
    });
    ctx.restore();
  }

  // Edge-to-edge shooting hairline construction guides
  const guideStroke = palette.isLight ? 'rgba(27, 77, 84, 0.48)' : 'rgba(148, 163, 184, 0.42)';
  ctx.save();
  ctx.strokeStyle = guideStroke;
  ctx.lineWidth = 1.0 * scale;

  const gxCount = spec.guidesX.length;
  const gyCount = spec.guidesY.length;
  const guideProg = mode === 'guides' ? easeOutCubic(clamp01(p / 0.65)) : 1;

  spec.guidesX.slice(0, Math.ceil(gxCount * guideProg)).forEach((nx) => {
    const x = artCx + nx * markSize;
    ctx.beginPath();
    ctx.moveTo(x, artY - h * 0.22 * guideProg);
    ctx.lineTo(x, artY + artH + h * 0.22 * guideProg);
    ctx.stroke();
  });
  spec.guidesY.slice(0, Math.ceil(gyCount * guideProg)).forEach((ny, yi) => {
    const y = artCy + ny * markSize;
    ctx.beginPath();
    ctx.moveTo(artX - 72 * scale * guideProg, y);
    ctx.lineTo(artX + artW + 72 * scale * guideProg, y);
    ctx.stroke();

    if (mode === 'guides' && yi < 2) {
      const pxVal = yi === 0 ? 31 : 264;
      ctx.fillStyle = palette.primary;
      roundRect(ctx, artX + 10 * scale, y - 9 * scale, 46 * scale, 16 * scale, 4 * scale);
      ctx.fill();
      ctx.fillStyle = palette.pillText;
      ctx.font = fontFn('bold', Math.round(10 * scale), true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Y ${pxVal}`, artX + 33 * scale, y - 1 * scale);
    }
  });

  // Diagonal symmetry guide rays
  if (guideProg > 0.25) {
    ctx.globalAlpha = clamp01((guideProg - 0.25) * 1.4) * 0.7;
    spec.diagonals.forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(artCx + x1 * markSize, artCy + y1 * markSize);
      ctx.lineTo(artCx + x2 * markSize, artCy + y2 * markSize);
      ctx.stroke();
    });
  }
  ctx.restore();

  // Subtle ghosted reference when user uploaded their own custom logo/asset
  if (input.userLogo && mode === 'guides') {
    const fadeLogo = easeOutCubic(clamp01((p - 0.15) / 0.45));
    drawContainedLogo(ctx, input.userLogo, artCx, artCy, markSize * 1.95, fadeLogo * 0.18);
  }

  // Vector construction path OR Custom Uploaded Logo Construction Trace + Hatching + Symmetry Reflection
  const pts = spec.leftHalf;
  let curTipX = artCx + pts[0][0] * markSize;
  let curTipY = artCy + pts[0][1] * markSize;
  let activeSegs = 0;

  if (mode !== 'guides' && input.userLogo) {
    const logoBoxSize = markSize * 2.05;
    const drawProg = mode === 'pen' ? easeOutCubic(clamp01(p / 0.78)) : 1;
    const halfB = logoBoxSize / 2;

    if (mode === 'pen') {
      // Reveal uploaded logo smoothly top-to-bottom + CAD diagonal hatch overlay in blueprint zone
      ctx.save();
      ctx.beginPath();
      ctx.rect(artCx - halfB, artCy - halfB, logoBoxSize, logoBoxSize * drawProg);
      ctx.clip();
      drawContainedLogo(ctx, input.userLogo, artCx, artCy, logoBoxSize, 0.96);

      // Subtle architectural hatch scanline along active construction edge
      const bandY = artCy - halfB + logoBoxSize * drawProg;
      ctx.strokeStyle = palette.isLight ? 'rgba(27, 77, 84, 0.25)' : `${palette.accent}55`;
      ctx.lineWidth = 1.2 * scale;
      for (let hx = -halfB; hx < halfB + 40; hx += 12 * scale) {
        ctx.beginPath();
        ctx.moveTo(artCx + hx, bandY - 26 * scale);
        ctx.lineTo(artCx + hx + 26 * scale, bandY);
        ctx.stroke();
      }
      ctx.restore();

      // Trace clean bounding vector frame & anchor corners around custom logo
      const corners: [number, number][] = [
        [artCx - halfB, artCy - halfB],
        [artCx + halfB, artCy - halfB],
        [artCx + halfB, artCy + halfB],
        [artCx - halfB, artCy + halfB],
      ];
      ctx.save();
      ctx.strokeStyle = palette.text;
      ctx.lineWidth = 2.0 * scale;
      const segs = 4;
      const ep = drawProg * segs;
      const act = Math.floor(ep);
      const part = ep - act;
      ctx.beginPath();
      for (let i = 0; i <= Math.min(act, segs - 1); i++) {
        const [x1, y1] = corners[i];
        const [x2, y2] = corners[(i + 1) % 4];
        if (i === 0) ctx.moveTo(x1, y1);
        if (i < act) {
          ctx.lineTo(x2, y2);
        } else {
          curTipX = x1 + (x2 - x1) * part;
          curTipY = y1 + (y2 - y1) * part;
          ctx.lineTo(curTipX, curTipY);
        }
      }
      ctx.stroke();
      corners.slice(0, Math.min(4, act + 1)).forEach(([px, py]) => {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = palette.text;
        ctx.lineWidth = 1.6 * scale;
        ctx.fillRect(px - 3.6 * scale, py - 3.6 * scale, 7.2 * scale, 7.2 * scale);
        ctx.strokeRect(px - 3.6 * scale, py - 3.6 * scale, 7.2 * scale, 7.2 * scale);
      });
      ctx.restore();
      activeSegs = Math.min(pts.length - 1, Math.round(drawProg * pts.length));
    } else {
      // Reflect phase: Left half locked + mirror reveal wiping smoothly to full logo
      const refP = easeOutCubic(clamp01((p - 0.12) / 0.58));
      ctx.save();
      ctx.beginPath();
      ctx.rect(artCx - halfB, artCy - halfB, halfB, logoBoxSize);
      ctx.clip();
      drawContainedLogo(ctx, input.userLogo, artCx, artCy, logoBoxSize, 1);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(artCx, artCy - halfB, halfB * refP, logoBoxSize);
      ctx.clip();
      drawContainedLogo(ctx, input.userLogo, artCx, artCy, logoBoxSize, refP);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = 1.8 * scale;
      ctx.setLineDash([6 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(artCx, artY - 40 * scale);
      ctx.lineTo(artCx, artY + artH + 40 * scale);
      ctx.stroke();
      ctx.restore();

      curTipX = artCx + halfB * refP * 0.45;
      curTipY = artCy - halfB * 0.25;
      activeSegs = pts.length - 1;
    }
  } else if (mode !== 'guides') {
    const drawProg = mode === 'pen' ? easeOutCubic(clamp01(p / 0.72)) : 1;
    const totalSegs = pts.length - 1;
    const exactProgress = drawProg * totalSegs;
    activeSegs = Math.floor(exactProgress);
    const partial = exactProgress - activeSegs;

    // 1. Diagonal CAD cross-hatch shading inside completed/active left shape
    const hatchAlpha =
      mode === 'reflect' ? 1 : mode === 'pen' ? clamp01((p - 0.48) / 0.28) : 1;
    if (hatchAlpha > 0.05) {
      ctx.save();
      ctx.globalAlpha = hatchAlpha * 0.65;
      ctx.beginPath();
      pts.forEach(([nx, ny], i) => {
        const px = artCx + nx * markSize;
        const py = artCy + ny * markSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = palette.isLight ? 'rgba(216, 231, 235, 0.55)' : `${palette.primary}33`;
      ctx.fill();
      ctx.clip();

      ctx.strokeStyle = palette.isLight ? 'rgba(20, 34, 40, 0.36)' : `${palette.accent}66`;
      ctx.lineWidth = 1.1 * scale;
      for (let hx = -artW; hx < artW; hx += 11 * scale) {
        ctx.beginPath();
        ctx.moveTo(artCx + hx, artY + artH);
        ctx.lineTo(artCx + hx + artH * 0.75, artY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Crisp vector stroke & anchor vertex boxes (left half)
    ctx.save();
    ctx.strokeStyle = palette.text;
    ctx.lineWidth = 2.6 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([nx, ny], idx) => {
      const px = artCx + nx * markSize;
      const py = artCy + ny * markSize;
      if (idx === 0) {
        ctx.moveTo(px, py);
      } else if (idx <= activeSegs) {
        ctx.lineTo(px, py);
        curTipX = px;
        curTipY = py;
      } else if (idx === activeSegs + 1 && partial > 0) {
        const prev = pts[idx - 1];
        const prevX = artCx + prev[0] * markSize;
        const prevY = artCy + prev[1] * markSize;
        curTipX = prevX + (px - prevX) * partial;
        curTipY = prevY + (py - prevY) * partial;
        ctx.lineTo(curTipX, curTipY);
      }
    });
    if (drawProg >= 0.99) ctx.closePath();
    ctx.stroke();

    // Square vector anchor handles (□)
    const shownNodes = Math.min(pts.length, activeSegs + 1);
    for (let i = 0; i < shownNodes; i++) {
      const px = artCx + pts[i][0] * markSize;
      const py = artCy + pts[i][1] * markSize;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = palette.text;
      ctx.lineWidth = 1.6 * scale;
      ctx.fillRect(px - 3.6 * scale, py - 3.6 * scale, 7.2 * scale, 7.2 * scale);
      ctx.strokeRect(px - 3.6 * scale, py - 3.6 * scale, 7.2 * scale, 7.2 * scale);
    }
    ctx.restore();

    // 3. Symmetry Reflection Phase (`mode === 'reflect'`)
    if (mode === 'reflect') {
      const refP = easeOutCubic(clamp01((p - 0.15) / 0.55));
      // Dashed terracotta center symmetry axis
      ctx.save();
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = 1.6 * scale;
      ctx.setLineDash([6 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(artCx, artY - 40 * scale);
      ctx.lineTo(artCx, artY + artH + 40 * scale);
      ctx.stroke();
      ctx.restore();

      if (refP > 0.05) {
        ctx.save();
        ctx.globalAlpha = refP * 0.78;
        ctx.strokeStyle = palette.text;
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        pts.forEach(([nx, ny], idx) => {
          const mx = artCx - nx * markSize * refP;
          const my = artCy + ny * markSize;
          if (idx === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        });
        ctx.closePath();
        ctx.fillStyle = palette.isLight ? 'rgba(216, 231, 235, 0.35)' : `${palette.secondary}28`;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      curTipX = artCx + 24 * scale;
      curTipY = artCy - markSize * 0.25;
    }

    // Live dimension badge on active pen tip (like "130 px")
    if (mode === 'pen' && drawProg < 0.96) {
      ctx.save();
      const dimVal = Math.round(90 + partial * 64);
      const cardFill = palette.isLight ? 'rgba(255,255,255,0.96)' : 'rgba(18,25,36,0.94)';
      drawCardWithShadow(ctx, curTipX - 72 * scale, curTipY - 12 * scale, 58 * scale, 22 * scale, 6 * scale, cardFill, 'rgba(0,0,0,0.08)', scale);
      ctx.fillStyle = palette.text;
      ctx.font = fontFn('bold', Math.round(11 * scale), true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${dimVal} px`, curTipX - 43 * scale, curTipY - 1 * scale);
      ctx.restore();
    }
  } else {
    curTipX = artCx + (Math.sin(tGlobal * 2.2) * 0.3) * markSize;
    curTipY = artCy - 0.1 * markSize + Math.cos(tGlobal * 1.8) * 0.25 * markSize;
  }

  // Animated Studio Cursor & Action Badge (`Pen` / `Reflect`)
  drawStudioCursor(
    ctx,
    curTipX,
    curTipY,
    mode === 'reflect' ? 'Reflect' : mode === 'pen' ? 'Pen' : '',
    mode === 'reflect' ? palette.secondary : palette.primary,
    palette.pillText,
    scale
  );

  ctx.restore(); // restore 3D tilt transform

  // Floating Left Tool Dock & Right Swatch Palette Rail
  const activeTool = mode === 'guides' ? 1 : mode === 'reflect' ? 3 : 2;
  drawToolDock(ctx, Math.max(12 * scale, artX - 66 * scale), artCy - 95 * scale, scale, activeTool, palette, p);
  drawPaletteRail(ctx, Math.min(w - 58 * scale, artX + artW + 20 * scale), artCy - 95 * scale, scale, palette, p);

  // Floating Telemetry Header & Bottom HUD Cards
  const totalPts = pts.length * 2;
  const countTxt =
    mode === 'guides'
      ? `LINES ${String(Math.round(2 + p * 22)).padStart(2, '0')} / 24`
      : mode === 'reflect'
      ? `POINTS ${totalPts} / ${totalPts}`
      : `POINTS ${String(Math.min(pts.length, Math.max(1, activeSegs + 1))).padStart(2, '0')} / ${totalPts}`;

  drawStudioHudCards({
    ctx,
    w,
    h,
    scale,
    boardX: artX,
    boardY: artY,
    boardW: artW,
    boardH: artH,
    brandName,
    subtitleTag: badge || 'STUDIO CRAFT · 2026',
    stepNum: stepIndex + 1,
    totalSteps,
    stageLabel: title,
    coordX: curTipX,
    coordY: curTipY,
    counterLabel: countTxt,
    p,
    palette,
    fontFn,
  });
}

/**
 * 2. ARCH_REVEAL — Clean Vector Emblem Lock-In + Tonal Background Watermark or CAD Spec Overlay!
 */
export function renderStudioArchReveal(ctx: SKRSContext2D, input: StudioSceneInput): void {
  const { w, h, p, tGlobal, palette, fontFn, brandName, title, subtitle, stepIndex } = input;
  const scale = Math.min(w, h) / 720;
  const markKind = input.markKind || 'diamond_monogram';
  const spec = getMarkSpec(markKind);

  const zoom = 0.88 + 0.12 * easeOutCubic(clamp01(p / 0.55));
  const markSize = Math.min(w, h) * 0.24 * zoom;
  const showBlueprintLines = input.stageMode === 'blueprint' || stepIndex % 2 === 1;

  // Giant subtle tonal watermark behind final mark
  if (!showBlueprintLines) {
    ctx.save();
    ctx.globalAlpha = 0.12 + 0.04 * Math.sin(tGlobal * 1.4);
    if (input.userLogo) {
      drawContainedLogo(ctx, input.userLogo, w * 0.44, h * 0.50, Math.min(w, h) * 0.85, 1);
    } else {
      drawMarkFilled(ctx, spec, w * 0.42, h * 0.52, Math.min(w, h) * 0.95, palette.secondary);
    }
    ctx.restore();

    // Subtle concentric rings
    ctx.save();
    ctx.strokeStyle = palette.isLight ? 'rgba(27, 77, 84, 0.10)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.4 * scale;
    [0.32, 0.46].forEach((rMul) => {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.min(w, h) * rMul, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    if (input.userLogo) {
      drawContainedLogo(ctx, input.userLogo, w / 2, h / 2, markSize * 2.15, 1);
    } else {
      drawMarkFilled(ctx, spec, w / 2, h / 2, markSize, palette.primary);
    }
  } else {
    // Technical CAD wireframe blueprint overlay with corner telemetry!
    ctx.save();
    ctx.strokeStyle = palette.isLight ? 'rgba(27, 77, 84, 0.26)' : 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = 1.0 * scale;
    spec.guidesX.forEach((nx) => {
      const gx = w / 2 + nx * markSize;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    });
    spec.guidesY.forEach((ny) => {
      const gy = h / 2 + ny * markSize;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    });
    spec.diagonals.forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(w / 2 + x1 * markSize, h / 2 + y1 * markSize);
      ctx.lineTo(w / 2 + x2 * markSize, h / 2 + y2 * markSize);
      ctx.stroke();
    });
    ctx.restore();

    // Tinted CAD hatched polygon + crisp wireframe outline + node handles OR User Custom Asset
    if (input.userLogo) {
      const boxS = markSize * 2.05;
      drawContainedLogo(ctx, input.userLogo, w / 2, h / 2, boxS, 0.96);
      ctx.save();
      ctx.strokeStyle = palette.text;
      ctx.lineWidth = 1.8 * scale;
      ctx.strokeRect(w / 2 - boxS / 2, h / 2 - boxS / 2, boxS, boxS);
      [
        [w / 2 - boxS / 2, h / 2 - boxS / 2],
        [w / 2 + boxS / 2, h / 2 - boxS / 2],
        [w / 2 + boxS / 2, h / 2 + boxS / 2],
        [w / 2 - boxS / 2, h / 2 + boxS / 2],
      ].forEach(([px, py]) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 3.5 * scale, py - 3.5 * scale, 7 * scale, 7 * scale);
        ctx.strokeRect(px - 3.5 * scale, py - 3.5 * scale, 7 * scale, 7 * scale);
      });
      ctx.restore();
    } else {
      ctx.save();
      const fillCol = palette.isLight ? 'rgba(27, 77, 84, 0.12)' : `${palette.primary}22`;
      drawMarkFilled(ctx, spec, w / 2, h / 2, markSize, fillCol, palette.text, 2.2 * scale, true);
      ctx.restore();
    }

    // Four clean corner CAD captions
    ctx.save();
    ctx.fillStyle = palette.mutedText;
    ctx.font = fontFn('normal', Math.round(13 * scale), true);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(brandName.toUpperCase().slice(0, 14), 38 * scale, h * 0.21);
    ctx.fillText(`POINTS ${spec.leftHalf.length} × 2`, 38 * scale, h * 0.79);
    ctx.textAlign = 'right';
    ctx.fillText('CONSTRUCTION', w - 38 * scale, h * 0.21);
    ctx.fillText('SCALE 1:1', w - 38 * scale, h * 0.79);
    ctx.restore();
  }

  // Optional crisp bottom editorial caption bar above subtitle pill
  if (title && !showBlueprintLines) {
    const tp = easeOutCubic(clamp01((p - 0.15) / 0.25));
    ctx.save();
    ctx.globalAlpha = tp;
    ctx.fillStyle = palette.text;
    ctx.font = fontFn('bold', Math.round(28 * scale), false);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(title, w / 2, h * 0.70);
    if (subtitle) {
      ctx.fillStyle = palette.mutedText;
      ctx.font = fontFn('normal', Math.round(17 * scale), false);
      ctx.fillText(subtitle.slice(0, 56), w / 2, h * 0.745);
    }
    ctx.restore();
  }
}

/**
 * 3. DEVICE_SHOWCASE — Sleek Cropped / Tilted iPhone Dynamic Island Frame Displaying App Icon & Product UI!
 */
export function renderStudioDeviceShowcase(ctx: SKRSContext2D, input: StudioSceneInput): void {
  const { w, h, p, tGlobal, palette, fontFn, brandName, title, statValue } = input;
  const scale = Math.min(w, h) / 720;
  const markKind = input.markKind || 'diamond_monogram';
  const spec = getMarkSpec(markKind);

  const enter = easeOutBack(clamp01(p / 0.28));
  const zoom = 0.94 + 0.06 * clamp01(enter) + 0.015 * Math.sin(tGlobal * 1.4);

  // Dark deep-teal studio backdrop for crisp contrast with luminous phone screen
  ctx.save();
  ctx.fillStyle = palette.isLight ? '#0a2227' : '#060c14';
  ctx.fillRect(0, 0, w, h);

  ctx.translate(w / 2, h * 0.56);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h * 0.56);

  const phoneW = w * 0.84;
  const phoneH = h * 0.76;
  const phoneX = w * 0.52 - phoneW * 0.44;
  const phoneY = h * 0.14;
  const frameR = 64 * scale;

  // Outer titanium bezel + dark OLED rim
  ctx.fillStyle = '#0f282e';
  ctx.strokeStyle = '#254a52';
  ctx.lineWidth = 4 * scale;
  roundRect(ctx, phoneX, phoneY, phoneW, phoneH, frameR);
  ctx.fill();
  ctx.stroke();

  const scrPad = 14 * scale;
  const sx = phoneX + scrPad;
  const sy = phoneY + scrPad;
  const sw = phoneW - scrPad * 2;
  const sh = phoneH - scrPad * 2;
  ctx.fillStyle = '#14373f';
  roundRect(ctx, sx, sy, sw, sh, frameR - 10 * scale);
  ctx.fill();

  // Status bar: "9:41" & Dynamic Island pill
  ctx.fillStyle = '#ffffff';
  ctx.font = fontFn('bold', Math.round(24 * scale), false);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('9:41', sx + 48 * scale, sy + 54 * scale);

  ctx.fillStyle = '#070a0d';
  roundRect(ctx, sx + sw * 0.54, sy + 36 * scale, 180 * scale, 36 * scale, 18 * scale);
  ctx.fill();

  // iOS App Grid Layout: Hero Brand Squircle + Sibling App Skeleton Tiles
  const iconSize = Math.min(sw * 0.46, 260 * scale);
  const ix = sx + 42 * scale;
  const iy = sy + 114 * scale;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 24 * scale;
  ctx.shadowOffsetY = 12 * scale;
  ctx.fillStyle = '#f4f1ea';
  roundRect(ctx, ix, iy, iconSize, iconSize, 52 * scale);
  ctx.fill();
  ctx.restore();

  if (input.userLogo) {
    drawContainedLogo(ctx, input.userLogo, ix + iconSize / 2, iy + iconSize / 2, iconSize * 0.72, 1);
  } else {
    drawMarkFilled(
      ctx,
      spec,
      ix + iconSize / 2,
      iy + iconSize / 2,
      iconSize * 0.34,
      palette.isLight ? palette.primary : '#1b4d54'
    );
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = fontFn('normal', Math.round(22 * scale), false);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(brandName.slice(0, 14), ix + iconSize / 2, iy + iconSize + 18 * scale);

  // Neighbor frosted app tiles (just like iOS SpringBoard)
  const rx = ix + iconSize + 36 * scale;
  if (rx < sx + sw - 20 * scale) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, rx, iy, iconSize, iconSize, 52 * scale);
    ctx.fill();
  }
  const row2Y = iy + iconSize + 72 * scale;
  [ix, rx].forEach((tx, idx) => {
    if (tx > sx + sw - 20 * scale) return;
    ctx.fillStyle = idx === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.06)';
    roundRect(ctx, tx, row2Y, iconSize, iconSize, 52 * scale);
    ctx.fill();
    if (idx === 0 && (title || statValue)) {
      const bigLabel = (statValue && statValue.length <= 7 ? statValue : '2026');
      ctx.fillStyle = '#a7f3d0';
      ctx.font = fontFn('bold', Math.round(28 * scale), false);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bigLabel, tx + iconSize / 2, row2Y + iconSize * 0.42);
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      let subFs = Math.round(14 * scale);
      const subTxt = (title || 'LAUNCH').slice(0, 20);
      ctx.font = fontFn('normal', subFs, false);
      while (subFs > 9 * scale && ctx.measureText(subTxt).width > iconSize * 0.82) {
        subFs = Math.round(subFs * 0.88);
        ctx.font = fontFn('normal', subFs, false);
      }
      ctx.fillText(subTxt, tx + iconSize / 2, row2Y + iconSize * 0.66);
    }
  });

  ctx.restore();
}

function drawMarkFilled(
  ctx: SKRSContext2D,
  spec: VectorMarkSpec,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  stroke?: string,
  strokeW = 2,
  withHandles = false
): void {
  const drawHalf = (mirror: boolean) => {
    ctx.beginPath();
    spec.leftHalf.forEach(([nx, ny], i) => {
      const px = cx + (mirror ? -nx : nx) * size;
      const py = cy + ny * size;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokeW;
      ctx.stroke();
    }
    if (withHandles) {
      spec.leftHalf.forEach(([nx, ny]) => {
        const px = cx + (mirror ? -nx : nx) * size;
        const py = cy + ny * size;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = stroke || '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.fillRect(px - 3, py - 3, 6, 6);
        ctx.strokeRect(px - 3, py - 3, 6, 6);
      });
    }
  };
  drawHalf(false);
  drawHalf(true);
}
