import fs from 'fs';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import { masterRouter } from '../core/router';
import { generateSpeech } from './audioService';
import type { VideoAspectRatio } from './videoService';

export type CodedThemeId =
  | 'cyber-emerald'
  | 'royal-indigo'
  | 'sunset-gold'
  | 'midnight-neon'
  | 'ocean-cyan';

export type CodedParticleStyle = 'stars' | 'grid' | 'waves' | 'orbit' | 'bokeh';

export type CodedSceneType =
  | 'hero_title'
  | 'stat_cards'
  | 'bar_chart'
  | 'timeline_steps'
  | 'orbit_diagram'
  | 'code_terminal'
  | 'cta_outro';

export interface CodedScene {
  type: CodedSceneType;
  badge?: string;
  title: string;
  subtitle?: string;
  narration?: string;
  durationSec: number;
  stats?: { label: string; value: number; prefix?: string; suffix?: string }[];
  bars?: { label: string; value: number; display?: string }[];
  steps?: string[];
  nodes?: string[];
  codeLines?: string[];
}

export interface CodedVideoPlan {
  theme: CodedThemeId;
  particleStyle: CodedParticleStyle;
  language: 'uz' | 'ru' | 'en';
  voiceGender: 'female' | 'male';
  scenes: CodedScene[];
}

interface ThemePalette {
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
}

const THEMES: Record<CodedThemeId, ThemePalette> = {
  'cyber-emerald': {
    bg1: '#040b0e',
    bg2: '#071b1c',
    bg3: '#0c2724',
    primary: '#00d68f',
    secondary: '#38bdf8',
    accent: '#a7f3d0',
    text: '#f8fafc',
    mutedText: '#94a3b8',
    cardBg: 'rgba(15, 32, 34, 0.72)',
    cardBorder: 'rgba(0, 214, 143, 0.34)',
  },
  'royal-indigo': {
    bg1: '#07071a',
    bg2: '#111036',
    bg3: '#1e1b4b',
    primary: '#818cf8',
    secondary: '#c084fc',
    accent: '#e0e7ff',
    text: '#ffffff',
    mutedText: '#a5b4fc',
    cardBg: 'rgba(24, 22, 62, 0.74)',
    cardBorder: 'rgba(129, 140, 248, 0.38)',
  },
  'sunset-gold': {
    bg1: '#12080a',
    bg2: '#231015',
    bg3: '#2e1612',
    primary: '#f59e0b',
    secondary: '#fb7185',
    accent: '#fde68a',
    text: '#fffbeb',
    mutedText: '#fdba74',
    cardBg: 'rgba(42, 18, 22, 0.74)',
    cardBorder: 'rgba(245, 158, 11, 0.38)',
  },
  'midnight-neon': {
    bg1: '#050510',
    bg2: '#0b0c22',
    bg3: '#150c2b',
    primary: '#22d3ee',
    secondary: '#f472b6',
    accent: '#a5f3fc',
    text: '#f8fafc',
    mutedText: '#94a3b8',
    cardBg: 'rgba(16, 18, 42, 0.76)',
    cardBorder: 'rgba(34, 211, 238, 0.38)',
  },
  'ocean-cyan': {
    bg1: '#03101c',
    bg2: '#062038',
    bg3: '#0a2d4a',
    primary: '#0ea5e9',
    secondary: '#2dd4bf',
    accent: '#bae6fd',
    text: '#f0f9ff',
    mutedText: '#7dd3fc',
    cardBg: 'rgba(8, 34, 58, 0.74)',
    cardBorder: 'rgba(14, 165, 233, 0.38)',
  },
};

let fontsRegistered = false;
let sansFamily = 'sans-serif';
let monoFamily = 'monospace';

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
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t);
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

function font(weight: number | 'bold' | 'normal', px: number, mono = false): string {
  const family = mono ? `"${monoFamily}", monospace` : `"${sansFamily}", sans-serif`;
  return `${weight} ${Math.max(10, Math.round(px))}px ${family}`;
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
        // Fill remaining words onto last line, truncating gently if huge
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
  const hasCyrillic = /[а-яА-ЯёЁўқғҳ]/.test(text);
  const hasUzCyrillic = /[ўқғҳЎҚҒҲ]/.test(text);
  if (hasUzCyrillic) return 'uz';
  if (hasCyrillic) return 'ru';
  if (/[oʻgʻʻ']|\b(va|uchun|bilan|haqida|yarat|qil|soniya|daqiqa|o‘zbek|toshkent|samarqand|biznes|kod)\b/i.test(text)) {
    return 'uz';
  }
  return 'en';
}

function buildFallbackCodedPlan(prompt: string, durationSec: number): CodedVideoPlan {
  const lang = detectLanguageSimple(prompt);
  const clampedTotal = Math.max(5, Math.min(120, Math.round(durationSec)));
  const sceneCount = clampedTotal <= 8 ? 2 : clampedTotal <= 16 ? 3 : clampedTotal <= 30 ? 5 : clampedTotal <= 55 ? 7 : 10;
  const perScene = Number((clampedTotal / sceneCount).toFixed(2));
  const cleanTitle = prompt.slice(0, 56).trim() || 'iportal AI Motion';

  const scenes: CodedScene[] = [];
  const types: CodedSceneType[] = [
    'hero_title',
    'stat_cards',
    'timeline_steps',
    'bar_chart',
    'orbit_diagram',
    'code_terminal',
    'cta_outro',
  ];

  for (let i = 0; i < sceneCount; i++) {
    const type: CodedSceneType =
      i === 0 ? 'hero_title' : i === sceneCount - 1 ? 'cta_outro' : types[1 + ((i - 1) % (types.length - 2))];

    if (type === 'hero_title') {
      scenes.push({
        type: 'hero_title',
        badge: 'AI MOTION STUDIO',
        title: cleanTitle,
        subtitle:
          lang === 'ru'
            ? 'Автоматическая кодовая анимация нового поколения'
            : lang === 'en'
            ? 'Next-generation programmatic motion video'
            : 'Kod orqali yaratilgan zamonaviy animatsion video',
        narration:
          lang === 'ru'
            ? `${cleanTitle}. Давайте рассмотрим ключевые факты.`
            : lang === 'en'
            ? `${cleanTitle}. Let us explore the key highlights.`
            : `${cleanTitle}. Keling, asosiy jihatlarni ko‘rib chiqamiz.`,
        durationSec: perScene,
      });
    } else if (type === 'stat_cards') {
      scenes.push({
        type: 'stat_cards',
        badge: lang === 'uz' ? 'KO‘RSATKICHLAR' : lang === 'ru' ? 'ПОКАЗАТЕЛИ' : 'KEY METRICS',
        title: lang === 'uz' ? 'Asosiy o‘sish sur’ati' : lang === 'ru' ? 'Динамика роста' : 'Performance & Growth',
        stats: [
          { label: lang === 'uz' ? 'Tezlik' : 'Speed', value: 10, suffix: 'x' },
          { label: lang === 'uz' ? 'Aniqlik' : 'Accuracy', value: 99, suffix: '%' },
          { label: lang === 'uz' ? 'Samaradorlik' : 'Efficiency', value: 340, prefix: '+', suffix: '%' },
        ],
        narration:
          lang === 'uz'
            ? 'Tezlik o‘n barobar oshdi, samaradorlik uch yuz qirq foizga yetdi.'
            : lang === 'ru'
            ? 'Скорость выросла в десять раз, эффективность достигла максимума.'
            : 'Speed increased tenfold with ninety nine percent accuracy.',
        durationSec: perScene,
      });
    } else if (type === 'bar_chart') {
      scenes.push({
        type: 'bar_chart',
        badge: 'ANALYTICS',
        title: lang === 'uz' ? 'Bosqichma-bosqich natija' : lang === 'ru' ? 'Результаты по этапам' : 'Quarterly Trajectory',
        bars: [
          { label: 'Q1', value: 35, display: '35%' },
          { label: 'Q2', value: 58, display: '58%' },
          { label: 'Q3', value: 79, display: '79%' },
          { label: 'Q4', value: 96, display: '96%' },
        ],
        narration:
          lang === 'uz'
            ? 'Har bir bosqichda natijalar barqaror yuqorilab bormoqda.'
            : lang === 'ru'
            ? 'На каждом этапе результаты стабильно растут вверх.'
            : 'Results accelerate steadily across every stage.',
        durationSec: perScene,
      });
    } else if (type === 'timeline_steps') {
      scenes.push({
        type: 'timeline_steps',
        badge: lang === 'uz' ? 'JARAYON' : lang === 'ru' ? 'ПРОЦЕСС' : 'WORKFLOW',
        title: lang === 'uz' ? 'Qanday ishlaydi?' : lang === 'ru' ? 'Как это работает?' : 'How It Works',
        steps:
          lang === 'uz'
            ? ['G‘oya va prompt kiritiladi', 'AI ssenariy va kod yozadi', 'HD video soniyalarda tayyor']
            : lang === 'ru'
            ? ['Ввод промпта и задачи', 'ИИ генерирует код и сцены', 'Рендер готового HD видео']
            : ['Describe your vision in text', 'AI writes storyboard & code', 'Crisp HD video renders fast'],
        narration:
          lang === 'uz'
            ? 'Avval g‘oya kiritiladi, sun’iy intellekt kod yozadi va video tayyor bo‘ladi.'
            : lang === 'ru'
            ? 'Искусственный интеллект преобразует вашу идею в готовую анимацию.'
            : 'Describe your idea, let AI build the motion, and render instantly.',
        durationSec: perScene,
      });
    } else if (type === 'orbit_diagram') {
      scenes.push({
        type: 'orbit_diagram',
        badge: 'ECOSYSTEM',
        title: cleanTitle.slice(0, 32),
        nodes: ['AI Core', 'Motion', 'Audio TTS', 'HD Export'],
        narration:
          lang === 'uz'
            ? 'Barcha modullar yagona ekotizimda sinxron ishlaydi.'
            : lang === 'ru'
            ? 'Все модули работают синхронно в единой системе.'
            : 'Every module operates in tight synchronization.',
        durationSec: perScene,
      });
    } else if (type === 'code_terminal') {
      scenes.push({
        type: 'code_terminal',
        badge: 'LIVE CODE',
        title: lang === 'uz' ? 'Dasturiy animatsiya dvigateli' : lang === 'ru' ? 'Движок кодовой анимации' : 'Code-to-Video Engine',
        codeLines: [
          `const scene = createMotion({ fps: 24, hd: true });`,
          `scene.animateTitle("${cleanTitle.slice(0, 22)}");`,
          `scene.syncVoiceover({ lang: "${lang}" });`,
          `await scene.exportMP4("output.mp4"); // Ready`,
        ],
        narration:
          lang === 'uz'
            ? 'Har bir kadr aniq kod va silliq fizika asosida chiziladi.'
            : lang === 'ru'
            ? 'Каждый кадр строится точным кодом и плавной анимацией.'
            : 'Every frame is compiled cleanly in code at smooth frame rates.',
        durationSec: perScene,
      });
    } else {
      scenes.push({
        type: 'cta_outro',
        badge: 'iportal.uz',
        title: lang === 'uz' ? 'Yangi darajaga chiqing!' : lang === 'ru' ? 'Выходите на новый уровень!' : 'Build Faster with AI',
        subtitle: lang === 'uz' ? 'ai.iportal.uz — Cheksiz Video Studio' : lang === 'ru' ? 'ai.iportal.uz — Студия видео' : 'ai.iportal.uz — AI Video Studio',
        narration:
          lang === 'uz'
            ? 'Hoziroq sinab ko‘ring va professional videolar yarating!'
            : lang === 'ru'
            ? 'Попробуйте прямо сейчас и создавайте профессиональные видео!'
            : 'Start creating studio-grade motion videos today.',
        durationSec: perScene,
      });
    }
  }

  return {
    theme: /gold|oltin|sunset|quyosh/i.test(prompt)
      ? 'sunset-gold'
      : /neon|cyber|kiber|night/i.test(prompt)
      ? 'midnight-neon'
      : /kosmos|space|galaxy|sayyora|indigo/i.test(prompt)
      ? 'royal-indigo'
      : /okean|ocean|dengiz|suv/i.test(prompt)
      ? 'ocean-cyan'
      : 'cyber-emerald',
    particleStyle: /kosmos|yulduz|space|sayyora|orbit/i.test(prompt)
      ? 'orbit'
      : /kod|code|dastur|tech|ai/i.test(prompt)
      ? 'grid'
      : 'waves',
    language: lang,
    voiceGender: /erkak|male|sardor/i.test(prompt) ? 'male' : 'female',
    scenes,
  };
}

export async function planCodedVideoScenes(
  prompt: string,
  requestedDurationSec: number,
  withAudio: boolean
): Promise<CodedVideoPlan> {
  const targetSec = Math.max(5, Math.min(120, Math.round(requestedDurationSec)));
  const minScenes = targetSec <= 8 ? 2 : targetSec <= 18 ? 3 : targetSec <= 35 ? 5 : targetSec <= 65 ? 8 : 11;
  const maxScenes = targetSec <= 8 ? 2 : targetSec <= 18 ? 4 : targetSec <= 35 ? 7 : targetSec <= 65 ? 11 : 15;
  const detectedLang = detectLanguageSimple(prompt);

  try {
    const systemPrompt = `You are an elite Motion Graphics Director & Code Animation Architect.
Create a structured multi-scene coded animation script in JSON for the user's video request.

Strict rules:
1. Language: Write ALL titles, subtitles, labels, steps, and narrations in the SAME language as the user's prompt (detected: "${detectedLang}"). Never mix languages. Use clean Uzbek Latin (oʻ, gʻ) or Cyrillic properly if Uzbek.
2. Total duration MUST add up to approximately ${targetSec} seconds across ${minScenes} to ${maxScenes} scenes (each scene 4 to 7 seconds).
3. Choose diverse scene types from ONLY:
   - "hero_title" (badge, title, subtitle, narration)
   - "stat_cards" (badge, title, stats: 2-3 items of {label, value (number), prefix?, suffix?}, narration)
   - "bar_chart" (badge, title, bars: 3-5 items of {label, value (10-100), display?}, narration)
   - "timeline_steps" (badge, title, steps: 3-4 concise bullet strings, narration)
   - "orbit_diagram" (badge, title, nodes: 4-5 short node names, narration)
   - "code_terminal" (badge, title, codeLines: 4-5 short realistic code lines, narration)
   - "cta_outro" (badge, title, subtitle, narration) - great as final scene.
4. Keep titles under 42 chars, subtitles under 65 chars, and narration ${withAudio ? 'concise (8-14 words per 5s scene so voiceover fits cleanly)' : 'brief caption (4-8 words)'}.
5. Choose theme from: "cyber-emerald", "royal-indigo", "sunset-gold", "midnight-neon", "ocean-cyan".
6. Choose particleStyle from: "stars", "grid", "waves", "orbit", "bokeh".
7. Respond with ONLY valid raw JSON (no markdown fences, no commentary):
{
  "theme": "...",
  "particleStyle": "...",
  "language": "${detectedLang}",
  "voiceGender": "female",
  "scenes": [ ... ]
}`;

    const result = await masterRouter.executeChat({
      model: 'iportal-ai',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Prompt: "${prompt}"\nTarget Duration: ${targetSec}s` },
      ],
      temperature: 0.35,
      max_tokens: 1800,
      stream: false,
    });

    const raw = result?.response?.choices?.[0]?.message?.content?.trim() || '';
    const jsonStart = raw.indexOf('{');
    const jsonEnd = raw.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
      if (Array.isArray(parsed?.scenes) && parsed.scenes.length >= 2) {
        const validTypes = new Set<CodedSceneType>([
          'hero_title',
          'stat_cards',
          'bar_chart',
          'timeline_steps',
          'orbit_diagram',
          'code_terminal',
          'cta_outro',
        ]);
        const validThemes = new Set<CodedThemeId>([
          'cyber-emerald',
          'royal-indigo',
          'sunset-gold',
          'midnight-neon',
          'ocean-cyan',
        ]);
        const validParticles = new Set<CodedParticleStyle>(['stars', 'grid', 'waves', 'orbit', 'bokeh']);

        const scenes: CodedScene[] = parsed.scenes.slice(0, 16).map((s: any) => ({
          type: validTypes.has(s.type) ? s.type : 'hero_title',
          badge: typeof s.badge === 'string' ? s.badge.slice(0, 28) : undefined,
          title: typeof s.title === 'string' && s.title.trim() ? s.title.trim().slice(0, 64) : prompt.slice(0, 42),
          subtitle: typeof s.subtitle === 'string' ? s.subtitle.slice(0, 96) : undefined,
          narration: typeof s.narration === 'string' ? s.narration.slice(0, 180) : undefined,
          durationSec: Math.max(3.5, Math.min(10, Number(s.durationSec) || targetSec / parsed.scenes.length)),
          stats: Array.isArray(s.stats)
            ? s.stats.slice(0, 3).map((st: any) => ({
                label: String(st?.label || 'Metric').slice(0, 20),
                value: Number(st?.value) || 100,
                prefix: typeof st?.prefix === 'string' ? st.prefix.slice(0, 4) : undefined,
                suffix: typeof st?.suffix === 'string' ? st.suffix.slice(0, 4) : undefined,
              }))
            : undefined,
          bars: Array.isArray(s.bars)
            ? s.bars.slice(0, 5).map((b: any) => ({
                label: String(b?.label || 'Item').slice(0, 14),
                value: Math.max(10, Math.min(100, Number(b?.value) || 50)),
                display: typeof b?.display === 'string' ? b.display.slice(0, 10) : undefined,
              }))
            : undefined,
          steps: Array.isArray(s.steps) ? s.steps.slice(0, 4).map((x: any) => String(x).slice(0, 56)) : undefined,
          nodes: Array.isArray(s.nodes) ? s.nodes.slice(0, 5).map((x: any) => String(x).slice(0, 22)) : undefined,
          codeLines: Array.isArray(s.codeLines) ? s.codeLines.slice(0, 5).map((x: any) => String(x).slice(0, 58)) : undefined,
        }));

        // Normalize scene durations to match targetSec cleanly
        const sumDur = scenes.reduce((acc, s) => acc + s.durationSec, 0) || targetSec;
        const factor = targetSec / sumDur;
        for (const s of scenes) {
          s.durationSec = Number(Math.max(3.0, s.durationSec * factor).toFixed(2));
        }

        return {
          theme: validThemes.has(parsed.theme) ? parsed.theme : 'cyber-emerald',
          particleStyle: validParticles.has(parsed.particleStyle) ? parsed.particleStyle : 'waves',
          language: parsed.language === 'ru' || parsed.language === 'en' ? parsed.language : detectedLang,
          voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
          scenes,
        };
      }
    }
  } catch (err: any) {
    console.warn('[CodedVideo] LLM planning failed, using deterministic fallback:', err?.message);
  }

  return buildFallbackCodedPlan(prompt, targetSec);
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

async function synthesizeCodedAudioTrack(
  plan: CodedVideoPlan,
  videoDir: string,
  jobId: string
): Promise<{ audioPath: string | null; hasAudio: boolean }> {
  const voiceKey =
    plan.language === 'ru'
      ? 'ru'
      : plan.language === 'en'
      ? 'en'
      : plan.voiceGender === 'male'
      ? 'uz-male'
      : 'uz-female';

  const tempFiles: string[] = [];
  const paddedClips: string[] = [];

  try {
    for (let i = 0; i < plan.scenes.length; i++) {
      const scene = plan.scenes[i];
      const text = (scene.narration || scene.title || '').trim();
      const rawFile = runtimePath(videoDir, `${jobId}-tts-${i}.mp3`);
      const padFile = runtimePath(videoDir, `${jobId}-pad-${i}.m4a`);

      if (text) {
        try {
          const speech = await generateSpeech({ text, voice: voiceKey });
          writeRuntimeFile(rawFile, speech.audioBuffer);
          tempFiles.push(rawFile);

          const spokenDur = getMediaDurationSec(rawFile);
          // Expand scene duration slightly if spoken narration needs a touch more room
          if (spokenDur > scene.durationSec - 0.35) {
            scene.durationSec = Number(Math.min(12.5, spokenDur + 0.45).toFixed(2));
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
          console.warn(`[CodedVideo] Scene ${i} TTS failed, inserting silence:`, ttsErr?.message);
        }
      }

      // Silence clip fallback for this scene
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

    const totalDur = plan.scenes.reduce((acc, s) => acc + s.durationSec, 0);
    const mixedTrack = runtimePath(videoDir, `${jobId}-final-audio.m4a`);

    // Layer ultra-soft warm ambient synth drone (-26dB) under voiceover for studio polish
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
        '-filter_complex',
        `[1:a][2:a]amix=inputs=2:duration=shortest,lowpass=f=420,volume=0.04,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, totalDur - 0.8).toFixed(2)}:d=0.8[bg];[0:a][bg]amix=inputs=2:duration=first:weights=1 0.6[out]`,
        '-map',
        '[out]',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-t',
        totalDur.toFixed(2),
        mixedTrack,
      ],
      { stdio: 'ignore' }
    );

    return { audioPath: mixedTrack, hasAudio: true };
  } catch (err: any) {
    console.warn('[CodedVideo] Audio pipeline failed cleanly, continuing muted:', err?.message);
    return { audioPath: null, hasAudio: false };
  } finally {
    for (const f of tempFiles) {
      removeRuntimeFile(f);
    }
  }
}

function drawBackground(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  tGlobal: number,
  theme: ThemePalette,
  particles: CodedParticleStyle
): void {
  const grad = ctx.createLinearGradient(0, 0, w * 0.7, h);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(0.5, theme.bg2);
  grad.addColorStop(1, theme.bg3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Drifting radial glow orbs
  const orb1x = w * (0.25 + 0.14 * Math.sin(tGlobal * 0.35));
  const orb1y = h * (0.28 + 0.12 * Math.cos(tGlobal * 0.28));
  const r1 = Math.max(w, h) * 0.45;
  const g1 = ctx.createRadialGradient(orb1x, orb1y, 0, orb1x, orb1y, r1);
  g1.addColorStop(0, `${theme.primary}38`);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const orb2x = w * (0.78 + 0.12 * Math.cos(tGlobal * 0.3));
  const orb2y = h * (0.72 + 0.12 * Math.sin(tGlobal * 0.24));
  const r2 = Math.max(w, h) * 0.42;
  const g2 = ctx.createRadialGradient(orb2x, orb2y, 0, orb2x, orb2y, r2);
  g2.addColorStop(0, `${theme.secondary}30`);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Ambient procedural pattern
  ctx.save();
  if (particles === 'grid') {
    const step = Math.round(Math.min(w, h) * 0.065);
    const offset = (tGlobal * 18) % step;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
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
  } else if (particles === 'waves') {
    ctx.lineWidth = 2;
    for (let layer = 0; layer < 4; layer++) {
      ctx.strokeStyle = `${theme.primary}${layer % 2 === 0 ? '1f' : '12'}`;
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
    // Stars / orbit / bokeh drifting particles
    const count = 36;
    for (let i = 0; i < count; i++) {
      const seed1 = ((i * 73 + 19) % 100) / 100;
      const seed2 = ((i * 41 + 7) % 100) / 100;
      const speed = 14 + (i % 5) * 6;
      const px = ((seed1 * w + tGlobal * speed * 0.4) % (w + 40)) - 20;
      const py = ((seed2 * h - tGlobal * speed + h * 10) % (h + 40)) - 20;
      const rad = particles === 'bokeh' ? 4 + (i % 6) * 3.5 : 1.5 + (i % 3) * 1.1;
      const alpha = particles === 'bokeh' ? 0.09 : 0.35 + 0.25 * Math.sin(tGlobal * 2 + i);
      ctx.fillStyle = i % 2 === 0 ? theme.primary : theme.accent;
      ctx.globalAlpha = clamp01(alpha);
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawBadgeAndTitle(
  ctx: SKRSContext2D,
  scene: CodedScene,
  w: number,
  centerY: number,
  sceneProgress: number,
  theme: ThemePalette,
  scale: number,
  alignCenter = true
): number {
  const animIn = easeOutCubic(clamp01(sceneProgress / 0.22));
  const padX = Math.round(w * 0.08);
  const maxTextW = w - padX * 2;
  const cx = alignCenter ? w / 2 : padX;

  let curY = centerY;

  if (scene.badge) {
    ctx.save();
    ctx.globalAlpha = animIn;
    ctx.font = font('bold', 14 * scale);
    const badgeLabel = scene.badge.toUpperCase();
    const bw = Math.min(maxTextW, ctx.measureText(badgeLabel).width + 30 * scale);
    const bh = 30 * scale;
    const bx = alignCenter ? w / 2 - bw / 2 : padX;
    const by = curY - (1 - animIn) * 12 * scale;

    ctx.fillStyle = `${theme.primary}22`;
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 1.5 * scale;
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, bx + bw / 2, by + bh / 2);
    ctx.restore();
    curY += bh + 18 * scale;
  }

  // Title
  ctx.save();
  ctx.globalAlpha = easeOutCubic(clamp01((sceneProgress - 0.04) / 0.24));
  const titleFontSize = Math.round((scene.type === 'hero_title' || scene.type === 'cta_outro' ? 44 : 34) * scale);
  ctx.font = font('bold', titleFontSize);
  const titleLines = wrapText(ctx, scene.title, maxTextW, 3);
  ctx.fillStyle = theme.text;
  ctx.textAlign = alignCenter ? 'center' : 'left';
  ctx.textBaseline = 'top';
  const yShift = (1 - easeOutCubic(clamp01((sceneProgress - 0.04) / 0.24))) * 18 * scale;

  for (let i = 0; i < titleLines.length; i++) {
    ctx.fillText(titleLines[i], cx, curY + yShift + i * titleFontSize * 1.2);
  }
  curY += titleLines.length * titleFontSize * 1.2 + 10 * scale;

  // Expanding gradient bar
  const barW = Math.min(180 * scale, maxTextW * 0.4) * easeOutQuart(clamp01((sceneProgress - 0.08) / 0.25));
  const barX = alignCenter ? w / 2 - barW / 2 : padX;
  const barGrad = ctx.createLinearGradient(barX, curY, barX + Math.max(1, barW), curY);
  barGrad.addColorStop(0, theme.primary);
  barGrad.addColorStop(1, theme.secondary);
  ctx.fillStyle = barGrad;
  roundRectPath(ctx, barX, curY, Math.max(2, barW), 4 * scale, 2 * scale);
  ctx.fill();
  curY += 16 * scale;

  if (scene.subtitle) {
    const subAlpha = easeOutCubic(clamp01((sceneProgress - 0.12) / 0.25));
    ctx.globalAlpha = subAlpha;
    const subFontSize = Math.round(20 * scale);
    ctx.font = font('normal', subFontSize);
    ctx.fillStyle = theme.mutedText;
    const subLines = wrapText(ctx, scene.subtitle, maxTextW * 0.92, 3);
    for (let i = 0; i < subLines.length; i++) {
      ctx.fillText(subLines[i], cx, curY + i * subFontSize * 1.35);
    }
    curY += subLines.length * subFontSize * 1.35 + 14 * scale;
  }

  ctx.restore();
  return curY;
}

function drawSceneContent(
  ctx: SKRSContext2D,
  scene: CodedScene,
  w: number,
  h: number,
  p: number,
  tGlobal: number,
  theme: ThemePalette
): void {
  const isPortrait = h > w;
  const scale = Math.min(w, h) / 720;
  const padX = Math.round(w * 0.075);

  if (scene.type === 'hero_title' || scene.type === 'cta_outro') {
    // Pulsing concentric energy rings behind hero text
    ctx.save();
    const ringCount = scene.type === 'cta_outro' ? 4 : 3;
    for (let i = 0; i < ringCount; i++) {
      const phase = ((tGlobal * 0.45 + i / ringCount) % 1);
      const radius = lerp(40 * scale, Math.min(w, h) * 0.42, phase);
      ctx.strokeStyle = i % 2 === 0 ? theme.primary : theme.secondary;
      ctx.globalAlpha = (1 - phase) * 0.28;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.46, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    const startY = scene.subtitle ? h * 0.34 : h * 0.39;
    const afterY = drawBadgeAndTitle(ctx, scene, w, startY, p, theme, scale, true);

    if (scene.type === 'cta_outro') {
      const btnAlpha = easeOutBack(clamp01((p - 0.18) / 0.25));
      ctx.save();
      ctx.globalAlpha = clamp01(btnAlpha);
      const btnW = Math.min(w * 0.72, 310 * scale);
      const btnH = 52 * scale;
      const bx = w / 2 - btnW / 2;
      const by = Math.min(h * 0.76, afterY + 18 * scale);

      const g = ctx.createLinearGradient(bx, by, bx + btnW, by);
      g.addColorStop(0, theme.primary);
      g.addColorStop(1, theme.secondary);
      ctx.fillStyle = g;
      roundRectPath(ctx, bx, by, btnW, btnH, btnH / 2);
      ctx.fill();

      // Sheen highlight
      const sheenX = bx + ((tGlobal * 180) % (btnW + 120)) - 60;
      ctx.save();
      roundRectPath(ctx, bx, by, btnW, btnH, btnH / 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(sheenX, by, 38 * scale, btnH);
      ctx.restore();

      ctx.fillStyle = '#040b0e';
      ctx.font = font('bold', 18 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ai.iportal.uz', w / 2, by + btnH / 2);
      ctx.restore();
    }
    return;
  }

  // Header for data / step / diagram / code scenes
  const contentTopY = drawBadgeAndTitle(ctx, scene, w, h * 0.11, p, theme, scale * 0.92, true);
  const availH = h * 0.80 - contentTopY;

  if (scene.type === 'stat_cards') {
    const items = (scene.stats && scene.stats.length > 0)
      ? scene.stats
      : [
          { label: 'Growth', value: 240, prefix: '+', suffix: '%' },
          { label: 'Speed', value: 10, suffix: 'x' },
          { label: 'Quality', value: 100, suffix: '%' },
        ];
    const cols = isPortrait ? 1 : items.length;
    const rows = isPortrait ? items.length : 1;
    const gap = 18 * scale;
    const gridW = w - padX * 2;
    const cardW = (gridW - gap * (cols - 1)) / cols;
    const cardH = isPortrait ? Math.min(130 * scale, (availH - gap * (rows - 1)) / rows) : Math.min(220 * scale, availH * 0.72);
    const totalGridH = rows * cardH + (rows - 1) * gap;
    const startY = contentTopY + Math.max(8 * scale, (availH - totalGridH) / 2);

    items.forEach((st, idx) => {
      const delay = 0.08 + idx * 0.12;
      const cardP = easeOutBack(clamp01((p - delay) / 0.25));
      const numP = easeOutQuart(clamp01((p - delay) / 0.55));
      const rIdx = isPortrait ? idx : 0;
      const cIdx = isPortrait ? 0 : idx;
      const x = padX + cIdx * (cardW + gap);
      const y = startY + rIdx * (cardH + gap) + (1 - clamp01(cardP)) * 28 * scale;

      ctx.save();
      ctx.globalAlpha = clamp01(cardP);
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, x, y, cardW, cardH, 20 * scale);
      ctx.fill();
      ctx.stroke();

      // Top neon highlight bar
      ctx.fillStyle = idx % 2 === 0 ? theme.primary : theme.secondary;
      roundRectPath(ctx, x + 22 * scale, y + 2 * scale, cardW - 44 * scale, 4 * scale, 2 * scale);
      ctx.fill();

      const currentVal = Math.round(st.value * numP);
      const valText = `${st.prefix || ''}${currentVal}${st.suffix || ''}`;
      ctx.fillStyle = theme.text;
      ctx.font = font('bold', (isPortrait ? 40 : 44) * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(valText, x + cardW / 2, y + cardH * 0.42);

      ctx.fillStyle = theme.mutedText;
      ctx.font = font('normal', 18 * scale);
      ctx.fillText(st.label, x + cardW / 2, y + cardH * 0.75);
      ctx.restore();
    });
    return;
  }

  if (scene.type === 'bar_chart') {
    const bars = (scene.bars && scene.bars.length > 0)
      ? scene.bars
      : [
          { label: 'Step 1', value: 40, display: '40%' },
          { label: 'Step 2', value: 65, display: '65%' },
          { label: 'Step 3', value: 85, display: '85%' },
          { label: 'Step 4', value: 98, display: '98%' },
        ];
    const boxW = w - padX * 2;
    const boxH = Math.min(availH * 0.85, 340 * scale);
    const boxX = padX;
    const boxY = contentTopY + Math.max(8 * scale, (availH - boxH) / 2);

    ctx.save();
    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2 * scale;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 22 * scale);
    ctx.fill();
    ctx.stroke();

    const innerPadX = 36 * scale;
    const innerPadTop = 44 * scale;
    const innerPadBottom = 52 * scale;
    const plotW = boxW - innerPadX * 2;
    const plotH = boxH - innerPadTop - innerPadBottom;
    const baselineY = boxY + innerPadTop + plotH;

    // Subtle horizontal gridlines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = boxY + innerPadTop + (plotH * g) / 3;
      ctx.beginPath();
      ctx.moveTo(boxX + innerPadX, gy);
      ctx.lineTo(boxX + boxW - innerPadX, gy);
      ctx.stroke();
    }

    const barGap = 20 * scale;
    const barW = Math.min(82 * scale, (plotW - barGap * (bars.length - 1)) / bars.length);
    const totalBarsW = bars.length * barW + (bars.length - 1) * barGap;
    const startX = boxX + (boxW - totalBarsW) / 2;

    bars.forEach((b, idx) => {
      const riseP = easeOutCubic(clamp01((p - 0.08 - idx * 0.09) / 0.42));
      const bh = Math.max(8 * scale, (b.value / 100) * plotH * riseP);
      const bx = startX + idx * (barW + barGap);
      const by = baselineY - bh;

      const grad = ctx.createLinearGradient(bx, by, bx, baselineY);
      grad.addColorStop(0, theme.primary);
      grad.addColorStop(1, `${theme.secondary}99`);
      ctx.fillStyle = grad;
      roundRectPath(ctx, bx, by, barW, bh, 10 * scale);
      ctx.fill();

      // Floating value text
      ctx.globalAlpha = clamp01(riseP * 1.4);
      ctx.fillStyle = theme.accent;
      ctx.font = font('bold', 16 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(b.display || `${Math.round(b.value * riseP)}`, bx + barW / 2, by - 8 * scale);

      // X-axis label
      ctx.globalAlpha = 1;
      ctx.fillStyle = theme.mutedText;
      ctx.font = font('bold', 15 * scale);
      ctx.textBaseline = 'top';
      ctx.fillText(b.label, bx + barW / 2, baselineY + 12 * scale);
    });
    ctx.restore();
    return;
  }

  if (scene.type === 'timeline_steps') {
    const steps = (scene.steps && scene.steps.length > 0)
      ? scene.steps
      : ['Prompt yoziladi', 'AI kod va kadr tuzadi', 'HD Video eksport qilinadi'];
    const gap = 16 * scale;
    const rowH = Math.min(78 * scale, (availH - gap * (steps.length - 1)) / steps.length);
    const totalH = steps.length * rowH + (steps.length - 1) * gap;
    const startY = contentTopY + Math.max(8 * scale, (availH - totalH) / 2);
    const cardW = w - padX * 2;
    const lineX = padX + 26 * scale;

    // Vertical connecting rail
    const railP = easeOutCubic(clamp01((p - 0.08) / 0.45));
    ctx.save();
    ctx.strokeStyle = `${theme.primary}66`;
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(lineX, startY + rowH / 2);
    ctx.lineTo(lineX, startY + rowH / 2 + (totalH - rowH) * railP);
    ctx.stroke();

    steps.forEach((stepText, idx) => {
      const sp = easeOutCubic(clamp01((p - 0.1 - idx * 0.14) / 0.25));
      const y = startY + idx * (rowH + gap);
      const slideX = (1 - sp) * 28 * scale;

      ctx.globalAlpha = sp;
      // Numbered circle node
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.arc(lineX, y + rowH / 2, 20 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#040b0e';
      ctx.font = font('bold', 16 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1}`, lineX, y + rowH / 2);

      // Step glass card
      const cx = lineX + 34 * scale + slideX;
      const cw = cardW - (lineX - padX) - 34 * scale;
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 1.5 * scale;
      roundRectPath(ctx, cx, y, cw, rowH, 16 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = font('bold', 19 * scale);
      ctx.textAlign = 'left';
      ctx.fillText(stepText, cx + 20 * scale, y + rowH / 2);
    });
    ctx.restore();
    return;
  }

  if (scene.type === 'orbit_diagram') {
    const nodes = (scene.nodes && scene.nodes.length > 0) ? scene.nodes : ['Core', 'Motion', 'Audio', 'Export'];
    const cx = w / 2;
    const cy = contentTopY + availH * 0.48;
    const orbitR = Math.min(w * 0.34, availH * 0.36);

    ctx.save();
    // Dashed outer ring
    ctx.strokeStyle = `${theme.primary}55`;
    ctx.lineWidth = 2 * scale;
    ctx.setLineDash([8 * scale, 8 * scale]);
    ctx.beginPath();
    ctx.arc(cx, cy, orbitR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Core glowing hub
    const coreScale = easeOutBack(clamp01(p / 0.25));
    const coreR = 54 * scale * coreScale;
    const cg = ctx.createRadialGradient(cx, cy, 4 * scale, cx, cy, coreR * 1.4);
    cg.addColorStop(0, theme.primary);
    cg.addColorStop(1, `${theme.secondary}00`);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.primary;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#040b0e';
    ctx.font = font('bold', 18 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AI CORE', cx, cy);

    nodes.forEach((label, idx) => {
      const nodeP = easeOutBack(clamp01((p - 0.1 - idx * 0.09) / 0.25));
      const angle = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2 + tGlobal * 0.35;
      const nx = cx + Math.cos(angle) * orbitR;
      const ny = cy + Math.sin(angle) * orbitR;

      ctx.globalAlpha = clamp01(nodeP);
      // Connecting beam
      ctx.strokeStyle = `${theme.secondary}88`;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      ctx.font = font('bold', 15 * scale);
      const pillW = Math.max(96 * scale, ctx.measureText(label).width + 28 * scale);
      const pillH = 38 * scale;
      ctx.fillStyle = theme.bg2;
      ctx.strokeStyle = idx % 2 === 0 ? theme.primary : theme.secondary;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, nx - pillW / 2, ny - pillH / 2, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.fillText(label, nx, ny);
    });
    ctx.restore();
    return;
  }

  // code_terminal
  const lines = (scene.codeLines && scene.codeLines.length > 0)
    ? scene.codeLines
    : [
        'const engine = initMotionEngine({ fps: 24 });',
        'engine.renderScene({ mode: "programmatic" });',
        'await engine.syncVoiceover("uz-UZ");',
        'exportVideo("1080p_output.mp4"); // Done!',
      ];
  const boxW = w - padX * 2;
  const boxH = Math.min(availH * 0.85, 310 * scale);
  const bx = padX;
  const by = contentTopY + Math.max(8 * scale, (availH - boxH) / 2);

  ctx.save();
  ctx.fillStyle = 'rgba(7, 11, 20, 0.92)';
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 2 * scale;
  roundRectPath(ctx, bx, by, boxW, boxH, 18 * scale);
  ctx.fill();
  ctx.stroke();

  // Window dots
  ['#ef4444', '#f59e0b', '#10b981'].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(bx + (24 + i * 20) * scale, by + 22 * scale, 6 * scale, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = theme.mutedText;
  ctx.font = font('normal', 13 * scale, true);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('animation.tsx', bx + 86 * scale, by + 22 * scale);

  const totalChars = lines.join('\n').length;
  const typedChars = Math.floor(totalChars * clamp01((p - 0.06) / 0.72));
  let remaining = typedChars;
  const lineH = 38 * scale;

  ctx.font = font('normal', (isPortrait ? 15 : 17) * scale, true);
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    const shown = remaining > 0 ? line.slice(0, remaining) : '';
    remaining -= line.length + 1;
    const ly = by + 56 * scale + idx * lineH;

    ctx.fillStyle = 'rgba(148,163,184,0.45)';
    ctx.fillText(`${idx + 1}`, bx + 20 * scale, ly);

    ctx.fillStyle = idx === lines.length - 1 ? theme.primary : theme.text;
    ctx.fillText(shown, bx + 48 * scale, ly);

    // Blinking cursor on active typing line
    if (remaining <= 0 && remaining > -(line.length + 2) && Math.floor(tGlobal * 3) % 2 === 0) {
      const tw = ctx.measureText(shown).width;
      ctx.fillStyle = theme.primary;
      ctx.fillRect(bx + 50 * scale + tw, ly, 9 * scale, 20 * scale);
    }
  });
  ctx.restore();
}

function drawOverlays(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  globalProgress: number,
  tGlobal: number,
  caption: string | undefined,
  hasAudio: boolean,
  theme: ThemePalette
): void {
  const scale = Math.min(w, h) / 720;

  // Top timeline ribbon
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, w, 4 * scale);
  const pg = ctx.createLinearGradient(0, 0, w * globalProgress, 0);
  pg.addColorStop(0, theme.primary);
  pg.addColorStop(1, theme.secondary);
  ctx.fillStyle = pg;
  ctx.fillRect(0, 0, w * clamp01(globalProgress), 4 * scale);

  // Subtle watermark pill top-right
  ctx.save();
  ctx.font = font('bold', 12 * scale);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText('ai.iportal.uz', w - 20 * scale, 14 * scale);
  ctx.restore();

  // Audio visualizer bars bottom-right if audio enabled
  if (hasAudio) {
    ctx.save();
    const bars = 9;
    const bw = 4 * scale;
    const gap = 4 * scale;
    const bx0 = w - 22 * scale - bars * (bw + gap);
    const byBase = h - 22 * scale;
    for (let i = 0; i < bars; i++) {
      const amp = 6 + 14 * Math.abs(Math.sin(tGlobal * 6.5 + i * 0.9));
      ctx.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
      roundRectPath(ctx, bx0 + i * (bw + gap), byBase - amp * scale, bw, amp * scale, bw / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Bottom synchronized subtitle pill
  if (caption && caption.trim()) {
    ctx.save();
    const maxW = w * 0.84;
    const subSize = Math.round(17 * scale);
    ctx.font = font('bold', subSize);
    const lines = wrapText(ctx, caption, maxW - 36 * scale, 2);
    if (lines.length > 0) {
      const boxH = lines.length * subSize * 1.32 + 18 * scale;
      const longestW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(maxW, longestW + 38 * scale);
      const bx = w / 2 - boxW / 2;
      const by = h - boxH - 22 * scale;

      ctx.fillStyle = 'rgba(4, 10, 15, 0.78)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, bx, by, boxW, boxH, 14 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      lines.forEach((line, i) => {
        ctx.fillText(line, w / 2, by + 10 * scale + i * subSize * 1.32);
      });
    }
    ctx.restore();
  }
}

export async function generateCodedMotionVideo(params: {
  jobId: string;
  prompt: string;
  aspectRatio: VideoAspectRatio;
  duration: number;
  width: number;
  height: number;
  withAudio: boolean;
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
    videoDir,
    onProgress,
  } = params;

  // Ensure even dimensions for x264
  const outW = width % 2 === 0 ? width : width - 1;
  const outH = height % 2 === 0 ? height : height - 1;
  const fps = 24;

  onProgress?.(22, 'LLM animatsiya kodini va sahnalar ssenariysini tuzmoqda...');
  const plan = await planCodedVideoScenes(prompt, requestedDur, withAudio);
  const theme = THEMES[plan.theme] || THEMES['cyber-emerald'];

  let audioPath: string | null = null;
  let hasAudio = false;
  if (withAudio) {
    onProgress?.(40, 'Ovozli diktor (TTS) va fon audiosi yaratilmoqda...');
    const audioRes = await synthesizeCodedAudioTrack(plan, videoDir, jobId);
    audioPath = audioRes.audioPath;
    hasAudio = audioRes.hasAudio;
  }

  const totalDuration = Number(plan.scenes.reduce((acc, s) => acc + s.durationSec, 0).toFixed(2));
  const totalFrames = Math.max(24, Math.round(totalDuration * fps));
  const outputPath = runtimePath(videoDir, `${jobId}.mp4`);

  onProgress?.(55, `Kod animatsiya (${totalDuration}s, ${outW}×${outH}) render qilinmoqda...`);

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
      else reject(new Error(`FFmpeg coded render exited ${code}: ${stderrTail}`));
    });
  });

  const canvas = createCanvas(outW, outH);
  const ctx = canvas.getContext('2d');

  // Precompute cumulative scene boundaries in seconds
  const boundaries: { start: number; end: number; scene: CodedScene }[] = [];
  let cursor = 0;
  for (const s of plan.scenes) {
    boundaries.push({ start: cursor, end: cursor + s.durationSec, scene: s });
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

      drawBackground(ctx, outW, outH, tSec, theme, plan.particleStyle);

      // Smooth fade transition in/out at scene boundaries
      const fadeDur = Math.min(0.28, sceneDur * 0.15);
      const alphaIn = clamp01(sceneElapsed / fadeDur);
      const alphaOut = clamp01((sceneDur - sceneElapsed) / fadeDur);
      ctx.save();
      ctx.globalAlpha = Math.min(alphaIn, alphaOut);
      drawSceneContent(ctx, active.scene, outW, outH, sceneProgress, tSec, theme);
      ctx.restore();

      drawOverlays(
        ctx,
        outW,
        outH,
        frameIdx / Math.max(1, totalFrames - 1),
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
        onProgress?.(pct, `Kod animatsiya render qilinmoqda (${Math.round((frameIdx / totalFrames) * 100)}%)...`);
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
    engine: hasAudio ? 'iportal Code Motion (CPU + TTS)' : 'iportal Code Motion (CPU)',
  };
}
