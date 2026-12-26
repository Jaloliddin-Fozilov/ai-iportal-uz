import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { chromium, type Browser } from 'playwright-core';
import {
  getDimensionsForAspect,
  type StudioBeat,
  type StudioProject,
} from '../studio/types';

const globalForHfStudio = globalThis as unknown as {
  __iportalStudioHfBrowser?: Browser;
  __iportalStudioHfIdleTimer?: ReturnType<typeof setTimeout>;
  __iportalStudioHfGsapJs?: string;
  __iportalStudioHfQueue?: Promise<void>;
};

const BROWSER_IDLE_CLOSE_MS = 45_000;
const RENDER_FPS = 24;
const MAX_RENDER_DURATION_SEC = 60;

export type ViralMotionWorldClass =
  | 'hf-viral-tech-dark'
  | 'hf-viral-polarity'
  | 'hf-viral-emerald'
  | 'hf-viral-paper';

/**
 * Returns true when templateId selects one of the 4 Viral Motion Worlds.
 */
export function isViralMotionTemplateId(tplId?: string | null): boolean {
  return (
    tplId === 'viral-tech-dark' ||
    tplId === 'editorial-polarity' ||
    tplId === 'emerald-fintech' ||
    tplId === 'warm-minimal-paper'
  );
}

function resolveViralWorldClass(tplId?: string | null): ViralMotionWorldClass | '' {
  if (tplId === 'viral-tech-dark') return 'hf-viral-tech-dark';
  if (tplId === 'editorial-polarity') return 'hf-viral-polarity';
  if (tplId === 'emerald-fintech') return 'hf-viral-emerald';
  if (tplId === 'warm-minimal-paper') return 'hf-viral-paper';
  return '';
}

function isViralOnlyArchetype(arch?: string | null): boolean {
  return (
    arch === 'pain_cards_fan' ||
    arch === 'bento_stack_grid' ||
    arch === 'strikethrough_compare' ||
    arch === 'terminal_typing' ||
    arch === 'matrix_nodes' ||
    arch === 'social_cta_card'
  );
}

function resolveBeatPolarity(
  beat: StudioBeat,
  idx: number,
  worldClass: ViralMotionWorldClass | ''
): 'dark' | 'light' {
  if (worldClass === 'hf-viral-paper') return 'light';
  if (worldClass === 'hf-viral-tech-dark' || worldClass === 'hf-viral-emerald') return 'dark';
  if (worldClass === 'hf-viral-polarity') {
    if (beat.polarity === 'dark' || beat.polarity === 'light') return beat.polarity;
    return idx % 2 === 1 ? 'light' : 'dark';
  }
  if (beat.polarity === 'dark' || beat.polarity === 'light') return beat.polarity;
  return 'dark';
}

function getBundledGsapJs(): string {
  if (!globalForHfStudio.__iportalStudioHfGsapJs) {
    const cwdKey = 'cwd' as const;
    const gsapPath = path.join(
      /*turbopackIgnore: true*/ process[cwdKey](),
      'node_modules',
      'gsap',
      'dist',
      'gsap.min.js'
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ gsapPath)) {
      throw new Error(`Missing bundled GSAP runtime at: ${gsapPath}`);
    }
    globalForHfStudio.__iportalStudioHfGsapJs = fs.readFileSync(
      /*turbopackIgnore: true*/ gsapPath,
      'utf-8'
    );
  }
  return globalForHfStudio.__iportalStudioHfGsapJs;
}

function enqueueRenderTask<T>(task: () => Promise<T>): Promise<T> {
  const prev = globalForHfStudio.__iportalStudioHfQueue ?? Promise.resolve();
  const next = prev.then(task, task);
  globalForHfStudio.__iportalStudioHfQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function scheduleBrowserIdleShutdown(): void {
  if (globalForHfStudio.__iportalStudioHfIdleTimer) {
    clearTimeout(globalForHfStudio.__iportalStudioHfIdleTimer);
  }
  globalForHfStudio.__iportalStudioHfIdleTimer = setTimeout(async () => {
    const browser = globalForHfStudio.__iportalStudioHfBrowser;
    globalForHfStudio.__iportalStudioHfBrowser = undefined;
    if (browser) {
      try {
        await browser.close();
      } catch {
        // ignore close errors during idle cleanup
      }
    }
  }, BROWSER_IDLE_CLOSE_MS);
}

async function getSharedChromiumBrowser(): Promise<Browser> {
  if (globalForHfStudio.__iportalStudioHfIdleTimer) {
    clearTimeout(globalForHfStudio.__iportalStudioHfIdleTimer);
  }
  if (
    globalForHfStudio.__iportalStudioHfBrowser &&
    globalForHfStudio.__iportalStudioHfBrowser.isConnected()
  ) {
    return globalForHfStudio.__iportalStudioHfBrowser;
  }

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() || undefined;
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--ignore-gpu-blocklist',
    ],
  });
  globalForHfStudio.__iportalStudioHfBrowser = browser;
  return browser;
}

function escHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeImageSrc(src: string | null | undefined): string {
  const s = String(src || '').trim();
  if (!s) return '';
  if (
    /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(s) ||
    /^data:image\/svg\+xml[,;]/i.test(s) ||
    /^https?:\/\//i.test(s)
  ) {
    return s;
  }
  return '';
}

function sanitizeVideoSrc(src: string | null | undefined): string {
  const s = String(src || '').trim();
  if (!s) return '';
  if (
    /^https?:\/\//i.test(s) ||
    /^data:video\/(?:mp4|webm|ogg);base64,/i.test(s)
  ) {
    return s;
  }
  return '';
}

function splitWordsMarkup(text: string): string {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  return words
    .map(
      (w) =>
        `<span class="hf-word-wrap"><span class="hf-word">${escHtml(w)}</span></span>`
    )
    .join(' ');
}

function formatHostname(rawUrl: string | undefined): string {
  const s = String(rawUrl || '').trim();
  if (!s) return 'iportal.uz';
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    return `${u.hostname}${u.pathname !== '/' ? u.pathname : ''}`.slice(0, 42);
  } catch {
    return s.replace(/^https?:\/\//i, '').slice(0, 42) || 'iportal.uz';
  }
}

function renderSvgLayersMarkup(beat: StudioBeat): string {
  if (!Array.isArray(beat.svgLayers) || beat.svgLayers.length === 0) return '';
  return beat.svgLayers
    .slice(0, 3)
    .map((layer, idx) => {
      const src = sanitizeImageSrc(layer);
      if (!src) return '';
      return `<img class="hf-svg-layer hf-svg-layer-${idx}" src="${escHtml(src)}" alt="" decoding="sync" />`;
    })
    .join('');
}

function renderStructuredBackdrop(beat: StudioBeat): string {
  const bgImg = sanitizeImageSrc(beat.imageDataUrl);
  const svgLayers = renderSvgLayersMarkup(beat);
  return `
    ${
      bgImg
        ? `<div class="hf-struct-bg-wrap"><img class="hf-struct-bg-img" src="${escHtml(bgImg)}" alt="" decoding="sync" /><div class="hf-struct-bg-scrim"></div></div>`
        : ''
    }
    ${svgLayers ? `<div class="hf-svg-layers-wrap">${svgLayers}</div>` : ''}
  `;
}

function resolveViralCardSvgIcon(iconHint?: string, idx = 0): string {
  const s = String(iconHint || '').toLowerCase();
  const wrap = (inner: string) =>
    `<svg class="hf-vsvg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  if (/🎬|video|film|montaj|clip/.test(s)) {
    return wrap('<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M10 9l5 3-5 3V9z"/>');
  }
  if (/💬|sub|chat|comment|izoh|msg/.test(s)) {
    return wrap('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>');
  }
  if (/🎙|mic|ovoz|voice|audio/.test(s)) {
    return wrap('<rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>');
  }
  if (/🎨|design|dizayn|palette|art|shablon/.test(s)) {
    return wrap('<circle cx="13.5" cy="6.5" r="1.2" fill="currentColor"/><circle cx="17.5" cy="10.5" r="1.2" fill="currentColor"/><circle cx="8.5" cy="7.5" r="1.2" fill="currentColor"/><path d="M12 2a10 10 0 0 0-1 19.95 1.8 1.8 0 0 0 2-1.8v-1.1a1.8 1.8 0 0 1 1.8-1.8H17a5 5 0 0 0 5-5c0-5.5-4.5-10.15-10-10.15z"/>');
  }
  if (/🔥|fire|hot|load|yuklama/.test(s)) {
    return wrap('<path d="M12 2c.5 4-2.5 6.5-2.5 10a4.5 4.5 0 0 0 9 0c0-2.5-1.5-4.5-2-6-1 2-2.5 2.5-2.5 2.5S14 5 12 2z"/><path d="M8.5 14.5A3.5 3.5 0 0 0 12 18a3.5 3.5 0 0 0 3.5-3.5"/>');
  }
  if (/💾|mem|ram|vram|disk|xotira|baza/.test(s)) {
    return wrap('<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><line x1="7" y1="7" x2="7.01" y2="7"/><line x1="7" y1="17" x2="7.01" y2="17"/>');
  }
  if (/⏳|time|wait|kechik|clock|vaqt/.test(s)) {
    return wrap('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>');
  }
  if (/📉|down|drop|kam|arzon|loss/.test(s)) {
    return wrap('<polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/>');
  }
  if (/📈|up|grow|o‘sish|foyda|profit/.test(s)) {
    return wrap('<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>');
  }
  if (/📊|chart|stat|data|metrik|excel/.test(s)) {
    return wrap('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>');
  }
  if (/🧾|receipt|chek|bill|soliq/.test(s)) {
    return wrap('<path d="M4 3h16v18l-2.5-1.5L15 21l-3-1.5L9 21l-2.5-1.5L4 21V3z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="14" y2="12"/>');
  }
  if (/🔍|search|find|ko‘rinmas/.test(s)) {
    return wrap('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>');
  }
  if (/⚡|fast|tez|zap|speed|60fps/.test(s)) {
    return wrap('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>');
  }
  if (/🎯|target|aniq|goal|focus/.test(s)) {
    return wrap('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>');
  }
  if (/🧠|🤖|ai|brain|cpu|model|crm/.test(s)) {
    return wrap('<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><line x1="9" y1="2" x2="9" y2="5"/><line x1="15" y1="2" x2="15" y2="5"/><line x1="9" y1="19" x2="9" y2="22"/><line x1="15" y1="19" x2="15" y2="22"/><line x1="2" y1="9" x2="5" y2="9"/><line x1="2" y1="15" x2="5" y2="15"/><line x1="19" y1="9" x2="22" y2="9"/><line x1="19" y1="15" x2="22" y2="15"/>');
  }
  if (/💻|term|code|dev|terminal/.test(s)) {
    return wrap('<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>');
  }
  if (/🚀|launch|reels|shorts|export/.test(s)) {
    return wrap('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>');
  }
  if (/🧭|router|route|compass|nav/.test(s)) {
    return wrap('<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>');
  }
  if (/🔬|lab|test|sifat|bench/.test(s)) {
    return wrap('<path d="M9 3h6"/><path d="M10 3v5l-4.5 8.5A2 2 0 0 0 7.25 19.5h9.5a2 2 0 0 0 1.75-3L14 8V3"/>');
  }
  if (/💳|card|pay|to‘lov|click/.test(s)) {
    return wrap('<rect x="2" y="5" width="20" height="14" rx="2.5"/><line x1="2" y1="10" x2="22" y2="10"/>');
  }
  if (/🛡|shield|audit|safe|security/.test(s)) {
    return wrap('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>');
  }
  const fallbacks = [
    '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    '<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>',
    '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
  ];
  return wrap(fallbacks[Math.abs(idx) % fallbacks.length]);
}

function normalizeTokenForHighlight(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}%+$]+|[^\p{L}\p{N}%+$]+$/gu, '');
}

function splitViralWordsMarkup(
  text: string,
  highlightWord?: string,
  useFigmaBox = false
): string {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';

  const hlTokens = String(highlightWord || '')
    .trim()
    .split(/\s+/)
    .map(normalizeTokenForHighlight)
    .filter(Boolean);

  let matchStart = -1;
  let matchEnd = -1;
  if (hlTokens.length > 0) {
    for (let i = 0; i <= words.length - hlTokens.length; i++) {
      let allMatch = true;
      for (let j = 0; j < hlTokens.length; j++) {
        const wNorm = normalizeTokenForHighlight(words[i + j]);
        if (!wNorm || (wNorm !== hlTokens[j] && !wNorm.includes(hlTokens[j]))) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        matchStart = i;
        matchEnd = i + hlTokens.length - 1;
        break;
      }
    }
  }

  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (matchStart >= 0 && i === matchStart) {
      const spanWords = words
        .slice(matchStart, matchEnd + 1)
        .map(
          (w) =>
            `<span class="hf-word-wrap"><span class="hf-word ${useFigmaBox ? 'hf-figma-hl-text' : 'hf-viral-hl-word'}">${escHtml(w)}</span></span>`
        )
        .join(' ');
      if (useFigmaBox) {
        out.push(
          `<span class="hf-figma-box"><span class="hf-figma-dot hf-figma-dot-tl" aria-hidden="true"></span><span class="hf-figma-dot hf-figma-dot-br" aria-hidden="true"></span>${spanWords}</span>`
        );
      } else {
        out.push(`<span class="hf-viral-hl-phrase">${spanWords}</span>`);
      }
      i = matchEnd;
    } else {
      out.push(`<span class="hf-word-wrap"><span class="hf-word">${escHtml(words[i])}</span></span>`);
    }
  }
  return out.join(' ');
}

function formatChapterPill(kicker: string | undefined, idx: number, role: string): string {
  const k = String(kicker || '').trim();
  if (!k) {
    return `${String(idx + 1).padStart(2, '0')} / ${String(role || 'CHAPTER').toUpperCase()}`;
  }
  return k.replace(/\s*·\s*/g, ' / ');
}

function renderViralBeatMarkup(
  beat: StudioBeat,
  idx: number,
  project: StudioProject,
  isPortrait: boolean,
  viralWorld: ViralMotionWorldClass,
  polarity: 'dark' | 'light',
  disableRemoteVideos: boolean
): string {
  const arch = beat.archetype;
  const useFigmaBox =
    viralWorld === 'hf-viral-polarity' || project.captionStyle === 'figma-highlight';
  const chapterLabel = formatChapterPill(beat.kicker, idx, beat.role);
  const watermarkLabel = String(project.watermarkText || 'ai.iportal.uz').trim();

  const hudHtml = `
    <div class="hf-viral-hud-row">
      <div class="hf-viral-chapter-pill">
        <span class="hf-viral-chapter-dot"></span>
        <span>${escHtml(chapterLabel)}</span>
      </div>
      <div class="hf-viral-wm">${escHtml(watermarkLabel)}</div>
    </div>
  `;

  const footnoteHtml = beat.footnote
    ? `<div class="hf-viral-footnote">${escHtml(beat.footnote)}</div>`
    : '';

  const renderHeader = (compact = false) => {
    const hlHtml = beat.headline
      ? splitViralWordsMarkup(beat.headline, beat.highlightWord, useFigmaBox)
      : '';
    const accentHtml = beat.headlineAccent
      ? `<span class="hf-viral-headline-accent">${splitViralWordsMarkup(beat.headlineAccent, beat.highlightWord, useFigmaBox)}</span>`
      : '';
    return `
      <div class="hf-viral-header ${compact ? 'is-compact' : ''}">
        ${beat.headline || beat.headlineAccent ? `<h2 class="hf-viral-headline">${hlHtml}${accentHtml ? `<br/>${accentHtml}` : ''}</h2>` : ''}
        ${beat.subline ? `<p class="hf-viral-subline">${escHtml(beat.subline)}</p>` : ''}
      </div>
    `;
  };

  let bodyHtml = '';

  if (arch === 'pain_cards_fan') {
    const cards = (
      beat.bentoCards && beat.bentoCards.length > 0
        ? beat.bentoCards
        : [
            { icon: '🎬', title: 'Montaj Pro', subtitle: 'Murakkab timeline', badge: 'PAID PLAN', bad: true },
            { icon: '💬', title: 'Subtitr AI', subtitle: 'Qo‘lda tahrir', badge: '$29/oy', bad: true },
            { icon: '🎙️', title: 'Ovoz Studiya', subtitle: 'Cheklangan limit', badge: '$39/oy', bad: true },
          ]
    ).slice(0, 3);

    const cardsMarkup = cards
      .map(
        (c, cIdx) => `
        <div class="hf-vpain-card hf-vpain-card-${cIdx}" data-fan-idx="${cIdx}">
          <div class="hf-vpain-card-top">
            <div class="hf-vpain-icon">${resolveViralCardSvgIcon(c.icon || c.title, cIdx)}</div>
            <span class="hf-vpain-badge">${escHtml(c.badge || 'PAID PLAN')}</span>
          </div>
          <div class="hf-vpain-title">${escHtml(c.title)}</div>
          ${c.subtitle ? `<div class="hf-vpain-sub">${escHtml(c.subtitle)}</div>` : ''}
        </div>
      `
      )
      .join('');

    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vpain-fan">${cardsMarkup}</div>
      </div>
    `;
  } else if (arch === 'bento_stack_grid') {
    const cards = (
      beat.bentoCards && beat.bentoCards.length > 0
        ? beat.bentoCards
        : [
            { icon: '⚡', title: '60fps Dvigatel', subtitle: 'Silliq eksport', badge: 'FREE TIER' },
            { icon: '🎯', title: 'Karaoke Subtitr', subtitle: 'So‘zma-so‘z', badge: 'AUTO' },
            { icon: '🧠', title: 'AI Ssenariy', subtitle: 'Tayyor tuzilma', badge: 'BEPUL' },
            { icon: '📊', title: 'Jonli Metrika', subtitle: 'O‘suvchi raqam', badge: 'DATA' },
            { icon: '💻', title: 'Terminal Sahna', subtitle: 'Jonli buyruq', badge: 'DEV' },
            { icon: '🚀', title: 'Reels & Shorts', subtitle: '9:16 & 16:9', badge: 'HD' },
          ]
    ).slice(0, 6);

    const colsClass = !isPortrait && cards.length >= 5 ? 'is-cols-3' : 'is-cols-2';
    const cardsMarkup = cards
      .map(
        (c, cIdx) => `
        <div class="hf-vbento-card" data-vbento-idx="${cIdx}">
          <div class="hf-vbento-halo" aria-hidden="true"></div>
          <div class="hf-vbento-top">
            <div class="hf-vbento-icon">${resolveViralCardSvgIcon(c.icon || c.title, cIdx)}</div>
            <span class="hf-vbento-pill">${escHtml(c.badge || 'BEPUL')}</span>
          </div>
          <div class="hf-vbento-title">${escHtml(c.title)}</div>
          ${c.subtitle ? `<div class="hf-vbento-sub">${escHtml(c.subtitle)}</div>` : ''}
        </div>
      `
      )
      .join('');

    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vbento-grid ${colsClass}">${cardsMarkup}</div>
      </div>
    `;
  } else if (arch === 'strikethrough_compare') {
    const comp = beat.comparison || {
      leftTitle: 'Eski usul',
      leftPoints: ['$162/oy obuna va 3 soat qo‘l mehnati'],
      rightTitle: 'Yangi tizim',
      rightPoints: ['$0 — to‘liq ochiq studiya', '45 soniyada tayyor MP4 eksport'],
    };
    const badText = (comp.leftPoints && comp.leftPoints[0]) || 'Eski sekin jarayon';
    const goodRows = (
      comp.rightPoints && comp.rightPoints.length > 0
        ? comp.rightPoints
        : ['Tezkor avtomatika', 'Aniq barqaror natija']
    ).slice(0, 3);

    const goodMarkup = goodRows
      .map(
        (pt, gIdx) => `
        <div class="hf-vstrike-row is-good" data-good-idx="${gIdx}">
          <span class="hf-vstrike-mark is-check" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
          <span class="hf-vstrike-good-text">${escHtml(pt)}</span>
        </div>
      `
      )
      .join('');

    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vstrike-card">
          <div class="hf-vstrike-head">
            <span class="hf-vstrike-tag is-old">${escHtml(comp.leftTitle || 'Oldin')}</span>
            <span class="hf-vstrike-arrow">→</span>
            <span class="hf-vstrike-tag is-new">${escHtml(comp.rightTitle || 'Yangi')}</span>
          </div>
          <div class="hf-vstrike-rows">
            <div class="hf-vstrike-row is-bad">
              <span class="hf-vstrike-mark is-cross" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </span>
              <span class="hf-vstrike-bad-wrap">
                <span class="hf-vstrike-bad-text">${escHtml(badText)}</span>
                <span class="hf-vstrike-line" aria-hidden="true"></span>
              </span>
            </div>
            ${goodMarkup}
          </div>
        </div>
      </div>
    `;
  } else if (arch === 'website_showcase') {
    const shotSrc = sanitizeImageSrc(
      isPortrait
        ? beat.siteMobileScreenshotDataUrl || beat.siteScreenshotDataUrl || beat.imageDataUrl
        : beat.siteScreenshotDataUrl || beat.siteMobileScreenshotDataUrl || beat.imageDataUrl
    );
    const displayUrl = formatHostname(beat.siteUrl || beat.ctaUrl);
    const brandIconSrc = sanitizeImageSrc(project.userLogoDataUrl || beat.iconDataUrl);
    const dirItems =
      beat.steps && beat.steps.length > 0
        ? beat.steps.slice(0, 5).map((st, sIdx) => ({
            name: st.title,
            meta: st.detail,
            badge: st.step || `0${sIdx + 1}`,
          }))
        : [
            { name: 'src/studio/ViralStage.tsx', meta: '60fps GSAP choreography', badge: 'TSX' },
            { name: 'src/audio/sfx-mixer.ts', meta: 'whoosh · pop · chime', badge: 'AUDIO' },
            { name: 'src/captions/karaoke.json', meta: 'word-by-word timing', badge: 'SYNC' },
            { name: 'dist/reel-export-hd.mp4', meta: 'H.264 · AAC 192kbps', badge: 'MP4' },
          ];

    const browserContent = shotSrc
      ? `<img class="hf-vbrowser-img" src="${escHtml(shotSrc)}" alt="${escHtml(displayUrl)}" decoding="sync" /><div class="hf-vbrowser-sheen"></div>`
      : `
        <div class="hf-vdir-list">
          ${dirItems
            .map(
              (item, dIdx) => `
              <div class="hf-vdir-row" data-dir-idx="${dIdx}">
                <span class="hf-vdir-icon">${resolveViralCardSvgIcon('terminal', dIdx)}</span>
                <div class="hf-vdir-info">
                  <div class="hf-vdir-name">${escHtml(item.name)}</div>
                  <div class="hf-vdir-meta">${escHtml(item.meta)}</div>
                </div>
                <span class="hf-vdir-badge">${escHtml(item.badge)}</span>
              </div>
            `
            )
            .join('')}
          <div class="hf-vdir-cursor" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M5 3l14 9-6.2 1.8L10 20 5 3z" fill="#ffffff" stroke="#0a0b0e" stroke-width="1.6" stroke-linejoin="round"/></svg>
          </div>
        </div>
      `;

    bodyHtml = `
      <div class="hf-viral-stack hf-vsite-stack">
        ${renderHeader(true)}
        <div class="hf-vsite-stage">
          <div class="hf-vsite-squircle">
            ${
              brandIconSrc
                ? `<img class="hf-vsite-logo-img" src="${escHtml(brandIconSrc)}" alt="" decoding="sync" />`
                : resolveViralCardSvgIcon('rocket', 0)
            }
          </div>
          <div class="hf-vbrowser-win">
            <div class="hf-vwin-topbar">
              <div class="hf-vwin-dots"><span class="is-r"></span><span class="is-y"></span><span class="is-g"></span></div>
              <div class="hf-vwin-url">
                <svg class="hf-vwin-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
                <span>${escHtml(displayUrl)}</span>
              </div>
            </div>
            <div class="hf-vbrowser-viewport">
              ${browserContent}
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (arch === 'terminal_typing') {
    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vterm-win">
          <div class="hf-vwin-topbar hf-vterm-topbar">
            <div class="hf-vwin-dots"><span class="is-r"></span><span class="is-y"></span><span class="is-g"></span></div>
            <div class="hf-vterm-title">terminal — zsh</div>
          </div>
          <div class="hf-vterm-body">
            <div class="hf-vterm-lines"></div>
          </div>
        </div>
      </div>
    `;
  } else if (arch === 'bento_metrics' || arch === 'countdown_hook') {
    const metrics =
      beat.metrics && beat.metrics.length > 0
        ? beat.metrics
        : beat.countdown
          ? [
              {
                value: beat.countdown.number,
                label: beat.countdown.unit || 'NATIJA',
                note: beat.countdown.label || beat.kicker || '',
              },
            ]
          : [
              { value: '45s', label: 'TAYYOR VIDEO', note: 'G‘oyadan eksportgacha' },
              { value: '60fps', label: 'KADR ANIQLIGI', note: 'WebCodecs MP4' },
              { value: '$0', label: 'BOSHLASH', note: 'Ochiq studiya' },
            ];

    const heroMetric = metrics[0];
    const pillMetrics =
      metrics.length > 1
        ? metrics.slice(1, 4)
        : beat.countdown?.label
          ? [{ value: beat.countdown.unit || 'KPI', label: beat.countdown.label, note: '' }]
          : [];

    const pillsHtml =
      pillMetrics.length > 0
        ? `<div class="hf-vodometer-pills">${pillMetrics
            .map(
              (m) => `
            <div class="hf-vodometer-pill">
              <span class="hf-vodometer-pill-val">${escHtml(m.value)}</span>
              <span class="hf-vodometer-pill-lbl">${escHtml(m.label)}</span>
            </div>
          `
            )
            .join('')}</div>`
        : '';

    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        ${pillsHtml}
        <div class="hf-vodometer-card">
          <div class="hf-vodometer-glow" aria-hidden="true"></div>
          <div class="hf-vodometer-spark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5l2.6 7.4 7.9.5-6.1 4.9 2.1 7.7L12 17.6 5.5 22l2.1-7.7L1.5 9.4l7.9-.5L12 1.5z"/></svg>
          </div>
          <div class="hf-vodometer-value" data-target-val="${escHtml(heroMetric.value)}">${escHtml(heroMetric.value)}</div>
          <div class="hf-vodometer-label">${escHtml(String(heroMetric.label || '').toUpperCase())}</div>
          ${heroMetric.note ? `<div class="hf-vodometer-note">${escHtml(heroMetric.note)}</div>` : ''}
        </div>
      </div>
    `;
  } else if (arch === 'matrix_nodes') {
    const cfg = beat.matrixConfig || {
      total: 24,
      active: 6,
      label: '6 / 24 ekspert faol',
      nodePrefix: 'EXP',
    };
    const total = Math.max(8, Math.min(32, Number(cfg.total) || 24));
    const activeCount = Math.max(1, Math.min(total, Number(cfg.active) || 6));
    const prefix = String(cfg.nodePrefix || 'N').trim().slice(0, 4);
    const activeSet = new Set<number>();
    for (let k = 0; k < activeCount; k++) {
      const pos = Math.min(total - 1, Math.floor(((k + 0.5) * total) / activeCount));
      activeSet.add(pos);
    }
    const colsClass = isPortrait ? 'is-cols-6' : 'is-cols-8';
    const nodesHtml = Array.from({ length: total })
      .map((_, nIdx) => {
        const isAct = activeSet.has(nIdx);
        const code = `${prefix}-${String(nIdx + 1).padStart(2, '0')}`;
        return `
          <div class="hf-vmatrix-node ${isAct ? 'is-target-active' : ''}" data-node-idx="${nIdx}">
            <div class="hf-vmatrix-node-glow" aria-hidden="true"></div>
            <span class="hf-vmatrix-led"></span>
            <span class="hf-vmatrix-code">${escHtml(code)}</span>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vmatrix-card">
          <div class="hf-vmatrix-head">
            <span class="hf-vmatrix-label">${escHtml(cfg.label || `${activeCount} / ${total} faol`)}</span>
            <span class="hf-vmatrix-counter">0 / ${activeCount} FAOL</span>
          </div>
          <div class="hf-vmatrix-grid ${colsClass}">${nodesHtml}</div>
        </div>
      </div>
    `;
  } else if (arch === 'isometric_stack') {
    const steps = (
      beat.steps && beat.steps.length > 0
        ? beat.steps
        : [
            { step: '01', title: 'Yadro Dvigatel', detail: 'Deterministik 60fps kadrlar' },
            { step: '02', title: 'Ovoz & Subtitr', detail: 'Aniq sinxronizatsiya qatlami' },
            { step: '03', title: 'Eksport Moduli', detail: 'Tezkor H.264 MP4 chiqish' },
          ]
    ).slice(0, 4);

    const cardsMarkup = steps
      .map(
        (st, sIdx) => `
        <div class="hf-viso-card" style="--viso-idx:${sIdx};">
          <div class="hf-viso-step">${escHtml(st.step || `0${sIdx + 1}`)}</div>
          <div class="hf-viso-body">
            <div class="hf-viso-title">${escHtml(st.title)}</div>
            ${st.detail ? `<div class="hf-viso-detail">${escHtml(st.detail)}</div>` : ''}
          </div>
        </div>
      `
      )
      .join('');

    const slotsMarkup = Array.from({ length: 16 })
      .map((_, sIdx) => `<span class="hf-vcap-slot" data-slot-idx="${sIdx}"></span>`)
      .join('');

    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-viso-stack">${cardsMarkup}</div>
        <div class="hf-vcap-wrap">
          <div class="hf-vcap-head">
            <span class="hf-vcap-lbl">CAPACITY / TIZIM YUKLAMASI</span>
            <span class="hf-vcap-pct">0%</span>
          </div>
          <div class="hf-vcap-ruler">${slotsMarkup}</div>
        </div>
      </div>
    `;
  } else if (arch === 'social_cta_card') {
    const keyword = String(beat.ctaKeyword || 'STUDIO').trim();
    const ctaUrl = formatHostname(beat.ctaUrl || 'ai.iportal.uz/studio');
    const handle = watermarkLabel.replace(/^https?:\/\//i, '').split('/')[0] || 'ai.iportal.uz';
    const logoSrc = sanitizeImageSrc(project.userLogoDataUrl || beat.iconDataUrl);
    const monogram = (handle[0] || 'A').toUpperCase();

    bodyHtml = `
      <div class="hf-viral-stack hf-vsocial-wrap">
        ${renderHeader(true)}
        <div class="hf-vsocial-stage">
          <div class="hf-vsocial-card">
            <div class="hf-vsocial-header">
              <div class="hf-vsocial-author">
                <div class="hf-vsocial-avatar">
                  ${
                    logoSrc
                      ? `<img src="${escHtml(logoSrc)}" alt="" decoding="sync" />`
                      : `<span>${escHtml(monogram)}</span>`
                  }
                </div>
                <div class="hf-vsocial-handle-col">
                  <div class="hf-vsocial-handle">
                    <span>@${escHtml(handle)}</span>
                    <svg class="hf-vsocial-verified" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 2.1 3.1-.3.8 3 2.7 1.6-1 2.9 1 2.9-2.7 1.6-.8 3-3.1-.3L12 22l-2.4-2.1-3.1.3-.8-3L3 15.6l1-2.9-1-2.9 2.7-1.6.8-3 3.1.3L12 2zm-1.2 13.2l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z"/></svg>
                  </div>
                  <div class="hf-vsocial-meta">Original Reel · AI Studio</div>
                </div>
              </div>
              <div class="hf-vsocial-follow-btn">Follow</div>
            </div>
            <div class="hf-vsocial-preview">
              <span class="hf-vsocial-kw-pill">#${escHtml(keyword)}</span>
              <span class="hf-vsocial-preview-txt">${escHtml(beat.headlineAccent || beat.headline || ctaUrl)}</span>
            </div>
            <div class="hf-vsocial-actions">
              <div class="hf-vsocial-act-left">
                <span class="hf-vsocial-act-ico is-heart"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg></span>
                <span class="hf-vsocial-act-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>
                <span class="hf-vsocial-act-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></span>
              </div>
              <span class="hf-vsocial-save-btn" aria-label="Save">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              </span>
            </div>
            <div class="hf-vsocial-comment-bar">
              <div class="hf-vsocial-comment-input">
                <span class="hf-vsocial-comment-text"></span><span class="hf-vsocial-caret"></span>
              </div>
              <div class="hf-vsocial-send-btn">Send</div>
            </div>
            <div class="hf-vsocial-cursor" aria-hidden="true">
              <span class="hf-vsocial-cursor-ring"></span>
              <svg viewBox="0 0 24 24" fill="none"><path d="M5 3l14 9-6.2 1.8L10 20 5 3z" fill="#ffffff" stroke="#0a0b0e" stroke-width="1.8" stroke-linejoin="round"/></svg>
            </div>
          </div>
          <div class="hf-vsocial-dm-card">
            <div class="hf-vsocial-dm-ico">${resolveViralCardSvgIcon('rocket', 0)}</div>
            <div class="hf-vsocial-dm-copy">
              <div class="hf-vsocial-dm-kicker">DIRECT LINK YUBORILDI ✓</div>
              <div class="hf-vsocial-dm-url">${escHtml(ctaUrl)}</div>
            </div>
            <span class="hf-vsocial-dm-arrow">→</span>
          </div>
        </div>
      </div>
    `;
  } else if (arch === 'brand_logo_outro') {
    const logoSrc = sanitizeImageSrc(project.userLogoDataUrl || beat.iconDataUrl);
    const titleWords = String(beat.headline || project.title || 'Iportal Studio').trim();
    const monogram = (titleWords[0] || 'I').toUpperCase();
    const urlPill = formatHostname(beat.ctaUrl || beat.subline || 'ai.iportal.uz');
    const kickerOutro = beat.kicker || 'Uning nomi';

    bodyHtml = `
      <div class="hf-viral-stack hf-voutro-stack">
        <div class="hf-voutro-kicker">${escHtml(kickerOutro)}</div>
        <div class="hf-voutro-squircle">
          ${
            logoSrc
              ? `<img class="hf-voutro-logo-img" src="${escHtml(logoSrc)}" alt="" decoding="sync" />`
              : `<span class="hf-voutro-monogram">${escHtml(monogram)}</span>`
          }
        </div>
        <h2 class="hf-viral-headline hf-voutro-name">
          ${splitViralWordsMarkup(titleWords, beat.highlightWord, useFigmaBox)}
          ${beat.headlineAccent ? `<br/><span class="hf-viral-headline-accent">${splitViralWordsMarkup(beat.headlineAccent, beat.highlightWord, useFigmaBox)}</span>` : ''}
        </h2>
        <div class="hf-voutro-url-pill">
          <span>${escHtml(urlPill)}</span>
          <span class="hf-voutro-arrow">→</span>
        </div>
      </div>
    `;
  } else if (arch === 'photo_story_card' || arch === 'video_clip') {
    // Never embed remote <video> tags when disableRemoteVideos is true: render imageDataUrl poster + Ken Burns zoom
    const bgSrc = sanitizeImageSrc(beat.imageDataUrl);
    const videoSrc = !disableRemoteVideos && arch === 'video_clip' ? sanitizeVideoSrc(beat.videoUrl) : '';
    bodyHtml = `
      <div class="hf-viral-stack hf-vmedia-stack">
        <div class="hf-vmedia-frame">
          ${
            bgSrc
              ? `<img class="hf-vmedia-img" src="${escHtml(bgSrc)}" alt="" decoding="sync" />`
              : `<div class="hf-vmedia-fallback"></div>`
          }
          ${
            videoSrc
              ? `<video class="hf-bg-video hf-vmedia-vid" src="${escHtml(videoSrc)}" data-beat-idx="${idx}" playsinline preload="auto" muted onerror="this.style.display='none'"></video>`
              : ''
          }
          <div class="hf-vmedia-scrim"></div>
        </div>
        ${renderHeader(false)}
      </div>
    `;
  } else if (arch === 'timeline_steps') {
    const steps = (
      beat.steps && beat.steps.length > 0
        ? beat.steps
        : [
            { step: '01', title: 'Tahlil', detail: 'Asosiy maqsadni aniqlash' },
            { step: '02', title: 'Tizim', detail: 'Modullarni ulash' },
            { step: '03', title: 'Natija', detail: 'Tezkor eksport' },
          ]
    ).slice(0, 4);
    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vtimeline-list">
          ${steps
            .map(
              (st, sIdx) => `
              <div class="hf-vtimeline-row" data-tstep-idx="${sIdx}">
                <div class="hf-vtimeline-num">${escHtml(st.step || `0${sIdx + 1}`)}</div>
                <div class="hf-vtimeline-body">
                  <div class="hf-vtimeline-title">${escHtml(st.title)}</div>
                  ${st.detail ? `<div class="hf-vtimeline-detail">${escHtml(st.detail)}</div>` : ''}
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (arch === 'kinetic_quote') {
    const qText = beat.headline || beat.narration || project.title;
    bodyHtml = `
      <div class="hf-viral-stack">
        <div class="hf-vquote-card">
          <div class="hf-vquote-bar"></div>
          <div class="hf-vquote-mark">“</div>
          <blockquote class="hf-vquote-text">${splitViralWordsMarkup(qText, beat.quoteHighlight || beat.highlightWord, useFigmaBox)}</blockquote>
          ${beat.subline ? `<div class="hf-vquote-author">— ${escHtml(beat.subline)}</div>` : ''}
        </div>
      </div>
    `;
  } else if (arch === 'comparison_split') {
    const comp = beat.comparison || {
      leftTitle: 'Oldin',
      leftPoints: ['Sekin jarayon', 'Qo‘lda nazorat'],
      rightTitle: 'Yangi tizim',
      rightPoints: ['Avtomatik oqim', 'Aniq natija'],
    };
    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vcomp-grid">
          <div class="hf-vcomp-col is-left">
            <div class="hf-vcomp-head">${escHtml(comp.leftTitle)}</div>
            <ul class="hf-vcomp-list">${(comp.leftPoints || []).slice(0, 3).map((p) => `<li>${escHtml(p)}</li>`).join('')}</ul>
          </div>
          <div class="hf-vcomp-col is-right">
            <div class="hf-vcomp-head">${escHtml(comp.rightTitle)}</div>
            <ul class="hf-vcomp-list">${(comp.rightPoints || []).slice(0, 3).map((p) => `<li>${escHtml(p)}</li>`).join('')}</ul>
          </div>
        </div>
      </div>
    `;
  } else if (arch === 'map_route_flow') {
    const stops = (
      beat.stops && beat.stops.length > 0
        ? beat.stops
        : [
            { name: 'Bosqich 1', tag: 'START', fact: 'Asosiy nuqta' },
            { name: 'Bosqich 2', tag: 'FLOW', fact: 'Tezkor ulanish' },
            { name: 'Bosqich 3', tag: 'END', fact: 'Yakuniy natija' },
          ]
    ).slice(0, 3);
    bodyHtml = `
      <div class="hf-viral-stack">
        ${renderHeader(true)}
        <div class="hf-vtimeline-list">
          ${stops
            .map(
              (st, sIdx) => `
              <div class="hf-vtimeline-row" data-tstep-idx="${sIdx}">
                <div class="hf-vtimeline-num">${sIdx + 1}</div>
                <div class="hf-vtimeline-body">
                  <div class="hf-vtimeline-title">${escHtml(st.name)} ${st.tag ? `<span class="hf-vstop-tag">${escHtml(st.tag)}</span>` : ''}</div>
                  ${st.fact ? `<div class="hf-vtimeline-detail">${escHtml(st.fact)}</div>` : ''}
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  } else {
    // hero_3d_title & default viral hero
    const logoSrc =
      beat.showUserLogo !== false
        ? sanitizeImageSrc(project.userLogoDataUrl || beat.iconDataUrl)
        : '';
    const bgSrc = sanitizeImageSrc(beat.imageDataUrl);
    bodyHtml = `
      ${
        bgSrc
          ? `<div class="hf-vhero-bg-wrap"><img class="hf-vhero-bg-img" src="${escHtml(bgSrc)}" alt="" decoding="sync" /><div class="hf-vhero-bg-scrim"></div></div>`
          : ''
      }
      <div class="hf-viral-stack hf-vhero-stack">
        ${
          logoSrc
            ? `<div class="hf-vhero-squircle"><img src="${escHtml(logoSrc)}" alt="" decoding="sync" /></div>`
            : `<div class="hf-vhero-emblem"><span class="hf-vhero-emblem-core"></span></div>`
        }
        ${renderHeader(false)}
      </div>
    `;
  }

  return `
    <div class="hf-viral-beat-surface ${viralWorld} hf-polarity-${polarity}">
      <div class="hf-viral-bg-fx" aria-hidden="true"></div>
      <div class="hf-viral-grid-fx" aria-hidden="true"></div>
      ${hudHtml}
      <div class="hf-viral-beat-inner">
        ${bodyHtml}
      </div>
      ${footnoteHtml}
    </div>
  `;
}

function renderBeatMarkup(
  beat: StudioBeat,
  idx: number,
  project: StudioProject,
  isPortrait: boolean,
  disableRemoteVideos = true
): string {
  const effectiveTplId = String(beat.templateId || project.templateId || '');
  const viralWorld =
    resolveViralWorldClass(effectiveTplId) ||
    (isViralOnlyArchetype(beat.archetype)
      ? resolveViralWorldClass(project.templateId) || 'hf-viral-tech-dark'
      : '');
  if (viralWorld) {
    const polarity = resolveBeatPolarity(beat, idx, viralWorld);
    return renderViralBeatMarkup(
      beat,
      idx,
      project,
      isPortrait,
      viralWorld,
      polarity,
      disableRemoteVideos
    );
  }
  const tplId = String(project.templateId || '');
  const isBriefing = tplId === 'opus-briefing-board';
  const isArtDeco = tplId === 'opus-art-deco';
  const arch = beat.archetype;
  const kickerHtml = beat.kicker
    ? `<div class="hf-kicker-pill"><span class="hf-kicker-dot"></span><span>${escHtml(beat.kicker)}</span></div>`
    : '';
  const headlineHtml = beat.headline
    ? `<h2 class="hf-headline">${splitWordsMarkup(beat.headline)}${isBriefing ? '<span class="hf-briefing-underline" aria-hidden="true"></span>' : ''}</h2>`
    : '';
  const sublineHtml = beat.subline
    ? `<p class="hf-subline">${escHtml(beat.subline)}</p>`
    : '';
  const artDecoRulesHtml = isArtDeco
    ? '<div class="hf-deco-center-rule hf-deco-rule-top" aria-hidden="true"></div><div class="hf-deco-center-rule hf-deco-rule-bottom" aria-hidden="true"></div>'
    : '';

  if (arch === 'website_showcase') {
    const shotSrc = sanitizeImageSrc(
      isPortrait
        ? beat.siteMobileScreenshotDataUrl || beat.siteScreenshotDataUrl || beat.imageDataUrl
        : beat.siteScreenshotDataUrl || beat.siteMobileScreenshotDataUrl || beat.imageDataUrl
    );
    const displayUrl = formatHostname(beat.siteUrl);
    const deviceHtml = isPortrait
      ? `
        <div class="hf-device-3d hf-iphone-frame">
          <div class="hf-iphone-island">
            <span class="hf-island-cam"></span>
          </div>
          <div class="hf-device-url-bar">
            <span class="hf-url-lock"></span>
            <span class="hf-url-text">${escHtml(displayUrl)}</span>
          </div>
          <div class="hf-device-screen">
            ${
              shotSrc
                ? `<img class="hf-site-shot-img" src="${escHtml(shotSrc)}" alt="${escHtml(displayUrl)}" decoding="sync" />`
                : `<div class="hf-site-fallback"><div class="hf-site-fallback-card">${escHtml(displayUrl)}</div></div>`
            }
            <div class="hf-device-sheen"></div>
            <div class="hf-cursor-dot"><span class="hf-cursor-ripple"></span></div>
          </div>
          <div class="hf-iphone-homebar"></div>
        </div>
      `
      : `
        <div class="hf-device-3d hf-macos-frame">
          <div class="hf-macos-topbar">
            <div class="hf-macos-lights">
              <span class="hf-tl-red"></span>
              <span class="hf-tl-yellow"></span>
              <span class="hf-tl-green"></span>
            </div>
            <div class="hf-device-url-bar">
              <span class="hf-url-lock"></span>
              <span class="hf-url-text">${escHtml(displayUrl)}</span>
            </div>
          </div>
          <div class="hf-device-screen">
            ${
              shotSrc
                ? `<img class="hf-site-shot-img" src="${escHtml(shotSrc)}" alt="${escHtml(displayUrl)}" decoding="sync" />`
                : `<div class="hf-site-fallback"><div class="hf-site-fallback-card">${escHtml(displayUrl)}</div></div>`
            }
            <div class="hf-device-sheen"></div>
            <div class="hf-cursor-dot"><span class="hf-cursor-ripple"></span></div>
          </div>
        </div>
      `;

    return `
      <div class="hf-beat-inner hf-arch-website">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-website-layout">
          <div class="hf-website-copy">
            ${kickerHtml}
            ${headlineHtml}
            ${sublineHtml}
          </div>
          <div class="hf-device-stage">
            ${deviceHtml}
          </div>
        </div>
      </div>
    `;
  }

  if (arch === 'photo_story_card' || arch === 'video_clip') {
    const videoSrc = arch === 'video_clip' ? sanitizeVideoSrc(beat.videoUrl) : '';
    const bgSrc = sanitizeImageSrc(beat.imageDataUrl);
    const svgLayers = renderSvgLayersMarkup(beat);
    const hideSublineForCaptions = project.captionsEnabled !== false;
    return `
      <div class="hf-beat-inner hf-arch-photo">
        ${artDecoRulesHtml}
        ${isBriefing ? '<div class="hf-briefing-tape" aria-hidden="true"></div>' : ''}
        <div class="hf-photo-wrap">
          <div class="hf-video-only-mesh"></div>
          ${
            bgSrc
              ? `<img class="hf-bg-photo" src="${escHtml(bgSrc)}" alt="" decoding="sync" />`
              : ''
          }
          ${
            videoSrc
              ? `<video class="hf-bg-video" src="${escHtml(videoSrc)}" data-beat-idx="${idx}" playsinline preload="auto" muted onerror="this.style.display='none'"></video>`
              : ''
          }
          ${svgLayers ? `<div class="hf-svg-layers-wrap">${svgLayers}</div>` : ''}
          <div class="hf-photo-scrim"></div>
        </div>
        <div class="hf-photo-content">
          ${kickerHtml}
          ${headlineHtml}
          ${hideSublineForCaptions ? '' : sublineHtml}
        </div>
      </div>
    `;
  }

  if (arch === 'bento_metrics') {
    const metrics = (beat.metrics && beat.metrics.length > 0
      ? beat.metrics
      : [
          { value: '99.4%', label: 'Aniqlik', note: 'Real natija' },
          { value: '3.2x', label: 'Tezlik', note: 'Avtomatlashtirilgan' },
          { value: '24/7', label: 'Barqarorlik', note: 'Tizimli nazorat' },
        ]
    ).slice(0, 4);

    const cardsHtml = metrics
      .map(
        (m, mIdx) => `
          <div class="hf-glass-card hf-bento-card" data-bento-idx="${mIdx}">
            <div class="hf-bento-glow"></div>
            <div class="hf-bento-value">${escHtml(m.value)}</div>
            <div class="hf-bento-label">${escHtml(m.label)}</div>
            ${m.note ? `<div class="hf-bento-note">${escHtml(m.note)}</div>` : ''}
          </div>
        `
      )
      .join('');

    return `
      <div class="hf-beat-inner hf-arch-bento">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-center-stack">
          <div class="hf-header-block">
            ${kickerHtml}
            ${headlineHtml}
            ${sublineHtml}
          </div>
          <div class="hf-bento-grid hf-bento-count-${metrics.length}">
            ${cardsHtml}
          </div>
        </div>
      </div>
    `;
  }

  if (arch === 'timeline_steps' || arch === 'isometric_stack') {
    const steps = (beat.steps && beat.steps.length > 0
      ? beat.steps
      : [
          { step: '01', title: 'Tahlil', detail: 'Maqsad va auditoriyani aniqlash' },
          { step: '02', title: 'Qurilish', detail: 'Tizim va dizaynni birlashtirish' },
          { step: '03', title: 'Natija', detail: 'Kuchli o‘sish va eksport' },
        ]
    ).slice(0, 4);

    if (arch === 'isometric_stack') {
      const isoCards = steps
        .map(
          (st, sIdx) => `
            <div class="hf-glass-card hf-iso-card" style="--iso-idx:${sIdx};">
              <div class="hf-iso-badge">${escHtml(st.step || `0${sIdx + 1}`)}</div>
              <div class="hf-iso-body">
                <div class="hf-step-title">${escHtml(st.title)}</div>
                <div class="hf-step-detail">${escHtml(st.detail)}</div>
              </div>
            </div>
          `
        )
        .join('');

      return `
        <div class="hf-beat-inner hf-arch-iso">
          ${artDecoRulesHtml}
          ${renderStructuredBackdrop(beat)}
          <div class="hf-center-stack">
            <div class="hf-header-block">
              ${kickerHtml}
              ${headlineHtml}
              ${sublineHtml}
            </div>
            <div class="hf-iso-stage">
              ${isoCards}
            </div>
          </div>
        </div>
      `;
    }

    const timelineCards = steps
      .map(
        (st, sIdx) => `
          <div class="hf-timeline-item">
            <div class="hf-timeline-node"><span>${escHtml(st.step || `0${sIdx + 1}`)}</span></div>
            <div class="hf-glass-card hf-step-card">
              <div class="hf-step-title">${escHtml(st.title)}</div>
              <div class="hf-step-detail">${escHtml(st.detail)}</div>
            </div>
          </div>
        `
      )
      .join('');

    return `
      <div class="hf-beat-inner hf-arch-timeline">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-center-stack">
          <div class="hf-header-block">
            ${kickerHtml}
            ${headlineHtml}
            ${sublineHtml}
          </div>
          <div class="hf-timeline-track">
            <div class="hf-timeline-line-bg"><div class="hf-timeline-line-fill"></div></div>
            ${timelineCards}
          </div>
        </div>
      </div>
    `;
  }

  if (arch === 'comparison_split') {
    const comp = beat.comparison || {
      leftTitle: 'Oldin',
      leftPoints: ['Sekin jarayon', 'Qo‘lda nazorat'],
      rightTitle: 'Yangi tizim',
      rightPoints: ['Tezkor avtomatika', 'Aniq natija'],
    };

    const renderPoints = (pts: string[], side: 'left' | 'right') =>
      (pts || [])
        .slice(0, 4)
        .map(
          (p) =>
            `<li class="hf-comp-point"><span class="hf-comp-mark hf-comp-mark-${side}"></span><span>${escHtml(p)}</span></li>`
        )
        .join('');

    return `
      <div class="hf-beat-inner hf-arch-comparison">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-center-stack">
          <div class="hf-header-block">
            ${kickerHtml}
            ${headlineHtml}
          </div>
          <div class="hf-comp-grid">
            <div class="hf-glass-card hf-comp-card hf-comp-left">
              <div class="hf-comp-tag">A</div>
              <h3 class="hf-comp-title">${escHtml(comp.leftTitle)}</h3>
              <ul class="hf-comp-list">${renderPoints(comp.leftPoints, 'left')}</ul>
            </div>
            <div class="hf-vs-pill">VS</div>
            <div class="hf-glass-card hf-comp-card hf-comp-right">
              <div class="hf-comp-tag hf-comp-tag-accent">B</div>
              <h3 class="hf-comp-title">${escHtml(comp.rightTitle)}</h3>
              <ul class="hf-comp-list">${renderPoints(comp.rightPoints, 'right')}</ul>
            </div>
          </div>
          ${sublineHtml}
        </div>
      </div>
    `;
  }

  if (arch === 'map_route_flow') {
    const stops = (beat.stops && beat.stops.length > 0
      ? beat.stops
      : [
          { name: 'Toshkent', tag: 'Start', fact: 'Markaziy hab' },
          { name: 'Samarqand', tag: 'Bosqich 2', fact: 'Tezkor tarmoq' },
          { name: 'Buxoro', tag: 'Finish', fact: 'To‘liq qamrov' },
        ]
    ).slice(0, 4);

    const pinsHtml = stops
      .map(
        (st, sIdx) => `
          <div class="hf-map-stop-row">
            <div class="hf-map-pin">
              <span class="hf-map-pin-core">${sIdx + 1}</span>
              <span class="hf-map-pin-ring"></span>
            </div>
            <div class="hf-glass-card hf-stop-card">
              <div class="hf-stop-top">
                <span class="hf-stop-name">${escHtml(st.name)}</span>
                ${st.tag ? `<span class="hf-stop-tag">${escHtml(st.tag)}</span>` : ''}
              </div>
              ${st.fact ? `<div class="hf-stop-fact">${escHtml(st.fact)}</div>` : ''}
            </div>
          </div>
        `
      )
      .join('');

    return `
      <div class="hf-beat-inner hf-arch-map">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-center-stack">
          <div class="hf-header-block">
            ${kickerHtml}
            ${headlineHtml}
            ${sublineHtml}
          </div>
          <div class="hf-map-board">
            <svg class="hf-map-svg" viewBox="0 0 600 420" preserveAspectRatio="none" aria-hidden="true">
              <path
                id="hf-route-bg-${idx}"
                d="M 80 40 C 260 95, 110 190, 290 220 C 460 250, 140 330, 340 385"
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                stroke-width="4"
                stroke-dasharray="10 10"
              />
              <path
                class="hf-route-path"
                id="hf-route-path-${idx}"
                d="M 80 40 C 260 95, 110 190, 290 220 C 460 250, 140 330, 340 385"
                fill="none"
                stroke="var(--accent)"
                stroke-width="5"
                stroke-linecap="round"
                stroke-dasharray="12 10"
              />
            </svg>
            <div class="hf-map-stops">
              ${pinsHtml}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (arch === 'countdown_hook') {
    const cd = beat.countdown || {
      number: '03',
      unit: 'SONIYA',
      label: beat.kicker || 'Asosiy fakt',
    };
    const r = 112;
    const circumference = Math.round(2 * Math.PI * r);

    return `
      <div class="hf-beat-inner hf-arch-countdown">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-center-stack">
          ${kickerHtml}
          <div class="hf-countdown-ring-wrap">
            <svg class="hf-countdown-svg" viewBox="0 0 260 260" aria-hidden="true">
              <circle cx="130" cy="130" r="${r}" class="hf-countdown-ring-track" />
              <circle
                cx="130"
                cy="130"
                r="${r}"
                class="hf-countdown-ring-progress"
                stroke-dasharray="${circumference}"
                stroke-dashoffset="${circumference}"
                data-circumference="${circumference}"
              />
            </svg>
            <div class="hf-countdown-core">
              <div class="hf-countdown-num">${escHtml(cd.number)}</div>
              <div class="hf-countdown-unit">${escHtml(cd.unit)}</div>
            </div>
          </div>
          ${cd.label ? `<div class="hf-countdown-label">${escHtml(cd.label)}</div>` : ''}
          ${headlineHtml}
          ${sublineHtml}
        </div>
      </div>
    `;
  }

  if (arch === 'kinetic_quote') {
    const quoteText = beat.headline || beat.narration || project.title;
    const hl = (beat.quoteHighlight || '').trim();
    let quoteBodyHtml = splitWordsMarkup(quoteText);
    if (hl && quoteText.toLowerCase().includes(hl.toLowerCase())) {
      const escapedWords = quoteText
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => {
          const isMatch = hl
            .toLowerCase()
            .split(/\s+/)
            .some((hw) => hw && w.toLowerCase().includes(hw));
          return `<span class="hf-word-wrap"><span class="hf-word${isMatch ? ' hf-word-highlight' : ''}">${escHtml(w)}</span></span>`;
        })
        .join(' ');
      quoteBodyHtml = escapedWords;
    }

    return `
      <div class="hf-beat-inner hf-arch-quote">
        ${artDecoRulesHtml}
        ${renderStructuredBackdrop(beat)}
        <div class="hf-center-stack">
          ${kickerHtml}
          <div class="hf-glass-card hf-quote-card">
            <div class="hf-quote-accent-bar"></div>
            <div class="hf-quote-mark">“</div>
            <blockquote class="hf-quote-text">${quoteBodyHtml}</blockquote>
            ${beat.subline ? `<div class="hf-quote-author">— ${escHtml(beat.subline)}</div>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  // hero_3d_title & brand_logo_outro (plus safe default for any unknown archetype)
  const userLogo =
    beat.showUserLogo !== false ? sanitizeImageSrc(project.userLogoDataUrl) : '';
  const iconSrc = sanitizeImageSrc(beat.iconDataUrl);
  const hasSvgLayers = Array.isArray(beat.svgLayers) && beat.svgLayers.length > 0;
  const isOutro = arch === 'brand_logo_outro';

  if (isOutro && !userLogo) {
    const ctaText = beat.subline || beat.kicker || project.title || 'Batafsil';
    const kickerText =
      beat.kicker && beat.kicker.trim() && beat.kicker.trim() !== ctaText.trim()
        ? beat.kicker.trim()
        : '';
    const wordmarkText = beat.headline || project.title || 'Iportal Studio';
    return `
      <div class="hf-beat-inner hf-arch-hero hf-is-outro hf-outro-typographic">
        ${artDecoRulesHtml}
        ${beat.imageDataUrl ? renderStructuredBackdrop(beat) : ''}
        <div class="hf-center-stack hf-outro-lockup">
          <div class="hf-outro-hairline"></div>
          ${kickerText ? `<div class="hf-outro-kicker">${escHtml(kickerText)}</div>` : ''}
          <h2 class="hf-headline hf-outro-wordmark">${splitWordsMarkup(wordmarkText)}${isBriefing ? '<span class="hf-briefing-underline" aria-hidden="true"></span>' : ''}</h2>
          ${
            ctaText
              ? `<div class="hf-cta-pill hf-outro-cta"><span>${escHtml(ctaText)}</span><span class="hf-cta-arrow">→</span></div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  let heroVisualHtml = '';
  if (userLogo) {
    heroVisualHtml = `
      <div class="hf-logo-squircle">
        <img class="hf-user-logo-img" src="${escHtml(userLogo)}" alt="${escHtml(project.title)}" decoding="sync" />
      </div>
    `;
  } else if (hasSvgLayers) {
    heroVisualHtml = `
      <div class="hf-hero-svg-parallax">
        ${renderSvgLayersMarkup(beat)}
      </div>
    `;
  } else if (iconSrc) {
    heroVisualHtml = `
      <div class="hf-logo-squircle hf-icon-squircle">
        <img class="hf-icon-badge-img" src="${escHtml(iconSrc)}" alt="" decoding="sync" />
      </div>
    `;
  } else {
    heroVisualHtml = `
      <div class="hf-hero-prism-badge">
        <div class="hf-prism-ring"></div>
        <div class="hf-prism-core"></div>
      </div>
    `;
  }

  const ctaText = isOutro
    ? beat.subline || beat.kicker || project.title || 'Batafsil'
    : beat.kicker || '';

  return `
    <div class="hf-beat-inner hf-arch-hero ${isOutro ? 'hf-is-outro' : ''}">
      ${artDecoRulesHtml}
      ${beat.imageDataUrl ? renderStructuredBackdrop(beat) : hasSvgLayers && !userLogo ? '' : renderStructuredBackdrop(beat)}
      <div class="hf-center-stack">
        ${heroVisualHtml}
        ${!isOutro && kickerHtml ? kickerHtml : ''}
        ${headlineHtml}
        ${sublineHtml}
        ${
          isOutro && ctaText
            ? `<div class="hf-cta-pill"><span>${escHtml(ctaText)}</span><span class="hf-cta-arrow">→</span></div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderOpusWorldBackdropMarkup(opusWorldClass: string): string {
  if (opusWorldClass === 'hf-opus-keynote') {
    return `
      <div class="hf-opus-world-bg hf-opus-keynote-bg" aria-hidden="true">
        <div class="hf-opus-spotlight"></div>
        <div class="hf-opus-spotlight-beam2"></div>
        <div class="hf-opus-keynote-horizon"></div>
      </div>
    `;
  }
  if (opusWorldClass === 'hf-opus-artdeco') {
    return `
      <div class="hf-opus-world-bg hf-opus-artdeco-bg" aria-hidden="true">
        <div class="hf-opus-sunburst"></div>
      </div>
    `;
  }
  if (opusWorldClass === 'hf-opus-radar') {
    return `
      <div class="hf-opus-world-bg hf-opus-radar-bg" aria-hidden="true">
        <div class="hf-opus-radar-rings">
          <div class="hf-opus-radar-ring hf-radar-r1"></div>
          <div class="hf-opus-radar-ring hf-radar-r2"></div>
          <div class="hf-opus-radar-ring hf-radar-r3"></div>
          <div class="hf-opus-radar-ring hf-radar-r4"></div>
          <div class="hf-opus-radar-axis-h"></div>
          <div class="hf-opus-radar-axis-v"></div>
          <div class="hf-opus-radar-sweep"></div>
        </div>
      </div>
    `;
  }
  return '';
}

function renderOpusWorldForegroundMarkup(opusWorldClass: string): string {
  if (opusWorldClass === 'hf-opus-keynote') {
    return `
      <div class="hf-opus-world-fg hf-opus-keynote-fg" aria-hidden="true">
        <svg class="hf-opus-keynote-ticks" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M 2.5 4.8 L 2.5 2.5 L 4.8 2.5 M 95.2 2.5 L 97.5 2.5 L 97.5 4.8 M 2.5 95.2 L 2.5 97.5 L 4.8 97.5 M 95.2 97.5 L 97.5 97.5 L 97.5 95.2" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="0.25" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
    `;
  }
  if (opusWorldClass === 'hf-opus-artdeco') {
    return `
      <div class="hf-opus-world-fg hf-opus-artdeco-fg" aria-hidden="true">
        <div class="hf-opus-deco-frame-outer">
          <span class="hf-deco-corner hf-deco-tl"></span>
          <span class="hf-deco-corner hf-deco-tr"></span>
          <span class="hf-deco-corner hf-deco-bl"></span>
          <span class="hf-deco-corner hf-deco-br"></span>
          <div class="hf-deco-crest hf-deco-crest-top"></div>
          <div class="hf-deco-crest hf-deco-crest-bottom"></div>
        </div>
        <div class="hf-opus-deco-frame-inner"></div>
      </div>
    `;
  }
  if (opusWorldClass === 'hf-opus-lighttable') {
    return `
      <div class="hf-opus-world-fg hf-opus-lighttable-fg" aria-hidden="true">
        <div class="hf-opus-archive-stamp">CAT. // ARCHIVE</div>
        <div class="hf-opus-archive-meta">SLIDE // 35MM · BACKLIT</div>
        <div class="hf-opus-loupe">
          <svg class="hf-opus-loupe-reticle" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="53" fill="none" stroke="rgba(15,23,42,0.16)" stroke-width="1" stroke-dasharray="3 5" />
            <circle cx="60" cy="60" r="36" fill="none" stroke="rgba(15,23,42,0.10)" stroke-width="0.8" />
            <line x1="60" y1="7" x2="60" y2="19" stroke="rgba(220,38,38,0.45)" stroke-width="1.2" />
            <line x1="60" y1="101" x2="60" y2="113" stroke="rgba(220,38,38,0.45)" stroke-width="1.2" />
            <line x1="7" y1="60" x2="19" y2="60" stroke="rgba(220,38,38,0.45)" stroke-width="1.2" />
            <line x1="101" y1="60" x2="113" y2="60" stroke="rgba(220,38,38,0.45)" stroke-width="1.2" />
          </svg>
        </div>
      </div>
    `;
  }
  if (opusWorldClass === 'hf-opus-radar') {
    return `
      <div class="hf-opus-world-fg hf-opus-radar-fg" aria-hidden="true">
        <div class="hf-opus-scanbeam"></div>
        <div class="hf-opus-hud-corner hf-hud-tl"><span>SYS // RADAR.ACTIVE</span><span>FREQ 2.40 GHZ</span></div>
        <div class="hf-opus-hud-corner hf-hud-tr"><span>AZIMUTH 042.8°</span><span>LOCK // NOMINAL</span></div>
        <div class="hf-opus-hud-corner hf-hud-bl"><span>TRK // TELEMETRY</span><span>RNG 120 NM</span></div>
        <div class="hf-opus-hud-corner hf-hud-br"><span>SYNC // 30.0 FPS</span><span>MODE // SCAN</span></div>
      </div>
    `;
  }
  if (opusWorldClass === 'hf-opus-briefing') {
    return `
      <div class="hf-opus-world-fg hf-opus-briefing-fg" aria-hidden="true">
        <div class="hf-opus-window-glare"></div>
        <div class="hf-opus-briefing-tag">BRIEFING // BOARD</div>
      </div>
    `;
  }
  return '';
}

export function buildStudioHyperframesHtml(
  project: StudioProject,
  options?: { disableRemoteVideos?: boolean; isHeadlessFast?: boolean }
): string {
  const effectiveProject: StudioProject = options?.disableRemoteVideos
    ? {
        ...project,
        beats: (project.beats || []).map((b) =>
          b.videoUrl ? { ...b, videoUrl: null } : b
        ),
      }
    : project;
  const dims =
    effectiveProject.width && effectiveProject.height
      ? { width: effectiveProject.width, height: effectiveProject.height }
      : getDimensionsForAspect(effectiveProject.aspectRatio || '9:16');
  project = effectiveProject;
  const W = Math.max(360, Math.round(dims.width));
  const H = Math.max(360, Math.round(dims.height));
  const isPortrait = H > W;
  const isSquare = Math.abs(W - H) < 40;
  const aspectClass = isPortrait
    ? 'hf-portrait'
    : isSquare
      ? 'hf-square'
      : 'hf-landscape';

  const tplId = String(project.templateId || '');
  const projectViralWorld = resolveViralWorldClass(tplId);
  const disableRemoteVideos = Boolean(options?.disableRemoteVideos);
  const isHeadlessFast = Boolean(options?.isHeadlessFast);
  const opusWorldClass =
    tplId === 'opus-dark-keynote'
      ? 'hf-opus-keynote'
      : tplId === 'opus-art-deco'
        ? 'hf-opus-artdeco'
        : tplId === 'opus-archive-lighttable'
          ? 'hf-opus-lighttable'
          : tplId === 'opus-radar-scan'
            ? 'hf-opus-radar'
            : tplId === 'opus-briefing-board'
              ? 'hf-opus-briefing'
              : '';
  const opusBackdropMarkup = renderOpusWorldBackdropMarkup(opusWorldClass);
  const opusForegroundMarkup = renderOpusWorldForegroundMarkup(opusWorldClass);

  const palette = project.palette || {
    ground: '#07111f',
    groundAlt: '#0e2038',
    ink: '#f8fafc',
    muted: '#bae6fd',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.22)',
  };

  const beats = Array.isArray(project.beats) ? project.beats : [];
  const safeBeats: StudioBeat[] =
    beats.length > 0
      ? beats
      : [
          {
            id: 'fallback-1',
            role: 'hook',
            archetype: 'hero_3d_title',
            durationSec: 4,
            transition: 'iris',
            cameraMove: 'push-in',
            kicker: 'Iportal Studio',
            headline: project.title || 'HyperFrames Pro',
            subline: project.narrativeSummary || '',
            narration: project.narrativeSummary || project.title || '',
          },
        ];

  const beatMeta: Array<{
    idx: number;
    archetype: string;
    transition: string;
    cameraMove: string;
    startSec: number;
    durationSec: number;
    narration: string;
    audioDurationSec: number;
    hideCaption: boolean;
    isViral: boolean;
    viralWorld: string;
    polarity: 'dark' | 'light';
    highlightWord: string;
    terminalLines: string[];
    odometerTarget: string;
    matrixTotal: number;
    matrixActive: number;
    ctaKeyword: string;
  }> = [];

  let cursor = 0;
  let anyViralBeat = Boolean(projectViralWorld);
  for (let i = 0; i < safeBeats.length; i++) {
    const b = safeBeats[i];
    const dur = Math.max(1.2, Math.min(20, Number(b.durationSec) || 4));
    const effTpl = String(b.templateId || project.templateId || '');
    const effWorld =
      resolveViralWorldClass(effTpl) ||
      (isViralOnlyArchetype(b.archetype)
        ? projectViralWorld || 'hf-viral-tech-dark'
        : '');
    const isViral = Boolean(effWorld);
    if (isViral) anyViralBeat = true;
    const polarity = resolveBeatPolarity(b, i, effWorld);
    const odometerTarget =
      b.archetype === 'bento_metrics'
        ? String((b.metrics && b.metrics[0]?.value) || '45s')
        : b.archetype === 'countdown_hook'
          ? String(b.countdown?.number || (b.metrics && b.metrics[0]?.value) || '03')
          : '';
    const terminalLines =
      b.terminalLines && b.terminalLines.length > 0
        ? b.terminalLines.slice(0, 5)
        : [
            '$ npx create-iportal-studio@latest',
            '✓ Engine: 60fps Canvas + FFmpeg ready',
            '✓ Sync: Uzbek TTS & karaoke captions',
            '✓ Exported MP4 → ai.iportal.uz',
          ];

    beatMeta.push({
      idx: i,
      archetype: b.archetype || 'hero_3d_title',
      transition: b.transition || 'blur-swap',
      cameraMove: b.cameraMove || 'push-in',
      startSec: cursor,
      durationSec: dur,
      narration: String(b.narration || ''),
      audioDurationSec: Number(b.audioDurationSec) || dur,
      hideCaption: Boolean(b.hideCaption),
      isViral,
      viralWorld: effWorld,
      polarity,
      highlightWord: String(b.highlightWord || ''),
      terminalLines,
      odometerTarget,
      matrixTotal: Math.max(8, Math.min(32, Number(b.matrixConfig?.total) || 24)),
      matrixActive: Math.max(1, Math.min(32, Number(b.matrixConfig?.active) || 6)),
      ctaKeyword: String(b.ctaKeyword || 'STUDIO').trim(),
    });
    cursor += dur;
  }
  const totalDuration = Math.max(1.5, Math.min(MAX_RENDER_DURATION_SEC, cursor));

  const defaultViralCaptionStyle =
    projectViralWorld === 'hf-viral-polarity' || projectViralWorld === 'hf-viral-paper'
      ? 'figma-highlight'
      : projectViralWorld
        ? 'viral-karaoke'
        : 'karaoke-pill';

  const captionsConfig = {
    enabled: project.captionsEnabled !== false,
    style: project.captionStyle || defaultViralCaptionStyle,
    position: project.captionPosition || 'bottom',
    scale: Number(project.captionScale) || 1,
    color: project.captionColor || palette.accent || '#38bdf8',
    uppercase: Boolean(project.captionUppercase),
  };

  const gsapCode = getBundledGsapJs();
  const beatsMarkup = safeBeats
    .map(
      (b, idx) => `
      <section class="hf-beat${beatMeta[idx]?.isViral ? ' hf-beat-is-viral' : ''}" data-beat-idx="${idx}" style="z-index:${10 + idx};">
        <div class="hf-beat-camera">
          ${renderBeatMarkup(b, idx, project, isPortrait, disableRemoteVideos)}
        </div>
      </section>
    `
    )
    .join('\n');

  const unit = Math.min(W, H) / 100;
  const isViralCaptionZone =
    anyViralBeat ||
    captionsConfig.style === 'viral-karaoke' ||
    captionsConfig.style === 'figma-highlight';
  const captionBottomOffset = isViralCaptionZone
    ? Math.round(H * 0.11)
    : isPortrait
      ? Math.round(H * 0.085)
      : Math.round(H * 0.075);
  const captionTopOffset = isPortrait ? Math.round(H * 0.11) : Math.round(H * 0.09);

  return `<!DOCTYPE html>
<html lang="${escHtml(project.language || 'uz')}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(project.title || 'HyperFrames Studio')}</title>
  <style>
    :root {
      --W: ${W}px;
      --H: ${H}px;
      --u: ${unit.toFixed(2)}px;
      --ground: ${escHtml(palette.ground)};
      --ground-alt: ${escHtml(palette.groundAlt)};
      --ink: ${escHtml(palette.ink)};
      --muted: ${escHtml(palette.muted)};
      --accent: ${escHtml(palette.accent)};
      --accent-soft: ${escHtml(palette.accentSoft)};
      --cap-color: ${escHtml(captionsConfig.color)};
      --cap-scale: ${captionsConfig.scale};
      --font-sans: 'Inter', 'SF Pro Display', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      --font-serif: 'Playfair Display', Georgia, 'Times New Roman', serif;
    }

    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #03050a;
      font-family: var(--font-sans);
      color: var(--ink);
      -webkit-font-smoothing: antialiased;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    #hf-viewport-wrap {
      width: var(--W);
      height: var(--H);
      position: relative;
      transform-origin: center center;
      flex-shrink: 0;
    }

    #hf-stage {
      position: relative;
      width: var(--W);
      height: var(--H);
      overflow: hidden;
      background:
        radial-gradient(110% 85% at 15% 15%, var(--accent-soft) 0%, transparent 55%),
        radial-gradient(95% 95% at 85% 85%, color-mix(in srgb, var(--accent) 18%, transparent) 0%, transparent 60%),
        linear-gradient(148deg, var(--ground) 0%, var(--ground-alt) 52%, var(--ground) 100%);
    }

    /* Ambient Glowing Orbs */
    .hf-orb {
      position: absolute;
      border-radius: 999px;
      filter: blur(calc(var(--u) * 9.5));
      opacity: 0.48;
      pointer-events: none;
      z-index: 1;
      will-change: transform;
    }
    .hf-orb-1 {
      width: calc(var(--u) * 54);
      height: calc(var(--u) * 54);
      top: -12%;
      left: -10%;
      background: radial-gradient(circle, var(--accent) 0%, transparent 72%);
    }
    .hf-orb-2 {
      width: calc(var(--u) * 48);
      height: calc(var(--u) * 48);
      bottom: -14%;
      right: -12%;
      background: radial-gradient(circle, var(--accent-soft) 0%, var(--accent) 25%, transparent 74%);
      opacity: 0.36;
    }
    .hf-orb-3 {
      width: calc(var(--u) * 34);
      height: calc(var(--u) * 34);
      top: 42%;
      left: 55%;
      background: radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 70%);
      opacity: 0.22;
    }

    /* Subtle mesh grid */
    .hf-mesh-grid {
      position: absolute;
      inset: 0;
      z-index: 2;
      pointer-events: none;
      opacity: 0.08;
      background-image:
        linear-gradient(to right, rgba(255,255,255,0.16) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255,255,255,0.16) 1px, transparent 1px);
      background-size: calc(var(--u) * 6.5) calc(var(--u) * 6.5);
      mask-image: radial-gradient(ellipse at center, rgba(0,0,0,0.9) 20%, transparent 80%);
    }

    /* Fractal-noise film grain overlay */
    .hf-grain-overlay {
      position: absolute;
      inset: 0;
      z-index: 95;
      pointer-events: none;
      opacity: 0.045;
      mix-blend-mode: overlay;
    }

    /* Top progress bar */
    .hf-progress-track {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 4px;
      background: rgba(255, 255, 255, 0.12);
      z-index: 98;
      pointer-events: none;
    }
    #hf-progress-fill {
      width: 100%;
      height: 100%;
      transform-origin: left center;
      transform: scaleX(0);
      background: linear-gradient(90deg, var(--accent), #ffffff);
      box-shadow: 0 0 12px var(--accent);
    }

    .hf-watermark {
      position: absolute;
      top: calc(var(--u) * 2.4);
      right: calc(var(--u) * 2.8);
      z-index: 92;
      font-size: calc(var(--u) * 1.75);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: rgba(255, 255, 255, 0.45);
      pointer-events: none;
    }

    /* Beats layer */
    #hf-beats-root {
      position: absolute;
      inset: 0;
      z-index: 10;
    }

    .hf-beat {
      position: absolute;
      inset: 0;
      overflow: hidden;
      visibility: hidden;
      opacity: 0;
      will-change: transform, opacity, clip-path, filter;
    }
    .hf-beat:first-child {
      visibility: visible;
      opacity: 1;
    }

    .hf-beat-camera {
      position: absolute;
      inset: 0;
      perspective: 1400px;
      transform-style: preserve-3d;
      will-change: transform;
    }

    .hf-beat-inner {
      position: relative;
      width: 100%;
      height: 100%;
      padding: calc(var(--u) * 6) calc(var(--u) * 5.2);
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
    }
    .hf-portrait .hf-beat-inner {
      padding: calc(var(--u) * 9.5) calc(var(--u) * 5.2) calc(var(--u) * 17);
    }

    /* Structured backdrop + SVG layers */
    .hf-struct-bg-wrap {
      position: absolute;
      inset: -4%;
      z-index: 0;
      overflow: hidden;
      pointer-events: none;
    }
    .hf-struct-bg-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.24;
      filter: blur(2px) saturate(1.15);
      transform: scale(1.06);
    }
    .hf-struct-bg-scrim {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, rgba(0,0,0,0.22) 0%, var(--ground) 88%);
    }

    .hf-svg-layers-wrap {
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hf-svg-layer {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      will-change: transform, opacity;
    }
    .hf-svg-layer-0 { opacity: 0.55; object-fit: cover; }
    .hf-svg-layer-1 { opacity: 0.92; padding: calc(var(--u) * 6); }
    .hf-svg-layer-2 { opacity: 0.85; padding: calc(var(--u) * 4); }

    .hf-center-stack {
      position: relative;
      z-index: 5;
      width: 100%;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: calc(var(--u) * 2.4);
    }

    .hf-header-block {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(var(--u) * 1.4);
      max-width: 92%;
    }

    /* Typography */
    .hf-kicker-pill {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--u) * 1.0);
      padding: calc(var(--u) * 0.9) calc(var(--u) * 2.1);
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.18);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      font-size: calc(var(--u) * 1.95);
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink);
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.24);
    }
    .hf-kicker-dot {
      width: calc(var(--u) * 1.05);
      height: calc(var(--u) * 1.05);
      border-radius: 999px;
      background: var(--accent);
      box-shadow: 0 0 12px var(--accent);
      flex-shrink: 0;
    }

    .hf-headline {
      font-weight: 800;
      letter-spacing: -0.032em;
      line-height: 1.05;
      color: var(--ink);
      text-wrap: balance;
      word-break: break-word;
      text-shadow: 0 6px 28px rgba(0, 0, 0, 0.35);
    }
    .hf-portrait .hf-headline { font-size: calc(var(--u) * 6.4); }
    .hf-landscape .hf-headline { font-size: calc(var(--u) * 5.8); }
    .hf-square .hf-headline { font-size: calc(var(--u) * 5.6); }

    .hf-word-wrap {
      display: inline-block;
      overflow: hidden;
      vertical-align: bottom;
      padding-bottom: 0.06em;
    }
    .hf-word {
      display: inline-block;
      will-change: transform, opacity;
    }
    .hf-word-highlight {
      color: var(--accent);
      text-shadow: 0 0 24px var(--accent-soft);
    }

    .hf-subline {
      font-weight: 500;
      line-height: 1.42;
      color: var(--muted);
      max-width: 86%;
      text-wrap: balance;
    }
    .hf-portrait .hf-subline { font-size: calc(var(--u) * 2.55); }
    .hf-landscape .hf-subline { font-size: calc(var(--u) * 2.35); }
    .hf-square .hf-subline { font-size: calc(var(--u) * 2.35); }

    /* Shared Glassmorphism Card */
    .hf-glass-card {
      position: relative;
      background: linear-gradient(145deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.04) 100%);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: calc(var(--u) * 2.6);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow:
        0 20px 50px rgba(0, 0, 0, 0.36),
        inset 0 1px 0 rgba(255, 255, 255, 0.22);
      overflow: hidden;
    }

    /* 1. WEBSITE SHOWCASE (3D Device + Live Scroll + Sheen + Cursor Ripple) */
    .hf-website-layout {
      position: relative;
      z-index: 5;
      width: 100%;
      height: 100%;
      display: flex;
      gap: calc(var(--u) * 3.5);
      align-items: center;
      justify-content: center;
    }
    .hf-portrait .hf-website-layout {
      flex-direction: column;
      justify-content: space-between;
      padding-top: calc(var(--u) * 1.5);
    }
    .hf-landscape .hf-website-layout {
      flex-direction: row;
      justify-content: space-between;
    }
    .hf-square .hf-website-layout {
      flex-direction: column;
      justify-content: center;
      gap: calc(var(--u) * 2.5);
    }

    .hf-website-copy {
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.5);
    }
    .hf-portrait .hf-website-copy,
    .hf-square .hf-website-copy {
      align-items: center;
      text-align: center;
    }
    .hf-portrait .hf-website-copy .hf-headline { font-size: calc(var(--u) * 5.0); }
    .hf-landscape .hf-website-copy {
      width: 38%;
      align-items: flex-start;
      text-align: left;
    }
    .hf-landscape .hf-website-copy .hf-headline { font-size: calc(var(--u) * 4.7); }
    .hf-landscape .hf-website-copy .hf-subline { max-width: 100%; }

    .hf-device-stage {
      perspective: 1400px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hf-device-3d {
      position: relative;
      transform-style: preserve-3d;
      will-change: transform, opacity;
      box-shadow:
        0 35px 80px rgba(0, 0, 0, 0.58),
        0 0 0 1px rgba(255, 255, 255, 0.16),
        0 0 42px var(--accent-soft);
    }

    /* iPhone 16 Pro (Portrait) */
    .hf-iphone-frame {
      width: calc(var(--u) * 54);
      height: calc(var(--u) * 104);
      border-radius: calc(var(--u) * 6.8);
      padding: calc(var(--u) * 1.7);
      background: linear-gradient(145deg, #2c313c 0%, #101319 50%, #242934 100%);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 0.9);
      transform: rotateY(-8deg) rotateX(4deg);
    }
    .hf-iphone-island {
      position: absolute;
      top: calc(var(--u) * 2.5);
      left: 50%;
      transform: translateX(-50%);
      width: calc(var(--u) * 15);
      height: calc(var(--u) * 3.4);
      border-radius: 999px;
      background: #050608;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding-right: calc(var(--u) * 1.1);
      box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08);
    }
    .hf-island-cam {
      width: calc(var(--u) * 1.4);
      height: calc(var(--u) * 1.4);
      border-radius: 999px;
      background: radial-gradient(circle, #38bdf8 0%, #0b162a 65%);
    }
    .hf-iphone-homebar {
      position: absolute;
      bottom: calc(var(--u) * 2.4);
      left: 50%;
      transform: translateX(-50%);
      width: calc(var(--u) * 18);
      height: calc(var(--u) * 0.7);
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.55);
      z-index: 10;
    }

    /* macOS Browser Window (Landscape / Square) */
    .hf-macos-frame {
      width: calc(var(--u) * 96);
      height: calc(var(--u) * 66);
      border-radius: calc(var(--u) * 2.4);
      background: #131722;
      border: 1px solid rgba(255, 255, 255, 0.2);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transform: rotateY(-9deg) rotateX(4deg);
    }
    .hf-square .hf-macos-frame {
      width: calc(var(--u) * 76);
      height: calc(var(--u) * 48);
    }
    .hf-macos-topbar {
      height: calc(var(--u) * 5.2);
      background: rgba(255, 255, 255, 0.06);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      display: flex;
      align-items: center;
      padding: 0 calc(var(--u) * 2.0);
      gap: calc(var(--u) * 2.0);
      flex-shrink: 0;
    }
    .hf-macos-lights {
      display: flex;
      gap: calc(var(--u) * 0.9);
    }
    .hf-macos-lights span {
      width: calc(var(--u) * 1.4);
      height: calc(var(--u) * 1.4);
      border-radius: 999px;
      display: block;
    }
    .hf-tl-red { background: #ff5f57; }
    .hf-tl-yellow { background: #febc2e; }
    .hf-tl-green { background: #28c840; }

    .hf-device-url-bar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: calc(var(--u) * 0.8);
      background: rgba(0, 0, 0, 0.42);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 999px;
      padding: calc(var(--u) * 0.55) calc(var(--u) * 1.8);
      font-size: calc(var(--u) * 1.55);
      color: rgba(255, 255, 255, 0.82);
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .hf-iphone-frame .hf-device-url-bar {
      margin-top: calc(var(--u) * 4.9);
      align-self: center;
      max-width: 82%;
      z-index: 6;
    }
    .hf-macos-topbar .hf-device-url-bar {
      flex: 1;
      max-width: 65%;
      margin: 0 auto;
    }
    .hf-url-lock {
      width: calc(var(--u) * 1.0);
      height: calc(var(--u) * 1.0);
      border-radius: 999px;
      background: #22c55e;
      flex-shrink: 0;
    }

    .hf-device-screen {
      position: relative;
      flex: 1;
      width: 100%;
      overflow: hidden;
      background: #0b101b;
    }
    .hf-iphone-frame .hf-device-screen {
      border-radius: calc(var(--u) * 4.6);
    }
    .hf-site-shot-img {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: auto;
      min-height: 100%;
      object-fit: cover;
      object-position: top center;
      will-change: transform;
    }
    .hf-site-fallback {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, var(--ground-alt), var(--ground));
      padding: calc(var(--u) * 3);
    }
    .hf-site-fallback-card {
      padding: calc(var(--u) * 2.5) calc(var(--u) * 3.5);
      border-radius: calc(var(--u) * 2);
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.16);
      font-size: calc(var(--u) * 2.4);
      font-weight: 700;
    }

    .hf-device-sheen {
      position: absolute;
      inset: -40%;
      background: linear-gradient(
        118deg,
        transparent 38%,
        rgba(255, 255, 255, 0.22) 50%,
        transparent 62%
      );
      transform: translateX(-80%);
      pointer-events: none;
      z-index: 6;
    }
    .hf-cursor-dot {
      position: absolute;
      top: 42%;
      left: 52%;
      width: calc(var(--u) * 2.2);
      height: calc(var(--u) * 2.2);
      border-radius: 999px;
      background: #ffffff;
      border: 3px solid var(--accent);
      box-shadow: 0 0 18px var(--accent);
      z-index: 8;
      pointer-events: none;
    }
    .hf-cursor-ripple {
      position: absolute;
      inset: -12px;
      border-radius: 999px;
      border: 2px solid var(--accent);
      opacity: 0;
    }

    /* 2. PHOTO STORY CARD & VIDEO CLIP */
    .hf-arch-photo {
      padding: 0 !important;
      justify-content: flex-end;
      align-items: flex-start;
    }
    .hf-photo-wrap {
      position: absolute;
      inset: 0;
      overflow: hidden;
      z-index: 1;
    }
    .hf-bg-photo,
    .hf-bg-video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      will-change: transform;
      transform: scale(1.06);
    }
    .hf-video-only-mesh {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      background:
        radial-gradient(circle at 28% 28%, var(--accent-soft) 0%, transparent 55%),
        radial-gradient(circle at 75% 70%, color-mix(in srgb, var(--accent) 28%, transparent) 0%, transparent 55%),
        linear-gradient(135deg, var(--ground) 0%, var(--ground-alt) 100%);
    }
    .hf-photo-scrim {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at 50% 45%, transparent 38%, rgba(4, 7, 15, 0.42) 100%),
        linear-gradient(
          180deg,
          rgba(4, 7, 15, 0.14) 0%,
          rgba(4, 7, 15, 0.40) 48%,
          rgba(4, 7, 15, 0.90) 100%
        );
      z-index: 2;
    }
    .hf-photo-content {
      position: relative;
      z-index: 6;
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-align: left;
      gap: calc(var(--u) * 1.8);
      padding: calc(var(--u) * 6.5) calc(var(--u) * 5.8);
    }
    .hf-portrait .hf-photo-content {
      padding-bottom: calc(var(--u) * 20);
    }
    .hf-captions-on .hf-arch-photo .hf-subline {
      display: none;
    }
    .hf-captions-on.hf-portrait .hf-photo-content {
      padding-bottom: 240px;
    }
    .hf-captions-on.hf-landscape .hf-photo-content {
      padding-bottom: 140px;
    }
    .hf-captions-on.hf-square .hf-photo-content {
      padding-bottom: 190px;
    }
    .hf-photo-content .hf-subline {
      max-width: 92%;
    }

    /* 3. BENTO METRICS */
    .hf-bento-grid {
      width: 100%;
      display: grid;
      gap: calc(var(--u) * 2.2);
      margin-top: calc(var(--u) * 1.2);
    }
    .hf-portrait .hf-bento-grid {
      grid-template-columns: repeat(2, 1fr);
    }
    .hf-portrait .hf-bento-count-3 .hf-bento-card:first-child {
      grid-column: span 2;
    }
    .hf-landscape .hf-bento-grid {
      grid-template-columns: repeat(3, 1fr);
    }
    .hf-landscape .hf-bento-count-4 {
      grid-template-columns: repeat(4, 1fr);
    }
    .hf-landscape .hf-bento-count-2 {
      grid-template-columns: repeat(2, 1fr);
      max-width: 78%;
    }
    .hf-square .hf-bento-grid {
      grid-template-columns: repeat(2, 1fr);
      max-width: 88%;
    }
    .hf-bento-card {
      padding: calc(var(--u) * 3.0) calc(var(--u) * 2.6);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-align: left;
      gap: calc(var(--u) * 0.9);
      border-color: color-mix(in srgb, var(--accent) 42%, rgba(255,255,255,0.18));
    }
    .hf-bento-glow {
      position: absolute;
      top: -30%;
      right: -20%;
      width: calc(var(--u) * 18);
      height: calc(var(--u) * 18);
      border-radius: 999px;
      background: radial-gradient(circle, var(--accent-soft) 0%, transparent 72%);
      pointer-events: none;
    }
    .hf-bento-value {
      font-size: calc(var(--u) * 5.6);
      font-weight: 900;
      letter-spacing: -0.04em;
      line-height: 1.0;
      background: linear-gradient(135deg, #ffffff 10%, var(--accent) 95%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .hf-bento-label {
      font-size: calc(var(--u) * 2.25);
      font-weight: 700;
      color: var(--ink);
    }
    .hf-bento-note {
      font-size: calc(var(--u) * 1.75);
      color: var(--muted);
      line-height: 1.35;
    }

    /* 4. TIMELINE STEPS & ISOMETRIC STACK */
    .hf-timeline-track {
      position: relative;
      width: 100%;
      max-width: calc(var(--u) * 92);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 2.0);
      margin-top: calc(var(--u) * 1.2);
    }
    .hf-timeline-line-bg {
      position: absolute;
      top: calc(var(--u) * 3.0);
      bottom: calc(var(--u) * 3.0);
      left: calc(var(--u) * 3.1);
      width: 3px;
      background: rgba(255, 255, 255, 0.14);
      border-radius: 999px;
      overflow: hidden;
    }
    .hf-timeline-line-fill {
      width: 100%;
      height: 100%;
      background: linear-gradient(180deg, var(--accent), #ffffff);
      box-shadow: 0 0 14px var(--accent);
      transform-origin: top center;
      transform: scaleY(0);
    }
    .hf-timeline-item {
      position: relative;
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 2.4);
      z-index: 2;
    }
    .hf-timeline-node {
      width: calc(var(--u) * 6.4);
      height: calc(var(--u) * 6.4);
      border-radius: 999px;
      background: var(--ground-alt);
      border: 2px solid var(--accent);
      box-shadow: 0 0 22px var(--accent-soft);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: calc(var(--u) * 2.0);
      font-weight: 800;
      color: var(--accent);
      flex-shrink: 0;
    }
    .hf-step-card {
      flex: 1;
      padding: calc(var(--u) * 2.2) calc(var(--u) * 2.8);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 0.55);
    }
    .hf-step-title {
      font-size: calc(var(--u) * 2.45);
      font-weight: 700;
      color: var(--ink);
    }
    .hf-step-detail {
      font-size: calc(var(--u) * 1.9);
      color: var(--muted);
      line-height: 1.35;
    }

    /* Isometric Stack */
    .hf-iso-stage {
      width: 100%;
      max-width: calc(var(--u) * 84);
      perspective: 1200px;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.8);
      margin-top: calc(var(--u) * 1.2);
      transform-style: preserve-3d;
    }
    .hf-iso-card {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 2.2);
      padding: calc(var(--u) * 2.2) calc(var(--u) * 2.8);
      text-align: left;
      transform: rotateX(12deg) rotateY(-8deg) skewY(1.5deg);
      border-left: 4px solid var(--accent);
      box-shadow:
        12px 18px 40px rgba(0, 0, 0, 0.45),
        inset 0 1px 0 rgba(255, 255, 255, 0.25);
    }
    .hf-iso-badge {
      padding: calc(var(--u) * 0.9) calc(var(--u) * 1.6);
      border-radius: calc(var(--u) * 1.2);
      background: var(--accent-soft);
      border: 1px solid var(--accent);
      font-size: calc(var(--u) * 2.0);
      font-weight: 800;
      color: var(--ink);
      flex-shrink: 0;
    }
    .hf-iso-body {
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 0.45);
    }

    /* 5. COMPARISON SPLIT */
    .hf-comp-grid {
      position: relative;
      width: 100%;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: calc(var(--u) * 2.4);
      align-items: stretch;
      margin-top: calc(var(--u) * 1.0);
    }
    .hf-comp-card {
      padding: calc(var(--u) * 3.0) calc(var(--u) * 2.6);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.6);
    }
    .hf-comp-right {
      border-color: var(--accent);
      box-shadow: 0 22px 54px rgba(0,0,0,0.42), 0 0 32px var(--accent-soft);
    }
    .hf-comp-tag {
      width: calc(var(--u) * 4.2);
      height: calc(var(--u) * 4.2);
      border-radius: calc(var(--u) * 1.2);
      background: rgba(255, 255, 255, 0.12);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: calc(var(--u) * 2.0);
    }
    .hf-comp-tag-accent {
      background: var(--accent);
      color: #050811;
    }
    .hf-comp-title {
      font-size: calc(var(--u) * 2.75);
      font-weight: 800;
      color: var(--ink);
    }
    .hf-comp-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.2);
    }
    .hf-comp-point {
      display: flex;
      align-items: flex-start;
      gap: calc(var(--u) * 1.1);
      font-size: calc(var(--u) * 1.95);
      line-height: 1.35;
      color: var(--muted);
    }
    .hf-comp-mark {
      width: calc(var(--u) * 1.2);
      height: calc(var(--u) * 1.2);
      border-radius: 999px;
      margin-top: calc(var(--u) * 0.65);
      flex-shrink: 0;
    }
    .hf-comp-mark-left { background: rgba(255, 255, 255, 0.35); }
    .hf-comp-mark-right { background: var(--accent); box-shadow: 0 0 10px var(--accent); }

    .hf-vs-pill {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      z-index: 8;
      width: calc(var(--u) * 7.4);
      height: calc(var(--u) * 7.4);
      border-radius: 999px;
      background: linear-gradient(135deg, var(--accent), #ffffff);
      color: #050811;
      font-size: calc(var(--u) * 2.4);
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 0 32px var(--accent), 0 10px 26px rgba(0, 0, 0, 0.5);
    }

    /* 6. MAP ROUTE FLOW */
    .hf-map-board {
      position: relative;
      width: 100%;
      max-width: calc(var(--u) * 90);
      padding: calc(var(--u) * 1.6) 0;
    }
    .hf-map-svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 1;
      opacity: 0.72;
      pointer-events: none;
    }
    .hf-map-stops {
      position: relative;
      z-index: 3;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.9);
    }
    .hf-map-stop-row {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 2.2);
    }
    .hf-map-pin {
      position: relative;
      width: calc(var(--u) * 5.8);
      height: calc(var(--u) * 5.8);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hf-map-pin-core {
      position: relative;
      z-index: 2;
      width: calc(var(--u) * 4.4);
      height: calc(var(--u) * 4.4);
      border-radius: 999px;
      background: var(--accent);
      color: #050811;
      font-weight: 900;
      font-size: calc(var(--u) * 2.0);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 0 18px var(--accent);
    }
    .hf-map-pin-ring {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      border: 2px solid var(--accent);
      opacity: 0.45;
    }
    .hf-stop-card {
      flex: 1;
      padding: calc(var(--u) * 2.0) calc(var(--u) * 2.6);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 0.45);
    }
    .hf-stop-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--u) * 1.2);
    }
    .hf-stop-name {
      font-size: calc(var(--u) * 2.4);
      font-weight: 800;
      color: var(--ink);
    }
    .hf-stop-tag {
      padding: calc(var(--u) * 0.35) calc(var(--u) * 1.2);
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1px solid var(--accent);
      font-size: calc(var(--u) * 1.5);
      font-weight: 700;
      color: var(--ink);
    }
    .hf-stop-fact {
      font-size: calc(var(--u) * 1.85);
      color: var(--muted);
    }

    /* 7. COUNTDOWN HOOK */
    .hf-countdown-ring-wrap {
      position: relative;
      width: calc(var(--u) * 34);
      height: calc(var(--u) * 34);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: calc(var(--u) * 1.0) 0;
    }
    .hf-countdown-svg {
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
    }
    .hf-countdown-ring-track {
      fill: none;
      stroke: rgba(255, 255, 255, 0.12);
      stroke-width: 12;
    }
    .hf-countdown-ring-progress {
      fill: none;
      stroke: var(--accent);
      stroke-width: 12;
      stroke-linecap: round;
      filter: drop-shadow(0 0 14px var(--accent));
    }
    .hf-countdown-core {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .hf-countdown-num {
      font-size: calc(var(--u) * 9.5);
      font-weight: 900;
      line-height: 0.95;
      letter-spacing: -0.04em;
      color: var(--ink);
      text-shadow: 0 0 28px var(--accent-soft);
    }
    .hf-countdown-unit {
      font-size: calc(var(--u) * 1.9);
      font-weight: 800;
      letter-spacing: 0.14em;
      color: var(--accent);
      margin-top: calc(var(--u) * 0.6);
    }
    .hf-countdown-label {
      font-size: calc(var(--u) * 2.2);
      font-weight: 700;
      color: var(--muted);
    }

    /* 8. KINETIC QUOTE */
    .hf-quote-card {
      width: 100%;
      max-width: calc(var(--u) * 86);
      padding: calc(var(--u) * 4.5) calc(var(--u) * 4.6) calc(var(--u) * 4.5) calc(var(--u) * 5.6);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 2.0);
    }
    .hf-quote-accent-bar {
      position: absolute;
      left: 0;
      top: calc(var(--u) * 3.2);
      bottom: calc(var(--u) * 3.2);
      width: calc(var(--u) * 1.0);
      border-radius: 0 999px 999px 0;
      background: linear-gradient(180deg, var(--accent), #ffffff);
      box-shadow: 0 0 20px var(--accent);
      transform-origin: top center;
    }
    .hf-quote-mark {
      font-family: var(--font-serif);
      font-size: calc(var(--u) * 8.5);
      line-height: 0.6;
      color: var(--accent);
      opacity: 0.85;
    }
    .hf-quote-text {
      font-family: var(--font-serif);
      font-size: calc(var(--u) * 4.2);
      font-weight: 700;
      line-height: 1.24;
      color: var(--ink);
      letter-spacing: -0.015em;
    }
    .hf-quote-author {
      font-size: calc(var(--u) * 2.0);
      font-weight: 600;
      color: var(--muted);
    }

    /* 9. HERO 3D TITLE & BRAND LOGO OUTRO */
    .hf-logo-squircle {
      width: calc(var(--u) * 19);
      height: calc(var(--u) * 19);
      border-radius: calc(var(--u) * 4.4);
      background: linear-gradient(145deg, rgba(255,255,255,0.16), rgba(255,255,255,0.05));
      border: 1px solid rgba(255, 255, 255, 0.24);
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      padding: calc(var(--u) * 2.2);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow:
        0 24px 60px rgba(0, 0, 0, 0.45),
        0 0 38px var(--accent-soft),
        inset 0 1px 0 rgba(255, 255, 255, 0.35);
    }
    .hf-user-logo-img,
    .hf-icon-badge-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      border-radius: calc(var(--u) * 2.4);
    }
    .hf-hero-svg-parallax {
      position: relative;
      width: calc(var(--u) * 34);
      height: calc(var(--u) * 24);
    }
    .hf-hero-prism-badge {
      position: relative;
      width: calc(var(--u) * 16);
      height: calc(var(--u) * 16);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hf-prism-ring {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      border: 2px solid color-mix(in srgb, var(--accent) 65%, transparent);
      box-shadow: 0 0 34px var(--accent-soft);
    }
    .hf-prism-core {
      width: calc(var(--u) * 9.5);
      height: calc(var(--u) * 9.5);
      border-radius: calc(var(--u) * 2.6);
      transform: rotate(45deg);
      background: linear-gradient(135deg, var(--accent), #ffffff);
      box-shadow: 0 0 30px var(--accent);
    }

    .hf-cta-pill {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--u) * 1.4);
      padding: calc(var(--u) * 1.6) calc(var(--u) * 3.6);
      border-radius: 999px;
      background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 65%, #ffffff));
      color: #050811;
      font-size: calc(var(--u) * 2.35);
      font-weight: 800;
      letter-spacing: -0.01em;
      box-shadow: 0 14px 36px var(--accent-soft), 0 0 0 1px rgba(255,255,255,0.4);
      margin-top: calc(var(--u) * 1.0);
    }

    /* Apple-Style Luxury Typographic Outro Lockup */
    .hf-outro-lockup {
      gap: calc(var(--u) * 2.8);
    }
    .hf-outro-hairline {
      width: calc(var(--u) * 10.5);
      height: 3px;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--accent), #ffffff);
      box-shadow: 0 0 18px var(--accent), 0 0 32px var(--accent-soft);
      transform-origin: center center;
      will-change: transform, opacity;
    }
    .hf-outro-kicker {
      font-size: calc(var(--u) * 1.95);
      font-weight: 700;
      letter-spacing: 0.24em;
      text-transform: uppercase;
      color: var(--accent);
      text-shadow: 0 0 16px var(--accent-soft);
    }
    .hf-portrait .hf-outro-wordmark {
      font-size: calc(var(--u) * 8.2);
      line-height: 1.02;
      letter-spacing: -0.04em;
    }
    .hf-landscape .hf-outro-wordmark,
    .hf-square .hf-outro-wordmark {
      font-size: calc(var(--u) * 7.6);
      line-height: 1.02;
      letter-spacing: -0.04em;
    }
    .hf-outro-wordmark .hf-word {
      background: linear-gradient(135deg, #ffffff 15%, var(--ink) 55%, var(--accent) 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      text-shadow: none;
      filter: drop-shadow(0 8px 28px rgba(0, 0, 0, 0.35));
    }
    .hf-outro-cta {
      background: #ffffff;
      color: #050811;
      box-shadow:
        0 14px 40px var(--accent-soft),
        0 0 24px rgba(255, 255, 255, 0.28),
        0 0 0 1px rgba(255, 255, 255, 0.85);
      margin-top: calc(var(--u) * 1.4);
    }

    /* SYNCHRONIZED VIRAL CAPTIONS */
    #hf-caption-layer {
      position: absolute;
      left: calc(var(--u) * 4);
      right: calc(var(--u) * 4);
      z-index: 90;
      display: flex;
      justify-content: center;
      pointer-events: none;
      transform: scale(var(--cap-scale));
      transform-origin: center center;
    }
    #hf-caption-layer.pos-bottom { bottom: ${captionBottomOffset}px; }
    #hf-caption-layer.pos-top { top: ${captionTopOffset}px; }
    #hf-caption-layer.pos-center { top: 50%; transform: translateY(-50%) scale(var(--cap-scale)); }

    .hf-caption-box {
      display: inline-flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: calc(var(--u) * 0.7) calc(var(--u) * 1.0);
      max-width: 92%;
      padding: calc(var(--u) * 1.2) calc(var(--u) * 2.2);
      border-radius: calc(var(--u) * 1.8);
      text-align: center;
      line-height: 1.25;
      transition: opacity 0.12s ease;
    }
    .hf-caption-box.is-empty {
      opacity: 0;
    }
    .hf-cap-word {
      display: inline-block;
      font-size: calc(var(--u) * 3.1);
      font-weight: 800;
      color: #ffffff;
      text-shadow: 0 3px 12px rgba(0, 0, 0, 0.85);
      padding: calc(var(--u) * 0.18) calc(var(--u) * 0.45);
      border-radius: calc(var(--u) * 0.8);
    }
    .hf-cap-word.is-active {
      color: var(--cap-color);
      transform: scale(1.08);
    }

    /* Caption Style Variants */
    .cap-karaoke-pill .hf-caption-box {
      background: rgba(6, 10, 18, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.14);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
    .cap-karaoke-pill .hf-cap-word.is-active {
      background: var(--cap-color);
      color: #050811;
      text-shadow: none;
    }
    .cap-bold-reels .hf-cap-word,
    .cap-hormozi-punch .hf-cap-word {
      font-size: calc(var(--u) * 3.5);
      font-weight: 900;
      letter-spacing: -0.02em;
      -webkit-text-stroke: 1.5px rgba(0, 0, 0, 0.8);
    }
    .cap-neon-glow .hf-cap-word.is-active {
      color: var(--cap-color);
      text-shadow: 0 0 18px var(--cap-color), 0 0 32px var(--cap-color);
    }
    .cap-typewriter-bar .hf-caption-box {
      background: rgba(0, 0, 0, 0.84);
      border-radius: calc(var(--u) * 0.8);
    }
    .cap-editorial-serif .hf-cap-word {
      font-family: var(--font-serif);
      font-weight: 700;
      font-size: calc(var(--u) * 3.2);
    }
    .cap-minimal-subtitle .hf-caption-box {
      background: rgba(0, 0, 0, 0.56);
    }
    .cap-minimal-subtitle .hf-cap-word {
      font-size: calc(var(--u) * 2.5);
      font-weight: 600;
    }
    .hf-cap-uppercase .hf-cap-word {
      text-transform: uppercase;
    }

    /* =========================================================================
       OPUSCAR FILM WORLDS (5 Signature Styles)
       ========================================================================= */
    .hf-opus-world-bg {
      position: absolute;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      overflow: hidden;
    }
    .hf-opus-world-fg {
      position: absolute;
      inset: 0;
      z-index: 86;
      pointer-events: none;
      overflow: hidden;
    }

    /* 1. OPUS DARK KEYNOTE (.hf-opus-keynote) */
    #hf-stage.hf-opus-keynote {
      --ground: #05070c;
      --ground-alt: #0b101b;
      --ink: #f8fafc;
      --muted: #94a3b8;
      --font-sans: 'SF Pro Display', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: #05070c;
    }
    .hf-opus-keynote .hf-orb {
      opacity: 0.14;
      filter: blur(calc(var(--u) * 12));
    }
    .hf-opus-keynote .hf-mesh-grid {
      opacity: 1;
      background-image:
        linear-gradient(to right, rgba(255, 255, 255, 0.055) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.055) 1px, transparent 1px);
      background-size: 64px 64px;
      mask-image: radial-gradient(ellipse 88% 84% at 50% 48%, rgba(0, 0, 0, 0.95) 28%, transparent 94%);
    }
    .hf-opus-spotlight {
      position: absolute;
      top: -28%;
      left: 10%;
      width: 80%;
      height: 135%;
      background: conic-gradient(
        from 180deg at 50% 0%,
        transparent 148deg,
        rgba(226, 232, 240, 0.04) 164deg,
        rgba(255, 255, 255, 0.16) 180deg,
        rgba(226, 232, 240, 0.04) 196deg,
        transparent 212deg
      );
      filter: blur(calc(var(--u) * 2.2));
      mix-blend-mode: screen;
      transform-origin: 50% 0%;
      will-change: transform, opacity;
    }
    .hf-opus-spotlight-beam2 {
      position: absolute;
      top: -18%;
      left: 18%;
      width: 64%;
      height: 90%;
      background: radial-gradient(ellipse 55% 65% at 50% 15%, rgba(255, 255, 255, 0.11) 0%, transparent 72%);
      filter: blur(calc(var(--u) * 3));
      will-change: transform, opacity;
    }
    .hf-opus-keynote-horizon {
      position: absolute;
      left: 8%;
      right: 8%;
      bottom: 14%;
      height: 1px;
      background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.14) 50%, transparent);
    }
    .hf-opus-keynote-ticks {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .hf-opus-keynote .hf-headline {
      font-weight: 700;
      letter-spacing: -0.04em;
      line-height: 1.03;
      text-shadow: 0 10px 36px rgba(0, 0, 0, 0.65);
    }
    .hf-opus-keynote .hf-glass-card,
    .hf-opus-keynote .hf-kicker-pill,
    .hf-opus-keynote .hf-logo-squircle {
      background: linear-gradient(155deg, rgba(255, 255, 255, 0.06) 0%, rgba(10, 14, 24, 0.84) 100%);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow:
        0 24px 60px rgba(0, 0, 0, 0.56),
        inset 0 1px 0 rgba(255, 255, 255, 0.18);
    }
    .hf-opus-keynote .hf-bento-card {
      border-color: rgba(255, 255, 255, 0.14);
    }

    /* 2. OPUS ART DECO (.hf-opus-artdeco) */
    #hf-stage.hf-opus-artdeco {
      --ground: #0a0806;
      --ground-alt: #16110b;
      --ink: #f7eed7;
      --muted: #d4be8a;
      --accent: #d4af37;
      --accent-soft: rgba(212, 175, 55, 0.24);
      background: radial-gradient(ellipse at 50% 45%, #19130c 0%, #0a0806 68%, #050403 100%);
    }
    .hf-opus-artdeco .hf-orb {
      opacity: 0.18;
      background: radial-gradient(circle, rgba(212, 175, 55, 0.36) 0%, transparent 72%);
    }
    .hf-opus-artdeco .hf-mesh-grid {
      opacity: 0;
    }
    .hf-opus-sunburst {
      position: absolute;
      width: 190%;
      height: 190%;
      top: -45%;
      left: -45%;
      background: repeating-conic-gradient(
        from 0deg,
        rgba(212, 175, 55, 0.06) 0deg 5deg,
        transparent 5deg 15deg
      );
      mask-image: radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.95) 8%, rgba(0, 0, 0, 0.45) 45%, transparent 74%);
      transform-origin: center center;
      will-change: transform;
    }
    .hf-opus-deco-frame-outer {
      position: absolute;
      inset: 22px;
      border: 1.5px solid rgba(212, 175, 55, 0.55);
      box-shadow: inset 0 0 28px rgba(212, 175, 55, 0.08);
      will-change: transform, opacity;
    }
    .hf-opus-deco-frame-inner {
      position: absolute;
      inset: 31px;
      border: 1px solid rgba(212, 175, 55, 0.28);
      will-change: transform, opacity;
    }
    .hf-deco-corner {
      position: absolute;
      width: 18px;
      height: 18px;
      border: 2px solid #d4af37;
    }
    .hf-deco-tl { top: -2px; left: -2px; border-right: none; border-bottom: none; }
    .hf-deco-tr { top: -2px; right: -2px; border-left: none; border-bottom: none; }
    .hf-deco-bl { bottom: -2px; left: -2px; border-right: none; border-top: none; }
    .hf-deco-br { bottom: -2px; right: -2px; border-left: none; border-top: none; }
    .hf-deco-crest {
      position: absolute;
      left: 50%;
      width: 12px;
      height: 12px;
      background: #0a0806;
      border: 1.5px solid #d4af37;
      transform: translateX(-50%) rotate(45deg);
    }
    .hf-deco-crest-top { top: -7px; }
    .hf-deco-crest-bottom { bottom: -7px; }
    .hf-deco-center-rule {
      position: absolute;
      left: 16%;
      right: 16%;
      height: 1px;
      background: linear-gradient(90deg, transparent, rgba(212, 175, 55, 0.72) 50%, transparent);
      transform-origin: center center;
      z-index: 4;
      pointer-events: none;
    }
    .hf-deco-rule-top { top: 44px; }
    .hf-deco-rule-bottom { bottom: 44px; }
    .hf-opus-artdeco .hf-headline,
    .hf-opus-artdeco .hf-quote-text,
    .hf-opus-artdeco .hf-bento-value,
    .hf-opus-artdeco .hf-outro-wordmark {
      font-family: var(--font-serif);
      text-transform: uppercase;
      letter-spacing: 0.07em;
      font-weight: 700;
      color: #f4df9a;
    }
    .hf-opus-artdeco .hf-bento-value,
    .hf-opus-artdeco .hf-outro-wordmark .hf-word {
      background: linear-gradient(180deg, #fff5d6 10%, #d4af37 90%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .hf-opus-artdeco .hf-kicker-pill {
      border-radius: 2px;
      background: rgba(14, 11, 7, 0.88);
      border: 1px solid rgba(212, 175, 55, 0.65);
      color: #e6c667;
      letter-spacing: 0.16em;
      font-family: var(--font-serif);
    }
    .hf-opus-artdeco .hf-glass-card,
    .hf-opus-artdeco .hf-logo-squircle {
      border-radius: 4px;
      background: linear-gradient(155deg, rgba(26, 20, 13, 0.86) 0%, rgba(10, 8, 6, 0.92) 100%);
      border: 1px solid rgba(212, 175, 55, 0.36);
      box-shadow:
        0 24px 54px rgba(0, 0, 0, 0.62),
        inset 0 0 0 1px rgba(212, 175, 55, 0.12);
    }
    .hf-opus-artdeco .hf-outro-hairline,
    .hf-opus-artdeco #hf-progress-fill {
      background: linear-gradient(90deg, transparent, #d4af37, #fff5d6, #d4af37, transparent);
    }
    .hf-opus-artdeco .hf-cta-pill {
      border-radius: 2px;
      background: linear-gradient(135deg, #d4af37, #f4df9a);
      color: #0a0806;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    /* 3. OPUS ARCHIVE LIGHTTABLE (.hf-opus-lighttable) */
    #hf-stage.hf-opus-lighttable {
      --ground: #e4eaf2;
      --ground-alt: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --accent: #dc2626;
      --accent-soft: rgba(220, 38, 38, 0.14);
      background: radial-gradient(circle, #ffffff 0%, #e4eaf2 78%, #d2dce8 100%);
      color: #0f172a;
    }
    .hf-opus-lighttable .hf-orb {
      display: none;
    }
    .hf-opus-lighttable .hf-mesh-grid {
      opacity: 0.55;
      background-image:
        linear-gradient(to right, rgba(15, 23, 42, 0.045) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(15, 23, 42, 0.045) 1px, transparent 1px);
      background-size: calc(var(--u) * 5.5) calc(var(--u) * 5.5);
    }
    .hf-opus-lighttable .hf-grain-overlay {
      opacity: 0.025;
    }
    .hf-opus-archive-stamp {
      position: absolute;
      top: calc(var(--u) * 3.0);
      left: calc(var(--u) * 3.2);
      padding: calc(var(--u) * 0.55) calc(var(--u) * 1.3);
      border: 1.5px solid #dc2626;
      border-radius: 3px;
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
      font-size: calc(var(--u) * 1.55);
      font-weight: 800;
      letter-spacing: 0.14em;
      color: #dc2626;
      background: rgba(255, 255, 255, 0.78);
      transform: rotate(-1.5deg);
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
    }
    .hf-opus-archive-meta {
      position: absolute;
      bottom: calc(var(--u) * 2.4);
      left: calc(var(--u) * 3.2);
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
      font-size: calc(var(--u) * 1.35);
      font-weight: 600;
      letter-spacing: 0.12em;
      color: rgba(15, 23, 42, 0.45);
    }
    .hf-opus-loupe {
      position: absolute;
      top: 50%;
      left: 50%;
      width: calc(var(--u) * 27);
      height: calc(var(--u) * 27);
      margin-top: calc(var(--u) * -13.5);
      margin-left: calc(var(--u) * -13.5);
      border-radius: 999px;
      border: 3px solid rgba(15, 23, 42, 0.34);
      background: radial-gradient(
        circle at 30% 28%,
        rgba(255, 255, 255, 0.52) 0%,
        rgba(255, 255, 255, 0.08) 54%,
        rgba(15, 23, 42, 0.08) 100%
      );
      box-shadow:
        0 20px 48px rgba(15, 23, 42, 0.18),
        0 0 0 6px rgba(255, 255, 255, 0.45),
        inset 0 2px 10px rgba(255, 255, 255, 0.9);
      backdrop-filter: brightness(1.03) contrast(1.04);
      -webkit-backdrop-filter: brightness(1.03) contrast(1.04);
      will-change: transform;
    }
    .hf-opus-loupe-reticle {
      width: 100%;
      height: 100%;
      display: block;
    }
    .hf-opus-lighttable .hf-headline {
      color: #0f172a;
      text-shadow: none;
    }
    .hf-opus-lighttable .hf-subline {
      color: #475569;
    }
    .hf-opus-lighttable .hf-kicker-pill {
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid rgba(15, 23, 42, 0.16);
      color: #0f172a;
      box-shadow: 0 8px 22px rgba(15, 23, 42, 0.08);
    }
    .hf-opus-lighttable .hf-glass-card,
    .hf-opus-lighttable .hf-logo-squircle {
      background: #ffffff;
      border: 1px solid rgba(15, 23, 42, 0.12);
      border-radius: calc(var(--u) * 1.2);
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.22);
    }
    .hf-opus-lighttable .hf-photo-wrap {
      inset: calc(var(--u) * 8.5) calc(var(--u) * 5.2) calc(var(--u) * 26);
      border: calc(var(--u) * 1.8) solid #ffffff;
      border-bottom-width: calc(var(--u) * 3.4);
      border-radius: 4px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.22);
      background: #f8fafc;
    }
    .hf-opus-lighttable.hf-landscape .hf-photo-wrap {
      inset: calc(var(--u) * 6.5) calc(var(--u) * 7.0) calc(var(--u) * 21);
    }
    .hf-opus-lighttable.hf-captions-on .hf-photo-wrap {
      bottom: calc(var(--u) * 32);
    }
    .hf-opus-lighttable .hf-photo-scrim {
      display: none;
    }
    .hf-opus-lighttable .hf-photo-content {
      padding: calc(var(--u) * 3.5) calc(var(--u) * 5.5) calc(var(--u) * 6.5);
    }
    .hf-opus-lighttable.hf-portrait .hf-photo-content {
      padding-bottom: calc(var(--u) * 9.0);
    }
    .hf-opus-lighttable.hf-captions-on.hf-portrait .hf-photo-content {
      padding-bottom: 220px;
    }
    .hf-opus-lighttable.hf-captions-on.hf-landscape .hf-photo-content {
      padding-bottom: 120px;
    }
    .hf-opus-lighttable .hf-struct-bg-img {
      opacity: 0.14;
    }
    .hf-opus-lighttable .hf-struct-bg-scrim {
      background: radial-gradient(circle at 50% 45%, rgba(255, 255, 255, 0.56) 0%, rgba(228, 234, 242, 0.94) 86%);
    }
    .hf-opus-lighttable .hf-bento-value {
      background: linear-gradient(135deg, #0f172a 15%, #334155 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .hf-opus-lighttable .hf-outro-wordmark .hf-word {
      background: linear-gradient(135deg, #0f172a 20%, #334155 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      filter: none;
    }
    .hf-opus-lighttable .hf-outro-hairline {
      background: linear-gradient(90deg, #dc2626, #0f172a);
      box-shadow: none;
    }
    .hf-opus-lighttable .hf-outro-cta,
    .hf-opus-lighttable .hf-cta-pill {
      background: #0f172a;
      color: #ffffff;
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
    }
    .hf-opus-lighttable .hf-watermark {
      color: rgba(15, 23, 42, 0.48);
    }
    .hf-opus-lighttable .hf-progress-track {
      background: rgba(15, 23, 42, 0.10);
    }
    .hf-opus-lighttable #hf-progress-fill {
      background: linear-gradient(90deg, #dc2626, #0f172a);
      box-shadow: none;
    }
    .hf-opus-lighttable .hf-timeline-line-bg,
    .hf-opus-lighttable .hf-countdown-ring-track {
      background: rgba(15, 23, 42, 0.12);
      stroke: rgba(15, 23, 42, 0.12);
    }
    .hf-opus-lighttable .hf-timeline-node {
      background: #ffffff;
      border-color: #dc2626;
      color: #dc2626;
      box-shadow: 0 10px 24px rgba(15, 23, 42, 0.12);
    }
    .hf-opus-lighttable .hf-countdown-num {
      color: #0f172a;
      text-shadow: none;
    }
    .hf-opus-lighttable .hf-quote-accent-bar {
      background: linear-gradient(180deg, #dc2626, #0f172a);
      box-shadow: none;
    }
    .hf-opus-lighttable .hf-comp-tag {
      background: rgba(15, 23, 42, 0.08);
      color: #0f172a;
    }
    .hf-opus-lighttable .hf-comp-tag-accent,
    .hf-opus-lighttable .hf-map-pin-core {
      background: #dc2626;
      color: #ffffff;
    }
    .hf-opus-lighttable .hf-vs-pill {
      background: #0f172a;
      color: #ffffff;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.25);
    }
    .hf-opus-lighttable .hf-device-3d {
      box-shadow: 0 28px 65px rgba(15, 23, 42, 0.24), 0 0 0 1px rgba(15, 23, 42, 0.15);
    }
    .hf-opus-lighttable .hf-caption-box {
      background: rgba(15, 23, 42, 0.86);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
    }

    /* 4. OPUS RADAR SCAN (.hf-opus-radar) */
    #hf-stage.hf-opus-radar {
      --ground: #03060a;
      --ground-alt: #07121e;
      --ink: #ecfeff;
      --muted: #7dd3fc;
      --accent: #22d3ee;
      --accent-soft: rgba(34, 211, 238, 0.22);
      background: radial-gradient(circle at 50% 50%, rgba(34, 211, 238, 0.08) 0%, #03060a 68%, #020408 100%);
    }
    .hf-opus-radar .hf-orb {
      opacity: 0.16;
      background: radial-gradient(circle, rgba(34, 211, 238, 0.34) 0%, transparent 72%);
    }
    .hf-opus-radar .hf-mesh-grid {
      opacity: 0.14;
      background-image:
        linear-gradient(to right, rgba(34, 211, 238, 0.22) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(34, 211, 238, 0.22) 1px, transparent 1px);
      background-size: calc(var(--u) * 6.0) calc(var(--u) * 6.0);
    }
    .hf-opus-radar-rings {
      position: absolute;
      top: 50%;
      left: 50%;
      width: calc(var(--u) * 116);
      height: calc(var(--u) * 116);
      transform: translate(-50%, -50%);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hf-opus-radar-ring {
      position: absolute;
      border-radius: 999px;
      border: 1px solid rgba(34, 211, 238, 0.14);
    }
    .hf-radar-r1 { width: 28%; height: 28%; }
    .hf-radar-r2 { width: 52%; height: 52%; }
    .hf-radar-r3 { width: 76%; height: 76%; }
    .hf-radar-r4 { width: 100%; height: 100%; border-style: dashed; }
    .hf-opus-radar-axis-h {
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      height: 1px;
      background: rgba(34, 211, 238, 0.11);
    }
    .hf-opus-radar-axis-v {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 1px;
      background: rgba(34, 211, 238, 0.11);
    }
    .hf-opus-radar-sweep {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: conic-gradient(
        from 0deg,
        rgba(34, 211, 238, 0.14) 0deg,
        rgba(34, 211, 238, 0.03) 34deg,
        transparent 68deg
      );
      will-change: transform;
    }
    .hf-opus-scanbeam {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: linear-gradient(
        90deg,
        transparent 0%,
        rgba(34, 211, 238, 0.72) 18%,
        #a5f3fc 50%,
        rgba(34, 211, 238, 0.72) 82%,
        transparent 100%
      );
      box-shadow:
        0 0 20px rgba(34, 211, 238, 0.85),
        0 -16px 36px rgba(34, 211, 238, 0.18);
      will-change: transform, opacity;
    }
    .hf-opus-scanbeam::before {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 3px;
      height: 44px;
      background: linear-gradient(180deg, transparent 0%, rgba(34, 211, 238, 0.12) 100%);
    }
    .hf-opus-hud-corner {
      position: absolute;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
      font-size: calc(var(--u) * 1.25);
      font-weight: 600;
      letter-spacing: 0.12em;
      color: rgba(34, 211, 238, 0.72);
      padding: calc(var(--u) * 0.7) calc(var(--u) * 1.1);
    }
    .hf-hud-tl {
      top: calc(var(--u) * 2.2);
      left: calc(var(--u) * 2.2);
      border-top: 2px solid rgba(34, 211, 238, 0.55);
      border-left: 2px solid rgba(34, 211, 238, 0.55);
    }
    .hf-hud-tr {
      top: calc(var(--u) * 2.2);
      right: calc(var(--u) * 2.2);
      align-items: flex-end;
      border-top: 2px solid rgba(34, 211, 238, 0.55);
      border-right: 2px solid rgba(34, 211, 238, 0.55);
    }
    .hf-hud-bl {
      bottom: calc(var(--u) * 2.2);
      left: calc(var(--u) * 2.2);
      border-bottom: 2px solid rgba(34, 211, 238, 0.55);
      border-left: 2px solid rgba(34, 211, 238, 0.55);
    }
    .hf-hud-br {
      bottom: calc(var(--u) * 2.2);
      right: calc(var(--u) * 2.2);
      align-items: flex-end;
      border-bottom: 2px solid rgba(34, 211, 238, 0.55);
      border-right: 2px solid rgba(34, 211, 238, 0.55);
    }
    .hf-opus-radar .hf-watermark {
      top: calc(var(--u) * 6.8);
      right: calc(var(--u) * 2.4);
      color: rgba(34, 211, 238, 0.52);
    }
    .hf-opus-radar .hf-kicker-pill {
      border-radius: 4px;
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
      background: rgba(3, 12, 22, 0.86);
      border: 1px solid rgba(34, 211, 238, 0.45);
      color: #22d3ee;
    }
    .hf-opus-radar .hf-glass-card,
    .hf-opus-radar .hf-logo-squircle {
      border-radius: calc(var(--u) * 1.1);
      background: linear-gradient(150deg, rgba(6, 18, 32, 0.86) 0%, rgba(3, 8, 16, 0.92) 100%);
      border: 1px solid rgba(34, 211, 238, 0.28);
      box-shadow:
        0 20px 50px rgba(0, 0, 0, 0.58),
        0 0 26px rgba(34, 211, 238, 0.09),
        inset 0 1px 0 rgba(34, 211, 238, 0.22);
    }

    /* 5. OPUS BRIEFING BOARD (.hf-opus-briefing) */
    #hf-stage.hf-opus-briefing {
      --ground: #f3f5f8;
      --ground-alt: #e6ebf1;
      --ink: #111827;
      --muted: #4b5563;
      --accent: #dc2626;
      --accent-soft: rgba(220, 38, 38, 0.14);
      background: radial-gradient(ellipse at 26% 18%, #ffffff 0%, #f3f5f8 58%, #e4e9f0 100%);
      color: #111827;
    }
    .hf-opus-briefing .hf-orb {
      display: none;
    }
    .hf-opus-briefing .hf-mesh-grid {
      opacity: 0.35;
      background-image: radial-gradient(rgba(17, 24, 39, 0.12) 1px, transparent 1px);
      background-size: calc(var(--u) * 3.8) calc(var(--u) * 3.8);
    }
    .hf-opus-briefing .hf-grain-overlay {
      opacity: 0.025;
    }
    .hf-opus-window-glare {
      position: absolute;
      inset: -30%;
      background: linear-gradient(
        118deg,
        transparent 24%,
        rgba(255, 255, 255, 0.58) 38%,
        rgba(255, 255, 255, 0.14) 47%,
        transparent 62%
      );
      pointer-events: none;
      will-change: transform, opacity;
    }
    .hf-opus-briefing-tag {
      position: absolute;
      top: calc(var(--u) * 2.8);
      left: calc(var(--u) * 3.2);
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
      font-size: calc(var(--u) * 1.45);
      font-weight: 800;
      letter-spacing: 0.14em;
      color: #111827;
      padding: calc(var(--u) * 0.45) calc(var(--u) * 1.1);
      border-bottom: 2.5px solid #dc2626;
      background: rgba(255, 255, 255, 0.72);
    }
    .hf-opus-briefing .hf-headline {
      color: #111827;
      text-shadow: none;
      display: inline-block;
      position: relative;
      padding-bottom: calc(var(--u) * 1.2);
    }
    .hf-briefing-underline {
      display: block;
      position: absolute;
      left: 4%;
      right: 4%;
      bottom: 0;
      height: calc(var(--u) * 0.58);
      border-radius: 999px;
      background: #dc2626;
      transform-origin: left center;
      will-change: transform, opacity;
    }
    .hf-opus-briefing .hf-word-highlight {
      color: #111827;
      text-shadow: none;
      border-bottom: calc(var(--u) * 0.5) solid #dc2626;
    }
    .hf-opus-briefing .hf-subline {
      color: #374151;
    }
    .hf-opus-briefing .hf-kicker-pill {
      background: #ffffff;
      border: 1.5px solid rgba(17, 24, 39, 0.18);
      color: #111827;
      box-shadow: 0 6px 18px rgba(17, 24, 39, 0.08);
    }
    .hf-opus-briefing .hf-glass-card,
    .hf-opus-briefing .hf-logo-squircle {
      background: #ffffff;
      border: 1px solid rgba(17, 24, 39, 0.12);
      border-radius: calc(var(--u) * 1.0);
      box-shadow:
        0 18px 40px rgba(17, 24, 39, 0.12),
        0 2px 6px rgba(17, 24, 39, 0.05);
    }
    .hf-opus-briefing .hf-bento-card {
      border-top: 4px solid #dc2626;
    }
    .hf-opus-briefing .hf-photo-wrap {
      inset: calc(var(--u) * 8.5) calc(var(--u) * 6.4) calc(var(--u) * 28);
      border: calc(var(--u) * 1.6) solid #ffffff;
      border-bottom-width: calc(var(--u) * 5.6);
      border-radius: 3px;
      background: #ffffff;
      transform: rotate(-1.4deg);
      box-shadow:
        0 24px 52px rgba(17, 24, 39, 0.20),
        0 3px 10px rgba(17, 24, 39, 0.08);
    }
    .hf-opus-briefing.hf-landscape .hf-photo-wrap {
      inset: calc(var(--u) * 6.5) calc(var(--u) * 8.5) calc(var(--u) * 22);
    }
    .hf-opus-briefing.hf-captions-on .hf-photo-wrap {
      bottom: calc(var(--u) * 34);
    }
    .hf-briefing-tape {
      position: absolute;
      top: calc(var(--u) * 7.1);
      left: 50%;
      width: calc(var(--u) * 12);
      height: calc(var(--u) * 2.8);
      transform: translateX(-50%) rotate(-1.8deg);
      background: linear-gradient(180deg, #ef4444 0%, #dc2626 100%);
      border-radius: 2px;
      box-shadow: 0 5px 12px rgba(220, 38, 38, 0.34);
      z-index: 4;
      pointer-events: none;
    }
    .hf-opus-briefing.hf-landscape .hf-briefing-tape {
      top: calc(var(--u) * 5.1);
    }
    .hf-opus-briefing .hf-photo-scrim {
      display: none;
    }
    .hf-opus-briefing .hf-photo-content {
      padding: calc(var(--u) * 3.5) calc(var(--u) * 5.5) calc(var(--u) * 6.5);
    }
    .hf-opus-briefing.hf-portrait .hf-photo-content {
      padding-bottom: calc(var(--u) * 9.0);
    }
    .hf-opus-briefing.hf-captions-on.hf-portrait .hf-photo-content {
      padding-bottom: 220px;
    }
    .hf-opus-briefing.hf-captions-on.hf-landscape .hf-photo-content {
      padding-bottom: 120px;
    }
    .hf-opus-briefing .hf-struct-bg-img {
      opacity: 0.11;
    }
    .hf-opus-briefing .hf-struct-bg-scrim {
      background: radial-gradient(circle at 50% 45%, rgba(243, 245, 248, 0.65) 0%, rgba(243, 245, 248, 0.96) 85%);
    }
    .hf-opus-briefing .hf-bento-value {
      background: none;
      -webkit-background-clip: border-box;
      background-clip: border-box;
      color: #111827;
    }
    .hf-opus-briefing .hf-outro-wordmark .hf-word {
      background: none;
      -webkit-background-clip: border-box;
      background-clip: border-box;
      color: #111827;
      filter: none;
    }
    .hf-opus-briefing .hf-outro-hairline {
      background: #dc2626;
      box-shadow: none;
    }
    .hf-opus-briefing .hf-outro-cta,
    .hf-opus-briefing .hf-cta-pill {
      background: #dc2626;
      color: #ffffff;
      box-shadow: 0 12px 30px rgba(220, 38, 38, 0.28);
    }
    .hf-opus-briefing .hf-watermark {
      color: rgba(17, 24, 39, 0.48);
    }
    .hf-opus-briefing .hf-progress-track {
      background: rgba(17, 24, 39, 0.10);
    }
    .hf-opus-briefing #hf-progress-fill {
      background: linear-gradient(90deg, #dc2626, #111827);
      box-shadow: none;
    }
    .hf-opus-briefing .hf-timeline-line-bg,
    .hf-opus-briefing .hf-countdown-ring-track {
      background: rgba(17, 24, 39, 0.12);
      stroke: rgba(17, 24, 39, 0.12);
    }
    .hf-opus-briefing .hf-timeline-node {
      background: #ffffff;
      border-color: #dc2626;
      color: #dc2626;
      box-shadow: 0 8px 20px rgba(17, 24, 39, 0.10);
    }
    .hf-opus-briefing .hf-countdown-num {
      color: #111827;
      text-shadow: none;
    }
    .hf-opus-briefing .hf-quote-accent-bar {
      background: #dc2626;
      box-shadow: none;
    }
    .hf-opus-briefing .hf-comp-tag {
      background: rgba(17, 24, 39, 0.08);
      color: #111827;
    }
    .hf-opus-briefing .hf-comp-tag-accent,
    .hf-opus-briefing .hf-map-pin-core {
      background: #dc2626;
      color: #ffffff;
    }
    .hf-opus-briefing .hf-vs-pill {
      background: #dc2626;
      color: #ffffff;
      box-shadow: 0 10px 24px rgba(220, 38, 38, 0.30);
    }
    .hf-opus-briefing .hf-device-3d {
      box-shadow: 0 26px 56px rgba(17, 24, 39, 0.22), 0 0 0 1px rgba(17, 24, 39, 0.14);
    }
    .hf-opus-briefing .hf-caption-box {
      background: rgba(17, 24, 39, 0.88);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 14px 34px rgba(17, 24, 39, 0.22);
    }

    /* =========================================================================
       VIRAL MOTION WORLDS (4 Worlds + 10 Interactive Widgets + Boxless Karaoke)
       ========================================================================= */
    .hf-viral-stage .hf-orb,
    .hf-viral-stage .hf-mesh-grid {
      display: none;
    }
    #hf-stage[data-active-viral="true"] .hf-watermark {
      display: none;
    }
    #hf-stage[data-active-polarity="light"] .hf-progress-track {
      background: rgba(17, 19, 24, 0.12);
    }
    #hf-stage[data-active-polarity="light"] #hf-progress-fill {
      background: linear-gradient(90deg, #f97316, #111318);
      box-shadow: none;
    }
    #hf-stage[data-active-polarity="light"] .hf-grain-overlay {
      opacity: 0.022;
    }

    /* Boxless Word-by-Word Karaoke Captions (Zero dark box) */
    .cap-viral-karaoke .hf-caption-box,
    .cap-figma-highlight .hf-caption-box {
      background: transparent !important;
      border: none !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      padding: calc(var(--u) * 0.4) calc(var(--u) * 1.0);
      max-width: 94%;
      gap: calc(var(--u) * 0.5) calc(var(--u) * 0.95);
    }
    .cap-viral-karaoke .hf-cap-word,
    .cap-figma-highlight .hf-cap-word {
      font-size: calc(var(--u) * 3.15);
      font-weight: 800;
      letter-spacing: -0.022em;
      color: #ffffff;
      opacity: 0.36;
      text-shadow: 0 3px 16px rgba(0, 0, 0, 0.78);
      padding: calc(var(--u) * 0.1) calc(var(--u) * 0.24);
      border-radius: 4px;
    }
    .cap-viral-karaoke .hf-cap-word.is-active,
    .cap-figma-highlight .hf-cap-word.is-active {
      opacity: 1;
      color: #ffffff;
      transform: scale(1.06);
      text-shadow: 0 0 24px rgba(59, 130, 246, 0.55), 0 4px 16px rgba(0, 0, 0, 0.8);
    }
    #hf-stage.hf-viral-emerald .cap-viral-karaoke .hf-cap-word.is-active {
      color: #34d399;
      text-shadow: 0 0 24px rgba(16, 185, 129, 0.55), 0 4px 16px rgba(0, 0, 0, 0.8);
    }
    #hf-stage[data-active-polarity="light"] .cap-viral-karaoke .hf-cap-word,
    #hf-stage[data-active-polarity="light"] .cap-figma-highlight .hf-cap-word {
      color: #111318;
      opacity: 0.36;
      text-shadow: none;
    }
    #hf-stage[data-active-polarity="light"] .cap-viral-karaoke .hf-cap-word.is-active,
    #hf-stage[data-active-polarity="light"] .cap-figma-highlight .hf-cap-word.is-active {
      opacity: 1;
      color: #111318;
      text-shadow: none;
    }
    #hf-stage.hf-viral-paper .cap-figma-highlight .hf-cap-word.is-active {
      color: #e05a2b;
    }

    /* Figma Orange Wireframe Bounding Box + 2 Corner Anchor Dots */
    .hf-figma-box {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.2em;
      padding: 0.02em 0.24em;
      margin: 0 0.08em;
      border: 2px solid #f97316;
      background: rgba(249, 115, 22, 0.12);
      border-radius: 2px;
      vertical-align: baseline;
    }
    .hf-figma-hl-text {
      color: inherit;
    }
    .hf-figma-dot {
      position: absolute;
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #ffffff;
      border: 2px solid #f97316;
      pointer-events: none;
      z-index: 3;
    }
    .hf-figma-dot-tl { top: -5px; left: -5px; }
    .hf-figma-dot-br { bottom: -5px; right: -5px; }

    #hf-figma-top-phrase {
      position: absolute;
      top: calc(var(--u) * 7.8);
      left: 50%;
      transform: translateX(-50%);
      z-index: 88;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.18s ease;
    }
    #hf-figma-top-phrase.is-visible {
      opacity: 1;
    }
    .hf-figma-top-chip {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: calc(var(--u) * 1.9);
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #f97316;
      padding: calc(var(--u) * 0.35) calc(var(--u) * 1.1);
    }

    /* Viral Beat Surface + 4 World Tokens */
    .hf-viral-beat-surface {
      --v-bg: #050812;
      --v-ink: #f8fafc;
      --v-muted: #94a3b8;
      --v-accent: #3b82f6;
      --v-accent-2: #60a5fa;
      --v-accent-soft: rgba(59, 130, 246, 0.18);
      --v-pain: #ef4444;
      --v-pain-soft: rgba(239, 68, 68, 0.16);
      --v-good: #10b981;
      --v-card-bg: rgba(15, 23, 42, 0.78);
      --v-card-border: rgba(255, 255, 255, 0.14);
      --v-shadow: 0 22px 52px rgba(0, 0, 0, 0.45);
      --v-font-display: var(--font-sans);
      position: relative;
      width: 100%;
      height: 100%;
      background: var(--v-bg);
      color: var(--v-ink);
      overflow: hidden;
    }

    /* World 1: viral-tech-dark */
    .hf-viral-beat-surface.hf-viral-tech-dark {
      --v-bg: #050812;
      --v-accent: #3b82f6;
      --v-accent-2: #60a5fa;
      --v-accent-soft: rgba(59, 130, 246, 0.20);
      --v-pain: #ef4444;
      --v-card-bg: linear-gradient(155deg, rgba(16, 26, 52, 0.84) 0%, rgba(8, 13, 28, 0.92) 100%);
      --v-card-border: rgba(96, 165, 250, 0.22);
    }
    .hf-viral-tech-dark .hf-viral-bg-fx {
      background:
        radial-gradient(68% 54% at 8% 6%, rgba(23, 59, 143, 0.56) 0%, transparent 72%),
        radial-gradient(50% 45% at 92% 88%, rgba(59, 130, 246, 0.16) 0%, transparent 70%);
    }
    .hf-viral-tech-dark .hf-viral-grid-fx {
      background-image: radial-gradient(rgba(148, 163, 184, 0.22) 1.2px, transparent 1.2px);
      background-size: 26px 26px;
      opacity: 0.55;
    }

    /* World 2: editorial-polarity */
    .hf-viral-beat-surface.hf-viral-polarity.hf-polarity-dark {
      --v-bg: #0a0b0e;
      --v-ink: #f8fafc;
      --v-muted: #94a3b8;
      --v-accent: #f97316;
      --v-accent-2: #fb923c;
      --v-accent-soft: rgba(249, 115, 22, 0.20);
      --v-card-bg: rgba(18, 20, 26, 0.90);
      --v-card-border: rgba(255, 255, 255, 0.14);
    }
    .hf-viral-beat-surface.hf-viral-polarity.hf-polarity-light {
      --v-bg: #f6f7f9;
      --v-ink: #111318;
      --v-muted: #4b5563;
      --v-accent: #f97316;
      --v-accent-2: #ea580c;
      --v-accent-soft: rgba(249, 115, 22, 0.14);
      --v-card-bg: #ffffff;
      --v-card-border: rgba(17, 19, 24, 0.12);
      --v-shadow: 0 18px 40px rgba(17, 19, 24, 0.10);
    }
    .hf-viral-polarity.hf-polarity-dark .hf-viral-grid-fx {
      background-image:
        linear-gradient(to right, rgba(255, 255, 255, 0.055) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.055) 1px, transparent 1px);
      background-size: 36px 36px;
    }
    .hf-viral-polarity.hf-polarity-light .hf-viral-grid-fx {
      background-image:
        linear-gradient(to right, rgba(17, 19, 24, 0.06) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(17, 19, 24, 0.06) 1px, transparent 1px);
      background-size: 36px 36px;
    }

    /* World 3: emerald-fintech */
    .hf-viral-beat-surface.hf-viral-emerald {
      --v-bg: #040d0a;
      --v-ink: #ecfdf5;
      --v-muted: #94b8ac;
      --v-accent: #10b981;
      --v-accent-2: #f59e0b;
      --v-accent-soft: rgba(16, 185, 129, 0.22);
      --v-card-bg: linear-gradient(155deg, rgba(10, 34, 27, 0.88) 0%, rgba(5, 16, 12, 0.94) 100%);
      --v-card-border: rgba(16, 185, 129, 0.28);
    }
    .hf-viral-emerald .hf-viral-bg-fx {
      background:
        radial-gradient(65% 52% at 15% 12%, rgba(16, 185, 129, 0.28) 0%, transparent 72%),
        radial-gradient(50% 44% at 88% 82%, rgba(245, 158, 11, 0.16) 0%, transparent 72%);
    }
    .hf-viral-emerald .hf-viral-grid-fx {
      background-image:
        linear-gradient(to right, rgba(16, 185, 129, 0.07) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(16, 185, 129, 0.07) 1px, transparent 1px);
      background-size: 34px 34px;
    }
    .hf-viral-emerald .hf-viral-headline-accent,
    .hf-viral-emerald .hf-vodometer-spark,
    .hf-viral-emerald .hf-vodometer-pill-val {
      color: #f59e0b;
    }

    /* World 4: warm-minimal-paper */
    .hf-viral-beat-surface.hf-viral-paper {
      --v-bg: #f5f2eb;
      --v-ink: #111318;
      --v-muted: #5c5a54;
      --v-accent: #e05a2b;
      --v-accent-2: #c2410c;
      --v-accent-soft: rgba(224, 90, 43, 0.14);
      --v-card-bg: rgba(255, 253, 249, 0.95);
      --v-card-border: rgba(17, 19, 24, 0.13);
      --v-shadow: 0 16px 38px rgba(40, 30, 20, 0.10);
      --v-font-display: var(--font-serif);
    }
    .hf-viral-paper .hf-viral-bg-fx {
      background:
        radial-gradient(70% 55% at 22% 14%, rgba(224, 90, 43, 0.08) 0%, transparent 70%),
        radial-gradient(60% 60% at 85% 88%, rgba(217, 198, 165, 0.35) 0%, transparent 72%);
    }
    .hf-viral-paper .hf-viral-grid-fx {
      background-image: radial-gradient(rgba(17, 19, 24, 0.11) 1px, transparent 1px);
      background-size: 24px 24px;
      opacity: 0.55;
    }

    .hf-viral-bg-fx,
    .hf-viral-grid-fx {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 0;
    }

    /* Top HUD & Bottom Footnote */
    .hf-viral-hud-row {
      position: absolute;
      top: calc(var(--u) * 5.2);
      left: calc(var(--u) * 4.8);
      right: calc(var(--u) * 4.8);
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--u) * 1.5);
      pointer-events: none;
    }
    .hf-portrait .hf-viral-hud-row {
      top: 5.6%;
    }
    .hf-viral-chapter-pill {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--u) * 0.85);
      padding: calc(var(--u) * 0.65) calc(var(--u) * 1.5);
      border-radius: 999px;
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: calc(var(--u) * 1.45);
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--v-ink);
    }
    .hf-viral-chapter-dot {
      width: calc(var(--u) * 0.8);
      height: calc(var(--u) * 0.8);
      border-radius: 999px;
      background: var(--v-accent);
      box-shadow: 0 0 10px var(--v-accent);
      flex-shrink: 0;
    }
    .hf-viral-wm {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: calc(var(--u) * 1.45);
      font-weight: 700;
      letter-spacing: 0.06em;
      color: var(--v-muted);
      opacity: 0.85;
    }
    .hf-viral-footnote {
      position: absolute;
      bottom: 4.4%;
      left: calc(var(--u) * 4.8);
      right: calc(var(--u) * 4.8);
      z-index: 20;
      text-align: center;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: calc(var(--u) * 1.4);
      font-weight: 600;
      letter-spacing: 0.04em;
      color: var(--v-muted);
      opacity: 0.82;
      pointer-events: none;
    }

    /* Viral Inner Container & Typography */
    .hf-viral-beat-inner {
      position: relative;
      z-index: 5;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: calc(var(--u) * 9.5) calc(var(--u) * 4.8) calc(var(--u) * 19.5);
    }
    .hf-portrait .hf-viral-beat-inner {
      padding: calc(var(--u) * 11.5) calc(var(--u) * 4.8) calc(var(--u) * 25.5);
    }
    .hf-landscape .hf-viral-beat-inner {
      padding: calc(var(--u) * 8.2) calc(var(--u) * 6.5) calc(var(--u) * 16.5);
    }

    .hf-viral-stack {
      width: 100%;
      max-width: calc(var(--u) * 92);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: calc(var(--u) * 2.4);
    }
    .hf-landscape .hf-viral-stack {
      max-width: calc(var(--u) * 124);
      gap: calc(var(--u) * 1.8);
    }

    .hf-viral-header {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(var(--u) * 1.2);
      max-width: 96%;
    }
    .hf-viral-headline {
      font-family: var(--v-font-display);
      font-weight: 800;
      letter-spacing: -0.032em;
      line-height: 1.07;
      color: var(--v-ink);
      text-wrap: balance;
      word-break: break-word;
    }
    .hf-portrait .hf-viral-headline { font-size: calc(var(--u) * 5.6); }
    .hf-landscape .hf-viral-headline { font-size: calc(var(--u) * 5.1); }
    .hf-square .hf-viral-headline { font-size: calc(var(--u) * 5.0); }
    .hf-portrait .hf-viral-header.is-compact .hf-viral-headline { font-size: calc(var(--u) * 4.6); }
    .hf-landscape .hf-viral-header.is-compact .hf-viral-headline { font-size: calc(var(--u) * 4.1); }
    .hf-square .hf-viral-header.is-compact .hf-viral-headline { font-size: calc(var(--u) * 4.2); }

    .hf-viral-headline-accent {
      color: var(--v-accent);
    }
    .hf-viral-hl-word {
      color: var(--v-accent);
    }
    .hf-viral-subline {
      font-size: calc(var(--u) * 2.1);
      font-weight: 500;
      line-height: 1.38;
      color: var(--v-muted);
      max-width: 88%;
      text-wrap: balance;
    }
    .hf-viral-header.is-compact .hf-viral-subline {
      font-size: calc(var(--u) * 1.85);
    }

    /* 1. PAIN CARDS FAN */
    .hf-vpain-fan {
      position: relative;
      width: 100%;
      height: calc(var(--u) * 34);
      display: flex;
      align-items: center;
      justify-content: center;
      perspective: 1200px;
      margin-top: calc(var(--u) * 1.2);
    }
    .hf-landscape .hf-vpain-fan {
      height: calc(var(--u) * 27);
    }
    .hf-vpain-card {
      position: absolute;
      width: calc(var(--u) * 35);
      padding: calc(var(--u) * 2.4);
      border-radius: calc(var(--u) * 2.2);
      background: var(--v-card-bg);
      border: 1px solid rgba(239, 68, 68, 0.34);
      box-shadow: var(--v-shadow), 0 0 28px rgba(239, 68, 68, 0.14);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.3);
      will-change: transform, opacity;
    }
    .hf-portrait .hf-vpain-card {
      width: calc(var(--u) * 26.5);
      padding: calc(var(--u) * 1.85);
    }
    .hf-vpain-card-0 { z-index: 2; }
    .hf-vpain-card-1 { z-index: 4; border-color: rgba(239, 68, 68, 0.56); }
    .hf-vpain-card-2 { z-index: 3; }
    .hf-vpain-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--u) * 1.0);
    }
    .hf-vpain-icon {
      width: calc(var(--u) * 4.8);
      height: calc(var(--u) * 4.8);
      border-radius: calc(var(--u) * 1.3);
      background: var(--v-pain-soft);
      border: 1px solid rgba(239, 68, 68, 0.32);
      color: var(--v-pain);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hf-vsvg-icon {
      width: calc(var(--u) * 2.5);
      height: calc(var(--u) * 2.5);
    }
    .hf-vpain-badge {
      padding: calc(var(--u) * 0.45) calc(var(--u) * 1.1);
      border-radius: 999px;
      background: rgba(239, 68, 68, 0.16);
      border: 1px solid rgba(239, 68, 68, 0.45);
      color: #f87171;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.35);
      font-weight: 800;
      letter-spacing: 0.04em;
    }
    .hf-polarity-light .hf-vpain-badge {
      color: #dc2626;
    }
    .hf-vpain-title {
      font-size: calc(var(--u) * 2.35);
      font-weight: 800;
      color: var(--v-ink);
      line-height: 1.18;
    }
    .hf-vpain-sub {
      font-size: calc(var(--u) * 1.65);
      color: var(--v-muted);
      line-height: 1.32;
    }

    /* 2. BENTO STACK GRID */
    .hf-vbento-grid {
      width: 100%;
      display: grid;
      gap: calc(var(--u) * 1.6);
    }
    .hf-vbento-grid.is-cols-2 {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .hf-vbento-grid.is-cols-3 {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .hf-vbento-card {
      position: relative;
      padding: calc(var(--u) * 2.0);
      border-radius: calc(var(--u) * 2.0);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 0.9);
      overflow: hidden;
      will-change: transform, opacity;
    }
    .hf-vbento-halo {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      border: 2px solid var(--v-accent);
      box-shadow: inset 0 0 20px var(--v-accent-soft), 0 0 22px var(--v-accent-soft);
      opacity: 0;
      pointer-events: none;
    }
    .hf-vbento-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--u) * 0.8);
    }
    .hf-vbento-icon {
      width: calc(var(--u) * 4.2);
      height: calc(var(--u) * 4.2);
      border-radius: calc(var(--u) * 1.15);
      background: var(--v-accent-soft);
      color: var(--v-accent);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hf-vbento-pill {
      padding: calc(var(--u) * 0.35) calc(var(--u) * 0.95);
      border-radius: 999px;
      background: var(--v-accent-soft);
      border: 1px solid color-mix(in srgb, var(--v-accent) 40%, transparent);
      color: var(--v-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.25);
      font-weight: 800;
      letter-spacing: 0.05em;
    }
    .hf-vbento-title {
      font-size: calc(var(--u) * 2.1);
      font-weight: 800;
      color: var(--v-ink);
      line-height: 1.18;
    }
    .hf-vbento-sub {
      font-size: calc(var(--u) * 1.55);
      color: var(--v-muted);
      line-height: 1.3;
    }

    /* 3. STRIKETHROUGH COMPARE */
    .hf-vstrike-card {
      width: 100%;
      max-width: calc(var(--u) * 78);
      padding: calc(var(--u) * 2.8);
      border-radius: calc(var(--u) * 2.4);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 2.0);
    }
    .hf-vstrike-head {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: calc(var(--u) * 1.2);
      padding-bottom: calc(var(--u) * 1.4);
      border-bottom: 1px solid var(--v-card-border);
    }
    .hf-vstrike-tag {
      padding: calc(var(--u) * 0.5) calc(var(--u) * 1.3);
      border-radius: 999px;
      font-size: calc(var(--u) * 1.55);
      font-weight: 700;
    }
    .hf-vstrike-tag.is-old {
      background: rgba(239, 68, 68, 0.14);
      color: #f87171;
    }
    .hf-polarity-light .hf-vstrike-tag.is-old { color: #dc2626; }
    .hf-vstrike-tag.is-new {
      background: var(--v-accent-soft);
      color: var(--v-accent);
    }
    .hf-vstrike-arrow {
      color: var(--v-muted);
      font-weight: 700;
      font-size: calc(var(--u) * 1.8);
    }
    .hf-vstrike-rows {
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.4);
    }
    .hf-vstrike-row {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.6);
      padding: calc(var(--u) * 1.7) calc(var(--u) * 2.0);
      border-radius: calc(var(--u) * 1.5);
      text-align: left;
    }
    .hf-vstrike-row.is-bad {
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.25);
    }
    .hf-vstrike-row.is-good {
      background: color-mix(in srgb, var(--v-accent) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--v-accent) 36%, transparent);
      box-shadow: 0 0 22px var(--v-accent-soft);
    }
    .hf-vstrike-mark {
      width: calc(var(--u) * 3.8);
      height: calc(var(--u) * 3.8);
      border-radius: 999px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hf-vstrike-mark svg {
      width: calc(var(--u) * 2.0);
      height: calc(var(--u) * 2.0);
    }
    .hf-vstrike-mark.is-cross {
      background: rgba(239, 68, 68, 0.20);
      color: #ef4444;
    }
    .hf-vstrike-mark.is-check {
      background: var(--v-accent);
      color: #ffffff;
      box-shadow: 0 0 16px var(--v-accent);
    }
    .hf-vstrike-bad-wrap {
      position: relative;
      display: inline-block;
      font-size: calc(var(--u) * 2.25);
      font-weight: 700;
      color: var(--v-ink);
    }
    .hf-vstrike-line {
      position: absolute;
      left: -2%;
      right: -2%;
      top: 52%;
      height: 3.5px;
      border-radius: 999px;
      background: #ef4444;
      box-shadow: 0 0 12px rgba(239, 68, 68, 0.7);
      transform-origin: left center;
      transform: scaleX(0);
    }
    .hf-vstrike-good-text {
      font-size: calc(var(--u) * 2.25);
      font-weight: 700;
      color: var(--v-ink);
    }

    /* 4. WEBSITE SHOWCASE (Floating Squircle + macOS Window) */
    .hf-vsite-stage {
      position: relative;
      width: 100%;
      max-width: calc(var(--u) * 82);
      display: flex;
      flex-direction: column;
      align-items: center;
      padding-top: calc(var(--u) * 3.8);
    }
    .hf-vsite-squircle {
      position: absolute;
      top: 0;
      z-index: 4;
      width: calc(var(--u) * 8.4);
      height: calc(var(--u) * 8.4);
      border-radius: calc(var(--u) * 2.2);
      background: var(--v-card-bg);
      border: 1.5px solid var(--v-accent);
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.38), 0 0 26px var(--v-accent-soft);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--v-accent);
      padding: calc(var(--u) * 1.3);
    }
    .hf-vsite-logo-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      border-radius: calc(var(--u) * 1.2);
    }
    .hf-vbrowser-win {
      width: 100%;
      border-radius: calc(var(--u) * 2.2);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      overflow: hidden;
    }
    .hf-vwin-topbar {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.4);
      padding: calc(var(--u) * 1.2) calc(var(--u) * 1.8);
      border-bottom: 1px solid var(--v-card-border);
      background: rgba(0, 0, 0, 0.16);
    }
    .hf-polarity-light .hf-vwin-topbar {
      background: rgba(17, 19, 24, 0.04);
    }
    .hf-vwin-dots {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 0.7);
    }
    .hf-vwin-dots span {
      width: calc(var(--u) * 1.15);
      height: calc(var(--u) * 1.15);
      border-radius: 999px;
      display: inline-block;
    }
    .hf-vwin-dots .is-r { background: #ef4444; }
    .hf-vwin-dots .is-y { background: #f59e0b; }
    .hf-vwin-dots .is-g { background: #10b981; }
    .hf-vwin-url {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: calc(var(--u) * 0.7);
      padding: calc(var(--u) * 0.5) calc(var(--u) * 1.4);
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.12);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.45);
      color: var(--v-muted);
    }
    .hf-vwin-lock {
      width: calc(var(--u) * 1.4);
      height: calc(var(--u) * 1.4);
    }
    .hf-vbrowser-viewport {
      position: relative;
      height: calc(var(--u) * 38);
      overflow: hidden;
    }
    .hf-landscape .hf-vbrowser-viewport {
      height: calc(var(--u) * 28);
    }
    .hf-vbrowser-img {
      width: 100%;
      height: auto;
      min-height: 120%;
      object-fit: cover;
      display: block;
    }
    .hf-vbrowser-sheen {
      position: absolute;
      inset: 0;
      width: 45%;
      background: linear-gradient(105deg, transparent 0%, rgba(255, 255, 255, 0.18) 50%, transparent 100%);
      pointer-events: none;
    }
    .hf-vdir-list {
      position: relative;
      padding: calc(var(--u) * 2.2) calc(var(--u) * 2.0);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.1);
    }
    .hf-vdir-row {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.4);
      padding: calc(var(--u) * 1.3) calc(var(--u) * 1.6);
      border-radius: calc(var(--u) * 1.3);
      border: 1px solid var(--v-card-border);
      background: rgba(128, 128, 128, 0.05);
      text-align: left;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .hf-vdir-row.is-hovered {
      border-color: var(--v-accent);
      background: var(--v-accent-soft);
    }
    .hf-vdir-icon {
      color: var(--v-accent);
      display: flex;
    }
    .hf-vdir-info {
      flex: 1;
      min-width: 0;
    }
    .hf-vdir-name {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.75);
      font-weight: 700;
      color: var(--v-ink);
    }
    .hf-vdir-meta {
      font-size: calc(var(--u) * 1.4);
      color: var(--v-muted);
    }
    .hf-vdir-badge {
      padding: calc(var(--u) * 0.3) calc(var(--u) * 0.85);
      border-radius: 6px;
      background: var(--v-accent-soft);
      color: var(--v-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.25);
      font-weight: 700;
    }
    .hf-vdir-cursor {
      position: absolute;
      top: 18%;
      left: 65%;
      width: calc(var(--u) * 3.4);
      height: calc(var(--u) * 3.4);
      pointer-events: none;
      z-index: 6;
      filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.45));
    }

    /* 5. TERMINAL TYPING */
    .hf-vterm-win {
      width: 100%;
      max-width: calc(var(--u) * 82);
      border-radius: calc(var(--u) * 2.0);
      background: #0b0f19;
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.52);
      overflow: hidden;
      text-align: left;
    }
    .hf-vterm-topbar {
      background: rgba(255, 255, 255, 0.04);
      border-bottom-color: rgba(255, 255, 255, 0.10);
    }
    .hf-vterm-title {
      flex: 1;
      text-align: center;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.45);
      color: #94a3b8;
      margin-right: calc(var(--u) * 4.5);
    }
    .hf-vterm-body {
      padding: calc(var(--u) * 2.6);
      min-height: calc(var(--u) * 26);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: calc(var(--u) * 1.95);
      line-height: 1.65;
      color: #e2e8f0;
    }
    .hf-landscape .hf-vterm-body {
      min-height: calc(var(--u) * 20);
      font-size: calc(var(--u) * 1.8);
    }
    .hf-vterm-line {
      white-space: pre-wrap;
      word-break: break-word;
      margin-bottom: calc(var(--u) * 0.55);
    }
    .hf-vterm-line.is-cmd { color: #60a5fa; font-weight: 700; }
    .hf-vterm-line.is-ok { color: #34d399; font-weight: 600; }
    .hf-vterm-line.is-sub { color: #cbd5e1; }
    .hf-vterm-cursor {
      display: inline-block;
      width: calc(var(--u) * 1.05);
      height: calc(var(--u) * 2.05);
      background: #60a5fa;
      vertical-align: text-bottom;
      margin-left: 3px;
      border-radius: 2px;
    }

    /* 6. HERO ODOMETER (bento_metrics & countdown_hook) */
    .hf-vodometer-pills {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: calc(var(--u) * 1.2);
    }
    .hf-vodometer-pill {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--u) * 0.85);
      padding: calc(var(--u) * 0.85) calc(var(--u) * 1.6);
      border-radius: 999px;
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
    }
    .hf-vodometer-pill-val {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.85);
      font-weight: 800;
      color: var(--v-accent);
    }
    .hf-vodometer-pill-lbl {
      font-size: calc(var(--u) * 1.55);
      font-weight: 600;
      color: var(--v-muted);
    }
    .hf-vodometer-card {
      position: relative;
      width: 100%;
      max-width: calc(var(--u) * 72);
      padding: calc(var(--u) * 4.2) calc(var(--u) * 3.2);
      border-radius: calc(var(--u) * 2.6);
      background: var(--v-card-bg);
      border: 1px solid color-mix(in srgb, var(--v-accent) 42%, var(--v-card-border));
      box-shadow: var(--v-shadow), 0 0 42px var(--v-accent-soft);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(var(--u) * 1.2);
      overflow: hidden;
    }
    .hf-vodometer-glow {
      position: absolute;
      inset: -30% 10% auto;
      height: 60%;
      background: radial-gradient(ellipse at center, var(--v-accent-soft) 0%, transparent 72%);
      pointer-events: none;
    }
    .hf-vodometer-spark {
      width: calc(var(--u) * 4.4);
      height: calc(var(--u) * 4.4);
      color: var(--v-accent);
      filter: drop-shadow(0 0 14px var(--v-accent));
    }
    .hf-vodometer-spark svg {
      width: 100%;
      height: 100%;
    }
    .hf-vodometer-value {
      font-family: var(--v-font-display);
      font-size: calc(var(--u) * 11.2);
      font-weight: 900;
      letter-spacing: -0.045em;
      line-height: 0.96;
      color: var(--v-ink);
      font-variant-numeric: tabular-nums;
    }
    .hf-landscape .hf-vodometer-value {
      font-size: calc(var(--u) * 9.5);
    }
    .hf-vodometer-label {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.9);
      font-weight: 800;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--v-accent);
    }
    .hf-vodometer-note {
      font-size: calc(var(--u) * 1.8);
      color: var(--v-muted);
    }

    /* 7. MATRIX NODES */
    .hf-vmatrix-card {
      width: 100%;
      max-width: calc(var(--u) * 84);
      padding: calc(var(--u) * 2.2);
      border-radius: calc(var(--u) * 2.2);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.6);
    }
    .hf-vmatrix-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--u) * 1.2);
    }
    .hf-vmatrix-label {
      font-size: calc(var(--u) * 1.75);
      font-weight: 700;
      color: var(--v-muted);
    }
    .hf-vmatrix-counter {
      padding: calc(var(--u) * 0.45) calc(var(--u) * 1.2);
      border-radius: 999px;
      background: var(--v-accent-soft);
      border: 1px solid color-mix(in srgb, var(--v-accent) 48%, transparent);
      color: var(--v-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.45);
      font-weight: 800;
    }
    .hf-vmatrix-grid {
      display: grid;
      gap: calc(var(--u) * 1.0);
    }
    .hf-vmatrix-grid.is-cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .hf-vmatrix-grid.is-cols-8 { grid-template-columns: repeat(8, minmax(0, 1fr)); }
    .hf-vmatrix-node {
      position: relative;
      padding: calc(var(--u) * 1.35) calc(var(--u) * 0.6);
      border-radius: calc(var(--u) * 1.1);
      background: rgba(128, 128, 128, 0.08);
      border: 1px solid var(--v-card-border);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(var(--u) * 0.65);
      opacity: 0.46;
      will-change: transform, opacity;
    }
    .hf-vmatrix-node-glow {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      border: 1.5px solid var(--v-accent);
      box-shadow: 0 0 18px var(--v-accent-soft), inset 0 0 12px var(--v-accent-soft);
      opacity: 0;
      pointer-events: none;
    }
    .hf-vmatrix-led {
      width: calc(var(--u) * 0.9);
      height: calc(var(--u) * 0.9);
      border-radius: 999px;
      background: var(--v-muted);
    }
    .hf-vmatrix-node.is-lit {
      opacity: 1;
      background: var(--v-accent-soft);
    }
    .hf-vmatrix-node.is-lit .hf-vmatrix-led {
      background: var(--v-accent);
      box-shadow: 0 0 10px var(--v-accent);
    }
    .hf-vmatrix-node.is-lit .hf-vmatrix-code {
      color: var(--v-ink);
    }
    .hf-vmatrix-code {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.2);
      font-weight: 700;
      color: var(--v-muted);
    }

    /* 8. ISOMETRIC STACK + 16-SLOT CAPACITY RULER */
    .hf-viso-stack {
      width: 100%;
      max-width: calc(var(--u) * 74);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.15);
      perspective: 900px;
    }
    .hf-viso-card {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.6);
      padding: calc(var(--u) * 1.55) calc(var(--u) * 2.0);
      border-radius: calc(var(--u) * 1.6);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      text-align: left;
    }
    .hf-viso-step {
      padding: calc(var(--u) * 0.65) calc(var(--u) * 1.15);
      border-radius: calc(var(--u) * 0.95);
      background: var(--v-accent-soft);
      color: var(--v-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.6);
      font-weight: 800;
      flex-shrink: 0;
    }
    .hf-viso-title {
      font-size: calc(var(--u) * 2.05);
      font-weight: 800;
      color: var(--v-ink);
    }
    .hf-viso-detail {
      font-size: calc(var(--u) * 1.55);
      color: var(--v-muted);
    }
    .hf-vcap-wrap {
      width: 100%;
      max-width: calc(var(--u) * 74);
      padding: calc(var(--u) * 1.6) calc(var(--u) * 2.0);
      border-radius: calc(var(--u) * 1.6);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.0);
    }
    .hf-vcap-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.35);
      font-weight: 800;
    }
    .hf-vcap-lbl { color: var(--v-muted); letter-spacing: 0.08em; }
    .hf-vcap-pct { color: var(--v-accent); }
    .hf-vcap-ruler {
      display: grid;
      grid-template-columns: repeat(16, minmax(0, 1fr));
      gap: calc(var(--u) * 0.55);
    }
    .hf-vcap-slot {
      height: calc(var(--u) * 2.8);
      border-radius: 4px;
      background: rgba(128, 128, 128, 0.16);
      border: 1px solid var(--v-card-border);
      transition: background 0.12s ease, box-shadow 0.12s ease;
    }
    .hf-vcap-slot.is-filled {
      background: linear-gradient(180deg, var(--v-accent-2), var(--v-accent));
      border-color: var(--v-accent);
      box-shadow: 0 0 12px var(--v-accent-soft);
    }

    /* 9. BRAND LOGO OUTRO & VIRAL HERO */
    .hf-voutro-stack {
      gap: calc(var(--u) * 2.4);
    }
    .hf-voutro-kicker {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.85);
      font-weight: 700;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--v-accent);
    }
    .hf-voutro-squircle,
    .hf-vhero-squircle {
      width: calc(var(--u) * 16.5);
      height: calc(var(--u) * 16.5);
      border-radius: calc(var(--u) * 4.0);
      background: var(--v-card-bg);
      border: 1.5px solid color-mix(in srgb, var(--v-accent) 45%, var(--v-card-border));
      box-shadow: var(--v-shadow), 0 0 42px var(--v-accent-soft);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: calc(var(--u) * 2.2);
    }
    .hf-voutro-logo-img,
    .hf-vhero-squircle img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      border-radius: calc(var(--u) * 2.0);
    }
    .hf-voutro-monogram {
      font-family: var(--v-font-display);
      font-size: calc(var(--u) * 7.8);
      font-weight: 900;
      color: var(--v-accent);
    }
    .hf-voutro-url-pill {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--u) * 1.2);
      padding: calc(var(--u) * 1.4) calc(var(--u) * 3.0);
      border-radius: 999px;
      background: var(--v-accent);
      color: #ffffff;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 2.05);
      font-weight: 800;
      box-shadow: 0 14px 34px var(--v-accent-soft);
    }
    .hf-vhero-emblem {
      position: relative;
      width: calc(var(--u) * 11.5);
      height: calc(var(--u) * 11.5);
      border-radius: calc(var(--u) * 3.0);
      background: var(--v-accent-soft);
      border: 1.5px solid color-mix(in srgb, var(--v-accent) 52%, transparent);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 0 34px var(--v-accent-soft);
    }
    .hf-vhero-emblem-core {
      width: calc(var(--u) * 5.0);
      height: calc(var(--u) * 5.0);
      border-radius: calc(var(--u) * 1.4);
      background: linear-gradient(135deg, var(--v-accent), var(--v-accent-2));
      transform: rotate(45deg);
      box-shadow: 0 0 22px var(--v-accent);
    }
    .hf-vhero-bg-wrap {
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
    }
    .hf-vhero-bg-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.22;
      filter: blur(2px);
    }
    .hf-vhero-bg-scrim {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, transparent 10%, var(--v-bg) 88%);
    }

    /* 10. SOCIAL CTA CARD */
    .hf-vsocial-stage {
      width: 100%;
      max-width: calc(var(--u) * 68);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.6);
    }
    .hf-vsocial-card {
      position: relative;
      padding: calc(var(--u) * 2.2);
      border-radius: calc(var(--u) * 2.4);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.5);
      text-align: left;
    }
    .hf-vsocial-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--u) * 1.2);
    }
    .hf-vsocial-author {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.2);
    }
    .hf-vsocial-avatar {
      width: calc(var(--u) * 5.6);
      height: calc(var(--u) * 5.6);
      border-radius: 999px;
      background: linear-gradient(135deg, var(--v-accent), var(--v-accent-2));
      color: #ffffff;
      font-weight: 900;
      font-size: calc(var(--u) * 2.4);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .hf-vsocial-avatar img { width: 100%; height: 100%; object-fit: cover; }
    .hf-vsocial-handle {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 0.6);
      font-size: calc(var(--u) * 1.95);
      font-weight: 800;
      color: var(--v-ink);
    }
    .hf-vsocial-verified {
      width: calc(var(--u) * 1.85);
      height: calc(var(--u) * 1.85);
      color: #3b82f6;
    }
    .hf-vsocial-meta {
      font-size: calc(var(--u) * 1.4);
      color: var(--v-muted);
    }
    .hf-vsocial-follow-btn {
      padding: calc(var(--u) * 0.75) calc(var(--u) * 1.9);
      border-radius: 999px;
      background: var(--v-accent);
      color: #ffffff;
      font-size: calc(var(--u) * 1.55);
      font-weight: 800;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .hf-vsocial-follow-btn.is-following {
      background: rgba(16, 185, 129, 0.18);
      border: 1px solid rgba(16, 185, 129, 0.55);
      color: #10b981;
    }
    .hf-vsocial-preview {
      padding: calc(var(--u) * 1.4) calc(var(--u) * 1.6);
      border-radius: calc(var(--u) * 1.4);
      background: rgba(128, 128, 128, 0.08);
      border: 1px solid var(--v-card-border);
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.2);
    }
    .hf-vsocial-kw-pill {
      padding: calc(var(--u) * 0.4) calc(var(--u) * 1.0);
      border-radius: 8px;
      background: var(--v-accent-soft);
      color: var(--v-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.55);
      font-weight: 800;
    }
    .hf-vsocial-preview-txt {
      font-size: calc(var(--u) * 1.75);
      font-weight: 700;
      color: var(--v-ink);
    }
    .hf-vsocial-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: calc(var(--u) * 0.4) 0;
    }
    .hf-vsocial-act-left {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.8);
    }
    .hf-vsocial-act-ico,
    .hf-vsocial-save-btn {
      width: calc(var(--u) * 3.0);
      height: calc(var(--u) * 3.0);
      color: var(--v-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .hf-vsocial-act-ico.is-heart { color: #ef4444; }
    .hf-vsocial-save-btn.is-saved {
      color: #f59e0b;
      transform: scale(1.12);
    }
    .hf-vsocial-save-btn.is-saved svg {
      fill: #f59e0b;
    }
    .hf-vsocial-comment-bar {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.0);
      padding: calc(var(--u) * 0.7) calc(var(--u) * 0.8) calc(var(--u) * 0.7) calc(var(--u) * 1.6);
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.10);
      border: 1px solid var(--v-card-border);
    }
    .hf-vsocial-comment-input {
      flex: 1;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.85);
      font-weight: 800;
      color: var(--v-ink);
      min-height: calc(var(--u) * 2.4);
      display: flex;
      align-items: center;
    }
    .hf-vsocial-caret {
      display: inline-block;
      width: 2.5px;
      height: calc(var(--u) * 2.1);
      background: var(--v-accent);
      margin-left: 2px;
      opacity: 0;
    }
    .hf-vsocial-caret.is-typing { opacity: 1; }
    .hf-vsocial-send-btn {
      padding: calc(var(--u) * 0.75) calc(var(--u) * 1.8);
      border-radius: 999px;
      background: var(--v-accent);
      color: #ffffff;
      font-size: calc(var(--u) * 1.5);
      font-weight: 800;
    }
    .hf-vsocial-send-btn.is-sent {
      background: #10b981;
      box-shadow: 0 0 18px rgba(16, 185, 129, 0.5);
    }
    .hf-vsocial-cursor {
      position: absolute;
      top: 0;
      left: 0;
      width: calc(var(--u) * 3.8);
      height: calc(var(--u) * 3.8);
      pointer-events: none;
      z-index: 12;
      filter: drop-shadow(0 5px 12px rgba(0, 0, 0, 0.45));
    }
    .hf-vsocial-cursor svg {
      width: 100%;
      height: 100%;
    }
    .hf-vsocial-cursor-ring {
      position: absolute;
      top: -6px;
      left: -6px;
      width: calc(var(--u) * 3.0);
      height: calc(var(--u) * 3.0);
      border-radius: 999px;
      border: 2px solid var(--v-accent);
      opacity: 0;
    }
    .hf-vsocial-dm-card {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.4);
      padding: calc(var(--u) * 1.6) calc(var(--u) * 2.0);
      border-radius: calc(var(--u) * 1.8);
      background: var(--v-card-bg);
      border: 1.5px solid var(--v-accent);
      box-shadow: 0 14px 36px var(--v-accent-soft);
      text-align: left;
    }
    .hf-vsocial-dm-ico {
      width: calc(var(--u) * 4.6);
      height: calc(var(--u) * 4.6);
      border-radius: calc(var(--u) * 1.2);
      background: var(--v-accent-soft);
      color: var(--v-accent);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hf-vsocial-dm-copy { flex: 1; }
    .hf-vsocial-dm-kicker {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.25);
      font-weight: 800;
      color: #10b981;
      letter-spacing: 0.06em;
    }
    .hf-vsocial-dm-url {
      font-size: calc(var(--u) * 1.95);
      font-weight: 800;
      color: var(--v-ink);
    }
    .hf-vsocial-dm-arrow {
      font-size: calc(var(--u) * 2.4);
      font-weight: 800;
      color: var(--v-accent);
    }

    /* Remaining Viral Archetypes (media, timeline, quote, compare) */
    .hf-vmedia-frame {
      position: relative;
      width: 100%;
      max-width: calc(var(--u) * 80);
      height: calc(var(--u) * 38);
      border-radius: calc(var(--u) * 2.2);
      overflow: hidden;
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
    }
    .hf-landscape .hf-vmedia-frame { height: calc(var(--u) * 28); }
    .hf-vmedia-img,
    .hf-vmedia-vid,
    .hf-vmedia-fallback {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .hf-vmedia-fallback {
      background: linear-gradient(135deg, var(--v-accent-soft), var(--v-card-bg));
    }
    .hf-vmedia-scrim {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, transparent 50%, rgba(0, 0, 0, 0.35) 100%);
      pointer-events: none;
    }
    .hf-vtimeline-list {
      width: 100%;
      max-width: calc(var(--u) * 76);
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.3);
    }
    .hf-vtimeline-row {
      display: flex;
      align-items: center;
      gap: calc(var(--u) * 1.8);
      padding: calc(var(--u) * 1.7) calc(var(--u) * 2.1);
      border-radius: calc(var(--u) * 1.7);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      text-align: left;
    }
    .hf-vtimeline-num {
      width: calc(var(--u) * 4.8);
      height: calc(var(--u) * 4.8);
      border-radius: 999px;
      background: var(--v-accent-soft);
      border: 1.5px solid var(--v-accent);
      color: var(--v-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: calc(var(--u) * 1.75);
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hf-vtimeline-title {
      font-size: calc(var(--u) * 2.1);
      font-weight: 800;
      color: var(--v-ink);
    }
    .hf-vtimeline-detail {
      font-size: calc(var(--u) * 1.6);
      color: var(--v-muted);
    }
    .hf-vstop-tag {
      margin-left: calc(var(--u) * 0.8);
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--v-accent-soft);
      color: var(--v-accent);
      font-size: calc(var(--u) * 1.25);
    }
    .hf-vquote-card {
      position: relative;
      width: 100%;
      max-width: calc(var(--u) * 80);
      padding: calc(var(--u) * 4.0) calc(var(--u) * 4.2) calc(var(--u) * 4.0) calc(var(--u) * 5.2);
      border-radius: calc(var(--u) * 2.2);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      box-shadow: var(--v-shadow);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 1.6);
    }
    .hf-vquote-bar {
      position: absolute;
      left: 0;
      top: calc(var(--u) * 3.0);
      bottom: calc(var(--u) * 3.0);
      width: calc(var(--u) * 0.9);
      border-radius: 0 999px 999px 0;
      background: var(--v-accent);
    }
    .hf-vquote-mark {
      font-family: var(--font-serif);
      font-size: calc(var(--u) * 7.5);
      line-height: 0.6;
      color: var(--v-accent);
    }
    .hf-vquote-text {
      font-family: var(--v-font-display);
      font-size: calc(var(--u) * 3.8);
      font-weight: 800;
      line-height: 1.22;
      color: var(--v-ink);
    }
    .hf-vquote-author {
      font-size: calc(var(--u) * 1.8);
      font-weight: 600;
      color: var(--v-muted);
    }
    .hf-vcomp-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: calc(var(--u) * 1.8);
    }
    .hf-vcomp-col {
      padding: calc(var(--u) * 2.2);
      border-radius: calc(var(--u) * 1.8);
      background: var(--v-card-bg);
      border: 1px solid var(--v-card-border);
      text-align: left;
    }
    .hf-vcomp-col.is-right { border-color: var(--v-accent); }
    .hf-vcomp-head {
      font-size: calc(var(--u) * 2.0);
      font-weight: 800;
      margin-bottom: calc(var(--u) * 1.0);
      color: var(--v-ink);
    }
    .hf-vcomp-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: calc(var(--u) * 0.8);
      font-size: calc(var(--u) * 1.65);
      color: var(--v-muted);
    }${
      isHeadlessFast
        ? `
    .hf-headless-fast *,
    .hf-headless-fast *::before,
    .hf-headless-fast *::after {
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      will-change: auto !important;
    }
    .hf-headless-fast .hf-grain-overlay {
      display: none !important;
    }
    .hf-headless-fast .hf-beat {
      filter: none !important;
    }
    .hf-headless-fast .hf-viral-card,
    .hf-headless-fast .hf-vpain-card,
    .hf-headless-fast .hf-vbento-card,
    .hf-headless-fast .hf-vcomp-card,
    .hf-headless-fast .hf-vcta-card,
    .hf-headless-fast .hf-vterm-win,
    .hf-headless-fast .hf-vbrowser-win {
      background: var(--v-card-solid, rgba(13, 20, 38, 0.94));
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35) !important;
    }
    .hf-headless-fast #hf-stage[data-active-polarity="light"] .hf-vpain-card,
    .hf-headless-fast #hf-stage[data-active-polarity="light"] .hf-vbento-card,
    .hf-headless-fast #hf-stage[data-active-polarity="light"] .hf-vcomp-card,
    .hf-headless-fast #hf-stage[data-active-polarity="light"] .hf-vcta-card {
      background: rgba(255, 255, 255, 0.96);
    }`
        : ''
    }
  </style>
</head>
<body${isHeadlessFast ? ' class="hf-headless-fast"' : ''}>
  <div id="hf-viewport-wrap">
    <main id="hf-stage" class="${aspectClass}${captionsConfig.enabled ? ' hf-captions-on' : ''}${opusWorldClass ? ` ${opusWorldClass}` : ''}${projectViralWorld ? ` hf-viral-stage ${projectViralWorld}` : ''}" data-active-polarity="${beatMeta[0]?.polarity || 'dark'}" data-active-viral="${beatMeta[0]?.isViral ? 'true' : 'false'}">
      <div class="hf-orb hf-orb-1"></div>
      <div class="hf-orb hf-orb-2"></div>
      <div class="hf-orb hf-orb-3"></div>
      <div class="hf-mesh-grid"></div>
      ${opusBackdropMarkup}

      <div class="hf-progress-track">
        <div id="hf-progress-fill"></div>
      </div>

      ${!projectViralWorld && project.watermarkText ? `<div class="hf-watermark">${escHtml(project.watermarkText)}</div>` : ''}

      <div id="hf-beats-root">
        ${beatsMarkup}
      </div>

      ${opusForegroundMarkup}

      <div id="hf-figma-top-phrase" aria-hidden="true"></div>

      <div
        id="hf-caption-layer"
        class="pos-${escHtml(captionsConfig.position)} cap-${escHtml(captionsConfig.style)}${captionsConfig.uppercase ? ' hf-cap-uppercase' : ''}"
      >
        <div id="hf-caption-box" class="hf-caption-box is-empty"></div>
      </div>

      <svg class="hf-grain-overlay" width="100%" height="100%" aria-hidden="true">
        <filter id="hf-noise-filter">
          <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#hf-noise-filter)" />
      </svg>
    </main>
  </div>

  <script>${gsapCode}</script>
  <script>
    (function () {
      var BEATS_META = ${safeJsonForScript(beatMeta)};
      var TOTAL_DURATION = ${totalDuration.toFixed(4)};
      var CAPTIONS_CFG = ${safeJsonForScript(captionsConfig)};
      var OPUS_WORLD = ${safeJsonForScript(opusWorldClass)};
      var W = ${W};
      var H = ${H};

      var stageEl = document.getElementById('hf-stage');
      var captionBox = document.getElementById('hf-caption-box');
      var captionLayer = document.getElementById('hf-caption-layer');
      var figmaTopEl = document.getElementById('hf-figma-top-phrase');
      if (!CAPTIONS_CFG.enabled && captionLayer) {
        captionLayer.style.display = 'none';
      }

      function escapeCapHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      }

      function normCapTok(str) {
        return String(str || '')
          .toLowerCase()
          .replace(/^[^\\w\\u0400-\\u04FF%+$]+|[^\\w\\u0400-\\u04FF%+$]+$/g, '');
      }

      var lastCapKey = '';
      var lastPolarityKey = '';
      var lastFigmaTopKey = '';
      function updateCaptionForTime(tSec) {
        var active = null;
        for (var i = 0; i < BEATS_META.length; i++) {
          var bm = BEATS_META[i];
          if (tSec >= bm.startSec && tSec < bm.startSec + bm.durationSec) {
            active = bm;
            break;
          }
        }
        if (!active && BEATS_META.length > 0 && tSec >= TOTAL_DURATION - 0.05) {
          active = BEATS_META[BEATS_META.length - 1];
        }

        if (active && stageEl) {
          var polKey = (active.polarity || 'dark') + ':' + (active.isViral ? '1' : '0');
          if (polKey !== lastPolarityKey) {
            stageEl.setAttribute('data-active-polarity', active.polarity || 'dark');
            stageEl.setAttribute('data-active-viral', active.isViral ? 'true' : 'false');
            lastPolarityKey = polKey;
          }
        }

        if (figmaTopEl) {
          var showTopFigma = Boolean(
            active &&
            active.highlightWord &&
            (active.viralWorld === 'hf-viral-polarity' || CAPTIONS_CFG.style === 'figma-highlight')
          );
          if (showTopFigma && active) {
            var activeBeatNode = document.querySelectorAll('.hf-beat')[active.idx];
            var hasInlineFigma = activeBeatNode && activeBeatNode.querySelector('.hf-figma-box');
            if (hasInlineFigma) showTopFigma = false;
          }
          var fKey = showTopFigma && active ? active.idx + ':' + active.highlightWord : 'NONE';
          if (fKey !== lastFigmaTopKey) {
            lastFigmaTopKey = fKey;
            if (showTopFigma && active) {
              figmaTopEl.innerHTML =
                '<span class="hf-figma-box hf-figma-top-chip">' +
                '<span class="hf-figma-dot hf-figma-dot-tl" aria-hidden="true"></span>' +
                '<span class="hf-figma-dot hf-figma-dot-br" aria-hidden="true"></span>' +
                escapeCapHtml(active.highlightWord) +
                '</span>';
              figmaTopEl.classList.add('is-visible');
            } else {
              figmaTopEl.innerHTML = '';
              figmaTopEl.classList.remove('is-visible');
            }
          }
        }

        if (!CAPTIONS_CFG.enabled || !captionBox) return;
        if (!active || active.hideCaption || !active.narration.trim()) {
          if (lastCapKey !== 'EMPTY') {
            captionBox.innerHTML = '';
            captionBox.classList.add('is-empty');
            lastCapKey = 'EMPTY';
          }
          return;
        }

        var words = active.narration.trim().split(/\\s+/);
        var localT = Math.max(0, tSec - active.startSec);
        var speechSpan = Math.max(0.45, Math.min(active.durationSec, active.audioDurationSec || active.durationSec) * 0.92);
        var ratio = Math.min(0.999, localT / speechSpan);
        var activeIdx = Math.min(words.length - 1, Math.floor(ratio * words.length));

        var isViralCap =
          active.isViral ||
          CAPTIONS_CFG.style === 'viral-karaoke' ||
          CAPTIONS_CFG.style === 'figma-highlight';
        var windowSize = isViralCap
          ? (W < H ? 4 : 5)
          : (words.length > 10 ? 6 : words.length);
        var chunkIdx = Math.floor(activeIdx / windowSize);
        var startWord = chunkIdx * windowSize;
        var endWord = Math.min(words.length, startWord + windowSize);
        var key = active.idx + ':' + startWord + ':' + activeIdx;
        if (key === lastCapKey) return;
        lastCapKey = key;

        var hlTokens = String(active.highlightWord || '')
          .trim()
          .split(/\\s+/)
          .map(normCapTok)
          .filter(Boolean);
        var useFigmaCap =
          CAPTIONS_CFG.style === 'figma-highlight' ||
          active.viralWorld === 'hf-viral-polarity';

        captionBox.classList.remove('is-empty');
        var html = '';
        for (var w = startWord; w < endWord; w++) {
          var cls = w === activeIdx ? 'hf-cap-word is-active' : 'hf-cap-word';
          var safeW = escapeCapHtml(words[w]);
          var wNorm = normCapTok(words[w]);
          var isHlMatch = Boolean(wNorm && wNorm.length >= 2 && hlTokens.indexOf(wNorm) !== -1);
          if (useFigmaCap && isHlMatch) {
            html +=
              '<span class="hf-figma-box">' +
              '<span class="hf-figma-dot hf-figma-dot-tl" aria-hidden="true"></span>' +
              '<span class="hf-figma-dot hf-figma-dot-br" aria-hidden="true"></span>' +
              '<span class="' + cls + '">' + safeW + '</span>' +
              '</span>';
          } else {
            html += '<span class="' + cls + '">' + safeW + '</span>';
          }
        }
        captionBox.innerHTML = html;
      }

      function easeOutCubic(x) {
        var t = Math.max(0, Math.min(1, x));
        return 1 - Math.pow(1 - t, 3);
      }

      function formatOdometerValue(rawTarget, progress) {
        var s = String(rawTarget || '').trim();
        var m = /^([^0-9.-]*)([0-9][0-9,.]*)(.*)$/.exec(s);
        if (!m) return s;
        var prefix = m[1] || '';
        var numStr = m[2] || '0';
        var suffix = m[3] || '';
        var hasComma = numStr.indexOf(',') !== -1;
        var cleanNum = numStr.replace(/,/g, '');
        var dotIdx = cleanNum.indexOf('.');
        var decimals = dotIdx >= 0 ? cleanNum.length - dotIdx - 1 : 0;
        var targetNum = parseFloat(cleanNum);
        if (!isFinite(targetNum)) return s;
        var current = targetNum * progress;
        var formatted;
        if (decimals > 0) {
          formatted = current.toFixed(decimals);
        } else {
          var rounded = Math.round(current);
          formatted = String(rounded);
          if (numStr.length > 1 && numStr.charAt(0) === '0' && rounded < 10) {
            formatted = '0' + formatted;
          }
        }
        if (hasComma) {
          var parts = formatted.split('.');
          parts[0] = parts[0].replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
          formatted = parts.join('.');
        }
        return prefix + formatted + suffix;
      }

      function updateViralWidgetsForTime(tSec) {
        var beatNodes = document.querySelectorAll('.hf-beat');
        for (var i = 0; i < BEATS_META.length; i++) {
          var meta = BEATS_META[i];
          if (!meta.isViral) continue;
          if (tSec < meta.startSec - 0.1 || tSec > meta.startSec + meta.durationSec + 0.35) continue;
          var el = beatNodes[i];
          if (!el) continue;

          var localT = Math.max(0, tSec - meta.startSec);
          var dur = meta.durationSec;

          if (meta.archetype === 'terminal_typing') {
            var termWrap = el.querySelector('.hf-vterm-lines');
            if (termWrap) {
              var lines = meta.terminalLines || [];
              var totalChars = 0;
              for (var li = 0; li < lines.length; li++) totalChars += lines[li].length;
              var span = Math.max(0.8, dur * 0.78);
              var prog = Math.max(0, Math.min(1, (localT - 0.15) / span));
              var charsLeft = Math.floor(prog * totalChars);
              var cursorOn = Math.floor(tSec * 2.8) % 2 === 0;
              var htmlOut = '';
              var placedCursor = false;
              for (var li2 = 0; li2 < lines.length; li2++) {
                var fullLine = lines[li2];
                if (charsLeft <= 0 && li2 > 0) break;
                var take = Math.max(0, Math.min(fullLine.length, charsLeft));
                charsLeft -= take;
                var sliceStr = fullLine.slice(0, take);
                var lineCls = 'hf-vterm-line';
                if (fullLine.charAt(0) === '$' || fullLine.charAt(0) === '›') lineCls += ' is-cmd';
                else if (fullLine.charAt(0) === '✓') lineCls += ' is-ok';
                else lineCls += ' is-sub';
                var needsCursor = !placedCursor && (take < fullLine.length || li2 === lines.length - 1 || charsLeft <= 0);
                var cursorHtml = needsCursor
                  ? '<span class="hf-vterm-cursor" style="opacity:' + (cursorOn ? '1' : '0.15') + '"></span>'
                  : '';
                if (needsCursor) placedCursor = true;
                htmlOut += '<div class="' + lineCls + '">' + escapeCapHtml(sliceStr) + cursorHtml + '</div>';
              }
              termWrap.innerHTML = htmlOut;
            }
          } else if (meta.archetype === 'bento_metrics' || meta.archetype === 'countdown_hook') {
            var odoEl = el.querySelector('.hf-vodometer-value');
            if (odoEl) {
              var odoSpan = Math.max(0.65, Math.min(1.65, dur * 0.56));
              var odoProg = easeOutCubic(Math.max(0, Math.min(1, (localT - 0.16) / odoSpan)));
              odoEl.textContent = formatOdometerValue(meta.odometerTarget, odoProg);
            }
          } else if (meta.archetype === 'matrix_nodes') {
            var targetNodes = el.querySelectorAll('.hf-vmatrix-node.is-target-active');
            var mCounter = el.querySelector('.hf-vmatrix-counter');
            var mProg = Math.max(0, Math.min(1, (localT - 0.22) / Math.max(0.7, dur * 0.56)));
            var litCount = Math.min(targetNodes.length, Math.floor(mProg * (targetNodes.length + 0.001)));
            for (var ni = 0; ni < targetNodes.length; ni++) {
              if (ni < litCount) targetNodes[ni].classList.add('is-lit');
              else targetNodes[ni].classList.remove('is-lit');
            }
            if (mCounter) {
              mCounter.textContent = litCount + ' / ' + meta.matrixActive + ' FAOL';
            }
          } else if (meta.archetype === 'isometric_stack') {
            var slots = el.querySelectorAll('.hf-vcap-slot');
            var pctEl = el.querySelector('.hf-vcap-pct');
            var cProg = easeOutCubic(Math.max(0, Math.min(1, (localT - 0.22) / Math.max(0.8, dur * 0.68))));
            var filledCount = Math.round(cProg * slots.length);
            for (var si = 0; si < slots.length; si++) {
              if (si < filledCount) slots[si].classList.add('is-filled');
              else slots[si].classList.remove('is-filled');
            }
            if (pctEl) pctEl.textContent = Math.round(cProg * 100) + '%';
          } else if (meta.archetype === 'website_showcase') {
            var dirRows = el.querySelectorAll('.hf-vdir-row');
            if (dirRows.length > 0) {
              var hIdx = localT < dur * 0.42 ? 0 : localT < dur * 0.68 ? 1 : Math.min(2, dirRows.length - 1);
              for (var di = 0; di < dirRows.length; di++) {
                if (di === hIdx) dirRows[di].classList.add('is-hovered');
                else dirRows[di].classList.remove('is-hovered');
              }
            }
          } else if (meta.archetype === 'social_cta_card') {
            var followBtn = el.querySelector('.hf-vsocial-follow-btn');
            var saveBtn = el.querySelector('.hf-vsocial-save-btn');
            var commentTxt = el.querySelector('.hf-vsocial-comment-text');
            var caretEl = el.querySelector('.hf-vsocial-caret');
            var sendBtn = el.querySelector('.hf-vsocial-send-btn');

            var isFollowed = localT >= dur * 0.34;
            if (followBtn) {
              if (isFollowed) {
                followBtn.classList.add('is-following');
                followBtn.textContent = 'Following ✓';
              } else {
                followBtn.classList.remove('is-following');
                followBtn.textContent = 'Follow';
              }
            }
            var isSaved = localT >= dur * 0.54;
            if (saveBtn) {
              if (isSaved) saveBtn.classList.add('is-saved');
              else saveBtn.classList.remove('is-saved');
            }
            var kw = meta.ctaKeyword || 'STUDIO';
            var typeStart = dur * 0.56;
            var typeEnd = dur * 0.76;
            var typeProg = Math.max(0, Math.min(1, (localT - typeStart) / Math.max(0.25, typeEnd - typeStart)));
            var typedCount = Math.floor(typeProg * (kw.length + 0.001));
            if (commentTxt) commentTxt.textContent = kw.slice(0, typedCount);
            if (caretEl) {
              if (localT >= typeStart && localT <= dur * 0.85 && Math.floor(tSec * 3) % 2 === 0) {
                caretEl.classList.add('is-typing');
              } else {
                caretEl.classList.remove('is-typing');
              }
            }
            if (sendBtn) {
              if (localT >= dur * 0.78) sendBtn.classList.add('is-sent');
              else sendBtn.classList.remove('is-sent');
            }
          }
        }
      }

      var master = gsap.timeline({ paused: true });

      // Global deterministic ambient orbs & top progress bar
      master.to('#hf-progress-fill', { scaleX: 1, duration: TOTAL_DURATION, ease: 'none' }, 0);
      master.to('.hf-orb-1', { x: 70, y: 55, scale: 1.14, duration: TOTAL_DURATION, ease: 'sine.inOut' }, 0);
      master.to('.hf-orb-2', { x: -65, y: -45, scale: 1.18, duration: TOTAL_DURATION, ease: 'sine.inOut' }, 0);
      master.to('.hf-orb-3', { x: -45, y: 40, scale: 0.9, duration: TOTAL_DURATION, ease: 'sine.inOut' }, 0);

      // Opuscar Film Worlds global deterministic overlay choreography
      if (OPUS_WORLD === 'hf-opus-keynote') {
        var spotlightEl = document.querySelector('.hf-opus-spotlight');
        var spotlightBeam2 = document.querySelector('.hf-opus-spotlight-beam2');
        if (spotlightEl) {
          master.fromTo(
            spotlightEl,
            { xPercent: -16, rotation: -11, opacity: 0.72 },
            { xPercent: 18, rotation: 11, opacity: 1, duration: TOTAL_DURATION, ease: 'sine.inOut' },
            0
          );
        }
        if (spotlightBeam2) {
          master.fromTo(
            spotlightBeam2,
            { xPercent: 12, opacity: 0.4 },
            { xPercent: -12, opacity: 0.72, duration: TOTAL_DURATION, ease: 'sine.inOut' },
            0
          );
        }
      } else if (OPUS_WORLD === 'hf-opus-artdeco') {
        var sunburstEl = document.querySelector('.hf-opus-sunburst');
        var frameOuter = document.querySelector('.hf-opus-deco-frame-outer');
        var frameInner = document.querySelector('.hf-opus-deco-frame-inner');
        if (sunburstEl) {
          master.fromTo(
            sunburstEl,
            { rotation: -10 },
            { rotation: 26, duration: TOTAL_DURATION, ease: 'none' },
            0
          );
        }
        if (frameOuter) {
          master.fromTo(
            frameOuter,
            { scale: 1.03, opacity: 0 },
            { scale: 1, opacity: 1, duration: 0.65, ease: 'power3.out' },
            0
          );
        }
        if (frameInner) {
          master.fromTo(
            frameInner,
            { scale: 0.97, opacity: 0 },
            { scale: 1, opacity: 1, duration: 0.75, ease: 'power3.out' },
            0.08
          );
        }
      } else if (OPUS_WORLD === 'hf-opus-lighttable') {
        var loupeEl = document.querySelector('.hf-opus-loupe');
        if (loupeEl) {
          var halfDur = TOTAL_DURATION * 0.5;
          master.fromTo(
            loupeEl,
            { x: -W * 0.14, y: -H * 0.08, rotation: -8, scale: 0.96 },
            { x: W * 0.15, y: H * 0.05, rotation: 6, scale: 1.04, duration: halfDur, ease: 'sine.inOut' },
            0
          );
          master.to(
            loupeEl,
            { x: -W * 0.05, y: H * 0.12, rotation: -3, scale: 0.98, duration: Math.max(0.2, TOTAL_DURATION - halfDur), ease: 'sine.inOut' },
            halfDur
          );
        }
      } else if (OPUS_WORLD === 'hf-opus-radar') {
        var scanBeam = document.querySelector('.hf-opus-scanbeam');
        var radarSweep = document.querySelector('.hf-opus-radar-sweep');
        if (scanBeam) {
          var sweepPeriod = Math.min(3.2, Math.max(2.0, TOTAL_DURATION / Math.max(1, Math.round(TOTAL_DURATION / 2.8))));
          var sweepCount = Math.max(1, Math.ceil(TOTAL_DURATION / sweepPeriod));
          gsap.set(scanBeam, { y: -40 });
          for (var sc = 0; sc < sweepCount; sc++) {
            var swStart = sc * sweepPeriod;
            var swDur = Math.min(sweepPeriod, TOTAL_DURATION - swStart);
            if (swDur <= 0.05) break;
            master.fromTo(
              scanBeam,
              { y: -40, opacity: 0.95 },
              { y: H + 40, opacity: 0.85, duration: swDur, ease: 'none', immediateRender: sc === 0 },
              swStart
            );
          }
        }
        if (radarSweep) {
          var rotations = Math.max(1, Math.round(TOTAL_DURATION / 6));
          master.fromTo(
            radarSweep,
            { rotation: 0 },
            { rotation: 360 * rotations, duration: TOTAL_DURATION, ease: 'none' },
            0
          );
        }
      } else if (OPUS_WORLD === 'hf-opus-briefing') {
        var glareEl = document.querySelector('.hf-opus-window-glare');
        if (glareEl) {
          master.fromTo(
            glareEl,
            { xPercent: -12, opacity: 0.55 },
            { xPercent: 14, opacity: 0.8, duration: TOTAL_DURATION, ease: 'sine.inOut' },
            0
          );
        }
      }

      var isHeadlessFast = document.body.classList.contains('hf-headless-fast');
      var beatEls = document.querySelectorAll('.hf-beat');
      for (var i = 0; i < BEATS_META.length; i++) {
        var meta = BEATS_META[i];
        var el = beatEls[i];
        if (!el) continue;

        var start = meta.startSec;
        var dur = meta.durationSec;
        var transDur = meta.isViral ? 0.28 : (i === 0 ? 0.45 : Math.min(0.6, dur * 0.24));
        var camEl = el.querySelector('.hf-beat-camera');

        // 1. Beat transition IN / OUT
        if (i === 0) {
          if (meta.isViral) {
            master.fromTo(
              el,
              isHeadlessFast
                ? { autoAlpha: 1, scale: 1.035 }
                : { autoAlpha: 1, scale: 1.03, filter: 'blur(4px)' },
              isHeadlessFast
                ? { autoAlpha: 1, scale: 1, duration: 0.26, ease: 'power2.out' }
                : { autoAlpha: 1, scale: 1, filter: 'blur(0px)', duration: 0.26, ease: 'power2.out' },
              0
            );
          } else if (OPUS_WORLD === 'hf-opus-artdeco') {
            master.fromTo(
              el,
              { autoAlpha: 1, clipPath: 'inset(0 50% 0 50%)', scale: 1.02 },
              { autoAlpha: 1, clipPath: 'inset(0 0% 0 0%)', scale: 1, duration: 0.55, ease: 'power3.inOut' },
              0
            );
          } else {
            gsap.set(el, { autoAlpha: 1 });
          }
        } else {
          if (meta.isViral) {
            if (meta.transition === 'whip') {
              master.fromTo(
                el,
                isHeadlessFast
                  ? { autoAlpha: 0, xPercent: 12, scale: 1.035 }
                  : { autoAlpha: 0, xPercent: 12, scale: 1.03, filter: 'blur(4px)' },
                isHeadlessFast
                  ? { autoAlpha: 1, xPercent: 0, scale: 1, duration: 0.28, ease: 'power3.out' }
                  : { autoAlpha: 1, xPercent: 0, scale: 1, filter: 'blur(0px)', duration: 0.28, ease: 'power3.out' },
                start
              );
            } else {
              master.fromTo(
                el,
                isHeadlessFast
                  ? { autoAlpha: 0, scale: 1.035 }
                  : { autoAlpha: 0, filter: 'blur(6px)', scale: 1.04 },
                isHeadlessFast
                  ? { autoAlpha: 1, scale: 1, duration: 0.28, ease: 'power2.out' }
                  : { autoAlpha: 1, filter: 'blur(0px)', scale: 1, duration: 0.28, ease: 'power2.out' },
                start
              );
            }
          } else if (OPUS_WORLD === 'hf-opus-artdeco' && meta.transition !== 'whip') {
            master.fromTo(
              el,
              { autoAlpha: 1, clipPath: 'inset(0 50% 0 50%)', scale: 1.02 },
              { autoAlpha: 1, clipPath: 'inset(0 0% 0 0%)', scale: 1, duration: transDur, ease: 'power3.inOut' },
              start
            );
          } else if (meta.transition === 'iris') {
            master.fromTo(
              el,
              { autoAlpha: 1, clipPath: 'circle(0% at 50% 50%)', scale: 1.05 },
              { autoAlpha: 1, clipPath: 'circle(100% at 50% 50%)', scale: 1, duration: transDur, ease: 'power3.inOut' },
              start
            );
          } else if (meta.transition === 'whip') {
            master.fromTo(
              el,
              { autoAlpha: 0, xPercent: 18, scale: 1.04 },
              { autoAlpha: 1, xPercent: 0, scale: 1, duration: transDur, ease: 'expo.out' },
              start
            );
          } else if (meta.transition === 'colour-flood') {
            master.fromTo(
              el,
              { autoAlpha: 1, clipPath: 'inset(0 100% 0 0)' },
              { autoAlpha: 1, clipPath: 'inset(0 0% 0 0)', duration: transDur, ease: 'power4.inOut' },
              start
            );
          } else {
            master.fromTo(
              el,
              isHeadlessFast
                ? { autoAlpha: 0, scale: 1.035 }
                : { autoAlpha: 0, filter: 'blur(20px)', scale: 1.06 },
              isHeadlessFast
                ? { autoAlpha: 1, scale: 1, duration: transDur, ease: 'power2.out' }
                : { autoAlpha: 1, filter: 'blur(0px)', scale: 1, duration: transDur, ease: 'power2.out' },
              start
            );
          }
        }

        if (i < BEATS_META.length - 1) {
          var nextMeta = BEATS_META[i + 1];
          var nextStart = nextMeta.startSec;
          var nextTrans = nextMeta.isViral ? 0.28 : Math.min(0.6, nextMeta.durationSec * 0.24);
          master.set(el, { autoAlpha: 0 }, nextStart + nextTrans + 0.02);
        }

        // 2. Camera move drift across beat duration
        if (camEl) {
          if (meta.cameraMove === 'pull-back') {
            master.fromTo(camEl, { scale: 1.05 }, { scale: 1.0, duration: dur, ease: 'sine.out' }, start);
          } else if (meta.cameraMove === 'orbit-right') {
            master.fromTo(camEl, { x: -8, scale: 1.02 }, { x: 8, scale: 1.04, duration: dur, ease: 'sine.inOut' }, start);
          } else if (meta.cameraMove === 'settle') {
            master.fromTo(camEl, { scale: 1.03 }, { scale: 1.0, duration: dur, ease: 'power2.out' }, start);
          } else {
            master.fromTo(camEl, { scale: 1.0 }, { scale: 1.045, duration: dur, ease: 'sine.out' }, start);
          }
        }

        // 3. Common text & layer choreography
        var bodyStart = start + (i === 0 ? 0.06 : transDur * 0.45);
        var kicker = el.querySelector('.hf-kicker-pill');
        if (kicker) {
          master.fromTo(
            kicker,
            { y: 18, opacity: 0, scale: 0.92 },
            { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.4)' },
            bodyStart
          );
        }

        var words = el.querySelectorAll('.hf-word');
        if (words.length > 0) {
          master.fromTo(
            words,
            { yPercent: 115, opacity: 0 },
            {
              yPercent: 0,
              opacity: 1,
              duration: 0.52,
              stagger: Math.min(0.055, 0.35 / Math.max(1, words.length)),
              ease: 'power3.out',
            },
            bodyStart + 0.08
          );
        }

        var subline = el.querySelector('.hf-subline, .hf-viral-subline');
        if (subline) {
          master.fromTo(
            subline,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.42, ease: 'power2.out' },
            bodyStart + 0.18
          );
        }

        if (meta.isViral) {
          var vHud = el.querySelector('.hf-viral-chapter-pill');
          if (vHud) {
            master.fromTo(vHud, { y: -12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }, bodyStart);
          }
          var vFoot = el.querySelector('.hf-viral-footnote');
          if (vFoot) {
            master.fromTo(vFoot, { y: 10, opacity: 0 }, { y: 0, opacity: 0.82, duration: 0.38, ease: 'power2.out' }, bodyStart + 0.22);
          }

          if (meta.archetype === 'pain_cards_fan') {
            var fanCards = el.querySelectorAll('.hf-vpain-card');
            var fanTargets = [
              { xPercent: -98, y: 14, rotation: -7 },
              { xPercent: 0, y: -12, rotation: 0 },
              { xPercent: 98, y: 14, rotation: 7 },
            ];
            for (var fi = 0; fi < fanCards.length; fi++) {
              var tgt = fanTargets[fi] || { xPercent: 0, y: 0, rotation: 0 };
              master.fromTo(
                fanCards[fi],
                { xPercent: 0, y: 65, rotation: 0, scale: 0.72, opacity: 0 },
                {
                  xPercent: tgt.xPercent,
                  y: tgt.y,
                  rotation: tgt.rotation,
                  scale: 1,
                  opacity: 1,
                  duration: 0.62,
                  ease: 'back.out(1.4)',
                },
                bodyStart + 0.14 + fi * 0.11
              );
            }
          } else if (meta.archetype === 'bento_stack_grid') {
            var vbCards = el.querySelectorAll('.hf-vbento-card');
            var stepGap = Math.min(0.45, Math.max(0.18, (dur * 0.56) / Math.max(1, vbCards.length)));
            for (var bi = 0; bi < vbCards.length; bi++) {
              var bCard = vbCards[bi];
              var bHalo = bCard.querySelector('.hf-vbento-halo');
              var bAt = bodyStart + 0.14 + bi * stepGap;
              master.fromTo(
                bCard,
                { y: 24, scale: 0.86, opacity: 0 },
                { y: 0, scale: 1, opacity: 1, duration: 0.42, ease: 'back.out(1.45)' },
                bAt
              );
              if (bHalo) {
                master.fromTo(
                  bHalo,
                  { opacity: 0, scale: 0.96 },
                  { opacity: 1, scale: 1, duration: 0.22, ease: 'power2.out' },
                  bAt
                );
                master.to(bHalo, { opacity: 0.22, duration: 0.45, ease: 'power2.out' }, bAt + 0.28);
              }
            }
          } else if (meta.archetype === 'strikethrough_compare') {
            var vsc = el.querySelector('.hf-vstrike-card');
            var badRow = el.querySelector('.hf-vstrike-row.is-bad');
            var badTxt = el.querySelector('.hf-vstrike-bad-text');
            var strikeLine = el.querySelector('.hf-vstrike-line');
            var goodRows = el.querySelectorAll('.hf-vstrike-row.is-good');
            if (vsc) {
              master.fromTo(vsc, { y: 26, scale: 0.95, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.42, ease: 'power3.out' }, bodyStart + 0.1);
            }
            if (badRow) {
              master.fromTo(badRow, { x: -18, opacity: 0 }, { x: 0, opacity: 1, duration: 0.32, ease: 'power2.out' }, bodyStart + 0.2);
            }
            if (strikeLine) {
              master.fromTo(strikeLine, { scaleX: 0 }, { scaleX: 1, duration: 0.42, ease: 'power3.inOut' }, bodyStart + 0.48);
            }
            if (badTxt) {
              master.to(badTxt, { opacity: 0.45, duration: 0.3, ease: 'power2.out' }, bodyStart + 0.56);
            }
            if (goodRows.length > 0) {
              master.fromTo(
                goodRows,
                { y: 18, scale: 0.95, opacity: 0 },
                { y: 0, scale: 1, opacity: 1, duration: 0.44, stagger: 0.16, ease: 'back.out(1.4)' },
                bodyStart + 0.72
              );
            }
          } else if (meta.archetype === 'website_showcase') {
            var vSq = el.querySelector('.hf-vsite-squircle');
            var vWin = el.querySelector('.hf-vbrowser-win');
            var vImg = el.querySelector('.hf-vbrowser-img');
            var vSheen = el.querySelector('.hf-vbrowser-sheen');
            var vDirCur = el.querySelector('.hf-vdir-cursor');
            if (vSq) {
              master.fromTo(vSq, { y: -22, scale: 0.75, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(1.5)' }, bodyStart + 0.12);
            }
            if (vWin) {
              master.fromTo(vWin, { y: 36, scale: 0.95, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.52, ease: 'power3.out' }, bodyStart + 0.18);
            }
            if (vImg) {
              master.fromTo(vImg, { yPercent: 0 }, { yPercent: -32, duration: Math.max(1.0, dur - 0.5), ease: 'power1.inOut' }, bodyStart + 0.4);
            }
            if (vSheen) {
              master.fromTo(vSheen, { xPercent: -110 }, { xPercent: 250, duration: Math.max(1.1, dur * 0.7), ease: 'power1.inOut' }, bodyStart + 0.3);
            }
            if (vDirCur) {
              master.fromTo(vDirCur, { x: -30, y: -10, opacity: 0 }, { x: 18, y: 12, opacity: 1, duration: 0.45, ease: 'power2.out' }, bodyStart + 0.3);
              master.to(vDirCur, { x: 10, y: 66, duration: 0.6, ease: 'power2.inOut' }, start + dur * 0.4);
              master.to(vDirCur, { x: 24, y: 122, duration: 0.6, ease: 'power2.inOut' }, start + dur * 0.66);
            }
          } else if (meta.archetype === 'terminal_typing') {
            var vTerm = el.querySelector('.hf-vterm-win');
            if (vTerm) {
              master.fromTo(vTerm, { y: 26, scale: 0.95, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.44, ease: 'power3.out' }, bodyStart + 0.12);
            }
          } else if (meta.archetype === 'bento_metrics' || meta.archetype === 'countdown_hook') {
            var oPills = el.querySelectorAll('.hf-vodometer-pill');
            var oCard = el.querySelector('.hf-vodometer-card');
            var oSpark = el.querySelector('.hf-vodometer-spark');
            if (oPills.length > 0) {
              master.fromTo(oPills, { y: 14, scale: 0.9, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.38, stagger: 0.08, ease: 'back.out(1.4)' }, bodyStart + 0.1);
            }
            if (oCard) {
              master.fromTo(oCard, { y: 28, scale: 0.92, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(1.35)' }, bodyStart + 0.16);
            }
            if (oSpark) {
              master.fromTo(oSpark, { scale: 0.6, rotation: -35 }, { scale: 1.08, rotation: 25, duration: Math.max(0.8, dur * 0.65), ease: 'sine.inOut' }, bodyStart + 0.16);
            }
          } else if (meta.archetype === 'matrix_nodes') {
            var mCard = el.querySelector('.hf-vmatrix-card');
            var mActiveNodes = el.querySelectorAll('.hf-vmatrix-node.is-target-active');
            if (mCard) {
              master.fromTo(mCard, { y: 24, scale: 0.96, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.44, ease: 'power3.out' }, bodyStart + 0.1);
            }
            for (var mi = 0; mi < mActiveNodes.length; mi++) {
              var mNode = mActiveNodes[mi];
              var mGlow = mNode.querySelector('.hf-vmatrix-node-glow');
              var mAt = start + 0.24 + (mi / Math.max(1, mActiveNodes.length)) * (dur * 0.54);
              master.fromTo(mNode, { scale: 0.94 }, { scale: 1.06, duration: 0.22, ease: 'back.out(1.8)' }, mAt);
              master.to(mNode, { scale: 1, duration: 0.22, ease: 'power2.out' }, mAt + 0.22);
              if (mGlow) {
                master.fromTo(mGlow, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out' }, mAt);
              }
            }
          } else if (meta.archetype === 'isometric_stack') {
            var vIsoCards = el.querySelectorAll('.hf-viso-card');
            var vCap = el.querySelector('.hf-vcap-wrap');
            if (vIsoCards.length > 0) {
              master.fromTo(vIsoCards, { y: 26, rotateX: 14, opacity: 0 }, { y: 0, rotateX: 0, opacity: 1, duration: 0.44, stagger: 0.12, ease: 'power3.out' }, bodyStart + 0.12);
            }
            if (vCap) {
              master.fromTo(vCap, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, ease: 'power2.out' }, bodyStart + 0.24);
            }
          } else if (meta.archetype === 'social_cta_card') {
            var sCard = el.querySelector('.hf-vsocial-card');
            var sCursor = el.querySelector('.hf-vsocial-cursor');
            var sRing = el.querySelector('.hf-vsocial-cursor-ring');
            var sDm = el.querySelector('.hf-vsocial-dm-card');
            var fBtn = el.querySelector('.hf-vsocial-follow-btn');
            var svBtn = el.querySelector('.hf-vsocial-save-btn');
            var sndBtn = el.querySelector('.hf-vsocial-send-btn');

            var ptFollow = { x: 420, y: 42 };
            var ptSave = { x: 450, y: 165 };
            var ptSend = { x: 440, y: 225 };
            if (sCard) {
              var cRect = sCard.getBoundingClientRect();
              if (fBtn) {
                var fr = fBtn.getBoundingClientRect();
                ptFollow = { x: fr.left - cRect.left + fr.width * 0.45, y: fr.top - cRect.top + fr.height * 0.5 };
              }
              if (svBtn) {
                var svr = svBtn.getBoundingClientRect();
                ptSave = { x: svr.left - cRect.left + svr.width * 0.45, y: svr.top - cRect.top + svr.height * 0.5 };
              }
              if (sndBtn) {
                var sdr = sndBtn.getBoundingClientRect();
                ptSend = { x: sdr.left - cRect.left + sdr.width * 0.45, y: sdr.top - cRect.top + sdr.height * 0.5 };
              }
              master.fromTo(sCard, { y: 28, scale: 0.94, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.44, ease: 'power3.out' }, bodyStart + 0.08);
            }
            if (sCursor && sCard) {

              var tFollow = start + dur * 0.33;
              var tSave = start + dur * 0.53;
              var tSend = start + dur * 0.77;

              master.fromTo(sCursor, { x: ptFollow.x - 45, y: ptFollow.y + 45, opacity: 0, scale: 0.85 }, { x: ptFollow.x, y: ptFollow.y, opacity: 1, scale: 1, duration: 0.36, ease: 'power2.out' }, start + 0.22);
              master.to(sCursor, { scale: 0.84, duration: 0.08, yoyo: true, repeat: 1, ease: 'power2.inOut' }, tFollow);
              master.to(sCursor, { x: ptSave.x, y: ptSave.y, duration: Math.max(0.24, tSave - tFollow - 0.14), ease: 'power2.inOut' }, tFollow + 0.12);
              master.to(sCursor, { scale: 0.84, duration: 0.08, yoyo: true, repeat: 1, ease: 'power2.inOut' }, tSave);
              master.to(sCursor, { x: ptSend.x, y: ptSend.y, duration: Math.max(0.24, tSend - tSave - 0.14), ease: 'power2.inOut' }, tSave + 0.12);
              master.to(sCursor, { scale: 0.84, duration: 0.08, yoyo: true, repeat: 1, ease: 'power2.inOut' }, tSend);
              if (sRing) {
                master.fromTo(sRing, { scale: 0.4, opacity: 0.9 }, { scale: 2.0, opacity: 0, duration: 0.35, ease: 'power2.out' }, tFollow);
                master.fromTo(sRing, { scale: 0.4, opacity: 0.9 }, { scale: 2.0, opacity: 0, duration: 0.35, ease: 'power2.out' }, tSave);
                master.fromTo(sRing, { scale: 0.4, opacity: 0.9 }, { scale: 2.0, opacity: 0, duration: 0.35, ease: 'power2.out' }, tSend);
              }
            }
            if (sDm) {
              master.fromTo(sDm, { y: 34, scale: 0.94, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.46, ease: 'back.out(1.4)' }, start + dur * 0.74);
            }
          } else if (meta.archetype === 'brand_logo_outro') {
            var voKick = el.querySelector('.hf-voutro-kicker');
            var voSq = el.querySelector('.hf-voutro-squircle');
            var voUrl = el.querySelector('.hf-voutro-url-pill');
            if (voKick) master.fromTo(voKick, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.36, ease: 'power2.out' }, bodyStart);
            if (voSq) master.fromTo(voSq, { scale: 0.72, y: 20, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.52, ease: 'back.out(1.6)' }, bodyStart + 0.06);
            if (voUrl) master.fromTo(voUrl, { y: 18, scale: 0.9, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.46, ease: 'back.out(1.5)' }, bodyStart + 0.28);
          } else if (meta.archetype === 'photo_story_card' || meta.archetype === 'video_clip') {
            var vmImg = el.querySelector('.hf-vmedia-img, .hf-vmedia-vid');
            if (vmImg) {
              master.fromTo(vmImg, { scale: 1.03 }, { scale: 1.12, duration: dur, ease: 'none' }, start);
            }
          } else if (meta.archetype === 'timeline_steps' || meta.archetype === 'map_route_flow') {
            var vtRows = el.querySelectorAll('.hf-vtimeline-row');
            if (vtRows.length > 0) {
              master.fromTo(vtRows, { x: -24, opacity: 0 }, { x: 0, opacity: 1, duration: 0.42, stagger: 0.14, ease: 'power3.out' }, bodyStart + 0.14);
            }
          } else if (meta.archetype === 'kinetic_quote') {
            var vqCard = el.querySelector('.hf-vquote-card');
            var vqBar = el.querySelector('.hf-vquote-bar');
            if (vqCard) master.fromTo(vqCard, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.46, ease: 'power3.out' }, bodyStart);
            if (vqBar) master.fromTo(vqBar, { scaleY: 0 }, { scaleY: 1, duration: 0.55, ease: 'power3.out' }, bodyStart + 0.1);
          } else if (meta.archetype === 'comparison_split') {
            var vcCols = el.querySelectorAll('.hf-vcomp-col');
            if (vcCols.length > 0) master.fromTo(vcCols, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, stagger: 0.14, ease: 'power3.out' }, bodyStart + 0.14);
          } else {
            var vhSq = el.querySelector('.hf-vhero-squircle, .hf-vhero-emblem');
            if (vhSq) master.fromTo(vhSq, { scale: 0.72, y: 18, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.52, ease: 'back.out(1.6)' }, bodyStart);
          }
          continue;
        }

        if (OPUS_WORLD === 'hf-opus-artdeco') {
          var decoRules = el.querySelectorAll('.hf-deco-center-rule');
          if (decoRules.length > 0) {
            master.fromTo(
              decoRules,
              { scaleX: 0, opacity: 0 },
              { scaleX: 1, opacity: 1, duration: 0.55, ease: 'power3.out' },
              bodyStart + 0.04
            );
          }
        }

        if (OPUS_WORLD === 'hf-opus-briefing') {
          var markerUnderline = el.querySelector('.hf-briefing-underline');
          if (markerUnderline) {
            master.fromTo(
              markerUnderline,
              { scaleX: 0, opacity: 0.85 },
              { scaleX: 1, opacity: 1, duration: 0.45, ease: 'power3.out' },
              bodyStart + 0.22
            );
          }
          var tapeEl = el.querySelector('.hf-briefing-tape');
          if (tapeEl) {
            master.fromTo(
              tapeEl,
              { scaleX: 0.4, opacity: 0, y: -12 },
              { scaleX: 1, opacity: 1, y: 0, duration: 0.42, ease: 'back.out(1.6)' },
              bodyStart + 0.1
            );
          }
        }

        var svg0 = el.querySelector('.hf-svg-layer-0');
        var svg1 = el.querySelector('.hf-svg-layer-1');
        var svg2 = el.querySelector('.hf-svg-layer-2');
        if (svg0) {
          master.fromTo(svg0, { scale: 1.08, opacity: 0 }, { scale: 1.0, opacity: 0.55, duration: 0.8, ease: 'power2.out' }, start);
        }
        if (svg1) {
          master.fromTo(svg1, { y: 36, scale: 0.9, opacity: 0 }, { y: -8, scale: 1.03, opacity: 0.94, duration: dur * 0.85, ease: 'power2.out' }, bodyStart);
        }
        if (svg2) {
          master.fromTo(svg2, { y: -24, rotation: -4, opacity: 0 }, { y: 10, rotation: 3, opacity: 0.88, duration: dur * 0.85, ease: 'sine.inOut' }, bodyStart + 0.1);
        }

        // 4. Archetype-specific choreography
        if (meta.archetype === 'website_showcase') {
          var dev = el.querySelector('.hf-device-3d');
          var shot = el.querySelector('.hf-site-shot-img');
          var sheen = el.querySelector('.hf-device-sheen');
          var cursorEl = el.querySelector('.hf-cursor-dot');
          var rippleEl = el.querySelector('.hf-cursor-ripple');

          if (dev) {
            master.fromTo(
              dev,
              { y: 50, rotateY: -18, rotateX: 9, scale: 0.92, opacity: 0 },
              { y: 0, rotateY: -6, rotateX: 3, scale: 1, opacity: 1, duration: 0.72, ease: 'power3.out' },
              bodyStart
            );
            master.to(dev, { rotateY: 5, rotateX: -2, duration: Math.max(1, dur - 0.8), ease: 'sine.inOut' }, bodyStart + 0.72);
          }
          if (shot) {
            master.fromTo(
              shot,
              { yPercent: 0 },
              { yPercent: -34, duration: Math.max(1.0, dur - 0.4), ease: 'power1.inOut' },
              bodyStart + 0.35
            );
          }
          if (sheen) {
            master.fromTo(
              sheen,
              { xPercent: -90 },
              { xPercent: 140, duration: Math.max(1.2, dur * 0.75), ease: 'power1.inOut' },
              bodyStart + 0.25
            );
          }
          if (cursorEl) {
            master.fromTo(
              cursorEl,
              { x: -48, y: 42, scale: 0.7, opacity: 0 },
              { x: 18, y: -14, scale: 1, opacity: 1, duration: 0.9, ease: 'power2.out' },
              bodyStart + 0.4
            );
          }
          if (rippleEl) {
            master.fromTo(
              rippleEl,
              { scale: 0.4, opacity: 0.95 },
              { scale: 2.6, opacity: 0, duration: 0.75, ease: 'power2.out' },
              bodyStart + 1.15
            );
          }
        } else if (meta.archetype === 'photo_story_card' || meta.archetype === 'video_clip') {
          var bgMedia = el.querySelector('.hf-bg-photo, .hf-bg-video');
          if (bgMedia) {
            master.fromTo(
              bgMedia,
              { scale: 1.05, x: -10 },
              { scale: 1.16, x: 12, duration: dur, ease: 'none' },
              start
            );
          }
        } else if (meta.archetype === 'bento_metrics') {
          var bentoCards = el.querySelectorAll('.hf-bento-card');
          if (bentoCards.length > 0) {
            master.fromTo(
              bentoCards,
              { y: 44, scale: 0.93, opacity: 0 },
              { y: 0, scale: 1, opacity: 1, duration: 0.56, stagger: 0.12, ease: 'back.out(1.3)' },
              bodyStart + 0.15
            );
          }
        } else if (meta.archetype === 'timeline_steps') {
          var lineFill = el.querySelector('.hf-timeline-line-fill');
          var stepItems = el.querySelectorAll('.hf-timeline-item');
          if (lineFill) {
            master.fromTo(lineFill, { scaleY: 0 }, { scaleY: 1, duration: Math.min(1.4, dur * 0.65), ease: 'power2.out' }, bodyStart + 0.15);
          }
          if (stepItems.length > 0) {
            master.fromTo(
              stepItems,
              { x: -34, opacity: 0 },
              { x: 0, opacity: 1, duration: 0.5, stagger: 0.16, ease: 'power3.out' },
              bodyStart + 0.18
            );
          }
        } else if (meta.archetype === 'isometric_stack') {
          var isoCards = el.querySelectorAll('.hf-iso-card');
          if (isoCards.length > 0) {
            master.fromTo(
              isoCards,
              { y: 54, opacity: 0, rotateX: 22, rotateY: -16 },
              { y: 0, opacity: 1, rotateX: 12, rotateY: -8, duration: 0.6, stagger: 0.15, ease: 'power3.out' },
              bodyStart + 0.15
            );
          }
        } else if (meta.archetype === 'comparison_split') {
          var cLeft = el.querySelector('.hf-comp-left');
          var cRight = el.querySelector('.hf-comp-right');
          var vsPill = el.querySelector('.hf-vs-pill');
          if (cLeft) {
            master.fromTo(cLeft, { x: -42, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, ease: 'power3.out' }, bodyStart + 0.15);
          }
          if (cRight) {
            master.fromTo(cRight, { x: 42, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, ease: 'power3.out' }, bodyStart + 0.22);
          }
          if (vsPill) {
            master.fromTo(vsPill, { scale: 0, rotation: -35, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: 'back.out(1.8)' }, bodyStart + 0.34);
          }
        } else if (meta.archetype === 'map_route_flow') {
          var routePath = el.querySelector('.hf-route-path');
          if (routePath && typeof routePath.getTotalLength === 'function') {
            var pathLen = routePath.getTotalLength() || 680;
            gsap.set(routePath, { strokeDasharray: pathLen, strokeDashoffset: pathLen });
            master.to(routePath, { strokeDashoffset: 0, duration: Math.min(1.6, dur * 0.7), ease: 'power2.inOut' }, bodyStart + 0.12);
          }
          var stopRows = el.querySelectorAll('.hf-map-stop-row');
          if (stopRows.length > 0) {
            master.fromTo(
              stopRows,
              { y: 28, opacity: 0 },
              { y: 0, opacity: 1, duration: 0.48, stagger: 0.18, ease: 'power3.out' },
              bodyStart + 0.18
            );
          }
        } else if (meta.archetype === 'countdown_hook') {
          var ring = el.querySelector('.hf-countdown-ring-progress');
          var numEl = el.querySelector('.hf-countdown-num');
          if (ring) {
            var circ = Number(ring.getAttribute('data-circumference') || 704);
            master.fromTo(ring, { strokeDashoffset: circ }, { strokeDashoffset: circ * 0.08, duration: Math.max(0.8, dur * 0.75), ease: 'power2.out' }, bodyStart);
          }
          if (numEl) {
            master.fromTo(numEl, { scale: 0.55, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.55, ease: 'back.out(1.8)' }, bodyStart);
            master.to(numEl, { scale: 1.09, duration: Math.max(0.6, dur * 0.4), yoyo: true, repeat: 1, ease: 'sine.inOut' }, bodyStart + 0.6);
          }
        } else if (meta.archetype === 'kinetic_quote') {
          var quoteCard = el.querySelector('.hf-quote-card');
          var quoteBar = el.querySelector('.hf-quote-accent-bar');
          if (quoteCard) {
            master.fromTo(quoteCard, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, bodyStart);
          }
          if (quoteBar) {
            master.fromTo(quoteBar, { scaleY: 0 }, { scaleY: 1, duration: 0.65, ease: 'power3.out' }, bodyStart + 0.12);
          }
        } else {
          // hero_3d_title & brand_logo_outro
          var logoSq = el.querySelector('.hf-logo-squircle');
          var prism = el.querySelector('.hf-hero-prism-badge');
          var hairline = el.querySelector('.hf-outro-hairline');
          var outroKicker = el.querySelector('.hf-outro-kicker');
          var ctaPill = el.querySelector('.hf-cta-pill');
          if (hairline) {
            master.fromTo(hairline, { scaleX: 0, opacity: 0 }, { scaleX: 1, opacity: 1, duration: 0.48, ease: 'power3.out' }, bodyStart);
          }
          if (outroKicker) {
            master.fromTo(outroKicker, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, ease: 'power2.out' }, bodyStart + 0.06);
          }
          if (logoSq) {
            master.fromTo(logoSq, { scale: 0.72, y: 24, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.58, ease: 'back.out(1.6)' }, bodyStart);
          }
          if (prism) {
            master.fromTo(prism, { scale: 0.6, rotation: -30, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.65, ease: 'back.out(1.5)' }, bodyStart);
            master.to(prism.querySelector('.hf-prism-core'), { rotation: 225, duration: dur, ease: 'none' }, start);
          }
          if (ctaPill) {
            master.fromTo(ctaPill, { y: 22, scale: 0.9, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(1.5)' }, bodyStart + 0.32);
          }
        }
      }

      var beatVideos = Array.prototype.slice.call(document.querySelectorAll('.hf-bg-video'));
      function syncVideosForTime(tSec) {
        for (var vi = 0; vi < beatVideos.length; vi++) {
          var vid = beatVideos[vi];
          if (!vid || vid.style.display === 'none') continue;
          var bIdx = Number(vid.getAttribute('data-beat-idx'));
          var meta = BEATS_META[bIdx];
          if (!meta) continue;
          if (tSec >= meta.startSec - 0.1 && tSec <= meta.startSec + meta.durationSec + 0.1) {
            var localT = Math.max(0, tSec - meta.startSec);
            if (vid.readyState >= 1 && vid.duration && isFinite(vid.duration) && vid.duration > 0) {
              var targetT = localT % vid.duration;
              if (Math.abs(vid.currentTime - targetT) > 0.015) {
                try {
                  vid.currentTime = targetT;
                } catch (_) {}
              }
            }
          }
        }
      }

      function getActiveBeatIdx(tSec) {
        for (var i = 0; i < BEATS_META.length; i++) {
          var bm = BEATS_META[i];
          if (tSec >= bm.startSec && tSec < bm.startSec + bm.durationSec) {
            return i;
          }
        }
        if (BEATS_META.length > 0 && tSec >= BEATS_META[BEATS_META.length - 1].startSec) {
          return BEATS_META.length - 1;
        }
        return 0;
      }

      window.__hfSeek = function (tSec) {
        var clamped = Math.max(0, Math.min(TOTAL_DURATION, Number(tSec) || 0));
        if (document.body.classList.contains('hf-headless-fast') && beatEls.length > 0) {
          var activeIdx = getActiveBeatIdx(clamped);
          for (var bi = 0; bi < beatEls.length; bi++) {
            beatEls[bi].style.display = bi === activeIdx ? 'block' : 'none';
          }
        }
        master.time(clamped, false);
        updateCaptionForTime(clamped);
        updateViralWidgetsForTime(clamped);
        syncVideosForTime(clamped);
      };
      window.__hfDuration = TOTAL_DURATION;
      window.__hfReady = true;

      // Initial deterministic paint at t=0
      window.__hfSeek(0);

      // Interactive browser preview mode (when not driven frame-by-frame by Playwright)
      if (!window.__HF_MANUAL_SEEK) {
        var wrap = document.getElementById('hf-viewport-wrap');
        function fitViewport() {
          if (!wrap) return;
          var vw = window.innerWidth || W;
          var vh = window.innerHeight || H;
          var scale = Math.min(vw / W, vh / H);
          wrap.style.transform = scale === 1 ? 'none' : 'scale(' + scale.toFixed(4) + ')';
        }
        fitViewport();
        window.addEventListener('resize', fitViewport);

        master.eventCallback('onUpdate', function () {
          var tNow = master.time();
          updateCaptionForTime(tNow);
          updateViralWidgetsForTime(tNow);
          syncVideosForTime(tNow);
        });
        master.eventCallback('onComplete', function () {
          master.restart();
        });
        master.play(0);

        document.addEventListener('click', function () {
          if (master.paused()) master.play();
          else master.pause();
        });
      }
    })();
  </script>
</body>
</html>`;
}

function resolveFfmpegBin(): string {
  const candidates = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
  for (const c of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }
  return 'ffmpeg';
}

interface TempAudioClip {
  filePath: string;
  startSec: number;
}

function decodeAudioDataUrlToTempFile(dataUrl: string, idx: number): string | null {
  const match = /^data:audio\/([a-zA-Z0-9.+-]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const subtype = match[1].toLowerCase();
  const ext = subtype.includes('mpeg') || subtype.includes('mp3') ? 'mp3' : subtype.includes('ogg') ? 'ogg' : 'wav';
  const buf = Buffer.from(match[2], 'base64');
  if (buf.byteLength < 64) return null;
  const tmpPath = path.join(
    /*turbopackIgnore: true*/ os.tmpdir(),
    `iportal-hf-audio-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  );
  fs.writeFileSync(/*turbopackIgnore: true*/ tmpPath, buf);
  return tmpPath;
}

type SfxKind = 'impact' | 'whoosh' | 'chime' | 'pop';

function resolveSfxForTransition(transition: StudioBeat['transition'] | undefined): SfxKind {
  if (transition === 'whip') return 'whoosh';
  if (transition === 'iris') return 'chime';
  if (transition === 'blur-swap') return 'pop';
  return 'impact';
}

function collectViralBeatSfxEvents(
  beat: StudioBeat,
  idx: number,
  beatStartMs: number,
  durSec: number
): Array<{ kind: SfxKind; delayMs: number }> {
  const events: Array<{ kind: SfxKind; delayMs: number }> = [];
  const durMs = Math.round(durSec * 1000);

  if (idx === 0) {
    const firstKind: SfxKind =
      beat.archetype === 'countdown_hook' || beat.archetype === 'bento_metrics'
        ? 'chime'
        : 'impact';
    events.push({ kind: firstKind, delayMs: 20 });
  } else {
    events.push({ kind: 'whoosh', delayMs: Math.max(0, beatStartMs - 50) });
  }

  if (beat.archetype === 'bento_stack_grid') {
    events.push({ kind: 'pop', delayMs: beatStartMs + 180 });
    events.push({ kind: 'pop', delayMs: beatStartMs + Math.round(durMs * 0.42) });
  } else if (beat.archetype === 'pain_cards_fan') {
    events.push({ kind: 'pop', delayMs: beatStartMs + 190 });
  } else if (
    beat.archetype === 'bento_metrics' ||
    beat.archetype === 'countdown_hook' ||
    beat.archetype === 'brand_logo_outro'
  ) {
    if (idx > 0) events.push({ kind: 'chime', delayMs: beatStartMs + 220 });
  } else if (beat.archetype === 'social_cta_card') {
    events.push({ kind: 'pop', delayMs: beatStartMs + Math.round(durMs * 0.33) });
    events.push({ kind: 'chime', delayMs: beatStartMs + Math.round(durMs * 0.75) });
  } else if (beat.archetype === 'strikethrough_compare') {
    events.push({ kind: 'impact', delayMs: beatStartMs + Math.round(durMs * 0.28) });
  } else if (
    beat.archetype === 'matrix_nodes' ||
    beat.archetype === 'isometric_stack' ||
    beat.archetype === 'terminal_typing'
  ) {
    events.push({ kind: 'pop', delayMs: beatStartMs + 200 });
  }

  return events;
}

export async function renderStudioProjectWithHyperFrames(
  project: StudioProject
): Promise<{ filePath: string; durationSec: number; fps: number }> {
  return enqueueRenderTask(async () => {
    const dims =
      project.width && project.height
        ? { width: project.width, height: project.height }
        : getDimensionsForAspect(project.aspectRatio || '9:16');
    const width = Math.max(360, Math.round(dims.width));
    const height = Math.max(360, Math.round(dims.height));

    const beats = Array.isArray(project.beats) ? project.beats : [];
    let rawDuration = 0;
    const tempAudioClips: TempAudioClip[] = [];
    const scheduledBeatSfx: Array<{ kind: SfxKind; delayMs: number }> = [];

    const cwdKey = 'cwd' as const;
    const sfxDir = path.join(/*turbopackIgnore: true*/ process[cwdKey](), 'public', 'audio', 'sfx');
    const sfxCandidates: Record<SfxKind, string> = {
      impact: path.join(/*turbopackIgnore: true*/ sfxDir, 'impact.mp3'),
      whoosh: path.join(/*turbopackIgnore: true*/ sfxDir, 'whoosh.mp3'),
      chime: path.join(/*turbopackIgnore: true*/ sfxDir, 'chime.mp3'),
      pop: path.join(/*turbopackIgnore: true*/ sfxDir, 'pop.mp3'),
    };
    const availableSfx: Partial<Record<SfxKind, string>> = {};
    for (const kind of ['impact', 'whoosh', 'chime', 'pop'] as const) {
      if (fs.existsSync(/*turbopackIgnore: true*/ sfxCandidates[kind])) {
        availableSfx[kind] = sfxCandidates[kind];
      }
    }

    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      const dur = Math.max(1.2, Math.min(20, Number(b.durationSec) || 4));
      if (rawDuration >= MAX_RENDER_DURATION_SEC) break;

      const beatStartMs = Math.round(rawDuration * 1000);
      const isViralBeat =
        isViralMotionTemplateId(b.templateId || project.templateId) ||
        isViralOnlyArchetype(b.archetype);

      if (isViralBeat) {
        for (const ev of collectViralBeatSfxEvents(b, i, beatStartMs, dur)) {
          if (availableSfx[ev.kind] && scheduledBeatSfx.length < 28) {
            scheduledBeatSfx.push(ev);
          }
        }
      } else {
        const sfxKind: SfxKind = i === 0 ? 'impact' : resolveSfxForTransition(b.transition);
        if (availableSfx[sfxKind]) {
          const delayMs = i === 0 ? 20 : Math.max(0, beatStartMs - 50);
          scheduledBeatSfx.push({ kind: sfxKind, delayMs });
        }
      }

      if (b.audioDataUrl) {
        const audioFile = decodeAudioDataUrlToTempFile(b.audioDataUrl, i);
        if (audioFile) {
          tempAudioClips.push({ filePath: audioFile, startSec: rawDuration });
        }
      }
      rawDuration += dur;
    }

    const durationSec = Math.max(1.5, Math.min(MAX_RENDER_DURATION_SEC, rawDuration || 4));
    const totalDuration = durationSec;
    const totalDurStr = totalDuration.toFixed(3);
    const fps = RENDER_FPS;
    const totalFrames = Math.max(1, Math.round(durationSec * fps));
    const html = buildStudioHyperframesHtml(project, {
      disableRemoteVideos: true,
      isHeadlessFast: true,
    });

    const preset =
      project.bgMusicPreset && project.bgMusicPreset !== 'none'
        ? project.bgMusicPreset
        : 'ambient-modern';
    const musicPath = path.join(
      /*turbopackIgnore: true*/ process[cwdKey](),
      'public',
      'audio',
      'music',
      `${preset}.mp3`
    );
    const hasLocalMusic = fs.existsSync(/*turbopackIgnore: true*/ musicPath);
    const hasVo = tempAudioClips.length > 0;
    const hasVideoClips = false;

    const rand = Math.random().toString(36).slice(2, 8);
    const outFilePath = path.join(
      /*turbopackIgnore: true*/ '/tmp',
      `iportal-hf-${Date.now()}-${rand}.mp4`
    );

    const workerCount = 3;
    const browser = await getSharedChromiumBrowser();
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    let pages: Awaited<ReturnType<typeof context.newPage>>[] = [];

    try {
      await context.addInitScript(() => {
        (window as unknown as { __HF_MANUAL_SEEK?: boolean }).__HF_MANUAL_SEEK = true;
      });
      pages = await Promise.all(
        Array.from({ length: workerCount }, () => context.newPage())
      );

      const pageErrors: string[] = [];
      for (const p of pages) {
        p.on('pageerror', (err) => {
          pageErrors.push(err.message);
        });
      }

      await Promise.all(
        pages.map(async (p) => {
          await p.setContent(html, { waitUntil: 'load', timeout: 30_000 });
          await p.waitForFunction(
            () => (window as unknown as { __hfReady?: boolean }).__hfReady === true,
            { timeout: 15_000 }
          );
          if (hasVideoClips) {
            await p
              .waitForFunction(
                () => {
                  const vids = Array.from(document.querySelectorAll('.hf-bg-video')) as HTMLVideoElement[];
                  return vids.every(
                    (v) => v.style.display === 'none' || v.readyState >= 1 || v.error !== null
                  );
                },
                { timeout: 3_000 }
              )
              .catch(() => {});
          }
          await p
            .evaluate(async () => {
              if (document.fonts) {
                await document.fonts.ready;
              }
            })
            .catch(() => {});
        })
      );
      await new Promise((r) => setTimeout(r, 250));

      if (pageErrors.length > 0) {
        throw new Error(`HyperFrames render pageerror: ${pageErrors[0]}`);
      }

      const cdps = await Promise.all(pages.map((p) => context.newCDPSession(p)));

      const ffmpegArgs: string[] = [
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-r',
        String(fps),
        '-i',
        'pipe:0',
      ];

      let nextInputIdx = 1;
      const voInputIndices: number[] = [];
      for (const clip of tempAudioClips) {
        voInputIndices.push(nextInputIdx++);
        ffmpegArgs.push('-i', clip.filePath);
      }

      let musicInputIdx = -1;
      if (hasLocalMusic) {
        musicInputIdx = nextInputIdx++;
        ffmpegArgs.push('-stream_loop', '-1', '-t', totalDurStr, '-i', musicPath);
      }

      const usedSfxKinds = Array.from(new Set(scheduledBeatSfx.map((ev) => ev.kind)));
      const sfxInputIdxMap = new Map<SfxKind, number>();
      for (const kind of usedSfxKinds) {
        const sfxPath = availableSfx[kind];
        if (sfxPath) {
          sfxInputIdxMap.set(kind, nextInputIdx++);
          ffmpegArgs.push('-i', sfxPath);
        }
      }

      const filterParts: string[] = [];
      const finalMixStreams: string[] = [];

      // 1. Beat TTS Voiceover clips -> [vo]
      if (hasVo) {
        if (tempAudioClips.length === 1) {
          const startMs = Math.max(0, Math.round(tempAudioClips[0].startSec * 1000));
          filterParts.push(
            `[${voInputIndices[0]}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${startMs}|${startMs},volume=1.0[vo]`
          );
        } else {
          const voLabels: string[] = [];
          for (let i = 0; i < tempAudioClips.length; i++) {
            const startMs = Math.max(0, Math.round(tempAudioClips[i].startSec * 1000));
            const lbl = `[vo${i}]`;
            filterParts.push(
              `[${voInputIndices[i]}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${startMs}|${startMs},volume=1.0${lbl}`
            );
            voLabels.push(lbl);
          }
          filterParts.push(
            `${voLabels.join('')}amix=inputs=${voLabels.length}:duration=longest:dropout_transition=0:normalize=0[vo]`
          );
        }
        finalMixStreams.push('[vo]');
      }

      // 2. Local BG Music -> [bgm]
      if (hasLocalMusic && musicInputIdx >= 0) {
        const bgmVol = hasVo
          ? Math.min(0.18, project.bgMusicVolume ?? 0.14)
          : (project.bgMusicVolume ?? 0.24);
        const fadeOutStart = Math.max(0, totalDuration - 0.7).toFixed(3);
        filterParts.push(
          `[${musicInputIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,atrim=0:${totalDurStr},asetpts=PTS-STARTPTS,volume=${bgmVol.toFixed(3)},afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=0.7[bgm]`
        );
        finalMixStreams.push('[bgm]');
      }

      // 3. Local Transition SFX -> [sfx]
      const activeSfxEvents = scheduledBeatSfx.filter((ev) => sfxInputIdxMap.has(ev.kind));
      if (activeSfxEvents.length > 0) {
        const eventsByKind = new Map<SfxKind, Array<{ kind: SfxKind; delayMs: number }>>();
        for (const ev of activeSfxEvents) {
          const list = eventsByKind.get(ev.kind) || [];
          list.push(ev);
          eventsByKind.set(ev.kind, list);
        }

        const sfxInstanceLabels: string[] = [];
        let sfxCounter = 0;

        for (const [kind, events] of eventsByKind.entries()) {
          const sfxInIdx = sfxInputIdxMap.get(kind)!;
          if (events.length === 1) {
            const outLbl =
              activeSfxEvents.length === 1 ? '[sfx]' : `[sfx${sfxCounter++}]`;
            filterParts.push(
              `[${sfxInIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${events[0].delayMs}|${events[0].delayMs},volume=0.32${outLbl}`
            );
            sfxInstanceLabels.push(outLbl);
          } else {
            const splitLabels = events.map((_, idx) => `[sfx_${kind}_s${idx}]`);
            filterParts.push(
              `[${sfxInIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,asplit=${events.length}${splitLabels.join('')}`
            );
            for (let idx = 0; idx < events.length; idx++) {
              const outLbl = `[sfx${sfxCounter++}]`;
              filterParts.push(
                `${splitLabels[idx]}adelay=${events[idx].delayMs}|${events[idx].delayMs},volume=0.32${outLbl}`
              );
              sfxInstanceLabels.push(outLbl);
            }
          }
        }

        if (activeSfxEvents.length > 1) {
          filterParts.push(
            `${sfxInstanceLabels.join('')}amix=inputs=${sfxInstanceLabels.length}:duration=longest:dropout_transition=0:normalize=0[sfx]`
          );
        }
        finalMixStreams.push('[sfx]');
      }

      const hasAnyAudio = finalMixStreams.length > 0;
      if (hasAnyAudio) {
        filterParts.push(
          `${finalMixStreams.join('')}amix=inputs=${finalMixStreams.length}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur=${totalDurStr},atrim=0:${totalDurStr},alimiter=limit=0.95[aout]`
        );
        ffmpegArgs.push(
          '-filter_complex',
          filterParts.join(';'),
          '-map',
          '0:v:0',
          '-map',
          '[aout]'
        );
      }

      ffmpegArgs.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        ...(hasAnyAudio ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : ['-an']),
        '-movflags',
        '+faststart',
        outFilePath
      );

      const ffmpegBin = resolveFfmpegBin();
      const ffmpegProc = spawn(/*turbopackIgnore: true*/ ffmpegBin, ffmpegArgs, {
        stdio: ['pipe', 'ignore', 'pipe'],
      });

      let stderrTail = '';
      ffmpegProc.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-800);
      });

      const ffExit = new Promise<void>((resolve, reject) => {
        ffmpegProc.on('error', reject);
        ffmpegProc.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`FFmpeg exited ${code}: ${stderrTail}`));
        });
      });

      ffmpegProc.stdin.on('error', () => {});

      for (let batchStart = 0; batchStart < totalFrames; batchStart += workerCount) {
        const batchBufs = await Promise.all(
          Array.from({ length: workerCount }, async (_, w) => {
            const f = batchStart + w;
            if (f >= totalFrames) return null;
            const tSec = (f / totalFrames) * durationSec;
            await pages[w].evaluate((t: number) => {
              (window as unknown as { __hfSeek: (sec: number) => void }).__hfSeek(t);
            }, tSec);

            if (hasVideoClips) {
              await pages[w]
                .waitForFunction(
                  () => {
                    const vids = Array.from(document.querySelectorAll('.hf-bg-video')) as HTMLVideoElement[];
                    return vids.every((v) => v.style.display === 'none' || !v.seeking);
                  },
                  { timeout: 120 }
                )
                .catch(() => {});
            }

            const shot = (await cdps[w].send('Page.captureScreenshot', {
              format: 'jpeg',
              quality: 82,
              optimizeForSpeed: true,
            })) as { data: string };
            return Buffer.from(shot.data, 'base64');
          })
        );

        for (const frameBuf of batchBufs) {
          if (!frameBuf) continue;
          const ok = ffmpegProc.stdin.write(frameBuf);
          if (!ok) {
            await new Promise<void>((res) => ffmpegProc.stdin.once('drain', res));
          }
        }
      }

      ffmpegProc.stdin.end();
      await ffExit;

      return { filePath: outFilePath, durationSec, fps };
    } finally {
      for (const clip of tempAudioClips) {
        if (fs.existsSync(/*turbopackIgnore: true*/ clip.filePath)) {
          try {
            fs.unlinkSync(/*turbopackIgnore: true*/ clip.filePath);
          } catch {
            // ignore cleanup errors
          }
        }
      }
      await Promise.all(pages.map((p) => p.close().catch(() => {})));
      await context.close().catch(() => {});
      scheduleBrowserIdleShutdown();
    }
  });
}
