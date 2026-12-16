import fs from 'fs';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { masterRouter } from '../core/router';
import { LoadBalancer } from '../core/balancer';
import { generateSpeech } from './audioService';
import type { VideoAspectRatio } from './videoService';
import type { VideoConsumerIntent } from './videoIntentArchitect';
import { render3DSceneObject, draw3DBarColumn, drawPerspectiveFloor3D, type Object3DKind } from './engine3d';
import { selectVideoSkillsContext } from './videoSkillsLoader';
import {
  renderStudioDraftOrConstruct,
  renderStudioArchReveal,
  renderStudioDeviceShowcase,
  inferStudioMarkFromTopic,
  type StudioMarkKind,
} from './studioMotionEngine';

export type { Object3DKind, StudioMarkKind };

export type CodedThemeId =
  | 'studio-alabaster'
  | 'clean-minimal-light'
  | 'mint-studio-light'
  | 'editorial-noir'
  | 'warm-terracotta'
  | 'crimson-impact'
  | 'cyber-emerald'
  | 'royal-violet'
  | 'ocean-deep';

export type CodedParticleStyle = 'none' | 'stars' | 'grid' | 'waves' | 'bokeh' | 'dots' | 'floor3d';

export type CodedTransition = 'fade' | 'slide-left' | 'slide-up' | 'zoom-in';

export type CodedTextAnim = 'word_pop' | 'split_slide' | 'type_reveal' | 'mega_callout';

export type CodedSceneType =
  | 'blueprint_draft'
  | 'vector_construct'
  | 'arch_reveal'
  | 'device_showcase'
  | 'cinema_cover'
  | 'scene_3d'
  | 'split_showcase'
  | 'versus_battle'
  | 'kinetic_quote'
  | 'quiz_reveal'
  | 'bento_grid'
  | 'data_chart'
  | 'process_flow'
  | 'spotlight_card'
  | 'news_broadcast'
  | 'code_showcase'
  | 'story_endcard';

export interface CodedScene {
  type: CodedSceneType;
  transition?: CodedTransition;
  textAnim?: CodedTextAnim;
  align?: 'left' | 'center' | 'bottom-left';
  badge?: string;
  emoji?: string;
  floatingEmojis?: string[];
  object3d?: Object3DKind;
  markKind?: StudioMarkKind;
  stageMode?: 'guides' | 'pen' | 'reflect' | 'reveal' | 'blueprint';
  brandName?: string;
  bgWord?: string;
  title: string;
  highlight?: string;
  statValue?: string;
  chips?: string[];
  subtitle?: string;
  narration?: string;
  imagePrompt?: string;
  durationSec: number;
  // Layout-specific composable fields:
  bullets?: string[];
  chartStyle?: 'bars' | 'bars3d' | 'horizontal' | 'donut';
  bars?: { label: string; value: number; display?: string }[];
  bentoItems?: { emoji?: string; label: string; value: string; note?: string }[];
  steps?: string[];
  codeLines?: string[];
  codeFilename?: string;
  // versus_battle:
  leftTitle?: string;
  leftEmoji?: string;
  leftPoints?: string[];
  rightTitle?: string;
  rightEmoji?: string;
  rightPoints?: string[];
  // quiz_reveal:
  options?: string[];
  correctIndex?: number;
  // story_endcard:
  ctaStyle?: 'minimal' | 'button' | 'recap';
}

export interface CodedVideoPlan {
  theme: CodedThemeId;
  particleStyle: CodedParticleStyle;
  language: 'uz' | 'ru' | 'en';
  voiceGender: 'female' | 'male';
  topicTitle: string;
  scenes: CodedScene[];
}

interface ThemePalette {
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
  scrimTop: string;
  scrimMid: string;
  scrimBottom: string;
  pillText: string;
  watermarkColor: string;
  subtitleBg: string;
  subtitleText: string;
}

const THEMES: Record<CodedThemeId, ThemePalette> = {
  'studio-alabaster': {
    isLight: true,
    bg1: '#f4f1ea',
    bg2: '#ece7dc',
    bg3: '#dce6e8',
    primary: '#1b4d54',
    secondary: '#c58b8b',
    accent: '#0f2e33',
    text: '#142228',
    mutedText: '#5c6f75',
    cardBg: 'rgba(255, 255, 255, 0.96)',
    cardBorder: 'rgba(20, 34, 40, 0.09)',
    scrimTop: 'rgba(244, 241, 234, 0.88)',
    scrimMid: 'rgba(236, 231, 220, 0.72)',
    scrimBottom: 'rgba(220, 230, 232, 0.92)',
    pillText: '#ffffff',
    watermarkColor: 'rgba(20, 34, 40, 0.42)',
    subtitleBg: 'rgba(20, 34, 40, 0.88)',
    subtitleText: '#f4f1ea',
  },
  'clean-minimal-light': {
    isLight: true,
    bg1: '#f8fafc',
    bg2: '#eff6ff',
    bg3: '#e2e8f0',
    primary: '#2563eb',
    secondary: '#7c3aed',
    accent: '#1d4ed8',
    text: '#0f172a',
    mutedText: '#475569',
    cardBg: 'rgba(255, 255, 255, 0.90)',
    cardBorder: 'rgba(37, 99, 235, 0.24)',
    scrimTop: 'rgba(248, 250, 252, 0.88)',
    scrimMid: 'rgba(241, 245, 249, 0.72)',
    scrimBottom: 'rgba(226, 232, 240, 0.92)',
    pillText: '#ffffff',
    watermarkColor: 'rgba(15, 23, 42, 0.42)',
    subtitleBg: 'rgba(15, 23, 42, 0.86)',
    subtitleText: '#ffffff',
  },
  'mint-studio-light': {
    isLight: true,
    bg1: '#f0fdf4',
    bg2: '#ecfeff',
    bg3: '#d1fae5',
    primary: '#059669',
    secondary: '#0891b2',
    accent: '#047857',
    text: '#064e3b',
    mutedText: '#334155',
    cardBg: 'rgba(255, 255, 255, 0.90)',
    cardBorder: 'rgba(5, 150, 105, 0.28)',
    scrimTop: 'rgba(240, 253, 244, 0.88)',
    scrimMid: 'rgba(236, 254, 255, 0.70)',
    scrimBottom: 'rgba(209, 250, 229, 0.92)',
    pillText: '#ffffff',
    watermarkColor: 'rgba(6, 78, 59, 0.45)',
    subtitleBg: 'rgba(6, 40, 32, 0.88)',
    subtitleText: '#ffffff',
  },
  'editorial-noir': {
    isLight: false,
    bg1: '#09090b',
    bg2: '#18181b',
    bg3: '#1c1917',
    primary: '#eab308',
    secondary: '#f97316',
    accent: '#fef08a',
    text: '#fafaf9',
    mutedText: '#d6d3d1',
    cardBg: 'rgba(24, 24, 27, 0.82)',
    cardBorder: 'rgba(234, 179, 8, 0.40)',
    scrimTop: 'rgba(9, 9, 11, 0.82)',
    scrimMid: 'rgba(24, 24, 27, 0.62)',
    scrimBottom: 'rgba(9, 9, 11, 0.92)',
    pillText: '#09090b',
    watermarkColor: 'rgba(250, 250, 249, 0.42)',
    subtitleBg: 'rgba(9, 9, 11, 0.84)',
    subtitleText: '#fafaf9',
  },
  'warm-terracotta': {
    isLight: false,
    bg1: '#160b07',
    bg2: '#29140d',
    bg3: '#3b1c11',
    primary: '#f59e0b',
    secondary: '#fb7185',
    accent: '#fde68a',
    text: '#fffbeb',
    mutedText: '#fed7aa',
    cardBg: 'rgba(34, 16, 10, 0.80)',
    cardBorder: 'rgba(245, 158, 11, 0.42)',
    scrimTop: 'rgba(22, 11, 7, 0.78)',
    scrimMid: 'rgba(41, 20, 13, 0.58)',
    scrimBottom: 'rgba(22, 11, 7, 0.92)',
    pillText: '#160b07',
    watermarkColor: 'rgba(255, 251, 235, 0.45)',
    subtitleBg: 'rgba(18, 9, 6, 0.84)',
    subtitleText: '#fffbeb',
  },
  'crimson-impact': {
    isLight: false,
    bg1: '#120307',
    bg2: '#240710',
    bg3: '#180814',
    primary: '#ef4444',
    secondary: '#f59e0b',
    accent: '#fecaca',
    text: '#fff1f2',
    mutedText: '#fda4af',
    cardBg: 'rgba(28, 6, 12, 0.82)',
    cardBorder: 'rgba(239, 68, 68, 0.45)',
    scrimTop: 'rgba(18, 3, 7, 0.80)',
    scrimMid: 'rgba(36, 7, 16, 0.62)',
    scrimBottom: 'rgba(18, 3, 7, 0.92)',
    pillText: '#ffffff',
    watermarkColor: 'rgba(255, 241, 242, 0.44)',
    subtitleBg: 'rgba(14, 3, 6, 0.86)',
    subtitleText: '#ffffff',
  },
  'cyber-emerald': {
    isLight: false,
    bg1: '#040b0e',
    bg2: '#071b1c',
    bg3: '#0c2724',
    primary: '#00d68f',
    secondary: '#38bdf8',
    accent: '#a7f3d0',
    text: '#f8fafc',
    mutedText: '#cbd5e1',
    cardBg: 'rgba(8, 22, 26, 0.80)',
    cardBorder: 'rgba(0, 214, 143, 0.42)',
    scrimTop: 'rgba(4, 11, 14, 0.78)',
    scrimMid: 'rgba(7, 27, 28, 0.60)',
    scrimBottom: 'rgba(4, 11, 14, 0.92)',
    pillText: '#040b0e',
    watermarkColor: 'rgba(248, 250, 252, 0.44)',
    subtitleBg: 'rgba(4, 10, 15, 0.84)',
    subtitleText: '#ffffff',
  },
  'royal-violet': {
    isLight: false,
    bg1: '#07071a',
    bg2: '#111036',
    bg3: '#1e1b4b',
    primary: '#8b5cf6',
    secondary: '#ec4899',
    accent: '#ddd6fe',
    text: '#ffffff',
    mutedText: '#c7d2fe',
    cardBg: 'rgba(18, 16, 48, 0.80)',
    cardBorder: 'rgba(139, 92, 246, 0.45)',
    scrimTop: 'rgba(7, 7, 26, 0.80)',
    scrimMid: 'rgba(17, 16, 54, 0.62)',
    scrimBottom: 'rgba(7, 7, 26, 0.92)',
    pillText: '#ffffff',
    watermarkColor: 'rgba(255, 255, 255, 0.44)',
    subtitleBg: 'rgba(7, 7, 24, 0.85)',
    subtitleText: '#ffffff',
  },
  'ocean-deep': {
    isLight: false,
    bg1: '#03101c',
    bg2: '#062038',
    bg3: '#0a2d4a',
    primary: '#0ea5e9',
    secondary: '#2dd4bf',
    accent: '#bae6fd',
    text: '#f0f9ff',
    mutedText: '#bae6fd',
    cardBg: 'rgba(6, 26, 46, 0.80)',
    cardBorder: 'rgba(14, 165, 233, 0.44)',
    scrimTop: 'rgba(3, 16, 28, 0.78)',
    scrimMid: 'rgba(6, 32, 56, 0.60)',
    scrimBottom: 'rgba(3, 16, 28, 0.92)',
    pillText: '#03101c',
    watermarkColor: 'rgba(240, 249, 255, 0.44)',
    subtitleBg: 'rgba(3, 14, 24, 0.85)',
    subtitleText: '#ffffff',
  },
};

let fontsRegistered = false;
let sansFamily = 'sans-serif';
let monoFamily = 'monospace';
let emojiFamily = 'Noto Color Emoji';

function runtimePath(dir: string, file: string): string {
  return path.join(/*turbopackIgnore: true*/ dir, file);
}

const existsRuntimeFile = (p: string): boolean => fs.existsSync(/*turbopackIgnore: true*/ p);
const writeRuntimeFile = (p: string, data: Buffer | string): void => {
  fs.writeFileSync(/*turbopackIgnore: true*/ p, data);
};
const removeRuntimeFile = (p: string): void => {
  try {
    if (existsRuntimeFile(p)) fs.unlinkSync(/*turbopackIgnore: true*/ p);
  } catch {}
};

function ensureFontsRegistered(): void {
  if (fontsRegistered) return;
  fontsRegistered = true;

  const sansCandidates: [string, string][] = [
    ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVu Sans'],
    ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'DejaVu Sans'],
    ['/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', 'Liberation Sans'],
    ['/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', 'Liberation Sans'],
    ['/System/Library/Fonts/Supplemental/Arial.ttf', 'Arial'],
    ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', 'Arial'],
  ];

  const monoCandidates: [string, string][] = [
    ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 'DejaVu Sans Mono'],
    ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', 'DejaVu Sans Mono'],
    ['/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf', 'Liberation Mono'],
    ['/System/Library/Fonts/Supplemental/Courier New.ttf', 'Courier New'],
  ];

  const emojiCandidates: [string, string][] = [
    ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf', 'Noto Color Emoji'],
    ['/System/Library/Fonts/Apple Color Emoji.ttc', 'Apple Color Emoji'],
  ];

  for (const [fontPath, family] of sansCandidates) {
    try {
      if (existsRuntimeFile(fontPath)) {
        GlobalFonts.registerFromPath(fontPath, family);
        sansFamily = family;
      }
    } catch {}
  }

  for (const [fontPath, family] of monoCandidates) {
    try {
      if (existsRuntimeFile(fontPath)) {
        GlobalFonts.registerFromPath(fontPath, family);
        monoFamily = family;
      }
    } catch {}
  }

  for (const [fontPath, family] of emojiCandidates) {
    try {
      if (existsRuntimeFile(fontPath)) {
        GlobalFonts.registerFromPath(fontPath, family);
        emojiFamily = family;
      }
    } catch {}
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t);
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

function font(weight: number | 'bold' | 'normal', px: number, mono = false): string {
  const family = mono
    ? `"${monoFamily}", monospace`
    : `"${sansFamily}", "${emojiFamily}", sans-serif`;
  return `${weight} ${Math.max(10, Math.round(px))}px ${family}`;
}

function emojiFont(px: number): string {
  return `${Math.max(14, Math.round(px))}px "${emojiFamily}", "Apple Color Emoji", "${sansFamily}", sans-serif`;
}

function roundRectPath(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        let last = rest;
        while (ctx.measureText(last).width > maxWidth && last.length > 6) {
          last = last.slice(0, -4).trim() + '...';
        }
        lines.push(last);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function detectLanguageSimple(text: string): 'uz' | 'ru' | 'en' {
  if (/(?:ingliz\s*tilida|inglizcha|ingiliz\s*tilida|ingilizcha|english\s*(?:language|tilida)|in\s+english|на\s+английском|по-английски)/i.test(text)) {
    return 'en';
  }
  if (/(?:rus\s*tilida|ruscha|russian\s*(?:language|tilida)|in\s+russian|на\s+русском|по-русски)/i.test(text)) {
    return 'ru';
  }
  if (/(?:o['ʻ‘’]?zbek\s*tilida|o['ʻ‘’]?zbekcha|uzbek\s*(?:language|tilida)|in\s+uzbek|на\s+узбекском)/i.test(text)) {
    return 'uz';
  }
  const hasCyrillic = /[а-яА-ЯёЁўқғҳ]/.test(text);
  const hasUzCyrillic = /[ўқғҳЎҚҒҲ]/.test(text);
  if (hasUzCyrillic) return 'uz';
  if (hasCyrillic) return 'ru';
  if (/[oʻgʻʻ']|\b(va|uchun|bilan|haqida|yarat|qil|soniya|daqiqa|o‘zbek|toshkent|samarqand|biznes|kod|reklama|vaqt)\b/i.test(text)) {
    return 'uz';
  }
  return 'en';
}

function extractCleanTopic(raw: string): string {
  const cleaned = raw
    .replace(/(?:ingliz\s*tilida|inglizcha|ingiliz\s*tilida|rus\s*tilida|ruscha|o['ʻ‘’]?zbek\s*tilida|in\s+english|in\s+russian|in\s+uzbek)/gi, ' ')
    .replace(/\b\d{1,2}\s*ta\s*(?:fakt\w*|sabab\w*|qadam\w*|maslahat\w*|bosqich\w*|slayd\w*)?/gi, ' ')
    .replace(/\b(?:video\s*fakt|qilib\s*ber\w*|yarat\w*|yasab\s*ber\w*|professional|prof\b|aytib|bilan|emoji\w*|animat[oi]+n\w*|kod\s*animat\w*|reklama|promo\s*video|motivatsi\w*|taqqosla\w*|quiz|savol[- ]?javob|oq|qora|oltin|iliq|zamonaviy|minimal\w*|dizayn\w*|rang\w*|chuqur|kuchli|video)\b/gi, ' ')
    .replace(/\s*,\s*/g, ' ')
    .replace(/^[,\s.-]+|[,\s.-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return 'Creative Video';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 44);
}

function resolveSceneTypeAndTitle(
  s: any,
  fallbackTopic: string,
  lang: 'uz' | 'ru' | 'en',
  validTypes: Set<CodedSceneType>
): { type: CodedSceneType; title: string } {
  const rawType = typeof s?.type === 'string' ? s.type.trim().toLowerCase() : '';
  const aliasMap: Record<string, CodedSceneType> = {
    hero_title: 'cinema_cover',
    hero: 'cinema_cover',
    cover: 'cinema_cover',
    intro: 'cinema_cover',
    fact_card: 'spotlight_card',
    fact: 'spotlight_card',
    bar_chart: 'data_chart',
    chart: 'data_chart',
    stat_cards: 'bento_grid',
    stats: 'bento_grid',
    timeline_steps: 'process_flow',
    timeline: 'process_flow',
    steps: 'process_flow',
    code_terminal: 'code_showcase',
    code: 'code_showcase',
    cta_outro: 'story_endcard',
    outro: 'story_endcard',
    comparison: 'versus_battle',
    versus: 'versus_battle',
    vs: 'versus_battle',
    quote: 'kinetic_quote',
    quiz: 'quiz_reveal',
    split: 'split_showcase',
    news: 'news_broadcast',
    '3d': 'scene_3d',
    threejs: 'scene_3d',
    hero_3d: 'scene_3d',
  };

  let resolved: CodedSceneType | undefined = validTypes.has(rawType as CodedSceneType)
    ? (rawType as CodedSceneType)
    : aliasMap[rawType];

  // Field-based safety inference so populated data ALWAYS uses its matching visual renderer
  if (!resolved || resolved === 'spotlight_card') {
    if (s?.leftTitle && s?.rightTitle) resolved = 'versus_battle';
    else if (Array.isArray(s?.bars) && s.bars.length > 0) resolved = 'data_chart';
    else if (Array.isArray(s?.bentoItems) && s.bentoItems.length > 0) resolved = 'bento_grid';
    else if (Array.isArray(s?.options) && s.options.length > 0) resolved = 'quiz_reveal';
    else if (Array.isArray(s?.steps) && s.steps.length > 0) resolved = 'process_flow';
    else if (Array.isArray(s?.codeLines) && s.codeLines.length > 0) resolved = 'code_showcase';
    else if (s?.object3d && !s?.subtitle && !s?.bullets) resolved = 'scene_3d';
    else resolved = resolved || 'spotlight_card';
  }

  let title = typeof s?.title === 'string' ? s.title.trim().slice(0, 76) : '';
  if (!title) {
    if (resolved === 'versus_battle' && (s?.leftTitle || s?.rightTitle)) {
      title = `${s.leftTitle || 'A'} vs ${s.rightTitle || 'B'}`;
    } else if (resolved === 'data_chart') {
      title = lang === 'en' ? 'Performance Comparison' : lang === 'ru' ? 'Сравнение показателей' : 'Ko‘rsatkichlar tahlili';
    } else if (resolved === 'bento_grid') {
      title = lang === 'en' ? 'Key Highlights' : lang === 'ru' ? 'Ключевые плюсы' : 'Asosiy afzalliklar';
    } else {
      title = fallbackTopic;
    }
  }

  return { type: resolved, title };
}

function pickThemeFromPrompt(prompt: string): CodedThemeId {
  if (/\b(?:oq|light|white|minimal|clean|apple|beige|yorug['ʻ]?)\b/i.test(prompt)) return 'clean-minimal-light';
  if (/\b(?:yashil|mint|eco|sog['ʻ]?lom|tabiat)\b/i.test(prompt)) return 'mint-studio-light';
  if (/\b(?:oltin|gold|iliq|quyosh|tarix|vaqt|she['ʻ]?r|warm)\b/i.test(prompt)) return 'warm-terracotta';
  if (/\b(?:qizil|sport|breaking|yangilik|shoshilinch|red|crimson)\b/i.test(prompt)) return 'crimson-impact';
  if (/\b(?:luxury|premium|noir|brend|qora|gold)\b/i.test(prompt)) return 'editorial-noir';
  if (/\b(?:kod|code|python|js|react|dastur|ai|cyber)\b/i.test(prompt)) return 'cyber-emerald';
  if (/\b(?:kosmos|space|galaxy|music|kreativ|violet)\b/i.test(prompt)) return 'royal-violet';
  return 'ocean-deep';
}

function parseRelaxedJson(rawText: string): any {
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;

  let jsonStr = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(jsonStr);
  } catch {
    jsonStr = jsonStr
      .replace(/[“”]/g, "'")
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/[\u0000-\u001F]+/g, ' ');
    return JSON.parse(jsonStr);
  }
}

/**
 * Intent-aware creative fallback (used ONLY if both LLM attempts fail) —
 * adapts structurally to comparison, quiz, quote/motivation, ad/promo, code, or general showcase!
 */
function buildFallbackCodedPlan(
  prompt: string,
  durationSec: number,
  targetLang?: 'uz' | 'ru' | 'en',
  factCount?: number
): CodedVideoPlan {
  const lang = targetLang || detectLanguageSimple(prompt);
  const topic = extractCleanTopic(prompt);
  const theme = pickThemeFromPrompt(prompt);
  const isVs = /\bvs\b|versus|taqqosla|qarshi|сравнени/i.test(prompt);
  const isQuiz = /quiz|savol[- ]?javob|viktorina|тест/i.test(prompt);
  const isQuote = /motivatsi|iqtibos|quote|she['ʻ]?r|vaqt|hayot|falsaf|мотивац/i.test(prompt);
  const isCode = /\bkod\b|code|python|javascript|typescript|react|dastur|api\b/i.test(prompt);

  let scenes: CodedScene[];

  if (isVs) {
    const parts = topic.split(/\bvs\b|versus|qarshi/i).map((s) => s.trim()).filter(Boolean);
    const leftName = parts[0] || 'Option A';
    const rightName = parts[1] || 'Option B';
    scenes = [
      {
        type: 'cinema_cover',
        transition: 'zoom-in',
        align: 'bottom-left',
        badge: 'SHOWDOWN',
        bgWord: 'VS',
        title: `${leftName} vs ${rightName}`,
        subtitle: lang === 'en' ? 'Head-to-head comparison breakdown' : lang === 'ru' ? 'Детальное сравнение лицом к лицу' : 'To‘liq taqqoslash va tahlil',
        imagePrompt: `${leftName} and ${rightName} sleek studio product shot dramatic lighting`,
        narration: lang === 'en' ? `Let us compare ${leftName} and ${rightName} side by side.` : `${leftName} va ${rightName} imkoniyatlarini solishtiramiz.`,
        durationSec: 4.5,
      },
      {
        type: 'versus_battle',
        transition: 'slide-left',
        badge: 'HEAD TO HEAD',
        title: lang === 'en' ? 'Core Strengths' : 'Asosiy ustunliklar',
        leftTitle: leftName,
        leftPoints: ['Design & Build', 'Performance', 'Ecosystem'],
        rightTitle: rightName,
        rightPoints: ['Value & Flexibility', 'Display Tech', 'Features'],
        narration: lang === 'en' ? `Both contenders bring unique strengths in performance and everyday usability.` : `Har ikkala tomon o‘zining kuchli jihatlari bilan ajralib turadi.`,
        durationSec: 6.0,
      },
      {
        type: 'data_chart',
        transition: 'slide-up',
        chartStyle: 'horizontal',
        badge: 'SCOREBOARD',
        title: lang === 'en' ? 'Overall Score' : 'Umumiy baho',
        bars: [
          { label: leftName.slice(0, 12), value: 91, display: '9.1' },
          { label: rightName.slice(0, 12), value: 89, display: '8.9' },
        ],
        narration: lang === 'en' ? `Looking at real-world scores, the margin between them is razor thin.` : `Natijalarga ko‘ra farq juda minimal darajada.`,
        durationSec: 5.5,
      },
      {
        type: 'story_endcard',
        transition: 'fade',
        ctaStyle: 'minimal',
        title: lang === 'en' ? 'Which One Wins For You?' : 'Siz qaysi birini tanlaysiz?',
        subtitle: 'ai.iportal.uz',
        narration: lang === 'en' ? `Which one would you pick? Share your choice.` : `Sizningcha qaysi biri ustun?`,
        durationSec: 4.0,
      },
    ];
  } else if (isQuote) {
    scenes = [
      {
        type: 'cinema_cover',
        transition: 'fade',
        align: 'bottom-left',
        title: topic,
        subtitle: lang === 'en' ? 'A moment of reflection' : 'Hayotiy fikrlar va ilhom',
        imagePrompt: `dramatic golden sunset horizon silhouette atmospheric minimalist photography`,
        narration: topic,
        durationSec: 4.5,
      },
      {
        type: 'kinetic_quote',
        transition: 'slide-up',
        title: lang === 'en' ? 'Time shapes everything we dare to build.' : 'Har bir daqiqa — ertangi natijangizning poydevori.',
        highlight: lang === 'en' ? 'dare to build' : 'ertangi natija',
        subtitle: topic,
        narration: lang === 'en' ? 'Time shapes everything we dare to build. Make every hour count.' : 'Har bir daqiqa ertangi natijangizning poydevoridir. Vaqtni qadrlang.',
        durationSec: 6.0,
      },
      {
        type: 'story_endcard',
        transition: 'fade',
        ctaStyle: 'minimal',
        title: lang === 'en' ? 'Begin Today.' : 'Bugundan boshlang.',
        subtitle: 'ai.iportal.uz',
        narration: lang === 'en' ? 'Start now, and build something timeless.' : 'Harakatni hozirdan boshlang.',
        durationSec: 4.0,
      },
    ];
  } else if (isQuiz) {
    scenes = [
      {
        type: 'cinema_cover',
        transition: 'zoom-in',
        align: 'center',
        badge: 'QUIZ CHALLENGE',
        title: topic,
        subtitle: lang === 'en' ? 'Test your knowledge in seconds!' : 'Bilimingizni soniyalarda sinab ko‘ring!',
        imagePrompt: `${topic} intriguing bright atmospheric illustration`,
        narration: lang === 'en' ? `Ready for a quick challenge on ${topic}?` : `${topic} bo‘yicha tezkor savolga tayyormisiz?`,
        durationSec: 4.0,
      },
      {
        type: 'quiz_reveal',
        transition: 'slide-left',
        badge: 'QUESTION 01',
        title: topic,
        options: ['Option A', 'Option B', 'Option C'],
        correctIndex: 1,
        subtitle: lang === 'en' ? 'Option B leads the way.' : 'To‘g‘ri javob — B varianti.',
        narration: lang === 'en' ? 'Think carefully... three, two, one... the answer is B!' : 'O‘ylab ko‘ring... uch, ikki, bir... to‘g‘ri javob B!',
        durationSec: 7.0,
      },
      {
        type: 'story_endcard',
        transition: 'fade',
        ctaStyle: 'button',
        title: 'ai.iportal.uz',
        subtitle: lang === 'en' ? 'Create Interactive Videos' : 'Interaktiv videolar yarating',
        narration: lang === 'en' ? 'How did you score? Create your own on iportal.' : 'Natijangiz qanday bo‘ldi?',
        durationSec: 4.0,
      },
    ];
  } else if (isCode) {
    scenes = [
      {
        type: 'cinema_cover',
        transition: 'slide-up',
        align: 'left',
        badge: 'DEV STUDIO',
        title: topic,
        imagePrompt: `clean futuristic dark developer desk glowing screen abstract glassmorphism`,
        narration: topic,
        durationSec: 4.0,
      },
      {
        type: 'code_showcase',
        transition: 'slide-left',
        badge: 'LIVE IMPLEMENTATION',
        codeFilename: 'main.ts',
        title: lang === 'en' ? 'Clean Modular Code' : 'Toza va tezkor kod',
        codeLines: [
          `export async function run(input: string) {`,
          `  const result = await analyze(input);`,
          `  return { status: "ready", result };`,
          `}`,
        ],
        narration: lang === 'en' ? 'Modular architecture keeps execution fast, scalable, and predictable.' : 'Modulli kod arxitekturasi tez va ishonchli natija beradi.',
        durationSec: 6.0,
      },
      {
        type: 'bento_grid',
        transition: 'zoom-in',
        badge: 'HIGHLIGHTS',
        title: lang === 'en' ? 'Key Advantages' : 'Asosiy afzalliklar',
        bentoItems: [
          { label: 'Latency', value: '<20ms', note: 'Fast response' },
          { label: 'Scale', value: '99.9%', note: 'High reliability' },
          { label: 'DX', value: 'TypeSafe', note: 'Clean API' },
        ],
        narration: lang === 'en' ? 'Low latency, high reliability, and clean developer ergonomics.' : 'Yuqori tezlik, barqarorlik va qulay tuzilma.',
        durationSec: 5.5,
      },
    ];
  } else {
    const numCards = factCount && factCount >= 2 ? factCount : 3;
    scenes = [
      {
        type: 'cinema_cover',
        transition: 'zoom-in',
        align: 'bottom-left',
        badge: topic.slice(0, 18).toUpperCase(),
        bgWord: topic.split(' ')[0]?.toUpperCase(),
        title: topic,
        subtitle: lang === 'en' ? 'Crafted dynamically by Iportal Animation' : lang === 'ru' ? 'Создано в Iportal Animation' : 'Iportal Animation studiyasi',
        imagePrompt: `${topic} dramatic editorial cinematic photography natural lighting`,
        narration: topic,
        durationSec: 4.5,
      },
      {
        type: 'split_showcase',
        transition: 'slide-left',
        badge: 'OVERVIEW',
        title: topic,
        bullets: [
          lang === 'en' ? 'Visual storytelling tailored to your goal' : 'Mavzuga mos zamonaviy vizual uslub',
          lang === 'en' ? 'Dynamic pacing and crisp motion typography' : 'Dinamik ritm va tiniq harakatlanuvchi matnlar',
        ],
        imagePrompt: `${topic} closeup studio aesthetic composition`,
        narration: lang === 'en' ? `${topic} brings crisp visual structure and clear storytelling together.` : `${topic} mavzusi bo‘yicha asosiy ko‘rinish va ma’lumotlar.`,
        durationSec: 5.5,
      },
      ...(numCards > 2
        ? [
            {
              type: 'bento_grid' as CodedSceneType,
              transition: 'slide-up' as CodedTransition,
              badge: 'KEY PILLARS',
              title: topic,
              bentoItems: [
                { label: 'Quality', value: '100%', note: 'Sharp vectors' },
                { label: 'Motion', value: '24 FPS', note: 'Smooth physics' },
                { label: 'Audio', value: 'Neural', note: 'Synced voice' },
              ],
              narration: lang === 'en' ? 'Every frame is balanced for visual clarity and engaging rhythm.' : 'Har bir sahna sifat va qiziqarli ritm uchun muvozanatlangan.',
              durationSec: 5.5,
            },
          ]
        : []),
      {
        type: 'story_endcard',
        transition: 'fade',
        ctaStyle: 'button',
        title: topic,
        subtitle: 'ai.iportal.uz',
        narration: lang === 'en' ? 'Create custom motion videos anytime on Iportal.' : 'Iportal bilan kreativ videolar yarating.',
        durationSec: 4.0,
      },
    ];
  }

  const total = scenes.reduce((acc, s) => acc + s.durationSec, 0) || durationSec;
  const scaleDur = Math.max(8, durationSec) / total;
  for (const s of scenes) {
    s.durationSec = Number(Math.max(3.5, s.durationSec * scaleDur).toFixed(2));
  }

  return {
    theme,
    particleStyle: THEMES[theme].isLight ? 'dots' : 'bokeh',
    language: lang,
    voiceGender: 'female',
    topicTitle: topic,
    scenes,
  };
}

function infer3DObjectFromTopic(prompt: string): Object3DKind {
  const t = prompt.toLowerCase();
  if (/(kofe|qahva|coffee|espresso|latte|kafe|choy|tea)/.test(t)) return 'coffee_cup';
  if (/(smartfon|telefon|phone|mobile|ilova|android|ios)/.test(t)) return 'smartphone_3d';
  if (/(kompyuter|noutbuk|laptop|kod|dastur|programming|software|it\b)/.test(t)) return 'laptop_3d';
  if (/(pul|moliya|biznes|money|coin|kripto|daromad|bank|bozor)/.test(t)) return 'coin_stack';
  if (/(kubok|yutuq|g'alaba|trophy|sport|chempion|mukofot)/.test(t)) return 'trophy_cup';
  if (/(miya|aql|fikr|brain|neyron|ai\b|sun['ʻ‘’]?iy\s*intellekt|psixolog|ta['ʻ‘’]?lim)/.test(t)) return 'brain_neural';
  if (/(yurak|sog['ʻ‘’]?liq|health|heart|tibbiyot|sport)/.test(t)) return 'heart_pulse';
  if (/(vaqt|soat|tarix|kelajak|time|hourglass|muddat)/.test(t)) return 'hourglass_3d';
  if (/(sayohat|yo['ʻ‘’]?l|kompas|travel|samarqand|buxoro|turizm)/.test(t)) return 'compass_star';
  if (/(raketa|kosmos|startup|tezlik|rocket|launch)/.test(t)) return 'rocket_craft';
  if (/(planet|saturn|koinot|yulduz|cosmos|universe|fazo)/.test(t)) return 'planet_saturn';
  if (/(dna|gen|biologiya|fan|hujayra|medical)/.test(t)) return 'dna_helix';
  if (/(atom|fizika|kimyo|energiya|kvant|nuclear)/.test(t)) return 'atom_core';
  if (/(shahar|bino|qurilish|city|arxitektura|uy)/.test(t)) return 'city_blocks';
  if (/(dunyo|jahon|internet|global|globe|tarmoq)/.test(t)) return 'globe_network';
  if (/(olmos|hashamat|crystal|brend|luxury)/.test(t)) return 'crystal_cluster';
  if (/(kub|blok|matrix|arxitektura|ma['ʻ‘’]?lumot)/.test(t)) return 'cube_matrix';
  return 'torus_knot';
}

export async function planCodedVideoScenes(params: {
  prompt: string;
  requestedDurationSec: number;
  withAudio: boolean;
  targetLanguage?: 'uz' | 'ru' | 'en';
  factCount?: number;
  wantsEmoji?: boolean;
  wants3D?: boolean;
  wantsSimple?: boolean;
  hasUserImage?: boolean;
  intent?: VideoConsumerIntent;
}): Promise<CodedVideoPlan> {
  const {
    prompt,
    requestedDurationSec,
    withAudio,
    targetLanguage,
    factCount,
    wantsEmoji,
    wants3D,
    wantsSimple,
    hasUserImage,
    intent,
  } = params;
  const lang = targetLanguage || detectLanguageSimple(prompt);
  const langName = lang === 'en' ? 'English' : lang === 'ru' ? 'Russian' : 'Uzbek (clean Latin script: oʻ, gʻ)';
  const targetSec = Math.max(6, Math.min(120, Math.round(requestedDurationSec)));

  const sceneTarget = factCount
    ? `${factCount + 2} scenes (${factCount} main points + opener + closer)`
    : wantsSimple
    ? targetSec <= 15
      ? '3 clean scenes'
      : '4 clean scenes'
    : targetSec <= 12
    ? '3 to 4 dynamic scenes'
    : targetSec <= 25
    ? '5 to 6 diverse scenes'
    : targetSec <= 45
    ? '6 to 8 diverse scenes'
    : '8 to 11 diverse scenes';

  const systemPrompt = `Elite Film Director & Motion Graphics Studio (After Effects / Apple Keynote / Remotion craft). Build a bespoke JSON video blueprint tailored strictly to the user prompt.

LAYOUTS (never repeat back-to-back unless advancing vector construction stages!):
STUDIO CRAFT MOTION (Best for Brands, Logos, Apps, Design, Startups, Product Identity, Architecture!):
1. "blueprint_draft": 3D tilted workspace artboard + shooting X/Y guides + active Tool Dock + color swatch rail + monospace coordinate HUD ("brandName", "markKind", "stageMode":"guides", "title":"GUIDES", "badge").
2. "vector_construct": Live animated Pen path construction point-by-point with moving cursor + "px" tooltip + diagonal CAD hatch + symmetry "Reflect" axis! ("brandName", "markKind", "stageMode":"pen"|"reflect", "title":"PEN"|"REFLECT", "badge").
3. "arch_reveal": Seamless zoom reveal of completed crisp vector mark over giant tonal watermark OR technical CAD wireframe spec grid! ("brandName", "markKind", "stageMode":"reveal"|"blueprint", "title", "subtitle").
4. "device_showcase": Crisp iPhone Dynamic Island UI mockup ("9:41") zooming into the brand app icon & live interactive dashboard tile! ("brandName", "markKind", "title", "statValue").

3D, PHOTO & INFOGRAPHIC MOTION:
5. "scene_3d": Three.js 3D sculpture ("object3d": "globe_network"|"torus_knot"|"planet_saturn"|"atom_core"|"dna_helix"|"crystal_cluster"|"city_blocks"|"rocket_craft"|"cube_matrix"|"smartphone_3d"|"laptop_3d"|"coin_stack"|"trophy_cup"|"brain_neural"|"heart_pulse"|"hourglass_3d"|"coffee_cup"|"compass_star") + "floatingEmojis":[4-6], "chips":[2], "badge","title","highlight","subtitle","textAnim".
6. "cinema_cover": Full-bleed photo poster ("align":"left"|"center"|"bottom-left", "bgWord"?, "object3d"?, "statValue"?, "chips"?, "badge","title","subtitle","imagePrompt","textAnim").
7. "split_showcase": 50/50 split (AI photo OR live "object3d" + "title","highlight","bullets":[2-3]).
8. "versus_battle": Split A vs B ("leftTitle","leftEmoji","leftPoints","rightTitle","rightEmoji","rightPoints").
9. "kinetic_quote": Bold quote ("title","highlight","subtitle"?).
10. "quiz_reveal": Trivia ("title","options":[3],"correctIndex":0|1|2,"subtitle").
11. "bento_grid": 3 KPI cards ("bentoItems":[{"emoji"?,"label","value","note"?}]).
12. "data_chart": ("chartStyle":"bars"|"bars3d"|"horizontal"|"donut","bars":[{"label","value":10-100,"display":"85%"}]).
13. "process_flow": Connected steps ("steps":[3]).
14. "spotlight_card": 2-tier visual showcase ("badge","title","highlight"?,"statValue"?,"chips"?:[2],"subtitle"|"bullets":[2-3],"object3d"?,"imagePrompt").
15. "code_showcase": Live terminal ("codeFilename","codeLines":[4]).
16. "story_endcard": Dramatic finale ("ctaStyle":"minimal"|"button"|"recap","title","subtitle","object3d"?).

MARK KINDS ("markKind"): "diamond_monogram" | "coffee_mark" | "rocket_mark" | "shield_mark" | "prism_mark" | "spark_mark".
TEXT ANIMS ("textAnim"): "word_pop" | "split_slide" | "type_reveal" | "mega_callout".

CREATIVE DIRECTION RULES:
1. ${
    intent
      ? `FOLLOW VERIFIED AI CONSUMER INTENT BRIEF:
   - Goal Category: "${intent.goalCategory}" | Tone: "${intent.tone}" | Brand Name: "${intent.brandName}"
   - Core Message: "${intent.keyMessage}"
   - Visual Photography Direction: "${intent.visualDirection}"
   - Theme: "${intent.themeId}" | Particles: "${intent.particleStyle}"
   - Uploaded Image Role: "${intent.userImageRole}" (${
     intent.userImageRole === 'brand_logo_hero'
       ? 'USER UPLOADED THEIR SHOP/BRAND LOGO FOR A COMMERCIAL AD! Feature appetizing/authentic photography ("imagePrompt" matching visualDirection!), strong selling points, "brandName", and crisp CTA. NEVER output "blueprint_draft", "vector_construct", "arch_reveal", or "device_showcase" CAD wireframe scenes!'
       : intent.userImageRole === 'logo_cad_construction'
       ? 'USER WANTS CAD VECTOR LOGO CONSTRUCTION & APP MOCKUP! Choreograph "blueprint_draft" -> "vector_construct" ("pen") -> "vector_construct" ("reflect") -> "arch_reveal" -> "device_showcase"!'
       : intent.userImageRole === 'product_photo_feature'
       ? 'Showcase user uploaded product photo prominently inside "split_showcase" / "spotlight_card" alongside "bento_grid" & "story_endcard".'
       : 'Use recommended layouts tailored cleanly to the prompt!'
   })
   - Recommended Layout Sequence: ${intent.recommendedLayouts.join(' -> ')}

${selectVideoSkillsContext(intent).directorMandate}`
      : hasUserImage
      ? 'CUSTOM USER LOGO/IMAGE ATTACHED! Follow the user prompt strictly to build the whole video around THEIR uploaded image/logo.'
      : wantsSimple
      ? 'MINIMAL MODE: Clean spacious layout, theme "clean-minimal-light" or "studio-alabaster", particleStyle "none", floatingEmojis:[].'
      : 'DIRECTOR CHOREOGRAPHY: Match exact consumer goal. Use "blueprint_draft"/"vector_construct"/"device_showcase" ONLY for logo design/app UI; for shops, bakeries, products, restaurants, science, or storytelling mix "cinema_cover", "split_showcase", "bento_grid", "data_chart", "scene_3d", "spotlight_card", "story_endcard" with vivid "imagePrompt" in English and frosted "chips" (NO cliché discount coupons!).'
  }
2. ${
    wantsSimple
      ? 'Keep 3D subtle.'
      : wants3D
      ? '3D MANDATE: Include semantic "scene_3d" showcase + "object3d" + "bars3d" chart or "vector_construct" + "floatingEmojis".'
      : 'Include semantic "scene_3d" or "vector_construct"/"device_showcase" showcases matching topic.'
  }${wantsEmoji && !wantsSimple ? ' Rich "floatingEmojis".' : ''}
3. LANGUAGE: All visible text strictly in **${langName}** (natural pure vocabulary — e.g. crisp Uzbek like "Yangi", NOT Turkish "Tazelik"; NEVER mention internal theme names like "Terracotta"/"Noir"/"Violet" in copy; keep "imagePrompt" in vivid English photography terms).
4. THEME: "studio-alabaster"|"warm-terracotta"|"editorial-noir"|"royal-violet"|"cyber-emerald"|"ocean-deep"|"crimson-impact"|"clean-minimal-light".
5. TRANSITIONS: Vary "fade"|"slide-left"|"slide-up"|"zoom-in".
6. COUNT: ${sceneTarget} totaling ~${targetSec}s. Narration: ${withAudio ? '9-14 crisp natural words/scene' : '4-8 words'}.
7. RFC-8259 JSON ONLY:
{"theme":"...","particleStyle":"none|stars|grid|waves|bokeh|dots|floor3d","language":"${lang}","voiceGender":"female","topicTitle":"...","scenes":[...]}`;

  const modelsToTry = ['iportal-ai', 'iportal-ai-fast'];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const modelId = modelsToTry[attempt % modelsToTry.length];
      const extraHint =
        attempt > 0
          ? '\nRETRY INSTRUCTION: Output STRICT valid RFC-8259 JSON ONLY. Avoid unescaped double quotes inside values.'
          : '';

      const chatReq = {
        model: modelId,
        messages: [
          { role: 'system' as const, content: systemPrompt },
          { role: 'user' as const, content: `Prompt: "${prompt}"\nLanguage: ${langName}\nDuration: ~${targetSec}s${extraHint}` },
        ],
        temperature: attempt === 0 ? 0.35 : 0.12,
        max_tokens: 2400,
        stream: false,
      };

      let result;
      try {
        result = await masterRouter.executeChat({
          ...chatReq,
          response_format: { type: 'json_object' },
        });
      } catch {
        result = await masterRouter.executeChat(chatReq);
      }

      const raw = result?.response?.choices?.[0]?.message?.content?.trim() || '';
      const parsed = parseRelaxedJson(raw);

      if (!Array.isArray(parsed?.scenes) || parsed.scenes.length < 2) {
        console.warn(`[CodedVideo] Attempt ${attempt + 1} invalid blueprint:`, raw.slice(0, 200));
        continue;
      }

      const validTypes = new Set<CodedSceneType>([
        'blueprint_draft',
        'vector_construct',
        'arch_reveal',
        'device_showcase',
        'cinema_cover',
        'scene_3d',
        'split_showcase',
        'versus_battle',
        'kinetic_quote',
        'quiz_reveal',
        'bento_grid',
        'data_chart',
        'process_flow',
        'spotlight_card',
        'news_broadcast',
        'code_showcase',
        'story_endcard',
      ]);
      const validMarks = new Set<StudioMarkKind>([
        'diamond_monogram',
        'coffee_mark',
        'rocket_mark',
        'shield_mark',
        'prism_mark',
        'spark_mark',
      ]);
      const validStageModes = new Set(['guides', 'pen', 'reflect', 'reveal', 'blueprint']);
      const validThemes = new Set<CodedThemeId>(Object.keys(THEMES) as CodedThemeId[]);
      const validParticles = new Set<CodedParticleStyle>(['none', 'stars', 'grid', 'waves', 'bokeh', 'dots', 'floor3d']);
      const validObjects3D = new Set<Object3DKind>([
        'globe_network',
        'torus_knot',
        'planet_saturn',
        'atom_core',
        'dna_helix',
        'crystal_cluster',
        'city_blocks',
        'rocket_craft',
        'cube_matrix',
        'smartphone_3d',
        'laptop_3d',
        'coin_stack',
        'trophy_cup',
        'brain_neural',
        'heart_pulse',
        'hourglass_3d',
        'coffee_cup',
        'compass_star',
      ]);
      const validTextAnims = new Set<CodedTextAnim>([
        'word_pop',
        'split_slide',
        'type_reveal',
        'mega_callout',
      ]);
      const textAnimCycle: CodedTextAnim[] = ['mega_callout', 'word_pop', 'split_slide', 'type_reveal'];
      const validTransitions = new Set<CodedTransition>(['fade', 'slide-left', 'slide-up', 'zoom-in']);

      const cleanTopic =
        typeof parsed.topicTitle === 'string' && parsed.topicTitle.trim()
          ? parsed.topicTitle.trim().slice(0, 52)
          : extractCleanTopic(prompt);

      const scenes: CodedScene[] = parsed.scenes.slice(0, 16).map((s: any, idx: number) => {
        const { type: resolvedType, title: resolvedTitle } = resolveSceneTypeAndTitle(
          s,
          cleanTopic,
          lang,
          validTypes
        );
        const defaultAnim: CodedTextAnim = wantsSimple
          ? 'split_slide'
          : resolvedType === 'cinema_cover' || resolvedType === 'story_endcard'
          ? 'mega_callout'
          : textAnimCycle[idx % textAnimCycle.length];
        return {
          type: resolvedType,
          transition: validTransitions.has(s.transition) ? s.transition : 'fade',
          textAnim: validTextAnims.has(s.textAnim) ? (s.textAnim as CodedTextAnim) : defaultAnim,
          align: s.align === 'left' || s.align === 'bottom-left' ? s.align : 'center',
          badge: typeof s.badge === 'string' ? s.badge.slice(0, 28) : undefined,
          emoji: typeof s.emoji === 'string' && s.emoji.trim() ? s.emoji.trim().slice(0, 8) : undefined,
          floatingEmojis: Array.isArray(s.floatingEmojis)
            ? s.floatingEmojis.slice(0, 6).map((e: any) => String(e).slice(0, 6)).filter(Boolean)
            : undefined,
          object3d: validObjects3D.has(s.object3d) ? (s.object3d as Object3DKind) : undefined,
          markKind: validMarks.has(s.markKind) ? (s.markKind as StudioMarkKind) : inferStudioMarkFromTopic(prompt),
          stageMode: validStageModes.has(s.stageMode) ? s.stageMode : undefined,
          brandName: typeof s.brandName === 'string' && s.brandName.trim() ? s.brandName.trim().slice(0, 22) : cleanTopic,
          bgWord: typeof s.bgWord === 'string' ? s.bgWord.slice(0, 14) : undefined,
          title: resolvedTitle,
          highlight: typeof s.highlight === 'string' ? s.highlight.slice(0, 38) : undefined,
          statValue: typeof s.statValue === 'string' && s.statValue.trim() ? s.statValue.trim().slice(0, 12) : undefined,
          chips: Array.isArray(s.chips)
            ? s.chips.slice(0, 3).map((c: any) => String(c).trim().slice(0, 22)).filter(Boolean)
            : undefined,
          subtitle: typeof s.subtitle === 'string' ? s.subtitle.slice(0, 145) : undefined,
          narration: typeof s.narration === 'string' ? s.narration.slice(0, 220) : undefined,
          imagePrompt: typeof s.imagePrompt === 'string' ? s.imagePrompt.slice(0, 140) : undefined,
          durationSec: Math.max(3.5, Math.min(11, Number(s.durationSec) || targetSec / parsed.scenes.length)),
          bullets: Array.isArray(s.bullets) ? s.bullets.slice(0, 3).map((x: any) => String(x).slice(0, 72)) : undefined,
          chartStyle:
            s.chartStyle === 'horizontal' || s.chartStyle === 'donut' || s.chartStyle === 'bars3d'
              ? s.chartStyle
              : 'bars',
          bars: Array.isArray(s.bars)
            ? s.bars.slice(0, 5).map((b: any) => {
                const v = Math.max(8, Math.min(100, Number(b?.value) || 50));
                const rawDisp = typeof b?.display === 'string' ? b.display.trim().slice(0, 12) : '';
                return {
                  label: String(b?.label || 'Item').slice(0, 20),
                  value: v,
                  display: /\d/.test(rawDisp) ? rawDisp : `${Math.round(v)}%`,
                };
              })
            : undefined,
          bentoItems: Array.isArray(s.bentoItems)
            ? s.bentoItems.slice(0, 4).map((bi: any) => ({
                emoji: typeof bi?.emoji === 'string' ? bi.emoji.slice(0, 6) : undefined,
                label: String(bi?.label || 'Metric').slice(0, 20),
                value: String(bi?.value || '100%').slice(0, 14),
                note: typeof bi?.note === 'string' ? bi.note.slice(0, 28) : undefined,
              }))
            : undefined,
          steps: Array.isArray(s.steps)
            ? s.steps.slice(0, 4).map((x: any) => String(x).replace(/^\s*(?:0?\d+[.)\-:]|\u2022)\s*/, '').slice(0, 66))
            : undefined,
          codeLines: Array.isArray(s.codeLines) ? s.codeLines.slice(0, 5).map((x: any) => String(x).slice(0, 58)) : undefined,
          codeFilename: typeof s.codeFilename === 'string' ? s.codeFilename.slice(0, 24) : undefined,
          leftTitle: typeof s.leftTitle === 'string' ? s.leftTitle.slice(0, 24) : undefined,
          leftEmoji: typeof s.leftEmoji === 'string' ? s.leftEmoji.slice(0, 6) : undefined,
          leftPoints: Array.isArray(s.leftPoints) ? s.leftPoints.slice(0, 3).map((x: any) => String(x).slice(0, 36)) : undefined,
          rightTitle: typeof s.rightTitle === 'string' ? s.rightTitle.slice(0, 24) : undefined,
          rightEmoji: typeof s.rightEmoji === 'string' ? s.rightEmoji.slice(0, 6) : undefined,
          rightPoints: Array.isArray(s.rightPoints) ? s.rightPoints.slice(0, 3).map((x: any) => String(x).slice(0, 36)) : undefined,
          options: Array.isArray(s.options) ? s.options.slice(0, 3).map((x: any) => String(x).slice(0, 46)) : undefined,
          correctIndex: typeof s.correctIndex === 'number' ? Math.max(0, Math.min(2, s.correctIndex)) : 0,
          ctaStyle: s.ctaStyle === 'minimal' || s.ctaStyle === 'recap' ? s.ctaStyle : 'button',
        };
      });

      const sumDur = scenes.reduce((acc, s) => acc + s.durationSec, 0) || targetSec;
      const factor = targetSec / sumDur;
      for (const s of scenes) {
        s.durationSec = Number(Math.max(3.5, s.durationSec * factor).toFixed(2));
      }

      // Ensure scene selection honors Stage-1 AI Consumer Intent (CAD craft ONLY for logo_cad_construction / brand_identity_draft, NEVER overriding commercials/bakeries!)
      const shouldForceCadCraft = intent
        ? intent.userImageRole === 'logo_cad_construction' || intent.goalCategory === 'brand_identity_draft'
        : hasUserImage && /(?:chizma|vektor|simmetriya|pen\b|blueprint|konstruksiya|maket|app\s*icon)/i.test(prompt);
      const isCommercialWithLogo = intent?.userImageRole === 'brand_logo_hero' || intent?.goalCategory === 'commercial_ad';

      // If LLM accidentally emitted wireframe CAD scenes during a non-CAD commercial ad (e.g. bakery promo), swap cleanly to commercial layouts!
      if (isCommercialWithLogo && !shouldForceCadCraft) {
        const commercialSwaps: CodedSceneType[] = ['cinema_cover', 'split_showcase', 'bento_grid', 'spotlight_card', 'story_endcard'];
        scenes.forEach((sc, i) => {
          if (
            sc.type === 'blueprint_draft' ||
            sc.type === 'vector_construct' ||
            sc.type === 'arch_reveal' ||
            sc.type === 'device_showcase'
          ) {
            sc.type = i === 0 ? 'cinema_cover' : i === scenes.length - 1 ? 'story_endcard' : commercialSwaps[i % commercialSwaps.length];
            if (!sc.imagePrompt && intent?.visualDirection) {
              sc.imagePrompt = intent.visualDirection;
            }
          }
        });
      }

      let hasStudioCraft = scenes.some(
        (s) =>
          s.type === 'blueprint_draft' ||
          s.type === 'vector_construct' ||
          s.type === 'arch_reveal' ||
          s.type === 'device_showcase'
      );
      if (shouldForceCadCraft && !hasStudioCraft && scenes.length >= 3) {
        scenes[0].type = 'blueprint_draft';
        scenes[0].stageMode = 'guides';
        scenes[1].type = 'vector_construct';
        scenes[1].stageMode = 'pen';
        if (scenes.length >= 4) {
          scenes[2].type = 'arch_reveal';
          scenes[2].stageMode = 'reveal';
          scenes[scenes.length - 1].type = 'device_showcase';
        } else {
          scenes[scenes.length - 1].type = 'device_showcase';
        }
        hasStudioCraft = true;
      }
      if (!wantsSimple && scenes.length >= 2 && !hasStudioCraft && !isCommercialWithLogo) {
        const inferredObj = infer3DObjectFromTopic(prompt);
        const hasDedicated3D = scenes.some((s) => s.type === 'scene_3d');
        if (!hasDedicated3D && (wants3D || scenes.length >= 3)) {
          const candidateIdx = scenes.findIndex(
            (s, i) => i > 0 && (s.type === 'spotlight_card' || s.type === 'cinema_cover') && (!s.bullets || s.bullets.length === 0)
          );
          const promoteIdx = candidateIdx >= 0 ? candidateIdx : 1;
          scenes[promoteIdx].type = 'scene_3d';
          scenes[promoteIdx].object3d = scenes[promoteIdx].object3d || inferredObj;
          if (!scenes[promoteIdx].floatingEmojis || scenes[promoteIdx].floatingEmojis!.length === 0) {
            scenes[promoteIdx].floatingEmojis = ['✨', '🚀', '⚡', '💎'];
          }
        }
        if (wants3D && scenes[0] && !scenes[0].object3d) {
          scenes[0].object3d = inferredObj;
        }
      }

      const explicitLightReq = /\b(light|white|minimal|oq\s*fon|och\s*rang|oddiy|sodda)\b/i.test(prompt);
      let chosenTheme: CodedThemeId = intent?.themeId && validThemes.has(intent.themeId)
        ? intent.themeId
        : validThemes.has(parsed.theme)
        ? parsed.theme
        : pickThemeFromPrompt(prompt);
      if (!wantsSimple && !explicitLightReq && chosenTheme !== 'studio-alabaster' && THEMES[chosenTheme]?.isLight) {
        chosenTheme = pickThemeFromPrompt(prompt);
        if (THEMES[chosenTheme]?.isLight && chosenTheme !== 'studio-alabaster') {
          chosenTheme = 'warm-terracotta';
        }
      }

      return {
        theme: chosenTheme,
        particleStyle: intent?.particleStyle && validParticles.has(intent.particleStyle)
          ? intent.particleStyle
          : validParticles.has(parsed.particleStyle)
          ? parsed.particleStyle
          : THEMES[chosenTheme].isLight
          ? 'dots'
          : 'bokeh',
        language: lang,
        voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
        topicTitle: intent?.brandName || (typeof parsed.topicTitle === 'string' && parsed.topicTitle.trim() ? parsed.topicTitle.slice(0, 52) : extractCleanTopic(prompt)),
        scenes,
      };
    } catch (err: any) {
      console.warn(`[CodedVideo] LLM planning attempt ${attempt + 1} failed:`, err?.message);
    }
  }

  return buildFallbackCodedPlan(prompt, targetSec, lang, factCount);
}

export async function fetchAIPhotoBuffer(
  imagePrompt: string,
  width: number,
  height: number,
  seed: number
): Promise<{ buffer: Buffer; mime: string } | null> {
  const reqW = width >= height ? 1024 : 768;
  const reqH = height > width ? 1024 : width === height ? 768 : 576;
  const cleanPrompt = imagePrompt.replace(/\s+/g, ' ').trim();
  const fullPrompt = `${cleanPrompt}, high aesthetic composition, clean cinematic lighting`;

  // 1. Optional Stock APIs (Unsplash / Pexels / Freepik) if keys are configured
  const unsplashKey = (process.env.UNSPLASH_ACCESS_KEY || '').trim();
  if (unsplashKey) {
    try {
      const orientation = width > height ? 'landscape' : height > width ? 'portrait' : 'squarish';
      const uRes = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(cleanPrompt)}&per_page=3&orientation=${orientation}`,
        {
          headers: { Authorization: `Client-ID ${unsplashKey}` },
          signal: AbortSignal.timeout(6000),
        }
      );
      if (uRes.ok) {
        const uData = await uRes.json();
        const pick = uData?.results?.[seed % Math.max(1, uData?.results?.length || 1)]?.urls?.regular;
        if (pick) {
          const imgRes = await fetch(pick, { signal: AbortSignal.timeout(8000) });
          if (imgRes.ok) {
            const arrBuf = await imgRes.arrayBuffer();
            if (arrBuf.byteLength > 4000) {
              return { buffer: Buffer.from(arrBuf), mime: imgRes.headers.get('content-type') || 'image/jpeg' };
            }
          }
        }
      }
    } catch {}
  }

  const pexelsKey = (process.env.PEXELS_API_KEY || '').trim();
  if (pexelsKey) {
    try {
      const orientation = width > height ? 'landscape' : height > width ? 'portrait' : 'square';
      const pRes = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(cleanPrompt)}&per_page=3&orientation=${orientation}`,
        {
          headers: { Authorization: pexelsKey },
          signal: AbortSignal.timeout(6000),
        }
      );
      if (pRes.ok) {
        const pData = await pRes.json();
        const pick = pData?.photos?.[seed % Math.max(1, pData?.photos?.length || 1)]?.src?.large;
        if (pick) {
          const imgRes = await fetch(pick, { signal: AbortSignal.timeout(8000) });
          if (imgRes.ok) {
            const arrBuf = await imgRes.arrayBuffer();
            if (arrBuf.byteLength > 4000) {
              return { buffer: Buffer.from(arrBuf), mime: imgRes.headers.get('content-type') || 'image/jpeg' };
            }
          }
        }
      }
    } catch {}
  }

  const freepikKey = (process.env.FREEPIK_API_KEY || '').trim();
  if (freepikKey) {
    try {
      const fRes = await fetch(
        `https://api.freepik.com/v1/resources?term=${encodeURIComponent(cleanPrompt)}&limit=3`,
        {
          headers: { 'x-freepik-api-key': freepikKey },
          signal: AbortSignal.timeout(6000),
        }
      );
      if (fRes.ok) {
        const fData = await fRes.json();
        const pick = fData?.data?.[seed % Math.max(1, fData?.data?.length || 1)]?.image?.source?.url;
        if (pick) {
          const imgRes = await fetch(pick, { signal: AbortSignal.timeout(8000) });
          if (imgRes.ok) {
            const arrBuf = await imgRes.arrayBuffer();
            if (arrBuf.byteLength > 4000) {
              return { buffer: Buffer.from(arrBuf), mime: imgRes.headers.get('content-type') || 'image/jpeg' };
            }
          }
        }
      }
    } catch {}
  }

  // 2. Primary Fast AI Image: Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell)
  const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const cfToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (cfAccountId && cfToken) {
    try {
      const cfRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt: fullPrompt }),
          signal: AbortSignal.timeout(16000),
        }
      );
      if (cfRes.ok) {
        const cfData = await cfRes.json().catch(() => ({}));
        if (cfData?.result?.image) {
          const buf = Buffer.from(cfData.result.image, 'base64');
          if (buf.byteLength > 4000) {
            return { buffer: buf, mime: 'image/jpeg' };
          }
        }
      }
    } catch {}
  }

  // 3. Secondary AI Image: SiliconFlow FLUX.1-schnell
  const siliconflowKey = (LoadBalancer.selectKey('siliconflow')?.key || process.env.SILICONFLOW_API_KEY || '').trim();
  if (siliconflowKey) {
    try {
      const sfRes = await fetch('https://api.siliconflow.com/v1/images/generations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${siliconflowKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'black-forest-labs/FLUX.1-schnell',
          prompt: fullPrompt,
          image_size: `${reqW}x${reqH}`,
        }),
        signal: AbortSignal.timeout(16000),
      });
      if (sfRes.ok) {
        const sfData = await sfRes.json().catch(() => ({}));
        const sfUrl = sfData?.images?.[0]?.url || sfData?.data?.[0]?.url;
        if (sfUrl) {
          const imgRes = await fetch(sfUrl, { signal: AbortSignal.timeout(10000) });
          if (imgRes.ok) {
            const arrBuf = await imgRes.arrayBuffer();
            if (arrBuf.byteLength > 4000) {
              return { buffer: Buffer.from(arrBuf), mime: imgRes.headers.get('content-type') || 'image/jpeg' };
            }
          }
        }
      }
    } catch {}
  }

  // 4. Tertiary AI Image: Pollinations Gen API & Public CDN
  const polKey = (LoadBalancer.selectKey('pollinations')?.key || process.env.POLLINATIONS_API_KEY || '').trim();
  const encoded = encodeURIComponent(fullPrompt);
  const candidates: { url: string; headers: Record<string, string> }[] = [];
  if (polKey) {
    candidates.push({
      url: `https://gen.pollinations.ai/image/${encoded}?width=${reqW}&height=${reqH}&model=flux&seed=${seed}&nologo=true`,
      headers: { Authorization: `Bearer ${polKey}` },
    });
  }
  candidates.push({
    url: `https://image.pollinations.ai/prompt/${encoded}?width=${reqW}&height=${reqH}&model=turbo&seed=${seed}&nologo=true`,
    headers: {},
  });

  for (const c of candidates) {
    try {
      const res = await fetch(c.url, {
        headers: { 'User-Agent': 'Iportal-Animation/2.0', ...c.headers },
        signal: AbortSignal.timeout(14000),
      });
      if (!res.ok) continue;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('image')) continue;
      const arrBuf = await res.arrayBuffer();
      if (arrBuf.byteLength < 4000) continue;
      const mime = ct.split(';')[0].trim() || 'image/jpeg';
      return { buffer: Buffer.from(arrBuf), mime };
    } catch {}
  }
  return null;
}

export async function fetchAIPhotoDataUri(
  imagePrompt: string,
  width: number,
  height: number,
  seed: number
): Promise<string | null> {
  const res = await fetchAIPhotoBuffer(imagePrompt, width, height, seed);
  if (!res) return null;
  return `data:${res.mime};base64,${res.buffer.toString('base64')}`;
}

async function fetchSceneBackgroundImages(
  scenes: CodedScene[],
  width: number,
  height: number
): Promise<Map<number, Image>> {
  const result = new Map<number, Image>();

  const indices: number[] = [];
  for (let i = 0; i < scenes.length && indices.length < 5; i++) {
    if (scenes[i].imagePrompt) indices.push(i);
  }
  if (indices.length === 0) return result;

  await Promise.all(
    indices.map(async (idx) => {
      const photo = await fetchAIPhotoBuffer(scenes[idx].imagePrompt!, width, height, 1000 + idx * 91);
      if (!photo) return;
      try {
        const img = await loadImage(photo.buffer);
        result.set(idx, img);
      } catch {}
    })
  );

  return result;
}

function getMediaDurationSec(filePath: string): number {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    )
      .toString()
      .trim();
    const val = parseFloat(out);
    return isNaN(val) ? 0 : val;
  } catch {
    return 0;
  }
}

export interface AudioSceneTiming {
  title: string;
  narration?: string;
  durationSec: number;
}

/**
 * Generates synchronized per-scene voiceover (adjusting durationSec if spoken narration runs slightly longer),
 * mixes warm ambient pad + broadband noise cut-whoosh SFX (per hyperframes sound.md — NO synthetic chimes)
 * + final impact thump, and normalizes loudness to -15 LUFS social spec (per ffmpeg-skill).
 */
export async function synthesizeStudioAudioMix(params: {
  scenes: AudioSceneTiming[];
  language: 'uz' | 'ru' | 'en';
  voiceGender: 'female' | 'male';
  videoDir: string;
  jobId: string;
}): Promise<{ audioPath: string | null; hasAudio: boolean }> {
  const { scenes, language, voiceGender, videoDir, jobId } = params;
  const voiceKey =
    language === 'ru'
      ? 'ru'
      : language === 'en'
      ? 'en'
      : voiceGender === 'male'
      ? 'uz-male'
      : 'uz-female';

  const tempFiles: string[] = [];
  const paddedClips: string[] = [];

  try {
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const text = (scene.narration || scene.title || '').trim();
      const rawFile = runtimePath(videoDir, `${jobId}-tts-${i}.mp3`);
      const padFile = runtimePath(videoDir, `${jobId}-pad-${i}.m4a`);

      if (text) {
        try {
          const speech = await generateSpeech({ text, voice: voiceKey });
          writeRuntimeFile(rawFile, speech.audioBuffer);
          tempFiles.push(rawFile);

          const spokenDur = getMediaDurationSec(rawFile);
          if (spokenDur > scene.durationSec - 0.3) {
            scene.durationSec = Number(Math.min(13.0, spokenDur + 0.45).toFixed(2));
          }

          execFileSync(
            'ffmpeg',
            [
              '-y',
              '-i',
              rawFile,
              '-af',
              `apad=whole_dur=${scene.durationSec.toFixed(2)}`,
              '-t',
              scene.durationSec.toFixed(2),
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-ar',
              '44100',
              '-ac',
              '2',
              padFile,
            ],
            { stdio: 'ignore' }
          );
          tempFiles.push(padFile);
          paddedClips.push(padFile);
          continue;
        } catch (ttsErr: any) {
          console.warn(`[StudioAudio] Scene ${i} TTS failed, inserting silence:`, ttsErr?.message);
        }
      }

      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'anullsrc=r=44100:cl=stereo',
          '-t',
          scene.durationSec.toFixed(2),
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          padFile,
        ],
        { stdio: 'ignore' }
      );
      tempFiles.push(padFile);
      paddedClips.push(padFile);
    }

    const listPath = runtimePath(videoDir, `${jobId}-alist.txt`);
    writeRuntimeFile(listPath, paddedClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
    tempFiles.push(listPath);

    const speechTrack = runtimePath(videoDir, `${jobId}-speech.m4a`);
    execFileSync(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', speechTrack],
      { stdio: 'ignore' }
    );
    tempFiles.push(speechTrack);

    const totalDur = scenes.reduce((acc, s) => acc + s.durationSec, 0);
    const mixedTrack = runtimePath(videoDir, `${jobId}-final-audio.m4a`);

    // Broadband pink-noise whoosh at +33ms (1 frame after scene cut per HyperFrames sound.md)
    const cutOffsetsMs: number[] = [];
    let accSec = 0;
    for (let i = 0; i < scenes.length - 1; i++) {
      accSec += scenes[i].durationSec;
      const ms = Math.max(80, Math.round(accSec * 1000) + 33);
      cutOffsetsMs.push(ms);
    }

    const sfxInputs: string[] = [];
    const sfxChains: string[] = [];
    const sfxMixLabels: string[] = ['[bed]'];

    cutOffsetsMs.slice(0, 10).forEach((ms, idx) => {
      const inIdx = 4 + idx;
      const isLastImpact = idx === cutOffsetsMs.length - 1;
      if (isLastImpact) {
        // Warm sub-impact thump on finale lockup
        sfxInputs.push('-f', 'lavfi', '-i', 'sine=frequency=86:duration=0.22');
        sfxChains.push(
          `[${inIdx}:a]lowpass=f=220,afade=t=in:st=0:d=0.01,afade=t=out:st=0.03:d=0.19,volume=0.18,adelay=${ms}|${ms}[sfx${idx}]`
        );
      } else {
        // Airy pink-noise whoosh (bandpass 240Hz-1300Hz) — zero synthetic ding
        sfxInputs.push('-f', 'lavfi', '-i', `anoisesrc=color=pink:duration=0.26:seed=${idx + 7}`);
        sfxChains.push(
          `[${inIdx}:a]highpass=f=240,lowpass=f=1300,afade=t=in:st=0:d=0.07,afade=t=out:st=0.09:d=0.17,volume=0.11,adelay=${ms}|${ms}[sfx${idx}]`
        );
      }
      sfxMixLabels.push(`[sfx${idx}]`);
    });

    const filterComplex = [
      `[1:a][2:a][3:a]amix=inputs=3:duration=shortest,lowpass=f=340,volume=0.024,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, totalDur - 0.8).toFixed(2)}:d=0.8[bed]`,
      ...sfxChains,
      `${sfxMixLabels.join('')}amix=inputs=${sfxMixLabels.length}:duration=first:normalize=0[bg]`,
      `[0:a][bg]amix=inputs=2:duration=first:weights=1 0.55,loudnorm=I=-15:TP=-1.5:LRA=11[out]`,
    ].join(';');

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        speechTrack,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=110:duration=${totalDur.toFixed(2)}`,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=164.81:duration=${totalDur.toFixed(2)}`,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=220:duration=${totalDur.toFixed(2)}`,
        ...sfxInputs,
        '-filter_complex',
        filterComplex,
        '-map',
        '[out]',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-t',
        totalDur.toFixed(2),
        mixedTrack,
      ],
      { stdio: 'ignore' }
    );

    return { audioPath: mixedTrack, hasAudio: true };
  } catch (err: any) {
    console.warn('[StudioAudio] Audio pipeline failed cleanly, continuing muted:', err?.message);
    return { audioPath: null, hasAudio: false };
  } finally {
    for (const f of tempFiles) {
      removeRuntimeFile(f);
    }
  }
}

async function synthesizeCodedAudioTrack(
  plan: CodedVideoPlan,
  videoDir: string,
  jobId: string
): Promise<{ audioPath: string | null; hasAudio: boolean }> {
  return synthesizeStudioAudioMix({
    scenes: plan.scenes,
    language: plan.language,
    voiceGender: plan.voiceGender,
    videoDir,
    jobId,
  });
}

export async function resolveUserImageDataUri(
  imageUrl?: string,
  imageDataUrl?: string
): Promise<string | null> {
  try {
    if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
      return imageDataUrl;
    }
    if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
      const res = await fetch(imageUrl, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const ct = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
        const buf = Buffer.from(await res.arrayBuffer());
        return `data:${ct};base64,${buf.toString('base64')}`;
      }
    }
  } catch {}
  return null;
}

function drawCoverImageWithKenBurns(
  ctx: SKRSContext2D,
  img: Image,
  x: number,
  y: number,
  w: number,
  h: number,
  tGlobal: number,
  sceneProgress: number
): void {
  const zoom = 1.0 + 0.08 * sceneProgress;
  const imgAspect = img.width / Math.max(1, img.height);
  const boxAspect = w / Math.max(1, h);
  let drawW = w * zoom;
  let drawH = h * zoom;
  if (imgAspect > boxAspect) {
    drawH = h * zoom;
    drawW = drawH * imgAspect;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgAspect;
  }
  const panX = Math.sin(tGlobal * 0.45) * (drawW - w) * 0.14;
  const dx = x + (w - drawW) / 2 + panX;
  const dy = y + (h - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function drawBackground(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  tGlobal: number,
  sceneProgress: number,
  theme: ThemePalette,
  particles: CodedParticleStyle,
  usePhotoBackdrop: boolean,
  bgImage?: Image
): void {
  if (usePhotoBackdrop && bgImage) {
    drawCoverImageWithKenBurns(ctx, bgImage, 0, 0, w, h, tGlobal, sceneProgress);
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, theme.scrimTop);
    scrim.addColorStop(0.5, theme.scrimMid);
    scrim.addColorStop(1, theme.scrimBottom);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w * 0.85, h);
    grad.addColorStop(0, theme.bg1);
    grad.addColorStop(0.5, theme.bg2);
    grad.addColorStop(1, theme.bg3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Soft ambient glowing accents
  const orb1x = w * (0.22 + 0.14 * Math.sin(tGlobal * 0.35));
  const orb1y = h * (0.25 + 0.12 * Math.cos(tGlobal * 0.28));
  const r1 = Math.max(w, h) * 0.44;
  const g1 = ctx.createRadialGradient(orb1x, orb1y, 0, orb1x, orb1y, r1);
  g1.addColorStop(0, `${theme.primary}${theme.isLight ? '22' : '30'}`);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const orb2x = w * (0.80 + 0.10 * Math.cos(tGlobal * 0.3));
  const orb2y = h * (0.76 + 0.10 * Math.sin(tGlobal * 0.24));
  const r2 = Math.max(w, h) * 0.40;
  const g2 = ctx.createRadialGradient(orb2x, orb2y, 0, orb2x, orb2y, r2);
  g2.addColorStop(0, `${theme.secondary}${theme.isLight ? '1c' : '26'}`);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Precision studio geometric backdrop rings (adds tactile motion depth across all scenes)
  if (!usePhotoBackdrop || !bgImage) {
    ctx.save();
    ctx.translate(w / 2, h * 0.48);
    ctx.rotate(tGlobal * 0.08);
    ctx.strokeStyle = theme.isLight ? 'rgba(15,23,42,0.055)' : 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([12, 18]);
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(-tGlobal * 0.15);
    ctx.strokeStyle = `${theme.primary}${theme.isLight ? '14' : '1a'}`;
    ctx.setLineDash([6, 26]);
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (particles === 'none') return;

  ctx.save();
  if (particles === 'floor3d') {
    ctx.restore();
    drawPerspectiveFloor3D(ctx, w, h, tGlobal, theme.primary, theme.isLight ? 0.16 : 0.28);
    return;
  }

  if (particles === 'grid') {
    const step = Math.round(Math.min(w, h) * 0.065);
    const offset = (tGlobal * 18) % step;
    ctx.strokeStyle = theme.isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let x = -step + offset; x < w + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = -step + offset; y < h + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (particles === 'dots') {
    const step = Math.round(Math.min(w, h) * 0.055);
    ctx.fillStyle = theme.isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.09)';
    for (let x = step / 2; x < w; x += step) {
      for (let y = step / 2; y < h; y += step) {
        const wave = Math.sin(x * 0.015 + y * 0.015 + tGlobal * 1.5);
        ctx.beginPath();
        ctx.arc(x, y, 1.5 + wave * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (particles === 'waves') {
    ctx.lineWidth = 2;
    for (let layer = 0; layer < 4; layer++) {
      ctx.strokeStyle = `${theme.primary}${layer % 2 === 0 ? '26' : '16'}`;
      ctx.beginPath();
      const baseY = h * (0.62 + layer * 0.075);
      for (let x = 0; x <= w; x += 24) {
        const y = baseY + Math.sin(x * 0.007 + tGlobal * (1.1 + layer * 0.2) + layer) * (18 + layer * 6);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    const count = 26;
    for (let i = 0; i < count; i++) {
      const seed1 = ((i * 73 + 19) % 100) / 100;
      const seed2 = ((i * 41 + 7) % 100) / 100;
      const speed = 15 + (i % 5) * 6;
      const px = ((seed1 * w + tGlobal * speed * 0.4) % (w + 40)) - 20;
      const py = ((seed2 * h - tGlobal * speed + h * 10) % (h + 40)) - 20;
      const rad = particles === 'bokeh' ? 4 + (i % 5) * 3 : 1.5 + (i % 3);
      const alpha = particles === 'bokeh' ? 0.11 : 0.35 + 0.25 * Math.sin(tGlobal * 2 + i);
      ctx.fillStyle = i % 2 === 0 ? theme.primary : theme.accent;
      ctx.globalAlpha = clamp01(alpha);
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFloatingEmojis(
  ctx: SKRSContext2D,
  emojis: string[] | undefined,
  w: number,
  h: number,
  tGlobal: number,
  sceneProgress: number,
  scale: number
): void {
  if (!emojis || emojis.length === 0) return;
  const anchors = [
    { x: 0.14, y: 0.16 },
    { x: 0.86, y: 0.19 },
    { x: 0.15, y: 0.72 },
    { x: 0.85, y: 0.70 },
  ];
  const enterP = easeOutBack(clamp01(sceneProgress / 0.16));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < Math.min(4, emojis.length); i++) {
    const a = anchors[i];
    const floatY = Math.sin(tGlobal * 2.4 + i * 1.7) * 9 * scale;
    const pulse = 0.92 + 0.1 * Math.sin(tGlobal * 3.0 + i);
    const rot = Math.sin(tGlobal * 1.8 + i) * 0.1;
    ctx.save();
    ctx.translate(w * a.x, h * a.y + floatY);
    ctx.rotate(rot);
    ctx.scale(enterP * pulse, enterP * pulse);
    ctx.globalAlpha = 0.52;
    ctx.font = emojiFont(34 * scale);
    ctx.fillText(emojis[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawBadgePill(
  ctx: SKRSContext2D,
  label: string,
  cx: number,
  y: number,
  p: number,
  theme: ThemePalette,
  scale: number,
  alignLeft = false
): number {
  const animIn = easeOutCubic(clamp01(p / 0.10));
  ctx.save();
  ctx.globalAlpha = animIn;
  ctx.font = font('bold', 13 * scale);
  const txt = label.toUpperCase();
  const bw = ctx.measureText(txt).width + 28 * scale;
  const bh = 28 * scale;
  const bx = alignLeft ? cx : cx - bw / 2;
  const by = y - (1 - animIn) * 8 * scale;

  ctx.fillStyle = `${theme.primary}22`;
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 1.5 * scale;
  roundRectPath(ctx, bx, by, bw, bh, bh / 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = theme.isLight ? theme.primary : theme.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, bx + bw / 2, by + bh / 2);
  ctx.restore();
  return bh + 14 * scale;
}

function drawHeroEmojiBadge(
  ctx: SKRSContext2D,
  emoji: string,
  cx: number,
  cy: number,
  p: number,
  tGlobal: number,
  scale: number,
  theme: ThemePalette
): void {
  const pop = easeOutBack(clamp01(p / 0.12));
  const floatY = Math.sin(tGlobal * 3.0) * 5 * scale;
  const badgeR = 42 * scale;
  ctx.save();
  ctx.translate(cx, cy + floatY);
  ctx.scale(pop, pop);

  ctx.fillStyle = theme.cardBg;
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 2.2 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, badgeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.font = emojiFont(44 * scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 0, 3 * scale);
  ctx.restore();
}

/**
 * Draws precision L-bracket corner reticles & live subtle telemetry pulse so scenes feel continuously alive.
 */
function drawHudCornerTicks(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  tGlobal: number,
  scale: number,
  theme: ThemePalette
): void {
  const m = 18 * scale;
  const len = 14 * scale;
  const pulse = 0.14 + 0.10 * Math.sin(tGlobal * 2.6);
  ctx.save();
  ctx.strokeStyle = theme.isLight ? 'rgba(15, 23, 42, 0.16)' : theme.primary;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 1.6 * scale;
  // Bottom-left & bottom-right corners (top corners host audio bars + watermark)
  ctx.beginPath();
  ctx.moveTo(m, h - m - len);
  ctx.lineTo(m, h - m);
  ctx.lineTo(m + len, h - m);
  ctx.moveTo(w - m - len, h - m);
  ctx.lineTo(w - m, h - m);
  ctx.lineTo(w - m, h - m - len);
  ctx.stroke();

  // Subtle ambient scanning highlight dot along left margin
  const scanY = h * 0.25 + ((tGlobal * 38) % (h * 0.5));
  ctx.fillStyle = theme.secondary;
  ctx.globalAlpha = 0.28 + 0.18 * Math.sin(tGlobal * 4);
  ctx.beginPath();
  ctx.arc(m + 2 * scale, scanY, 2.2 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Sweeps a subtle diagonal specular sheen across glass cards so static cards have continuous motion.
 */
function drawCardSheen(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  tGlobal: number,
  theme: ThemePalette
): void {
  if (w <= 0 || h <= 0) return;
  const sweep = ((tGlobal * 0.35) % 2.4) - 0.6;
  const sx = x + sweep * w;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  const g = ctx.createLinearGradient(sx - w * 0.25, y, sx + w * 0.25, y + h);
  const peak = theme.isLight ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.09)';
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, peak);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/**
 * Renders animated frosted micro-chips (e.g. "94°C", "100% ARABICA") around hero showcases.
 */
function drawFloatingChips(
  ctx: SKRSContext2D,
  chips: string[] | undefined,
  centerX: number,
  y: number,
  maxW: number,
  p: number,
  tGlobal: number,
  scale: number,
  theme: ThemePalette
): number {
  if (!chips || chips.length === 0) return 0;
  const items = chips.slice(0, 3);
  ctx.save();
  ctx.font = font('bold', 13 * scale);
  const gap = 10 * scale;
  const ph = 30 * scale;
  const widths = items.map((c) => ctx.measureText(c).width + 32 * scale);
  const totalW = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let cx = Math.max(centerX - maxW / 2, centerX - totalW / 2);

  items.forEach((txt, idx) => {
    const wPill = widths[idx];
    if (cx + wPill > centerX + maxW / 2 + 8 * scale) return;
    const cp = easeOutBack(clamp01((p - 0.12 - idx * 0.06) / 0.16));
    const bob = Math.sin(tGlobal * 2.4 + idx * 1.3) * 3.5 * scale;
    ctx.save();
    ctx.globalAlpha = clamp01(cp);
    ctx.translate(0, bob + (1 - clamp01(cp)) * 10 * scale);
    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = idx % 2 === 0 ? theme.primary : theme.secondary;
    ctx.lineWidth = 1.6 * scale;
    roundRectPath(ctx, cx, y, wPill, ph, ph / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = idx % 2 === 0 ? theme.primary : theme.secondary;
    ctx.beginPath();
    ctx.arc(cx + 13 * scale, y + ph / 2, 3.6 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx + 22 * scale, y + ph / 2);
    ctx.restore();
    cx += wPill + gap;
  });
  ctx.restore();
  return ph + 14 * scale;
}

/**
 * Draws a luminous animated circular progress & stat callout ring for data/metric-driven scenes.
 */
function drawKineticStatRing(
  ctx: SKRSContext2D,
  statValue: string,
  cx: number,
  cy: number,
  radius: number,
  p: number,
  tGlobal: number,
  scale: number,
  theme: ThemePalette
): void {
  const prog = easeOutCubic(clamp01((p - 0.03) / 0.35));
  ctx.save();
  // Ambient glow behind ring
  const glow = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius * 1.45);
  glow.addColorStop(0, `${theme.primary}44`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Outer track + animated progress arc
  ctx.strokeStyle = theme.isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 10 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  const arcGrad = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
  arcGrad.addColorStop(0, theme.primary);
  arcGrad.addColorStop(1, theme.secondary);
  ctx.strokeStyle = arcGrad;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.78 * prog);
  ctx.stroke();

  // Rotating orbital indicator dot
  const orbAng = tGlobal * 1.5;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(cx + Math.cos(orbAng) * (radius + 14 * scale), cy + Math.sin(orbAng) * (radius + 14 * scale), 4.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  let fs = Math.round(radius * 0.52);
  ctx.font = font('bold', fs);
  while (fs > 14 * scale && ctx.measureText(statValue).width > radius * 1.48) {
    fs = Math.round(fs * 0.86);
    ctx.font = font('bold', fs);
  }
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(statValue, cx, cy);
  ctx.restore();
}

/**
 * Shared kinetic typography renderer supporting word_pop, split_slide, type_reveal, and mega_callout.
 * Returns total vertical height consumed.
 */
function drawKineticTitle(params: {
  ctx: SKRSContext2D;
  title: string;
  x: number;
  y: number;
  maxW: number;
  fontSize: number;
  lineHeightMul: number;
  align: 'left' | 'center';
  p: number;
  tGlobal: number;
  scale: number;
  theme: ThemePalette;
  anim?: CodedTextAnim;
  highlightWord?: string;
  maxLines?: number;
  baseColor?: string;
}): number {
  const {
    ctx,
    title,
    x,
    y,
    maxW,
    fontSize,
    lineHeightMul,
    align,
    p,
    tGlobal,
    scale,
    theme,
    anim = 'word_pop',
    highlightWord,
    maxLines = 3,
    baseColor,
  } = params;

  ctx.save();
  ctx.font = font('bold', fontSize);
  const lines = wrapText(ctx, title, maxW, maxLines);
  const lineH = fontSize * lineHeightMul;
  const textColor = baseColor || theme.text;
  const hlLower = (highlightWord || '').trim().toLowerCase();

  if (anim === 'type_reveal') {
    const lineLengths = lines.map((l) => l.length);
    const totalChars = Math.max(1, lineLengths.reduce((a, b) => a + b, 0));
    const revealRatio = clamp01(p / 0.36);
    const shownChars = Math.max(1, Math.round(revealRatio * totalChars));
    let remaining = shownChars;

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    let cursorLineIdx = -1;
    let cursorXPos = 0;

    lines.forEach((line, li) => {
      if (remaining <= 0) return;
      const take = Math.min(line.length, remaining);
      const slice = line.slice(0, take);
      const fullW = ctx.measureText(line).width;
      const startX = align === 'center' ? x - fullW / 2 : x;
      const ly = y + li * lineH;
      const isHighlighted = hlLower && line.toLowerCase().includes(hlLower);
      ctx.fillStyle = isHighlighted ? theme.primary : textColor;
      ctx.fillText(slice, startX, ly);

      if (take < line.length || remaining - take <= 0) {
        cursorLineIdx = li;
        cursorXPos = startX + ctx.measureText(slice).width + 3 * scale;
      }
      remaining -= take;
    });

    if (shownChars < totalChars && cursorLineIdx >= 0) {
      const ly = y + cursorLineIdx * lineH;
      const blink = Math.sin(tGlobal * 14) > -0.2 ? 1 : 0.25;
      ctx.save();
      ctx.globalAlpha = blink;
      ctx.fillStyle = theme.secondary;
      ctx.fillRect(cursorXPos, ly + fontSize * 0.08, 3.2 * scale, fontSize * 0.86);
      ctx.restore();
    }
    ctx.restore();
    return lines.length * lineH;
  }

  if (anim === 'mega_callout') {
    const enter = easeOutBack(clamp01((p - 0.01) / 0.18));
    const scalePop = 1.07 - 0.07 * clamp01(enter);
    ctx.globalAlpha = clamp01(enter * 1.3);
    ctx.textBaseline = 'top';
    ctx.textAlign = align;
    const midY = y + (lines.length * lineH) / 2;
    ctx.translate(x, midY);
    ctx.scale(scalePop, scalePop);
    ctx.translate(-x, -midY);

    lines.forEach((line, li) => {
      const ly = y + li * lineH;
      const isHighlighted = hlLower && line.toLowerCase().includes(hlLower);
      if (isHighlighted && align === 'center') {
        const lw = ctx.measureText(line).width + 24 * scale;
        ctx.fillStyle = theme.primary;
        roundRectPath(ctx, x - lw / 2, ly - 3 * scale, lw, fontSize * 1.15, 10 * scale);
        ctx.fill();
        ctx.fillStyle = theme.pillText;
      } else {
        ctx.fillStyle = isHighlighted ? theme.primary : textColor;
      }
      ctx.fillText(line, x, ly);
    });

    // Subtle continuously breathing accent underline below the final line
    const barW = Math.min(maxW * 0.55, Math.max(80 * scale, ctx.measureText(lines[lines.length - 1] || '').width * 0.6)) * easeOutCubic(clamp01(p / 0.22));
    const bx = align === 'center' ? x - barW / 2 : x;
    const uy = y + lines.length * lineH + 2 * scale;
    const sweepPos = 0.5 + 0.45 * Math.sin(tGlobal * 2.4);
    const g = ctx.createLinearGradient(bx, uy, bx + Math.max(1, barW), uy);
    g.addColorStop(0, theme.primary);
    g.addColorStop(sweepPos, theme.secondary);
    g.addColorStop(1, theme.primary);
    ctx.fillStyle = g;
    roundRectPath(ctx, bx, uy, barW, 4 * scale, 2 * scale);
    ctx.fill();

    ctx.restore();
    return lines.length * lineH + 8 * scale;
  }

  if (anim === 'split_slide') {
    ctx.textBaseline = 'top';
    ctx.textAlign = align;
    lines.forEach((line, li) => {
      const lp = easeOutCubic(clamp01((p - li * 0.05) / 0.16));
      const dir = li % 2 === 0 ? -1 : 1;
      const offsetX = (1 - lp) * dir * 28 * scale;
      ctx.globalAlpha = lp;
      const ly = y + li * lineH;
      const isHighlighted = hlLower && line.toLowerCase().includes(hlLower);
      ctx.fillStyle = isHighlighted ? theme.primary : textColor;
      ctx.fillText(line, x + offsetX, ly);
    });
    ctx.restore();
    return lines.length * lineH;
  }

  // Default: 'word_pop' — crisp sequential word entrance with spring bounce
  const totalWords = Math.max(1, lines.join(' ').split(/\s+/).filter(Boolean).length);
  let globalWordIdx = 0;
  ctx.textBaseline = 'top';

  lines.forEach((line, li) => {
    const words = line.split(/\s+/).filter(Boolean);
    const lineW = ctx.measureText(line).width;
    let cursorX = align === 'center' ? x - lineW / 2 : x;
    const ly = y + li * lineH;
    const spaceW = ctx.measureText(' ').width;

    words.forEach((word) => {
      const wDelay = (globalWordIdx / Math.max(3, totalWords)) * 0.18;
      const wp = easeOutBack(clamp01((p - wDelay) / 0.12));
      const ww = ctx.measureText(word).width;
      const isHlWord = hlLower && word.toLowerCase().includes(hlLower);

      ctx.save();
      ctx.globalAlpha = clamp01(wp * 1.4);
      const liftY = (1 - clamp01(wp)) * 12 * scale;
      const s = 0.86 + 0.14 * clamp01(wp);
      const cx = cursorX + ww / 2;
      const cy = ly + fontSize * 0.5 + liftY;
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      ctx.translate(-cx, -cy);

      ctx.textAlign = 'left';
      ctx.fillStyle = isHlWord ? theme.primary : textColor;
      ctx.fillText(word, cursorX, ly + liftY);
      ctx.restore();

      cursorX += ww + spaceW;
      globalWordIdx++;
    });
  });

  ctx.restore();
  return lines.length * lineH;
}

function drawBrandLogoMedallion(
  ctx: SKRSContext2D,
  logoImg: Image,
  cx: number,
  cy: number,
  boxSize: number,
  scale: number,
  theme: ThemePalette,
  p: number,
  tGlobal: number
): void {
  const enter = easeOutBack(clamp01((p - 0.02) / 0.22));
  const bob = Math.sin(tGlobal * 2.1) * 4 * scale;
  const s = 0.85 + 0.15 * clamp01(enter);

  ctx.save();
  ctx.globalAlpha = clamp01(enter * 1.2);
  ctx.translate(cx, cy + bob);
  ctx.scale(s, s);

  // Soft radial glow halo behind logo badge
  const glow = ctx.createRadialGradient(0, 0, boxSize * 0.2, 0, 0, boxSize * 0.85);
  glow.addColorStop(0, `${theme.primary}55`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, boxSize * 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Crisp frosted/cream emblem plate so both transparent and white logos gleam
  const r = 28 * scale;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 24 * scale;
  ctx.shadowOffsetY = 10 * scale;
  ctx.fillStyle = '#fffdf8';
  roundRectPath(ctx, -boxSize / 2, -boxSize / 2, boxSize, boxSize, r);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 2.6 * scale;
  roundRectPath(ctx, -boxSize / 2, -boxSize / 2, boxSize, boxSize, r);
  ctx.stroke();

  const iw = Math.max(1, logoImg.width || 1);
  const ih = Math.max(1, logoImg.height || 1);
  const padRatio = 0.82;
  const ratio = Math.min((boxSize * padRatio) / iw, (boxSize * padRatio) / ih);
  const dw = iw * ratio;
  const dh = ih * ratio;
  ctx.drawImage(logoImg, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function drawCornerLogoStamp(
  ctx: SKRSContext2D,
  logoImg: Image,
  rx: number,
  ty: number,
  size: number,
  scale: number,
  theme: ThemePalette
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12 * scale;
  ctx.fillStyle = '#fffdf8';
  roundRectPath(ctx, rx - size, ty, size, size, 16 * scale);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 1.8 * scale;
  roundRectPath(ctx, rx - size, ty, size, size, 16 * scale);
  ctx.stroke();

  const iw = Math.max(1, logoImg.width || 1);
  const ih = Math.max(1, logoImg.height || 1);
  const ratio = Math.min((size * 0.80) / iw, (size * 0.80) / ih);
  const dw = iw * ratio;
  const dh = ih * ratio;
  ctx.drawImage(logoImg, rx - size / 2 - dw / 2, ty + size / 2 - dh / 2, dw, dh);
  ctx.restore();
}

function drawSceneContent(
  ctx: SKRSContext2D,
  scene: CodedScene,
  w: number,
  h: number,
  p: number,
  tGlobal: number,
  theme: ThemePalette,
  bgImage?: Image,
  stepIndex = 0,
  totalSteps = 6,
  topicTitle = 'STUDIO',
  userLogo?: Image
): void {
  // High-Craft Architectural Motion Engine scenes (Studio Blueprint, Vector Construct, Arch Reveal, Device Showcase)
  if (
    scene.type === 'blueprint_draft' ||
    scene.type === 'vector_construct' ||
    scene.type === 'arch_reveal' ||
    scene.type === 'device_showcase'
  ) {
    const studioPayload = {
      brandName: scene.brandName || topicTitle || 'STUDIO',
      badge: scene.badge,
      title: scene.title,
      subtitle: scene.subtitle,
      highlight: scene.highlight,
      statValue: scene.statValue,
      stepIndex,
      totalSteps,
      markKind: scene.markKind,
      userLogo,
      stageMode:
        scene.stageMode ||
        (scene.type === 'blueprint_draft'
          ? 'guides'
          : scene.type === 'vector_construct'
          ? 'pen'
          : scene.type === 'arch_reveal'
          ? 'reveal'
          : undefined),
      p,
      tGlobal,
      w,
      h,
      palette: theme,
      fontFn: font,
    };
    if (scene.type === 'device_showcase') {
      renderStudioDeviceShowcase(ctx, studioPayload);
    } else if (scene.type === 'arch_reveal') {
      renderStudioArchReveal(ctx, studioPayload);
    } else {
      renderStudioDraftOrConstruct(ctx, studioPayload);
    }
    return;
  }

  const isPortrait = h > w;
  const scale = Math.min(w, h) / 720;
  const padX = Math.round(w * 0.075);
  const maxW = w - padX * 2;

  drawFloatingEmojis(
    ctx,
    // In scene_3d and split_showcase with 3D object, emojis orbit inside the 3D depth buffer instead!
    scene.type === 'scene_3d' || (scene.type === 'split_showcase' && scene.object3d)
      ? undefined
      : scene.floatingEmojis,
    w,
    h,
    tGlobal,
    p,
    scale
  );

  // 0. SCENE_3D — Dedicated Three.js 3D Object Stage + Z-Sorted Orbiting Emojis + Perspective Grid!
  if (scene.type === 'scene_3d') {
    const objKind: Object3DKind = scene.object3d || 'torus_knot';
    const orbitEmojis =
      scene.floatingEmojis && scene.floatingEmojis.length > 0
        ? scene.floatingEmojis
        : scene.emoji
        ? [scene.emoji, '✨', '🚀', '⚡']
        : [];

    drawPerspectiveFloor3D(ctx, w, h, tGlobal, theme.primary, theme.isLight ? 0.14 : 0.25);

    const objCenterX = isPortrait ? w / 2 : w * 0.68;
    const objCenterY = isPortrait ? h * 0.34 : h * 0.48;
    const objSize = Math.min(w, h) * (isPortrait ? 0.54 : 0.54);

    render3DSceneObject(ctx, {
      objectKind: objKind,
      centerX: objCenterX,
      centerY: objCenterY,
      size: objSize,
      timeSec: tGlobal,
      progress: p,
      palette: {
        primary: theme.primary,
        secondary: theme.secondary,
        accent: theme.accent,
        text: theme.text,
        isLight: theme.isLight,
      },
      orbitEmojis,
      emojiFontStack: `"${emojiFamily}", "Apple Color Emoji", "${sansFamily}", sans-serif`,
    });

    const isLeft = !isPortrait;
    const tx = isLeft ? padX : w / 2;
    const textMaxW = isLeft ? w * 0.44 : maxW;
    let curY = isPortrait ? h * 0.57 : h * 0.24;

    if (scene.badge) {
      curY += drawBadgePill(ctx, scene.badge, tx, curY, p, theme, scale, isLeft);
    }

    const titleSize = Math.round((isPortrait ? 38 : 40) * scale);
    ctx.save();
    curY += drawKineticTitle({
      ctx,
      title: scene.title,
      x: tx,
      y: curY,
      maxW: textMaxW,
      fontSize: titleSize,
      lineHeightMul: 1.18,
      align: isLeft ? 'left' : 'center',
      p,
      tGlobal,
      scale,
      theme,
      anim: scene.textAnim || 'word_pop',
      highlightWord: scene.highlight,
    });
    curY += 12 * scale;

    if (scene.highlight) {
      ctx.font = font('bold', 16 * scale);
      const pw = Math.min(textMaxW, ctx.measureText(scene.highlight).width + 30 * scale);
      const ph = 34 * scale;
      const px = isLeft ? tx : w / 2 - pw / 2;
      ctx.fillStyle = theme.primary;
      roundRectPath(ctx, px, curY, pw, ph, ph / 2);
      ctx.fill();
      ctx.fillStyle = theme.pillText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.highlight, px + pw / 2, curY + ph / 2);
      curY += ph + 14 * scale;
    }

    if (scene.subtitle) {
      const sp = easeOutCubic(clamp01((p - 0.06) / 0.14));
      ctx.globalAlpha = sp;
      const subSize = Math.round(19 * scale);
      ctx.font = font('normal', subSize);
      ctx.fillStyle = theme.mutedText;
      ctx.textAlign = isLeft ? 'left' : 'center';
      ctx.textBaseline = 'top';
      const sLines = wrapText(ctx, scene.subtitle, textMaxW, 3);
      sLines.forEach((l, i) => ctx.fillText(l, tx, curY + i * subSize * 1.35));
      curY += sLines.length * subSize * 1.35 + 14 * scale;
    }
    drawFloatingChips(ctx, scene.chips, isLeft ? tx + textMaxW / 2 : w / 2, curY, textMaxW, p, tGlobal, scale, theme);
    ctx.restore();
    return;
  }

  // 1. CINEMA_COVER — Editorial magazine / film cover with asymmetric alignment & giant watermark
  if (scene.type === 'cinema_cover') {
    if (scene.object3d) {
      render3DSceneObject(ctx, {
        objectKind: scene.object3d,
        centerX: isPortrait ? w * 0.5 : w * 0.75,
        centerY: isPortrait ? h * 0.24 : h * 0.42,
        size: Math.min(w, h) * 0.34,
        timeSec: tGlobal,
        progress: p,
        palette: {
          primary: theme.primary,
          secondary: theme.secondary,
          accent: theme.accent,
          text: theme.text,
          isLight: theme.isLight,
        },
        orbitEmojis: scene.floatingEmojis || [],
        emojiFontStack: `"${emojiFamily}", "Apple Color Emoji", "${sansFamily}", sans-serif`,
        alpha: 0.85,
      });
    }
    if (scene.bgWord) {
      ctx.save();
      ctx.font = font('bold', (isPortrait ? 130 : 180) * scale);
      ctx.fillStyle = theme.isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.05)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const shiftX = (p - 0.5) * 40 * scale;
      ctx.fillText(scene.bgWord.toUpperCase(), w / 2 + shiftX, h * 0.45);
      ctx.restore();
    }

    const align = scene.align || 'bottom-left';
    const isLeft = align === 'left' || align === 'bottom-left';
    const cx = isLeft ? padX : w / 2;
    let curY = align === 'bottom-left' ? h * (isPortrait ? 0.50 : 0.44) : h * 0.28;

    // When user uploaded their own brand logo/image, showcase it cleanly as a hero medallion!
    if (userLogo && !scene.object3d) {
      const mSize = Math.min(maxW, h) * (isPortrait ? 0.28 : 0.24);
      const mcY = isPortrait ? h * 0.24 : h * 0.28;
      drawBrandLogoMedallion(ctx, userLogo, cx === padX ? cx + mSize / 2 : cx, mcY, mSize, scale, theme, p, tGlobal);
      curY = Math.max(curY, mcY + mSize / 2 + 28 * scale);
    } else if (theme.isLight && bgImage && isPortrait) {
      const fW = maxW;
      const fH = h * 0.28;
      const fY = h * 0.10;
      ctx.save();
      roundRectPath(ctx, padX, fY, fW, fH, 22 * scale);
      ctx.save();
      ctx.clip();
      if (bgImage) {
        drawCoverImageWithKenBurns(ctx, bgImage, padX, fY, fW, fH, tGlobal, p);
      }
      ctx.restore();
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, padX, fY, fW, fH, 22 * scale);
      ctx.stroke();
      ctx.restore();
      curY = Math.max(curY, fY + fH + 30 * scale);
    }

    if (scene.emoji && align === 'center') {
      drawHeroEmojiBadge(ctx, scene.emoji, w / 2, curY - 40 * scale, p, tGlobal, scale, theme);
      curY += 26 * scale;
    }

    if (scene.badge) {
      curY += drawBadgePill(ctx, scene.badge, cx, curY, p, theme, scale, isLeft);
    }

    const titleSize = Math.round((isPortrait ? 44 : 48) * scale);
    ctx.save();
    curY += drawKineticTitle({
      ctx,
      title: scene.title,
      x: cx,
      y: curY,
      maxW,
      fontSize: titleSize,
      lineHeightMul: 1.18,
      align: isLeft ? 'left' : 'center',
      p,
      tGlobal,
      scale,
      theme,
      anim: scene.textAnim || 'mega_callout',
      highlightWord: scene.highlight,
    });
    curY += 10 * scale;

    const barW = Math.min(180 * scale, maxW * 0.45) * easeOutQuart(clamp01((p - 0.04) / 0.14));
    const bx = isLeft ? cx : w / 2 - barW / 2;
    const grad = ctx.createLinearGradient(bx, curY, bx + Math.max(1, barW), curY);
    grad.addColorStop(0, theme.primary);
    grad.addColorStop(1, theme.secondary);
    ctx.fillStyle = grad;
    roundRectPath(ctx, bx, curY, Math.max(2, barW), 5 * scale, 2.5 * scale);
    ctx.fill();
    curY += 18 * scale;

    if (scene.subtitle) {
      const sp = easeOutCubic(clamp01((p - 0.06) / 0.14));
      ctx.globalAlpha = sp;
      const subSize = Math.round(21 * scale);
      ctx.font = font('normal', subSize);
      ctx.fillStyle = theme.mutedText;
      ctx.textAlign = isLeft ? 'left' : 'center';
      ctx.textBaseline = 'top';
      const subLines = wrapText(ctx, scene.subtitle, maxW * 0.94, 3);
      subLines.forEach((l, i) => ctx.fillText(l, cx, curY + i * subSize * 1.36));
      curY += subLines.length * subSize * 1.36 + 18 * scale;
    }
    drawFloatingChips(ctx, scene.chips, isLeft ? cx + maxW * 0.45 : w / 2, curY, maxW, p, tGlobal, scale, theme);
    ctx.restore();
    return;
  }

  // 2. SPLIT_SHOWCASE — Unobstructed framed AI photo on Top (9:16) or Left (16:9) + sleek editorial card
  if (scene.type === 'split_showcase') {
    const enterP = easeOutCubic(clamp01(p / 0.14));
    let imgX = padX;
    let imgY = h * 0.08;
    let imgW = maxW;
    let imgH = h * 0.36;
    let txtX = padX;
    let txtY = imgY + imgH + 22 * scale;
    let txtW = maxW;

    if (!isPortrait) {
      imgW = maxW * 0.46;
      imgH = h * 0.64;
      imgY = h * 0.14;
      txtX = padX + imgW + 28 * scale;
      txtW = maxW - imgW - 28 * scale;
      txtY = h * 0.16;
    }

    ctx.save();
    ctx.globalAlpha = enterP;
    roundRectPath(ctx, imgX, imgY, imgW, imgH, 22 * scale);
    ctx.save();
    ctx.clip();
    if (scene.object3d) {
      const stageGrad = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
      stageGrad.addColorStop(0, theme.bg1);
      stageGrad.addColorStop(1, theme.bg3);
      ctx.fillStyle = stageGrad;
      ctx.fillRect(imgX, imgY, imgW, imgH);
      render3DSceneObject(ctx, {
        objectKind: scene.object3d,
        centerX: imgX + imgW / 2,
        centerY: imgY + imgH / 2,
        size: Math.min(imgW, imgH) * 0.62,
        timeSec: tGlobal,
        progress: p,
        palette: {
          primary: theme.primary,
          secondary: theme.secondary,
          accent: theme.accent,
          text: theme.text,
          isLight: theme.isLight,
        },
        orbitEmojis: scene.floatingEmojis || (scene.emoji ? [scene.emoji, '✨'] : []),
        emojiFontStack: `"${emojiFamily}", "Apple Color Emoji", "${sansFamily}", sans-serif`,
      });
    } else if (bgImage) {
      drawCoverImageWithKenBurns(ctx, bgImage, imgX, imgY, imgW, imgH, tGlobal, p);
      if (userLogo) {
        drawCornerLogoStamp(ctx, userLogo, imgX + imgW - 14 * scale, imgY + 14 * scale, 64 * scale, scale, theme);
      }
    } else if (userLogo) {
      drawBrandLogoMedallion(ctx, userLogo, imgX + imgW / 2, imgY + imgH / 2, Math.min(imgW, imgH) * 0.72, scale, theme, p, tGlobal);
    } else {
      const g = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
      g.addColorStop(0, theme.primary);
      g.addColorStop(1, theme.secondary);
      ctx.fillStyle = g;
      ctx.fillRect(imgX, imgY, imgW, imgH);
      if (scene.emoji) {
        ctx.font = emojiFont(84 * scale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(scene.emoji, imgX + imgW / 2, imgY + imgH / 2);
      }
    }
    ctx.restore();

    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2 * scale;
    roundRectPath(ctx, imgX, imgY, imgW, imgH, 22 * scale);
    ctx.stroke();

    // Right / Bottom Content
    let curY = txtY;
    if (scene.badge) {
      curY += drawBadgePill(ctx, scene.badge, txtX, curY, p, theme, scale, true);
    }

    const titleSize = Math.round((isPortrait ? 32 : 34) * scale);
    curY += drawKineticTitle({
      ctx,
      title: scene.title,
      x: txtX,
      y: curY,
      maxW: txtW,
      fontSize: titleSize,
      lineHeightMul: 1.2,
      align: 'left',
      p,
      tGlobal,
      scale,
      theme,
      anim: scene.textAnim || 'split_slide',
      highlightWord: scene.highlight,
    });
    curY += 12 * scale;

    if (scene.highlight) {
      ctx.font = font('bold', 15 * scale);
      const pw = Math.min(txtW, ctx.measureText(scene.highlight).width + 26 * scale);
      const ph = 32 * scale;
      ctx.fillStyle = theme.primary;
      roundRectPath(ctx, txtX, curY, pw, ph, ph / 2);
      ctx.fill();
      ctx.fillStyle = theme.pillText;
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.highlight, txtX + 13 * scale, curY + ph / 2);
      curY += ph + 14 * scale;
    }

    const listItems = scene.bullets && scene.bullets.length > 0
      ? scene.bullets
      : scene.subtitle
      ? [scene.subtitle]
      : [];
    const itemSize = Math.round(18 * scale);
    ctx.font = font('normal', itemSize);
    ctx.textBaseline = 'top';
    listItems.forEach((item, idx) => {
      const ip = easeOutCubic(clamp01((p - 0.06 - idx * 0.06) / 0.14));
      ctx.globalAlpha = ip;
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.arc(txtX + 6 * scale, curY + itemSize * 0.55, 4 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.mutedText;
      const bLines = wrapText(ctx, item, txtW - 22 * scale, 2);
      bLines.forEach((bl, bi) => {
        ctx.fillText(bl, txtX + 20 * scale, curY + bi * itemSize * 1.32);
      });
      curY += bLines.length * itemSize * 1.32 + 10 * scale;
    });
    ctx.restore();
    return;
  }

  // 3. KINETIC_QUOTE — Massive typographic statement with marker-highlighted phrase
  if (scene.type === 'kinetic_quote') {
    ctx.save();
    ctx.font = font('bold', 140 * scale);
    ctx.fillStyle = `${theme.primary}28`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('“', padX - 8 * scale, h * 0.16);

    const qp = easeOutCubic(clamp01(p / 0.16));
    ctx.globalAlpha = qp;
    const qSize = Math.round((isPortrait ? 38 : 42) * scale);
    ctx.font = font('bold', qSize);
    const lines = wrapText(ctx, scene.title, maxW, 5);
    const totalH = lines.length * qSize * 1.32;
    const startY = h * 0.44 - totalH / 2;

    const hlWord = (scene.highlight || '').toLowerCase();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    lines.forEach((line, i) => {
      const ly = startY + (1 - qp) * 14 * scale + i * qSize * 1.32;
      if (hlWord && line.toLowerCase().includes(hlWord)) {
        const lw = ctx.measureText(line).width + 24 * scale;
        ctx.fillStyle = theme.primary;
        roundRectPath(ctx, w / 2 - lw / 2, ly - 4 * scale, lw, qSize * 1.15, 10 * scale);
        ctx.fill();
        ctx.fillStyle = theme.pillText;
      } else {
        ctx.fillStyle = theme.text;
      }
      ctx.fillText(line, w / 2, ly);
    });

    if (scene.subtitle) {
      const ap = easeOutCubic(clamp01((p - 0.10) / 0.16));
      ctx.globalAlpha = ap;
      ctx.font = font('bold', 18 * scale);
      ctx.fillStyle = theme.secondary;
      ctx.fillText(`— ${scene.subtitle}`, w / 2, startY + totalH + 28 * scale);
    }
    ctx.restore();
    return;
  }

  // 4. VERSUS_BATTLE — Dual A vs B Opposing Cards with glowing VS medallion
  if (scene.type === 'versus_battle') {
    let curY = h * 0.08;
    if (scene.badge) curY += drawBadgePill(ctx, scene.badge, w / 2, curY, p, theme, scale, false);

    ctx.save();
    const titleSize = Math.round(30 * scale);
    ctx.font = font('bold', titleSize);
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(scene.title, w / 2, curY);
    curY += titleSize + 24 * scale;

    const availH = h * 0.80 - curY;
    const gap = 22 * scale;

    const card1X = padX;
    const card1Y = curY;
    const cardW = isPortrait ? maxW : (maxW - gap) / 2;
    const cardH = isPortrait ? (availH - gap) / 2 : Math.min(340 * scale, availH * 0.88);
    const card2X = isPortrait ? padX : padX + cardW + gap;
    const card2Y = isPortrait ? curY + cardH + gap : curY;

    const drawSide = (
      x: number,
      y: number,
      title: string,
      emoji: string | undefined,
      points: string[],
      accent: string,
      delay: number
    ) => {
      const sp = easeOutBack(clamp01((p - delay) / 0.18));
      ctx.save();
      ctx.globalAlpha = clamp01(sp);
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2 * scale;
      roundRectPath(ctx, x, y, cardW, cardH, 22 * scale);
      ctx.fill();
      ctx.stroke();

      let py = y + 22 * scale;
      if (emoji) {
        ctx.font = emojiFont(36 * scale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(emoji, x + cardW / 2, py);
        py += 46 * scale;
      }

      ctx.font = font('bold', 24 * scale);
      ctx.fillStyle = theme.text;
      ctx.textAlign = 'center';
      ctx.fillText(title, x + cardW / 2, py);
      py += 38 * scale;

      ctx.font = font('normal', 17 * scale);
      ctx.fillStyle = theme.mutedText;
      points.slice(0, 3).forEach((pt, i) => {
        ctx.fillText(`• ${pt}`, x + cardW / 2, py + i * 28 * scale);
      });
      ctx.restore();
    };

    drawSide(card1X, card1Y, scene.leftTitle || 'A', scene.leftEmoji, scene.leftPoints || ['Fast', 'Sleek'], theme.primary, 0.03);
    drawSide(card2X, card2Y, scene.rightTitle || 'B', scene.rightEmoji, scene.rightPoints || ['Power', 'Value'], theme.secondary, 0.09);

    // Center pulsing VS medallion
    const vsX = isPortrait ? w / 2 : padX + cardW + gap / 2;
    const vsY = isPortrait ? curY + cardH + gap / 2 : curY + cardH / 2;
    const vsScale = easeOutBack(clamp01((p - 0.06) / 0.16)) * (0.96 + 0.06 * Math.sin(tGlobal * 4));
    ctx.save();
    ctx.translate(vsX, vsY);
    ctx.scale(vsScale, vsScale);
    ctx.fillStyle = theme.primary;
    ctx.beginPath();
    ctx.arc(0, 0, 28 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.pillText;
    ctx.font = font('bold', 20 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', 0, 1);
    ctx.restore();
    ctx.restore();
    return;
  }

  // 5. QUIZ_REVEAL — Question + 3 Options + Animated Countdown + Answer Reveal!
  if (scene.type === 'quiz_reveal') {
    let curY = h * 0.10;
    if (scene.badge) curY += drawBadgePill(ctx, scene.badge, w / 2, curY, p, theme, scale, false);

    ctx.save();
    const qSize = Math.round((isPortrait ? 32 : 34) * scale);
    ctx.font = font('bold', qSize);
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const qLines = wrapText(ctx, scene.title, maxW, 3);
    qLines.forEach((l, i) => ctx.fillText(l, w / 2, curY + i * qSize * 1.22));
    curY += qLines.length * qSize * 1.22 + 18 * scale;

    // Timer bar (0 -> 60% of scene)
    const revealed = p >= 0.60;
    const timerFrac = revealed ? 0 : 1 - p / 0.60;
    const barW = maxW * 0.72;
    const bx = w / 2 - barW / 2;
    ctx.fillStyle = theme.isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.12)';
    roundRectPath(ctx, bx, curY, barW, 8 * scale, 4 * scale);
    ctx.fill();
    if (timerFrac > 0) {
      ctx.fillStyle = theme.secondary;
      roundRectPath(ctx, bx, curY, barW * timerFrac, 8 * scale, 4 * scale);
      ctx.fill();
    }
    curY += 26 * scale;

    const opts = (scene.options && scene.options.length > 0) ? scene.options : ['Option A', 'Option B', 'Option C'];
    const correctIdx = Math.min(opts.length - 1, Math.max(0, scene.correctIndex ?? 0));
    const letters = ['A', 'B', 'C'];
    const rowH = 68 * scale;
    const gap = 14 * scale;

    opts.forEach((opt, i) => {
      const op = easeOutCubic(clamp01((p - 0.04 - i * 0.06) / 0.14));
      const oy = curY + i * (rowH + gap);
      const isCorrect = revealed && i === correctIdx;

      ctx.save();
      ctx.globalAlpha = revealed && !isCorrect ? 0.45 : op;
      ctx.fillStyle = isCorrect ? theme.primary : theme.cardBg;
      ctx.strokeStyle = isCorrect ? theme.primary : theme.cardBorder;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, padX, oy, maxW, rowH, 16 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isCorrect ? theme.pillText : theme.primary;
      ctx.font = font('bold', 20 * scale);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(isCorrect ? `✓ ${letters[i]}` : `${letters[i]}.`, padX + 20 * scale, oy + rowH / 2);

      ctx.fillStyle = isCorrect ? theme.pillText : theme.text;
      ctx.font = font('bold', 19 * scale);
      ctx.fillText(opt, padX + 68 * scale, oy + rowH / 2);
      ctx.restore();
    });

    if (revealed && scene.subtitle) {
      const rp = easeOutCubic(clamp01((p - 0.60) / 0.14));
      ctx.globalAlpha = rp;
      ctx.font = font('bold', 18 * scale);
      ctx.fillStyle = theme.primary;
      ctx.textAlign = 'center';
      ctx.fillText(scene.subtitle, w / 2, curY + opts.length * (rowH + gap) + 12 * scale);
    }
    ctx.restore();
    return;
  }

  // Shared top header for bento_grid / data_chart / process_flow / spotlight_card / news_broadcast / code_showcase / story_endcard
  let contentTopY = h * 0.09;
  if (scene.type === 'news_broadcast') {
    ctx.save();
    ctx.fillStyle = '#ef4444';
    const liveW = 96 * scale;
    const liveH = 28 * scale;
    roundRectPath(ctx, padX, contentTopY, liveW, liveH, 6 * scale);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = font('bold', 13 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('● LIVE', padX + liveW / 2, contentTopY + liveH / 2);
    ctx.restore();
    contentTopY += 42 * scale;
  } else if (scene.badge) {
    contentTopY += drawBadgePill(ctx, scene.badge, w / 2, contentTopY, p, theme, scale, false);
  }

  if (scene.type === 'spotlight_card' && scene.emoji) {
    drawHeroEmojiBadge(ctx, scene.emoji, w / 2, contentTopY + 38 * scale, p, tGlobal, scale * 0.95, theme);
    contentTopY += 96 * scale;
  }

  ctx.save();
  const hSize = Math.round((scene.type === 'story_endcard' ? 40 : 32) * scale);
  const hAlign = scene.type === 'news_broadcast' ? 'left' : 'center';
  const hX = scene.type === 'news_broadcast' ? padX : w / 2;
  contentTopY += drawKineticTitle({
    ctx,
    title: scene.title,
    x: hX,
    y: contentTopY,
    maxW,
    fontSize: hSize,
    lineHeightMul: 1.2,
    align: hAlign,
    p,
    tGlobal,
    scale,
    theme,
    anim: scene.textAnim || 'word_pop',
    highlightWord: scene.highlight,
  });
  contentTopY += 14 * scale;
  ctx.restore();

  const availH = h * 0.80 - contentTopY;

  // 6. BENTO_GRID — Modern Apple-style staggered tiles
  if (scene.type === 'bento_grid') {
    const items = (scene.bentoItems && scene.bentoItems.length > 0)
      ? scene.bentoItems
      : [
          { label: 'Speed', value: '10x', note: 'Instant output' },
          { label: 'Quality', value: 'HD', note: 'Crisp rendering' },
          { label: 'Scale', value: '24/7', note: 'Always active' },
        ];
    const cols = isPortrait ? 1 : items.length;
    const rows = isPortrait ? items.length : 1;
    const gap = 16 * scale;
    const cw = (maxW - gap * (cols - 1)) / cols;
    const ch = isPortrait ? Math.min(126 * scale, (availH - gap * (rows - 1)) / rows) : Math.min(230 * scale, availH * 0.72);
    const startY = contentTopY + Math.max(8 * scale, (availH - (rows * ch + (rows - 1) * gap)) / 2);

    items.forEach((it, idx) => {
      const cp = easeOutBack(clamp01((p - 0.04 - idx * 0.08) / 0.16));
      const cx = padX + (isPortrait ? 0 : idx * (cw + gap));
      const cy = startY + (isPortrait ? idx * (ch + gap) : 0);

      ctx.save();
      ctx.globalAlpha = clamp01(cp);
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, cx, cy, cw, ch, 20 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = idx % 2 === 0 ? theme.primary : theme.secondary;
      roundRectPath(ctx, cx + 22 * scale, cy + 2 * scale, cw - 44 * scale, 4 * scale, 2 * scale);
      ctx.fill();

      ctx.fillStyle = theme.text;
      ctx.font = font('bold', (isPortrait ? 34 : 38) * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const valStr = it.emoji ? `${it.emoji} ${it.value}` : it.value;
      ctx.fillText(valStr, cx + cw / 2, cy + ch * 0.38);

      ctx.fillStyle = theme.primary;
      ctx.font = font('bold', 16 * scale);
      ctx.fillText(it.label.toUpperCase(), cx + cw / 2, cy + ch * 0.66);

      if (it.note) {
        ctx.fillStyle = theme.mutedText;
        ctx.font = font('normal', 14 * scale);
        ctx.fillText(it.note, cx + cw / 2, cy + ch * 0.84);
      }
      ctx.restore();
    });
    return;
  }

  // 7. DATA_CHART — Bars / Horizontal Leaderboard / Donut Gauge!
  if (scene.type === 'data_chart') {
    const bars = (scene.bars && scene.bars.length > 0)
      ? scene.bars
      : [
          { label: 'Phase 1', value: 45, display: '45%' },
          { label: 'Phase 2', value: 72, display: '72%' },
          { label: 'Phase 3', value: 94, display: '94%' },
        ];
    const boxH = Math.min(availH * 0.90, 410 * scale);
    const boxY = contentTopY + Math.max(8 * scale, (availH - boxH) / 2);

    ctx.save();
    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2 * scale;
    roundRectPath(ctx, padX, boxY, maxW, boxH, 22 * scale);
    ctx.fill();
    ctx.stroke();

    if (scene.chartStyle === 'donut') {
      const target = bars[0];
      const arcP = easeOutQuart(clamp01((p - 0.04) / 0.35));
      const r = Math.min(maxW, boxH) * 0.30;
      const cx = w / 2;
      const cy = boxY + boxH * 0.45;

      ctx.strokeStyle = theme.isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 18 * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = theme.primary;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (target.value / 100) * arcP);
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = font('bold', 40 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(target.display || `${Math.round(target.value * arcP)}%`, cx, cy);

      ctx.fillStyle = theme.mutedText;
      ctx.font = font('bold', 18 * scale);
      ctx.fillText(target.label, cx, boxY + boxH - 28 * scale);
    } else if (scene.chartStyle === 'horizontal') {
      const rowH = Math.min(54 * scale, (boxH - 48 * scale) / bars.length);
      bars.forEach((b, idx) => {
        const rp = easeOutCubic(clamp01((p - 0.04 - idx * 0.06) / 0.28));
        const ry = boxY + 28 * scale + idx * (rowH + 10 * scale);
        ctx.fillStyle = theme.text;
        ctx.font = font('bold', 16 * scale);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(b.label, padX + 24 * scale, ry);

        ctx.textAlign = 'right';
        ctx.fillStyle = theme.primary;
        ctx.fillText(b.display || `${Math.round(b.value * rp)}%`, padX + maxW - 24 * scale, ry);

        const trackW = maxW - 48 * scale;
        const barY = ry + 24 * scale;
        ctx.fillStyle = theme.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.1)';
        roundRectPath(ctx, padX + 24 * scale, barY, trackW, 12 * scale, 6 * scale);
        ctx.fill();

        ctx.fillStyle = idx % 2 === 0 ? theme.primary : theme.secondary;
        roundRectPath(ctx, padX + 24 * scale, barY, Math.max(12 * scale, trackW * (b.value / 100) * rp), 12 * scale, 6 * scale);
        ctx.fill();
      });
    } else {
      const is3DBars = scene.chartStyle === 'bars3d';
      const innerPadX = 34 * scale;
      const plotW = maxW - innerPadX * 2;
      const plotH = boxH - 114 * scale;
      const baselineY = boxY + 42 * scale + plotH;
      const barGap = (is3DBars ? 24 : 18) * scale;
      const bw = Math.min((is3DBars ? 66 : 78) * scale, (plotW - barGap * (bars.length - 1)) / bars.length);
      const startX = padX + (maxW - (bars.length * bw + (bars.length - 1) * barGap)) / 2;

      bars.forEach((b, idx) => {
        const rp = easeOutCubic(clamp01((p - 0.04 - idx * 0.07) / 0.30));
        const bh = Math.max(10 * scale, (b.value / 100) * plotH * rp);
        const bx = startX + idx * (bw + barGap);
        const by = baselineY - bh;

        if (is3DBars) {
          draw3DBarColumn(
            ctx,
            bx,
            baselineY,
            bw,
            bh,
            18 * scale,
            idx % 2 === 0 ? theme.primary : theme.secondary,
            theme.isLight ? '#e0f2fe' : theme.accent,
            theme.isLight ? '#1e3a8a' : 'rgba(10, 18, 32, 0.72)'
          );
        } else {
          const g = ctx.createLinearGradient(bx, by, bx, baselineY);
          g.addColorStop(0, theme.primary);
          g.addColorStop(1, theme.secondary);
          ctx.fillStyle = g;
          roundRectPath(ctx, bx, by, bw, bh, 10 * scale);
          ctx.fill();
        }

        ctx.fillStyle = theme.isLight ? theme.text : theme.accent;
        ctx.font = font('bold', 15 * scale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(b.display || `${Math.round(b.value * rp)}`, bx + bw / 2 + (is3DBars ? 6 * scale : 0), by - (is3DBars ? 14 : 6) * scale);

        ctx.fillStyle = theme.mutedText;
        const lblSize = Math.round(12 * scale);
        ctx.font = font('bold', lblSize);
        ctx.textBaseline = 'top';
        const lblLines = wrapText(ctx, b.label, bw + barGap * 0.72, 2);
        lblLines.forEach((ll, li) => {
          ctx.fillText(ll, bx + bw / 2, baselineY + 10 * scale + li * lblSize * 1.28);
        });
      });
    }
    ctx.restore();
    return;
  }

  // 8. PROCESS_FLOW — Connected sequential steps
  if (scene.type === 'process_flow') {
    const steps = (scene.steps && scene.steps.length > 0) ? scene.steps : ['Step 1', 'Step 2', 'Step 3'];
    const gap = 14 * scale;
    const rowH = Math.min(76 * scale, (availH - gap * (steps.length - 1)) / steps.length);
    const totalH = steps.length * rowH + (steps.length - 1) * gap;
    const startY = contentTopY + Math.max(8 * scale, (availH - totalH) / 2);
    const lineX = padX + 24 * scale;

    ctx.save();
    ctx.strokeStyle = `${theme.primary}66`;
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(lineX, startY + rowH / 2);
    ctx.lineTo(lineX, startY + rowH / 2 + (totalH - rowH) * easeOutCubic(clamp01(p / 0.30)));
    ctx.stroke();

    steps.forEach((st, idx) => {
      const sp = easeOutCubic(clamp01((p - 0.04 - idx * 0.08) / 0.16));
      const y = startY + idx * (rowH + gap);
      ctx.globalAlpha = sp;
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.arc(lineX, y + rowH / 2, 19 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.pillText;
      ctx.font = font('bold', 15 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1}`, lineX, y + rowH / 2);

      const cx = lineX + 32 * scale;
      const cw = maxW - 56 * scale;
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 1.6 * scale;
      roundRectPath(ctx, cx, y, cw, rowH, 16 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = font('bold', 18 * scale);
      ctx.textAlign = 'left';
      const lines = wrapText(ctx, st, cw - 34 * scale, 2);
      if (lines.length === 1) ctx.fillText(lines[0], cx + 18 * scale, y + rowH / 2);
      else {
        ctx.fillText(lines[0], cx + 18 * scale, y + rowH * 0.36);
        ctx.fillText(lines[1], cx + 18 * scale, y + rowH * 0.66);
      }
    });
    ctx.restore();
    return;
  }

  // 9. SPOTLIGHT_CARD / NEWS_BROADCAST — 2-Tier Visual Showcase (Hero Visual/Metric Stage + Frosted Editorial Card)
  if (scene.type === 'spotlight_card' || scene.type === 'news_broadcast') {
    let curY = contentTopY;

    // Upper Visual Stage so the canvas feels full, layered & cinematic instead of one small box!
    const stageH = Math.min(availH * 0.44, 270 * scale);
    if (stageH > 110 * scale) {
      const enterS = easeOutBack(clamp01((p - 0.02) / 0.18));
      if (scene.object3d) {
        render3DSceneObject(ctx, {
          objectKind: scene.object3d,
          centerX: w / 2,
          centerY: curY + stageH / 2,
          size: Math.min(maxW, stageH) * 0.95,
          timeSec: tGlobal,
          progress: p,
          palette: {
            primary: theme.primary,
            secondary: theme.secondary,
            accent: theme.accent,
            text: theme.text,
            isLight: theme.isLight,
          },
          orbitEmojis: scene.floatingEmojis || [],
          emojiFontStack: `"${emojiFamily}", "Apple Color Emoji", "${sansFamily}", sans-serif`,
        });
      } else if (bgImage && isPortrait) {
        const fw = maxW * 0.92;
        const fx = w / 2 - fw / 2;
        ctx.save();
        ctx.globalAlpha = clamp01(enterS);
        ctx.translate(w / 2, curY + stageH / 2);
        ctx.rotate(Math.sin(tGlobal * 1.1) * 0.015);
        ctx.translate(-w / 2, -(curY + stageH / 2));
        roundRectPath(ctx, fx, curY, fw, stageH, 24 * scale);
        ctx.save();
        ctx.clip();
        drawCoverImageWithKenBurns(ctx, bgImage, fx, curY, fw, stageH, tGlobal, p);
        ctx.restore();
        ctx.strokeStyle = theme.primary;
        ctx.lineWidth = 2.4 * scale;
        roundRectPath(ctx, fx, curY, fw, stageH, 24 * scale);
        ctx.stroke();
        drawCardSheen(ctx, fx, curY, fw, stageH, 24 * scale, tGlobal, theme);
        if (userLogo) {
          drawCornerLogoStamp(ctx, userLogo, fx + fw - 14 * scale, curY + 14 * scale, 62 * scale, scale, theme);
        }
        if (scene.statValue) {
          ctx.font = font('bold', 16 * scale);
          const sw = Math.min(fw * 0.56, Math.max(96 * scale, ctx.measureText(scene.statValue).width + 28 * scale));
          ctx.fillStyle = theme.primary;
          roundRectPath(ctx, fx + 14 * scale, curY + 14 * scale, sw, 36 * scale, 18 * scale);
          ctx.fill();
          ctx.fillStyle = theme.pillText;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(scene.statValue, fx + 14 * scale + sw / 2, curY + 32 * scale);
        }
        ctx.restore();
      } else if (userLogo) {
        drawBrandLogoMedallion(ctx, userLogo, w / 2, curY + stageH / 2, Math.min(maxW, stageH) * 0.85, scale, theme, p, tGlobal);
      } else {
        const displayStat = scene.statValue || scene.emoji || '✨';
        drawKineticStatRing(ctx, displayStat, w / 2, curY + stageH / 2, stageH * 0.42, p, tGlobal, scale, theme);
      }
      curY += stageH + 22 * scale;
    }

    if (scene.highlight) {
      const pp = easeOutBack(clamp01((p - 0.03) / 0.12));
      ctx.save();
      ctx.globalAlpha = clamp01(pp);
      ctx.font = font('bold', 16 * scale);
      const pw = Math.min(maxW, ctx.measureText(scene.highlight).width + 34 * scale);
      const ph = 36 * scale;
      const px = scene.type === 'news_broadcast' ? padX : w / 2 - pw / 2;
      ctx.fillStyle = theme.primary;
      roundRectPath(ctx, px, curY, pw, ph, ph / 2);
      ctx.fill();
      ctx.fillStyle = theme.pillText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.highlight, px + pw / 2, curY + ph / 2);
      ctx.restore();
      curY += ph + 16 * scale;
    }

    if (scene.bullets && scene.bullets.length > 0) {
      const bGap = 12 * scale;
      const rowH = 56 * scale;
      const fSize = Math.round(19 * scale);
      scene.bullets.slice(0, 3).forEach((bTxt, bIdx) => {
        const bp = easeOutCubic(clamp01((p - 0.05 - bIdx * 0.07) / 0.16));
        const ry = curY + bIdx * (rowH + bGap);
        ctx.save();
        ctx.globalAlpha = bp;
        ctx.fillStyle = theme.cardBg;
        ctx.strokeStyle = theme.cardBorder;
        ctx.lineWidth = 1.8 * scale;
        roundRectPath(ctx, padX, ry, maxW, rowH, 16 * scale);
        ctx.fill();
        ctx.stroke();
        drawCardSheen(ctx, padX, ry, maxW, rowH, 16 * scale, tGlobal, theme);

        ctx.fillStyle = bIdx % 2 === 0 ? theme.primary : theme.secondary;
        ctx.beginPath();
        ctx.arc(padX + 24 * scale, ry + rowH / 2, 5.5 * scale, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = theme.text;
        ctx.font = font('bold', fSize);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const lines = wrapText(ctx, bTxt, maxW - 56 * scale, 1);
        ctx.fillText(lines[0] || bTxt, padX + 42 * scale, ry + rowH / 2);
        ctx.restore();
      });
      curY += scene.bullets.slice(0, 3).length * (rowH + bGap) + 6 * scale;
    } else if (scene.subtitle) {
      const fSize = Math.round(21 * scale);
      ctx.font = font('normal', fSize);
      const lines = wrapText(ctx, scene.subtitle, maxW - 44 * scale, 4);
      const boxH = Math.max(96 * scale, lines.length * fSize * 1.42 + 40 * scale);
      const slideP = easeOutCubic(clamp01((p - 0.05) / 0.14));

      ctx.save();
      ctx.globalAlpha = slideP;
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, padX, curY, maxW, boxH, 20 * scale);
      ctx.fill();
      ctx.stroke();
      drawCardSheen(ctx, padX, curY, maxW, boxH, 20 * scale, tGlobal, theme);

      ctx.fillStyle = theme.text;
      ctx.textAlign = scene.type === 'news_broadcast' ? 'left' : 'center';
      ctx.textBaseline = 'top';
      lines.forEach((l, i) => {
        ctx.fillText(l, scene.type === 'news_broadcast' ? padX + 22 * scale : w / 2, curY + 20 * scale + i * fSize * 1.42);
      });
      ctx.restore();
      curY += boxH + 14 * scale;
    }
    drawFloatingChips(ctx, scene.chips, w / 2, curY, maxW, p, tGlobal, scale, theme);
    return;
  }

  // 10. CODE_SHOWCASE
  if (scene.type === 'code_showcase') {
    const lines = (scene.codeLines && scene.codeLines.length > 0)
      ? scene.codeLines
      : ['const ok = true;', 'renderMotion({ fps: 24 });'];
    const boxH = Math.min(availH * 0.85, 300 * scale);
    const by = contentTopY + Math.max(8 * scale, (availH - boxH) / 2);

    ctx.save();
    ctx.fillStyle = 'rgba(7, 11, 20, 0.94)';
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2 * scale;
    roundRectPath(ctx, padX, by, maxW, boxH, 18 * scale);
    ctx.fill();
    ctx.stroke();

    ['#ef4444', '#f59e0b', '#10b981'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(padX + (24 + i * 20) * scale, by + 22 * scale, 6 * scale, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = font('normal', 13 * scale, true);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(scene.codeFilename || 'animation.tsx', padX + 86 * scale, by + 22 * scale);

    const totalChars = lines.join('\n').length;
    const typedChars = Math.floor(totalChars * clamp01((p - 0.04) / 0.65));
    let rem = typedChars;
    const lineH = 38 * scale;
    ctx.font = font('normal', (isPortrait ? 15 : 17) * scale, true);
    ctx.textBaseline = 'top';
    lines.forEach((line, idx) => {
      const shown = rem > 0 ? line.slice(0, rem) : '';
      rem -= line.length + 1;
      const ly = by + 56 * scale + idx * lineH;
      ctx.fillStyle = 'rgba(148,163,184,0.45)';
      ctx.fillText(`${idx + 1}`, padX + 20 * scale, ly);
      ctx.fillStyle = idx === lines.length - 1 ? '#34d399' : '#f8fafc';
      ctx.fillText(shown, padX + 48 * scale, ly);
    });
    ctx.restore();
    return;
  }

  // 11. STORY_ENDCARD — Hero Brand Logo Medallion / 3D Portal + Bold Closing Callout
  const emblemY = contentTopY + Math.min(availH * 0.28, 130 * scale);
  if (userLogo && !scene.object3d) {
    drawBrandLogoMedallion(ctx, userLogo, w / 2, emblemY, Math.min(maxW, availH * 0.44) * 0.78, scale, theme, p, tGlobal);
  } else if (scene.object3d) {
    render3DSceneObject(ctx, {
      objectKind: scene.object3d,
      centerX: w / 2,
      centerY: emblemY,
      size: Math.min(maxW, availH * 0.45) * 0.92,
      timeSec: tGlobal,
      progress: p,
      palette: {
        primary: theme.primary,
        secondary: theme.secondary,
        accent: theme.accent,
        text: theme.text,
        isLight: theme.isLight,
      },
      orbitEmojis: scene.floatingEmojis || ['✨', '🚀', '⚡'],
      emojiFontStack: `"${emojiFamily}", "Apple Color Emoji", "${sansFamily}", sans-serif`,
    });
  } else {
    drawKineticStatRing(ctx, scene.emoji || '🚀', w / 2, emblemY, 72 * scale, p, tGlobal, scale, theme);
  }
  const endTextY = emblemY + Math.min(availH * 0.30, 140 * scale);
  ctx.save();
  if (scene.subtitle) {
    ctx.font = font('normal', 21 * scale);
    ctx.fillStyle = theme.mutedText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const eLines = wrapText(ctx, scene.subtitle, maxW * 0.92, 2);
    eLines.forEach((l, i) => ctx.fillText(l, w / 2, endTextY + i * 28 * scale));
  }
  if (scene.ctaStyle !== 'minimal') {
    const pulseScale = 1 + 0.03 * Math.sin(tGlobal * 3.5);
    const btnW = Math.min(maxW * 0.72, 290 * scale);
    const btnH = 52 * scale;
    const bx = w / 2 - btnW / 2;
    const by = endTextY + 66 * scale;
    ctx.translate(w / 2, by + btnH / 2);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-w / 2, -(by + btnH / 2));
    const g = ctx.createLinearGradient(bx, by, bx + btnW, by);
    g.addColorStop(0, theme.primary);
    g.addColorStop(1, theme.secondary);
    ctx.fillStyle = g;
    roundRectPath(ctx, bx, by, btnW, btnH, btnH / 2);
    ctx.fill();
    drawCardSheen(ctx, bx, by, btnW, btnH, btnH / 2, tGlobal, theme);
    ctx.fillStyle = theme.pillText;
    ctx.font = font('bold', 18 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ai.iportal.uz', w / 2, by + btnH / 2);
  }
  ctx.restore();
}

function drawOverlays(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  globalProgress: number,
  sceneProgress: number,
  tGlobal: number,
  caption: string | undefined,
  hasAudio: boolean,
  theme: ThemePalette
): void {
  const scale = Math.min(w, h) / 720;

  drawHudCornerTicks(ctx, w, h, tGlobal, scale, theme);

  ctx.fillStyle = theme.isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, w, 4 * scale);
  const pg = ctx.createLinearGradient(0, 0, w * globalProgress, 0);
  pg.addColorStop(0, theme.primary);
  pg.addColorStop(1, theme.secondary);
  ctx.fillStyle = pg;
  ctx.fillRect(0, 0, w * clamp01(globalProgress), 4 * scale);

  ctx.save();
  ctx.font = font('bold', 12 * scale);
  ctx.fillStyle = theme.watermarkColor;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText('ai.iportal.uz', w - 20 * scale, 14 * scale);
  ctx.restore();

  if (hasAudio) {
    ctx.save();
    const bars = 9;
    const bw = 3.5 * scale;
    const gap = 3.5 * scale;
    const bx0 = 20 * scale;
    const byBase = 32 * scale;
    for (let i = 0; i < bars; i++) {
      const amp = 5 + 12 * Math.abs(Math.sin(tGlobal * 6.5 + i * 0.9));
      ctx.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
      ctx.globalAlpha = 0.82;
      roundRectPath(ctx, bx0 + i * (bw + gap), byBase - amp * scale, bw, amp * scale, bw / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Dynamic Karaoke Word-by-Word Highlighted Subtitles
  if (caption && caption.trim()) {
    ctx.save();
    const maxW = w * 0.90;
    const subSize = Math.round(16 * scale);
    ctx.font = font('bold', subSize);
    const lines = wrapText(ctx, caption, maxW - 56 * scale, 3);
    if (lines.length > 0) {
      const lineH = subSize * 1.42;
      const boxH = lines.length * lineH + 20 * scale;
      const spaceW = ctx.measureText(' ').width;
      const gapW = spaceW + 5 * scale;
      const calcLineW = (l: string) => {
        const ws = l.split(/\s+/).filter(Boolean);
        if (ws.length === 0) return 0;
        return ws.reduce((s, wd) => s + ctx.measureText(wd).width, 0) + (ws.length - 1) * gapW;
      };
      const longestW = Math.max(...lines.map(calcLineW));
      const boxW = Math.min(maxW, longestW + 48 * scale);
      const bx = w / 2 - boxW / 2;
      const by = h - boxH - 22 * scale;

      ctx.fillStyle = theme.subtitleBg;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, bx, by, boxW, boxH, 14 * scale);
      ctx.fill();
      ctx.stroke();

      const totalWords = Math.max(1, lines.join(' ').split(/\s+/).filter(Boolean).length);
      const activeWordIdx = Math.min(
        totalWords - 1,
        Math.floor(clamp01(sceneProgress * 1.12) * totalWords)
      );

      let wCursor = 0;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      lines.forEach((line, li) => {
        const words = line.split(/\s+/).filter(Boolean);
        const lineW = calcLineW(line);
        let wx = w / 2 - lineW / 2;
        const wy = by + 10 * scale + li * lineH + lineH * 0.46;

        words.forEach((word) => {
          const ww = ctx.measureText(word).width;
          if (wCursor === activeWordIdx) {
            ctx.fillStyle = theme.primary;
            roundRectPath(
              ctx,
              wx - 4 * scale,
              wy - subSize * 0.62,
              ww + 8 * scale,
              subSize * 1.24,
              6 * scale
            );
            ctx.fill();
            ctx.fillStyle = theme.pillText;
          } else if (wCursor < activeWordIdx) {
            ctx.fillStyle = theme.subtitleText;
          } else {
            ctx.fillStyle = 'rgba(226, 232, 240, 0.62)';
          }
          ctx.fillText(word, wx, wy);
          wx += ww + gapW;
          wCursor++;
        });
      });
    }
    ctx.restore();
  }
}

async function loadUserUploadedImage(
  imageUrl?: string,
  imageDataUrl?: string
): Promise<Image | undefined> {
  try {
    if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
      const m = imageDataUrl.match(/^data:image\/[^;]+;base64,([\s\S]+)$/);
      if (m?.[1]) {
        const buf = Buffer.from(m[1], 'base64');
        return await loadImage(buf);
      }
    }
    if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
      const res = await fetch(imageUrl, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        return await loadImage(buf);
      }
    }
  } catch (err: any) {
    console.warn('[CodedVideo] Failed to load user uploaded logo/image cleanly:', err?.message);
  }
  return undefined;
}

export async function generateCodedMotionVideo(params: {
  jobId: string;
  prompt: string;
  aspectRatio: VideoAspectRatio;
  duration: number;
  width: number;
  height: number;
  withAudio: boolean;
  targetLanguage?: 'uz' | 'ru' | 'en';
  factCount?: number;
  wantsEmoji?: boolean;
  wants3D?: boolean;
  wantsSimple?: boolean;
  imageUrl?: string;
  imageDataUrl?: string;
  intent?: VideoConsumerIntent;
  videoDir: string;
  onProgress?: (progress: number, stage: string) => void;
}): Promise<{
  localPath: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  engine: string;
}> {
  ensureFontsRegistered();

  const {
    jobId,
    prompt,
    duration: requestedDur,
    width,
    height,
    withAudio,
    targetLanguage,
    factCount,
    wantsEmoji,
    wants3D,
    wantsSimple,
    imageUrl,
    imageDataUrl,
    intent,
    videoDir,
    onProgress,
  } = params;

  const outW = width % 2 === 0 ? width : width - 1;
  const outH = height % 2 === 0 ? height : height - 1;
  const fps = 24;

  const userLogo = await loadUserUploadedImage(imageUrl, imageDataUrl);

  onProgress?.(22, 'Iportal Animation 3D va ijodiy ssenariyni tuzmoqda...');
  const plan = await planCodedVideoScenes({
    prompt,
    requestedDurationSec: requestedDur,
    withAudio,
    targetLanguage,
    factCount,
    wantsEmoji,
    wants3D,
    wantsSimple,
    hasUserImage: Boolean(userLogo),
    intent,
  });
  const theme = THEMES[plan.theme] || THEMES['ocean-deep'];

  onProgress?.(32, 'Sahna vizuallari va elementlari tayyorlanmoqda...');
  const bgImagesPromise = fetchSceneBackgroundImages(plan.scenes, outW, outH);

  let audioPath: string | null = null;
  let hasAudio = false;
  if (withAudio) {
    onProgress?.(40, 'Ovozli diktor va fon audiosi yaratilmoqda...');
    const audioRes = await synthesizeCodedAudioTrack(plan, videoDir, jobId);
    audioPath = audioRes.audioPath;
    hasAudio = audioRes.hasAudio;
  }

  const bgImages = await bgImagesPromise;

  const totalDuration = Number(plan.scenes.reduce((acc, s) => acc + s.durationSec, 0).toFixed(2));
  const totalFrames = Math.max(24, Math.round(totalDuration * fps));
  const outputPath = runtimePath(videoDir, `${jobId}.mp4`);

  onProgress?.(55, `Iportal Animation (${totalDuration}s, ${outW}×${outH}) render qilinmoqda...`);

  const ffmpegArgs = [
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${outW}x${outH}`,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    ...(audioPath ? ['-i', audioPath] : []),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    ...(audioPath ? ['-c:a', 'aac', '-b:a', '160k', '-shortest'] : ['-an']),
    '-movflags',
    '+faststart',
    outputPath,
  ];

  const ffmpegProc = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderrTail = '';
  ffmpegProc.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString()).slice(-600);
  });

  const ffExit = new Promise<void>((resolve, reject) => {
    ffmpegProc.on('error', reject);
    ffmpegProc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg render exited ${code}: ${stderrTail}`));
    });
  });

  const canvas = createCanvas(outW, outH);
  const ctx = canvas.getContext('2d');

  const boundaries: { start: number; end: number; scene: CodedScene; idx: number }[] = [];
  let cursor = 0;
  for (let idx = 0; idx < plan.scenes.length; idx++) {
    const s = plan.scenes[idx];
    boundaries.push({ start: cursor, end: cursor + s.durationSec, scene: s, idx });
    cursor += s.durationSec;
  }

  let lastProgressTick = 0;

  try {
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      const tSec = frameIdx / fps;
      let active = boundaries[boundaries.length - 1];
      for (const b of boundaries) {
        if (tSec >= b.start && tSec < b.end) {
          active = b;
          break;
        }
      }

      const sceneElapsed = tSec - active.start;
      const sceneDur = Math.max(0.5, active.end - active.start);
      const sceneProgress = clamp01(sceneElapsed / sceneDur);
      const isStudioCraftScene =
        active.scene.type === 'blueprint_draft' ||
        active.scene.type === 'vector_construct' ||
        active.scene.type === 'arch_reveal' ||
        active.scene.type === 'device_showcase';
      const bgImg = bgImages.get(active.idx) || bgImages.get(0) || (intent?.userImageRole === 'product_photo_feature' ? userLogo : undefined);
      const useFullPhotoBackdrop =
        !isStudioCraftScene &&
        active.scene.type !== 'split_showcase' &&
        active.scene.type !== 'code_showcase' &&
        !theme.isLight;

      drawBackground(
        ctx,
        outW,
        outH,
        tSec,
        sceneProgress,
        theme,
        isStudioCraftScene ? 'none' : plan.particleStyle,
        useFullPhotoBackdrop,
        bgImg
      );

      // Dual-Scene Cross-Transition (zero blank gap between scenes!)
      const transDur = Math.min(0.32, sceneDur * 0.16);
      const transRaw = clamp01(sceneElapsed / transDur);
      const enterT = easeOutCubic(transRaw);
      const trans = active.scene.transition || 'fade';

      if (active.idx > 0 && transRaw < 1) {
        const prev = boundaries[active.idx - 1];
        const prevBgImg = bgImages.get(prev.idx) || bgImages.get(0) || (intent?.userImageRole === 'product_photo_feature' ? userLogo : undefined);
        const outAlpha = clamp01(1 - enterT);
        ctx.save();
        ctx.globalAlpha = outAlpha;
        if (trans === 'slide-left') {
          ctx.translate(-enterT * outW * 0.18, 0);
        } else if (trans === 'slide-up') {
          ctx.translate(0, -enterT * outH * 0.12);
        } else if (trans === 'zoom-in') {
          const sOut = 1 + 0.06 * enterT;
          ctx.translate(outW / 2, outH / 2);
          ctx.scale(sOut, sOut);
          ctx.translate(-outW / 2, -outH / 2);
        }
        drawSceneContent(ctx, prev.scene, outW, outH, 0.98, tSec, theme, prevBgImg, prev.idx, plan.scenes.length, plan.topicTitle, userLogo);
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = active.idx === 0 ? 1 : enterT;
      if (active.idx > 0 && trans === 'slide-left' && enterT < 1) {
        ctx.translate((1 - enterT) * outW * 0.18, 0);
      } else if (active.idx > 0 && trans === 'slide-up' && enterT < 1) {
        ctx.translate(0, (1 - enterT) * outH * 0.12);
      } else if (active.idx > 0 && trans === 'zoom-in' && enterT < 1) {
        const sIn = 0.94 + 0.06 * enterT;
        ctx.translate(outW / 2, outH / 2);
        ctx.scale(sIn, sIn);
        ctx.translate(-outW / 2, -outH / 2);
      }

      drawSceneContent(ctx, active.scene, outW, outH, sceneProgress, tSec, theme, bgImg, active.idx, plan.scenes.length, plan.topicTitle, userLogo);
      ctx.restore();

      drawOverlays(
        ctx,
        outW,
        outH,
        frameIdx / Math.max(1, totalFrames - 1),
        sceneProgress,
        tSec,
        active.scene.narration || active.scene.subtitle,
        hasAudio,
        theme
      );

      const frameBuffer = Buffer.from(canvas.data());
      const ok = ffmpegProc.stdin.write(frameBuffer);
      if (!ok) {
        await new Promise<void>((res) => ffmpegProc.stdin.once('drain', res));
      }

      const pct = 55 + Math.floor((frameIdx / totalFrames) * 38);
      if (pct >= lastProgressTick + 6) {
        lastProgressTick = pct;
        onProgress?.(pct, `Iportal Animation render qilinmoqda (${Math.round((frameIdx / totalFrames) * 100)}%)...`);
      }
    }

    ffmpegProc.stdin.end();
    await ffExit;
  } finally {
    if (audioPath) {
      removeRuntimeFile(audioPath);
    }
  }

  return {
    localPath: outputPath,
    duration: totalDuration,
    width: outW,
    height: outH,
    hasAudio,
    engine: hasAudio ? 'Iportal Animation (HD + Audio)' : 'Iportal Animation (HD)',
  };
}
