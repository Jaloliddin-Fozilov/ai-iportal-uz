import fs from 'fs';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { masterRouter } from '../core/router';
import { LoadBalancer } from '../core/balancer';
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
  | 'fact_card'
  | 'stat_cards'
  | 'bar_chart'
  | 'timeline_steps'
  | 'orbit_diagram'
  | 'code_terminal'
  | 'cta_outro';

export interface CodedScene {
  type: CodedSceneType;
  badge?: string;
  emoji?: string;
  floatingEmojis?: string[];
  title: string;
  highlight?: string;
  subtitle?: string;
  narration?: string;
  imagePrompt?: string;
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
  topicTitle: string;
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
    mutedText: '#cbd5e1',
    cardBg: 'rgba(10, 24, 28, 0.78)',
    cardBorder: 'rgba(0, 214, 143, 0.42)',
  },
  'royal-indigo': {
    bg1: '#07071a',
    bg2: '#111036',
    bg3: '#1e1b4b',
    primary: '#818cf8',
    secondary: '#c084fc',
    accent: '#e0e7ff',
    text: '#ffffff',
    mutedText: '#c7d2fe',
    cardBg: 'rgba(18, 16, 48, 0.78)',
    cardBorder: 'rgba(129, 140, 248, 0.45)',
  },
  'sunset-gold': {
    bg1: '#12080a',
    bg2: '#231015',
    bg3: '#2e1612',
    primary: '#f59e0b',
    secondary: '#fb7185',
    accent: '#fde68a',
    text: '#fffbeb',
    mutedText: '#fed7aa',
    cardBg: 'rgba(30, 14, 18, 0.78)',
    cardBorder: 'rgba(245, 158, 11, 0.45)',
  },
  'midnight-neon': {
    bg1: '#050510',
    bg2: '#0b0c22',
    bg3: '#150c2b',
    primary: '#22d3ee',
    secondary: '#f472b6',
    accent: '#a5f3fc',
    text: '#f8fafc',
    mutedText: '#cbd5e1',
    cardBg: 'rgba(12, 14, 34, 0.80)',
    cardBorder: 'rgba(34, 211, 238, 0.45)',
  },
  'ocean-cyan': {
    bg1: '#03101c',
    bg2: '#062038',
    bg3: '#0a2d4a',
    primary: '#0ea5e9',
    secondary: '#2dd4bf',
    accent: '#bae6fd',
    text: '#f0f9ff',
    mutedText: '#bae6fd',
    cardBg: 'rgba(6, 26, 46, 0.78)',
    cardBorder: 'rgba(14, 165, 233, 0.45)',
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
  if (/[oʻgʻʻ']|\b(va|uchun|bilan|haqida|yarat|qil|soniya|daqiqa|o‘zbek|toshkent|samarqand|biznes|kod)\b/i.test(text)) {
    return 'uz';
  }
  return 'en';
}

function extractCleanTopic(raw: string): string {
  const cleaned = raw
    .replace(/(?:ingliz\s*tilida|inglizcha|ingiliz\s*tilida|rus\s*tilida|ruscha|o['ʻ‘’]?zbek\s*tilida|in\s+english|in\s+russian|in\s+uzbek)/gi, ' ')
    .replace(/\b\d{1,2}\s*ta\s*(?:fakt\w*|sabab\w*|qadam\w*|maslahat\w*|bosqich\w*|slayd\w*)?/gi, ' ')
    .replace(/(?:video\s*fakt|fakt\w*|qilib\s*ber\w*|yarat\w*|yasab\s*ber\w*|professional|prof\b|aytib|bilan|emoji\w*|animat[oi]+n\w*|kod\s*animat\w*|haqida|to['ʻ‘’]?g['ʻ‘’]?risida)/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return 'AI Story';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 46);
}

/**
 * Strips <think> tags, markdown fences, JS comments, smart quotes, and trailing commas
 * so slightly imperfect LLM JSON still parses cleanly.
 */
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
    // Repair common LLM syntax slips (smart quotes, trailing commas, line comments, stray control chars)
    jsonStr = jsonStr
      .replace(/[“”]/g, "'")
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/[\u0000-\u001F]+/g, ' ');
    return JSON.parse(jsonStr);
  }
}

function buildFallbackCodedPlan(
  prompt: string,
  durationSec: number,
  targetLang?: 'uz' | 'ru' | 'en',
  factCount?: number
): CodedVideoPlan {
  const lang = targetLang || detectLanguageSimple(prompt);
  const topic = extractCleanTopic(prompt);
  const count = factCount || (durationSec >= 24 ? 5 : 3);
  const totalScenes = count + 2; // Hero Intro + N Fact/Content Scenes + CTA Outro
  const clampedTotal = Math.max(8, Math.min(120, Math.round(durationSec)));
  const perScene = Number((clampedTotal / totalScenes).toFixed(2));

  const scenes: CodedScene[] = [
    {
      type: 'hero_title',
      badge: lang === 'en' ? `${count} AMAZING FACTS` : lang === 'ru' ? `${count} ФАКТОВ` : `${count} QIZIQARLI FAKT`,
      emoji: '✨',
      floatingEmojis: ['🌍', '🕌', '✨', '🎬'],
      title: topic,
      subtitle:
        lang === 'en'
          ? `Discover ${count} remarkable facts about ${topic}`
          : lang === 'ru'
          ? `Узнайте ${count} удивительных фактов: ${topic}`
          : `${topic} haqida ${count} ta muhim fakt`,
      imagePrompt: `${topic}, dramatic golden hour cinematic landmark landscape, ultra detailed`,
      narration:
        lang === 'en'
          ? `Welcome! Let us explore ${count} fascinating facts about ${topic}.`
          : lang === 'ru'
          ? `Добро пожаловать! Давайте узнаем ${count} интересных фактов о ${topic}.`
          : `Assalomu alaykum! Keling, ${topic} haqida ${count} ta qiziqarli faktni ko‘rib chiqamiz.`,
      durationSec: Math.max(3.5, perScene),
    },
  ];

  const emojis = ['🏛️', '🌟', '🔭', '📜', '💎', '🚀', '🌍', '🎨', '⚡', '🏆'];
  for (let i = 1; i <= count; i++) {
    scenes.push({
      type: 'fact_card',
      badge: lang === 'en' ? `FACT #${i} / ${count}` : lang === 'ru' ? `ФАКТ #${i} / ${count}` : `FAKT #${i} / ${count}`,
      emoji: emojis[(i - 1) % emojis.length],
      floatingEmojis: [emojis[(i - 1) % emojis.length], '✨', '💫'],
      title:
        lang === 'en'
          ? `${topic} Highlight #${i}`
          : lang === 'ru'
          ? `${topic}: Факт #${i}`
          : `${topic}: ${i}-fakt`,
      highlight: lang === 'en' ? `Key Insight ${i}` : lang === 'ru' ? `Факт №${i}` : `${i}-muhim nuqta`,
      subtitle:
        lang === 'en'
          ? `A remarkable chapter of ${topic}'s heritage, culture, and lasting impact.`
          : lang === 'ru'
          ? `Уникальная особенность и важное историческое значение ${topic}.`
          : `${topic} tarixi va madaniyatidagi o‘ziga xos muhim jihat.`,
      imagePrompt: `${topic} scenic detail angle ${i}, atmospheric lighting, 4k photorealistic`,
      narration:
        lang === 'en'
          ? `Fact number ${i}: ${topic} stands out for its remarkable heritage and unique influence.`
          : lang === 'ru'
          ? `Факт номер ${i}: ${topic} удивляет своей уникальной историей и значимостью.`
          : `${i}-fakt: ${topic} o‘zining noyob tarixi va ahamiyati bilan ajralib turadi.`,
      durationSec: Math.max(4.0, perScene),
    });
  }

  scenes.push({
    type: 'cta_outro',
    badge: 'iportal.uz',
    emoji: '🚀',
    floatingEmojis: ['✨', '🎬', '🌟'],
    title: lang === 'en' ? `Explore More with Iportal AI` : lang === 'ru' ? 'Создавайте с Iportal AI' : 'Iportal AI bilan yarating!',
    subtitle: 'ai.iportal.uz • Iportal Animation Studio',
    imagePrompt: `${topic} breathtaking aerial twilight panorama glow`,
    narration:
      lang === 'en'
        ? `Thanks for watching! Create your own videos effortlessly at ai dot iportal dot uz.`
        : lang === 'ru'
        ? 'Спасибо за просмотр! Создавайте видео на ai.iportal.uz.'
        : 'Tomosha qilganingiz uchun rahmat! O‘z videolaringizni ai.iportal.uz da yarating.',
    durationSec: Math.max(3.5, perScene),
  });

  return {
    theme: /samarqand|samarkand|toshkent|tashkent|buxoro|bukhara|gold|oltin|sunset/i.test(prompt)
      ? 'ocean-cyan'
      : 'cyber-emerald',
    particleStyle: 'bokeh',
    language: lang,
    voiceGender: 'female',
    topicTitle: topic,
    scenes,
  };
}

export async function planCodedVideoScenes(params: {
  prompt: string;
  requestedDurationSec: number;
  withAudio: boolean;
  targetLanguage?: 'uz' | 'ru' | 'en';
  factCount?: number;
  wantsEmoji?: boolean;
}): Promise<CodedVideoPlan> {
  const { prompt, requestedDurationSec, withAudio, targetLanguage, factCount, wantsEmoji } = params;
  const lang = targetLanguage || detectLanguageSimple(prompt);
  const langName = lang === 'en' ? 'English' : lang === 'ru' ? 'Russian' : 'Uzbek (clean Latin script: oʻ, gʻ)';
  const targetSec = Math.max(6, Math.min(120, Math.round(requestedDurationSec)));

  const effectiveFacts = factCount || 0;
  const minScenes = effectiveFacts > 0 ? Math.min(14, effectiveFacts + 2) : targetSec <= 10 ? 2 : targetSec <= 20 ? 3 : targetSec <= 38 ? 5 : 7;
  const maxScenes = effectiveFacts > 0 ? Math.min(16, effectiveFacts + 2) : Math.max(minScenes + 1, Math.min(14, Math.ceil(targetSec / 5)));

  const factRequirement =
    effectiveFacts > 0
      ? `3. QUANTITY REQUIREMENT: The user explicitly asked for ${effectiveFacts} facts/items! You MUST output ${effectiveFacts + 2} scenes in exact order:
   - Scene 1: "hero_title" (engaging hook introducing the topic)
   - Scenes 2 to ${effectiveFacts + 1}: ${effectiveFacts} separate "fact_card" scenes! Number their badges "FACT #1/${effectiveFacts}" .. "FACT #${effectiveFacts}/${effectiveFacts}" (translated into ${langName}). Each fact_card MUST present a REAL, specific, historically/scientifically accurate fact!
   - Last Scene: "cta_outro" (short memorable sign-off).`
      : `3. Generate ${minScenes} to ${maxScenes} engaging scenes summing to ~${targetSec}s using suitable types from: "hero_title", "fact_card", "stat_cards", "bar_chart", "timeline_steps", "orbit_diagram", "code_terminal", "cta_outro".`;

  const systemPrompt = `You are an elite Motion Graphics & Documentary Shorts Director.
Design a visually rich, factually accurate multi-scene animation video script as valid JSON.

CRITICAL RULES:
1. OUTPUT LANGUAGE: Write ALL visible strings ("topicTitle", "badge", "title", "highlight", "subtitle", "narration", "steps", "stats" labels, "bars" labels, "nodes") STRICTLY in **${langName}**!
   (Note: ONLY "imagePrompt" must ALWAYS be in English for image generation.)
2. JSON SAFETY: NEVER put unescaped double quotes (") inside any string value! Use single quotes (') if needed. No markdown fences, no comments, no trailing commas.
${factRequirement}
4. EMOJIS & VISUALS: Every scene MUST include:
   - "emoji": 1 expressive Unicode emoji matching that scene (e.g. "🕌", "🔭", "✨", "📜", "🌍", "🚀")
   - "floatingEmojis": array of 3 matching Unicode emojis for animated motion background${wantsEmoji ? ' (user specifically requested lively emoji animations!)' : ''}
   - "imagePrompt": concise English visual description (6-12 words) of a real photograph/scene to render as atmospheric background with Ken Burns motion!
   - "highlight": short 2-4 word impact pill for fact_card (e.g. "Founded 700 BC", "UNESCO Heritage", "8th Century").
5. NARRATION LENGTH: Keep each scene's "narration" concise (${withAudio ? '10 to 16 crisp spoken words (~4-6 seconds spoken naturally)' : 'short 5-9 word subtitle'}) and directly matching the scene's fact/visual.
6. Keep "title" <= 42 chars, "subtitle" <= 105 chars.
7. Choose "theme" from ONLY: "cyber-emerald", "royal-indigo", "sunset-gold", "midnight-neon", "ocean-cyan".
8. Choose "particleStyle" from ONLY: "stars", "grid", "waves", "orbit", "bokeh".

Return ONLY raw JSON matching this schema:
{
  "theme": "ocean-cyan",
  "particleStyle": "bokeh",
  "language": "${lang}",
  "voiceGender": "female",
  "topicTitle": "Short topic title in ${langName}",
  "scenes": [
    {
      "type": "hero_title",
      "badge": "5 FACTS",
      "emoji": "🕌",
      "floatingEmojis": ["🕌", "✨", "🌍"],
      "title": "...",
      "subtitle": "...",
      "imagePrompt": "Registan Square Samarkand golden sunrise mosaic tiles architecture",
      "narration": "...",
      "durationSec": 4.5
    },
    {
      "type": "fact_card",
      "badge": "FACT #1/5",
      "emoji": "🔭",
      "floatingEmojis": ["🔭", "⭐", "📐"],
      "title": "...",
      "highlight": "Built 1420 AD",
      "subtitle": "Crisp 1-2 sentence explanation shown inside the glass card.",
      "imagePrompt": "ancient Ulugh Beg Observatory Samarkand stone sextant architecture",
      "narration": "Clear engaging voiceover sentence explaining this exact fact.",
      "durationSec": 5.5
    }
  ]
}`;

  const modelsToTry = ['iportal-ai', 'iportal-ai-fast'];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const modelId = modelsToTry[attempt % modelsToTry.length];
      const extraHint =
        attempt > 0
          ? '\nIMPORTANT RETRY REMINDER: Output STRICTLY valid RFC-8259 JSON with NO double quotes inside string values.'
          : '';

      const chatReq = {
        model: modelId,
        messages: [
          { role: 'system' as const, content: systemPrompt },
          { role: 'user' as const, content: `User Prompt: "${prompt}"\nTarget Output Language: ${langName}\nTarget Total Duration: ~${targetSec}s${extraHint}` },
        ],
        temperature: attempt === 0 ? 0.25 : 0.1,
        max_tokens: 4500,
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
        console.warn(`[CodedVideo] Attempt ${attempt + 1} returned invalid scenes JSON:`, raw.slice(0, 220));
        continue;
      }
      {
        const validTypes = new Set<CodedSceneType>([
          'hero_title',
          'fact_card',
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
          type: validTypes.has(s.type) ? s.type : 'fact_card',
          badge: typeof s.badge === 'string' ? s.badge.slice(0, 28) : undefined,
          emoji: typeof s.emoji === 'string' && s.emoji.trim() ? s.emoji.trim().slice(0, 8) : '✨',
          floatingEmojis: Array.isArray(s.floatingEmojis)
            ? s.floatingEmojis.slice(0, 4).map((e: any) => String(e).slice(0, 6))
            : undefined,
          title: typeof s.title === 'string' && s.title.trim() ? s.title.trim().slice(0, 64) : extractCleanTopic(prompt),
          highlight: typeof s.highlight === 'string' ? s.highlight.slice(0, 32) : undefined,
          subtitle: typeof s.subtitle === 'string' ? s.subtitle.slice(0, 140) : undefined,
          narration: typeof s.narration === 'string' ? s.narration.slice(0, 220) : undefined,
          imagePrompt: typeof s.imagePrompt === 'string' ? s.imagePrompt.slice(0, 140) : undefined,
          durationSec: Math.max(3.5, Math.min(11, Number(s.durationSec) || targetSec / parsed.scenes.length)),
          stats: Array.isArray(s.stats)
            ? s.stats.slice(0, 3).map((st: any) => ({
                label: String(st?.label || 'Metric').slice(0, 22),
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
          steps: Array.isArray(s.steps) ? s.steps.slice(0, 4).map((x: any) => String(x).slice(0, 64)) : undefined,
          nodes: Array.isArray(s.nodes) ? s.nodes.slice(0, 5).map((x: any) => String(x).slice(0, 22)) : undefined,
          codeLines: Array.isArray(s.codeLines) ? s.codeLines.slice(0, 5).map((x: any) => String(x).slice(0, 58)) : undefined,
        }));

        const sumDur = scenes.reduce((acc, s) => acc + s.durationSec, 0) || targetSec;
        const factor = targetSec / sumDur;
        for (const s of scenes) {
          s.durationSec = Number(Math.max(3.5, s.durationSec * factor).toFixed(2));
        }

        return {
          theme: validThemes.has(parsed.theme) ? parsed.theme : 'ocean-cyan',
          particleStyle: validParticles.has(parsed.particleStyle) ? parsed.particleStyle : 'bokeh',
          language: lang,
          voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
          topicTitle: typeof parsed.topicTitle === 'string' && parsed.topicTitle.trim() ? parsed.topicTitle.slice(0, 52) : extractCleanTopic(prompt),
          scenes,
        };
      }
    } catch (err: any) {
      console.warn(`[CodedVideo] LLM planning attempt ${attempt + 1} failed:`, err?.message);
    }
  }

  return buildFallbackCodedPlan(prompt, targetSec, lang, factCount);
}

/**
 * Fetches AI-generated background photographs for scenes in parallel (capped cleanly so it stays fast).
 * Falls back gracefully to null per scene on timeout/failure.
 */
async function fetchSceneBackgroundImages(
  scenes: CodedScene[],
  width: number,
  height: number
): Promise<Map<number, Image>> {
  const result = new Map<number, Image>();
  const polKey = (LoadBalancer.selectKey('pollinations')?.key || process.env.POLLINATIONS_API_KEY || '').trim();

  // Pick up to 5 scenes spread nicely (intro + fact cards) to keep latency low (<4s)
  const indices: number[] = [];
  for (let i = 0; i < scenes.length && indices.length < 5; i++) {
    if (scenes[i].imagePrompt) indices.push(i);
  }
  if (indices.length === 0) return result;

  // Request compact aspect-matched resolution (faster generation & tiny memory footprint)
  const reqW = width >= height ? 896 : 512;
  const reqH = height > width ? 896 : width === height ? 512 : 512;

  await Promise.all(
    indices.map(async (idx) => {
      const prompt = scenes[idx].imagePrompt!;
      const seed = 1000 + idx * 77;
      const encoded = encodeURIComponent(`${prompt}, cinematic photography, dramatic lighting`);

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
            headers: { 'User-Agent': 'Iportal-Animation/1.0', ...c.headers },
            signal: AbortSignal.timeout(9000),
          });
          if (!res.ok) continue;
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('image')) continue;
          const arrBuf = await res.arrayBuffer();
          if (arrBuf.byteLength < 4000) continue;
          const img = await loadImage(Buffer.from(arrBuf));
          result.set(idx, img);
          break;
        } catch {
          // Try next source silently
        }
      }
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
          console.warn(`[CodedVideo] Scene ${i} TTS failed, inserting silence:`, ttsErr?.message);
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

    const totalDur = plan.scenes.reduce((acc, s) => acc + s.durationSec, 0);
    const mixedTrack = runtimePath(videoDir, `${jobId}-final-audio.m4a`);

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
        `[1:a][2:a]amix=inputs=2:duration=shortest,lowpass=f=380,volume=0.035,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, totalDur - 0.8).toFixed(2)}:d=0.8[bg];[0:a][bg]amix=inputs=2:duration=first:weights=1 0.5[out]`,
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
  sceneProgress: number,
  theme: ThemePalette,
  particles: CodedParticleStyle,
  bgImage?: Image
): void {
  if (bgImage) {
    // Cover fit + smooth Ken Burns zoom (1.00 -> 1.09) + gentle drift
    const zoom = 1.0 + 0.09 * sceneProgress;
    const imgAspect = bgImage.width / Math.max(1, bgImage.height);
    const canvasAspect = w / Math.max(1, h);
    let drawW = w * zoom;
    let drawH = h * zoom;
    if (imgAspect > canvasAspect) {
      drawH = h * zoom;
      drawW = drawH * imgAspect;
    } else {
      drawW = w * zoom;
      drawH = drawW / imgAspect;
    }
    const panX = Math.sin(tGlobal * 0.4) * (drawW - w) * 0.15;
    const dx = (w - drawW) / 2 + panX;
    const dy = (h - drawH) / 2;

    ctx.drawImage(bgImage, dx, dy, drawW, drawH);

    // Cinematic dark gradient scrim so foreground text & emojis stay crisp
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, `${theme.bg1}c8`);
    scrim.addColorStop(0.45, `${theme.bg2}9e`);
    scrim.addColorStop(1, `${theme.bg1}e6`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w * 0.7, h);
    grad.addColorStop(0, theme.bg1);
    grad.addColorStop(0.5, theme.bg2);
    grad.addColorStop(1, theme.bg3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Drifting radial glow orbs
  const orb1x = w * (0.25 + 0.14 * Math.sin(tGlobal * 0.35));
  const orb1y = h * (0.28 + 0.12 * Math.cos(tGlobal * 0.28));
  const r1 = Math.max(w, h) * 0.45;
  const g1 = ctx.createRadialGradient(orb1x, orb1y, 0, orb1x, orb1y, r1);
  g1.addColorStop(0, `${theme.primary}34`);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const orb2x = w * (0.78 + 0.12 * Math.cos(tGlobal * 0.3));
  const orb2y = h * (0.72 + 0.12 * Math.sin(tGlobal * 0.24));
  const r2 = Math.max(w, h) * 0.42;
  const g2 = ctx.createRadialGradient(orb2x, orb2y, 0, orb2x, orb2y, r2);
  g2.addColorStop(0, `${theme.secondary}2c`);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient particles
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
      ctx.strokeStyle = `${theme.primary}${layer % 2 === 0 ? '24' : '14'}`;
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
    const count = 30;
    for (let i = 0; i < count; i++) {
      const seed1 = ((i * 73 + 19) % 100) / 100;
      const seed2 = ((i * 41 + 7) % 100) / 100;
      const speed = 16 + (i % 5) * 6;
      const px = ((seed1 * w + tGlobal * speed * 0.4) % (w + 40)) - 20;
      const py = ((seed2 * h - tGlobal * speed + h * 10) % (h + 40)) - 20;
      const rad = particles === 'bokeh' ? 4 + (i % 5) * 3 : 1.5 + (i % 3);
      const alpha = particles === 'bokeh' ? 0.1 : 0.35 + 0.25 * Math.sin(tGlobal * 2 + i);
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
  const list = emojis && emojis.length > 0 ? emojis : ['✨', '🌟', '💫'];
  const anchors = [
    { x: 0.14, y: 0.17 },
    { x: 0.86, y: 0.20 },
    { x: 0.15, y: 0.72 },
    { x: 0.85, y: 0.70 },
  ];

  const enterP = easeOutBack(clamp01(sceneProgress / 0.22));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < Math.min(4, list.length); i++) {
    const anchor = anchors[i];
    const floatY = Math.sin(tGlobal * 2.4 + i * 1.7) * 10 * scale;
    const floatX = Math.cos(tGlobal * 1.6 + i * 1.3) * 6 * scale;
    const pulse = 0.92 + 0.12 * Math.sin(tGlobal * 3.1 + i);
    const rot = Math.sin(tGlobal * 1.8 + i) * 0.12;
    const px = w * anchor.x + floatX;
    const py = h * anchor.y + floatY;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.scale(enterP * pulse, enterP * pulse);
    ctx.globalAlpha = 0.55;
    ctx.font = emojiFont(36 * scale);
    ctx.fillText(list[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();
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
  const pop = easeOutBack(clamp01(p / 0.22));
  const floatY = Math.sin(tGlobal * 3.0) * 6 * scale;
  const tilt = Math.sin(tGlobal * 2.1) * 0.08;
  const badgeR = 46 * scale;

  ctx.save();
  ctx.translate(cx, cy + floatY);
  ctx.scale(pop, pop);

  // Outer glowing aura ring
  const glow = ctx.createRadialGradient(0, 0, badgeR * 0.4, 0, 0, badgeR * 1.45);
  glow.addColorStop(0, `${theme.primary}55`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, badgeR * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme.cardBg;
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 2.5 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, badgeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.rotate(tilt);
  ctx.font = emojiFont(48 * scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 0, 4 * scale);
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
  const animIn = easeOutCubic(clamp01(sceneProgress / 0.10));
  const padX = Math.round(w * 0.08);
  const maxTextW = w - padX * 2;
  const cx = alignCenter ? w / 2 : padX;

  let curY = centerY;

  if (scene.badge) {
    ctx.save();
    ctx.globalAlpha = animIn;
    ctx.font = font('bold', 14 * scale);
    const badgeLabel = scene.badge.toUpperCase();
    const bw = Math.min(maxTextW, ctx.measureText(badgeLabel).width + 32 * scale);
    const bh = 30 * scale;
    const bx = alignCenter ? w / 2 - bw / 2 : padX;
    const by = curY - (1 - animIn) * 10 * scale;

    ctx.fillStyle = `${theme.primary}28`;
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 1.6 * scale;
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, bx + bw / 2, by + bh / 2);
    ctx.restore();
    curY += bh + 16 * scale;
  }

  ctx.save();
  const titleP = easeOutCubic(clamp01((sceneProgress - 0.02) / 0.11));
  ctx.globalAlpha = titleP;
  const titleFontSize = Math.round((scene.type === 'hero_title' || scene.type === 'cta_outro' ? 42 : 34) * scale);
  ctx.font = font('bold', titleFontSize);
  const titleLines = wrapText(ctx, scene.title, maxTextW, 3);
  ctx.fillStyle = theme.text;
  ctx.textAlign = alignCenter ? 'center' : 'left';
  ctx.textBaseline = 'top';
  const yShift = (1 - titleP) * 14 * scale;

  for (let i = 0; i < titleLines.length; i++) {
    ctx.fillText(titleLines[i], cx, curY + yShift + i * titleFontSize * 1.2);
  }
  curY += titleLines.length * titleFontSize * 1.2 + 12 * scale;

  const barW = Math.min(180 * scale, maxTextW * 0.4) * easeOutQuart(clamp01((sceneProgress - 0.03) / 0.12));
  const barX = alignCenter ? w / 2 - barW / 2 : padX;
  const barGrad = ctx.createLinearGradient(barX, curY, barX + Math.max(1, barW), curY);
  barGrad.addColorStop(0, theme.primary);
  barGrad.addColorStop(1, theme.secondary);
  ctx.fillStyle = barGrad;
  roundRectPath(ctx, barX, curY, Math.max(2, barW), 4 * scale, 2 * scale);
  ctx.fill();
  curY += 16 * scale;

  if (scene.subtitle && scene.type !== 'fact_card') {
    const subAlpha = easeOutCubic(clamp01((sceneProgress - 0.05) / 0.12));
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

  // Floating animated emoji layer for lively studio motion
  drawFloatingEmojis(ctx, scene.floatingEmojis, w, h, tGlobal, p, scale);

  if (scene.type === 'hero_title' || scene.type === 'cta_outro') {
    ctx.save();
    const ringCount = scene.type === 'cta_outro' ? 4 : 3;
    for (let i = 0; i < ringCount; i++) {
      const phase = ((tGlobal * 0.45 + i / ringCount) % 1);
      const radius = lerp(44 * scale, Math.min(w, h) * 0.42, phase);
      ctx.strokeStyle = i % 2 === 0 ? theme.primary : theme.secondary;
      ctx.globalAlpha = (1 - phase) * 0.3;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.44, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    if (scene.emoji) {
      drawHeroEmojiBadge(ctx, scene.emoji, w / 2, h * 0.23, p, tGlobal, scale, theme);
    }

    const startY = scene.emoji ? h * 0.34 : scene.subtitle ? h * 0.32 : h * 0.38;
    const afterY = drawBadgeAndTitle(ctx, scene, w, startY, p, theme, scale, true);

    if (scene.type === 'cta_outro') {
      const btnAlpha = easeOutBack(clamp01((p - 0.18) / 0.25));
      ctx.save();
      ctx.globalAlpha = clamp01(btnAlpha);
      const btnW = Math.min(w * 0.72, 310 * scale);
      const btnH = 52 * scale;
      const bx = w / 2 - btnW / 2;
      const by = Math.min(h * 0.75, afterY + 18 * scale);

      const g = ctx.createLinearGradient(bx, by, bx + btnW, by);
      g.addColorStop(0, theme.primary);
      g.addColorStop(1, theme.secondary);
      ctx.fillStyle = g;
      roundRectPath(ctx, bx, by, btnW, btnH, btnH / 2);
      ctx.fill();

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

  if (scene.type === 'fact_card') {
    const heroY = isPortrait ? h * 0.19 : h * 0.18;
    drawHeroEmojiBadge(ctx, scene.emoji || '✨', w / 2, heroY, Math.min(1, p * 2.2), tGlobal, scale * 1.05, theme);

    const afterHeaderY = drawBadgeAndTitle(ctx, scene, w, heroY + 62 * scale, p, theme, scale * 0.94, true);

    let cardTopY = afterHeaderY + 8 * scale;
    if (scene.highlight) {
      const pillP = easeOutBack(clamp01((p - 0.04) / 0.12));
      ctx.save();
      ctx.globalAlpha = clamp01(pillP);
      ctx.font = font('bold', 17 * scale);
      const pw = Math.min(w - padX * 2, ctx.measureText(scene.highlight).width + 38 * scale);
      const ph = 38 * scale;
      const px = w / 2 - pw / 2;

      const grad = ctx.createLinearGradient(px, cardTopY, px + pw, cardTopY);
      grad.addColorStop(0, theme.primary);
      grad.addColorStop(1, theme.secondary);
      ctx.fillStyle = grad;
      roundRectPath(ctx, px, cardTopY, pw, ph, ph / 2);
      ctx.fill();

      ctx.fillStyle = '#040b0e';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.highlight, w / 2, cardTopY + ph / 2);
      ctx.restore();
      cardTopY += ph + 20 * scale;
    }

    if (scene.subtitle) {
      const boxW = w - padX * 2;
      const fontSize = Math.round((isPortrait ? 22 : 21) * scale);
      ctx.font = font('normal', fontSize);
      const lines = wrapText(ctx, scene.subtitle, boxW - 48 * scale, 4);
      const boxH = Math.max(96 * scale, lines.length * fontSize * 1.42 + 42 * scale);
      const slideP = easeOutCubic(clamp01((p - 0.06) / 0.14));
      const boxY = cardTopY + (1 - slideP) * 24 * scale;

      ctx.save();
      ctx.globalAlpha = slideP;
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 2 * scale;
      roundRectPath(ctx, padX, boxY, boxW, boxH, 22 * scale);
      ctx.fill();
      ctx.stroke();

      // Top accent edge inside glass card
      ctx.fillStyle = theme.primary;
      roundRectPath(ctx, padX + 28 * scale, boxY + 2 * scale, boxW - 56 * scale, 4 * scale, 2 * scale);
      ctx.fill();

      ctx.fillStyle = theme.text;
      ctx.font = font('normal', fontSize);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, w / 2, boxY + 24 * scale + idx * fontSize * 1.42);
      });
      ctx.restore();
    }
    return;
  }

  // Header for structured data/timeline/code scenes
  const contentTopY = drawBadgeAndTitle(ctx, scene, w, h * 0.10, p, theme, scale * 0.92, true);
  const availH = h * 0.78 - contentTopY;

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
    const cardH = isPortrait ? Math.min(126 * scale, (availH - gap * (rows - 1)) / rows) : Math.min(220 * scale, availH * 0.72);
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

      ctx.globalAlpha = clamp01(riseP * 1.4);
      ctx.fillStyle = theme.accent;
      ctx.font = font('bold', 16 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(b.display || `${Math.round(b.value * riseP)}`, bx + barW / 2, by - 8 * scale);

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
      : ['Prompt input', 'AI builds story', 'HD export'];
    const gap = 16 * scale;
    const rowH = Math.min(78 * scale, (availH - gap * (steps.length - 1)) / steps.length);
    const totalH = steps.length * rowH + (steps.length - 1) * gap;
    const startY = contentTopY + Math.max(8 * scale, (availH - totalH) / 2);
    const cardW = w - padX * 2;
    const lineX = padX + 26 * scale;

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
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.arc(lineX, y + rowH / 2, 20 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#040b0e';
      ctx.font = font('bold', 16 * scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1}`, lineX, y + rowH / 2);

      const cx = lineX + 34 * scale + slideX;
      const cw = cardW - (lineX - padX) - 34 * scale;
      ctx.fillStyle = theme.cardBg;
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 1.5 * scale;
      roundRectPath(ctx, cx, y, cw, rowH, 16 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = font('bold', 18 * scale);
      ctx.textAlign = 'left';
      const lines = wrapText(ctx, stepText, cw - 36 * scale, 2);
      if (lines.length === 1) {
        ctx.fillText(lines[0], cx + 18 * scale, y + rowH / 2);
      } else {
        ctx.fillText(lines[0], cx + 18 * scale, y + rowH * 0.36);
        ctx.fillText(lines[1], cx + 18 * scale, y + rowH * 0.66);
      }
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
    ctx.strokeStyle = `${theme.primary}55`;
    ctx.lineWidth = 2 * scale;
    ctx.setLineDash([8 * scale, 8 * scale]);
    ctx.beginPath();
    ctx.arc(cx, cy, orbitR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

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

    ctx.font = emojiFont(36 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(scene.emoji || '✨', cx, cy + 3 * scale);

    nodes.forEach((label, idx) => {
      const nodeP = easeOutBack(clamp01((p - 0.1 - idx * 0.09) / 0.25));
      const angle = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2 + tGlobal * 0.35;
      const nx = cx + Math.cos(angle) * orbitR;
      const ny = cy + Math.sin(angle) * orbitR;

      ctx.globalAlpha = clamp01(nodeP);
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
        'const studio = initAnimation({ fps: 24 });',
        'studio.addScene({ theme: "cyber" });',
        'await studio.syncNarration();',
        'exportMP4("ready.mp4"); // Done!',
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

  // Top progress ribbon
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, w, 4 * scale);
  const pg = ctx.createLinearGradient(0, 0, w * globalProgress, 0);
  pg.addColorStop(0, theme.primary);
  pg.addColorStop(1, theme.secondary);
  ctx.fillStyle = pg;
  ctx.fillRect(0, 0, w * clamp01(globalProgress), 4 * scale);

  // Brand watermark
  ctx.save();
  ctx.font = font('bold', 12 * scale);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText('ai.iportal.uz', w - 20 * scale, 14 * scale);
  ctx.restore();

  // Audio waveform top-left (keeps bottom subtitle pill 100% clear)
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

  // Bottom synchronized subtitle pill (supports up to 3 crisp lines)
  if (caption && caption.trim()) {
    ctx.save();
    const maxW = w * 0.88;
    const subSize = Math.round(16 * scale);
    ctx.font = font('bold', subSize);
    const lines = wrapText(ctx, caption, maxW - 38 * scale, 3);
    if (lines.length > 0) {
      const boxH = lines.length * subSize * 1.34 + 20 * scale;
      const longestW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(maxW, longestW + 42 * scale);
      const bx = w / 2 - boxW / 2;
      const by = h - boxH - 22 * scale;

      ctx.fillStyle = 'rgba(4, 10, 15, 0.82)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, bx, by, boxW, boxH, 14 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      lines.forEach((line, i) => {
        ctx.fillText(line, w / 2, by + 11 * scale + i * subSize * 1.34);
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
  targetLanguage?: 'uz' | 'ru' | 'en';
  factCount?: number;
  wantsEmoji?: boolean;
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
    videoDir,
    onProgress,
  } = params;

  const outW = width % 2 === 0 ? width : width - 1;
  const outH = height % 2 === 0 ? height : height - 1;
  const fps = 24;

  onProgress?.(22, 'Iportal Animation ssenariysi va sahnalari tuzilmoqda...');
  const plan = await planCodedVideoScenes({
    prompt,
    requestedDurationSec: requestedDur,
    withAudio,
    targetLanguage,
    factCount,
    wantsEmoji,
  });
  const theme = THEMES[plan.theme] || THEMES['ocean-cyan'];

  onProgress?.(32, 'Sahna rasmlari va animatsiya elementlari tayyorlanmoqda...');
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
      const bgImg = bgImages.get(active.idx) || bgImages.get(0);

      drawBackground(ctx, outW, outH, tSec, sceneProgress, theme, plan.particleStyle, bgImg);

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
