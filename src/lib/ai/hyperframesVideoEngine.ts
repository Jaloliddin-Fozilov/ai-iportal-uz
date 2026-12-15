import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { chromium, type Browser } from 'playwright-core';
import { masterRouter } from '../core/router';
import {
  fetchAIPhotoDataUri,
  resolveUserImageDataUri,
  synthesizeStudioAudioMix,
  type AudioSceneTiming,
} from './codedVideoService';
import type { VideoConsumerIntent } from './videoIntentArchitect';
import { selectVideoSkillsContext } from './videoSkillsLoader';
import type { VideoAspectRatio } from './videoService';

export type HyperTransition = 'iris' | 'whip' | 'blur-swap' | 'colour-flood';
export type Hyper3DKind = 'none' | 'torus_knot' | 'crystal' | 'globe' | 'rings' | 'prism';

export interface HyperBeat {
  id: string;
  role: 'hook' | 'problem' | 'reveal' | 'proof' | 'payoff' | 'endcard';
  durationSec: number;
  transition: HyperTransition;
  groundHex?: string;
  narration: string;
  caption?: string;
  photoPrompt?: string;
  html: string;
}

export interface HyperCompositionPlan {
  title: string;
  language: 'uz' | 'ru' | 'en';
  voiceGender: 'female' | 'male';
  hero3dKind: Hyper3DKind;
  palette: {
    ground: string;
    groundAlt: string;
    ink: string;
    muted: string;
    accent: string;
    accentSoft: string;
  };
  customCss?: string;
  beats: HyperBeat[];
}

const globalForHf = globalThis as unknown as {
  __iportalChromium?: Browser;
  __iportalChromiumIdleTimer?: ReturnType<typeof setTimeout>;
  __iportalGsapJs?: string;
  __iportalThreeModuleJs?: string;
  __iportalThreeCoreJs?: string;
};

function readExactFile(abs: string): string {
  if (!fs.existsSync(/*turbopackIgnore: true*/ abs)) {
    throw new Error(`Missing bundled runtime asset: ${abs}`);
  }
  return fs.readFileSync(/*turbopackIgnore: true*/ abs, 'utf-8');
}

function getBundledRuntimeScripts(): { gsapJs: string; threeModuleJs: string; threeCoreJs: string } {
  if (!globalForHf.__iportalGsapJs) {
    globalForHf.__iportalGsapJs = readExactFile(path.join(process.cwd(), 'node_modules', 'gsap', 'dist', 'gsap.min.js'));
  }
  if (!globalForHf.__iportalThreeModuleJs) {
    globalForHf.__iportalThreeModuleJs = readExactFile(path.join(process.cwd(), 'node_modules', 'three', 'build', 'three.module.js'));
  }
  if (!globalForHf.__iportalThreeCoreJs) {
    globalForHf.__iportalThreeCoreJs = readExactFile(path.join(process.cwd(), 'node_modules', 'three', 'build', 'three.core.js'));
  }
  return {
    gsapJs: globalForHf.__iportalGsapJs,
    threeModuleJs: globalForHf.__iportalThreeModuleJs,
    threeCoreJs: globalForHf.__iportalThreeCoreJs,
  };
}

function scheduleBrowserIdleShutdown() {
  if (globalForHf.__iportalChromiumIdleTimer) {
    clearTimeout(globalForHf.__iportalChromiumIdleTimer);
  }
  globalForHf.__iportalChromiumIdleTimer = setTimeout(async () => {
    const b = globalForHf.__iportalChromium;
    globalForHf.__iportalChromium = undefined;
    if (b) {
      try {
        await b.close();
      } catch {}
    }
  }, 120000);
}

async function getSharedChromiumBrowser(): Promise<Browser> {
  if (globalForHf.__iportalChromiumIdleTimer) {
    clearTimeout(globalForHf.__iportalChromiumIdleTimer);
  }
  if (globalForHf.__iportalChromium && globalForHf.__iportalChromium.isConnected()) {
    return globalForHf.__iportalChromium;
  }

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  });
  globalForHf.__iportalChromium = browser;
  return browser;
}

function sanitizeColor(val: any, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(cleaned)) return cleaned;
  if (/^(?:rgb|rgba|oklch|hsl|hsla)\([^;{}<>]{3,60}\)$/i.test(cleaned)) return cleaned;
  return fallback;
}

/**
 * Strips any script tags, inline event handlers, external URLs, or unsafe tags from LLM HTML/CSS
 * while preserving full CSS3, flexbox/grid, inline SVG, and data-hf motion attributes.
 */
function sanitizeHtmlFragment(rawHtml: string, tokenMap: Record<string, string | null>): string {
  let html = String(rawHtml || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<(?:iframe|object|embed|link|meta|base|form)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .replace(/url\s*\(\s*['"]?\s*https?:\/\/[^)]+\)/gi, 'none');

  for (const [token, value] of Object.entries(tokenMap)) {
    if (value) {
      html = html.split(token).join(value);
    } else {
      // Remove any broken <img> referring to an unavailable token cleanly
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(new RegExp(`<img[^>]*${escaped}[^>]*>`, 'gi'), '');
      html = html.split(token).join('');
    }
  }

  // Strip any unmapped placeholder tokens or external http/https src attributes leftover on images so Chromium stays offline-hermetic
  html = html.replace(/<img[^>]*\{\{(?:PHOTO|USER_LOGO)[^}]*\}\}[^>]*>/gi, '');
  html = html.replace(/\{\{(?:PHOTO_\d+|USER_LOGO)\}\}/gi, '');
  html = html.replace(/<img([^>]*)\ssrc\s*=\s*["']https?:\/\/[^"']*["']([^>]*)>/gi, '<div$1$2 style="display:none"></div>');
  return html;
}

function sanitizeCss(rawCss: string): string {
  return String(rawCss || '')
    .replace(/@import[^;]*;/gi, '')
    .replace(/url\s*\(\s*['"]?\s*https?:\/\/[^)]+\)/gi, 'none')
    .replace(/expression\s*\(/gi, 'blocked(')
    .replace(/position\s*:\s*(?:fixed|absolute)\s*;?/gi, '')
    .slice(0, 6000);
}

function defaultPaletteForIntent(intent: VideoConsumerIntent): HyperCompositionPlan['palette'] {
  switch (intent.themeId) {
    case 'warm-terracotta':
      return {
        ground: '#160f0c',
        groundAlt: '#261812',
        ink: '#fff7ed',
        muted: '#e7c6a5',
        accent: '#f59e0b',
        accentSoft: 'rgba(245, 158, 11, 0.22)',
      };
    case 'studio-alabaster':
    case 'clean-minimal-light':
    case 'mint-studio-light':
      return {
        ground: '#f6f7f9',
        groundAlt: '#e9eef5',
        ink: '#0f172a',
        muted: '#475569',
        accent: '#0d9488',
        accentSoft: 'rgba(13, 148, 136, 0.14)',
      };
    case 'crimson-impact':
      return {
        ground: '#13090c',
        groundAlt: '#250e15',
        ink: '#ffffff',
        muted: '#fecdd3',
        accent: '#f43f5e',
        accentSoft: 'rgba(244, 63, 94, 0.24)',
      };
    case 'cyber-emerald':
      return {
        ground: '#061210',
        groundAlt: '#0c231e',
        ink: '#ecfdf5',
        muted: '#a7f3d0',
        accent: '#10b981',
        accentSoft: 'rgba(16, 185, 129, 0.22)',
      };
    case 'royal-violet':
      return {
        ground: '#0d091a',
        groundAlt: '#1b1136',
        ink: '#f5f3ff',
        muted: '#ddd6fe',
        accent: '#a855f7',
        accentSoft: 'rgba(168, 85, 247, 0.25)',
      };
    case 'editorial-noir':
      return {
        ground: '#09090b',
        groundAlt: '#18181b',
        ink: '#fafafa',
        muted: '#d4d4d8',
        accent: '#eab308',
        accentSoft: 'rgba(234, 179, 8, 0.22)',
      };
    case 'ocean-deep':
    default:
      return {
        ground: '#07111f',
        groundAlt: '#0e2038',
        ink: '#f8fafc',
        muted: '#bae6fd',
        accent: '#38bdf8',
        accentSoft: 'rgba(56, 189, 248, 0.22)',
      };
  }
}

function buildFallbackHyperPlan(
  prompt: string,
  intent: VideoConsumerIntent,
  hasUserImage: boolean
): HyperCompositionPlan {
  const pal = defaultPaletteForIntent(intent);
  const lang = intent.language || 'uz';
  const brand = intent.brandName || 'Iportal Studio';
  const msg = intent.keyMessage || prompt.slice(0, 72);
  const hero3d: Hyper3DKind =
    intent.object3dHint === 'globe_network'
      ? 'globe'
      : intent.object3dHint === 'crystal_cluster'
      ? 'crystal'
      : 'torus_knot';

  const labels =
    lang === 'en'
      ? {
          hookTag: 'FEATURED PREMIERE',
          proofTag: 'WHY CHOOSE US',
          metricA: '100% Quality',
          metricB: '24/7 Care',
          metricC: 'Fast Craft',
          cta: 'Discover Today',
        }
      : lang === 'ru'
      ? {
          hookTag: 'ПРЕМЬЕРА БРЕНДА',
          proofTag: 'ПРЕИМУЩЕСТВА',
          metricA: '100% Качество',
          metricB: 'Свежесть',
          metricC: 'Премиум',
          cta: 'Узнать больше',
        }
      : {
          hookTag: 'YANGI TAQDIMOT',
          proofTag: 'ASOSIY USTUNLIKLAR',
          metricA: '100% Sifat',
          metricB: 'Har kuni yangi',
          metricC: 'Tez va qulay',
          cta: 'Hoziroq tashrif buyuring',
        };

  const logoMarkup = hasUserImage
    ? `<div class="hf-logo-frame" data-hf="logo-settle"><img src="{{USER_LOGO}}" alt="${brand}" class="hf-user-logo" /></div>`
    : `<div class="hf-badge" data-hf="blur-slide">${labels.hookTag}</div>`;

  return {
    title: brand,
    language: lang,
    voiceGender: 'female',
    hero3dKind: intent.directives.wants3D ? hero3d : 'rings',
    palette: pal,
    beats: [
      {
        id: 'beat-hook',
        role: 'hook',
        durationSec: 3.6,
        transition: 'colour-flood',
        narration: `${brand}. ${msg}`,
        photoPrompt: intent.visualDirection || `${brand} studio commercial scene, cinematic lighting`,
        html: `
          <div class="hf-center-stack">
            ${logoMarkup}
            <h1 class="hf-display" data-hf="mask-rise">${brand}</h1>
            <p class="hf-sub" data-hf="blur-slide">${msg}</p>
          </div>`,
      },
      {
        id: 'beat-reveal',
        role: 'reveal',
        durationSec: 4.0,
        transition: 'iris',
        groundHex: pal.groundAlt,
        narration: intent.visualDirection.slice(0, 90) || msg,
        photoPrompt: intent.visualDirection || `${brand} closeup editorial photography`,
        html: `
          <div class="hf-showcase-card" data-hf="blur-slide">
            <img src="{{PHOTO_0}}" class="hf-photo-cover" alt="" />
            <div class="hf-card-scrim"></div>
            <div class="hf-card-body">
              <span class="hf-pill" data-hf="marker-wipe">${labels.proofTag}</span>
              <h2 class="hf-title" data-hf="mask-rise">${msg}</h2>
            </div>
          </div>`,
      },
      {
        id: 'beat-proof',
        role: 'proof',
        durationSec: 4.2,
        transition: 'whip',
        narration: `${labels.metricA}, ${labels.metricB}, ${labels.metricC}.`,
        html: `
          <div class="hf-bento" data-hf="bento-deal">
            <div class="hf-bento-item"><span class="hf-kpi">01</span><strong>${labels.metricA}</strong></div>
            <div class="hf-bento-item"><span class="hf-kpi">02</span><strong>${labels.metricB}</strong></div>
            <div class="hf-bento-item"><span class="hf-kpi">03</span><strong>${labels.metricC}</strong></div>
          </div>`,
      },
      {
        id: 'beat-endcard',
        role: 'endcard',
        durationSec: 3.8,
        transition: 'blur-swap',
        narration: `${brand} — ${labels.cta}`,
        html: `
          <div class="hf-center-stack">
            ${hasUserImage ? `<div class="hf-logo-frame hf-logo-lg" data-hf="logo-settle"><img src="{{USER_LOGO}}" alt="${brand}" class="hf-user-logo" /></div>` : ''}
            <h2 class="hf-display" data-hf="mask-rise">${brand}</h2>
            <div class="hf-cta-pill" data-hf="marker-wipe">${labels.cta}</div>
          </div>`,
      },
    ],
  };
}

async function planHyperFramesComposition(params: {
  prompt: string;
  intent: VideoConsumerIntent;
  hasUserImage: boolean;
  targetSec: number;
  width: number;
  height: number;
}): Promise<HyperCompositionPlan> {
  const { prompt, intent, hasUserImage, targetSec, width, height } = params;
  const fallback = buildFallbackHyperPlan(prompt, intent, hasUserImage);
  const skills = selectVideoSkillsContext(intent);
  const langName =
    intent.language === 'en' ? 'English' : intent.language === 'ru' ? 'Russian' : 'Uzbek (clean Latin: oʻ, gʻ)';
  const isVertical = height > width;
  const beatCount = targetSec <= 18 ? 4 : targetSec <= 28 ? 5 : 6;

  const systemPrompt = `You are a Principal Motion Director powered by HyperFrames, Video-ShotCraft & iart.ai Motion Design Skills.
Output a STRICT JSON HyperCompositionPlan rendered in a real Chromium + GSAP + Three.js WebGL studio (${width}x${height}, ${isVertical ? '9:16 Vertical Reels' : '16:9 Landscape'}).

${skills.directorMandate}

HTML/CSS DESIGN SYSTEM YOU CAN USE INSIDE EACH BEAT'S "html" STRING:
- NO <script> tags, NO inline event handlers, NO external http:// URLs!
- Write expressive HTML + inline <svg> illustrations/badges + semantic utility classes OR clean inline style attributes (only safe CSS properties & CSS variables: var(--ground), var(--ink), var(--muted), var(--accent), var(--accent-soft)).
- ATTACHED ASSETS TOKENS:
  * ${hasUserImage ? 'USER UPLOADED CUSTOM LOGO/IMAGE IS ATTACHED -> Insert <img src="{{USER_LOGO}}" class="hf-user-logo" alt="brand"/> inside .hf-logo-frame! Showcase their real logo prominently on opening OR finale lockup!' : 'No user image uploaded -> NEVER output {{USER_LOGO}} and NEVER draw a plain empty box with a single yellow dot/circle! Instead use crisp pill badges (.hf-badge) + bold kinetic headlines (.hf-display) + multi-card .hf-bento metrics!'}
  * If a beat benefits from real photography (food/bakery/cafe/city/architecture/product/nature), set "photoPrompt" in vivid English AND place <img src="{{PHOTO_0}}" class="hf-photo-cover"/> (use {{PHOTO_0}}, {{PHOTO_1}}, {{PHOTO_2}} cleanly matching beat order or photo index).
- BUILT-IN MOTION PRIMITIVES (add data-hf="..." on elements so our deterministic GSAP timeline animates them at agency quality!):
  * data-hf="blur-slide" -> Video-ShotCraft displacement + blur focus-pull entrance!
  * data-hf="mask-rise" -> Kinetic Typography masked baseline rise line-by-line!
  * data-hf="marker-wipe" -> Fluorescent highlighter block wipe + text contrast flip!
  * data-hf="logo-settle" -> Scale 0.88->1.04->1.00 spring overshoot brand lockup!
  * data-hf="bento-deal" -> Attach on grid container: R2 accelerating card-dealing stagger on children!
  * data-hf="slot-roll" data-words="Word A|Word B|Word C" -> Vertical mechanical 3-row blurred slot roller!
  * data-hf="count-up" data-target="100" data-suffix="%" -> Animated KPI odometer!
- AVAILABLE CSS CLASSES (you may combine with your own creative HTML/inline SVG & customCss):
  .hf-center-stack, .hf-split-cols, .hf-showcase-card, .hf-photo-cover, .hf-card-scrim, .hf-card-body,
  .hf-display (hero title), .hf-title (section headline), .hf-sub, .hf-pill, .hf-badge, .hf-cta-pill,
  .hf-bento (grid), .hf-bento-item, .hf-kpi, .hf-logo-frame, .hf-logo-lg, .hf-user-logo, .hf-quote-box.
- CRITICAL ANTI-SLOP RULES:
  * Compact Output Budget: Keep each beat's "html" clean & concise (<= 340 chars using built-in .hf-* classes + data-hf="..." attributes; omit "customCss" unless genuinely needed).
  * 3D Transparency & Cards: Use .hf-showcase-card ONLY when the beat ALSO sets "photoPrompt" and <img src="{{PHOTO_...}}"/>! On hook/quote/bento/endcard beats use .hf-center-stack or .hf-bento over the open transparent 3D WebGL stage.
  * Contrast & Legibility: If using a photo background, ALWAYS wrap dark scrim (.hf-card-scrim or dark gradient) behind text!
  * Typography: Keep display titles crisp (2–5 impactful words per beat), all visible text in **${langName}**. Inside 3-column .hf-bento cards keep headings concise (<= 16 chars per card) so words never wrap awkwardly.
  * Beat Variety: Do NOT make every beat look like the same card! Vary layouts dynamically per the selected skills (map route SVG, isometric/diagram cards, countdown rings, glass panels, bento stats, kinetic quote, endcard)!
  * Layout Guard: Keep everything cleanly centered inside .hf-center-stack, .hf-bento, or .hf-showcase-card!
  * Palette Rule: Default strictly to theme "${intent.themeId}" palette ${JSON.stringify(fallback.palette)} unless prompt explicitly requests another color!

RETURN STRICT VALID RFC-8259 JSON ONLY:
{
  "title": "...",
  "language": "${intent.language}",
  "voiceGender": "female" | "male",
  "hero3dKind": "none" | "torus_knot" | "crystal" | "globe" | "rings" | "prism",
  "palette": ${JSON.stringify(fallback.palette)},
  "customCss": "optional extra CSS rules scoped neatly",
  "beats": [
    {
      "id": "b1",
      "role": "hook",
      "durationSec": 3.4,
      "transition": "colour-flood",
      "groundHex": "#...",
      "narration": "Punchy spoken sentence in ${langName} (6-9 crisp words, ~3 seconds)",
      "photoPrompt": "optional English photo description",
      "html": "<div class='...'>...</div>"
    }
  ]
}`;

  const userMsg = `Create a ${beatCount}-beat (~${targetSec}s) HyperFrames video for:
Prompt: "${prompt}"
Brand: "${intent.brandName}"
Goal: "${intent.goalCategory}" | Tone: "${intent.tone}" | Direction: "${intent.visualDirection}"
Chosen Skills: ${skills.appliedSkills.join(', ')}${intent.creativeSkillDirection ? ` | Treatment: ${intent.creativeSkillDirection}` : ''}
Has User Uploaded Logo/Image: ${hasUserImage} (role: ${intent.userImageRole})
Target Aspect: ${isVertical ? '9:16 Vertical (720x1280)' : width === height ? '1:1 Square' : '16:9 Landscape'}
3D Stage Preference: ${skills.useCinematicThreeJS ? 'HIGH (sculptural WebGL hero stage)' : 'Subtle sculptural accent or rings'}`;

  const models = ['iportal-ai', 'iportal-ai-fast'];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const chatPayload = {
        model: models[attempt % models.length],
        messages: [
          { role: 'system' as const, content: systemPrompt },
          { role: 'user' as const, content: userMsg },
        ],
        temperature: attempt === 0 ? 0.42 : 0.18,
        max_tokens: 2800,
        stream: false,
      };
      const res = await masterRouter.executeChat(
        attempt === 0
          ? { ...chatPayload, response_format: { type: 'json_object' } }
          : chatPayload
      );

      const raw = res?.response?.choices?.[0]?.message?.content?.trim() || '';
      const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?|```/gi, '').trim();
      const sIdx = cleaned.indexOf('{');
      const eIdx = cleaned.lastIndexOf('}');
      if (sIdx < 0 || eIdx <= sIdx) continue;

      const parsed = JSON.parse(cleaned.slice(sIdx, eIdx + 1));
      if (!Array.isArray(parsed?.beats) || parsed.beats.length < 2) continue;

      const validTrans = new Set<HyperTransition>(['iris', 'whip', 'blur-swap', 'colour-flood']);
      const valid3D = new Set<Hyper3DKind>(['none', 'torus_knot', 'crystal', 'globe', 'rings', 'prism']);

      const beats: HyperBeat[] = parsed.beats.slice(0, 8).map((b: any, i: number) => ({
        id: `beat-${i}`,
        role: typeof b?.role === 'string' ? (b.role as HyperBeat['role']) : i === 0 ? 'hook' : 'reveal',
        durationSec: Math.max(2.6, Math.min(8.5, Number(b?.durationSec) || targetSec / parsed.beats.length)),
        transition: validTrans.has(b?.transition) ? b.transition : i % 2 === 0 ? 'iris' : 'whip',
        groundHex: b?.groundHex ? sanitizeColor(b.groundHex, fallback.palette.ground) : undefined,
        narration:
          typeof b?.narration === 'string' && b.narration.trim()
            ? b.narration.trim().slice(0, 220)
            : fallback.beats[Math.min(i, fallback.beats.length - 1)].narration,
        caption: typeof b?.caption === 'string' ? b.caption.trim().slice(0, 160) : undefined,
        photoPrompt: typeof b?.photoPrompt === 'string' && b.photoPrompt.trim() ? b.photoPrompt.trim().slice(0, 180) : undefined,
        html:
          typeof b?.html === 'string' && b.html.trim().length > 12
            ? b.html
            : fallback.beats[Math.min(i, fallback.beats.length - 1)].html,
      }));

      // If user uploaded logo/image, guarantee at least the hook or endcard showcases {{USER_LOGO}}!
      if (hasUserImage && !beats.some((b) => b.html.includes('{{USER_LOGO}}'))) {
        beats[0].html = `<div class="hf-logo-corner" data-hf="logo-settle"><img src="{{USER_LOGO}}" alt="brand" class="hf-user-logo" /></div>${beats[0].html}`;
        beats[beats.length - 1].html = `<div class="hf-logo-frame hf-logo-lg" data-hf="logo-settle"><img src="{{USER_LOGO}}" alt="brand" class="hf-user-logo" /></div>${beats[beats.length - 1].html}`;
      }

      const pal = parsed.palette || {};
      return {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 40) : fallback.title,
        language: intent.language,
        voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
        hero3dKind: valid3D.has(parsed.hero3dKind) ? parsed.hero3dKind : fallback.hero3dKind,
        palette: {
          ground: sanitizeColor(pal.ground, fallback.palette.ground),
          groundAlt: sanitizeColor(pal.groundAlt, fallback.palette.groundAlt),
          ink: sanitizeColor(pal.ink, fallback.palette.ink),
          muted: sanitizeColor(pal.muted, fallback.palette.muted),
          accent: sanitizeColor(pal.accent, fallback.palette.accent),
          accentSoft: sanitizeColor(pal.accentSoft, fallback.palette.accentSoft),
        },
        customCss: typeof parsed.customCss === 'string' ? sanitizeCss(parsed.customCss) : '',
        beats,
      };
    } catch (err: any) {
      console.warn(`[HyperFrames] Attempt ${attempt + 1} planning failed:`, err?.message);
    }
  }

  return fallback;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHyperFramesDocument(params: {
  plan: HyperCompositionPlan;
  width: number;
  height: number;
  totalDuration: number;
  wantsWebGL3D: boolean;
  tokenMap: Record<string, string | null>;
  gsapJs: string;
}): string {
  const { plan, width, height, totalDuration, wantsWebGL3D, tokenMap, gsapJs } = params;
  const isVertical = height > width;
  const scale = Math.min(width / 1280, height / 720);
  const vScale = isVertical ? Math.min(width / 720, height / 1280) : scale;

  // TikTok / Reels / Shorts safe margins from hyperframes vertical.md
  const safeTop = isVertical ? '11%' : '6%';
  const safeBottom = isVertical ? '21%' : '14%';
  const safeSide = isVertical ? '7%' : '6.5%';

  let beatStart = 0;
  const timelineMeta = plan.beats.map((beat, idx) => {
    const start = Number(beatStart.toFixed(3));
    const dur = Number(beat.durationSec.toFixed(3));
    beatStart += dur;
    const words = (beat.caption || beat.narration || '').trim().split(/\s+/).filter(Boolean);
    return {
      idx,
      id: beat.id,
      start,
      duration: dur,
      transition: beat.transition,
      groundHex: beat.groundHex || (idx % 2 === 0 ? plan.palette.ground : plan.palette.groundAlt),
      words,
    };
  });

  const beatsMarkup = plan.beats
    .map((beat, i) => {
      const sanitizedHtml = sanitizeHtmlFragment(beat.html, tokenMap);
      return `<section id="hf-beat-${i}" class="hf-beat clip" data-beat-index="${i}" style="z-index:${10 + i};">${sanitizedHtml}</section>`;
    })
    .join('\n');

  const safeTitle = escapeHtmlText(plan.title);

  return `<!doctype html>
<html lang="${plan.language}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, height=${height}" />
  <title>${safeTitle} — HyperFrames</title>
  <script type="importmap">
    {
      "imports": {
        "three": "https://hf.local/three.module.js",
        "three/core": "https://hf.local/three.core.js"
      }
    }
  </script>
  <style>
    :root {
      --ground: ${plan.palette.ground};
      --ground-alt: ${plan.palette.groundAlt};
      --ink: ${plan.palette.ink};
      --muted: ${plan.palette.muted};
      --accent: ${plan.palette.accent};
      --accent-soft: ${plan.palette.accentSoft};
      --font-sans: "Inter", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background: var(--ground);
      color: var(--ink);
      font-family: var(--font-sans);
      -webkit-font-smoothing: antialiased;
    }
    #hf-root {
      position: relative;
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background-color: var(--ground);
      isolation: isolate;
    }
    #hf-bg-mesh {
      position: absolute;
      inset: -15%;
      z-index: 1;
      background-image:
        radial-gradient(45% 45% at 22% 24%, var(--accent-soft), transparent 65%),
        radial-gradient(50% 50% at 80% 74%, var(--accent-soft), transparent 68%),
        radial-gradient(65% 55% at 50% 10%, rgba(255,255,255,0.06), transparent 65%);
      pointer-events: none;
    }
    #hf-3d {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 2;
      pointer-events: none;
      opacity: 0.72;
    }
    #hf-grain {
      position: absolute;
      inset: 0;
      z-index: 90;
      opacity: 0.22;
      pointer-events: none;
      background-image: radial-gradient(circle at 50% 50%, transparent 55%, rgba(0, 0, 0, 0.58) 100%);
    }
    .hf-beat {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      max-width: 100%;
      overflow: hidden;
      padding: ${safeTop} ${safeSide} ${safeBottom} ${safeSide};
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      opacity: 0;
      visibility: hidden;
      will-change: transform, opacity, clip-path;
    }
    .hf-beat * {
      max-width: 100%;
      overflow-wrap: break-word;
      word-wrap: break-word;
    }
    .hf-center-stack {
      width: 100%;
      max-width: ${isVertical ? '610px' : '980px'};
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: ${Math.round(22 * vScale)}px;
    }
    .hf-split-cols {
      width: 100%;
      display: grid;
      grid-template-columns: ${isVertical ? '1fr' : '1.05fr 0.95fr'};
      gap: ${Math.round(28 * vScale)}px;
      align-items: center;
    }
    .hf-display {
      font-size: ${Math.round((isVertical ? 58 : 74) * vScale)}px;
      font-weight: 800;
      line-height: 1.06;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .hf-title {
      font-size: ${Math.round((isVertical ? 40 : 50) * vScale)}px;
      font-weight: 800;
      line-height: 1.12;
      letter-spacing: -0.025em;
      color: var(--ink);
    }
    .hf-sub {
      font-size: ${Math.round((isVertical ? 25 : 28) * vScale)}px;
      font-weight: 500;
      line-height: 1.42;
      color: var(--muted);
      max-width: 90%;
    }
    .hf-badge, .hf-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: ${Math.round(10 * vScale)}px ${Math.round(20 * vScale)}px;
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
      color: var(--accent);
      font-size: ${Math.round((isVertical ? 16 : 18) * vScale)}px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .hf-cta-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      white-space: normal;
      max-width: 90%;
      padding: ${Math.round(16 * vScale)}px ${Math.round(34 * vScale)}px;
      border-radius: 999px;
      background: var(--accent);
      color: #0b0f17;
      font-size: ${Math.round((isVertical ? 22 : 24) * vScale)}px;
      font-weight: 800;
      letter-spacing: -0.01em;
      box-shadow: 0 18px 44px -10px var(--accent-soft);
    }
    .hf-logo-frame {
      width: ${Math.round((isVertical ? 156 : 170) * vScale)}px;
      height: ${Math.round((isVertical ? 156 : 170) * vScale)}px;
      border-radius: 32px;
      padding: 16px;
      background: rgba(15, 23, 42, 0.72);
      border: 1.5px solid rgba(255, 255, 255, 0.22);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.38);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hf-logo-frame.hf-logo-lg {
      width: ${Math.round((isVertical ? 210 : 220) * vScale)}px;
      height: ${Math.round((isVertical ? 210 : 220) * vScale)}px;
    }
    .hf-logo-corner {
      margin-bottom: ${Math.round(14 * vScale)}px;
      display: inline-flex;
      padding: 10px 14px;
      border-radius: 20px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.2);
    }
    .hf-user-logo {
      max-width: 100%;
      max-height: ${Math.round(180 * vScale)}px;
      object-fit: contain;
      border-radius: 18px;
      display: block;
    }
    .hf-showcase-card {
      position: relative;
      width: 100%;
      min-height: ${Math.round((isVertical ? 540 : 400) * vScale)}px;
      height: auto;
      max-height: ${isVertical ? '780px' : '500px'};
      flex-shrink: 0;
      border-radius: 28px;
      overflow: hidden;
      border: 1.5px solid rgba(255, 255, 255, 0.16);
      background: rgba(10, 16, 30, 0.38);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      box-shadow: 0 32px 72px rgba(0, 0, 0, 0.36);
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: ${Math.round(34 * vScale)}px;
      text-align: center;
    }
    .hf-showcase-card:has(> img.hf-photo-cover) {
      height: ${isVertical ? '760px' : '480px'};
      background: var(--ground-alt);
      justify-content: flex-end;
      text-align: left;
    }
    .hf-photo-cover {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      z-index: 1;
    }
    .hf-card-scrim {
      position: absolute;
      inset: 0;
      z-index: 2;
      background: linear-gradient(180deg, rgba(6,10,18,0.12) 0%, rgba(6,10,18,0.45) 45%, rgba(6,10,18,0.92) 100%);
    }
    .hf-card-body {
      position: relative;
      z-index: 3;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 14px;
    }
    .hf-bento {
      width: 100%;
      display: grid;
      grid-template-columns: ${isVertical ? '1fr' : 'repeat(3, 1fr)'};
      gap: ${Math.round(18 * vScale)}px;
    }
    .hf-bento-item {
      padding: ${Math.round(24 * vScale)}px;
      border-radius: 24px;
      background: rgba(15, 23, 42, 0.74);
      border: 1px solid rgba(255, 255, 255, 0.16);
      display: flex;
      flex-direction: column;
      gap: 10px;
      text-align: left;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.28);
    }
    .hf-bento-item strong {
      font-size: ${Math.round((isVertical ? 24 : 26) * vScale)}px;
      color: var(--ink);
      line-height: 1.25;
    }
    .hf-bento-item .hf-title,
    .hf-bento-item h2,
    .hf-bento-item h3 {
      font-size: ${Math.round((isVertical ? 30 : 28) * vScale)}px;
      line-height: 1.18;
      letter-spacing: -0.02em;
      word-break: normal;
      overflow-wrap: break-word;
      hyphens: none;
    }
    .hf-kpi {
      font-size: ${Math.round((isVertical ? 34 : 42) * vScale)}px;
      font-weight: 800;
      color: var(--accent);
      letter-spacing: -0.03em;
    }
    .hf-quote-box {
      padding: ${Math.round(36 * vScale)}px;
      border-left: 5px solid var(--accent);
      background: rgba(255, 255, 255, 0.05);
      border-radius: 0 24px 24px 0;
      text-align: left;
    }
    .hf-mask-line {
      display: block;
      overflow: hidden;
    }
    .hf-mask-line > span {
      display: inline-block;
      will-change: transform, opacity;
    }
    .hf-slot-window {
      display: inline-block;
      height: 1.25em;
      overflow: hidden;
      vertical-align: bottom;
      color: var(--accent);
      padding: 0 8px;
      border-radius: 10px;
      background: var(--accent-soft);
    }
    .hf-slot-reel {
      display: flex;
      flex-direction: column;
      will-change: transform;
    }
    #hf-brand-watermark {
      position: absolute;
      top: ${isVertical ? '3.5%' : '3.5%'};
      right: 5%;
      z-index: 80;
      font-size: ${Math.round(14 * vScale)}px;
      font-weight: 700;
      letter-spacing: 0.08em;
      opacity: 0.52;
      color: var(--ink);
      pointer-events: none;
    }
    #hf-captions {
      position: absolute;
      left: 7%;
      right: 7%;
      bottom: ${isVertical ? '6.5%' : '4%'};
      z-index: 85;
      display: flex;
      justify-content: center;
      pointer-events: none;
    }
    #hf-caption-pill {
      display: inline-flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px;
      padding: ${Math.round(10 * vScale)}px ${Math.round(16 * vScale)}px;
      border-radius: 16px;
      background: rgba(7, 10, 18, 0.88);
      border: 1px solid rgba(255, 255, 255, 0.16);
      max-width: ${isVertical ? '620px' : '900px'};
      text-align: center;
    }
    .hf-cap-word {
      font-size: ${Math.round((isVertical ? 22 : 23) * vScale)}px;
      font-weight: 700;
      line-height: 1.3;
      color: rgba(226, 232, 240, 0.62);
      padding: 1px 5px;
      border-radius: 6px;
      transition: none;
    }
    .hf-cap-word.done { color: #f8fafc; }
    .hf-cap-word.active {
      background: var(--accent);
      color: #0b0f17;
    }
    ${plan.customCss || ''}
  </style>
</head>
<body>
  <div id="hf-root" data-composition-id="main" data-width="${width}" data-height="${height}" data-duration="${totalDuration}">
    <div id="hf-bg-mesh"></div>
    <canvas id="hf-3d"></canvas>
    ${beatsMarkup}
    <div id="hf-brand-watermark">ai.iportal.uz</div>
    <div id="hf-captions"><div id="hf-caption-pill"></div></div>
    <div id="hf-grain"></div>
  </div>

  <script>${gsapJs}</script>
  <script type="module">
    import * as THREE from 'three';

    const HERO_3D_KIND = ${JSON.stringify(plan.hero3dKind)};
    const USE_WEBGL_3D = ${JSON.stringify(wantsWebGL3D)};
    const ACCENT_HEX = ${JSON.stringify(plan.palette.accent)};
    const TOTAL_DURATION = ${totalDuration};
    const BEATS = ${JSON.stringify(timelineMeta)};

    // Deterministic 3D / Orbital Stage powered by threejs-cinematic-scenes skill defaults
    // (ACESFilmic tone mapping, 13deg golden-hour warm sun key behind hero + cool shadow rim + FogExp2)
    let render3D = null;
    try {
      const canvas = document.getElementById('hf-3d');
      if (HERO_3D_KIND !== 'none' && USE_WEBGL_3D) {
        const w3d = Math.max(320, Math.round(${width} * 0.56));
        const h3d = Math.max(320, Math.round(${height} * 0.56));
        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(w3d, h3d, false);
        renderer.setPixelRatio(1);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.18;

        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(new THREE.Color(${JSON.stringify(plan.palette.ground)}), 0.055);
        const isVert3D = ${height} > ${width};
        const baseDist = isVert3D ? 8.8 : 6.4;
        const camera = new THREE.PerspectiveCamera(34, ${width} / ${height}, 0.1, 100);
        camera.position.set(0, 0.25, baseDist);

        // 13-degree golden hour sun behind hero + cool sky shadow rim (from threejs-cinematic-scenes)
        const sunKey = new THREE.DirectionalLight(0xffc278, 2.5);
        sunKey.position.set(3.2, 1.4, -4.2);
        scene.add(sunKey);

        const coolRim = new THREE.DirectionalLight(0x99abbf, 1.65);
        coolRim.position.set(-4.5, 3.0, 4.0);
        scene.add(coolRim);

        const accentLight = new THREE.PointLight(new THREE.Color(ACCENT_HEX), 2.4, 18);
        accentLight.position.set(0, -1.2, 3.2);
        scene.add(accentLight);

        const amb = new THREE.AmbientLight(0xdbeafe, 0.32);
        scene.add(amb);

        const heroGroup = new THREE.Group();
        scene.add(heroGroup);

        // Soft-knee metalness/roughness to avoid blown glints (threejs-cinematic-scenes hero-materials.md)
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(ACCENT_HEX),
          roughness: 0.54,
          metalness: 0.56,
        });
        const wireMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(ACCENT_HEX),
          wireframe: true,
          transparent: true,
          opacity: 0.28,
        });

        if (HERO_3D_KIND === 'torus_knot') {
          heroGroup.add(new THREE.Mesh(new THREE.TorusKnotGeometry(1.15, 0.32, 64, 16), mat));
        } else if (HERO_3D_KIND === 'crystal') {
          heroGroup.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 0), mat));
          heroGroup.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.78, 1), wireMat));
        } else if (HERO_3D_KIND === 'globe') {
          heroGroup.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 2), wireMat));
          heroGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 20), mat));
        } else if (HERO_3D_KIND === 'prism') {
          heroGroup.add(new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), mat));
        } else {
          for (let r = 0; r < 3; r++) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15 + r * 0.42, 0.035, 12, 48), r % 2 === 0 ? mat : wireMat);
            ring.rotation.x = r * 0.65;
            ring.rotation.y = r * 0.42;
            heroGroup.add(ring);
          }
        }

        render3D = (t) => {
          heroGroup.rotation.y = t * 0.32;
          heroGroup.rotation.x = Math.sin(t * 0.38) * 0.18;
          heroGroup.position.y = Math.sin(t * 0.65) * 0.12;
          // Filmic slow dolly push + operator micro-sway
          camera.position.z = baseDist - (t / Math.max(1, TOTAL_DURATION)) * 0.95;
          camera.position.x = Math.sin(t * 0.42) * 0.08;
          camera.lookAt(0, 0, 0);
          accentLight.position.x = Math.cos(t * 0.55) * 3.4;
          renderer.render(scene, camera);
        };
      } else if (HERO_3D_KIND !== 'none') {
        // Ultra-fast deterministic 2D Canvas orbital wireframe + parallax bokeh (<3ms/frame!)
        canvas.width = ${width};
        canvas.height = ${height};
        const c2d = canvas.getContext('2d');
        const pts = Array.from({ length: 28 }, (_, i) => ({
          x: ((Math.sin(i * 19.3) * 43758.5) % 1 + 1) % 1,
          y: ((Math.sin(i * 73.7) * 19283.4) % 1 + 1) % 1,
          r: 1.5 + (i % 4) * 1.1,
          sp: 0.04 + (i % 5) * 0.015,
        }));
        render3D = (t) => {
          if (!c2d) return;
          c2d.clearRect(0, 0, ${width}, ${height});
          c2d.save();
          const cx = ${width} * 0.5, cy = ${height} * 0.46;
          c2d.strokeStyle = ACCENT_HEX;
          for (let k = 0; k < 3; k++) {
            c2d.globalAlpha = 0.14 - k * 0.03;
            c2d.lineWidth = 1.5;
            c2d.beginPath();
            const rx = Math.min(${width}, ${height}) * (0.28 + k * 0.11);
            const ry = rx * (0.52 + 0.08 * Math.sin(t * 0.4 + k));
            c2d.ellipse(cx, cy, rx, ry, t * (k % 2 === 0 ? 0.12 : -0.09) + k * 0.5, 0, Math.PI * 2);
            c2d.stroke();
          }
          c2d.fillStyle = ACCENT_HEX;
          pts.forEach((pt, idx) => {
            const px = ((pt.x + t * pt.sp * 0.15) % 1) * ${width};
            const py = (((pt.y - t * pt.sp * 0.25) % 1) + 1) % 1 * ${height};
            c2d.globalAlpha = 0.22 + 0.18 * Math.sin(t * 1.4 + idx);
            c2d.beginPath();
            c2d.arc(px, py, pt.r, 0, Math.PI * 2);
            c2d.fill();
          });
          c2d.restore();
        };
      }
    } catch (e) {
      console.warn('3D fallback:', e);
    }

    // Build GSAP Master Timeline strictly paused at 0
    const tl = gsap.timeline({ paused: true });

    // Ambient continuous slow background drift across entire film
    tl.fromTo(
      '#hf-bg-mesh',
      { xPercent: -4, yPercent: -3, scale: 1.0 },
      { xPercent: 4, yPercent: 3, scale: 1.08, duration: TOTAL_DURATION, ease: 'none' },
      0
    );

    // Annotate mask-rise elements & slot-roll widgets deterministically (double-escaped regex!)
    document.querySelectorAll('[data-hf="mask-rise"]').forEach((el) => {
      const text = (el.textContent || '').trim();
      if (!text) return;
      const words = text.split(/\\s+/);
      el.setAttribute('aria-label', text);
      el.innerHTML = words
        .map((w) => '<span class="hf-mask-line" style="display:inline-block;margin-right:0.24em;"><span>' + w + '</span></span>')
        .join('');
    });

    document.querySelectorAll('[data-hf="slot-roll"]').forEach((el) => {
      const rawWords = el.getAttribute('data-words') || el.textContent || 'Studio|Craft|Motion';
      const items = rawWords.split('|').map((s) => s.trim()).filter(Boolean);
      if (!items.length) return;
      el.classList.add('hf-slot-window');
      el.innerHTML = '<span class="hf-slot-reel">' + items.map((w) => '<span>' + w + '</span>').join('') + '</span>';
    });

    BEATS.forEach((beat, bIdx) => {
      const beatEl = document.getElementById('hf-beat-' + bIdx);
      if (!beatEl) return;
      const t0 = beat.start;
      const dur = beat.duration;

      // Ground colour-flood morph
      if (beat.groundHex) {
        tl.to('#hf-root', { backgroundColor: beat.groundHex, duration: Math.min(0.6, dur * 0.25), ease: 'power2.inOut' }, Math.max(0, t0 - 0.1));
      }

      // Transition IN (immediateRender: false on ALL beats > 0 so Beat N NEVER bleeds onto Frame 0!)
      const isLaterBeat = bIdx > 0;
      if (bIdx === 0) {
        tl.set(beatEl, { autoAlpha: 1, opacity: 1, display: 'flex' }, 0);
      } else if (beat.transition === 'iris') {
        tl.fromTo(
          beatEl,
          { autoAlpha: 1, clipPath: 'circle(0% at 50% 50%)', immediateRender: false },
          { autoAlpha: 1, clipPath: 'circle(140% at 50% 50%)', duration: 0.48, ease: 'power3.out', immediateRender: false },
          t0
        );
      } else if (beat.transition === 'whip') {
        tl.fromTo(
          beatEl,
          { autoAlpha: 1, xPercent: 18, opacity: 0.25, immediateRender: false },
          { autoAlpha: 1, xPercent: 0, opacity: 1, duration: 0.36, ease: 'expo.out', immediateRender: false },
          t0
        );
      } else {
        tl.fromTo(
          beatEl,
          { autoAlpha: 0, scale: 0.95, y: 18, immediateRender: false },
          { autoAlpha: 1, scale: 1, y: 0, duration: 0.38, ease: 'power4.out', immediateRender: false },
          t0
        );
      }

      // Per-element choreographed animations (delayed slightly so transitions clear; beat 0 starts near t=0.05)
      const elemBase = bIdx === 0 ? 0.06 : t0 + 0.14;

      beatEl.querySelectorAll('[data-hf="logo-settle"]').forEach((el) => {
        tl.fromTo(
          el,
          { opacity: bIdx === 0 ? 0.85 : 0, scale: 0.88, y: 12, immediateRender: !isLaterBeat },
          { opacity: 1, scale: 1.04, y: 0, duration: 0.42, ease: 'power3.out', immediateRender: !isLaterBeat },
          elemBase
        );
        tl.to(el, { scale: 1, duration: 0.18, ease: 'power2.out', immediateRender: false }, elemBase + 0.42);
      });

      beatEl.querySelectorAll('[data-hf="mask-rise"]').forEach((el, k) => {
        const spans = el.querySelectorAll('.hf-mask-line > span');
        if (spans.length) {
          tl.fromTo(
            spans,
            { yPercent: 108, opacity: bIdx === 0 ? 0.9 : 0, immediateRender: !isLaterBeat },
            { yPercent: 0, opacity: 1, duration: 0.48, stagger: 0.055, ease: 'expo.out', immediateRender: !isLaterBeat },
            elemBase + k * 0.08
          );
        }
      });

      beatEl.querySelectorAll('[data-hf="blur-slide"]').forEach((el, k) => {
        tl.fromTo(
          el,
          { opacity: bIdx === 0 ? 0.82 : 0, y: 24, scale: 0.97, immediateRender: !isLaterBeat },
          { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: 'power4.out', immediateRender: !isLaterBeat },
          elemBase + 0.06 + k * 0.07
        );
      });

      beatEl.querySelectorAll('[data-hf="marker-wipe"]').forEach((el, k) => {
        tl.fromTo(
          el,
          { scaleX: 0.15, opacity: 0, transformOrigin: 'left center', immediateRender: !isLaterBeat },
          { scaleX: 1, opacity: 1, duration: 0.45, ease: 'back.out(1.4)', immediateRender: !isLaterBeat },
          elemBase + 0.2 + k * 0.08
        );
      });

      beatEl.querySelectorAll('[data-hf="bento-deal"]').forEach((grid) => {
        const cards = grid.children;
        if (cards && cards.length) {
          tl.fromTo(
            cards,
            { opacity: 0, y: 36, scale: 0.9, immediateRender: !isLaterBeat },
            { opacity: 1, y: 0, scale: 1, duration: 0.44, stagger: { each: 0.09, ease: 'power2.in' }, ease: 'expo.out', immediateRender: !isLaterBeat },
            elemBase + 0.05
          );
        }
      });

      beatEl.querySelectorAll('[data-hf="slot-roll"]').forEach((el) => {
        const reel = el.querySelector('.hf-slot-reel');
        const count = reel ? reel.children.length : 0;
        if (reel && count > 1) {
          const stepDur = Math.max(0.45, (dur - 0.9) / count);
          for (let s = 1; s < count; s++) {
            tl.to(
              reel,
              { yPercent: -(s * 100) / count, duration: 0.42, ease: 'back.out(1.2)', immediateRender: false },
              elemBase + 0.35 + (s - 1) * stepDur
            );
          }
        }
      });

      beatEl.querySelectorAll('[data-hf="count-up"]').forEach((el) => {
        const target = parseFloat(el.getAttribute('data-target') || '100') || 100;
        const suffix = el.getAttribute('data-suffix') || '%';
        const state = { v: Math.round(target * 0.2) };
        tl.to(
          state,
          {
            v: target,
            duration: 0.72,
            ease: 'power3.out',
            immediateRender: false,
            onUpdate: () => { el.textContent = Math.round(state.v) + suffix; },
          },
          elemBase + 0.06
        );
      });

      // Clean exit for non-final beats (40-50% shorter than entrances per motion.md!)
      if (bIdx < BEATS.length - 1) {
        const exitAt = t0 + dur - 0.25;
        tl.to(beatEl, { autoAlpha: 0, scale: 1.03, y: -12, duration: 0.24, ease: 'power3.in', immediateRender: false }, exitAt);
      }
    });

    const capPill = document.getElementById('hf-caption-pill');
    const capWrap = document.getElementById('hf-captions');
    let lastCapKey = '';
    function updateCaptions(t, activeBeatIdx) {
      const activeBeat = BEATS[activeBeatIdx];
      if (!activeBeat || !activeBeat.words || !activeBeat.words.length) {
        if (lastCapKey !== 'none') {
          capWrap.style.display = 'none';
          lastCapKey = 'none';
        }
        return;
      }
      const localP = Math.max(0, Math.min(1, (t - activeBeat.start) / Math.max(0.4, activeBeat.duration)));
      const activeIdx = Math.min(activeBeat.words.length - 1, Math.floor(localP * 1.08 * activeBeat.words.length));
      const winSize = ${isVertical ? 8 : 11};
      const winStart = Math.floor(activeIdx / winSize) * winSize;
      const capKey = activeBeatIdx + ':' + winStart + ':' + activeIdx;
      if (capKey === lastCapKey) return;
      lastCapKey = capKey;

      capWrap.style.display = 'flex';
      const slice = activeBeat.words.slice(winStart, winStart + winSize);
      capPill.innerHTML = slice
        .map((w, j) => {
          const absIdx = winStart + j;
          const cls = absIdx === activeIdx ? 'hf-cap-word active' : absIdx < activeIdx ? 'hf-cap-word done' : 'hf-cap-word';
          return '<span class="' + cls + '">' + w.replace(/</g, '&lt;') + '</span>';
        })
        .join('');
    }

    window.__timelines = { main: tl };
    window.__hfSeek = (t) => {
      const clamped = Math.max(0, Math.min(TOTAL_DURATION, t));
      let activeIdx = BEATS.length - 1;
      for (let i = 0; i < BEATS.length; i++) {
        if (clamped >= BEATS[i].start && clamped < BEATS[i].start + BEATS[i].duration) {
          activeIdx = i;
          break;
        }
      }
      for (let i = 0; i < BEATS.length; i++) {
        const el = document.getElementById('hf-beat-' + i);
        if (el) el.style.display = i === activeIdx ? 'flex' : 'none';
      }
      tl.seek(clamped, false);
      updateCaptions(clamped, activeIdx);
      if (render3D) render3D(clamped);
    };
    window.__hfSeek(0);
    window.__hfReady = true;
  </script>
</body>
</html>`;
}

export async function generateHyperFramesVideo(params: {
  jobId: string;
  prompt: string;
  aspectRatio: VideoAspectRatio;
  duration: number;
  width: number;
  height: number;
  withAudio: boolean;
  imageUrl?: string;
  imageDataUrl?: string;
  intent: VideoConsumerIntent;
  videoDir: string;
  onProgress?: (progress: number, stage: string) => void;
}): Promise<{
  localPath: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  engine: string;
  appliedSkills: string[];
}> {
  const {
    jobId,
    prompt,
    duration,
    width,
    height,
    withAudio,
    imageUrl,
    imageDataUrl,
    intent,
    videoDir,
    onProgress,
  } = params;

  const outW = width % 2 === 0 ? width : width - 1;
  const outH = height % 2 === 0 ? height : height - 1;
  const fps = 24;

  const skillsSummary = selectVideoSkillsContext(intent);
  const { gsapJs, threeModuleJs, threeCoreJs } = getBundledRuntimeScripts();

  onProgress?.(20, 'HyperFrames Pro skillari asosida ssenariy va HTML5 sahna tuzilmoqda...');
  const userLogoUri = await resolveUserImageDataUri(imageUrl, imageDataUrl);

  const plan = await planHyperFramesComposition({
    prompt,
    intent,
    hasUserImage: Boolean(userLogoUri),
    targetSec: Math.min(Math.max(duration || 16, 8), 35),
    width: outW,
    height: outH,
  });

  onProgress?.(32, 'Sahna rasmlari va vizual aktivlar tayyorlanmoqda...');
  const photoTokens: Record<string, string | null> = {
    '{{USER_LOGO}}': userLogoUri,
  };

  // Collect up to 3 distinct photoPrompts cleanly
  const photoJobs: { token: string; prompt: string; idx: number }[] = [];
  plan.beats.forEach((b, i) => {
    if (b.photoPrompt && photoJobs.length < 3) {
      photoJobs.push({ token: `{{PHOTO_${photoJobs.length}}}`, prompt: b.photoPrompt, idx: i });
    }
  });
  await Promise.all(
    photoJobs.map(async (pj) => {
      const uri = await fetchAIPhotoDataUri(pj.prompt, outW, outH, 2400 + pj.idx * 73);
      photoTokens[pj.token] = uri;
    })
  );

  // Audio synthesis runs cleanly first so beat durations automatically match natural speech timing!
  let audioPath: string | null = null;
  let hasAudio = false;
  if (withAudio) {
    onProgress?.(44, 'Ovozli diktor va ShotCraft SFX/Audio miks qilinmoqda...');
    const audioTiming: AudioSceneTiming[] = plan.beats.map((b) => ({
      title: plan.title,
      narration: b.narration,
      durationSec: b.durationSec,
    }));
    const audioRes = await synthesizeStudioAudioMix({
      scenes: audioTiming,
      language: plan.language,
      voiceGender: plan.voiceGender,
      videoDir,
      jobId,
    });
    audioTiming.forEach((t, i) => {
      plan.beats[i].durationSec = t.durationSec;
    });
    audioPath = audioRes.audioPath;
    hasAudio = audioRes.hasAudio;
  }

  const totalDuration = Number(plan.beats.reduce((acc, b) => acc + b.durationSec, 0).toFixed(2));
  const totalFrames = Math.max(24, Math.round(totalDuration * fps));

  const htmlDoc = buildHyperFramesDocument({
    plan,
    width: outW,
    height: outH,
    totalDuration,
    wantsWebGL3D: skillsSummary.useCinematicThreeJS && plan.hero3dKind !== 'none',
    tokenMap: photoTokens,
    gsapJs,
  });

  onProgress?.(54, `HyperFrames Chromium + WebGL (${totalDuration}s, ${outW}×${outH}) ishga tushmoqda...`);
  const browser = await getSharedChromiumBrowser();
  const context = await browser.newContext({
    viewport: { width: outW, height: outH },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  try {
    // Hermetic local route interceptor for Three.js ES modules; abort external fetches
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url === 'https://hf.local/three.module.js') {
        return route.fulfill({ status: 200, contentType: 'application/javascript', body: threeModuleJs });
      }
      if (url === 'https://hf.local/three.core.js') {
        return route.fulfill({ status: 200, contentType: 'application/javascript', body: threeCoreJs });
      }
      if (url.startsWith('data:') || url.startsWith('about:')) {
        return route.continue();
      }
      return route.abort();
    });

    await page.setContent(htmlDoc, { waitUntil: 'load', timeout: 25000 });
    await page.waitForFunction(() => (window as any).__hfReady === true, { timeout: 15000 });

    // Pre-render Frame 0 validation (verifies non-blank start & healthy timeline)
    const cdp = await context.newCDPSession(page);
    const frame0Check = (await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 90,
      optimizeForSpeed: true,
    })) as { data: string };
    const f0Buf = Buffer.from(frame0Check.data, 'base64');
    if (f0Buf.byteLength < 1500) {
      throw new Error('HyperFrames Frame 0 pixel buffer too small (likely blank frame)');
    }
    if (pageErrors.length > 0) {
      throw new Error(`HyperFrames pageerror: ${pageErrors[0]}`);
    }

    const outputPath = path.join(/*turbopackIgnore: true*/ videoDir, `${jobId}.mp4`);
    const ffmpegArgs = [
      '-y',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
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
      '20',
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
        else reject(new Error(`FFmpeg HyperFrames exited ${code}: ${stderrTail}`));
      });
    });

    for (let f = 0; f < totalFrames; f++) {
      const tSec = (f / totalFrames) * totalDuration;
      await page.evaluate((t: number) => {
        (window as any).__hfSeek(t);
      }, tSec);

      const shot = (await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 94,
        optimizeForSpeed: true,
      })) as { data: string };

      const frameBuf = Buffer.from(shot.data, 'base64');
      const ok = ffmpegProc.stdin.write(frameBuf);
      if (!ok) {
        await new Promise<void>((res) => ffmpegProc.stdin.once('drain', res));
      }

      if (f % 36 === 0) {
        const pct = 56 + Math.round((f / totalFrames) * 38);
        onProgress?.(pct, `HyperFrames Pro render: ${f}/${totalFrames} kadr (${tSec.toFixed(1)}s)...`);
      }
    }

    ffmpegProc.stdin.end();
    await ffExit;

    if (audioPath && fs.existsSync(/*turbopackIgnore: true*/ audioPath)) {
      try { fs.unlinkSync(/*turbopackIgnore: true*/ audioPath); } catch {}
    }

    onProgress?.(98, 'HyperFrames video fayli saqlanmoqda...');
    return {
      localPath: outputPath,
      duration: totalDuration,
      width: outW,
      height: outH,
      hasAudio,
      engine: `Iportal HyperFrames Pro (${skillsSummary.appliedSkills.slice(0, 4).join(' + ')})`,
      appliedSkills: skillsSummary.appliedSkills,
    };
  } finally {
    await page.close().catch(() => {});
    await context.close().catch(() => {});
    scheduleBrowserIdleShutdown();
  }
}
