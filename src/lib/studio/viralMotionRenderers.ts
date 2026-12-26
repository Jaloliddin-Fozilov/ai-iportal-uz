'use client';

import type {
  StudioBeat,
  StudioBentoCardItem,
  StudioProject,
} from './types';
import type { StudioTemplateId } from './templates';

export const VIRAL_MOTION_TEMPLATE_IDS = new Set([
  'viral-tech-dark',
  'editorial-polarity',
  'emerald-fintech',
  'warm-minimal-paper',
]);

export function isViralMotionTemplate(templateId?: string | null): boolean {
  return Boolean(templateId && VIRAL_MOTION_TEMPLATE_IDS.has(templateId));
}

export interface ViralMotionRenderParams {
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
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const s = (text || '').trim();
  if (!s || maxWidth <= 8) return '';
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trim()}…`;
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
  if (lines.length === maxLines) {
    lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1], maxWidth);
  }
  return lines;
}

type MediaSource = HTMLImageElement | HTMLVideoElement;

function isReadyVideo(v?: HTMLVideoElement): v is HTMLVideoElement {
  return Boolean(v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);
}

function isReadyImg(img?: HTMLImageElement): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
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
): void {
  const { mw, mh } = getMediaSize(media);
  const sc = Math.max(w / mw, h / mh) * zoom;
  const dw = mw * sc;
  const dh = mh * sc;
  ctx.drawImage(media, x + (w - dw) / 2 + panX, y + (h - dh) / 2 + panY, dw, dh);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return `rgba(59,130,246,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ── World Theme Definitions ───────────────────────────────────────────────────

interface WorldTheme {
  id: StudioTemplateId;
  isLight: boolean;
  bg: string;
  bgSecondary: string;
  ink: string;
  muted: string;
  dimText: string;
  accent: string;
  accentSecondary: string;
  danger: string;
  success: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  gridType: 'dots' | 'squares';
  gridSpacing: number;
  gridColor: string;
  glowTopLeft: string;
  glowTopRight: string;
  fontDisplay: string;
  fontBody: string;
  fontMono: string;
  useFigmaBox: boolean;
}

function resolveWorldTheme(
  templateId: StudioTemplateId,
  beat: StudioBeat,
  beatIdx: number
): WorldTheme {
  const fontSansDisplay =
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif';
  const fontSansBody = '"Inter", -apple-system, system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", "SF Mono", ui-monospace, monospace';

  if (templateId === 'editorial-polarity') {
    const isLight = beat.polarity ? beat.polarity === 'light' : beatIdx % 2 === 1;
    return {
      id: templateId,
      isLight,
      bg: isLight ? '#f6f7f9' : '#0a0b0e',
      bgSecondary: isLight ? '#ffffff' : '#12141a',
      ink: isLight ? '#0f172a' : '#f8fafc',
      muted: isLight ? '#64748b' : '#94a3b8',
      dimText: isLight ? 'rgba(15,23,42,0.35)' : 'rgba(255,255,255,0.34)',
      accent: '#f97316',
      accentSecondary: '#fb923c',
      danger: '#ef4444',
      success: '#10b981',
      surface: isLight ? '#ffffff' : 'rgba(20, 22, 29, 0.88)',
      surfaceAlt: isLight ? '#eef1f6' : 'rgba(31, 35, 46, 0.78)',
      border: isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)',
      gridType: 'squares',
      gridSpacing: 36,
      gridColor: isLight ? 'rgba(15, 23, 42, 0.055)' : 'rgba(255, 255, 255, 0.045)',
      glowTopLeft: isLight ? 'rgba(249, 115, 22, 0.09)' : 'rgba(249, 115, 22, 0.18)',
      glowTopRight: isLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.05)',
      fontDisplay: fontSansDisplay,
      fontBody: fontSansBody,
      fontMono,
      useFigmaBox: true,
    };
  }

  if (templateId === 'emerald-fintech') {
    return {
      id: templateId,
      isLight: false,
      bg: '#040d0a',
      bgSecondary: '#091f17',
      ink: '#ecfdf5',
      muted: '#94b8ac',
      dimText: 'rgba(236,253,245,0.34)',
      accent: '#10b981',
      accentSecondary: '#f59e0b',
      danger: '#ef4444',
      success: '#10b981',
      surface: 'rgba(7, 26, 20, 0.82)',
      surfaceAlt: 'rgba(12, 38, 30, 0.76)',
      border: 'rgba(16, 185, 129, 0.22)',
      gridType: 'dots',
      gridSpacing: 38,
      gridColor: 'rgba(16, 185, 129, 0.10)',
      glowTopLeft: 'rgba(16, 185, 129, 0.28)',
      glowTopRight: 'rgba(245, 158, 11, 0.12)',
      fontDisplay: fontSansDisplay,
      fontBody: fontSansBody,
      fontMono,
      useFigmaBox: false,
    };
  }

  if (templateId === 'warm-minimal-paper') {
    return {
      id: templateId,
      isLight: true,
      bg: '#f5f2eb',
      bgSecondary: '#ece7dc',
      ink: '#111318',
      muted: '#5c5a54',
      dimText: 'rgba(17,19,24,0.35)',
      accent: '#e05a2b',
      accentSecondary: '#b45309',
      danger: '#dc2626',
      success: '#15803d',
      surface: '#fdfbf7',
      surfaceAlt: '#ebe5d8',
      border: 'rgba(17, 19, 24, 0.13)',
      gridType: 'dots',
      gridSpacing: 32,
      gridColor: 'rgba(17, 19, 24, 0.085)',
      glowTopLeft: 'rgba(224, 90, 43, 0.09)',
      glowTopRight: 'rgba(180, 83, 9, 0.06)',
      fontDisplay: 'Georgia, "Newsreader", "Times New Roman", serif',
      fontBody: fontSansBody,
      fontMono,
      useFigmaBox: false,
    };
  }

  // Default: 'viral-tech-dark' (Growup Gen aesthetic)
  return {
    id: 'viral-tech-dark',
    isLight: false,
    bg: '#050812',
    bgSecondary: '#0b1429',
    ink: '#f8fafc',
    muted: '#94a3b8',
    dimText: 'rgba(255,255,255,0.34)',
    accent: '#3b82f6',
    accentSecondary: '#38bdf8',
    danger: '#ef4444',
    success: '#10b981',
    surface: 'rgba(15, 23, 42, 0.78)',
    surfaceAlt: 'rgba(30, 41, 59, 0.68)',
    border: 'rgba(148, 163, 184, 0.18)',
    gridType: 'dots',
    gridSpacing: 40,
    gridColor: 'rgba(148, 163, 184, 0.08)',
    glowTopLeft: 'rgba(29, 78, 216, 0.34)',
    glowTopRight: 'rgba(59, 130, 246, 0.14)',
    fontDisplay: fontSansDisplay,
    fontBody: fontSansBody,
    fontMono,
    useFigmaBox: false,
  };
}

// ── Crisp Vector Icon Engine ──────────────────────────────────────────────────

type VectorIconName =
  | 'globe'
  | 'mail'
  | 'server'
  | 'db'
  | 'code'
  | 'spark'
  | 'chart'
  | 'shield'
  | 'zap'
  | 'lock'
  | 'dollar'
  | 'clock'
  | 'star'
  | 'cpu'
  | 'layers';

function normalizeIconName(raw?: string, idx = 0): VectorIconName {
  const s = (raw || '').toLowerCase();
  if (s.includes('globe') || s.includes('web') || s.includes('site') || s.includes('net')) return 'globe';
  if (s.includes('mail') || s.includes('send') || s.includes('dm') || s.includes('msg')) return 'mail';
  if (s.includes('server') || s.includes('host') || s.includes('cloud')) return 'server';
  if (s.includes('db') || s.includes('data') || s.includes('sql') || s.includes('store')) return 'db';
  if (s.includes('code') || s.includes('dev') || s.includes('git') || s.includes('api')) return 'code';
  if (s.includes('spark') || s.includes('ai') || s.includes('magic')) return 'spark';
  if (s.includes('chart') || s.includes('stat') || s.includes('grow') || s.includes('trend')) return 'chart';
  if (s.includes('shield') || s.includes('sec') || s.includes('safe') || s.includes('auth')) return 'shield';
  if (s.includes('zap') || s.includes('fast') || s.includes('bolt') || s.includes('speed')) return 'zap';
  if (s.includes('lock') || s.includes('key') || s.includes('paid')) return 'lock';
  if (s.includes('dollar') || s.includes('pay') || s.includes('price') || s.includes('money') || s.includes('cost')) return 'dollar';
  if (s.includes('clock') || s.includes('time') || s.includes('hour')) return 'clock';
  if (s.includes('star') || s.includes('top') || s.includes('rate')) return 'star';
  if (s.includes('cpu') || s.includes('chip') || s.includes('gpu') || s.includes('ram')) return 'cpu';
  if (s.includes('layer') || s.includes('stack')) return 'layers';
  const cycle: VectorIconName[] = ['globe', 'mail', 'server', 'db', 'code', 'spark', 'chart', 'shield'];
  return cycle[idx % cycle.length];
}

function drawVectorIcon(
  ctx: CanvasRenderingContext2D,
  name: VectorIconName,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const r = size * 0.42;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.095);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (name) {
    case 'globe': {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 0.46, r, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
      ctx.stroke();
      break;
    }
    case 'mail': {
      rr(ctx, cx - r, cy - r * 0.72, r * 2, r * 1.44, r * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.88, cy - r * 0.56);
      ctx.lineTo(cx, cy + r * 0.14);
      ctx.lineTo(cx + r * 0.88, cy - r * 0.56);
      ctx.stroke();
      break;
    }
    case 'server': {
      rr(ctx, cx - r, cy - r * 0.85, r * 2, r * 0.72, r * 0.18);
      ctx.stroke();
      rr(ctx, cx - r, cy + r * 0.13, r * 2, r * 0.72, r * 0.18);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - r * 0.58, cy - r * 0.49, r * 0.1, 0, Math.PI * 2);
      ctx.arc(cx - r * 0.58, cy + r * 0.49, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'db': {
      ctx.beginPath();
      ctx.ellipse(cx, cy - r * 0.58, r * 0.88, r * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.88, cy - r * 0.58);
      ctx.lineTo(cx - r * 0.88, cy + r * 0.55);
      ctx.ellipse(cx, cy + r * 0.55, r * 0.88, r * 0.3, 0, Math.PI, 0, true);
      ctx.lineTo(cx + r * 0.88, cy - r * 0.58);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 0.88, r * 0.28, 0, 0, Math.PI);
      ctx.stroke();
      break;
    }
    case 'code': {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.42, cy - r * 0.48);
      ctx.lineTo(cx - r * 0.92, cy);
      ctx.lineTo(cx - r * 0.42, cy + r * 0.48);
      ctx.moveTo(cx + r * 0.42, cy - r * 0.48);
      ctx.lineTo(cx + r * 0.92, cy);
      ctx.lineTo(cx + r * 0.42, cy + r * 0.48);
      ctx.moveTo(cx + r * 0.14, cy - r * 0.65);
      ctx.lineTo(cx - r * 0.14, cy + r * 0.65);
      ctx.stroke();
      break;
    }
    case 'spark': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx + r * 0.14, cy - r * 0.14, cx + r, cy);
      ctx.quadraticCurveTo(cx + r * 0.14, cy + r * 0.14, cx, cy + r);
      ctx.quadraticCurveTo(cx - r * 0.14, cy + r * 0.14, cx - r, cy);
      ctx.quadraticCurveTo(cx - r * 0.14, cy - r * 0.14, cx, cy - r);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'chart': {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.85, cy + r * 0.72);
      ctx.lineTo(cx + r * 0.85, cy + r * 0.72);
      ctx.moveTo(cx - r * 0.55, cy + r * 0.72);
      ctx.lineTo(cx - r * 0.55, cy + r * 0.12);
      ctx.moveTo(cx, cy + r * 0.72);
      ctx.lineTo(cx, cy - r * 0.35);
      ctx.moveTo(cx + r * 0.55, cy + r * 0.72);
      ctx.lineTo(cx + r * 0.55, cy - r * 0.75);
      ctx.stroke();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.92);
      ctx.lineTo(cx + r * 0.82, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.74, cy + r * 0.15);
      ctx.quadraticCurveTo(cx + r * 0.55, cy + r * 0.72, cx, cy + r * 0.96);
      ctx.quadraticCurveTo(cx - r * 0.55, cy + r * 0.72, cx - r * 0.74, cy + r * 0.15);
      ctx.lineTo(cx - r * 0.82, cy - r * 0.55);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'zap': {
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.12, cy - r * 0.95);
      ctx.lineTo(cx - r * 0.68, cy + r * 0.08);
      ctx.lineTo(cx - r * 0.02, cy + r * 0.08);
      ctx.lineTo(cx - r * 0.16, cy + r * 0.95);
      ctx.lineTo(cx + r * 0.68, cy - r * 0.08);
      ctx.lineTo(cx + r * 0.02, cy - r * 0.08);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'lock': {
      rr(ctx, cx - r * 0.72, cy - r * 0.12, r * 1.44, r * 0.96, r * 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.22, r * 0.44, Math.PI, 0);
      ctx.stroke();
      break;
    }
    case 'dollar': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.95);
      ctx.lineTo(cx, cy + r * 0.95);
      ctx.moveTo(cx + r * 0.52, cy - r * 0.48);
      ctx.bezierCurveTo(cx + r * 0.2, cy - r * 0.75, cx - r * 0.6, cy - r * 0.65, cx - r * 0.5, cy - r * 0.18);
      ctx.bezierCurveTo(cx - r * 0.4, cy + r * 0.15, cx + r * 0.55, cy - r * 0.05, cx + r * 0.52, cy + r * 0.42);
      ctx.bezierCurveTo(cx + r * 0.48, cy + r * 0.78, cx - r * 0.25, cy + r * 0.75, cx - r * 0.56, cy + r * 0.48);
      ctx.stroke();
      break;
    }
    case 'clock': {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.48);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + r * 0.36, cy + r * 0.22);
      ctx.stroke();
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r * 0.94 : r * 0.42;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'cpu': {
      rr(ctx, cx - r * 0.58, cy - r * 0.58, r * 1.16, r * 1.16, r * 0.18);
      ctx.stroke();
      rr(ctx, cx - r * 0.24, cy - r * 0.24, r * 0.48, r * 0.48, r * 0.08);
      ctx.fill();
      for (const off of [-0.32, 0.32]) {
        ctx.beginPath();
        ctx.moveTo(cx + off * r, cy - r * 0.58);
        ctx.lineTo(cx + off * r, cy - r * 0.92);
        ctx.moveTo(cx + off * r, cy + r * 0.58);
        ctx.lineTo(cx + off * r, cy + r * 0.92);
        ctx.moveTo(cx - r * 0.58, cy + off * r);
        ctx.lineTo(cx - r * 0.92, cy + off * r);
        ctx.moveTo(cx + r * 0.58, cy + off * r);
        ctx.lineTo(cx + r * 0.92, cy + off * r);
        ctx.stroke();
      }
      break;
    }
    case 'layers': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.8);
      ctx.lineTo(cx + r * 0.88, cy - r * 0.28);
      ctx.lineTo(cx, cy + r * 0.24);
      ctx.lineTo(cx - r * 0.88, cy - r * 0.28);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.88, cy + r * 0.25);
      ctx.lineTo(cx, cy + r * 0.76);
      ctx.lineTo(cx + r * 0.88, cy + r * 0.25);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

// ── Backdrop, HUD, Headline & Figma Highlight Box ─────────────────────────────

function drawWorldBackdrop(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  W: number,
  H: number,
  vScale: number,
  tSec: number
): void {
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Top-left radial halo
  const gx = W * 0.14;
  const gy = H * 0.12;
  const rad1 = Math.max(W, H) * 0.68;
  const g1 = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad1);
  g1.addColorStop(0, theme.glowTopLeft);
  g1.addColorStop(0.55, hexToRgba(theme.accent, theme.isLight ? 0.03 : 0.07));
  g1.addColorStop(1, 'transparent');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  // Subtle top-right ambient edge rim
  const g2 = ctx.createRadialGradient(W * 0.94, H * 0.08, 0, W * 0.94, H * 0.08, W * 0.55);
  g2.addColorStop(0, theme.glowTopRight);
  g2.addColorStop(1, 'transparent');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Architectural dot or square grid
  const sp = theme.gridSpacing * vScale;
  ctx.save();
  if (theme.gridType === 'dots') {
    ctx.fillStyle = theme.gridColor;
    const dotR = Math.max(1, 1.3 * vScale);
    const startX = (W % sp) / 2;
    const startY = (H % sp) / 2;
    for (let x = startX; x < W; x += sp) {
      for (let y = startY; y < H; y += sp) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = Math.max(1, 1 * vScale);
    const drift = (tSec * 4 * vScale) % sp;
    ctx.beginPath();
    for (let x = (W % sp) / 2; x < W; x += sp) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = drift; y < H; y += sp) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Warm minimal paper subtle bottom vignette & top rule
  if (theme.id === 'warm-minimal-paper') {
    ctx.save();
    ctx.strokeStyle = hexToRgba(theme.accent, 0.35);
    ctx.lineWidth = 2 * vScale;
    ctx.beginPath();
    ctx.moveTo(W * 0.07, H * 0.032);
    ctx.lineTo(W * 0.93, H * 0.032);
    ctx.stroke();
    ctx.restore();
  }
}

function drawTopHudRow(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  project: StudioProject,
  beat: StudioBeat,
  beatIdx: number,
  W: number,
  H: number,
  isVert: boolean,
  vScale: number,
  beatProg: number
): void {
  const hudY = isVert ? H * 0.056 : H * 0.048;
  const padX = W * (isVert ? 0.072 : 0.055);
  const enter = easeOutExpo(beatProg / 0.22);

  ctx.save();
  ctx.globalAlpha = enter;

  // Left frosted chapter pill
  const labelText = `${String(beatIdx + 1).padStart(2, '0')} / ${(beat.kicker || beat.role).toUpperCase()}`;
  const fontSize = Math.round((isVert ? 13 : 13.5) * vScale);
  ctx.font = `700 ${fontSize}px ${theme.fontMono}`;
  const textW = ctx.measureText(labelText).width;
  const pillH = 30 * vScale;
  const dotR = 4 * vScale;
  const pillW = Math.min(W * 0.56, textW + 38 * vScale);
  const pillY = hudY - pillH / 2;

  rr(ctx, padX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.88)' : 'rgba(15,23,42,0.75)';
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = Math.max(1, 1.1 * vScale);
  ctx.stroke();

  // Glowing accent dot
  ctx.save();
  ctx.shadowColor = theme.accent;
  ctx.shadowBlur = 10 * vScale;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(padX + 15 * vScale, hudY, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    fitText(ctx, labelText, pillW - 32 * vScale),
    padX + 26 * vScale,
    hudY + 0.5 * vScale
  );

  // Right brand wordmark
  const brand = (project.watermarkText || 'iPortal AI').trim();
  const brandSize = Math.round((isVert ? 15 : 16) * vScale);
  ctx.font = `800 ${brandSize}px ${theme.fontDisplay}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.accent;
  ctx.fillText(fitText(ctx, brand, W * 0.34), W - padX, hudY);

  ctx.restore();
}

/**
 * Draws the Figma-style orange wireframe bounding box with 2 corner anchor dots (○)
 * around a target word inside a line of text.
 */
function drawFigmaBoundingBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  vScale: number,
  animProg: number,
  accentColor = '#f97316'
): void {
  const ease = easeOutBack(animProg);
  const padX = 10 * vScale;
  const padY = 5 * vScale;
  const bx = x - padX;
  const by = y - padY;
  const bw = w + padX * 2;
  const bh = h + padY * 2;

  ctx.save();
  ctx.translate(bx + bw / 2, by + bh / 2);
  ctx.scale(0.86 + 0.14 * ease, 0.86 + 0.14 * ease);
  ctx.translate(-(bx + bw / 2), -(by + bh / 2));
  ctx.globalAlpha = clamp(animProg * 2.5, 0, 1);

  ctx.fillStyle = hexToRgba(accentColor, 0.12);
  ctx.fillRect(bx, by, bw, bh);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = Math.max(1.8, 2.2 * vScale);
  ctx.strokeRect(bx, by, bw, bh);

  // 2 white-filled, orange-stroked corner anchor dots (top-left & bottom-right)
  const dotR = 4.5 * vScale;
  const corners: [number, number][] = [
    [bx, by],
    [bx + bw, by + bh],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = Math.max(1.8, 2 * vScale);
    ctx.strokeStyle = accentColor;
    ctx.stroke();
  }
  ctx.restore();
}

function pickHighlightToken(beat: StudioBeat, text: string): string | null {
  if (beat.highlightWord && beat.highlightWord.trim()) {
    return beat.highlightWord.trim().toLowerCase();
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const numWord = words.find((w) => /\d/.test(w));
  if (numWord) return numWord.replace(/[.,!?;:]+$/, '').toLowerCase();
  return words[words.length - 1].replace(/[.,!?;:]+$/, '').toLowerCase();
}

function drawHeadlineZone(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  project: StudioProject,
  beat: StudioBeat,
  zone: { x: number; y: number; w: number; h: number },
  isVert: boolean,
  vScale: number,
  beatProg: number,
  align: 'center' | 'left'
): void {
  const enter = easeOutExpo(beatProg / 0.28);
  const slideY = (1 - enter) * 18 * vScale;

  const isProblem = beat.role === 'problem' || beat.archetype === 'pain_cards_fan';
  const line2Color = isProblem ? theme.danger : theme.accent;
  const useFigma =
    theme.useFigmaBox || project.captionStyle === 'figma-highlight';

  const line1Text = (beat.headline || project.title || '').trim();
  const line2Text = (beat.headlineAccent || '').trim();
  const combinedText = line2Text ? `${line1Text} ${line2Text}` : line1Text;
  const highlightTarget = useFigma ? pickHighlightToken(beat, combinedText) : null;

  const baseSize = Math.round(
    (isVert ? (line2Text ? 36 : 38) : 34) * vScale
  );
  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.14, 0, 1);
  ctx.translate(0, slideY);

  ctx.font = `800 ${baseSize}px ${theme.fontDisplay}`;
  const maxW = zone.w;

  // Measure lines for Line 1 & optional Line 2
  const l1Lines = wrapLines(ctx, line1Text, maxW, line2Text ? 2 : 2);
  const l2Lines = line2Text ? wrapLines(ctx, line2Text, maxW, 1) : [];

  const totalLines = l1Lines.length + l2Lines.length;
  const fontSize =
    totalLines >= 3 ? Math.round(baseSize * 0.86) : baseSize;
  ctx.font = `800 ${fontSize}px ${theme.fontDisplay}`;

  const lineH = fontSize * 1.18;
  const blockH = totalLines * lineH;
  let curY = zone.y + Math.max(0, (zone.h - blockH) / 2);

  const renderStyledLine = (ln: string, yTop: number, color: string, isAccentLine: boolean) => {
    const tokens = ln.split(/\s+/).filter(Boolean);
    if (!tokens.length) return;
    const spaceW = ctx.measureText(' ').width;
    const tokenWidths = tokens.map((t) => ctx.measureText(t).width);
    const lineW =
      tokenWidths.reduce((a, b) => a + b, 0) +
      spaceW * Math.max(0, tokens.length - 1);

    let cursorX =
      align === 'center' ? zone.x + (zone.w - lineW) / 2 : zone.x;
    const cy = yTop + lineH * 0.5;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    tokens.forEach((tok, ti) => {
      const tw = tokenWidths[ti];
      const cleanTok = tok.replace(/[.,!?;:"'()]+/g, '').toLowerCase();
      const matchesHighlight =
        highlightTarget &&
        (cleanTok === highlightTarget ||
          cleanTok.includes(highlightTarget) ||
          highlightTarget.includes(cleanTok));

      if (useFigma && matchesHighlight) {
        drawFigmaBoundingBox(
          ctx,
          cursorX,
          cy - fontSize * 0.54,
          tw,
          fontSize * 1.08,
          vScale,
          (beatProg - 0.06) / 0.28,
          theme.id === 'warm-minimal-paper' ? theme.accent : '#f97316'
        );
      }

      ctx.fillStyle = isAccentLine ? line2Color : color;
      ctx.fillText(tok, cursorX, cy);
      cursorX += tw + spaceW;
    });
  };

  l1Lines.forEach((ln) => {
    renderStyledLine(ln, curY, theme.ink, false);
    curY += lineH;
  });
  l2Lines.forEach((ln) => {
    renderStyledLine(ln, curY, line2Color, true);
    curY += lineH;
  });

  // Subtle editorial accent rule on warm-minimal-paper
  if (theme.id === 'warm-minimal-paper' && align === 'left') {
    ctx.fillStyle = theme.accent;
    rr(ctx, zone.x, curY + 6 * vScale, 54 * vScale, 3.5 * vScale, 2 * vScale);
    ctx.fill();
  }

  ctx.restore();
}

// ── Boxless Word-by-Word Karaoke Captions & Footnote ──────────────────────────

function drawViralCaptions(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  project: StudioProject,
  beat: StudioBeat,
  beatProg: number,
  W: number,
  H: number,
  isVert: boolean,
  vScale: number
): void {
  if (project.captionsEnabled === false || beat.hideCaption) return;
  const rawWords = (beat.narration || '').trim().split(/\s+/).filter(Boolean);
  if (!rawWords.length) return;

  const words = project.captionUppercase
    ? rawWords.map((w) => w.toUpperCase())
    : rawWords;

  const scale = clamp(project.captionScale ?? 1, 0.75, 1.4);
  const activeIdx = Math.min(
    words.length - 1,
    Math.floor(beatProg * words.length)
  );
  const chunkSize = isVert ? 4 : 5;
  const chunkIdx = Math.floor(activeIdx / chunkSize);
  const chunkWords = words.slice(
    chunkIdx * chunkSize,
    (chunkIdx + 1) * chunkSize
  );
  const localActive = activeIdx - chunkIdx * chunkSize;

  const pos = project.captionPosition || 'bottom';
  const baseY =
    pos === 'top'
      ? H * (isVert ? 0.105 : 0.095)
      : pos === 'center'
        ? H * 0.5
        : isVert
          ? H * 0.855
          : H * 0.86;

  const fontSize = Math.round((isVert ? 24 : 25) * vScale * scale);
  ctx.save();
  ctx.font = `800 ${fontSize}px ${theme.fontDisplay}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const maxLineW = W * (isVert ? 0.88 : 0.78);
  const spaceW = ctx.measureText(' ').width + 4 * vScale;

  // Wrap chunk into max 2 clean rows if needed
  const rows: { word: string; idx: number; w: number }[][] = [];
  let curRow: { word: string; idx: number; w: number }[] = [];
  let curW = 0;

  chunkWords.forEach((w, i) => {
    const ww = ctx.measureText(w).width;
    if (curRow.length > 0 && curW + spaceW + ww > maxLineW) {
      rows.push(curRow);
      curRow = [{ word: w, idx: i, w: ww }];
      curW = ww;
    } else {
      curRow.push({ word: w, idx: i, w: ww });
      curW += (curRow.length > 1 ? spaceW : 0) + ww;
    }
  });
  if (curRow.length) rows.push(curRow);

  const lineH = fontSize * 1.34;
  const startY = baseY - ((rows.length - 1) * lineH) / 2;
  const kwLower = (beat.highlightWord || '').trim().toLowerCase();
  const isFigmaCaption = project.captionStyle === 'figma-highlight';

  rows.forEach((row, ri) => {
    const rowW = row.reduce(
      (acc, item, idx) => acc + item.w + (idx > 0 ? spaceW : 0),
      0
    );
    let cursorX = W / 2 - rowW / 2;
    const cy = startY + ri * lineH;

    row.forEach((item) => {
      const isAct = item.idx === localActive;
      const isPast = item.idx < localActive;
      const clean = item.word.replace(/[.,!?;:"'()]+/g, '').toLowerCase();
      const isKeyword = Boolean(kwLower && (clean === kwLower || clean.includes(kwLower)));

      ctx.save();
      if (isAct) {
        ctx.translate(cursorX + item.w / 2, cy);
        ctx.scale(1.06, 1.06);
        ctx.translate(-(cursorX + item.w / 2), -cy);
      }

      if (isFigmaCaption && isAct) {
        drawFigmaBoundingBox(
          ctx,
          cursorX,
          cy - fontSize * 0.52,
          item.w,
          fontSize * 1.04,
          vScale,
          1,
          theme.accent
        );
      }

      if (!theme.isLight) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 10 * vScale;
        ctx.shadowOffsetY = 2 * vScale;
      }

      if (isAct) {
        ctx.fillStyle = isKeyword
          ? project.captionColor || theme.accent
          : theme.ink;
      } else if (isPast) {
        ctx.fillStyle = theme.isLight
          ? 'rgba(15, 23, 42, 0.68)'
          : 'rgba(248, 250, 252, 0.70)';
      } else {
        ctx.fillStyle = theme.dimText;
      }

      ctx.fillText(item.word, cursorX, cy);
      ctx.restore();
      cursorX += item.w + spaceW;
    });
  });

  ctx.restore();
}

function drawFootnote(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  W: number,
  H: number,
  isVert: boolean,
  vScale: number,
  beatProg: number
): void {
  const note = (beat.footnote || '').trim();
  if (!note) return;
  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.25, 0, 0.85);
  const size = Math.round((isVert ? 13 : 13) * vScale);
  ctx.font = `500 ${size}px ${theme.fontMono}`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, note, W * 0.84), W / 2, isVert ? H * 0.95 : H * 0.945);
  ctx.restore();
}

// ── Shared Card / Cursor Helpers ──────────────────────────────────────────────

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  accentBorder?: string,
  fillOverride?: string
): void {
  ctx.save();
  if (!theme.isLight) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
  } else {
    ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
  }
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fillOverride || theme.surface;
  ctx.fill();
  ctx.restore();

  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = accentBorder || theme.border;
  ctx.lineWidth = accentBorder ? 1.8 : 1.1;
  ctx.stroke();
}

function drawMouseCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vScale: number,
  clickPulse = 0,
  accentColor = '#3b82f6'
): void {
  ctx.save();
  if (clickPulse > 0 && clickPulse < 1) {
    ctx.beginPath();
    ctx.arc(x, y, (8 + clickPulse * 22) * vScale, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(accentColor, (1 - clickPulse) * 0.85);
    ctx.lineWidth = 2.2 * vScale;
    ctx.stroke();
  }
  const s = 18 * vScale;
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8 * vScale;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, s * 1.15);
  ctx.lineTo(s * 0.34, s * 0.86);
  ctx.lineTo(s * 0.62, s * 1.32);
  ctx.lineTo(s * 0.82, s * 1.2);
  ctx.lineTo(s * 0.54, s * 0.74);
  ctx.lineTo(s * 0.94, s * 0.72);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6 * vScale;
  ctx.stroke();
  ctx.restore();
}

// ── Widget 1: pain_cards_fan ──────────────────────────────────────────────────

function renderPainCardsFan(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  W: number,
  isVert: boolean,
  vScale: number,
  beatProg: number
): void {
  const items: StudioBentoCardItem[] =
    beat.bentoCards && beat.bentoCards.length
      ? beat.bentoCards.slice(0, 3)
      : beat.steps && beat.steps.length
        ? beat.steps.slice(0, 3).map((s, idx) => ({
            icon: idx === 0 ? 'dollar' : idx === 1 ? 'lock' : 'clock',
            title: s.title,
            subtitle: s.detail,
            badge: s.step || 'PAID',
          }))
        : [
            { icon: 'dollar', title: beat.headline || 'Qimmat obuna', subtitle: beat.subline || 'Har oy to‘lov va cheklovlar', badge: 'PAID PLAN' },
            { icon: 'lock', title: 'Yopiq limitlar', subtitle: 'Asosiy funksiyalar pullik', badge: 'CHEKLANGAN' },
            { icon: 'clock', title: 'Vaqt yo‘qotish', subtitle: 'Murakkab sozlash jarayoni', badge: 'QIMMAT' },
          ];

  while (items.length < 3) {
    items.push({
      icon: 'lock',
      title: `Cheklov #${items.length + 1}`,
      subtitle: beat.subline || 'Qo‘shimcha xarajat talab etiladi',
      badge: 'PAID PLAN',
    });
  }

  const angles = [-7, 0, 7];
  const delays = [0.08, 0.2, 0.32];
  const cardW = isVert ? W * 0.275 : Math.min(stage.w * 0.33, 215 * vScale);
  const cardH = isVert
    ? Math.min(stage.h * 0.54, cardW * 1.32)
    : Math.min(stage.h * 0.68, cardW * 1.28);
  const offsetX = isVert ? W * 0.305 : cardW * 0.96;
  const xOffsets = [-offsetX, 0, offsetX];
  const yOffsets = [14 * vScale, -12 * vScale, 14 * vScale];
  const baseCx = stage.x + stage.w / 2;
  const baseCy = stage.y + stage.h / 2;
  const drawOrder = [0, 2, 1];

  for (const i of drawOrder) {
    const item = items[i];
    const t = clamp((beatProg - delays[i]) / 0.28, 0, 1);
    const e = easeOutBack(t);
    if (t <= 0) continue;

    const cx = baseCx + xOffsets[i] * e;
    const cy = baseCy + yOffsets[i] + (1 - e) * 44 * vScale;
    const rot = ((angles[i] * Math.PI) / 180) * e;

    ctx.save();
    ctx.globalAlpha = clamp(t * 2, 0, 1);
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(0.84 + 0.16 * e, 0.84 + 0.16 * e);

    const x = -cardW / 2;
    const y = -cardH / 2;
    const pad = Math.round(14 * vScale);
    const pillColor = theme.danger;

    drawGlassCard(
      ctx,
      theme,
      x,
      y,
      cardW,
      cardH,
      16 * vScale,
      hexToRgba(pillColor, i === 1 ? 0.56 : 0.38)
    );

    // Top row: Icon box on left + Red badge pill on right
    const iconBox = Math.round(38 * vScale);
    const ibx = x + pad;
    const iby = y + pad;
    rr(ctx, ibx, iby, iconBox, iconBox, 11 * vScale);
    ctx.fillStyle = hexToRgba(pillColor, 0.16);
    ctx.fill();
    drawVectorIcon(
      ctx,
      normalizeIconName(item.icon, i),
      ibx + iconBox / 2,
      iby + iconBox / 2,
      iconBox * 0.58,
      pillColor
    );

    const badgeTxt = (item.badge || 'PAID PLAN').toUpperCase();
    ctx.font = `700 ${Math.round(9.5 * vScale)}px ${theme.fontMono}`;
    const maxBadgeW = Math.max(40 * vScale, cardW - pad * 2 - iconBox - 8 * vScale);
    const bw = Math.min(maxBadgeW, ctx.measureText(badgeTxt).width + 16 * vScale);
    const bh = Math.round(22 * vScale);
    const bx = x + cardW - pad - bw;
    const by = iby + (iconBox - bh) / 2;
    rr(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = hexToRgba(pillColor, 0.18);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pillColor, 0.48);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = pillColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, badgeTxt, bw - 10 * vScale), bx + bw / 2, by + bh / 2);

    // Title & subtitle stacked cleanly below top row
    const innerW = cardW - pad * 2;
    const titleY = iby + iconBox + 14 * vScale;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.round(15.5 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = theme.ink;
    const titleLines = wrapLines(ctx, item.title, innerW, 2);
    const titleLineH = 19.5 * vScale;
    titleLines.forEach((ln, li) => {
      ctx.fillText(ln, x + pad, titleY + li * titleLineH);
    });

    const subY = titleY + titleLines.length * titleLineH + 8 * vScale;
    ctx.font = `500 ${Math.round(12 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = theme.muted;
    const subLines = wrapLines(ctx, item.subtitle, innerW, 3);
    subLines.forEach((ln, li) => {
      ctx.fillText(ln, x + pad, subY + li * 16 * vScale);
    });

    ctx.restore();
  }
}

// ── Widget 2: bento_stack_grid ────────────────────────────────────────────────

function renderBentoStackGrid(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  isVert: boolean,
  vScale: number,
  beatProg: number
): void {
  let cards: StudioBentoCardItem[] = [];
  if (beat.bentoCards && beat.bentoCards.length) {
    cards = beat.bentoCards.slice(0, 6);
  } else if (beat.steps && beat.steps.length) {
    cards = beat.steps.slice(0, 6).map((s, i) => ({
      icon: undefined,
      title: s.title,
      subtitle: s.detail,
      badge: s.step || `0${i + 1}`,
    }));
  } else if (beat.metrics && beat.metrics.length) {
    cards = beat.metrics.slice(0, 6).map((m) => ({
      icon: 'chart',
      title: `${m.value} ${m.label}`,
      subtitle: m.note,
      badge: 'LIVE',
    }));
  } else {
    cards = [
      { icon: 'globe', title: 'Global CDN', subtitle: 'Tezkor tarmoq', badge: 'FREE' },
      { icon: 'server', title: 'Cloud API', subtitle: 'Cheksiz so‘rovlar', badge: 'FREE' },
      { icon: 'db', title: 'Vector DB', subtitle: 'Aqlli xotira', badge: 'FREE' },
      { icon: 'code', title: 'SDK & CLI', subtitle: '1 daqiqada ulash', badge: 'OPEN' },
    ];
  }

  const cols = isVert ? 2 : cards.length <= 4 ? 2 : 3;
  const rows = Math.ceil(cards.length / cols);
  const gap = 14 * vScale;
  const cellW = (stage.w - gap * (cols - 1)) / cols;
  const maxCellH = isVert ? 158 * vScale : 148 * vScale;
  const cellH = Math.min(maxCellH, (stage.h - gap * (rows - 1)) / rows);
  const totalH = rows * cellH + (rows - 1) * gap;
  const offsetY = stage.y + Math.max(0, (stage.h - totalH) / 2);

  // Track which tile is currently revealing for active accent border glow
  let activeGlowIdx = -1;
  cards.forEach((_, i) => {
    if (beatProg >= i * 0.13) activeGlowIdx = i;
  });

  cards.forEach((card, i) => {
    const startT = i * 0.13;
    const t = clamp((beatProg - startT) / 0.22, 0, 1);
    if (t <= 0) return;
    const e = easeOutBack(t);

    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = stage.x + col * (cellW + gap);
    const y = offsetY + row * (cellH + gap);

    const isFocused = i === activeGlowIdx;

    ctx.save();
    ctx.globalAlpha = clamp(t * 2.2, 0, 1);
    ctx.translate(x + cellW / 2, y + cellH / 2);
    ctx.scale(0.86 + 0.14 * e, 0.86 + 0.14 * e);
    ctx.translate(-(x + cellW / 2), -(y + cellH / 2));

    if (isFocused) {
      ctx.save();
      ctx.shadowColor = hexToRgba(theme.accent, 0.55);
      ctx.shadowBlur = 24 * vScale;
      rr(ctx, x, y, cellW, cellH, 16 * vScale);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2 * vScale;
      ctx.stroke();
      ctx.restore();
    }

    drawGlassCard(
      ctx,
      theme,
      x,
      y,
      cellW,
      cellH,
      16 * vScale,
      isFocused ? theme.accent : theme.border
    );

    const pad = 14 * vScale;
    const iconBox = 36 * vScale;
    rr(ctx, x + pad, y + pad, iconBox, iconBox, 10 * vScale);
    ctx.fillStyle = hexToRgba(theme.accent, isFocused ? 0.24 : 0.14);
    ctx.fill();
    drawVectorIcon(
      ctx,
      normalizeIconName(card.icon, i),
      x + pad + iconBox / 2,
      y + pad + iconBox / 2,
      iconBox * 0.62,
      theme.accent
    );

    // Pill badge top-right
    if (card.badge) {
      const bTxt = card.badge.toUpperCase();
      ctx.font = `700 ${Math.round(10.5 * vScale)}px ${theme.fontMono}`;
      const bw = Math.min(cellW * 0.48, ctx.measureText(bTxt).width + 14 * vScale);
      const bh = 22 * vScale;
      const bx = x + cellW - pad - bw;
      const by = y + pad + (iconBox - bh) / 2;
      rr(ctx, bx, by, bw, bh, bh / 2);
      ctx.fillStyle = hexToRgba(
        card.bad ? theme.danger : theme.accent,
        0.16
      );
      ctx.fill();
      ctx.fillStyle = card.bad ? theme.danger : theme.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, bTxt, bw - 8 * vScale), bx + bw / 2, by + bh / 2);
    }

    // Title & subtitle
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleY = y + pad + iconBox + 12 * vScale;
    ctx.font = `700 ${Math.round(16 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = theme.ink;
    ctx.fillText(fitText(ctx, card.title, cellW - pad * 2), x + pad, titleY);

    ctx.font = `500 ${Math.round(12.5 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = theme.muted;
    const subLines = wrapLines(ctx, card.subtitle, cellW - pad * 2, 2);
    subLines.forEach((ln, li) => {
      ctx.fillText(ln, x + pad, titleY + 24 * vScale + li * 16 * vScale);
    });

    ctx.restore();
  });
}

// ── Widget 3: strikethrough_compare ───────────────────────────────────────────

function renderStrikethroughCompare(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number
): void {
  interface CompareRow {
    text: string;
    bad: boolean;
    badge?: string;
  }

  const rows: CompareRow[] = [];
  if (beat.bentoCards && beat.bentoCards.length >= 2) {
    beat.bentoCards.slice(0, 3).forEach((c, idx) => {
      rows.push({
        text: c.title + (c.subtitle ? ` — ${c.subtitle}` : ''),
        bad: c.bad ?? idx === 0,
        badge: c.badge,
      });
    });
  } else if (beat.comparison) {
    const badLabel =
      beat.comparison.leftPoints?.[0] || beat.comparison.leftTitle || 'Eski usul';
    rows.push({ text: badLabel, bad: true, badge: 'ESKI' });
    const rights = beat.comparison.rightPoints?.length
      ? beat.comparison.rightPoints.slice(0, 2)
      : [beat.comparison.rightTitle || 'Yangi yechim'];
    rights.forEach((r) => rows.push({ text: r, bad: false, badge: 'PRO' }));
  } else {
    rows.push({ text: beat.subline || 'Qo‘lda sekin va qimmat jarayon', bad: true });
    rows.push({ text: beat.headlineAccent || 'Avtomatik, tez va bepul tizim', bad: false });
  }

  const cardW = Math.min(stage.w, 620 * vScale);
  const rowH = Math.min(92 * vScale, (stage.h - 48 * vScale) / rows.length);
  const gap = 14 * vScale;
  const pad = 22 * vScale;
  const cardH = rows.length * rowH + (rows.length - 1) * gap + pad * 2;
  const cx = stage.x + (stage.w - cardW) / 2;
  const cy = stage.y + (stage.h - cardH) / 2;

  const cardEnter = easeOutExpo(beatProg / 0.2);
  ctx.save();
  ctx.globalAlpha = cardEnter;
  ctx.translate(0, (1 - cardEnter) * 20 * vScale);

  drawGlassCard(ctx, theme, cx, cy, cardW, cardH, 20 * vScale);

  const strikeProg = clamp((beatProg - 0.15) / 0.27, 0, 1);

  rows.forEach((row, i) => {
    const ry = cy + pad + i * (rowH + gap);
    const rx = cx + pad;
    const rw = cardW - pad * 2;

    if (row.bad) {
      const fadeAlpha = 1 - 0.48 * easeOutCubic(strikeProg);
      ctx.save();
      rr(ctx, rx, ry, rw, rowH, 14 * vScale);
      ctx.fillStyle = hexToRgba(theme.danger, 0.08);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(theme.danger, 0.26);
      ctx.lineWidth = 1;
      ctx.stroke();

      // Red X circle badge
      const badgeR = 16 * vScale;
      const bx = rx + 26 * vScale;
      const by = ry + rowH / 2;
      ctx.beginPath();
      ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(theme.danger, 0.2);
      ctx.fill();
      ctx.strokeStyle = theme.danger;
      ctx.lineWidth = 2.2 * vScale;
      ctx.beginPath();
      ctx.moveTo(bx - 5.5 * vScale, by - 5.5 * vScale);
      ctx.lineTo(bx + 5.5 * vScale, by + 5.5 * vScale);
      ctx.moveTo(bx + 5.5 * vScale, by - 5.5 * vScale);
      ctx.lineTo(bx - 5.5 * vScale, by + 5.5 * vScale);
      ctx.stroke();

      // Row text
      const textX = bx + badgeR + 14 * vScale;
      ctx.globalAlpha *= fadeAlpha;
      ctx.font = `600 ${Math.round(17 * vScale)}px ${theme.fontDisplay}`;
      ctx.fillStyle = theme.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const fitted = fitText(ctx, row.text, rw - (textX - rx) - 18 * vScale);
      const textW = ctx.measureText(fitted).width;
      ctx.fillText(fitted, textX, by);

      // Animated crimson strikethrough line
      if (strikeProg > 0) {
        ctx.globalAlpha = cardEnter;
        ctx.strokeStyle = theme.danger;
        ctx.lineWidth = Math.max(2.5, 3 * vScale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(textX - 4 * vScale, by);
        ctx.lineTo(
          textX + (textW + 6 * vScale) * easeOutExpo(strikeProg),
          by
        );
        ctx.stroke();
      }
      ctx.restore();
    } else {
      const goodIdx = Math.max(0, i - 1);
      const goodStart = 0.45 + goodIdx * 0.14;
      const gt = clamp((beatProg - goodStart) / 0.22, 0, 1);
      const ge = easeOutBack(gt);
      if (gt <= 0) return;

      ctx.save();
      ctx.globalAlpha *= clamp(gt * 2.2, 0, 1);
      ctx.translate(rx + rw / 2, ry + rowH / 2);
      ctx.scale(0.92 + 0.08 * ge, 0.92 + 0.08 * ge);
      ctx.translate(-(rx + rw / 2), -(ry + rowH / 2));

      rr(ctx, rx, ry, rw, rowH, 14 * vScale);
      ctx.fillStyle = hexToRgba(theme.accent, theme.isLight ? 0.1 : 0.16);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(theme.accent, 0.55);
      ctx.lineWidth = 1.6 * vScale;
      ctx.stroke();

      // Glowing Check circle badge
      const badgeR = 16 * vScale;
      const bx = rx + 26 * vScale;
      const by = ry + rowH / 2;
      ctx.save();
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 12 * vScale;
      ctx.beginPath();
      ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = theme.accent;
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4 * vScale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - 6 * vScale, by + 0.5 * vScale);
      ctx.lineTo(bx - 1.5 * vScale, by + 5 * vScale);
      ctx.lineTo(bx + 6.5 * vScale, by - 4.5 * vScale);
      ctx.stroke();

      const textX = bx + badgeR + 14 * vScale;
      ctx.font = `700 ${Math.round(18 * vScale)}px ${theme.fontDisplay}`;
      ctx.fillStyle = theme.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        fitText(ctx, row.text, rw - (textX - rx) - 18 * vScale),
        textX,
        by
      );
      ctx.restore();
    }
  });

  ctx.restore();
}

// ── Widget 4: website_showcase ────────────────────────────────────────────────

function renderWebsiteShowcase(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  project: StudioProject,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number,
  siteImg?: HTMLImageElement,
  beatImg?: HTMLImageElement,
  logoImg?: HTMLImageElement
): void {
  const enter = easeOutBack(clamp(beatProg / 0.28, 0, 1));
  const badgeSize = 48 * vScale;
  const topOffset = 22 * vScale;
  const winW = stage.w;
  const winH = stage.h - topOffset;
  const wx = stage.x;
  const wy = stage.y + topOffset;

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.16, 0, 1);
  ctx.translate(wx + winW / 2, wy + winH / 2);
  ctx.scale(0.9 + 0.1 * enter, 0.9 + 0.1 * enter);
  ctx.translate(-(wx + winW / 2), -(wy + winH / 2));

  drawGlassCard(ctx, theme, wx, wy, winW, winH, 18 * vScale);

  // macOS top bar
  const barH = 40 * vScale;
  ctx.save();
  rr(ctx, wx, wy, winW, barH, 18 * vScale);
  ctx.fillStyle = theme.isLight ? '#e8ecf2' : 'rgba(15, 23, 42, 0.92)';
  ctx.fill();
  ctx.fillRect(wx, wy + barH / 2, winW, barH / 2);
  ctx.restore();

  // Traffic lights
  const dots = ['#ef4444', '#f59e0b', '#10b981'];
  dots.forEach((c, i) => {
    ctx.beginPath();
    ctx.arc(wx + 18 * vScale + i * 16 * vScale, wy + barH / 2, 4.8 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  });

  // URL pill bar
  const urlText = (beat.ctaUrl || beat.siteUrl || project.watermarkText || 'ai.iportal.uz').replace(/^https?:\/\//, '');
  const urlW = Math.min(winW * 0.56, 300 * vScale);
  const urlH = 24 * vScale;
  const urlX = wx + (winW - urlW) / 2;
  const urlY = wy + (barH - urlH) / 2;
  rr(ctx, urlX, urlY, urlW, urlH, 7 * vScale);
  ctx.fillStyle = theme.isLight ? '#ffffff' : 'rgba(2, 6, 23, 0.72)';
  ctx.fill();
  ctx.font = `500 ${Math.round(11.5 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, urlText, urlW - 18 * vScale), urlX + urlW / 2, urlY + urlH / 2);

  // Viewport area
  const vpX = wx + 2 * vScale;
  const vpY = wy + barH;
  const vpW = winW - 4 * vScale;
  const vpH = winH - barH - 2 * vScale;

  const media = isReadyImg(siteImg) ? siteImg : isReadyImg(beatImg) ? beatImg : undefined;
  ctx.save();
  rr(ctx, vpX, vpY, vpW, vpH, 14 * vScale);
  ctx.clip();

  if (media) {
    const scrollP = easeInOutCubic(clamp((beatProg - 0.15) / 0.75, 0, 1));
    const panY = -scrollP * 75 * vScale;
    drawMediaCover(ctx, media, vpX, vpY, vpW, vpH, 1.04, 0, panY);
  } else {
    // Crisp GitHub / App Directory file tree
    ctx.fillStyle = theme.isLight ? '#f8fafc' : '#080d1a';
    ctx.fillRect(vpX, vpY, vpW, vpH);

    const treeItems =
      beat.steps && beat.steps.length
        ? beat.steps.slice(0, 5).map((s, i) => ({
            name: s.title,
            meta: s.detail,
            tag: s.step || `0${i + 1}`,
          }))
        : beat.bentoCards && beat.bentoCards.length
          ? beat.bentoCards.slice(0, 5).map((c) => ({
              name: c.title,
              meta: c.subtitle,
              tag: c.badge || 'DIR',
            }))
          : [
              { name: 'src/app/studio', meta: 'AI video generator & renderer', tag: 'CORE' },
              { name: 'src/lib/render', meta: '60fps Canvas & WebCodecs', tag: 'FAST' },
              { name: 'src/components/ui', meta: 'Interactive motion blocks', tag: 'UI' },
              { name: 'README.md', meta: 'Quickstart & API documentation', tag: 'DOCS' },
            ];

    const rowH = Math.min(54 * vScale, (vpH - 28 * vScale) / treeItems.length);
    const activeRow = Math.min(
      treeItems.length - 1,
      Math.floor(clamp((beatProg - 0.18) / 0.65, 0, 0.999) * treeItems.length)
    );

    treeItems.forEach((item, i) => {
      const ry = vpY + 16 * vScale + i * rowH;
      const isHover = i === activeRow;
      if (isHover) {
        rr(ctx, vpX + 12 * vScale, ry + 2 * vScale, vpW - 24 * vScale, rowH - 4 * vScale, 10 * vScale);
        ctx.fillStyle = hexToRgba(theme.accent, 0.14);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(theme.accent, 0.45);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      drawVectorIcon(
        ctx,
        i === treeItems.length - 1 ? 'code' : 'layers',
        vpX + 34 * vScale,
        ry + rowH / 2,
        18 * vScale,
        isHover ? theme.accent : theme.muted
      );
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.round(14 * vScale)}px ${theme.fontMono}`;
      ctx.fillStyle = isHover ? theme.ink : theme.muted;
      ctx.fillText(fitText(ctx, item.name, vpW * 0.48), vpX + 54 * vScale, ry + rowH / 2);

      ctx.textAlign = 'right';
      ctx.font = `500 ${Math.round(12 * vScale)}px ${theme.fontBody}`;
      ctx.fillStyle = isHover ? theme.accent : theme.dimText;
      ctx.fillText(fitText(ctx, item.meta, vpW * 0.36), vpX + vpW - 24 * vScale, ry + rowH / 2);
    });

    // Pointer cursor hovering active row
    const curRowY = vpY + 16 * vScale + activeRow * rowH + rowH * 0.6;
    drawMouseCursor(ctx, vpX + vpW * 0.62, curRowY, vScale, 0, theme.accent);
  }
  ctx.restore();

  // Floating brand squircle badge at top-left of browser
  const bx = wx + 18 * vScale;
  const by = wy - badgeSize * 0.48;
  ctx.save();
  ctx.shadowColor = hexToRgba(theme.accent, 0.45);
  ctx.shadowBlur = 16 * vScale;
  rr(ctx, bx, by, badgeSize, badgeSize, 14 * vScale);
  ctx.fillStyle = theme.isLight ? '#ffffff' : theme.accent;
  ctx.fill();
  ctx.strokeStyle = theme.isLight ? theme.border : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  if (isReadyImg(logoImg)) {
    ctx.save();
    rr(ctx, bx + 4 * vScale, by + 4 * vScale, badgeSize - 8 * vScale, badgeSize - 8 * vScale, 10 * vScale);
    ctx.clip();
    drawMediaCover(ctx, logoImg, bx + 4 * vScale, by + 4 * vScale, badgeSize - 8 * vScale, badgeSize - 8 * vScale);
    ctx.restore();
  } else {
    drawVectorIcon(
      ctx,
      'globe',
      bx + badgeSize / 2,
      by + badgeSize / 2,
      badgeSize * 0.56,
      theme.isLight ? theme.accent : '#ffffff'
    );
  }

  ctx.restore();
}

// ── Widget 5: terminal_typing ─────────────────────────────────────────────────

function renderTerminalTyping(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  tSec: number,
  beatProg: number
): void {
  const lines =
    beat.terminalLines && beat.terminalLines.length
      ? beat.terminalLines
      : [
          `$ npx create-ai-app ${beat.ctaKeyword?.toLowerCase() || 'studio'} --fast`,
          '→ Resolving modules & weights...',
          '✓ Ready in 1.2s — 0 errors',
        ];

  const winW = Math.min(stage.w, 640 * vScale);
  const winH = Math.min(stage.h, 360 * vScale);
  const wx = stage.x + (stage.w - winW) / 2;
  const wy = stage.y + (stage.h - winH) / 2;
  const enter = easeOutBack(clamp(beatProg / 0.22, 0, 1));

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.12, 0, 1);
  ctx.translate(wx + winW / 2, wy + winH / 2);
  ctx.scale(0.92 + 0.08 * enter, 0.92 + 0.08 * enter);
  ctx.translate(-(wx + winW / 2), -(wy + winH / 2));

  // Terminal dark obsidian glass regardless of page polarity for crisp console contrast
  drawGlassCard(ctx, theme, wx, wy, winW, winH, 16 * vScale, theme.border, '#090d16');

  const barH = 38 * vScale;
  rr(ctx, wx, wy, winW, barH, 16 * vScale);
  ctx.fillStyle = '#111827';
  ctx.fill();
  ctx.fillRect(wx, wy + barH / 2, winW, barH / 2);

  ['#ef4444', '#f59e0b', '#10b981'].forEach((c, i) => {
    ctx.beginPath();
    ctx.arc(wx + 18 * vScale + i * 16 * vScale, wy + barH / 2, 4.6 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  });

  ctx.font = `600 ${Math.round(12 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('terminal — zsh', wx + winW / 2, wy + barH / 2);

  // Typing calculation
  const cmdLine = lines[0] || '$ run';
  const outLines = lines.slice(1, 6);
  const typeProg = clamp((beatProg - 0.1) / 0.42, 0, 1);
  const typedCount = Math.floor(typeProg * cmdLine.length);
  const visibleCmd = cmdLine.slice(0, typedCount);

  const fontSize = Math.round(15.5 * vScale);
  ctx.font = `600 ${fontSize}px ${theme.fontMono}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const padX = 22 * vScale;
  let curY = wy + barH + 24 * vScale;
  const maxTextW = winW - padX * 2;

  // Render typed command with syntax colors ($ emerald, flags sky blue)
  const parts = visibleCmd.split(' ');
  let curX = wx + padX;
  parts.forEach((p, pi) => {
    const token = pi < parts.length - 1 ? `${p} ` : p;
    if (p === '$' || p === '>') ctx.fillStyle = '#10b981';
    else if (p.startsWith('-') || p.startsWith('http')) ctx.fillStyle = '#38bdf8';
    else ctx.fillStyle = '#f8fafc';
    const w = ctx.measureText(token).width;
    if (curX + w > wx + padX + maxTextW) {
      curX = wx + padX + 18 * vScale;
      curY += fontSize * 1.45;
    }
    ctx.fillText(token, curX, curY);
    curX += w;
  });

  // Blinking cursor
  const blink = Math.floor(tSec * 2.4) % 2 === 0;
  if (typeProg < 1 || outLines.length === 0) {
    if (blink) {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(curX + 3 * vScale, curY + 2 * vScale, 9 * vScale, fontSize * 1.05);
    }
  }

  curY += fontSize * 1.85;

  // Output lines fade in after command finishes typing
  outLines.forEach((ln, idx) => {
    const lineStart = 0.52 + idx * 0.1;
    const lt = clamp((beatProg - lineStart) / 0.16, 0, 1);
    if (lt <= 0) return;
    ctx.save();
    ctx.globalAlpha *= easeOutCubic(lt);
    const isOk = ln.trim().startsWith('✓') || ln.toLowerCase().includes('ready') || ln.toLowerCase().includes('done');
    ctx.fillStyle = isOk ? '#10b981' : '#94a3b8';
    ctx.fillText(fitText(ctx, ln, maxTextW), wx + padX, curY);
    ctx.restore();
    curY += fontSize * 1.5;
  });

  if (typeProg >= 1 && outLines.length > 0 && blink) {
    ctx.fillStyle = '#10b981';
    ctx.fillText('$', wx + padX, curY + 4 * vScale);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(wx + padX + 18 * vScale, curY + 6 * vScale, 9 * vScale, fontSize * 1.05);
  }

  ctx.restore();
}

// ── Widget 6: bento_metrics / countdown_hook (Odometer Hero Card) ─────────────

function formatOdometerTarget(raw: string, progress: number): string {
  const match = (raw || '10,000+').match(/^([^\d\-+]*[+\-#]?)([\d,.]+)(.*)$/);
  if (!match) return raw;
  const [, prefix, numStr, suffix] = match;
  const hasComma = numStr.includes(',');
  const target = Number(numStr.replace(/,/g, ''));
  if (!Number.isFinite(target)) return raw;
  const decimals = numStr.split('.')[1]?.length || 0;
  const eased = easeOutExpo(clamp(progress, 0, 1));
  const current = target * (0.85 + 0.15 * eased);
  let numOut = decimals > 0 ? current.toFixed(decimals) : Math.round(current).toString();
  if (hasComma && decimals === 0) {
    numOut = Math.round(current).toLocaleString('en-US');
  }
  return `${prefix}${numOut}${suffix}`;
}

function renderOdometerHeroCard(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number
): void {
  const primaryMetric = beat.countdown
    ? { value: beat.countdown.number, label: beat.countdown.label, note: beat.countdown.unit }
    : beat.metrics?.[0] || { value: '12,400+', label: beat.kicker || 'FOYDALANUVCHILAR', note: 'LIVE' };

  const pills = beat.metrics && beat.metrics.length > 1
    ? beat.metrics.slice(1, 3)
    : [
        { value: '4.9 ★', label: 'Reyting', note: '' },
        { value: '99.9%', label: 'Ishonchlilik', note: '' },
      ];

  const cardW = Math.min(stage.w, 560 * vScale);
  const pillH = 44 * vScale;
  const heroH = Math.min(stage.h - pillH - 28 * vScale, 250 * vScale);
  const totalH = pillH + 18 * vScale + heroH;
  const startX = stage.x + (stage.w - cardW) / 2;
  const startY = stage.y + (stage.h - totalH) / 2;

  const enter = easeOutBack(clamp(beatProg / 0.25, 0, 1));
  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.14, 0, 1);

  // Top metric pill bar
  const pGap = 12 * vScale;
  const pW = (cardW - pGap * (pills.length - 1)) / pills.length;
  pills.forEach((p, idx) => {
    const px = startX + idx * (pW + pGap);
    drawGlassCard(ctx, theme, px, startY, pW, pillH, pillH / 2);
    drawVectorIcon(
      ctx,
      idx === 0 ? 'zap' : 'star',
      px + 22 * vScale,
      startY + pillH / 2,
      18 * vScale,
      idx === 0 ? theme.accent : theme.accentSecondary
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(15 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = theme.ink;
    const valStr = `${p.value} `;
    const valW = ctx.measureText(valStr).width;
    ctx.fillText(valStr, px + 38 * vScale, startY + pillH / 2);
    ctx.font = `500 ${Math.round(13 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(
      fitText(ctx, p.label, pW - 48 * vScale - valW),
      px + 38 * vScale + valW,
      startY + pillH / 2
    );
  });

  // Hero Card below
  const hy = startY + pillH + 18 * vScale;
  ctx.translate(startX + cardW / 2, hy + heroH / 2);
  ctx.scale(0.9 + 0.1 * enter, 0.9 + 0.1 * enter);
  ctx.translate(-(startX + cardW / 2), -(hy + heroH / 2));

  drawGlassCard(ctx, theme, startX, hy, cardW, heroH, 24 * vScale, hexToRgba(theme.accent, 0.42));

  // Glowing star/bolt icon
  const iconCy = hy + heroH * 0.24;
  ctx.save();
  ctx.shadowColor = theme.accent;
  ctx.shadowBlur = 22 * vScale;
  rr(ctx, startX + cardW / 2 - 22 * vScale, iconCy - 22 * vScale, 44 * vScale, 44 * vScale, 12 * vScale);
  ctx.fillStyle = hexToRgba(theme.accent, 0.18);
  ctx.fill();
  ctx.restore();
  drawVectorIcon(ctx, 'star', startX + cardW / 2, iconCy, 26 * vScale, theme.accent);

  // Giant rolling numeric odometer
  const odoProg = clamp((beatProg - 0.1) / 0.62, 0, 1);
  const odoText = formatOdometerTarget(primaryMetric.value, odoProg);
  const odoFontSize = Math.round(
    (odoText.length > 7 ? 56 : 68) * vScale
  );
  ctx.font = `900 ${odoFontSize}px ${theme.fontDisplay}`;
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    fitText(ctx, odoText, cardW - 40 * vScale),
    startX + cardW / 2,
    hy + heroH * 0.56
  );

  // Uppercase tracked label beneath
  const lbl = (primaryMetric.label || '').toUpperCase().split('').join(' ');
  ctx.font = `700 ${Math.round(13 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = theme.accent;
  ctx.fillText(
    fitText(ctx, lbl, cardW - 48 * vScale),
    startX + cardW / 2,
    hy + heroH * 0.82
  );

  ctx.restore();
}

// ── Widget 7: matrix_nodes ────────────────────────────────────────────────────

function renderMatrixNodes(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  isVert: boolean,
  vScale: number,
  beatProg: number
): void {
  const cfg = beat.matrixConfig || {
    total: 24,
    active: 6,
    label: '6 / 24 faol',
    nodePrefix: 'N',
  };
  const cols = isVert ? 6 : 8;
  const total = Math.max(cols, Math.min(32, cfg.total || 24));
  const rows = Math.ceil(total / cols);
  const activeCount = Math.min(total, Math.max(1, cfg.active || 6));

  const boxW = Math.min(stage.w, 600 * vScale);
  const gap = 12 * vScale;
  const nodeSize = Math.min(
    (boxW - 44 * vScale - gap * (cols - 1)) / cols,
    (stage.h - 90 * vScale - gap * (rows - 1)) / rows,
    62 * vScale
  );
  const gridW = cols * nodeSize + (cols - 1) * gap;
  const gridH = rows * nodeSize + (rows - 1) * gap;
  const panelW = gridW + 44 * vScale;
  const panelH = gridH + 84 * vScale;
  const px = stage.x + (stage.w - panelW) / 2;
  const py = stage.y + (stage.h - panelH) / 2;
  const gx = px + 22 * vScale;
  const gy = py + 22 * vScale;

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.16, 0, 1);
  drawGlassCard(ctx, theme, px, py, panelW, panelH, 20 * vScale);

  // Determine evenly spread active node indices
  const activeIndices: number[] = [];
  for (let k = 0; k < activeCount; k++) {
    const idx = Math.floor(((k + 0.5) * total) / activeCount);
    activeIndices.push(idx);
  }

  const revealedActive = Math.floor(
    clamp((beatProg - 0.12) / 0.58, 0, 1) * activeIndices.length + 0.99
  );
  const litSet = new Set(activeIndices.slice(0, revealedActive));

  // Connecting pulse lines between lit nodes
  const litCenters: [number, number][] = [];
  activeIndices.slice(0, revealedActive).forEach((idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    litCenters.push([
      gx + c * (nodeSize + gap) + nodeSize / 2,
      gy + r * (nodeSize + gap) + nodeSize / 2,
    ]);
  });

  if (litCenters.length > 1) {
    ctx.save();
    ctx.strokeStyle = hexToRgba(theme.accent, 0.45);
    ctx.lineWidth = 2 * vScale;
    ctx.beginPath();
    litCenters.forEach(([nx, ny], i) => {
      if (i === 0) ctx.moveTo(nx, ny);
      else ctx.lineTo(nx, ny);
    });
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < total; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const nx = gx + c * (nodeSize + gap);
    const ny = gy + r * (nodeSize + gap);
    const isLit = litSet.has(i);

    ctx.save();
    if (isLit) {
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 16 * vScale;
    }
    rr(ctx, nx, ny, nodeSize, nodeSize, 10 * vScale);
    ctx.fillStyle = isLit
      ? hexToRgba(theme.accent, 0.24)
      : theme.surfaceAlt;
    ctx.fill();
    ctx.strokeStyle = isLit ? theme.accent : theme.border;
    ctx.lineWidth = isLit ? 1.8 * vScale : 1;
    ctx.stroke();
    ctx.restore();

    // Inner core dot
    ctx.beginPath();
    ctx.arc(
      nx + nodeSize / 2,
      ny + nodeSize / 2,
      isLit ? 5.5 * vScale : 3 * vScale,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = isLit ? theme.accent : theme.dimText;
    ctx.fill();
  }

  // Floating bottom pill badge inside panel
  const badgeText = cfg.label || `${activeCount} / ${total} faol`;
  ctx.font = `700 ${Math.round(13 * vScale)}px ${theme.fontMono}`;
  const bw = Math.min(panelW - 40 * vScale, ctx.measureText(badgeText).width + 36 * vScale);
  const bh = 30 * vScale;
  const bx = px + (panelW - bw) / 2;
  const by = gy + gridH + 18 * vScale;
  rr(ctx, bx, by, bw, bh, bh / 2);
  ctx.fillStyle = hexToRgba(theme.accent, 0.16);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(theme.accent, 0.45);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, bx + bw / 2, by + bh / 2);

  ctx.restore();
}

// ── Widget 8: isometric_stack (Editorial Bar Breakdown Infographic) ───────────

function renderIsometricStack(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number
): void {
  const pills =
    beat.steps && beat.steps.length
      ? beat.steps.slice(0, 3).map((s) => ({ title: s.title, value: s.step || s.detail }))
      : beat.metrics && beat.metrics.length
        ? beat.metrics.slice(0, 3).map((m) => ({ title: m.label, value: m.value }))
        : [
            { title: 'Tezkor Xotira', value: '64 GB' },
            { title: 'Model Yadro', value: '72%' },
            { title: 'Zaxira Tizim', value: '28%' },
          ];

  const cardW = Math.min(stage.w, 600 * vScale);
  const cardH = Math.min(stage.h, 310 * vScale);
  const cx = stage.x + (stage.w - cardW) / 2;
  const cy = stage.y + (stage.h - cardH) / 2;

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.16, 0, 1);
  drawGlassCard(ctx, theme, cx, cy, cardW, cardH, 20 * vScale);

  const pad = 24 * vScale;
  const innerW = cardW - pad * 2;

  // Top stacked spec pills
  const pillH = 42 * vScale;
  const pGap = 10 * vScale;
  const pW = (innerW - pGap * (pills.length - 1)) / pills.length;
  pills.forEach((p, i) => {
    const pt = easeOutBack(clamp((beatProg - i * 0.08) / 0.22, 0, 1));
    const px = cx + pad + i * (pW + pGap);
    const py = cy + pad + (1 - pt) * 14 * vScale;
    ctx.save();
    ctx.globalAlpha *= clamp(pt * 2, 0, 1);
    rr(ctx, px, py, pW, pillH, 10 * vScale);
    ctx.fillStyle = theme.surfaceAlt;
    ctx.fill();
    ctx.strokeStyle = i === 0 ? hexToRgba(theme.accent, 0.5) : theme.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(13.5 * vScale)}px ${theme.fontMono}`;
    ctx.fillStyle = i === 0 ? theme.accent : theme.ink;
    ctx.fillText(fitText(ctx, p.value, pW * 0.44), px + 10 * vScale, py + pillH / 2);

    ctx.textAlign = 'right';
    ctx.font = `500 ${Math.round(12 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(fitText(ctx, p.title, pW * 0.5), px + pW - 10 * vScale, py + pillH / 2);
    ctx.restore();
  });

  // 16-segment capacity ruler bar
  const segCount = 16;
  const segGap = 6 * vScale;
  const segW = (innerW - segGap * (segCount - 1)) / segCount;
  const segH = 74 * vScale;
  const segY = cy + pad + pillH + 34 * vScale;
  const fillProg = easeOutExpo(clamp((beatProg - 0.18) / 0.56, 0, 1));
  const activeSegs = Math.round(12 * fillProg);

  for (let i = 0; i < segCount; i++) {
    const sx = cx + pad + i * (segW + segGap);
    let fill = theme.surfaceAlt;
    if (i < activeSegs) {
      fill = i < 8 ? theme.accent : theme.accentSecondary;
    }
    rr(ctx, sx, segY, segW, segH, 5 * vScale);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  // Ruler scale ticks beneath
  const tickY = segY + segH + 14 * vScale;
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx + pad, tickY);
  ctx.lineTo(cx + pad + innerW, tickY);
  ctx.stroke();

  const ticks = ['0%', '25%', '50%', '75%', '100%'];
  ctx.font = `600 ${Math.round(11.5 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = theme.muted;
  ctx.textBaseline = 'top';
  ticks.forEach((tk, ti) => {
    const tx = cx + pad + (ti / (ticks.length - 1)) * innerW;
    ctx.beginPath();
    ctx.moveTo(tx, tickY - 4 * vScale);
    ctx.lineTo(tx, tickY + 4 * vScale);
    ctx.stroke();
    ctx.textAlign = ti === 0 ? 'left' : ti === ticks.length - 1 ? 'right' : 'center';
    ctx.fillText(tk, tx, tickY + 8 * vScale);
  });

  ctx.restore();
}

// ── Widget 9: brand_logo_outro / hero_3d_title ────────────────────────────────

function renderBrandIdentityReveal(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  project: StudioProject,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number,
  logoImg?: HTMLImageElement
): void {
  const cx = stage.x + stage.w / 2;
  const cy = stage.y + stage.h / 2;
  const e = easeOutBack(clamp(beatProg / 0.34, 0, 1));

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.16, 0, 1);

  // Kicker
  ctx.font = `600 ${Math.round(15 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    fitText(ctx, beat.kicker || 'Uning nomi', stage.w * 0.8),
    cx,
    cy - 135 * vScale
  );

  // Giant glowing rounded-square monogram / logo
  const boxS = 112 * vScale;
  const bx = cx - boxS / 2;
  const by = cy - 102 * vScale;
  ctx.save();
  ctx.translate(cx, by + boxS / 2);
  ctx.scale(0.8 + 0.2 * e, 0.8 + 0.2 * e);
  ctx.translate(-cx, -(by + boxS / 2));

  // Outer halo
  ctx.save();
  ctx.shadowColor = theme.accent;
  ctx.shadowBlur = 34 * vScale;
  rr(ctx, bx - 6 * vScale, by - 6 * vScale, boxS + 12 * vScale, boxS + 12 * vScale, 30 * vScale);
  ctx.strokeStyle = hexToRgba(theme.accent, 0.45);
  ctx.lineWidth = 2 * vScale;
  ctx.stroke();
  ctx.restore();

  // Gradient squircle
  const grad = ctx.createLinearGradient(bx, by, bx + boxS, by + boxS);
  grad.addColorStop(0, theme.accent);
  grad.addColorStop(1, theme.accentSecondary);
  rr(ctx, bx, by, boxS, boxS, 26 * vScale);
  ctx.fillStyle = grad;
  ctx.fill();

  if (isReadyImg(logoImg)) {
    ctx.save();
    rr(ctx, bx + 6 * vScale, by + 6 * vScale, boxS - 12 * vScale, boxS - 12 * vScale, 20 * vScale);
    ctx.clip();
    drawMediaCover(ctx, logoImg, bx + 6 * vScale, by + 6 * vScale, boxS - 12 * vScale, boxS - 12 * vScale);
    ctx.restore();
  } else {
    const initial = (project.watermarkText || beat.headline || project.title || 'i')
      .trim()
      .charAt(0)
      .toUpperCase();
    ctx.font = `900 ${Math.round(54 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(initial, cx, by + boxS / 2 + 2 * vScale);
  }
  ctx.restore();

  // Bold two-tone name
  const name1 = (beat.headline || project.title || 'iPortal').trim();
  const name2 = (beat.headlineAccent || '').trim();
  const titleSize = Math.round(34 * vScale);
  ctx.font = `900 ${titleSize}px ${theme.fontDisplay}`;
  if (name2) {
    const w1 = ctx.measureText(`${name1} `).width;
    const w2 = ctx.measureText(name2).width;
    const tot = Math.min(stage.w * 0.92, w1 + w2);
    const sx = cx - tot / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.ink;
    ctx.fillText(fitText(ctx, name1, tot * 0.6), sx, cy + 44 * vScale);
    ctx.fillStyle = theme.accent;
    ctx.fillText(fitText(ctx, name2, tot * 0.45), sx + Math.min(w1, tot * 0.6), cy + 44 * vScale);
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.ink;
    ctx.fillText(fitText(ctx, name1, stage.w * 0.9), cx, cy + 44 * vScale);
  }

  // URL / handle pill badge
  const url = (beat.ctaUrl || beat.subline || project.watermarkText || 'ai.iportal.uz').trim();
  ctx.font = `700 ${Math.round(15 * vScale)}px ${theme.fontMono}`;
  const pw = Math.min(stage.w * 0.84, ctx.measureText(url).width + 44 * vScale);
  const ph = 38 * vScale;
  const px = cx - pw / 2;
  const py = cy + 84 * vScale;
  rr(ctx, px, py, pw, ph, ph / 2);
  ctx.fillStyle = hexToRgba(theme.accent, 0.16);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(theme.accent, 0.5);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accent;
  ctx.fillText(fitText(ctx, url, pw - 22 * vScale), cx, py + ph / 2);

  ctx.restore();
}

// ── Widget 10: social_cta_card ────────────────────────────────────────────────

function renderSocialCtaCard(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  project: StudioProject,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number,
  logoImg?: HTMLImageElement
): void {
  const cardW = Math.min(stage.w * 0.94, 460 * vScale);
  const postH = 266 * vScale;
  const dmH = 54 * vScale;
  const cx = stage.x + (stage.w - cardW) / 2;
  const cy = stage.y + (stage.h - (postH + dmH + 16 * vScale)) / 2;
  const enter = easeOutBack(clamp(beatProg / 0.22, 0, 1));

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.12, 0, 1);
  ctx.translate(cx + cardW / 2, cy + postH / 2);
  ctx.scale(0.92 + 0.08 * enter, 0.92 + 0.08 * enter);
  ctx.translate(-(cx + cardW / 2), -(cy + postH / 2));

  drawGlassCard(ctx, theme, cx, cy, cardW, postH, 20 * vScale);

  // Header
  const headH = 54 * vScale;
  const brand = (project.watermarkText || 'iPortal AI').trim();
  const avR = 16 * vScale;
  const avX = cx + 28 * vScale;
  const avY = cy + headH / 2;
  ctx.beginPath();
  ctx.arc(avX, avY, avR, 0, Math.PI * 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  if (isReadyImg(logoImg)) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.clip();
    drawMediaCover(ctx, logoImg, avX - avR, avY - avR, avR * 2, avR * 2);
    ctx.restore();
  } else {
    ctx.font = `800 ${Math.round(14 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(brand.charAt(0).toUpperCase(), avX, avY);
  }

  ctx.textAlign = 'left';
  ctx.font = `700 ${Math.round(14.5 * vScale)}px ${theme.fontDisplay}`;
  ctx.fillStyle = theme.ink;
  ctx.fillText(fitText(ctx, brand, cardW * 0.42), avX + avR + 10 * vScale, avY);

  // Follow -> Following pill
  const isFollowed = beatProg >= 0.24;
  const fW = 98 * vScale;
  const fH = 28 * vScale;
  const fX = cx + cardW - fW - 16 * vScale;
  const fY = avY - fH / 2;
  rr(ctx, fX, fY, fW, fH, fH / 2);
  ctx.fillStyle = isFollowed ? hexToRgba(theme.success, 0.2) : theme.accent;
  ctx.fill();
  if (isFollowed) {
    ctx.strokeStyle = theme.success;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(12 * vScale)}px ${theme.fontDisplay}`;
  ctx.fillStyle = isFollowed ? theme.success : '#ffffff';
  ctx.fillText(isFollowed ? 'Following ✓' : 'Follow', fX + fW / 2, avY);

  // Post preview banner
  const banX = cx + 16 * vScale;
  const banY = cy + headH;
  const banW = cardW - 32 * vScale;
  const banH = 104 * vScale;
  const banGrad = ctx.createLinearGradient(banX, banY, banX + banW, banY + banH);
  banGrad.addColorStop(0, hexToRgba(theme.accent, 0.25));
  banGrad.addColorStop(1, hexToRgba(theme.accentSecondary, 0.14));
  rr(ctx, banX, banY, banW, banH, 14 * vScale);
  ctx.fillStyle = banGrad;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(theme.accent, 0.35);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(19 * vScale)}px ${theme.fontDisplay}`;
  ctx.fillStyle = theme.ink;
  ctx.fillText(
    fitText(ctx, project.title || beat.headline, banW - 28 * vScale),
    banX + banW / 2,
    banY + banH * 0.42
  );
  ctx.font = `500 ${Math.round(13 * vScale)}px ${theme.fontBody}`;
  ctx.fillStyle = theme.muted;
  ctx.fillText(
    fitText(ctx, beat.subline || 'Tayyor qo‘llanma & havola', banW - 28 * vScale),
    banX + banW / 2,
    banY + banH * 0.7
  );

  // Action bar (heart, comment, Save bookmark)
  const actY = banY + banH + 22 * vScale;
  const isSaved = beatProg >= 0.48;
  ctx.font = `700 ${Math.round(16 * vScale)}px ${theme.fontDisplay}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.danger;
  ctx.fillText('♥', banX + 6 * vScale, actY);
  ctx.fillStyle = theme.muted;
  ctx.fillText('💬', banX + 34 * vScale, actY);

  // Save bookmark icon on right
  const saveX = cx + cardW - 26 * vScale;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(saveX - 7 * vScale, actY - 8 * vScale);
  ctx.lineTo(saveX + 7 * vScale, actY - 8 * vScale);
  ctx.lineTo(saveX + 7 * vScale, actY + 9 * vScale);
  ctx.lineTo(saveX, actY + 3 * vScale);
  ctx.lineTo(saveX - 7 * vScale, actY + 9 * vScale);
  ctx.closePath();
  if (isSaved) {
    ctx.fillStyle = theme.accent;
    ctx.fill();
  } else {
    ctx.strokeStyle = theme.muted;
    ctx.lineWidth = 1.8 * vScale;
    ctx.stroke();
  }
  ctx.restore();

  // Comment input box + typing keyword + Send button
  const inpY = actY + 22 * vScale;
  const inpH = 38 * vScale;
  const sendW = 66 * vScale;
  const inpW = banW - sendW - 8 * vScale;
  rr(ctx, banX, inpY, inpW, inpH, 10 * vScale);
  ctx.fillStyle = theme.surfaceAlt;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const kw = (beat.ctaKeyword || 'FREE').trim();
  const typeP = clamp((beatProg - 0.5) / 0.22, 0, 1);
  const typedKw = kw.slice(0, Math.round(typeP * kw.length));
  ctx.textAlign = 'left';
  ctx.font = `700 ${Math.round(14 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = typedKw ? theme.ink : theme.dimText;
  ctx.fillText(typedKw || 'Izoh yozing...', banX + 12 * vScale, inpY + inpH / 2);

  const sendX = banX + inpW + 8 * vScale;
  rr(ctx, sendX, inpY, sendW, inpH, 10 * vScale);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(12.5 * vScale)}px ${theme.fontDisplay}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Send', sendX + sendW / 2, inpY + inpH / 2);

  // Animated mouse cursor gliding Follow -> Save -> Send with click ripples
  const pFollow: [number, number] = [fX + fW / 2, fY + fH / 2];
  const pSave: [number, number] = [saveX, actY];
  const pSend: [number, number] = [sendX + sendW / 2, inpY + inpH / 2];

  let curX = pFollow[0];
  let curY = pFollow[1];
  let clickPulse = 0;

  if (beatProg < 0.28) {
    const t = easeOutCubic(beatProg / 0.22);
    curX = cx + cardW * 0.2 + (pFollow[0] - (cx + cardW * 0.2)) * t;
    curY = cy + postH * 0.7 + (pFollow[1] - (cy + postH * 0.7)) * t;
    if (beatProg > 0.21) clickPulse = (beatProg - 0.21) / 0.08;
  } else if (beatProg < 0.54) {
    const t = easeInOutCubic((beatProg - 0.28) / 0.2);
    curX = pFollow[0] + (pSave[0] - pFollow[0]) * t;
    curY = pFollow[1] + (pSave[1] - pFollow[1]) * t;
    if (beatProg > 0.46) clickPulse = (beatProg - 0.46) / 0.08;
  } else {
    const t = easeInOutCubic((beatProg - 0.54) / 0.2);
    curX = pSave[0] + (pSend[0] - pSave[0]) * t;
    curY = pSave[1] + (pSend[1] - pSave[1]) * t;
    if (beatProg > 0.72 && beatProg < 0.84) clickPulse = (beatProg - 0.72) / 0.12;
  }
  drawMouseCursor(ctx, curX, curY, vScale, clickPulse, theme.accent);

  // Glowing DM / Direct Link pill sliding up below after Send click
  if (beatProg >= 0.72) {
    const dmT = easeOutBack(clamp((beatProg - 0.72) / 0.2, 0, 1));
    const dmY = cy + postH + 16 * vScale + (1 - dmT) * 24 * vScale;
    ctx.save();
    ctx.globalAlpha *= clamp((beatProg - 0.72) * 5, 0, 1);
    ctx.shadowColor = hexToRgba(theme.accent, 0.45);
    ctx.shadowBlur = 18 * vScale;
    drawGlassCard(ctx, theme, cx, dmY, cardW, dmH, 16 * vScale, theme.accent);
    ctx.restore();

    drawVectorIcon(ctx, 'mail', cx + 28 * vScale, dmY + dmH / 2, 22 * vScale, theme.accent);
    ctx.textAlign = 'left';
    ctx.font = `700 ${Math.round(14.5 * vScale)}px ${theme.fontMono}`;
    ctx.fillStyle = theme.ink;
    ctx.fillText(
      fitText(ctx, `DM → ${beat.ctaUrl || 'ai.iportal.uz'}`, cardW - 64 * vScale),
      cx + 50 * vScale,
      dmY + dmH / 2
    );
  }

  ctx.restore();
}

// ── Cohesive Fallbacks for Remaining Archetypes ───────────────────────────────

function renderMediaFallbackCard(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number,
  beatImg?: HTMLImageElement,
  beatVid?: HTMLVideoElement
): void {
  const media = isReadyVideo(beatVid) ? beatVid : isReadyImg(beatImg) ? beatImg : undefined;
  const enter = easeOutBack(clamp(beatProg / 0.25, 0, 1));
  const cardW = stage.w;
  const cardH = Math.min(stage.h, stage.w * 0.85);
  const cx = stage.x;
  const cy = stage.y + (stage.h - cardH) / 2;

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.14, 0, 1);
  ctx.translate(cx + cardW / 2, cy + cardH / 2);
  ctx.scale(0.92 + 0.08 * enter, 0.92 + 0.08 * enter);
  ctx.translate(-(cx + cardW / 2), -(cy + cardH / 2));

  drawGlassCard(ctx, theme, cx, cy, cardW, cardH, 20 * vScale);
  ctx.save();
  rr(ctx, cx + 4 * vScale, cy + 4 * vScale, cardW - 8 * vScale, cardH - 8 * vScale, 16 * vScale);
  ctx.clip();

  if (media) {
    const zoom = 1.02 + 0.07 * easeInOutCubic(beatProg);
    drawMediaCover(ctx, media, cx, cy, cardW, cardH, zoom, 0, 0);
    const grad = ctx.createLinearGradient(0, cy + cardH * 0.5, 0, cy + cardH);
    grad.addColorStop(0, 'transparent');
    grad.addColorStop(1, 'rgba(5, 8, 18, 0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx, cy, cardW, cardH);
  } else {
    ctx.fillStyle = theme.surfaceAlt;
    ctx.fillRect(cx, cy, cardW, cardH);
    drawVectorIcon(ctx, 'spark', cx + cardW / 2, cy + cardH * 0.42, 54 * vScale, theme.accent);
  }

  if (beat.subline) {
    ctx.font = `600 ${Math.round(16 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = media ? '#f8fafc' : theme.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const lines = wrapLines(ctx, beat.subline, cardW - 44 * vScale, 2);
    lines.forEach((ln, li) => {
      ctx.fillText(ln, cx + cardW / 2, cy + cardH - 22 * vScale - (lines.length - 1 - li) * 22 * vScale);
    });
  }

  ctx.restore();
  ctx.restore();
}

function renderTimelineSteps(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number
): void {
  const steps =
    beat.steps && beat.steps.length
      ? beat.steps.slice(0, 4)
      : [
          { step: '01', title: beat.headline || 'Birinchi qadam', detail: beat.subline || 'Tezkor boshlash' },
          { step: '02', title: 'Avtomatik tahlil', detail: 'AI vositalari bilan ishlash' },
          { step: '03', title: 'Tayyor natija', detail: 'Darhol eksport va ulashish' },
        ];

  const cardW = Math.min(stage.w, 560 * vScale);
  const gap = 14 * vScale;
  const itemH = Math.min(90 * vScale, (stage.h - gap * (steps.length - 1)) / steps.length);
  const startX = stage.x + (stage.w - cardW) / 2;
  const startY = stage.y + (stage.h - (steps.length * itemH + (steps.length - 1) * gap)) / 2;

  // Vertical connecting beam
  const lineX = startX + 26 * vScale;
  const beamProg = easeOutExpo(clamp(beatProg / 0.7, 0, 1));
  ctx.save();
  ctx.strokeStyle = hexToRgba(theme.accent, 0.35);
  ctx.lineWidth = 2.4 * vScale;
  ctx.beginPath();
  ctx.moveTo(lineX, startY + itemH / 2);
  ctx.lineTo(lineX, startY + itemH / 2 + (steps.length - 1) * (itemH + gap) * beamProg);
  ctx.stroke();
  ctx.restore();

  steps.forEach((s, i) => {
    const t = clamp((beatProg - i * 0.14) / 0.24, 0, 1);
    if (t <= 0) return;
    const e = easeOutBack(t);
    const y = startY + i * (itemH + gap);

    ctx.save();
    ctx.globalAlpha = clamp(t * 2, 0, 1);
    drawGlassCard(ctx, theme, startX + 52 * vScale, y, cardW - 52 * vScale, itemH, 14 * vScale);

    // Numbered node
    ctx.beginPath();
    ctx.arc(lineX, y + itemH / 2, 16 * vScale * (0.7 + 0.3 * e), 0, Math.PI * 2);
    ctx.fillStyle = theme.accent;
    ctx.fill();
    ctx.font = `800 ${Math.round(13 * vScale)}px ${theme.fontMono}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.step || `0${i + 1}`, lineX, y + itemH / 2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.round(17 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = theme.ink;
    ctx.fillText(fitText(ctx, s.title, cardW - 92 * vScale), startX + 70 * vScale, y + 14 * vScale);

    ctx.font = `500 ${Math.round(13.5 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(fitText(ctx, s.detail, cardW - 92 * vScale), startX + 70 * vScale, y + 42 * vScale);
    ctx.restore();
  });
}

function renderKineticQuote(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number
): void {
  const cardW = Math.min(stage.w, 600 * vScale);
  const cardH = Math.min(stage.h * 0.78, 300 * vScale);
  const cx = stage.x + (stage.w - cardW) / 2;
  const cy = stage.y + (stage.h - cardH) / 2;
  const e = easeOutBack(clamp(beatProg / 0.25, 0, 1));

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.14, 0, 1);
  ctx.translate(cx + cardW / 2, cy + cardH / 2);
  ctx.scale(0.92 + 0.08 * e, 0.92 + 0.08 * e);
  ctx.translate(-(cx + cardW / 2), -(cy + cardH / 2));

  drawGlassCard(ctx, theme, cx, cy, cardW, cardH, 22 * vScale, hexToRgba(theme.accent, 0.35));
  ctx.font = `900 ${Math.round(64 * vScale)}px Georgia, serif`;
  ctx.fillStyle = hexToRgba(theme.accent, 0.35);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('“', cx + 22 * vScale, cy + 10 * vScale);

  const quote = beat.quoteHighlight || beat.subline || beat.headline;
  ctx.font = `700 ${Math.round(23 * vScale)}px ${theme.fontDisplay}`;
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapLines(ctx, quote, cardW - 64 * vScale, 4);
  const lh = 32 * vScale;
  const qy = cy + cardH / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((ln, i) => ctx.fillText(ln, cx + cardW / 2, qy + i * lh));

  ctx.font = `700 ${Math.round(12.5 * vScale)}px ${theme.fontMono}`;
  ctx.fillStyle = theme.accent;
  ctx.fillText((beat.kicker || 'FACT').toUpperCase(), cx + cardW / 2, cy + cardH - 24 * vScale);
  ctx.restore();
}

function renderMapRouteFlow(
  ctx: CanvasRenderingContext2D,
  theme: WorldTheme,
  beat: StudioBeat,
  stage: { x: number; y: number; w: number; h: number },
  vScale: number,
  beatProg: number
): void {
  const stops =
    beat.stops && beat.stops.length
      ? beat.stops.slice(0, 4)
      : [
          { name: 'Start', tag: '01', fact: beat.kicker || 'Nuqta A' },
          { name: 'Jarayon', tag: '02', fact: beat.subline || 'Tezkor yo‘nalish' },
          { name: 'Natija', tag: '03', fact: beat.headlineAccent || 'Yakuniy manzil' },
        ];

  const cardW = Math.min(stage.w, 600 * vScale);
  const cardH = Math.min(stage.h, 300 * vScale);
  const cx = stage.x + (stage.w - cardW) / 2;
  const cy = stage.y + (stage.h - cardH) / 2;

  ctx.save();
  ctx.globalAlpha = clamp(beatProg / 0.16, 0, 1);
  drawGlassCard(ctx, theme, cx, cy, cardW, cardH, 20 * vScale);

  const lineY = cy + cardH * 0.44;
  const startX = cx + 60 * vScale;
  const endX = cx + cardW - 60 * vScale;
  const routeProg = easeOutExpo(clamp((beatProg - 0.1) / 0.72, 0, 1));

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 3 * vScale;
  ctx.beginPath();
  ctx.moveTo(startX, lineY);
  ctx.lineTo(endX, lineY);
  ctx.stroke();

  ctx.strokeStyle = theme.accent;
  ctx.beginPath();
  ctx.moveTo(startX, lineY);
  ctx.lineTo(startX + (endX - startX) * routeProg, lineY);
  ctx.stroke();

  stops.forEach((st, i) => {
    const sx = startX + (i / Math.max(1, stops.length - 1)) * (endX - startX);
    const active = routeProg >= i / Math.max(1, stops.length - 1) - 0.05;
    ctx.beginPath();
    ctx.arc(sx, lineY, active ? 10 * vScale : 7 * vScale, 0, Math.PI * 2);
    ctx.fillStyle = active ? theme.accent : theme.surfaceAlt;
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(14 * vScale)}px ${theme.fontDisplay}`;
    ctx.fillStyle = active ? theme.ink : theme.muted;
    ctx.fillText(fitText(ctx, st.name, 110 * vScale), sx, lineY - 26 * vScale);

    ctx.font = `500 ${Math.round(11.5 * vScale)}px ${theme.fontBody}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(fitText(ctx, st.fact, 120 * vScale), sx, lineY + 26 * vScale);
  });

  ctx.restore();
}

// ── Main Frame Entry Point ────────────────────────────────────────────────────

export function renderViralMotionFrame(params: ViralMotionRenderParams): boolean {
  const {
    ctx,
    project,
    beat,
    beatIdx,
    tSec,
    beatProg,
    W,
    H,
    isVert,
    vScale,
    beatImg,
    beatVid,
    siteImg,
    logoImg,
  } = params;

  const effectiveId = (beat.templateId || project.templateId) as StudioTemplateId;
  if (!isViralMotionTemplate(effectiveId)) return false;

  const theme = resolveWorldTheme(effectiveId, beat, beatIdx);

  // 1. Film World Backdrop
  drawWorldBackdrop(ctx, theme, W, H, vScale, tSec);

  // 2. Top HUD Row
  drawTopHudRow(ctx, theme, project, beat, beatIdx, W, H, isVert, vScale, beatProg);

  // 3. Layout Zones (9:16 stacked vs 16:9 balanced side-by-side)
  const isCenteredHero =
    beat.archetype === 'brand_logo_outro' || beat.archetype === 'hero_3d_title';

  let headlineZone: { x: number; y: number; w: number; h: number };
  let stageZone: { x: number; y: number; w: number; h: number };

  if (isVert) {
    const padX = W * 0.075;
    headlineZone = {
      x: padX,
      y: H * 0.125,
      w: W - padX * 2,
      h: H * 0.12,
    };
    stageZone = {
      x: padX,
      y: H * 0.27,
      w: W - padX * 2,
      h: H * 0.47,
    };
  } else if (isCenteredHero) {
    const padX = W * 0.1;
    headlineZone = {
      x: padX,
      y: H * 0.11,
      w: W - padX * 2,
      h: H * 0.13,
    };
    stageZone = {
      x: W * 0.16,
      y: H * 0.24,
      w: W * 0.68,
      h: H * 0.56,
    };
  } else {
    // Balanced 16:9 side-by-side
    headlineZone = {
      x: W * 0.055,
      y: H * 0.24,
      w: W * 0.37,
      h: H * 0.44,
    };
    stageZone = {
      x: W * 0.455,
      y: H * 0.16,
      w: W * 0.49,
      h: H * 0.62,
    };
  }

  // 4. Headline Zone (skip duplicate headline for brand_logo_outro if desired, or keep clean)
  if (beat.archetype !== 'brand_logo_outro') {
    drawHeadlineZone(
      ctx,
      theme,
      project,
      beat,
      headlineZone,
      isVert,
      vScale,
      beatProg,
      isVert || isCenteredHero ? 'center' : 'left'
    );
  }

  // 5. Center Stage Interactive Animated Widget
  const arch = beat.archetype;
  if (arch === 'pain_cards_fan') {
    renderPainCardsFan(ctx, theme, beat, stageZone, W, isVert, vScale, beatProg);
  } else if (arch === 'bento_stack_grid') {
    renderBentoStackGrid(ctx, theme, beat, stageZone, isVert, vScale, beatProg);
  } else if (arch === 'strikethrough_compare') {
    renderStrikethroughCompare(ctx, theme, beat, stageZone, vScale, beatProg);
  } else if (
    arch === 'website_showcase' ||
    (arch === 'photo_story_card' && isReadyImg(siteImg))
  ) {
    renderWebsiteShowcase(
      ctx,
      theme,
      project,
      beat,
      stageZone,
      vScale,
      beatProg,
      siteImg,
      beatImg,
      logoImg
    );
  } else if (arch === 'terminal_typing') {
    renderTerminalTyping(ctx, theme, beat, stageZone, vScale, tSec, beatProg);
  } else if (arch === 'bento_metrics' || arch === 'countdown_hook') {
    renderOdometerHeroCard(ctx, theme, beat, stageZone, vScale, beatProg);
  } else if (arch === 'matrix_nodes') {
    renderMatrixNodes(ctx, theme, beat, stageZone, isVert, vScale, beatProg);
  } else if (arch === 'isometric_stack') {
    renderIsometricStack(ctx, theme, beat, stageZone, vScale, beatProg);
  } else if (arch === 'brand_logo_outro' || arch === 'hero_3d_title') {
    const heroStage = isVert
      ? { x: stageZone.x, y: arch === 'brand_logo_outro' ? H * 0.19 : stageZone.y, w: stageZone.w, h: arch === 'brand_logo_outro' ? H * 0.56 : stageZone.h }
      : stageZone;
    renderBrandIdentityReveal(
      ctx,
      theme,
      project,
      beat,
      heroStage,
      vScale,
      beatProg,
      logoImg
    );
  } else if (arch === 'social_cta_card') {
    renderSocialCtaCard(
      ctx,
      theme,
      project,
      beat,
      stageZone,
      vScale,
      beatProg,
      logoImg
    );
  } else if (arch === 'comparison_split') {
    renderStrikethroughCompare(ctx, theme, beat, stageZone, vScale, beatProg);
  } else if (arch === 'timeline_steps') {
    renderTimelineSteps(ctx, theme, beat, stageZone, vScale, beatProg);
  } else if (arch === 'kinetic_quote') {
    renderKineticQuote(ctx, theme, beat, stageZone, vScale, beatProg);
  } else if (arch === 'map_route_flow') {
    renderMapRouteFlow(ctx, theme, beat, stageZone, vScale, beatProg);
  } else {
    renderMediaFallbackCard(
      ctx,
      theme,
      beat,
      stageZone,
      vScale,
      beatProg,
      beatImg,
      beatVid
    );
  }

  // 6. Boxless Word-by-Word Karaoke Captions
  drawViralCaptions(ctx, theme, project, beat, beatProg, W, H, isVert, vScale);

  // 7. Editorial Micro-citation Footnote
  drawFootnote(ctx, theme, beat, W, H, isVert, vScale, beatProg);

  return true;
}
