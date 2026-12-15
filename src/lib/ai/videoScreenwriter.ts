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
  photoPrompt?: string;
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

export interface VideoScreenplay {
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

const BANNED_GENERIC_SLOP_RE = /^(?:brand\s*studio|uztrain|ai\s*platforma|studio\s*craft|kelajakka\s*qo['‘’]?shiling|yuklab\s*oling|endi\s*boshlang)$/i;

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

  const isMap = /(?:xarita|map|yo['’`]?l|poyezd|marshrut|sayohat|samarqand|toshkent)/i.test(lower);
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
          subline: 'Every meaningful detail, clearly told.',
          narration: `Let us explore the true story behind ${subject}.`,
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
          kicker: 'WHAT MATTERS',
          headline: isCountdown ? 'Ready In Seconds' : 'Three Pillars Of Quality',
          subline: 'Clear benchmarks that speak for themselves.',
          narration: 'Every stage is designed around real clarity, speed, and lasting impression.',
          countdown: isCountdown ? { number: '30', unit: 'SEC', label: 'Launch Speed' } : undefined,
          metrics: [
            { value: '100%', label: 'Clear Story', note: 'Structured from start to finish' },
            { value: '3x', label: 'Stronger Focus', note: 'Designed for real audience retention' },
            { value: '24/7', label: 'Ready Quality', note: 'Consistent look across formats' },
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
        headline: truncateWordsCleanly(intent.keyMessage, 42) || subject,
        subline: isMap ? 'Tarixiy shaharlar bo‘ylab tezkor safar' : 'Har bir bosqichda yuqori sifat va aniqlik',
        narration: `Bugun ${subject} haqidagi eng qiziqarli faktlar va muhim jihatlarni ko‘rib chiqamiz.`,
        showUserLogo: hasUserImage,
      },
      {
        id: 'b1',
        role: 'reveal',
        archetype: isMap ? 'map_route_flow' : isIsoOrTech ? 'isometric_stack' : 'timeline_steps',
        durationSec: beatDur,
        transition: 'whip',
        kicker: isMap ? 'YO‘NALISH XARITASI' : 'ASOSIY TUZILMA',
        headline: isMap ? 'Manzildan manzilga aniq yo‘l' : 'Uch qatlamli aqlli tizim',
        subline: isMap ? 'Poytaxtdan ko‘hna Samarqand sari' : 'Har bir qadam aniq maqsadga xizmat qiladi',
        narration: isMap
          ? 'Avvalo yo‘nalishdagi asosiy bekatlar va ularning o‘ziga xos tarixiga e’tibor beraylik.'
          : 'Tizim uchta asosiy qatlam orqali aniq va tartibli natija yaratadi.',
        stops: isMap
          ? [
              { name: 'Toshkent', tag: '01 · Boshlanish', fact: 'Zamonaviy poytaxt va temiryo‘l markazi' },
              { name: 'Jizzax', tag: '02 · Chorraha', fact: 'Mirzacho‘l va tog‘ oralig‘idagi ko‘hna bekat' },
              { name: 'Samarqand', tag: '03 · Manzil', fact: 'Registon va Temuriylar merosi yuragi' },
            ]
          : undefined,
        steps: !isMap
          ? [
              { step: '01', title: 'Tahlil va reja', detail: 'Vazifa chuqur o‘rganilib yo‘nalish belgilanadi' },
              { step: '02', title: 'Tizimli ishlov', detail: 'Asosiy jarayonlar bir zumda bajariladi' },
              { step: '03', title: 'Tayyor natija', detail: 'Foydalanuvchiga aniq va qulay yechim taqdim etiladi' },
            ]
          : undefined,
      },
      {
        id: 'b2',
        role: 'proof',
        archetype: isCountdown ? 'countdown_hook' : 'bento_metrics',
        durationSec: beatDur,
        transition: 'blur-swap',
        kicker: isMap ? 'SAFAR KO‘RSATKICHLARI' : 'ASOSIY KO‘RSATKICHLAR',
        headline: isCountdown ? 'Sanoqli soniyalarda tayyor' : isMap ? 'Tezlik va qulaylik uyg‘unligi' : 'Natijani belgilovchi uch ustun',
        subline: isMap ? 'Qisqa vaqtda boy tarixiy taassurot' : 'Aniq ko‘rsatkichlar bilan isbotlangan samaradorlik',
        narration: isMap
          ? 'Tezkor harakat va qulay sharoit tufayli butun safar maroqli va mazmunli o‘tadi.'
          : 'Uchta asosiy ko‘rsatkich tizimning haqiqiy kuchini yaqqol ko‘rsatib turadi.',
        countdown: isCountdown ? { number: '30', unit: 'SONIYA', label: 'Tezkor ishga tushish' } : undefined,
        metrics: isMap
          ? [
              { value: '250 km/s', label: 'Maksimal tezlik', note: 'Shaharlar orasini tez bog‘laydi' },
              { value: '2 soat', label: 'Safar vaqti', note: 'Qulay va sokin sayohat' },
              { value: '3 ta', label: 'Tarixiy bekat', note: 'Boy meros va madaniyat' },
            ]
          : [
              { value: '99%', label: 'Ishonchlilik', note: 'Barqaror va tezkor ishlash' },
              { value: '3x', label: 'Yuqori tezlik', note: 'Vaqtingizni sezilarli tejaydi' },
              { value: '24/7', label: 'Doimiy tayyorlik', note: 'Istalgan paytda uzluksiz xizmat' },
            ],
      },
      {
        id: 'b3',
        role: 'endcard',
        archetype: 'brand_logo_outro',
        durationSec: beatDur,
        transition: 'iris',
        kicker: subject.toUpperCase().slice(0, 22),
        headline: hasUserImage ? `${subject} bilan tanishing` : isMap ? 'Yangi kashfiyotlar sari' : `${subject} — yangi bosqich`,
        subline: truncateWordsCleanly(intent.keyMessage, 54) || subject,
        narration: isMap
          ? 'Shunday qilib, har bir bekat o‘z tarixi bilan unutilmas taassurot qoldiradi.'
          : `Xulosa qilib aytganda, ${subject} zamonaviy yondashuv va aniqlikni birlashtiradi.`,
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
}): Promise<VideoScreenplay> {
  const { prompt, intent, hasUserImage, targetSec, width, height, palette } = params;
  const fallback = buildCohesiveFallbackScreenplay(prompt, intent, hasUserImage, targetSec, palette);
  const skills = selectVideoSkillsContext(intent);
  const beatCount = targetSec <= 16 ? 4 : targetSec <= 26 ? 5 : 6;
  const langName =
    intent.language === 'en'
      ? 'natural idiomatic English'
      : intent.language === 'ru'
      ? 'natural idiomatic Russian'
      : 'pure literary/conversational Uzbek Latin (use proper oʻ, gʻ; NEVER Turkish spellings like "tazelik", NEVER robot translations)';
  const isVertical = height > width;

  const systemPrompt = `You are a Principal Documentary & Commercial Screenwriter.
Write ONE cohesive, meaningful ${beatCount}-beat video script (~${targetSec}s total) directly serving the user prompt. NO HTML, NO CSS! Only meaningful storytelling, real domain facts, and structured visual data.

MANDATORY STORYTELLING QUALITY RULES:
1. COHESIVE FLOW: Narration across Beat 0 -> Beat ${beatCount - 1} must read like ONE connected speech by an intelligent narrator ("Avvalo...", "Shundan so‘ng...", "Natijada..."). Never repeat the same phrase twice!
2. ZERO FAKE SLOP:
   - NEVER invent fake names like "Brand Studio", "UzTrain", "AI Platforma" unless the user gave that exact name! Use real geographic/topic titles or the user's stated brand (${intent.brandName}).
   - NEVER output an out-of-place CTA like "Yuklab oling" or "Buyurtma bering" on an educational/travel/history prompt! Match the ending naturally to the prompt (e.g. invitation to explore history for travel; store welcome for bakery/shop).
   - EVERY "metrics" item in bento_metrics MUST have ALL THREE fields filled clearly: "value" (short, e.g. "250 km/s"), "label" (2-3 words explaining WHAT the number is, e.g. "Maksimal tezlik"), and "note" (3-6 word helpful context). NEVER naked unlabeled numbers!
3. FACTUAL ACCURACY:
   - For geographic routes (e.g. Tashkent to Samarkand), ONLY list stops genuinely on that route (e.g. Toshkent -> Guliston/Jizzax -> Samarqand / Registon — NEVER irrelevant cities like Xiva!).
   - For bakery/food/shop commercials (${intent.goalCategory === 'commercial_ad' ? 'CURRENT PROMPT IS A COMMERCIAL!' : 'commercial ads'}), describe appetizing real sensations, ingredients, hospitality, and showcase uploaded logo (${hasUserImage}).
4. VISUAL ARCHETYPES (vary across beats — never repeat identical card layout twice!):
   - "hero_3d_title": Opening hook over luminous 3D stage (headline 2-5 words + kicker + 1 crisp subline).
   - "map_route_flow": Animated SVG route linking 3 real stops! Requires "stops": [{"name","tag","fact"}] (3 items).
   - "isometric_stack": 2.5D stacked tech/concept blocks! Requires "steps": [{"step","title","detail"}] (3 items).
   - "timeline_steps": Numbered 01->02->03 sequence! Requires "steps": [{"step","title","detail"}] (3 items).
   - "bento_metrics": 3 glass stat/benefit cards! Requires "metrics": [{"value","label","note"}] (3 items).
   - "countdown_hook": Radial timer gauge + urgency message! Requires "countdown": {"number","unit","label"}.
   - "comparison_split": Side-by-side contrast! Requires "comparison": {"leftTitle","leftPoints":[2],"rightTitle","rightPoints":[2]}.
   - "photo_story_card": Real full-bleed photography! Requires vivid English "photoPrompt" + crisp "headline" + "subline".
   - "kinetic_quote": Bold memorable insight + "quoteHighlight" (1-2 key words).
   - "brand_logo_outro": Strong final Beat closing lockup ("showUserLogo": ${hasUserImage}).

ACTIVE STUDIO CRAFT SKILLS: ${skills.appliedSkills.join(', ')}

Return STRICT VALID JSON ONLY (no markdown, no comments, and NEVER put unescaped double quotes inside string values — use «» or single apostrophes instead):
{
  "title": "Short clean title (<=36 chars)",
  "voiceGender": "female" | "male",
  "hero3dKind": "globe" | "prism" | "crystal" | "torus_knot" | "rings" | "none",
  "narrativeSummary": "1 sentence explaining the whole story arc",
  "beats": [
    {
      "id": "b0",
      "role": "hook",
      "archetype": "hero_3d_title",
      "durationSec": 3.2,
      "transition": "colour-flood",
      "kicker": "1-3 WORDS",
      "headline": "2-5 meaningful words in ${langName}",
      "subline": "1 short clarifying line",
      "narration": "Crisp natural spoken sentence (6-9 words in ${langName})",
      "showUserLogo": ${hasUserImage}
    }
  ]
}`;

  const userMsg = `Write the ${beatCount}-beat screenplay (~${targetSec}s, ${isVertical ? '9:16 Reels' : '16:9 Landscape'}) in ${langName}:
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
        max_tokens: 2600,
        stream: false,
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

        const headline = sanitizeCopy(b?.headline, fbBeat.headline, 64);
        const kicker = sanitizeCopy(b?.kicker, fbBeat.kicker, 28);
        const subline = sanitizeCopy(b?.subline, fbBeat.subline, 110);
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
              : fbBeat.metrics || [
                  { value: '01', label: kicker, note: headline },
                  { value: '02', label: 'Sifat darajasi', note: subline },
                  { value: '100%', label: 'Aniq natija', note: narration.slice(0, 48) },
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
              : fbBeat.steps || [
                  { step: '01', title: headline, detail: subline },
                  { step: '02', title: 'Asosiy jarayon', detail: narration.slice(0, 58) },
                  { step: '03', title: 'Yakuniy samara', detail: intent.keyMessage.slice(0, 58) },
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

        const photoPrompt =
          arch === 'photo_story_card' && typeof b?.photoPrompt === 'string' && b.photoPrompt.trim()
            ? b.photoPrompt.trim().slice(0, 180)
            : arch === 'photo_story_card'
            ? `${intent.visualDirection}, crisp cinematic photography`
            : undefined;

        return {
          id: `beat-${idx}`,
          role: typeof b?.role === 'string' ? (b.role as ScreenplayBeat['role']) : fbBeat.role,
          archetype: arch,
          durationSec: dur,
          transition: trans,
          kicker,
          headline,
          subline,
          narration,
          photoPrompt,
          showUserLogo: hasUserImage && (idx === 0 || idx === rawBeats.length - 1 || Boolean(b?.showUserLogo)),
          stops,
          metrics,
          steps,
          countdown,
          comparison,
          quoteHighlight: typeof b?.quoteHighlight === 'string' ? b.quoteHighlight.trim().slice(0, 28) : undefined,
        };
      });

      return {
        title: sanitizeCopy(parsed.title, fallback.title, 40),
        language: intent.language,
        voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
        hero3dKind: VALID_3D.has(parsed.hero3dKind as Hyper3DKind)
          ? (parsed.hero3dKind as Hyper3DKind)
          : fallback.hero3dKind,
        palette,
        narrativeSummary: sanitizeCopy(parsed.narrativeSummary, fallback.narrativeSummary, 160),
        beats,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Screenwriter] Attempt ${attempt + 1} failed:`, msg);
    }
  }

  return fallback;
}
