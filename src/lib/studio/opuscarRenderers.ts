'use client';

import type { StudioBeat, StudioProject } from './types';
import type { StudioTemplateId } from './templates';

export interface OpuscarRenderContext {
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
  beatVid?: HTMLVideoElement;
  siteImg?: HTMLImageElement;
  logoImg?: HTMLImageElement;
}

const OPUSCAR_IDS = new Set<StudioTemplateId>([
  'opus-dark-keynote',
  'opus-art-deco',
  'opus-archive-lighttable',
  'opus-radar-scan',
  'opus-briefing-board',
]);

export function isOpuscarTemplate(id?: string | null): boolean {
  return Boolean(id && OPUSCAR_IDS.has(id as StudioTemplateId));
}

// ── Motion & Geometry Helpers ─────────────────────────────────────────────────

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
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

function drawTextLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineH: number,
  align: CanvasTextAlign = 'center'
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x, y + idx * lineH);
  });
  return y + lines.length * lineH;
}

/** Animate numeric KPI values smoothly from 0 -> target value while preserving prefixes/suffixes */
function animateMetricValue(raw: string, progress: number): string {
  const p = easeOutExpo(clamp(progress, 0, 1));
  const match = raw.match(/^([^\d\-+]*[+\-#]?)([\d,.]+)(.*)$/);
  if (!match) return raw;
  const [, prefix, numStr, suffix] = match;
  const hasComma = numStr.includes(',');
  const cleanNum = Number(numStr.replace(/,/g, ''));
  if (!Number.isFinite(cleanNum)) return raw;
  const decMatch = numStr.split('.')[1];
  const decimals = decMatch ? decMatch.length : 0;
  const val = cleanNum * p;
  let formatted = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();
  if (hasComma && decimals === 0) {
    formatted = Math.round(val).toLocaleString('en-US');
  }
  return `${prefix}${formatted}${suffix}`;
}

type MediaSource = HTMLImageElement | HTMLVideoElement;

function isReadyVideo(v?: HTMLVideoElement): v is HTMLVideoElement {
  return Boolean(v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);
}

function isReadyImg(img?: HTMLImageElement): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
}

function pickStageMedia(rc: OpuscarRenderContext): {
  media?: MediaSource;
  isSite: boolean;
} {
  if (rc.beat.archetype === 'website_showcase' && isReadyImg(rc.siteImg)) {
    return { media: rc.siteImg, isSite: true };
  }
  if (isReadyVideo(rc.beatVid)) {
    return { media: rc.beatVid, isSite: false };
  }
  if (isReadyImg(rc.beatImg)) {
    return { media: rc.beatImg, isSite: false };
  }
  if (isReadyImg(rc.siteImg)) {
    return { media: rc.siteImg, isSite: true };
  }
  return { media: undefined, isSite: false };
}

function getMediaSize(media: MediaSource): { mw: number; mh: number } {
  if (media instanceof HTMLVideoElement) {
    return { mw: media.videoWidth || 1280, mh: media.videoHeight || 720 };
  }
  return { mw: media.naturalWidth || 1280, mh: media.naturalHeight || 720 };
}

function drawMediaCover(
  ctx: CanvasRenderingContext2D,
  media: MediaSource,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
  panX = 0,
  panY = 0
) {
  const { mw, mh } = getMediaSize(media);
  const sc = Math.max(w / mw, h / mh) * zoom;
  const dw = mw * sc;
  const dh = mh * sc;
  ctx.drawImage(media, x + (w - dw) / 2 + panX, y + (h - dh) / 2 + panY, dw, dh);
}

/** Smooth camera zoom/pan for filmed media & website showcase scrolling */
function getCameraTransform(rc: OpuscarRenderContext, isSite: boolean, media?: MediaSource) {
  const p = clamp(rc.beatProg, 0, 1);
  let zoom = 1.03;
  let panX = 0;
  let panY = 0;

  if (isSite && media) {
    const { mw, mh } = getMediaSize(media);
    if (mh / mw > 1.05) {
      // Gently scroll down a tall captured webpage
      const scrollEase = easeInOutCubic(clamp((rc.localT - 0.35) / Math.max(1.5, rc.beat.durationSec - 0.7), 0, 1));
      panY = -scrollEase * 68 * rc.vScale;
      zoom = 1.02 + 0.03 * p;
      return { zoom, panX, panY };
    }
  }

  switch (rc.beat.cameraMove) {
    case 'push-in':
      zoom = 1.0 + 0.085 * easeInOutCubic(p);
      break;
    case 'pull-back':
      zoom = 1.09 - 0.075 * easeInOutCubic(p);
      break;
    case 'orbit-right':
      zoom = 1.06;
      panX = (0.5 - easeInOutCubic(p)) * 22 * rc.vScale;
      break;
    default:
      zoom = 1.02 + 0.025 * Math.sin(p * Math.PI);
      break;
  }
  return { zoom, panX, panY };
}

function drawLogoOrMonogram(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | undefined,
  title: string,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  fallbackColor: string,
  font: string
) {
  if (isReadyImg(logoImg)) {
    const sc = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
    const dw = logoImg.naturalWidth * sc;
    const dh = logoImg.naturalHeight * sc;
    ctx.drawImage(logoImg, cx - dw / 2, cy - dh / 2, dw, dh);
    return;
  }
  const initials = (title || 'OPUS')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  ctx.font = font;
  ctx.fillStyle = fallbackColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials || 'OP', cx, cy);
}

// =============================================================================
// 1. OPUS: DARK KEYNOTE (Apple / Linear Black Stage)
// =============================================================================

function renderDarkKeynote(rc: OpuscarRenderContext) {
  const { ctx, project, beat, beatIdx, totalBeats, tSec, localT, W, H, isVert, vScale } = rc;
  const bottomSafe = H * (isVert ? 0.2 : 0.16);
  const safeH = H - bottomSafe;
  const cx = W / 2;
  const padX = Math.round((isVert ? 44 : 84) * vScale);
  const contentW = W - padX * 2;
  const accent = project.palette.accent || '#38bdf8';

  const fontDisplay = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Pure obsidian #05070c stage
  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, W, H);

  // 2. Sweeping soft volumetric spotlight cone
  const coneX = cx + Math.sin(tSec * 0.55) * (W * 0.22);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(coneX - 70 * vScale, -H * 0.08);
  ctx.lineTo(coneX + 70 * vScale, -H * 0.08);
  ctx.lineTo(coneX + W * 0.36, safeH * 1.05);
  ctx.lineTo(coneX - W * 0.36, safeH * 1.05);
  ctx.closePath();
  const coneGrad = ctx.createLinearGradient(coneX, 0, coneX, safeH);
  coneGrad.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
  coneGrad.addColorStop(0.45, 'rgba(248, 250, 252, 0.045)');
  coneGrad.addColorStop(1, 'rgba(5, 7, 12, 0)');
  ctx.fillStyle = coneGrad;
  ctx.fill();
  ctx.restore();

  // 3. Crisp 1px architectural snap-grid + hairline crosshairs
  const gridStep = Math.max(54, Math.round((isVert ? 68 : 80) * vScale));
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let gx = (W % gridStep) / 2; gx < W; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(Math.round(gx) + 0.5, 0);
    ctx.lineTo(Math.round(gx) + 0.5, H);
    ctx.stroke();
  }
  for (let gy = (H % gridStep) / 2; gy < H; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, Math.round(gy) + 0.5);
    ctx.lineTo(W, Math.round(gy) + 0.5);
    ctx.stroke();
  }
  // Crosshair ticks at alternating intersections
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  const tick = 4 * vScale;
  let ix = 0;
  for (let gx = (W % gridStep) / 2; gx < W; gx += gridStep) {
    let iy = 0;
    for (let gy = (H % gridStep) / 2; gy < safeH; gy += gridStep) {
      if ((ix + iy) % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(gx - tick, gy);
        ctx.lineTo(gx + tick, gy);
        ctx.moveTo(gx, gy - tick);
        ctx.lineTo(gx, gy + tick);
        ctx.stroke();
      }
      iy++;
    }
    ix++;
  }
  ctx.restore();

  // 4. Minimal top architectural telemetry rule
  const topY = H * 0.058;
  ctx.save();
  ctx.font = `600 ${Math.round(12 * vScale)}px ${fontMono}`;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const indexLabel = `0${beatIdx + 1} / 0${totalBeats}`;
  ctx.fillText(indexLabel, padX, topY);
  if (beat.kicker) {
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.fillText(beat.kicker.toUpperCase(), W - padX, topY);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, topY + 16 * vScale);
  ctx.lineTo(W - padX, topY + 16 * vScale);
  ctx.stroke();
  ctx.restore();

  const enterP = easeOutExpo(clamp(localT / 0.62, 0, 1));
  const { media, isSite } = pickStageMedia(rc);
  const stageTop = topY + 34 * vScale;
  const stageAvailH = safeH - stageTop - 14 * vScale;

  // 5. Outro
  if (beat.archetype === 'brand_logo_outro') {
    const glow = ctx.createRadialGradient(cx, stageTop + stageAvailH * 0.4, 10, cx, stageTop + stageAvailH * 0.4, 240 * vScale);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, stageTop, W, stageAvailH);

    const logoCenterY = stageTop + stageAvailH * 0.28;
    if (isReadyImg(rc.logoImg)) {
      ctx.save();
      ctx.globalAlpha = enterP;
      drawLogoOrMonogram(ctx, rc.logoImg, project.title, cx, logoCenterY, 220 * vScale, 96 * vScale, '#f8fafc', `800 ${Math.round(52 * vScale)}px ${fontDisplay}`);
      ctx.restore();
    } else {
      ctx.save();
      const wordGrad = ctx.createLinearGradient(cx - 180 * vScale, logoCenterY - 30 * vScale, cx + 180 * vScale, logoCenterY + 30 * vScale);
      wordGrad.addColorStop(0, '#ffffff');
      wordGrad.addColorStop(0.55, '#e2e8f0');
      wordGrad.addColorStop(1, accent);
      ctx.font = `800 ${Math.round((isVert ? 46 : 58) * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = wordGrad;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(project.title.slice(0, 22), cx, logoCenterY);
      ctx.restore();
    }

    ctx.font = `700 ${Math.round((isVert ? 30 : 38) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#f8fafc';
    const hLines = wrapLines(ctx, beat.headline, contentW * 0.88, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop + stageAvailH * 0.48, (isVert ? 38 : 46) * vScale, 'center');

    // Specular 1px pill CTA
    const pillW = Math.min(contentW * 0.82, 340 * vScale);
    const pillH = 44 * vScale;
    const pillY = Math.min(safeH - pillH - 10 * vScale, afterH + 22 * vScale);
    ctx.save();
    rr(ctx, cx - pillW / 2, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.stroke();
    ctx.font = `600 ${Math.round(15 * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((beat.subline || 'Bugunoq boshlang').slice(0, 42), cx, pillY + pillH / 2);
    ctx.restore();
    return;
  }

  // 6. Media-first Keynote Frame (website_showcase, photo_story_card, video_clip, or any beat with media)
  if (media && beat.archetype !== 'bento_metrics' && beat.archetype !== 'countdown_hook' && beat.archetype !== 'timeline_steps' && beat.archetype !== 'comparison_split') {
    const headFontSz = Math.round((isVert ? 34 : 42) * vScale);
    ctx.font = `700 ${headFontSz}px ${fontDisplay}`;
    const hLines = wrapLines(ctx, beat.headline, contentW * 0.92, 2);
    ctx.fillStyle = '#f8fafc';
    const headY = stageTop + (1 - enterP) * 14 * vScale;
    const afterHead = drawTextLines(ctx, hLines, cx, headY, headFontSz * 1.15, 'center');

    const frameTop = afterHead + 18 * vScale;
    const frameH = Math.max(180 * vScale, safeH - frameTop - 16 * vScale);
    const frameW = Math.min(contentW, isVert ? contentW : frameH * 1.68);
    const fx = cx - frameW / 2;

    ctx.save();
    ctx.globalAlpha = enterP;
    rr(ctx, fx, frameTop, frameW, frameH, 14 * vScale);
    ctx.fillStyle = '#0b101b';
    ctx.fill();
    ctx.save();
    ctx.clip();
    const cam = getCameraTransform(rc, isSite, media);
    drawMediaCover(ctx, media, fx, frameTop, frameW, frameH, cam.zoom, cam.panX, cam.panY);
    // Subtle dark editorial gradient at frame perimeter
    const rimVignette = ctx.createLinearGradient(fx, frameTop, fx, frameTop + frameH);
    rimVignette.addColorStop(0, 'rgba(5, 7, 12, 0.14)');
    rimVignette.addColorStop(0.75, 'rgba(5, 7, 12, 0)');
    rimVignette.addColorStop(1, 'rgba(5, 7, 12, 0.35)');
    ctx.fillStyle = rimVignette;
    ctx.fillRect(fx, frameTop, frameW, frameH);
    ctx.restore();

    // 1px dark perimeter border + 1px specular top rim glow
    rr(ctx, fx, frameTop, frameW, frameH, 14 * vScale);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.stroke();

    const specGrad = ctx.createLinearGradient(fx + 20, frameTop, fx + frameW - 20, frameTop);
    specGrad.addColorStop(0, 'rgba(255,255,255,0)');
    specGrad.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    specGrad.addColorStop(0.55, accent);
    specGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = specGrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx + 16 * vScale, frameTop + 0.5);
    ctx.lineTo(fx + frameW - 16 * vScale, frameTop + 0.5);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 7. Lone Giant Number (countdown_hook)
  if (beat.archetype === 'countdown_hook') {
    const numStr = animateMetricValue(beat.countdown?.number || '01', localT / 0.85);
    const giantSz = Math.round((isVert ? 98 : 114) * vScale);
    const numY = stageTop + stageAvailH * 0.24;

    ctx.save();
    const numGrad = ctx.createLinearGradient(cx, numY - giantSz * 0.5, cx, numY + giantSz * 0.5);
    numGrad.addColorStop(0, '#ffffff');
    numGrad.addColorStop(1, '#94a3b8');
    ctx.font = `800 ${giantSz}px ${fontDisplay}`;
    ctx.fillStyle = numGrad;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${numStr}${beat.countdown?.unit ? ` ${beat.countdown.unit}` : ''}`, cx, numY);

    // 1px animated accent hairline
    const lineW = Math.min(contentW * 0.58, 320 * vScale) * enterP;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - lineW / 2, numY + giantSz * 0.56);
    ctx.lineTo(cx + lineW / 2, numY + giantSz * 0.56);
    ctx.stroke();

    ctx.font = `600 ${Math.round(14 * vScale)}px ${fontMono}`;
    ctx.fillStyle = accent;
    ctx.fillText((beat.countdown?.label || beat.kicker || '').toUpperCase(), cx, numY + giantSz * 0.56 + 22 * vScale);

    ctx.font = `700 ${Math.round((isVert ? 28 : 34) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#f8fafc';
    const lines = wrapLines(ctx, beat.headline, contentW * 0.88, 2);
    drawTextLines(ctx, lines, cx, numY + giantSz * 0.56 + 48 * vScale, (isVert ? 34 : 42) * vScale, 'center');
    ctx.restore();
    return;
  }

  // 8. Bento Metrics (3-column 1px-bordered minimal Linear tiles + count-up)
  if (beat.archetype === 'bento_metrics' && beat.metrics?.length) {
    ctx.font = `700 ${Math.round((isVert ? 32 : 40) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#f8fafc';
    const hLines = wrapLines(ctx, beat.headline, contentW * 0.9, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop + 6 * vScale, (isVert ? 38 : 46) * vScale, 'center');

    const items = beat.metrics.slice(0, 3);
    const gap = 14 * vScale;
    const gridTop = afterH + 28 * vScale;
    const gridH = Math.min(280 * vScale, safeH - gridTop - 16 * vScale);

    if (isVert) {
      const rowH = (gridH - gap * (items.length - 1)) / items.length;
      items.forEach((m, idx) => {
        const tp = easeOutExpo(clamp((localT - idx * 0.1) / 0.65, 0, 1));
        const ry = gridTop + idx * (rowH + gap) + (1 - tp) * 14 * vScale;
        ctx.save();
        ctx.globalAlpha = tp;
        rr(ctx, padX, ry, contentW, rowH, 12 * vScale);
        ctx.fillStyle = 'rgba(12, 17, 29, 0.88)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.stroke();

        ctx.font = `800 ${Math.round(42 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = idx === 0 ? accent : '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(animateMetricValue(m.value, localT / 0.9), padX + 22 * vScale, ry + rowH * 0.48);

        ctx.font = `600 ${Math.round(16 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'right';
        ctx.fillText(m.label, W - padX - 22 * vScale, ry + rowH * 0.38);
        ctx.font = `500 ${Math.round(12 * vScale)}px ${fontMono}`;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(m.note, W - padX - 22 * vScale, ry + rowH * 0.65);
        ctx.restore();
      });
    } else {
      const colW = (contentW - gap * (items.length - 1)) / items.length;
      items.forEach((m, idx) => {
        const tp = easeOutExpo(clamp((localT - idx * 0.1) / 0.65, 0, 1));
        const rx = padX + idx * (colW + gap);
        const ry = gridTop + (1 - tp) * 16 * vScale;
        ctx.save();
        ctx.globalAlpha = tp;
        rr(ctx, rx, ry, colW, gridH, 14 * vScale);
        ctx.fillStyle = 'rgba(12, 17, 29, 0.88)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = idx === 0 ? 'rgba(56, 189, 248, 0.38)' : 'rgba(255, 255, 255, 0.1)';
        ctx.stroke();

        // Top 1px specular highlight
        ctx.strokeStyle = idx === 0 ? accent : 'rgba(255, 255, 255, 0.25)';
        ctx.beginPath();
        ctx.moveTo(rx + 18 * vScale, ry + 0.5);
        ctx.lineTo(rx + colW - 18 * vScale, ry + 0.5);
        ctx.stroke();

        ctx.font = `800 ${Math.round(58 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = idx === 0 ? accent : '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(animateMetricValue(m.value, localT / 0.9), rx + 24 * vScale, ry + 34 * vScale);

        ctx.font = `600 ${Math.round(18 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(m.label, rx + 24 * vScale, ry + gridH - 68 * vScale);

        ctx.font = `500 ${Math.round(13 * vScale)}px ${fontMono}`;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(m.note, rx + 24 * vScale, ry + gridH - 40 * vScale);
        ctx.restore();
      });
    }
    return;
  }

  // 9. Steps / Stack / Route
  const stepList = beat.steps || (beat.stops || []).map((s, i) => ({ step: `0${i + 1}`, title: s.name, detail: `${s.tag} — ${s.fact}` }));
  if (stepList.length) {
    ctx.font = `700 ${Math.round((isVert ? 30 : 38) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#f8fafc';
    const hLines = wrapLines(ctx, beat.headline, contentW * 0.92, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop + 4 * vScale, (isVert ? 36 : 44) * vScale, 'center');

    const rows = stepList.slice(0, 4);
    const listTop = afterH + 22 * vScale;
    const availListH = safeH - listTop - 16 * vScale;
    const rowGap = 12 * vScale;
    const rowH = Math.min(84 * vScale, (availListH - rowGap * (rows.length - 1)) / rows.length);

    rows.forEach((st, idx) => {
      const tp = easeOutExpo(clamp((localT - idx * 0.12) / 0.6, 0, 1));
      const ry = listTop + idx * (rowH + rowGap) + (1 - tp) * 14 * vScale;
      ctx.save();
      ctx.globalAlpha = tp;
      rr(ctx, padX, ry, contentW, rowH, 10 * vScale);
      ctx.fillStyle = 'rgba(12, 17, 29, 0.84)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.stroke();

      ctx.font = `700 ${Math.round(14 * vScale)}px ${fontMono}`;
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.step, padX + 20 * vScale, ry + rowH / 2);

      ctx.font = `700 ${Math.round(19 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(st.title, padX + 66 * vScale, ry + rowH * 0.37);

      ctx.font = `400 ${Math.round(14 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(st.detail, padX + 66 * vScale, ry + rowH * 0.69);
      ctx.restore();
    });
    return;
  }

  // 10. Comparison Split
  if (beat.archetype === 'comparison_split' && beat.comparison) {
    ctx.font = `700 ${Math.round((isVert ? 30 : 38) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#f8fafc';
    const hLines = wrapLines(ctx, beat.headline, contentW * 0.92, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop + 4 * vScale, (isVert ? 36 : 44) * vScale, 'center');

    const boxTop = afterH + 24 * vScale;
    const boxH = safeH - boxTop - 16 * vScale;
    const gap = 16 * vScale;
    const colW = isVert ? contentW : (contentW - gap) / 2;
    const colH = isVert ? (boxH - gap) / 2 : boxH;

    [
      { title: beat.comparison.leftTitle, pts: beat.comparison.leftPoints, x: padX, y: boxTop, active: false },
      { title: beat.comparison.rightTitle, pts: beat.comparison.rightPoints, x: isVert ? padX : padX + colW + gap, y: isVert ? boxTop + colH + gap : boxTop, active: true },
    ].forEach((side) => {
      ctx.save();
      ctx.globalAlpha = enterP;
      rr(ctx, side.x, side.y, colW, colH, 12 * vScale);
      ctx.fillStyle = side.active ? 'rgba(12, 22, 38, 0.92)' : 'rgba(10, 13, 22, 0.78)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = side.active ? 'rgba(56, 189, 248, 0.45)' : 'rgba(255, 255, 255, 0.08)';
      ctx.stroke();

      ctx.font = `700 ${Math.round(13 * vScale)}px ${fontMono}`;
      ctx.fillStyle = side.active ? accent : '#94a3b8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(side.title.toUpperCase(), side.x + 22 * vScale, side.y + 20 * vScale);

      ctx.font = `500 ${Math.round(18 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = side.active ? '#f8fafc' : '#94a3b8';
      side.pts.slice(0, 3).forEach((pt, pi) => {
        ctx.fillText(`${side.active ? '+' : '–'}  ${pt}`, side.x + 22 * vScale, side.y + 54 * vScale + pi * 34 * vScale);
      });
      ctx.restore();
    });
    return;
  }

  // 11. Hero / Kinetic Quote default pure Keynote stage
  const heroCenterY = stageTop + stageAvailH * 0.44;
  ctx.save();
  ctx.globalAlpha = enterP;
  const hSz = Math.round((isVert ? 38 : 52) * vScale);
  ctx.font = `800 ${hSz}px ${fontDisplay}`;
  const lines = wrapLines(ctx, beat.headline, contentW * 0.92, 3);
  const blockH = lines.length * hSz * 1.16;
  const startY = heroCenterY - blockH / 2 + (1 - enterP) * 18 * vScale;

  // Crisp 1px top & bottom architectural rules
  const ruleW = Math.min(contentW * 0.4, 240 * vScale) * enterP;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - ruleW / 2, startY - 22 * vScale);
  ctx.lineTo(cx + ruleW / 2, startY - 22 * vScale);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  const afterH = drawTextLines(ctx, lines, cx, startY, hSz * 1.16, 'center');

  if (beat.subline) {
    ctx.font = `400 ${Math.round((isVert ? 17 : 20) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = '#94a3b8';
    const sLines = wrapLines(ctx, beat.subline, contentW * 0.82, 2);
    drawTextLines(ctx, sLines, cx, afterH + 18 * vScale, 26 * vScale, 'center');
  }
  ctx.restore();
}

// =============================================================================
// 2. OPUS: ART DECO GOLD (1930s Great Gatsby Gold-on-Obsidian Lacquer)
// =============================================================================

function drawArtDecoSteppedFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step: number,
  drawProg: number,
  gold: string
) {
  const cx = x + w / 2;
  const halfW = (w / 2) * drawProg;
  const left = cx - halfW;
  const right = cx + halfW;
  const s = Math.min(step, halfW * 0.45, h * 0.25);

  ctx.save();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(right - s, y);
  ctx.lineTo(right - s, y + s * 0.55);
  ctx.lineTo(right, y + s * 0.55);
  ctx.lineTo(right, y + h - s * 0.55);
  ctx.lineTo(right - s, y + h - s * 0.55);
  ctx.lineTo(right - s, y + h);
  ctx.lineTo(left + s, y + h);
  ctx.lineTo(left + s, y + h - s * 0.55);
  ctx.lineTo(left, y + h - s * 0.55);
  ctx.lineTo(left, y + s * 0.55);
  ctx.lineTo(left + s, y + s * 0.55);
  ctx.lineTo(left + s, y);
  ctx.closePath();
  ctx.stroke();

  // Inner engraved hairline
  const inset = 6;
  const iLeft = left + inset;
  const iRight = right - inset;
  if (iRight > iLeft + 24) {
    ctx.lineWidth = 0.8;
    ctx.globalAlpha = 0.72;
    ctx.strokeRect(iLeft, y + inset, iRight - iLeft, h - inset * 2);
  }

  // Gold diamond rivets at top & bottom center
  if (drawProg > 0.45) {
    ctx.globalAlpha = clamp((drawProg - 0.45) / 0.55, 0, 1);
    ctx.fillStyle = gold;
    [y, y + h].forEach((ry) => {
      ctx.beginPath();
      ctx.moveTo(cx, ry - 4.5);
      ctx.lineTo(cx + 4.5, ry);
      ctx.lineTo(cx, ry + 4.5);
      ctx.lineTo(cx - 4.5, ry);
      ctx.closePath();
      ctx.fill();
    });
  }
  ctx.restore();
}

function drawSteppedDecoClip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step: number
) {
  const s = Math.min(step, w * 0.14, h * 0.16);
  ctx.beginPath();
  ctx.moveTo(x + s, y);
  ctx.lineTo(x + w - s, y);
  ctx.lineTo(x + w - s, y + s * 0.55);
  ctx.lineTo(x + w, y + s * 0.55);
  ctx.lineTo(x + w, y + h - s * 0.55);
  ctx.lineTo(x + w - s, y + h - s * 0.55);
  ctx.lineTo(x + w - s, y + h);
  ctx.lineTo(x + s, y + h);
  ctx.lineTo(x + s, y + h - s * 0.55);
  ctx.lineTo(x, y + h - s * 0.55);
  ctx.lineTo(x, y + s * 0.55);
  ctx.lineTo(x + s, y + s * 0.55);
  ctx.closePath();
}

function renderArtDeco(rc: OpuscarRenderContext) {
  const { ctx, project, beat, tSec, localT, W, H, isVert, vScale } = rc;
  const bottomSafe = H * (isVert ? 0.2 : 0.16);
  const safeH = H - bottomSafe;
  const cx = W / 2;
  const cy = safeH * 0.48;
  const gold = project.palette.accent || '#d4af37';
  const ivory = '#faf3e0';
  const mutedGold = '#c9b38c';

  const fontDisplay = 'Georgia, "Palatino Linotype", "Times New Roman", serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Warm black lacquer #0a0806
  const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(W, H) * 0.85);
  bg.addColorStop(0, '#18120b');
  bg.addColorStop(0.55, '#0c0907');
  bg.addColorStop(1, '#060504');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 2. Cassandre golden sunburst rays emanating from center axis
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tSec * 0.035);
  const rayCount = 24;
  const maxR = Math.hypot(W, H);
  for (let i = 0; i < rayCount; i++) {
    const a0 = (i / rayCount) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2) / (rayCount * 2.4);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, maxR, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(212, 175, 55, 0.065)' : 'rgba(212, 175, 55, 0.02)';
    ctx.fill();
  }
  ctx.restore();

  // 3. Outer symmetrical engraved Art Deco double-hairline arch frame
  const drawProg = easeOutExpo(clamp(localT / 0.7, 0, 1));
  const framePad = Math.round((isVert ? 24 : 36) * vScale);
  drawArtDecoSteppedFrame(
    ctx,
    framePad,
    framePad * 0.9,
    W - framePad * 2,
    safeH - framePad * 1.4,
    24 * vScale,
    drawProg,
    gold
  );

  // Stepped chevron corner ornaments
  const chev = 14 * vScale;
  ctx.save();
  ctx.globalAlpha = drawProg;
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.2;
  const ix0 = framePad + 14 * vScale;
  const iy0 = framePad * 0.9 + 14 * vScale;
  const ix1 = W - framePad - 14 * vScale;
  const iy1 = safeH - framePad * 0.5 - 14 * vScale;
  [
    [ix0, iy0, 1, 1],
    [ix1, iy0, -1, 1],
    [ix0, iy1, 1, -1],
    [ix1, iy1, -1, -1],
  ].forEach(([ox, oy, sx, sy]) => {
    ctx.beginPath();
    ctx.moveTo(ox, oy + sy * chev);
    ctx.lineTo(ox + sx * chev, oy);
    ctx.moveTo(ox, oy + sy * chev * 0.55);
    ctx.lineTo(ox + sx * chev * 0.55, oy);
    ctx.stroke();
  });
  ctx.restore();

  const innerPad = framePad + Math.round((isVert ? 24 : 44) * vScale);
  const contentW = W - innerPad * 2;
  const topAnchor = framePad * 0.9 + 30 * vScale;
  const enterP = easeOutExpo(clamp((localT - 0.14) / 0.65, 0, 1));

  // Centered kicker with gold diamond dividers
  ctx.save();
  ctx.globalAlpha = enterP;
  ctx.font = `600 ${Math.round(12 * vScale)}px ${fontMono}`;
  ctx.fillStyle = gold;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`◆  ${(beat.kicker || 'OPUS').toUpperCase()}  ◆`, cx, topAnchor);
  ctx.restore();

  const stageTop = topAnchor + 28 * vScale;
  const stageBottom = safeH - framePad * 0.5 - 24 * vScale;
  const stageAvailH = stageBottom - stageTop;
  const { media, isSite } = pickStageMedia(rc);

  // 4. Outro
  if (beat.archetype === 'brand_logo_outro') {
    const crestY = stageTop + stageAvailH * 0.28;
    ctx.save();
    ctx.globalAlpha = enterP;
    // Glowing gold diamond crest
    const dR = 64 * vScale;
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, crestY - dR);
    ctx.lineTo(cx + dR, crestY);
    ctx.lineTo(cx, crestY + dR);
    ctx.lineTo(cx - dR, crestY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(212, 175, 55, 0.12)';
    ctx.fill();
    ctx.stroke();

    drawLogoOrMonogram(ctx, rc.logoImg, project.title, cx, crestY, dR * 1.3, dR * 1.1, gold, `700 ${Math.round(34 * vScale)}px ${fontDisplay}`);

    ctx.font = `700 ${Math.round((isVert ? 28 : 36) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = ivory;
    const hLines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.9, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop + stageAvailH * 0.52, (isVert ? 36 : 44) * vScale, 'center');

    // Tracked uppercase CTA flanked by Art Deco bars
    const ctaY = Math.min(stageBottom - 30 * vScale, afterH + 22 * vScale);
    ctx.font = `600 ${Math.round(13 * vScale)}px ${fontMono}`;
    ctx.fillStyle = gold;
    ctx.fillText(`━━  ${(beat.subline || project.title).toUpperCase().slice(0, 32)}  ━━`, cx, ctaY);
    ctx.restore();
  } else if (media && beat.archetype !== 'bento_metrics' && beat.archetype !== 'timeline_steps' && beat.archetype !== 'comparison_split') {
    // 5. Stepped Art Deco Gold Media Window
    ctx.save();
    ctx.globalAlpha = enterP;
    const hSz = Math.round((isVert ? 26 : 34) * vScale);
    ctx.font = `700 ${hSz}px ${fontDisplay}`;
    ctx.fillStyle = ivory;
    const hLines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.92, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.2, 'center');

    const winTop = afterH + 16 * vScale;
    const winH = Math.max(170 * vScale, stageBottom - winTop - 10 * vScale);
    const winW = Math.min(contentW * 0.94, isVert ? contentW * 0.94 : winH * 1.62);
    const wx = cx - winW / 2;
    const stepSz = 18 * vScale;

    ctx.save();
    drawSteppedDecoClip(ctx, wx, winTop, winW, winH, stepSz);
    ctx.clip();
    const cam = getCameraTransform(rc, isSite, media);
    drawMediaCover(ctx, media, wx, winTop, winW, winH, cam.zoom, cam.panX, cam.panY);
    // Warm cinema vignette
    const vig = ctx.createRadialGradient(cx, winTop + winH / 2, winW * 0.2, cx, winTop + winH / 2, winW * 0.72);
    vig.addColorStop(0, 'rgba(10, 8, 6, 0)');
    vig.addColorStop(1, 'rgba(10, 8, 6, 0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(wx, winTop, winW, winH);
    ctx.restore();

    // Gold stepped border around window
    drawSteppedDecoClip(ctx, wx, winTop, winW, winH, stepSz);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = gold;
    ctx.stroke();

    // Corner gold rivets
    ctx.fillStyle = gold;
    [
      [wx + stepSz + 8, winTop + 8],
      [wx + winW - stepSz - 8, winTop + 8],
      [wx + stepSz + 8, winTop + winH - 8],
      [wx + winW - stepSz - 8, winTop + winH - 8],
    ].forEach(([rx, ry]) => {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.4 * vScale, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  } else if (beat.archetype === 'bento_metrics' && beat.metrics?.length) {
    // 6. Symmetrical Gold-Bordered Metrics
    ctx.save();
    ctx.globalAlpha = enterP;
    const hSz = Math.round((isVert ? 26 : 34) * vScale);
    ctx.font = `700 ${hSz}px ${fontDisplay}`;
    ctx.fillStyle = ivory;
    const hLines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.9, 2);
    const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.2, 'center');

    const items = beat.metrics.slice(0, 3);
    const mTop = afterH + 22 * vScale;
    const mAvailH = stageBottom - mTop - 8 * vScale;
    const gap = 14 * vScale;

    if (isVert) {
      const rowH = (mAvailH - gap * (items.length - 1)) / items.length;
      items.forEach((m, i) => {
        const ry = mTop + i * (rowH + gap);
        drawArtDecoSteppedFrame(ctx, innerPad, ry, contentW, rowH, 12 * vScale, drawProg, gold);
        ctx.font = `700 ${Math.round(36 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = gold;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(animateMetricValue(m.value, localT / 0.9), cx, ry + rowH * 0.42);
        ctx.font = `600 ${Math.round(13 * vScale)}px ${fontMono}`;
        ctx.fillStyle = ivory;
        ctx.fillText(`${m.label.toUpperCase()}  ·  ${m.note}`, cx, ry + rowH * 0.75);
      });
    } else {
      const colW = (contentW - gap * (items.length - 1)) / items.length;
      items.forEach((m, i) => {
        const rx = innerPad + i * (colW + gap);
        drawArtDecoSteppedFrame(ctx, rx, mTop, colW, mAvailH, 14 * vScale, drawProg, gold);
        ctx.font = `700 ${Math.round(48 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = gold;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(animateMetricValue(m.value, localT / 0.9), rx + colW / 2, mTop + mAvailH * 0.42);
        ctx.font = `600 ${Math.round(14 * vScale)}px ${fontMono}`;
        ctx.fillStyle = ivory;
        ctx.fillText(m.label.toUpperCase(), rx + colW / 2, mTop + mAvailH * 0.68);
        ctx.font = `400 ${Math.round(12 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = mutedGold;
        ctx.fillText(m.note, rx + colW / 2, mTop + mAvailH * 0.82);
      });
    }
    ctx.restore();
  } else {
    // 7. Symmetrical Art Deco Steps / Comparison / Hero / Quote
    ctx.save();
    ctx.globalAlpha = enterP;
    const stepList = beat.steps || (beat.stops || []).map((s, i) => ({ step: `${i + 1}`, title: s.name, detail: s.fact }));
    const hSz = Math.round((isVert ? 28 : 38) * vScale);
    ctx.font = `700 ${hSz}px ${fontDisplay}`;
    ctx.fillStyle = ivory;

    if (stepList.length) {
      const hLines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.9, 2);
      const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.18, 'center');
      const sTop = afterH + 20 * vScale;
      const sAvailH = stageBottom - sTop;
      const rowH = Math.min(78 * vScale, sAvailH / stepList.slice(0, 3).length - 10 * vScale);
      // Central gold spine
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, sTop);
      ctx.lineTo(cx, sTop + stepList.slice(0, 3).length * (rowH + 10 * vScale) - 10 * vScale);
      ctx.stroke();

      stepList.slice(0, 3).forEach((st, idx) => {
        const ry = sTop + idx * (rowH + 10 * vScale);
        ctx.fillStyle = 'rgba(23, 18, 12, 0.92)';
        ctx.fillRect(innerPad + 18 * vScale, ry, contentW - 36 * vScale, rowH);
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
        ctx.strokeRect(innerPad + 18 * vScale, ry, contentW - 36 * vScale, rowH);

        ctx.font = `700 ${Math.round(13 * vScale)}px ${fontMono}`;
        ctx.fillStyle = gold;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`◆ ${st.step} · ${st.title.toUpperCase()} ◆`, cx, ry + rowH * 0.35);

        ctx.font = `400 ${Math.round(15 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = mutedGold;
        ctx.fillText(st.detail, cx, ry + rowH * 0.7);
      });
    } else if (beat.archetype === 'comparison_split' && beat.comparison) {
      const hLines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.9, 2);
      const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.18, 'center');
      const cTop = afterH + 22 * vScale;
      const cH = stageBottom - cTop;
      const gap = 14 * vScale;
      const cw = isVert ? contentW : (contentW - gap) / 2;
      const ch = isVert ? (cH - gap) / 2 : cH;
      [
        { t: beat.comparison.leftTitle, p: beat.comparison.leftPoints, x: innerPad, y: cTop },
        { t: beat.comparison.rightTitle, p: beat.comparison.rightPoints, x: isVert ? innerPad : innerPad + cw + gap, y: isVert ? cTop + ch + gap : cTop },
      ].forEach((col, ci) => {
        drawArtDecoSteppedFrame(ctx, col.x, col.y, cw, ch, 12 * vScale, drawProg, gold);
        ctx.font = `700 ${Math.round(14 * vScale)}px ${fontMono}`;
        ctx.fillStyle = ci === 1 ? gold : mutedGold;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(col.t.toUpperCase(), col.x + cw / 2, col.y + 18 * vScale);
        ctx.font = `400 ${Math.round(16 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = ivory;
        col.p.slice(0, 3).forEach((pt, pi) => {
          ctx.fillText(`◆ ${pt}`, col.x + cw / 2, col.y + 48 * vScale + pi * 30 * vScale);
        });
      });
    } else {
      const lines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.88, 3);
      const centerY = stageTop + stageAvailH * 0.42;
      const blockH = lines.length * hSz * 1.22;
      const afterH = drawTextLines(ctx, lines, cx, centerY - blockH / 2, hSz * 1.22, 'center');
      if (beat.subline) {
        ctx.font = `italic 400 ${Math.round((isVert ? 16 : 19) * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = mutedGold;
        const sLines = wrapLines(ctx, beat.subline, contentW * 0.78, 2);
        drawTextLines(ctx, sLines, cx, afterH + 18 * vScale, 25 * vScale, 'center');
      }
    }
    ctx.restore();
  }

  // 8. Symmetrical Center-Split Doors Transition on first 0.42s of each beat
  if (localT < 0.42) {
    const doorProg = easeOutExpo(clamp(localT / 0.42, 0, 1));
    const offset = doorProg * (W * 0.52);
    ctx.save();
    // Left door
    ctx.fillStyle = '#070605';
    ctx.fillRect(-offset, 0, W / 2, H);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - offset, 0);
    ctx.lineTo(W / 2 - offset, H);
    ctx.stroke();

    // Right door
    ctx.fillStyle = '#070605';
    ctx.fillRect(W / 2 + offset, 0, W / 2, H);
    ctx.beginPath();
    ctx.moveTo(W / 2 + offset, 0);
    ctx.lineTo(W / 2 + offset, H);
    ctx.stroke();
    ctx.restore();
  }
}

// =============================================================================
// 3. OPUS: ARCHIVE LIGHT TABLE (Backlit Glass Table + 35mm Slide + Optical Loupe)
// =============================================================================

function drawOpticalLoupe(
  ctx: CanvasRenderingContext2D,
  lx: number,
  ly: number,
  radius: number,
  vScale: number,
  drawUnderlayMagnified: () => void
) {
  ctx.save();
  // Cast shadow on light table
  ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
  ctx.shadowBlur = 24 * vScale;
  ctx.shadowOffsetX = 6 * vScale;
  ctx.shadowOffsetY = 12 * vScale;
  ctx.beginPath();
  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  // Clip inside lens and draw 1.38x magnified photo/specimen centered at (lx, ly)
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, radius - 5 * vScale, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(lx, ly);
  ctx.scale(1.38, 1.38);
  ctx.translate(-lx, -ly);
  drawUnderlayMagnified();
  ctx.restore();

  // Subtle glass tint + curved specular lens highlight
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, radius - 5 * vScale, 0, Math.PI * 2);
  ctx.clip();
  const glassGrad = ctx.createLinearGradient(lx - radius, ly - radius, lx + radius, ly + radius);
  glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  glassGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.03)');
  glassGrad.addColorStop(1, 'rgba(148, 163, 184, 0.14)');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);

  // Specular highlight arc
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 3 * vScale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(lx, ly, radius * 0.76, Math.PI * 1.12, Math.PI * 1.48);
  ctx.stroke();

  // Tiny optical crosshair reticle
  ctx.strokeStyle = 'rgba(220, 38, 38, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lx - 8 * vScale, ly);
  ctx.lineTo(lx + 8 * vScale, ly);
  ctx.moveTo(lx, ly - 8 * vScale);
  ctx.lineTo(lx, ly + 8 * vScale);
  ctx.stroke();
  ctx.restore();

  // Anodized dark metal outer rim
  ctx.beginPath();
  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
  ctx.lineWidth = 7 * vScale;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(lx, ly, radius - 3.5 * vScale, 0, Math.PI * 2);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#64748b';
  ctx.stroke();
  ctx.restore();
}

function renderArchiveLightTable(rc: OpuscarRenderContext) {
  const { ctx, project, beat, beatIdx, totalBeats, localT, tSec, W, H, isVert, vScale } = rc;
  const bottomSafe = H * (isVert ? 0.2 : 0.16);
  const safeH = H - bottomSafe;
  const cx = W / 2;
  const padX = Math.round((isVert ? 34 : 64) * vScale);
  const contentW = W - padX * 2;
  const red = project.palette.accent || '#dc2626';
  const ink = '#0f172a';
  const muted = '#475569';

  const fontDisplay = 'Georgia, "Times New Roman", serif';
  const fontBody = '"Inter", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Luminous backlit glass light table radial surface
  const bg = ctx.createRadialGradient(cx, safeH * 0.45, 20, cx, safeH * 0.45, Math.max(W, H) * 0.78);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.55, '#eaedf1');
  bg.addColorStop(1, '#d3dbe5');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle translucent calibration grid
  const step = Math.round(48 * vScale);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.045)';
  ctx.lineWidth = 1;
  for (let gx = step; gx < W; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = step; gy < H; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Millimeter ruler ticks along top & left edges
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 20 * vScale; x < W - 20 * vScale; x += 12 * vScale) {
    const major = Math.round(x / (12 * vScale)) % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, (major ? 14 : 7) * vScale);
    ctx.stroke();
  }
  for (let y = 20 * vScale; y < safeH; y += 12 * vScale) {
    const major = Math.round(y / (12 * vScale)) % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo((major ? 14 : 7) * vScale, y);
    ctx.stroke();
  }
  ctx.restore();

  // Archive metadata header
  const topY = H * 0.055;
  ctx.save();
  ctx.font = `600 ${Math.round(12 * vScale)}px ${fontMono}`;
  ctx.fillStyle = muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`LIGHT TABLE · REF 0${beatIdx + 1}/0${totalBeats}`, padX, topY);
  // Red catalogue stamp top-right
  const stampText = `CAT. NO. 0${beatIdx + 1} · ARCHIVE`;
  const stW = ctx.measureText(stampText).width + 18 * vScale;
  ctx.translate(W - padX - stW / 2, topY);
  ctx.rotate(-0.04);
  ctx.strokeStyle = red;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-stW / 2, -11 * vScale, stW, 22 * vScale);
  ctx.fillStyle = red;
  ctx.textAlign = 'center';
  ctx.fillText(stampText, 0, 1);
  ctx.restore();

  const enterP = easeOutCubic(clamp(localT / 0.55, 0, 1));
  const stageTop = topY + 26 * vScale;
  const { media, isSite } = pickStageMedia(rc);

  // 2. Headline above specimen
  ctx.save();
  ctx.globalAlpha = enterP;
  const hSz = Math.round((isVert ? 27 : 34) * vScale);
  ctx.font = `700 ${hSz}px ${fontDisplay}`;
  ctx.fillStyle = ink;
  const hLines = wrapLines(ctx, beat.headline, contentW * 0.94, 2);
  const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.18, 'center');
  ctx.restore();

  const cardTop = afterH + 16 * vScale;
  const cardH = Math.max(180 * vScale, safeH - cardTop - 16 * vScale);

  // 3. Outro
  if (beat.archetype === 'brand_logo_outro') {
    const mW = Math.min(contentW * 0.86, 520 * vScale);
    const mH = Math.min(cardH * 0.88, 280 * vScale);
    const mx = cx - mW / 2;
    const my = cardTop + (cardH - mH) / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
    ctx.shadowBlur = 24 * vScale;
    ctx.shadowOffsetY = 10 * vScale;
    rr(ctx, mx, my, mW, mH, 4 * vScale);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    drawLogoOrMonogram(ctx, rc.logoImg, project.title, cx, my + mH * 0.36, mW * 0.55, 76 * vScale, ink, `700 ${Math.round(38 * vScale)}px ${fontDisplay}`);

    ctx.font = `600 ${Math.round(14 * vScale)}px ${fontMono}`;
    ctx.fillStyle = red;
    ctx.textAlign = 'center';
    ctx.fillText(`●  ${(beat.subline || project.title).toUpperCase().slice(0, 36)}`, cx, my + mH * 0.72);
    ctx.restore();
    return;
  }

  // 4. Physical 35mm Slide Mount + Optical Magnifying Loupe
  if (media) {
    const slideW = Math.min(contentW * 0.92, isVert ? contentW * 0.92 : cardH * 1.48);
    const slideH = Math.min(cardH * 0.94, isVert ? slideW * 0.92 : cardH * 0.94);
    const sx = cx - slideW / 2;
    const sy = cardTop + (cardH - slideH) / 2;
    const tilt = ((beatIdx % 2 === 0 ? -1 : 1) * 1.35 * Math.PI) / 180;
    const framePad = Math.round(20 * vScale);

    const drawSlideMount = () => {
      ctx.save();
      ctx.translate(cx, sy + slideH / 2);
      ctx.rotate(tilt);
      ctx.translate(-cx, -(sy + slideH / 2));

      // Tactile slide mount shadow & white frame
      ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
      ctx.shadowBlur = 26 * vScale;
      ctx.shadowOffsetY = 12 * vScale;
      rr(ctx, sx, sy, slideW, slideH, 4 * vScale);
      ctx.fillStyle = '#fbfcfd';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.stroke();

      // 35mm sprocket holes along top and bottom border
      ctx.fillStyle = '#cbd5e1';
      const holeW = 8 * vScale;
      const holeH = 5 * vScale;
      for (let hx = sx + 22 * vScale; hx < sx + slideW - 22 * vScale; hx += 22 * vScale) {
        rr(ctx, hx, sy + 7 * vScale, holeW, holeH, 1.5);
        ctx.fill();
        rr(ctx, hx, sy + slideH - 12 * vScale, holeW, holeH, 1.5);
        ctx.fill();
      }

      // Inner photo aperture
      const px = sx + framePad;
      const py = sy + framePad + 4 * vScale;
      const pw = slideW - framePad * 2;
      const ph = slideH - framePad * 2 - 14 * vScale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      const cam = getCameraTransform(rc, isSite, media);
      drawMediaCover(ctx, media, px, py, pw, ph, cam.zoom, cam.panX, cam.panY);
      ctx.restore();

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      // Slide bottom edge archival imprint
      ctx.font = `600 ${Math.round(10 * vScale)}px ${fontMono}`;
      ctx.fillStyle = muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`35MM KODAK SAFETY  ·  FRAME 0${beatIdx + 1}A`, px, sy + slideH - 10 * vScale);
      ctx.restore();
    };

    ctx.save();
    ctx.globalAlpha = enterP;
    drawSlideMount();

    // Animated optical magnifying loupe gliding onto the photograph (localT > 0.35)
    if (localT > 0.35) {
      const loupeIn = easeOutCubic(clamp((localT - 0.35) / 0.65, 0, 1));
      const drift = clamp((localT - 0.35) / Math.max(1.5, beat.durationSec - 0.4), 0, 1);
      const targetX = cx + Math.sin(drift * Math.PI * 1.4 - 0.5) * (slideW * 0.22);
      const targetY = sy + slideH * 0.48 + Math.cos(drift * Math.PI * 1.1) * (slideH * 0.14);
      const lx = sx + slideW + 80 * vScale + (targetX - (sx + slideW + 80 * vScale)) * loupeIn;
      const ly = sy + slideH * 0.25 + (targetY - (sy + slideH * 0.25)) * loupeIn;
      const r = (isVert ? 70 : 86) * vScale;

      drawOpticalLoupe(ctx, lx, ly, r, vScale, drawSlideMount);
    }
    ctx.restore();
    return;
  }

  // 5. Archival Index Cards for metrics / steps / comparison / countdown / quote
  const drawSpecimenSheet = () => {
    const sheetW = Math.min(contentW, isVert ? contentW : 880 * vScale);
    const sx = cx - sheetW / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    ctx.shadowBlur = 22 * vScale;
    ctx.shadowOffsetY = 10 * vScale;
    rr(ctx, sx, cardTop, sheetW, cardH, 4 * vScale);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Red archival ledger rule at top
    ctx.fillStyle = red;
    ctx.fillRect(sx + 20 * vScale, cardTop + 18 * vScale, sheetW - 40 * vScale, 2);

    if (beat.archetype === 'bento_metrics' && beat.metrics?.length) {
      const items = beat.metrics.slice(0, 3);
      const colW = (sheetW - 60 * vScale) / (isVert ? 1 : items.length);
      items.forEach((m, idx) => {
        const mx = isVert ? sx + 28 * vScale : sx + 30 * vScale + idx * colW;
        const my = isVert ? cardTop + 38 * vScale + idx * ((cardH - 56 * vScale) / items.length) : cardTop + 46 * vScale;
        ctx.font = `700 ${Math.round((isVert ? 38 : 48) * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = idx === 0 ? red : ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(animateMetricValue(m.value, localT / 0.9), mx, my);

        ctx.font = `700 ${Math.round(14 * vScale)}px ${fontMono}`;
        ctx.fillStyle = ink;
        ctx.fillText(m.label.toUpperCase(), mx, my + (isVert ? 44 : 62) * vScale);
        ctx.font = `400 ${Math.round(13 * vScale)}px ${fontBody}`;
        ctx.fillStyle = muted;
        ctx.fillText(m.note, mx, my + (isVert ? 66 : 86) * vScale);
      });
    } else if ((beat.steps?.length || beat.stops?.length)) {
      const list = beat.steps || (beat.stops || []).map((s, i) => ({ step: `0${i + 1}`, title: s.name, detail: s.fact }));
      const rowH = Math.min(72 * vScale, (cardH - 56 * vScale) / Math.min(3, list.length));
      list.slice(0, 3).forEach((st, idx) => {
        const ry = cardTop + 38 * vScale + idx * rowH;
        ctx.font = `700 ${Math.round(13 * vScale)}px ${fontMono}`;
        ctx.fillStyle = red;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`[${st.step}]`, sx + 28 * vScale, ry + 6 * vScale);

        ctx.font = `700 ${Math.round(18 * vScale)}px ${fontDisplay}`;
        ctx.fillStyle = ink;
        ctx.fillText(st.title, sx + 82 * vScale, ry + 2 * vScale);

        ctx.font = `400 ${Math.round(14 * vScale)}px ${fontBody}`;
        ctx.fillStyle = muted;
        ctx.fillText(st.detail, sx + 82 * vScale, ry + 28 * vScale);
      });
    } else if (beat.archetype === 'comparison_split' && beat.comparison) {
      const midX = sx + sheetW / 2;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.beginPath();
      ctx.moveTo(midX, cardTop + 34 * vScale);
      ctx.lineTo(midX, cardTop + cardH - 22 * vScale);
      ctx.stroke();

      [
        { t: beat.comparison.leftTitle, p: beat.comparison.leftPoints, x: sx + 28 * vScale, color: muted },
        { t: beat.comparison.rightTitle, p: beat.comparison.rightPoints, x: midX + 24 * vScale, color: red },
      ].forEach((side) => {
        ctx.font = `700 ${Math.round(14 * vScale)}px ${fontMono}`;
        ctx.fillStyle = side.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(side.t.toUpperCase(), side.x, cardTop + 40 * vScale);
        ctx.font = `400 ${Math.round(16 * vScale)}px ${fontBody}`;
        ctx.fillStyle = ink;
        side.p.slice(0, 3).forEach((pt, pi) => {
          ctx.fillText(`• ${pt}`, side.x, cardTop + 74 * vScale + pi * 34 * vScale);
        });
      });
    } else {
      ctx.font = `italic 400 ${Math.round((isVert ? 20 : 24) * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = ink;
      const lines = wrapLines(ctx, beat.subline || beat.headline, sheetW - 80 * vScale, 4);
      drawTextLines(ctx, lines, cx, cardTop + cardH * 0.34, 34 * vScale, 'center');
    }
    ctx.restore();
  };

  ctx.save();
  ctx.globalAlpha = enterP;
  drawSpecimenSheet();
  if (localT > 0.45) {
    const loupeIn = easeOutCubic(clamp((localT - 0.45) / 0.65, 0, 1));
    const lx = cx + Math.sin(tSec * 0.9) * 110 * vScale * loupeIn;
    const ly = cardTop + cardH * 0.56;
    drawOpticalLoupe(ctx, lx, ly, (isVert ? 58 : 70) * vScale, vScale, drawSpecimenSheet);
  }
  ctx.restore();
}

// =============================================================================
// 4. OPUS: RADAR SCAN NOIR (LiDAR / Sweeping Laser Plane + Telemetry)
// =============================================================================

function renderRadarScan(rc: OpuscarRenderContext) {
  const { ctx, project, beat, beatIdx, totalBeats, tSec, localT, W, H, isVert, vScale } = rc;
  const bottomSafe = H * (isVert ? 0.2 : 0.16);
  const safeH = H - bottomSafe;
  const cx = W / 2;
  const cy = safeH * 0.52;
  const padX = Math.round((isVert ? 34 : 64) * vScale);
  const contentW = W - padX * 2;
  const cyan = project.palette.accent || '#22d3ee';
  const ink = '#e2f1ff';
  const muted = '#6489a6';

  const fontDisplay = '"Inter", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Deep radar black #03060a
  ctx.fillStyle = '#03060a';
  ctx.fillRect(0, 0, W, H);

  // Subtle cold survey grid
  const step = Math.round(56 * vScale);
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.045)';
  ctx.lineWidth = 1;
  for (let gx = (W % step) / 2; gx < W; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = (H % step) / 2; gy < H; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // 2. Concentric LiDAR range rings + degree ticks + rotating sweep azimuth
  ctx.save();
  [120, 240, 360].forEach((rVal, ri) => {
    const r = rVal * vScale;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = ri === 1 ? 'rgba(34, 211, 238, 0.14)' : 'rgba(34, 211, 238, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });
  const outerR = 360 * vScale;
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const len = deg % 45 === 0 ? 10 * vScale : 4 * vScale;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * (outerR - len), cy + Math.sin(rad) * (outerR - len));
    ctx.lineTo(cx + Math.cos(rad) * outerR, cy + Math.sin(rad) * outerR);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.2)';
    ctx.stroke();
  }
  // Rotating radar sweep line
  const sweepAngle = tSec * 0.85;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAngle) * outerR, cy + Math.sin(sweepAngle) * outerR);
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 3. Telemetry header bar
  const topY = H * 0.056;
  ctx.save();
  ctx.font = `700 ${Math.round(12 * vScale)}px ${fontMono}`;
  ctx.fillStyle = cyan;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`SCAN 0${beatIdx + 1}/0${totalBeats} · LOCKED`, padX, topY);
  ctx.textAlign = 'right';
  ctx.fillStyle = muted;
  const azm = ((tSec * 42) % 360).toFixed(1);
  ctx.fillText(`AZM ${azm}°  ·  LIDAR-ACTIVE`, W - padX, topY);
  ctx.restore();

  const enterP = easeOutExpo(clamp(localT / 0.55, 0, 1));
  const scanProg = easeOutCubic(clamp(localT / 1.1, 0, 1));
  const stageTop = topY + 26 * vScale;
  const { media, isSite } = pickStageMedia(rc);

  // Headline
  ctx.save();
  ctx.globalAlpha = enterP;
  const hSz = Math.round((isVert ? 27 : 35) * vScale);
  ctx.font = `800 ${hSz}px ${fontDisplay}`;
  ctx.fillStyle = ink;
  const hLines = wrapLines(ctx, beat.headline.toUpperCase(), contentW * 0.92, 2);
  const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.15, 'center');
  ctx.restore();

  const viewTop = afterH + 16 * vScale;
  const viewH = Math.max(170 * vScale, safeH - viewTop - 18 * vScale);

  // 4. Outro
  if (beat.archetype === 'brand_logo_outro') {
    ctx.save();
    ctx.globalAlpha = enterP;
    const retR = 88 * vScale;
    ctx.strokeStyle = cyan;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, viewTop + viewH * 0.38, retR, 0, Math.PI * 2);
    ctx.stroke();

    drawLogoOrMonogram(ctx, rc.logoImg, project.title, cx, viewTop + viewH * 0.38, retR * 1.3, retR * 1.1, ink, `800 ${Math.round(36 * vScale)}px ${fontDisplay}`);

    ctx.font = `700 ${Math.round(14 * vScale)}px ${fontMono}`;
    ctx.fillStyle = cyan;
    ctx.textAlign = 'center';
    ctx.fillText(`[ ${(beat.subline || 'TIZIM ULASHGA TAYYOR').toUpperCase().slice(0, 38)} ]`, cx, viewTop + viewH * 0.78);
    ctx.restore();
    return;
  }

  // 5. Sweeping Scan Beam over Real Media (clipped to scanProg!)
  if (media) {
    const fw = Math.min(contentW, isVert ? contentW : viewH * 1.65);
    const fh = viewH * 0.94;
    const fx = cx - fw / 2;
    const fy = viewTop + (viewH - fh) / 2;
    const scanY = fy + fh * scanProg;

    ctx.save();
    // Unscanned wireframe ghost echo underneath
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fx, fy, fw, fh);
    for (let r = 1; r < 5; r++) {
      ctx.beginPath();
      ctx.moveTo(fx, fy + (fh / 5) * r);
      ctx.lineTo(fx + fw, fy + (fh / 5) * r);
      ctx.stroke();
    }

    // Scanned area clipped from fy -> scanY
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx, fy, fw, Math.max(2, scanY - fy));
    ctx.clip();
    const cam = getCameraTransform(rc, isSite, media);
    drawMediaCover(ctx, media, fx, fy, fw, fh, cam.zoom, cam.panX, cam.panY);
    // Cold cyan telemetry grade
    ctx.fillStyle = 'rgba(7, 25, 38, 0.22)';
    ctx.fillRect(fx, fy, fw, fh);
    ctx.restore();

    // Trailing wireframe echo just above scan line
    if (scanProg > 0.04 && scanProg < 0.99) {
      const echoGrad = ctx.createLinearGradient(0, scanY - 46 * vScale, 0, scanY);
      echoGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      echoGrad.addColorStop(1, 'rgba(34, 211, 238, 0.28)');
      ctx.fillStyle = echoGrad;
      ctx.fillRect(fx, Math.max(fy, scanY - 46 * vScale), fw, Math.min(46 * vScale, scanY - fy));

      // Glowing laser scan plane
      ctx.shadowColor = cyan;
      ctx.shadowBlur = 16 * vScale;
      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 2.5 * vScale;
      ctx.beginPath();
      ctx.moveTo(fx - 10 * vScale, scanY);
      ctx.lineTo(fx + fw + 10 * vScale, scanY);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Corner HUD target brackets
    const br = 16 * vScale;
    ctx.strokeStyle = cyan;
    ctx.lineWidth = 2;
    [
      [fx, fy, 1, 1],
      [fx + fw, fy, -1, 1],
      [fx, fy + fh, 1, -1],
      [fx + fw, fy + fh, -1, -1],
    ].forEach(([bx, by, sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo(bx, by + sy * br);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + sx * br, by);
      ctx.stroke();
    });

    // Leader line telemetry badge
    ctx.font = `700 ${Math.round(11 * vScale)}px ${fontMono}`;
    ctx.fillStyle = cyan;
    ctx.textAlign = 'left';
    ctx.fillText(`DEPTH ${Math.round(scanProg * 100)}%`, fx + 12 * vScale, fy + 18 * vScale);
    ctx.restore();
    return;
  }

  // 6. Telemetry overlays for metrics, countdown, steps/routes, comparison
  if (beat.archetype === 'countdown_hook') {
    const numStr = animateMetricValue(beat.countdown?.number || '99.8%', localT / 0.85);
    ctx.save();
    ctx.font = `800 ${Math.round((isVert ? 78 : 94) * vScale)}px ${fontMono}`;
    ctx.fillStyle = cyan;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numStr, cx, viewTop + viewH * 0.42);
    ctx.font = `600 ${Math.round(14 * vScale)}px ${fontMono}`;
    ctx.fillStyle = ink;
    ctx.fillText(`[ ${beat.countdown?.unit || 'LOCK'} · ${(beat.countdown?.label || '').toUpperCase()} ]`, cx, viewTop + viewH * 0.72);
    ctx.restore();
    return;
  }

  if (beat.archetype === 'bento_metrics' && beat.metrics?.length) {
    const items = beat.metrics.slice(0, 3);
    const gap = 14 * vScale;
    const colW = isVert ? contentW : (contentW - gap * (items.length - 1)) / items.length;
    const rowH = isVert ? (viewH - gap * (items.length - 1)) / items.length : viewH * 0.86;
    items.forEach((m, i) => {
      const rx = isVert ? padX : padX + i * (colW + gap);
      const ry = isVert ? viewTop + i * (rowH + gap) : viewTop + (viewH - rowH) / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(7, 19, 28, 0.86)';
      ctx.fillRect(rx, ry, colW, rowH);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx, ry, colW, rowH);

      // Leader elbow line
      ctx.strokeStyle = cyan;
      ctx.beginPath();
      ctx.moveTo(rx + 12 * vScale, ry + 18 * vScale);
      ctx.lineTo(rx + 28 * vScale, ry + 18 * vScale);
      ctx.stroke();

      ctx.font = `700 ${Math.round((isVert ? 38 : 48) * vScale)}px ${fontMono}`;
      ctx.fillStyle = cyan;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(animateMetricValue(m.value, localT / 0.9), rx + 20 * vScale, ry + (isVert ? 26 : 38) * vScale);

      ctx.font = `700 ${Math.round(14 * vScale)}px ${fontMono}`;
      ctx.fillStyle = ink;
      ctx.fillText(m.label.toUpperCase(), rx + 20 * vScale, ry + rowH - (isVert ? 42 : 58) * vScale);
      ctx.font = `400 ${Math.round(12 * vScale)}px ${fontMono}`;
      ctx.fillStyle = muted;
      ctx.fillText(m.note, rx + 20 * vScale, ry + rowH - (isVert ? 22 : 34) * vScale);
      ctx.restore();
    });
    return;
  }

  const nodes = beat.steps || (beat.stops || []).map((s, i) => ({ step: `0${i + 1}`, title: s.name, detail: `${s.tag} · ${s.fact}` }));
  if (nodes.length) {
    const rows = nodes.slice(0, 3);
    const gap = 12 * vScale;
    const rh = Math.min(80 * vScale, (viewH - gap * (rows.length - 1)) / rows.length);
    rows.forEach((n, idx) => {
      const ry = viewTop + idx * (rh + gap);
      ctx.save();
      ctx.fillStyle = 'rgba(7, 19, 28, 0.86)';
      ctx.fillRect(padX, ry, contentW, rh);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.strokeRect(padX, ry, contentW, rh);

      // Target node reticle + elbow leader
      const nx = padX + 28 * vScale;
      const ny = ry + rh / 2;
      ctx.beginPath();
      ctx.arc(nx, ny, 7 * vScale, 0, Math.PI * 2);
      ctx.strokeStyle = cyan;
      ctx.stroke();

      ctx.font = `700 ${Math.round(16 * vScale)}px ${fontMono}`;
      ctx.fillStyle = cyan;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${n.step} // ${n.title.toUpperCase()}`, padX + 52 * vScale, ry + rh * 0.36);

      ctx.font = `400 ${Math.round(14 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = ink;
      ctx.fillText(n.detail, padX + 52 * vScale, ry + rh * 0.7);
      ctx.restore();
    });
    return;
  }

  // Fallback Radar quote/subline
  ctx.save();
  ctx.font = `500 ${Math.round((isVert ? 19 : 22) * vScale)}px ${fontMono}`;
  ctx.fillStyle = cyan;
  const sLines = wrapLines(ctx, beat.subline || beat.headline, contentW * 0.86, 3);
  drawTextLines(ctx, sLines, cx, viewTop + viewH * 0.35, 32 * vScale, 'center');
  ctx.restore();
}

// =============================================================================
// 5. OPUS: BRIEFING BOARD (Enamel Whiteboard + Pinned Photos + 3-Color Marker Ink)
// =============================================================================

function drawMarkerProgressStroke(
  ctx: CanvasRenderingContext2D,
  progress: number,
  drawPath: () => void,
  color: string,
  width: number,
  approxLength = 600
) {
  const p = clamp(progress, 0, 1);
  if (p <= 0.01) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([approxLength * p, approxLength * 2]);
  drawPath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function renderBriefingBoard(rc: OpuscarRenderContext) {
  const { ctx, project, beat, beatIdx, totalBeats, localT, W, H, isVert, vScale } = rc;
  const bottomSafe = H * (isVert ? 0.2 : 0.16);
  const safeH = H - bottomSafe;
  const cx = W / 2;
  const padX = Math.round((isVert ? 34 : 64) * vScale);
  const contentW = W - padX * 2;

  // 3-Color Marker Ink System
  const graphite = '#1f2937';
  const blueInk = '#2563eb';
  const redInk = '#dc2626';
  const muted = '#4b5563';

  const fontDisplay = '"Inter", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Tactile enamel whiteboard surface #f3f5f8
  ctx.fillStyle = '#f3f5f8';
  ctx.fillRect(0, 0, W, H);

  // Soft diagonal window reflection highlight across enamel
  const glare = ctx.createLinearGradient(0, 0, W * 0.78, H * 0.85);
  glare.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
  glare.addColorStop(0.38, 'rgba(255, 255, 255, 0.18)');
  glare.addColorStop(0.65, 'rgba(229, 231, 235, 0.22)');
  glare.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
  ctx.fillStyle = glare;
  ctx.fillRect(0, 0, W, H);

  // Ultra-subtle faint erased marker ghosts
  ctx.save();
  ctx.strokeStyle = 'rgba(31, 41, 55, 0.03)';
  ctx.lineWidth = 8 * vScale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W * 0.14, H * 0.28);
  ctx.quadraticCurveTo(W * 0.35, H * 0.24, W * 0.52, H * 0.3);
  ctx.stroke();
  ctx.restore();

  // Faint aluminum perimeter frame edge
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6 * vScale;
  ctx.strokeRect(3 * vScale, 3 * vScale, W - 6 * vScale, H - 6 * vScale);

  const traceP = easeOutCubic(clamp(localT / 0.9, 0, 1));
  const enterP = easeOutExpo(clamp(localT / 0.45, 0, 1));

  // Header marker tag
  const topY = H * 0.058;
  ctx.save();
  ctx.font = `700 ${Math.round(13 * vScale)}px ${fontMono}`;
  ctx.fillStyle = blueInk;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`BRIFING #0${beatIdx + 1}/${totalBeats}  ·  ${(beat.kicker || 'SXEMA').toUpperCase()}`, padX, topY);
  // Blue underline self-drawing
  drawMarkerProgressStroke(
    ctx,
    traceP,
    () => {
      ctx.beginPath();
      ctx.moveTo(padX, topY + 13 * vScale);
      ctx.lineTo(padX + Math.min(260 * vScale, contentW * 0.6), topY + 13 * vScale);
    },
    blueInk,
    2.2 * vScale,
    300 * vScale
  );
  ctx.restore();

  const stageTop = topY + 28 * vScale;
  const { media, isSite } = pickStageMedia(rc);

  // Graphite Headline
  ctx.save();
  ctx.globalAlpha = enterP;
  const hSz = Math.round((isVert ? 30 : 38) * vScale);
  ctx.font = `800 ${hSz}px ${fontDisplay}`;
  ctx.fillStyle = graphite;
  const hLines = wrapLines(ctx, beat.headline, contentW * 0.94, 2);
  const afterH = drawTextLines(ctx, hLines, cx, stageTop, hSz * 1.15, 'center');
  ctx.restore();

  const bodyTop = afterH + 18 * vScale;
  const bodyH = Math.max(170 * vScale, safeH - bodyTop - 16 * vScale);

  // 2. Outro
  if (beat.archetype === 'brand_logo_outro') {
    const bw = Math.min(contentW * 0.86, 480 * vScale);
    const bh = Math.min(bodyH * 0.86, 260 * vScale);
    const bx = cx - bw / 2;
    const by = bodyTop + (bodyH - bh) / 2;

    drawLogoOrMonogram(ctx, rc.logoImg, project.title, cx, by + bh * 0.35, bw * 0.5, 76 * vScale, graphite, `900 ${Math.round(44 * vScale)}px ${fontDisplay}`);

    // Bold Red Marker Circle around CTA
    const ctaY = by + bh * 0.72;
    ctx.font = `800 ${Math.round(18 * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = redInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((beat.subline || 'BUGUNOQ BOSHLANG!').slice(0, 34), cx, ctaY);

    drawMarkerProgressStroke(
      ctx,
      traceP,
      () => {
        ctx.beginPath();
        ctx.ellipse(cx, ctaY, Math.min(bw * 0.44, 180 * vScale), 26 * vScale, -0.02, 0, Math.PI * 2);
      },
      redInk,
      3.5 * vScale,
      900 * vScale
    );
    return;
  }

  // 3. Physical Pinned Photograph + Magnet + Marker Annotations
  if (media) {
    const dropP = easeOutBack(clamp(localT / 0.45, 0, 1));
    const photoW = Math.min(contentW * 0.86, isVert ? contentW * 0.88 : bodyH * 1.38);
    const photoH = Math.min(bodyH * 0.9, isVert ? photoW * 0.82 : bodyH * 0.9);
    const px = cx - photoW / 2;
    const py = bodyTop + (bodyH - photoH) / 2 - (1 - dropP) * 24 * vScale;
    const tilt = ((beatIdx % 2 === 0 ? -1.8 : 1.6) * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, py + photoH / 2);
    ctx.rotate(tilt);
    ctx.translate(-cx, -(py + photoH / 2));

    // White polaroid card + drop shadow
    ctx.shadowColor = 'rgba(17, 24, 39, 0.22)';
    ctx.shadowBlur = 24 * vScale;
    ctx.shadowOffsetY = 12 * vScale;
    rr(ctx, px, py, photoW, photoH, 4 * vScale);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(17, 24, 39, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const inset = 12 * vScale;
    const bottomLip = 28 * vScale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px + inset, py + inset, photoW - inset * 2, photoH - inset - bottomLip);
    ctx.clip();
    const cam = getCameraTransform(rc, isSite, media);
    drawMediaCover(ctx, media, px + inset, py + inset, photoW - inset * 2, photoH - inset - bottomLip, cam.zoom, cam.panX, cam.panY);
    ctx.restore();

    // Red physical magnet / tape strip at top center
    ctx.save();
    ctx.translate(cx, py + 2 * vScale);
    ctx.rotate(-0.05);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
    ctx.fillRect(-34 * vScale, -9 * vScale, 68 * vScale, 18 * vScale);
    ctx.beginPath();
    ctx.arc(0, 0, 9 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = '#b91c1c';
    ctx.fill();
    ctx.restore();

    ctx.font = `700 ${Math.round(12 * vScale)}px ${fontMono}`;
    ctx.fillStyle = graphite;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((beat.subline || beat.kicker || '').slice(0, 48), cx, py + photoH - bottomLip / 2);
    ctx.restore();

    // Blueprint blue hand-drawn arrow pointing to photo
    if (!isVert) {
      drawMarkerProgressStroke(
        ctx,
        traceP,
        () => {
          ctx.beginPath();
          ctx.moveTo(padX + 12 * vScale, py + photoH * 0.35);
          ctx.quadraticCurveTo(padX + 48 * vScale, py + photoH * 0.25, px - 14 * vScale, py + photoH * 0.42);
        },
        blueInk,
        3 * vScale,
        300 * vScale
      );
    }
    return;
  }

  // 4. Countdown Hook with Giant Red Marker Circle
  if (beat.archetype === 'countdown_hook') {
    const numStr = animateMetricValue(beat.countdown?.number || '3X', localT / 0.85);
    const numY = bodyTop + bodyH * 0.38;
    ctx.save();
    ctx.font = `900 ${Math.round((isVert ? 86 : 104) * vScale)}px ${fontDisplay}`;
    ctx.fillStyle = graphite;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${numStr}${beat.countdown?.unit ? ` ${beat.countdown.unit}` : ''}`;
    ctx.fillText(label, cx, numY);

    // Self-drawing bold red marker circle around the single key number
    drawMarkerProgressStroke(
      ctx,
      traceP,
      () => {
        ctx.beginPath();
        ctx.ellipse(cx, numY, (isVert ? 132 : 168) * vScale, (isVert ? 64 : 76) * vScale, -0.04, 0, Math.PI * 2);
      },
      redInk,
      4.5 * vScale,
      1100 * vScale
    );

    ctx.font = `700 ${Math.round(16 * vScale)}px ${fontMono}`;
    ctx.fillStyle = blueInk;
    ctx.fillText((beat.countdown?.label || beat.subline || '').toUpperCase().slice(0, 40), cx, numY + (isVert ? 92 : 106) * vScale);
    ctx.restore();
    return;
  }

  // 5. Whiteboard Steps / Routes with Blueprint Blue Arrows + Red Circle Highlight
  const steps = beat.steps || (beat.stops || []).map((s, i) => ({ step: `0${i + 1}`, title: s.name, detail: s.fact }));
  if (steps.length) {
    const rows = steps.slice(0, 3);
    const gap = 14 * vScale;
    const rh = Math.min(82 * vScale, (bodyH - gap * (rows.length - 1)) / rows.length);
    rows.forEach((st, idx) => {
      const tp = easeOutCubic(clamp((localT - idx * 0.14) / 0.55, 0, 1));
      const ry = bodyTop + idx * (rh + gap);
      ctx.save();
      ctx.globalAlpha = tp;
      rr(ctx, padX, ry, contentW, rh, 6 * vScale);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.fill();
      ctx.strokeStyle = idx === 2 ? redInk : blueInk;
      ctx.lineWidth = idx === 2 ? 2.2 : 1.5;
      ctx.stroke();

      ctx.font = `800 ${Math.round(16 * vScale)}px ${fontMono}`;
      ctx.fillStyle = idx === 2 ? redInk : blueInk;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.step, padX + 20 * vScale, ry + rh / 2);

      ctx.font = `800 ${Math.round(19 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = graphite;
      ctx.fillText(st.title, padX + 66 * vScale, ry + rh * 0.36);
      ctx.font = `500 ${Math.round(14 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = muted;
      ctx.fillText(st.detail, padX + 66 * vScale, ry + rh * 0.69);
      ctx.restore();
    });
    return;
  }

  // 6. Metrics / Comparison / Quote on Whiteboard
  if (beat.archetype === 'bento_metrics' && beat.metrics?.length) {
    const items = beat.metrics.slice(0, 3);
    const gap = 14 * vScale;
    const colW = isVert ? contentW : (contentW - gap * (items.length - 1)) / items.length;
    const rowH = isVert ? (bodyH - gap * (items.length - 1)) / items.length : bodyH * 0.88;
    items.forEach((m, i) => {
      const rx = isVert ? padX : padX + i * (colW + gap);
      const ry = isVert ? bodyTop + i * (rowH + gap) : bodyTop + (bodyH - rowH) / 2;
      ctx.save();
      rr(ctx, rx, ry, colW, rowH, 6 * vScale);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = i === 0 ? redInk : 'rgba(31, 41, 55, 0.16)';
      ctx.lineWidth = i === 0 ? 2.4 : 1.2;
      ctx.stroke();

      ctx.font = `900 ${Math.round((isVert ? 38 : 48) * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = i === 0 ? redInk : graphite;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(animateMetricValue(m.value, localT / 0.9), rx + 20 * vScale, ry + (isVert ? 16 : 32) * vScale);

      ctx.font = `700 ${Math.round(15 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = blueInk;
      ctx.fillText(m.label, rx + 20 * vScale, ry + rowH - (isVert ? 42 : 60) * vScale);
      ctx.font = `500 ${Math.round(12 * vScale)}px ${fontMono}`;
      ctx.fillStyle = muted;
      ctx.fillText(m.note, rx + 20 * vScale, ry + rowH - (isVert ? 22 : 34) * vScale);
      ctx.restore();
    });
    return;
  }

  if (beat.archetype === 'comparison_split' && beat.comparison) {
    const gap = 16 * vScale;
    const cw = isVert ? contentW : (contentW - gap) / 2;
    const ch = isVert ? (bodyH - gap) / 2 : bodyH * 0.9;
    [
      { t: beat.comparison.leftTitle, p: beat.comparison.leftPoints, x: padX, y: bodyTop, col: muted, win: false },
      { t: beat.comparison.rightTitle, p: beat.comparison.rightPoints, x: isVert ? padX : padX + cw + gap, y: isVert ? bodyTop + ch + gap : bodyTop, col: redInk, win: true },
    ].forEach((side) => {
      ctx.save();
      rr(ctx, side.x, side.y, cw, ch, 6 * vScale);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = side.win ? redInk : blueInk;
      ctx.lineWidth = side.win ? 2.4 : 1.4;
      ctx.stroke();

      ctx.font = `800 ${Math.round(15 * vScale)}px ${fontMono}`;
      ctx.fillStyle = side.col;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(side.t.toUpperCase(), side.x + 20 * vScale, side.y + 18 * vScale);

      ctx.font = `600 ${Math.round(17 * vScale)}px ${fontDisplay}`;
      ctx.fillStyle = graphite;
      side.p.slice(0, 3).forEach((pt, pi) => {
        ctx.fillText(`${side.win ? '✓' : '✕'}  ${pt}`, side.x + 20 * vScale, side.y + 52 * vScale + pi * 32 * vScale);
      });
      ctx.restore();
    });
    return;
  }

  // Fallback marker summary
  ctx.save();
  ctx.font = `600 ${Math.round((isVert ? 20 : 24) * vScale)}px ${fontDisplay}`;
  ctx.fillStyle = graphite;
  const sLines = wrapLines(ctx, beat.subline || beat.headline, contentW * 0.85, 3);
  const afterS = drawTextLines(ctx, sLines, cx, bodyTop + bodyH * 0.34, 32 * vScale, 'center');
  drawMarkerProgressStroke(
    ctx,
    traceP,
    () => {
      ctx.beginPath();
      ctx.moveTo(cx - 120 * vScale, afterS + 10 * vScale);
      ctx.lineTo(cx + 120 * vScale, afterS + 10 * vScale);
    },
    redInk,
    4 * vScale,
    300 * vScale
  );
  ctx.restore();
}

// =============================================================================
// MASTER OPUSCAR ROUTER
// =============================================================================

export function renderOpuscarFilmFrame(rc: OpuscarRenderContext): boolean {
  const effectiveTemplateId = rc.beat.templateId || rc.project.templateId;
  switch (effectiveTemplateId) {
    case 'opus-dark-keynote':
      renderDarkKeynote(rc);
      return true;
    case 'opus-art-deco':
      renderArtDeco(rc);
      return true;
    case 'opus-archive-lighttable':
      renderArchiveLightTable(rc);
      return true;
    case 'opus-radar-scan':
      renderRadarScan(rc);
      return true;
    case 'opus-briefing-board':
      renderBriefingBoard(rc);
      return true;
    default:
      return false;
  }
}
