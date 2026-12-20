import { masterRouter } from '../core/router';
import type { VideoConsumerIntent } from './videoIntentArchitect';
import type { Hyper3DKind, HyperTransition } from './hyperframesVideoEngine';
import { selectVideoSkillsContext } from './videoSkillsLoader';

export type ScreenplayBeatArchetype =
  | 'hero_3d_title'
  | 'photo_story_card'
  | 'map_route_flow'
  | 'isometric_stack'
  | 'timeline_steps'
  | 'bento_metrics'
  | 'countdown_hook'
  | 'comparison_split'
  | 'kinetic_quote'
  | 'brand_logo_outro';

export interface RouteStopItem {
  name: string;
  tag: string;
  fact: string;
}

export interface BentoMetricItem {
  value: string;
  label: string;
  note: string;
}

export interface StackOrStepItem {
  step: string;
  title: string;
  detail: string;
}

export interface ScreenplayBeat {
  id: string;
  role: 'hook' | 'problem' | 'reveal' | 'proof' | 'payoff' | 'endcard';
  archetype: ScreenplayBeatArchetype;
  durationSec: number;
  transition: HyperTransition;
  kicker: string;
  headline: string;
  subline: string;
  narration: string;
  cameraMove?: 'push-in' | 'orbit-right' | 'pull-back' | 'settle';
  photoPrompt?: string;
  /** 2-4 crisp English stock-footage search keywords for Pixabay/Unsplash/Wikimedia/Iconify. */
  mediaQuery?: string;
  showUserLogo?: boolean;
  stops?: RouteStopItem[];
  metrics?: BentoMetricItem[];
  steps?: StackOrStepItem[];
  countdown?: {
    number: string;
    unit: string;
    label: string;
  };
  comparison?: {
    leftTitle: string;
    leftPoints: string[];
    rightTitle: string;
    rightPoints: string[];
  };
  quoteHighlight?: string;
}

export type CinematicLook =
  | 'golden-hour-cinema'
  | 'deep-space-telemetry'
  | 'warm-artisan-atelier'
  | 'editorial-documentary';

export interface VideoScreenplay {
  title: string;
  language: 'uz' | 'ru' | 'en';
  voiceGender: 'female' | 'male';
  hero3dKind: Hyper3DKind;
  cinematicLook: CinematicLook;
  palette: {
    ground: string;
    groundAlt: string;
    ink: string;
    muted: string;
    accent: string;
    accentSoft: string;
  };
  narrativeSummary: string;
  beats: ScreenplayBeat[];
}

const VALID_ARCHETYPES = new Set<ScreenplayBeatArchetype>([
  'hero_3d_title',
  'photo_story_card',
  'map_route_flow',
  'isometric_stack',
  'timeline_steps',
  'bento_metrics',
  'countdown_hook',
  'comparison_split',
  'kinetic_quote',
  'brand_logo_outro',
]);

const VALID_TRANSITIONS = new Set<HyperTransition>(['iris', 'whip', 'blur-swap', 'colour-flood']);
const VALID_3D = new Set<Hyper3DKind>(['none', 'torus_knot', 'crystal', 'globe', 'rings', 'prism']);

const BANNED_GENERIC_SLOP_RE =
  /^(?:brand\s*studio|uztrain|ai\s*platforma?|studio\s*craft|kelajakka\s*qo['ʻ‘’]?shiling|yuklab\s*oling|endi\s*boshlang|.*natijani\s*belgilovchi.*|.*uch\s*qatlamli\s*(?:aqlli\s*)?tizim.*|yuqori\s*sifat\s*va\s*aniqlik|barqaror\s*va\s*tezkor\s*ishlash|three\s*pillars\s*of\s*quality|crafted\s*with\s*meaning|.*boshlang['ʻ‘’]?ichdan\s+dasturxonga.*|.*har\s+bir\s+non\s+ortida\s+inson.*|.*xulosa\s+qilib\s+aytganda.*)$/i;

function truncateWordsCleanly(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sub = text.slice(0, maxLen).trimEnd();
  const lastSpace = sub.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.55)) {
    return sub.slice(0, lastSpace).trimEnd();
  }
  return sub;
}

function sanitizeCopy(raw: unknown, fallback: string, maxLen = 120): string {
  if (typeof raw !== 'string') return truncateWordsCleanly(fallback, maxLen);
  let cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return truncateWordsCleanly(fallback, maxLen);
  if (BANNED_GENERIC_SLOP_RE.test(cleaned)) return truncateWordsCleanly(fallback, maxLen);
  // Normalize accidental Turkish loanwords into pure Uzbek Latin
  cleaned = cleaned
    .replace(/\bdurak(?:lar)?i?\b/gi, 'bekatlari')
    .replace(/\btazelik\b/gi, 'yangilik')
    .replace(/\blezzetli\b/gi, 'mazali')
    .replace(/\bharika\b/gi, 'ajoyib');
  return truncateWordsCleanly(cleaned, maxLen);
}

function inferDefaultSubjectTitle(prompt: string, intent: VideoConsumerIntent): string {
  const brand = intent.brandName?.trim();
  if (brand && !BANNED_GENERIC_SLOP_RE.test(brand)) return brand;
  const words = intent.directives.cleanedPrompt
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 3);
  return words.join(' ') || 'Studio Hikoya';
}

function cleanAsciiKeywords(text: string, maxWords = 6): string {
  const cleaned = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[a-z0-9-]+\.(?:uz|com|org|net|io|ai|ru|co)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned
    .split(' ')
    .filter((w) => w.length >= 2)
    .slice(0, maxWords);
  return truncateWordsCleanly(words.join(' '), 60);
}

function sanitizeMediaQuery(raw: unknown, fallbackPhotoPrompt: unknown, visualDirection: string): string {
  if (typeof raw === 'string' && raw.trim().length >= 3) {
    const direct = cleanAsciiKeywords(raw, 6);
    if (direct.length >= 3) return direct;
  }
  if (typeof fallbackPhotoPrompt === 'string' && fallbackPhotoPrompt.trim().length >= 3) {
    const fromPhoto = cleanAsciiKeywords(fallbackPhotoPrompt, 4);
    if (fromPhoto.length >= 3) return fromPhoto;
  }
  const fromDir = cleanAsciiKeywords(visualDirection, 4);
  return fromDir.length >= 3 ? fromDir : 'cinematic brand story';
}

function buildCohesiveFallbackScreenplay(
  prompt: string,
  intent: VideoConsumerIntent,
  hasUserImage: boolean,
  targetSec: number,
  palette: VideoScreenplay['palette']
): VideoScreenplay {
  const lang = intent.language;
  const subject = inferDefaultSubjectTitle(prompt, intent);
  const beatDur = Number(Math.max(3.1, Math.min(4.8, targetSec / 4)).toFixed(2));
  const lower = prompt.toLowerCase();

  const isMap = /(?:xarita|map|marshrut|poyezd|sayohat|yo['’`]?nalish|bekat)/i.test(lower);
  const isIsoOrTech = /(?:izometrik|isometric|3d|kosmos|platforma|ai\b|dastur|tizim)/i.test(lower);
  const isCountdown = /(?:taymer|countdown|sanoq|aksiya|tez)/i.test(lower);

  const hero3dKind: Hyper3DKind = isMap
    ? 'globe'
    : isIsoOrTech
    ? 'prism'
    : intent.tone === 'warm_artisan'
    ? 'rings'
    : 'torus_knot';

  if (lang === 'en') {
    return {
      title: subject,
      language: 'en',
      voiceGender: 'female',
      hero3dKind,
      cinematicLook: isIsoOrTech ? 'deep-space-telemetry' : isMap ? 'golden-hour-cinema' : 'editorial-documentary',
      palette,
      narrativeSummary: `Cohesive 4-act visual story about ${subject}`,
      beats: [
        {
          id: 'b0',
          role: 'hook',
          archetype: 'hero_3d_title',
          durationSec: beatDur,
          transition: 'colour-flood',
          kicker: subject.toUpperCase().slice(0, 20),
          headline: intent.keyMessage.slice(0, 44) || subject,
          subline: 'Why the smallest details change everything.',
          narration: `Most people overlook what makes ${subject} truly unforgettable — until they experience it firsthand.`,
          mediaQuery: isMap
            ? 'silk road train landscape'
            : isIsoOrTech
            ? 'futuristic technology abstract'
            : cleanAsciiKeywords(intent.visualDirection, 4) || 'cinematic brand studio',
          showUserLogo: hasUserImage,
        },
        {
          id: 'b1',
          role: 'reveal',
          archetype: isMap ? 'map_route_flow' : isIsoOrTech ? 'isometric_stack' : 'photo_story_card',
          durationSec: beatDur,
          transition: 'whip',
          kicker: isMap ? 'ROUTE OVERVIEW' : 'CORE FOUNDATION',
          headline: isMap ? 'Key Stops Along The Way' : 'Built With Clear Purpose',
          subline: isMap ? 'Step-by-step geographical journey' : intent.visualDirection.slice(0, 68),
          narration: isMap
            ? 'First, trace each key destination connecting the journey from start to finish.'
            : `At its core, ${subject} brings craft, clarity, and real value together.`,
          photoPrompt: isMap || isIsoOrTech ? undefined : `${intent.visualDirection}, natural cinematic lighting`,
          mediaQuery: isMap
            ? 'samarkand registan architecture'
            : isIsoOrTech
            ? 'modern software laptop code'
            : cleanAsciiKeywords(intent.visualDirection, 4) || 'artisan craft workshop',
          stops: isMap
            ? [
                { name: 'Origin', tag: '01 · Start', fact: 'Departure hub with modern infrastructure' },
                { name: 'Midpoint', tag: '02 · Valley', fact: 'Scenic cultural crossroads on the route' },
                { name: 'Destination', tag: '03 · Finale', fact: 'Historic architectural heartland' },
              ]
            : undefined,
          steps: isIsoOrTech
            ? [
                { step: '01', title: 'Core Engine', detail: 'Processes requests with real accuracy' },
                { step: '02', title: 'Smart Layer', detail: 'Adapts structure to each goal' },
                { step: '03', title: 'Live Output', detail: 'Delivers crisp final results fast' },
              ]
            : undefined,
        },
        {
          id: 'b2',
          role: 'proof',
          archetype: isCountdown ? 'countdown_hook' : 'bento_metrics',
          durationSec: beatDur,
          transition: 'blur-swap',
          kicker: 'THE DIFFERENCE',
          headline: isCountdown ? 'Ready In Seconds' : 'What Actually Changes',
          subline: 'Real moments that stay with the audience.',
          narration: 'When craft meets real human purpose, every second carries weight and clarity.',
          mediaQuery: isCountdown
            ? 'fast timer launch clock'
            : isMap
            ? 'high speed train travel'
            : 'minimalist modern workspace',
          countdown: isCountdown ? { number: '30', unit: 'SEC', label: 'Launch Speed' } : undefined,
          metrics: [
            { value: '01', label: 'Human Focus', note: 'Built around real everyday needs' },
            { value: '02', label: 'Crafted Detail', note: 'Nothing added without a clear reason' },
            { value: '03', label: 'Lasting Impact', note: 'Designed to be remembered, not scrolled past' },
          ],
        },
        {
          id: 'b3',
          role: 'endcard',
          archetype: 'brand_logo_outro',
          durationSec: beatDur,
          transition: 'iris',
          kicker: subject.toUpperCase().slice(0, 20),
          headline: hasUserImage ? subject : 'Crafted With Meaning',
          subline: intent.keyMessage.slice(0, 64),
          narration: `And that is what makes ${subject} genuinely stand out.`,
          mediaQuery: isMap ? 'uzbekistan sunset skyline' : 'warm studio light branding',
          showUserLogo: hasUserImage,
        },
      ],
    };
  }

  // Uzbek default cohesive story
  return {
    title: subject,
    language: 'uz',
    voiceGender: 'female',
    hero3dKind,
    cinematicLook:
      intent.tone === 'warm_artisan'
        ? 'warm-artisan-atelier'
        : isIsoOrTech
        ? 'deep-space-telemetry'
        : isMap
        ? 'golden-hour-cinema'
        : 'editorial-documentary',
    palette,
    narrativeSummary: `${subject} haqida mantiqiy bog‘langan 4 qismli hikoya`,
    beats: [
      {
        id: 'b0',
        role: 'hook',
        archetype: 'hero_3d_title',
        durationSec: beatDur,
        transition: 'colour-flood',
        kicker: subject.toUpperCase().slice(0, 22),
        headline: truncateWordsCleanly(intent.keyMessage, 36) || subject,
        subline: isMap ? 'Har bir bekatda tirik tarix' : 'Oddiy narsalar ortidagi ma’no',
        narration: isMap
          ? `Siz ${subject} yo‘lida shunchaki manzilni emas, asrlar nafasini his qilasiz.`
          : `Ko‘pchilik ${subject} haqida eshitgan, lekin uning asl siri nimada ekanini bilmaydi.`,
        mediaQuery: isMap
          ? 'tashkent samarkand railway travel'
          : isIsoOrTech
          ? 'modern technology abstract'
          : intent.tone === 'warm_artisan'
          ? 'warm artisan bakery craft'
          : cleanAsciiKeywords(intent.visualDirection, 4) || 'cinematic brand story',
        showUserLogo: hasUserImage,
      },
      {
        id: 'b1',
        role: 'reveal',
        archetype: isMap ? 'map_route_flow' : isIsoOrTech ? 'isometric_stack' : 'timeline_steps',
        durationSec: beatDur,
        transition: 'whip',
        kicker: isMap ? 'YO‘NALISH XARITASI' : 'ICHKI JARAYON',
        headline: isMap ? 'Manzildan manzilga hikoya' : 'Natija qanday tug‘iladi?',
        subline: isMap ? 'Poytaxtdan Samarqand sari' : 'Har bir bosqich mehr bilan',
        narration: isMap
          ? 'Yo‘l davomida uchta muhim nuqta bir-birini to‘ldirib, safarga chuqur mazmun beradi.'
          : 'Bu yerda tasodif yo‘q — har bir qadam aniq fikr va tajriba asosida qurilgan.',
        mediaQuery: isMap
          ? 'samarkand registan mosque'
          : isIsoOrTech
          ? 'modern software laptop code'
          : intent.tone === 'warm_artisan'
          ? 'handmade craft workshop'
          : cleanAsciiKeywords(intent.visualDirection, 4) || 'creative studio process',
        stops: isMap
          ? [
              { name: 'Toshkent', tag: '01 · Boshlanish', fact: 'Zamonaviy poytaxt va temiryo‘l markazi' },
              { name: 'Jizzax', tag: '02 · Chorraha', fact: 'Mirzacho‘l va tog‘ oralig‘idagi ko‘hna bekat' },
              { name: 'Samarqand', tag: '03 · Manzil', fact: 'Registon va Temuriylar merosi yuragi' },
            ]
          : undefined,
        steps: !isMap
          ? [
              { step: '01', title: 'Asl g‘oya', detail: 'Insonning haqiqiy ehtiyojidan kelib chiqadi' },
              { step: '02', title: 'Nozik ishlov', detail: 'Har bir detalga alohida e’tibor beriladi' },
              { step: '03', title: 'Unutilmas taassurot', detail: 'Tomoshabin qalbida uzoq saqlanib qoladi' },
            ]
          : undefined,
      },
      {
        id: 'b2',
        role: 'proof',
        archetype: isCountdown ? 'countdown_hook' : 'bento_metrics',
        durationSec: beatDur,
        transition: 'blur-swap',
        kicker: isMap ? 'SAFAR TAASSUROTI' : 'HAQIQIY QIYMAT',
        headline: isCountdown ? 'Sanoqli soniyalarda tayyor' : isMap ? 'Tezlik va ruhiyat uyg‘unligi' : 'Nega aynan shu tanlov?',
        subline: isMap ? 'Qisqa vaqtda boy taassurot' : 'Quruq raqam emas, sezilarli farq',
        narration: isMap
          ? 'Tezkor harakat tufayli yo‘l charchatmaydi, aksincha yangi kashfiyotlarga ilhom beradi.'
          : 'Haqiqiy sifat shoshqaloqlikda emas, balki har bir mayda detalga berilgan e’tiborda ko‘rinadi.',
        mediaQuery: isCountdown
          ? 'fast timer launch clock'
          : isMap
          ? 'high speed train uzbekistan'
          : 'happy customer modern service',
        countdown: isCountdown ? { number: '30', unit: 'SONIYA', label: 'Tezkor ishga tushish' } : undefined,
        metrics: isMap
          ? [
              { value: '250 km/s', label: 'Maksimal tezlik', note: 'Shaharlar orasini tez bog‘laydi' },
              { value: '2 soat', label: 'Safar vaqti', note: 'Qulay va sokin sayohat' },
              { value: '3 ta', label: 'Tarixiy bekat', note: 'Boy meros va madaniyat' },
            ]
          : [
              { value: '100%', label: 'Samimiy ruh', note: 'Har bir kadrda tirik ma’no' },
              { value: '3x', label: 'Chuqurroq ta’sir', note: 'Oddiy reklamadan keskin farq' },
              { value: '1 ta', label: 'Asosiy maqsad', note: 'Tomoshabin ishonchini qozonish' },
            ],
      },
      {
        id: 'b3',
        role: 'endcard',
        archetype: 'brand_logo_outro',
        durationSec: beatDur,
        transition: 'iris',
        kicker: subject.toUpperCase().slice(0, 22),
        headline: hasUserImage ? `${truncateWordsCleanly(subject, 24)} bilan his qiling` : isMap ? 'Yo‘lga chiqish vaqti' : `${truncateWordsCleanly(subject, 24)} — sizning tanlov`,
        subline: truncateWordsCleanly(intent.keyMessage, 54) || subject,
        narration: isMap
          ? 'Eng yaxshi sayohat — sizga yangi ma’no va iliq xotiralar qoldiradigan safardir.'
          : `Zero haqiqiy qiymat shunchaki ko‘rinishda emas, ${subject} beradigan tuyg‘udadir.`,
        mediaQuery: isMap ? 'historic samarkand sunset' : 'clean brand showcase studio',
        showUserLogo: hasUserImage,
      },
    ],
  };
}

function parseRelaxedScreenplayJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?|```/gi, '')
    .trim();
  const sIdx = cleaned.indexOf('{');
  const eIdx = cleaned.lastIndexOf('}');
  if (sIdx < 0 || eIdx <= sIdx) return null;
  let slice = cleaned.slice(sIdx, eIdx + 1);
  try {
    return JSON.parse(slice) as Record<string, unknown>;
  } catch {
    try {
      slice = slice
        .replace(/(?<!:)\/\/[^\n]*/g, '')
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/}\s*{/g, '},{')
        .replace(/[\u201C\u201D]/g, "'")
        .replace(/[\x00-\x1F]+/g, ' ');
      return JSON.parse(slice) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

/**
 * Dedicated Creative Screenwriter & Story Architect:
 * Writes a coherent, domain-accurate narrative script BEFORE any HTML/CSS rendering,
 * keeping 100% of AI attention on meaning, factual accuracy, and natural copy.
 */
export async function writeVideoScreenplayWithAI(params: {
  prompt: string;
  intent: VideoConsumerIntent;
  hasUserImage: boolean;
  targetSec: number;
  width: number;
  height: number;
  palette: VideoScreenplay['palette'];
  webContext?: string;
  siteContext?: string;
}): Promise<VideoScreenplay> {
  const { prompt, intent, hasUserImage, targetSec, width, height, palette, webContext, siteContext } = params;
  const fallback = buildCohesiveFallbackScreenplay(prompt, intent, hasUserImage, targetSec, palette);
  const skills = selectVideoSkillsContext(intent);
  const beatCount = targetSec <= 16 ? 4 : targetSec <= 26 ? 5 : 6;
  const langName =
    intent.language === 'en'
      ? 'natural idiomatic English'
      : intent.language === 'ru'
      ? 'natural idiomatic Russian'
      : 'pure Uzbek Latin (use oʻ, gʻ; never Turkish spellings or robot translations)';
  const isVertical = height > width;

  const systemPrompt = `You are a Principal Commercial & Documentary Screenwriter.
Write ONE cohesive ${beatCount}-beat video script (~${targetSec}s) serving the user prompt. NO HTML/CSS.

MANDATORY RULES:
1. STRICT SUBJECT FIDELITY: If [CRAWLED WEBSITE DATA] is provided, the ENTIRE screenplay MUST be 100% about THAT website's REAL business/product/service (e.g. if patirchi.uz is about Toshkent hot bread & patir, write ONLY about fresh bread, patir, bakeries, and patirchi.uz — NEVER hallucinate an AI video generator or unrelated service!).
2. ENGLISH "mediaQuery" ON EVERY BEAT: Every beat MUST include "mediaQuery": "2-4 English visual keywords" describing the literal real-world scene/footage (e.g. "uzbek tandoor bread bakery", "modern software laptop code", "samarkand registan mosque"). NEVER put Uzbek words, domain names, or abstract slogans in mediaQuery.
3. NARRATIVE & VOICE:
   - Beat 0 (hook): striking contrast/sensory opener; screen = voice.
   - Beat 1 (reveal): concrete mechanism/craft/journey matching stops/steps/comparison 1-to-1.
   - Beat 2 (proof): real-life value or "kinetic_quote" — NEVER generic "99% / 3x / 24/7" placeholders.
   - Beat ${beatCount - 1} (endcard): clear resonant resolution fitting the prompt.
   - HEADLINE STRICT MAX 2–4 PUNCHY WORDS (<= 30 chars!) — e.g., "Tandirdan issiq patir", "Bir dasturxon atrofida", "Har tong yangi taʼm". NEVER clunky multi-clause headlines!
   - SUBLINE MAX 3–6 SHORT WORDS (<= 45 chars!) — crisp secondary thought, never repeating headline.
   - NATURAL UZBEK ADVERTISING VOICE — explicitly BANNED awkward literal translations: "Boshlang'ichdan dasturxonga", "Har bir non ortida inson", "Xulosa qilib aytganda", "Uch qatlamli tizim", "Natijani belgilovchi". Write warm, rhythmic, idiomatic Uzbek that sounds like a real Tashkent creative agency!
   - Uzbek Latin with proper oʻ, gʻ; zero cliché filler ("yuqori sifat va aniqlik", "uch ustun", "AIPlatform", "Brand Studio", Turkish "durak"/"tazelik").
   - Complete grammatical sentences with finite verbs in "narration" (6-10 words), synced with "headline" + "subline".
   - Real facts/routes only${intent.goalCategory === 'commercial_ad' ? '; sensory warmth for commercial' : ''}.
4. VARIED ARCHETYPES & CAMERA:
   - Mix: "hero_3d_title", "photo_story_card" ("photoPrompt"), "bento_metrics" ("metrics":[3]), "timeline_steps" ("steps":[3]), "isometric_stack" ("steps":[3]), "comparison_split" ("comparison"), "kinetic_quote" ("quoteHighlight"), "map_route_flow" ("stops":[3]), "countdown_hook" ("countdown"), "brand_logo_outro" ("showUserLogo").
   - "cinematicLook": "golden-hour-cinema" | "deep-space-telemetry" | "warm-artisan-atelier" | "editorial-documentary".
   - "cameraMove": "push-in" | "orbit-right" | "pull-back" | "settle".
Skills: ${skills.appliedSkills.join(', ')}

Return STRICT VALID JSON ONLY (no markdown, no unescaped double quotes):
{
  "title": "Short title (<=36 chars)",
  "voiceGender": "female" | "male",
  "hero3dKind": "globe" | "prism" | "crystal" | "torus_knot" | "rings" | "none",
  "cinematicLook": "golden-hour-cinema" | "deep-space-telemetry" | "warm-artisan-atelier" | "editorial-documentary",
  "narrativeSummary": "1 sentence causal arc",
  "beats": [
    {
      "id": "b0",
      "role": "hook",
      "archetype": "hero_3d_title",
      "cameraMove": "push-in",
      "durationSec": 3.2,
      "transition": "colour-flood",
      "kicker": "1-3 WORDS",
      "headline": "2-4 punchy words (<=30 chars) in ${langName}",
      "subline": "3-6 short words (<=45 chars) matching narration",
      "narration": "Complete sentence with verb (6-10 words in ${langName})",
      "mediaQuery": "2-4 English visual keywords",
      "showUserLogo": ${hasUserImage}
    }
  ]
}`;

  const siteBlock = siteContext?.trim()
    ? `[CRAWLED WEBSITE DATA — PRIMARY SOURCE OF TRUTH]\n${siteContext.trim().slice(0, 1200)}\n\n`
    : '';
  const webBlock = webContext?.trim()
    ? `[WEB SEARCH DATA]\n${webContext.trim().slice(0, 900)}\n\n`
    : '';

  const userMsg = `${siteBlock}${webBlock}Write the ${beatCount}-beat screenplay (~${targetSec}s, ${isVertical ? '9:16 Reels' : '16:9 Landscape'}) in ${langName}:
User Prompt: "${prompt}"
Brand / Subject: "${intent.brandName}"
Category: ${intent.goalCategory} | Tone: ${intent.tone}
Has Uploaded User Logo/Photo: ${hasUserImage} (role: ${intent.userImageRole})`;

  const models = ['iportal-ai', 'iportal-ai-fast'];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await masterRouter.executeChat({
        model: models[attempt % models.length],
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMsg },
        ],
        temperature: attempt === 0 ? 0.35 : 0.15,
        max_tokens: 1650,
        stream: false,
        reasoning_effort: 'low',
      });
      const raw = res?.response?.choices?.[0]?.message?.content?.trim() || '';
      const parsed = parseRelaxedScreenplayJson(raw);
      if (!parsed || !Array.isArray(parsed?.beats) || parsed.beats.length < 2) {
        console.warn(`[Screenwriter] Attempt ${attempt + 1} invalid/unparsed JSON. Snippet: ${raw.slice(0, 260)}`);
        continue;
      }

      const rawBeats = parsed.beats.slice(0, 6);
      const defaultDur = Number(Math.max(2.8, Math.min(6.5, targetSec / rawBeats.length)).toFixed(2));

      const beats: ScreenplayBeat[] = rawBeats.map((b: Record<string, unknown>, idx: number): ScreenplayBeat => {
        const fbBeat = fallback.beats[Math.min(idx, fallback.beats.length - 1)];
        const arch: ScreenplayBeatArchetype = VALID_ARCHETYPES.has(b?.archetype as ScreenplayBeatArchetype)
          ? (b.archetype as ScreenplayBeatArchetype)
          : idx === 0
          ? 'hero_3d_title'
          : idx === rawBeats.length - 1
          ? 'brand_logo_outro'
          : 'timeline_steps';

        const dur = Math.max(2.6, Math.min(7.5, Number(b?.durationSec) || defaultDur));
        const trans: HyperTransition = VALID_TRANSITIONS.has(b?.transition as HyperTransition)
          ? (b.transition as HyperTransition)
          : idx === 0
          ? 'colour-flood'
          : idx % 2 === 1
          ? 'whip'
          : 'blur-swap';

        const headline = sanitizeCopy(b?.headline, fbBeat.headline, 40);
        const kicker = sanitizeCopy(b?.kicker, fbBeat.kicker, 28);
        const subline = sanitizeCopy(b?.subline, fbBeat.subline, 64);
        const narration = sanitizeCopy(b?.narration, fbBeat.narration, 210);

        const rawStops = Array.isArray(b?.stops) ? b.stops : [];
        const stops: RouteStopItem[] | undefined =
          arch === 'map_route_flow'
            ? rawStops.length >= 2
              ? rawStops.slice(0, 4).map((s: Record<string, unknown>, si: number) => ({
                  name: sanitizeCopy(s?.name, `Bekat ${si + 1}`, 24),
                  tag: sanitizeCopy(s?.tag, `0${si + 1}`, 18),
                  fact: sanitizeCopy(s?.fact, 'Tarixiy va madaniy manzil', 72),
                }))
              : fbBeat.stops || [
                  { name: 'Boshlanish', tag: '01 · Start', fact: headline },
                  { name: 'O‘rta bekat', tag: '02 · Yo‘l', fact: subline },
                  { name: 'Manzil', tag: '03 · Yakun', fact: narration.slice(0, 56) },
                ]
            : undefined;

        const rawMetrics = Array.isArray(b?.metrics) ? b.metrics : [];
        const metrics: BentoMetricItem[] | undefined =
          arch === 'bento_metrics'
            ? rawMetrics.length >= 2
              ? rawMetrics.slice(0, 3).map((m: Record<string, unknown>, mi: number) => ({
                  value: sanitizeCopy(m?.value, `#${mi + 1}`, 16),
                  label: sanitizeCopy(m?.label, 'Asosiy ko‘rsatkich', 28),
                  note: sanitizeCopy(m?.note, 'Aniq va ishonchli natija', 64),
                }))
              : [
                  { value: '01', label: kicker, note: truncateWordsCleanly(headline, 44) },
                  { value: '02', label: 'Asosiy jihat', note: truncateWordsCleanly(subline, 44) },
                  { value: '✓', label: 'Xulosa', note: truncateWordsCleanly(narration, 44) },
                ]
            : undefined;

        const rawSteps = Array.isArray(b?.steps) ? b.steps : [];
        const steps: StackOrStepItem[] | undefined =
          arch === 'isometric_stack' || arch === 'timeline_steps'
            ? rawSteps.length >= 2
              ? rawSteps.slice(0, 4).map((st: Record<string, unknown>, si: number) => ({
                  step: sanitizeCopy(st?.step, `0${si + 1}`, 10),
                  title: sanitizeCopy(st?.title, `Bosqich ${si + 1}`, 32),
                  detail: sanitizeCopy(st?.detail, 'Ketma-ket tizimli qadam', 74),
                }))
              : [
                  { step: '01', title: truncateWordsCleanly(headline, 28), detail: truncateWordsCleanly(subline, 58) },
                  { step: '02', title: truncateWordsCleanly(kicker, 24), detail: truncateWordsCleanly(narration, 58) },
                  { step: '03', title: 'Asosiy natija', detail: truncateWordsCleanly(intent.keyMessage, 58) },
                ]
            : undefined;

        const rawCd = b?.countdown as Record<string, unknown> | undefined;
        const countdown =
          arch === 'countdown_hook'
            ? {
                number: sanitizeCopy(rawCd?.number, '30', 8),
                unit: sanitizeCopy(rawCd?.unit, intent.language === 'en' ? 'SEC' : 'SONIYA', 14),
                label: sanitizeCopy(rawCd?.label, headline, 36),
              }
            : undefined;

        const rawComp = b?.comparison as Record<string, unknown> | undefined;
        const comparison =
          arch === 'comparison_split'
            ? {
                leftTitle: sanitizeCopy(rawComp?.leftTitle, 'Avvalgi usul', 28),
                leftPoints: Array.isArray(rawComp?.leftPoints)
                  ? rawComp.leftPoints.slice(0, 3).map((p: unknown) => sanitizeCopy(p, 'Sekin va murakkab', 48))
                  : ['Sekin jarayon', 'Tarqoq ma’lumot'],
                rightTitle: sanitizeCopy(rawComp?.rightTitle, 'Yangi yondashuv', 28),
                rightPoints: Array.isArray(rawComp?.rightPoints)
                  ? rawComp.rightPoints.slice(0, 3).map((p: unknown) => sanitizeCopy(p, 'Tez va aniq natija', 48))
                  : ['Tezkor va tizimli', 'Aniq vizual hikoya'],
              }
            : undefined;

        const wantsPhotoBackdrop =
          arch === 'photo_story_card' ||
          arch === 'kinetic_quote' ||
          (arch === 'hero_3d_title' && !hasUserImage) ||
          (typeof b?.photoPrompt === 'string' && b.photoPrompt.trim().length > 4);

        const photoPrompt =
          wantsPhotoBackdrop && typeof b?.photoPrompt === 'string' && b.photoPrompt.trim()
            ? b.photoPrompt.trim().slice(0, 180)
            : arch === 'photo_story_card' || arch === 'kinetic_quote'
            ? `${intent.visualDirection}, ${headline}, crisp cinematic photography`
            : undefined;

        const mediaQuery = sanitizeMediaQuery(
          b?.mediaQuery,
          photoPrompt || b?.photoPrompt,
          intent.visualDirection
        );

        const VALID_MOVES = new Set(['push-in', 'orbit-right', 'pull-back', 'settle']);
        const defaultMove =
          idx === 0 ? 'push-in' : idx === rawBeats.length - 1 ? 'settle' : idx % 2 === 1 ? 'orbit-right' : 'pull-back';

        return {
          id: `beat-${idx}`,
          role: typeof b?.role === 'string' ? (b.role as ScreenplayBeat['role']) : fbBeat.role,
          archetype: arch,
          cameraMove: VALID_MOVES.has(String(b?.cameraMove))
            ? (b.cameraMove as ScreenplayBeat['cameraMove'])
            : defaultMove,
          durationSec: dur,
          transition: trans,
          kicker,
          headline,
          subline,
          narration,
          photoPrompt,
          mediaQuery,
          showUserLogo: hasUserImage && (idx === 0 || idx === rawBeats.length - 1 || Boolean(b?.showUserLogo)),
          stops,
          metrics,
          steps,
          countdown,
          comparison,
          quoteHighlight: typeof b?.quoteHighlight === 'string' ? b.quoteHighlight.trim().slice(0, 28) : undefined,
        };
      });

      const VALID_LOOKS = new Set<CinematicLook>([
        'golden-hour-cinema',
        'deep-space-telemetry',
        'warm-artisan-atelier',
        'editorial-documentary',
      ]);
      const draft: VideoScreenplay = {
        title: sanitizeCopy(parsed.title, fallback.title, 40),
        language: intent.language,
        voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
        hero3dKind: VALID_3D.has(parsed.hero3dKind as Hyper3DKind)
          ? (parsed.hero3dKind as Hyper3DKind)
          : fallback.hero3dKind,
        cinematicLook: VALID_LOOKS.has(parsed.cinematicLook as CinematicLook)
          ? (parsed.cinematicLook as CinematicLook)
          : fallback.cinematicLook,
        palette,
        narrativeSummary: sanitizeCopy(parsed.narrativeSummary, fallback.narrativeSummary, 160),
        beats,
      };

      return await polishScreenplayCopyWithAI(draft, prompt, langName);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Screenwriter] Attempt ${attempt + 1} failed:`, msg);
    }
  }

  return fallback;
}

/**
 * Editorial Chief Critic Pass:
 * Audits drafted beats for logical coherence, complete grammatical sentences with finite verbs,
 * 1-to-1 visual-vs-voiceover alignment, and pure natural language before rendering starts.
 */
async function polishScreenplayCopyWithAI(
  draft: VideoScreenplay,
  userPrompt: string,
  langName: string
): Promise<VideoScreenplay> {
  try {
    const compactBeats = draft.beats.map((b, i) => ({
      i,
      role: b.role,
      archetype: b.archetype,
      kicker: b.kicker,
      headline: b.headline,
      subline: b.subline,
      narration: b.narration,
      visualItems:
        b.stops?.map((s) => `${s.name}: ${s.fact}`) ||
        b.steps?.map((s) => `${s.title}: ${s.detail}`) ||
        b.metrics?.map((m) => `${m.label} (${m.value}): ${m.note}`) ||
        [],
    }));

    const criticSystem = `You are a Chief Editorial Copywriter reviewing a video script in ${langName}.
Fix EVERY beat so the video reads like an award-winning documentary or commercial:
1. LOGICAL SPINE: Beat 0 (hook, NO "Avvalo...") -> Beat 1 (how/steps) -> Beat 2 (proven value) -> Final Beat (clean conclusion).
2. SCREEN ↔ VOICE MATCH & TIGHT LUXURY COPY: Each beat's "headline" MUST be STRICT MAX 2–4 PUNCHY WORDS (<= 30 chars, e.g. "Tandirdan issiq patir", "Bir dasturxon atrofida", "Har tong yangi taʼm"). "subline" MUST be MAX 3–6 SHORT WORDS (<= 45 chars), never repeating headline. Both MUST match "narration" and "visualItems".
3. NATURAL UZBEK AGENCY VOICE & COMPLETE GRAMMAR: Every "narration" MUST be a complete natural sentence ending with a proper verb (6-10 words). Write warm, rhythmic, idiomatic Uzbek like a real Tashkent creative agency — fix literal translations ("Boshlang'ichdan dasturxonga", "Har bir non ortida inson", "Xulosa qilib aytganda", "yulduz tarmog'i", "modelga o'rgatiladi" -> "model o'qitiladi", "durak" -> "bekat").
4. ZERO FAKE CLICHES: Remove invented generic names ("AIPlatform", "Brand Studio", "UzTrain") or template headings ("Natijani belgilovchi uch ustun", "Uch qatlamli tizim") unless explicitly in user prompt.

Return STRICT JSON ONLY:
{"beats":[{"i":0,"kicker":"...","headline":"...","subline":"...","narration":"..."}]}`;

    const res = await masterRouter.executeChat({
      model: 'iportal-ai',
      messages: [
        { role: 'system', content: criticSystem },
        {
          role: 'user',
          content: `User Prompt: "${userPrompt}"\nDraft Beats:\n${JSON.stringify(compactBeats)}`,
        },
      ],
      temperature: 0.15,
      max_tokens: 1500,
      stream: false,
      reasoning_effort: 'low',
    });

    const raw = res?.response?.choices?.[0]?.message?.content?.trim() || '';
    const parsed = parseRelaxedScreenplayJson(raw);
    if (!parsed || !Array.isArray(parsed.beats)) return draft;

    const patched = draft.beats.map((orig, idx) => {
      const fix = (parsed.beats as Array<Record<string, unknown>>).find((f) => Number(f?.i) === idx);
      if (!fix) return orig;
      return {
        ...orig,
        kicker: sanitizeCopy(fix.kicker, orig.kicker, 28),
        headline: sanitizeCopy(fix.headline, orig.headline, 40),
        subline: sanitizeCopy(fix.subline, orig.subline, 64),
        narration: sanitizeCopy(fix.narration, orig.narration, 210),
      };
    });

    return { ...draft, beats: patched };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[Screenwriter Critic] Skipped polish pass cleanly:', msg);
    return draft;
  }
}
