import { masterRouter } from '../core/router';
import type { VideoConsumerIntent } from './videoIntentArchitect';
import type { Hyper3DKind, HyperTransition } from './hyperframesVideoEngine';
import { selectVideoSkillsContext } from './videoSkillsLoader';

export type ScreenplayBeatArchetype =
  | 'hero_3d_title'
  | 'photo_story_card'
  | 'website_showcase'
  | 'map_route_flow'
  | 'isometric_stack'
  | 'timeline_steps'
  | 'bento_metrics'
  | 'countdown_hook'
  | 'comparison_split'
  | 'kinetic_quote'
  | 'brand_logo_outro'
  | 'pain_cards_fan'
  | 'bento_stack_grid'
  | 'strikethrough_compare'
  | 'terminal_typing'
  | 'matrix_nodes'
  | 'social_cta_card';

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

export interface BentoCardItem {
  icon?: string;
  title: string;
  subtitle: string;
  badge?: string;
  bad?: boolean;
}

export interface MatrixConfig {
  total: number;
  active: number;
  label: string;
  nodePrefix?: string;
}

export interface ScreenplayBeat {
  id: string;
  role: 'hook' | 'problem' | 'reveal' | 'proof' | 'payoff' | 'endcard';
  archetype: ScreenplayBeatArchetype;
  durationSec: number;
  transition: HyperTransition;
  kicker: string;
  headline: string;
  headlineAccent?: string;
  subline: string;
  narration: string;
  polarity?: 'dark' | 'light';
  highlightWord?: string;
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
  terminalLines?: string[];
  ctaKeyword?: string;
  ctaUrl?: string;
  footnote?: string;
  bentoCards?: BentoCardItem[];
  matrixConfig?: MatrixConfig;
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
  'website_showcase',
  'map_route_flow',
  'isometric_stack',
  'timeline_steps',
  'bento_metrics',
  'countdown_hook',
  'comparison_split',
  'kinetic_quote',
  'brand_logo_outro',
  'pain_cards_fan',
  'bento_stack_grid',
  'strikethrough_compare',
  'terminal_typing',
  'matrix_nodes',
  'social_cta_card',
]);

const VALID_BENTO_ICON_KEYS = [
  'globe',
  'mail',
  'server',
  'db',
  'code',
  'spark',
  'chart',
  'shield',
  'zap',
  'layers',
] as const;

const VALID_BENTO_ICON_SET = new Set<string>(VALID_BENTO_ICON_KEYS);

const VALID_TRANSITIONS = new Set<HyperTransition>(['iris', 'whip', 'blur-swap', 'colour-flood']);
const VALID_3D = new Set<Hyper3DKind>(['none', 'torus_knot', 'crystal', 'globe', 'rings', 'prism']);

const BANNED_GENERIC_SLOP_RE =
  /^(?:brand\s*studio|uztrain|ai\s*platforma?|studio\s*craft|devfree(?:\.uz)?|devai(?:\.uz)?|techflow|smartapp|freehub|kelajakka\s*qo['ʻ‘’]?shiling|yuklab\s*oling|endi\s*boshlang|.*natijani\s*belgilovchi.*|.*uch\s*qatlamli\s*(?:aqlli\s*)?tizim.*|yuqori\s*sifat\s*va\s*aniqlik|barqaror\s*va\s*tezkor\s*ishlash|three\s*pillars\s*of\s*quality|crafted\s*with\s*meaning|.*boshlang['ʻ‘’]?ichdan\s+dasturxonga.*|.*har\s+bir\s+non\s+ortida\s+inson.*|.*xulosa\s+qilib\s+aytganda.*)$/i;

const HALLUCINATED_BRAND_RULES: ReadonlyArray<{ token: string; re: RegExp }> = [
  { token: 'devfree', re: /\bdevfree(?:\.(?:uz|com|org|net|io|ai)|-cli)?\b/gi },
  { token: 'devai', re: /\bdevai(?:\.(?:uz|com|org|net|io|ai)|-cli)?\b/gi },
  { token: 'techflow', re: /\btechflow(?:\.(?:uz|com|org|net|io|ai)|-cli)?\b/gi },
  { token: 'smartapp', re: /\bsmartapp(?:\.(?:uz|com|org|net|io|ai)|-cli)?\b/gi },
  { token: 'freehub', re: /\bfreehub(?:\.(?:uz|com|org|net|io|ai)|-cli)?\b/gi },
];

function stripUnrequestedHallucinatedBrands(
  text: string,
  userPrompt?: string,
  replacement = ''
): string {
  const promptLower = (userPrompt || '').toLowerCase();
  let next = text;
  for (const rule of HALLUCINATED_BRAND_RULES) {
    if (promptLower.includes(rule.token)) continue;
    rule.re.lastIndex = 0;
    if (rule.re.test(next)) {
      rule.re.lastIndex = 0;
      next = next.replace(rule.re, replacement).replace(/\s+/g, ' ').trim();
    }
  }
  return next;
}

function truncateWordsCleanly(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sub = text.slice(0, maxLen).trimEnd();
  const lastSpace = sub.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.55)) {
    return sub.slice(0, lastSpace).trimEnd();
  }
  return sub;
}

function sanitizeCopy(
  raw: unknown,
  fallback: string,
  maxLen = 120,
  userPrompt?: string,
  brandReplacement = ''
): string {
  if (typeof raw !== 'string') return truncateWordsCleanly(fallback, maxLen);
  let cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return truncateWordsCleanly(fallback, maxLen);

  const promptLower = (userPrompt || '').toLowerCase();
  const explicitlyRequestedFake = HALLUCINATED_BRAND_RULES.some((rule) => {
    rule.re.lastIndex = 0;
    return promptLower.includes(rule.token) && rule.re.test(cleaned);
  });

  if (!explicitlyRequestedFake && BANNED_GENERIC_SLOP_RE.test(cleaned)) {
    return truncateWordsCleanly(fallback, maxLen);
  }

  cleaned = stripUnrequestedHallucinatedBrands(cleaned, userPrompt, brandReplacement);
  if (!cleaned || cleaned.length < 2) {
    return truncateWordsCleanly(fallback, maxLen);
  }

  cleaned = cleaned
    .replace(/\bdurak(?:lar)?i?\b/gi, 'bekatlari')
    .replace(/\btazelik\b/gi, 'yangilik')
    .replace(/\blezzetli\b/gi, 'mazali')
    .replace(/\bharika\b/gi, 'ajoyib');
  return truncateWordsCleanly(cleaned, maxLen);
}

function sanitizeUrlOrHandle(raw: unknown, fallback: string, userPrompt?: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, '').trim().replace(/^https?:\/\//i, '');
  if (cleaned.length < 3) return fallback;
  const promptLower = (userPrompt || '').toLowerCase();
  for (const rule of HALLUCINATED_BRAND_RULES) {
    if (promptLower.includes(rule.token)) continue;
    rule.re.lastIndex = 0;
    if (rule.re.test(cleaned)) return fallback;
  }
  return cleaned.slice(0, 56);
}

function normalizeBentoIcon(raw: unknown, fallbackKey: string): string {
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase();
    if (VALID_BENTO_ICON_SET.has(key)) return key;
    if (/web|site|http|url|net|domain/.test(key)) return 'globe';
    if (/mail|email|inbox|msg|chat|dm/.test(key)) return 'mail';
    if (/server|host|cloud|node|cpu/.test(key)) return 'server';
    if (/db|data|sql|store|cache|ram/.test(key)) return 'db';
    if (/code|dev|api|git|cli|term/.test(key)) return 'code';
    if (/chart|stat|metric|analyt|grow|money|\$/.test(key)) return 'chart';
    if (/shield|sec|lock|safe|auth/.test(key)) return 'shield';
    if (/zap|fast|speed|bolt|flash|power/.test(key)) return 'zap';
    if (/layer|stack|box|mod|grid/.test(key)) return 'layers';
  }
  return VALID_BENTO_ICON_SET.has(fallbackKey) ? fallbackKey : 'spark';
}

const TOPIC_FILLER_WORDS = new Set([
  'video',
  'rolik',
  'haqida',
  'uchun',
  'bilan',
  'qil',
  'yarat',
  'yasab',
  'ber',
  'make',
  'create',
  'about',
  'for',
  'the',
  'with',
  'and',
  'from',
  'that',
  'this',
]);

function inferDefaultSubjectTitle(_prompt: string, intent: VideoConsumerIntent): string {
  const brand = intent.brandName?.trim();
  if (brand && !BANNED_GENERIC_SLOP_RE.test(brand)) return brand;
  const words = intent.directives.cleanedPrompt
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !TOPIC_FILLER_WORDS.has(w.toLowerCase()))
    .slice(0, 3);
  if (words.length === 0) return 'Yangi Loyiha';
  const joined = words.join(' ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

function inferDomainOrHandle(prompt: string, _subject: string): string {
  const urlMatch = prompt.match(/(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i);
  if (urlMatch?.[1]) return urlMatch[1].toLowerCase().slice(0, 48);
  return 'ai.iportal.uz';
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
  const hasExplicitBrand = Boolean(intent.brandName?.trim());
  const subject = inferDefaultSubjectTitle(prompt, intent);
  const domainHandle = inferDomainOrHandle(prompt, subject);
  const lower = prompt.toLowerCase();

  const isMap = /(?:xarita|map|marshrut|poyezd|sayohat|yo['’`]?nalish|bekat)/i.test(lower);
  const isTech = /(?:izometrik|isometric|3d|kosmos|platforma|ai\b|dastur|tizim|saas|api|kod|code|llm|model|app|ilova|server|github|cloud)/i.test(lower);
  const isShort = targetSec <= 20;
  const desiredCount = isShort ? 4 : 7;
  const beatDur = Number(Math.max(3.5, Math.min(4.6, targetSec / desiredCount)).toFixed(2));

  const hero3dKind: Hyper3DKind = isMap
    ? 'globe'
    : isTech
    ? 'prism'
    : intent.tone === 'warm_artisan'
    ? 'rings'
    : 'torus_knot';

  const cinematicLook: CinematicLook = isTech
    ? 'deep-space-telemetry'
    : isMap
    ? 'golden-hour-cinema'
    : intent.tone === 'warm_artisan'
    ? 'warm-artisan-atelier'
    : 'editorial-documentary';

  const ctaKeyword = isTech ? 'START' : isMap ? 'SAFAR' : 'LINK';
  const compareRightTitle = hasExplicitBrand
    ? subject.slice(0, 22)
    : lang === 'en'
    ? 'Modern Stack'
    : 'Zamonaviy yechim';
  const cliSlug =
    (hasExplicitBrand
      ? cleanAsciiKeywords(subject, 2).replace(/\s+/g, '-').toLowerCase()
      : cleanAsciiKeywords(subject, 2).replace(/\s+/g, '-').toLowerCase()) || 'stack';

  if (lang === 'en') {
    const fullBeatsEn: ScreenplayBeat[] = [
      {
        id: 'b0',
        role: 'hook',
        archetype: 'pain_cards_fan',
        polarity: 'dark',
        durationSec: beatDur,
        transition: 'colour-flood',
        cameraMove: 'push-in',
        kicker: 'THE PROBLEM',
        headline: `Still struggling here?`,
        headlineAccent: 'There is a faster way.',
        highlightWord: 'faster',
        subline: 'Fragmented tools cost time and momentum every week.',
        narration: 'Most teams waste hours juggling slow, expensive tools every day.',
        mediaQuery: isTech ? 'software developer dark workspace' : 'modern office problem stress',
        showUserLogo: hasUserImage,
        bentoCards: [
          { icon: 'zap', title: 'Slow Setup', subtitle: 'Hours lost before real work starts', badge: '3h/day', bad: true },
          { icon: 'chart', title: 'Rising Cost', subtitle: 'Multiple paid tools stacked up', badge: '$149/mo', bad: true },
          { icon: 'shield', title: 'Fragile Flow', subtitle: 'Manual steps break under load', badge: 'ERROR', bad: true },
        ],
        footnote: `${domainHandle} · Diagnosis`,
      },
      {
        id: 'b1',
        role: 'reveal',
        archetype: isMap ? 'map_route_flow' : 'photo_story_card',
        polarity: 'light',
        durationSec: beatDur,
        transition: 'whip',
        cameraMove: 'orbit-right',
        kicker: isMap ? 'ROUTE OVERVIEW' : 'THE DISCOVERY',
        headline: isMap ? 'Every Key Stop Connected' : truncateWordsCleanly(subject, 24),
        headlineAccent: isMap ? 'One seamless line.' : 'Built for clarity.',
        highlightWord: isMap ? 'Connected' : 'clarity',
        subline: truncateWordsCleanly(intent.visualDirection, 58) || 'Real structure meets modern craft.',
        narration: isMap
          ? 'This route links three unforgettable cities in one smooth journey.'
          : 'One focused approach replaces messy patchwork with instant clarity.',
        photoPrompt: `${intent.visualDirection}, crisp editorial photography`,
        mediaQuery: isMap ? 'samarkand registan architecture' : cleanAsciiKeywords(intent.visualDirection, 4) || 'modern sleek workspace',
        stops: isMap
          ? [
              { name: 'Origin Hub', tag: '01 · Start', fact: 'Modern departure gateway' },
              { name: 'Heartland', tag: '02 · Route', fact: 'Scenic valley crossroads' },
              { name: 'Heritage City', tag: '03 · Finale', fact: 'Architectural crown jewel' },
            ]
          : undefined,
      },
      {
        id: 'b2',
        role: 'reveal',
        archetype: 'bento_stack_grid',
        polarity: 'dark',
        durationSec: beatDur,
        transition: 'blur-swap',
        cameraMove: 'orbit-right',
        kicker: 'CAPABILITIES',
        headline: 'Everything inside one stack.',
        headlineAccent: 'Ready out of the box.',
        highlightWord: 'one stack',
        subline: 'Six focused modules engineered to work together.',
        narration: 'Six core modules work together for speed, safety, and scale.',
        mediaQuery: 'modern dashboard grid interface',
        bentoCards: [
          { icon: 'globe', title: 'Global Reach', subtitle: 'Instant access anywhere', badge: 'LIVE' },
          { icon: 'zap', title: 'Fast Execution', subtitle: 'Zero lag under heavy load', badge: '60FPS' },
          { icon: 'code', title: 'Clean API', subtitle: 'Drop-in developer workflow', badge: 'SDK' },
          { icon: 'db', title: 'Smart Storage', subtitle: 'Structured data layer', badge: 'SYNC' },
          { icon: 'shield', title: 'Built-In Safety', subtitle: 'Verified reliability checks', badge: 'SAFE' },
          { icon: 'spark', title: 'Auto Polish', subtitle: 'Studio finish automatically', badge: 'PRO' },
        ],
      },
      {
        id: 'b3',
        role: 'reveal',
        archetype: isTech ? 'matrix_nodes' : 'timeline_steps',
        polarity: 'light',
        durationSec: beatDur,
        transition: 'whip',
        cameraMove: 'push-in',
        kicker: 'HOW IT WORKS',
        headline: isTech ? 'Smart Routing Under Hood' : 'Three Crisp Steps',
        headlineAccent: isTech ? 'Only active nodes run.' : 'Zero guesswork.',
        highlightWord: isTech ? 'active' : 'Steps',
        subline: isTech ? 'Precision activation cuts waste and boosts accuracy.' : 'From input to verified result in seconds.',
        narration: isTech
          ? 'Only six specialist nodes activate per task, keeping latency ultra-low.'
          : 'Three crisp steps take you from idea to finished output.',
        mediaQuery: 'minimalist tech network nodes',
        matrixConfig: isTech
          ? { total: 24, active: 6, label: '6 / 24 active nodes', nodePrefix: 'NODE' }
          : undefined,
        steps: !isTech
          ? [
              { step: '01', title: 'Capture Intent', detail: 'Define the goal in plain language' },
              { step: '02', title: 'Assemble Flow', detail: 'Structure every detail automatically' },
              { step: '03', title: 'Ship Output', detail: 'Publish ready-to-share quality' },
            ]
          : undefined,
      },
      {
        id: 'b4',
        role: 'proof',
        archetype: 'strikethrough_compare',
        polarity: 'dark',
        durationSec: beatDur,
        transition: 'blur-swap',
        cameraMove: 'settle',
        kicker: 'THE CONTRAST',
        headline: 'Old Way vs New Standard',
        headlineAccent: 'See the gap clearly.',
        highlightWord: 'New Standard',
        subline: 'Cross out busywork and keep what moves the needle.',
        narration: 'Compare hours of manual friction against one streamlined modern workflow.',
        mediaQuery: 'clean comparison minimal design',
        comparison: {
          leftTitle: 'Old Manual Way',
          leftPoints: ['Hours of scattered setup', 'Expensive extra licenses', 'Inconsistent final quality'],
          rightTitle: compareRightTitle,
          rightPoints: ['Ready in under a minute', 'All-in-one unified core', 'Consistent pro output'],
        },
      },
      {
        id: 'b5',
        role: 'payoff',
        archetype: 'bento_metrics',
        polarity: 'light',
        durationSec: beatDur,
        transition: 'whip',
        cameraMove: 'pull-back',
        kicker: 'PROVEN IMPACT',
        headline: 'Numbers That Speak',
        headlineAccent: 'Measured in practice.',
        highlightWord: 'Numbers',
        subline: 'Verified speed, reliability, and clarity on every run.',
        narration: 'Real benchmarks show four times faster output with steady reliability.',
        mediaQuery: 'minimal analytics growth chart',
        metrics: [
          { value: '4.2x', label: 'Faster Output', note: 'Compared to manual workflows' },
          { value: '99.4%', label: 'Consistency', note: 'Reliable across every project' },
          { value: '1 Click', label: 'Launch Flow', note: 'No steep learning curve' },
        ],
      },
      {
        id: 'b6',
        role: 'payoff',
        archetype: isTech ? 'terminal_typing' : 'photo_story_card',
        polarity: 'dark',
        durationSec: beatDur,
        transition: 'blur-swap',
        cameraMove: 'push-in',
        kicker: isTech ? 'LIVE IN ACTION' : 'THE RESULT',
        headline: isTech ? 'One command away.' : 'Crafted to stand out.',
        headlineAccent: isTech ? 'Watch it build.' : 'Every single frame.',
        highlightWord: isTech ? 'command' : 'stand out',
        subline: isTech ? 'Run locally or launch from the studio.' : intent.keyMessage.slice(0, 58),
        narration: isTech
          ? 'One clean command launches your entire workspace in mere seconds.'
          : 'Every detail comes together to create lasting visual impact.',
        mediaQuery: isTech ? 'terminal code dark screen' : 'cinematic warm studio light',
        terminalLines: isTech
          ? [
              `$ npx ${cliSlug} init`,
              `› Loading ${truncateWordsCleanly(subject, 24)}...`,
              '✓ Verified speed & output pipeline',
              `✓ Ready → https://${domainHandle}`,
            ]
          : undefined,
      },
      {
        id: 'b7',
        role: 'endcard',
        archetype: 'social_cta_card',
        polarity: 'dark',
        durationSec: beatDur,
        transition: 'iris',
        cameraMove: 'settle',
        kicker: 'TRY IT TODAY',
        headline: 'Ready to test it?',
        headlineAccent: `Comment "${ctaKeyword}".`,
        highlightWord: ctaKeyword,
        subline: `Save this post and visit ${domainHandle}.`,
        narration: `Save this video, comment ${ctaKeyword}, or visit ${domainHandle} now.`,
        mediaQuery: 'modern brand spotlight dark',
        showUserLogo: hasUserImage,
        ctaKeyword,
        ctaUrl: domainHandle,
        footnote: `Comment "${ctaKeyword}" → instant link · ${domainHandle}`,
      },
    ];

    const selectedEn = isShort
      ? [fullBeatsEn[0], fullBeatsEn[2], fullBeatsEn[4], fullBeatsEn[7]]
      : fullBeatsEn.slice(0, 7).map((b, idx) => (idx === 6 ? fullBeatsEn[7] : b));

    return {
      title: subject,
      language: 'en',
      voiceGender: 'female',
      hero3dKind,
      cinematicLook,
      palette,
      narrativeSummary: `Cohesive ${selectedEn.length}-chapter visual story about ${subject}`,
      beats: selectedEn,
    };
  }

  // Uzbek default 7-beat rich viral screenplay (or 4-beat when explicitly short)
  const fullBeatsUz: ScreenplayBeat[] = [
    {
      id: 'b0',
      role: 'hook',
      archetype: 'pain_cards_fan',
      polarity: 'dark',
      durationSec: beatDur,
      transition: 'colour-flood',
      cameraMove: 'push-in',
      kicker: 'MUAMMO',
      headline: `${truncateWordsCleanly(subject, 22)}`,
      headlineAccent: 'Hali ham to‘laysizmi?',
      highlightWord: 'to‘laysizmi',
      subline: 'Tarqoq vositalar har kuni vaqt va byudjetni yo‘qotadi.',
      narration: 'Ko‘pchilik hali ham sekin va qimmat vositalarga vaqt yo‘qotmoqda.',
      mediaQuery: isTech ? 'software developer dark workspace' : 'busy modern workspace desk',
      showUserLogo: hasUserImage,
      bentoCards: [
        { icon: 'zap', title: 'Sekin jarayon', subtitle: 'Har bir ishga soatlab vaqt ketadi', badge: 'SEKIN', bad: true },
        { icon: 'chart', title: 'Ortiqcha xarajat', subtitle: 'Bir nechta pullik obuna yig‘iladi', badge: 'QIMMAT', bad: true },
        { icon: 'shield', title: 'Tarqoq tizim', subtitle: 'Qo‘lda nazorat qilish murakkab', badge: 'XATO', bad: true },
      ],
      footnote: `${domainHandle} · Tahlil`,
    },
    {
      id: 'b1',
      role: 'reveal',
      archetype: isMap ? 'map_route_flow' : 'photo_story_card',
      polarity: 'light',
      durationSec: beatDur,
      transition: 'whip',
      cameraMove: 'orbit-right',
      kicker: isMap ? 'YO‘NALISH' : 'TOPILMA',
      headline: isMap ? 'Har bir bekat tirik tarix' : `${truncateWordsCleanly(subject, 24)}`,
      headlineAccent: isMap ? 'Bir yo‘lda jam.' : 'Sodda va aniq.',
      highlightWord: isMap ? 'tarix' : 'aniq',
      subline: isMap ? 'Poytaxtdan qadimiy shaharlarga qulay safar' : truncateWordsCleanly(intent.keyMessage, 48) || 'Ortiqcha murakkabliksiz yangi daraja.',
      narration: isMap
        ? 'Bu yo‘nalish uchta muhim tarixiy shaharni bir chiziqda bog‘laydi.'
        : 'Yangi yondashuv tarqoq ishlarni bitta qulay tizimga jamlaydi.',
      photoPrompt: `${intent.visualDirection}, natural cinematic lighting`,
      mediaQuery: isMap
        ? 'samarkand registan mosque'
        : isTech
        ? 'modern laptop software interface'
        : cleanAsciiKeywords(intent.visualDirection, 4) || 'cinematic brand craft',
      stops: isMap
        ? [
            { name: 'Toshkent', tag: '01 · Start', fact: 'Zamonaviy poytaxt va boshlanish nuqtasi' },
            { name: 'Jizzax', tag: '02 · Yo‘l', fact: 'Tog‘ va dasht oralig‘idagi chorraha' },
            { name: 'Samarqand', tag: '03 · Manzil', fact: 'Registon va ko‘hna meros yuragi' },
          ]
        : undefined,
    },
    {
      id: 'b2',
      role: 'reveal',
      archetype: 'bento_stack_grid',
      polarity: 'dark',
      durationSec: beatDur,
      transition: 'blur-swap',
      cameraMove: 'orbit-right',
      kicker: 'IMKONIYATLAR',
      headline: 'Kerakli hamma vosita.',
      headlineAccent: 'Hammasi bitta joyda.',
      highlightWord: 'bitta joyda',
      subline: 'Oltita asosiy modul uyg‘un ishlaydi.',
      narration: 'Oltita asosiy modul tezlik, xavfsizlik va sifatni birga ta’minlaydi.',
      mediaQuery: 'modern dashboard grid ui',
      bentoCards: [
        { icon: 'globe', title: 'Ochiq kirish', subtitle: 'Istalgan qurilmadan tezkor ish', badge: 'LIVE' },
        { icon: 'zap', title: 'Yuqori tezlik', subtitle: 'Kutishsiz darhol natija', badge: 'TEZ' },
        { icon: 'code', title: 'Aniq tuzilma', subtitle: 'Har bir detal tartibli', badge: 'PRO' },
        { icon: 'db', title: 'Xavfsiz saqlash', subtitle: 'Ma’lumotlar doim himoyada', badge: 'SYNC' },
        { icon: 'chart', title: 'Jonli tahlil', subtitle: 'Real o‘sish ko‘rsatkichlari', badge: 'DATA' },
        { icon: 'spark', title: 'Tayyor sifat', subtitle: 'Qo‘shimcha sozlashsiz ishlaydi', badge: 'AUTO' },
      ],
    },
    {
      id: 'b3',
      role: 'reveal',
      archetype: isTech ? 'matrix_nodes' : 'timeline_steps',
      polarity: 'light',
      durationSec: beatDur,
      transition: 'whip',
      cameraMove: 'push-in',
      kicker: 'ISHLASH TARTIBI',
      headline: isTech ? 'Kerakli tugunlar yonadi' : 'Uchta aniq qadam',
      headlineAccent: isTech ? 'Ortiqcha yuklama yo‘q.' : 'Tez va tartibli.',
      highlightWord: isTech ? 'Kerakli' : 'qadam',
      subline: isTech ? 'Aqlli taqsimot resursni tejaydi.' : 'G‘oyadan natijagacha aniq tartib.',
      narration: isTech
        ? 'Faqat kerakli oltita tugun ishga tushib, tezlikni keskin oshiradi.'
        : 'Uchta aniq qadam g‘oyadan tayyor natijagacha tez olib boradi.',
      mediaQuery: 'minimalist network diagram nodes',
      matrixConfig: isTech
        ? { total: 24, active: 6, label: '6 / 24 tugun faol', nodePrefix: 'MOD' }
        : undefined,
      steps: !isTech
        ? [
            { step: '01', title: 'Aniq maqsad', detail: 'Asosiy ehtiyoj bir zumda aniqlanadi' },
            { step: '02', title: 'Aqlli ijro', detail: 'Jarayon ortiqcha bosqichsiz yig‘iladi' },
            { step: '03', title: 'Sifatli natija', detail: 'Darhol qo‘llashga tayyor ko‘rinish' },
          ]
        : undefined,
    },
    {
      id: 'b4',
      role: 'proof',
      archetype: 'strikethrough_compare',
      polarity: 'dark',
      durationSec: beatDur,
      transition: 'blur-swap',
      cameraMove: 'settle',
      kicker: 'FARQI',
      headline: 'Eski usul va Yangi standart',
      headlineAccent: 'Farq bir qarashda aniq.',
      highlightWord: 'Yangi',
      subline: 'Eski cheklovlarni chizib tashlang.',
      narration: 'Eski qo‘l mehnati bilan yangi tezkor tizim farqini solishtiring.',
      mediaQuery: 'minimal dark comparison layout',
      comparison: {
        leftTitle: 'Eski usul',
        leftPoints: ['Soatlab qo‘lda ishlash', 'Bir nechta qimmat xizmat', 'Bir xil qoliplar'],
        rightTitle: compareRightTitle,
        rightPoints: ['Soniyalarda tayyor natija', 'Barchasi bitta tizimda', 'Yuqori va barqaror sifat'],
      },
    },
    {
      id: 'b5',
      role: 'payoff',
      archetype: 'bento_metrics',
      polarity: 'light',
      durationSec: beatDur,
      transition: 'whip',
      cameraMove: 'pull-back',
      kicker: 'ISBOT',
      headline: 'Raqamlardagi haqiqiy samara',
      headlineAccent: 'Amalda sinovdan o‘tgan.',
      highlightWord: 'samara',
      subline: 'Har kuni seziladigan asosiy ko‘rsatkichlar.',
      narration: 'Amaliy sinovlar to‘rt barobar tezroq va aniq natijani ko‘rsatadi.',
      mediaQuery: 'clean modern analytics chart',
      metrics: [
        { value: '4.2x', label: 'Tezroq ijro', note: 'Oddiy jarayonlarga nisbatan' },
        { value: '99%', label: 'Aniqlik', note: 'Har bir bosqichda nazorat' },
        { value: '1 daqiqa', label: 'Boshlash', note: 'Murakkab sozlashsiz' },
      ],
    },
    {
      id: 'b6',
      role: 'payoff',
      archetype: isTech ? 'terminal_typing' : 'kinetic_quote',
      polarity: 'dark',
      durationSec: beatDur,
      transition: 'blur-swap',
      cameraMove: 'push-in',
      kicker: isTech ? 'AMALDA' : 'ASOSIY FIKR',
      headline: isTech ? 'Bir buyruq bilan tayyor.' : 'Sifat — mayda detallarda.',
      headlineAccent: isTech ? 'Natija ko‘z oldingizda.' : 'Har kadrda ma’no.',
      highlightWord: isTech ? 'buyruq' : 'detallarda',
      subline: isTech ? 'Terminal orqali soniyalarda ulaning.' : truncateWordsCleanly(intent.keyMessage, 48) || subject,
      narration: isTech
        ? 'Bitta qisqa buyruq butun ish jarayonini soniyalarda ishga tushiradi.'
        : 'Haqiqiy sifat har bir detalda va aniq natijada ko‘rinadi.',
      mediaQuery: isTech ? 'dark terminal code screen' : 'warm minimalist studio light',
      terminalLines: isTech
        ? [
            `$ npx ${cliSlug} start`,
            `› Yuklanmoqda: ${truncateWordsCleanly(subject, 24)}...`,
            '✓ Barcha modullar muvaffaqiyatli ulandi',
            `✓ Tayyor → https://${domainHandle}`,
          ]
        : undefined,
      quoteHighlight: !isTech ? truncateWordsCleanly(subject, 24) : undefined,
    },
    {
      id: 'b7',
      role: 'endcard',
      archetype: 'social_cta_card',
      polarity: 'dark',
      durationSec: beatDur,
      transition: 'iris',
      cameraMove: 'settle',
      kicker: 'HAVOLA',
      headline: 'O‘zingiz sinab ko‘ring.',
      headlineAccent: `Izohda "${ctaKeyword}" yozing.`,
      highlightWord: ctaKeyword,
      subline: `Saqlang va ${domainHandle} orqali boshlang.`,
      narration: `Videoni saqlang, izohda ${ctaKeyword} yozing yoki ${domainHandle}ga kiring.`,
      mediaQuery: 'modern brand spotlight dark',
      showUserLogo: hasUserImage,
      ctaKeyword,
      ctaUrl: domainHandle,
      footnote: `Izohda "${ctaKeyword}" yozing → havola darhol keladi · ${domainHandle}`,
    },
  ];

  const selectedUz = isShort
    ? [fullBeatsUz[0], fullBeatsUz[2], fullBeatsUz[4], fullBeatsUz[7]]
    : fullBeatsUz.slice(0, 7).map((b, idx) => (idx === 6 ? fullBeatsUz[7] : b));

  return {
    title: subject,
    language: 'uz',
    voiceGender: 'female',
    hero3dKind,
    cinematicLook,
    palette,
    narrativeSummary: `${subject} haqida ${selectedUz.length} bobli dinamik vizual hikoya`,
    beats: selectedUz,
  };
}

function tryParseRelaxedJsonObject(slice: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(slice);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    try {
      const cleanedSlice = slice
        .replace(/(?<!:)\/\/[^\n]*/g, '')
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/}\s*{/g, '},{')
        .replace(/[\u201C\u201D]/g, "'")
        .replace(/[\x00-\x1F]+/g, ' ');
      const parsed = JSON.parse(cleanedSlice);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
}

/**
 * Parses screenplay JSON from LLM output and repairs slightly truncated JSON
 * by slicing to the last complete beat object inside `"beats":[...]` and closing `]}`.
 */
export function parseOrRepairScreenplayJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?|```/gi, '')
    .trim();
  const sIdx = cleaned.indexOf('{');
  if (sIdx < 0) return null;

  const fromBrace = cleaned.slice(sIdx);
  const eIdx = fromBrace.lastIndexOf('}');
  if (eIdx > 0) {
    const direct = tryParseRelaxedJsonObject(fromBrace.slice(0, eIdx + 1));
    if (direct && Array.isArray(direct.beats)) {
      return direct;
    }
  }

  // Repair truncated JSON inside `"beats":[` by finding the last complete top-level beat object `}`
  const beatsMatch = /"beats"\s*:\s*\[/.exec(fromBrace);
  if (!beatsMatch) return null;

  const arrayStartIdx = beatsMatch.index + beatsMatch[0].length;
  let inString = false;
  let escaped = false;
  let braceDepth = 0;
  let bracketDepth = 0;
  let lastCompleteBeatEnd = -1;

  for (let i = arrayStartIdx; i < fromBrace.length; i++) {
    const ch = fromBrace[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      bracketDepth++;
    } else if (ch === ']') {
      if (bracketDepth === 0 && braceDepth === 0) break;
      if (bracketDepth > 0) bracketDepth--;
    } else if (ch === '{') {
      braceDepth++;
    } else if (ch === '}') {
      if (braceDepth > 0) {
        braceDepth--;
        if (braceDepth === 0 && bracketDepth === 0) {
          lastCompleteBeatEnd = i;
        }
      }
    }
  }

  if (lastCompleteBeatEnd >= arrayStartIdx) {
    const repaired = `${fromBrace.slice(0, lastCompleteBeatEnd + 1)}]}`;
    const repairedObj = tryParseRelaxedJsonObject(repaired);
    if (repairedObj && Array.isArray(repairedObj.beats)) {
      return repairedObj;
    }
  }

  return null;
}

function parseRelaxedScreenplayJson(raw: string): Record<string, unknown> | null {
  return parseOrRepairScreenplayJson(raw);
}

const ARCHETYPE_DIVERSITY_POOL: ScreenplayBeatArchetype[] = [
  'pain_cards_fan',
  'photo_story_card',
  'bento_stack_grid',
  'matrix_nodes',
  'strikethrough_compare',
  'bento_metrics',
  'terminal_typing',
  'timeline_steps',
  'isometric_stack',
  'kinetic_quote',
  'social_cta_card',
];

/**
 * Dedicated Creative Screenwriter & Story Architect:
 * Writes a coherent, domain-accurate narrative script BEFORE any Canvas/HTML rendering,
 * producing 7–8 diverse viral chapters with zero consecutive layout repeats.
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
  const beatCount = targetSec <= 16 ? 4 : targetSec <= 24 ? 5 : targetSec <= 30 ? 6 : targetSec <= 38 ? 7 : 8;
  const langName =
    intent.language === 'en'
      ? 'natural idiomatic English'
      : intent.language === 'ru'
      ? 'natural idiomatic Russian'
      : 'pure Uzbek Latin (use oʻ, gʻ; never Turkish spellings or robot translations)';
  const isVertical = height > width;
  const subjectFallback = inferDefaultSubjectTitle(prompt, intent);
  const defaultUrl = inferDomainOrHandle(prompt, subjectFallback);

  const systemPrompt = `You are a Viral Motion Video Director & Screenwriter.
Write ONE cohesive ${beatCount}-chapter video script (~${targetSec}s, ~3.5-4.5s/beat) serving the user prompt. NO HTML/CSS.

MANDATORY RULES:
1. STRICT SUBJECT FIDELITY: If [CRAWLED WEBSITE DATA] is provided, 100% of the script MUST be about THAT website's REAL product/service — NEVER invent unrelated tools.
2. HARD ANTI-HALLUCINATION RULE: NEVER invent fictional platforms, apps, or fake domains like "DevFree", "devfree.uz", "DevAI", "FreeHub", "SmartApp", "TechFlow"! Use ONLY real brands/URLs explicitly mentioned by the user OR real existing services/facts from the [WEB SEARCH DATA] context (or well-known real services like GitHub "free-for-dev", Vercel, Cloudflare, Supabase, Groq, iPortal AI "ai.iportal.uz"). If no specific brand was requested, present the real ecosystem/collection honestly instead of making up a fake company name.
3. STRICT CREATIVE DIVERSITY & NO-REPEAT RULE:
   - NEVER repeat the same "archetype" on consecutive beats!
   - Use AT LEAST 6 DIFFERENT archetypes across a 7-8 beat video!
   - Recommended domain arcs:
     * Tech/AI/SaaS/Dev/App: pain_cards_fan -> website_showcase or photo_story_card -> bento_stack_grid (4-6 cards) -> matrix_nodes or isometric_stack -> strikethrough_compare -> bento_metrics -> terminal_typing or brand_logo_outro -> social_cta_card.
     * Business/Finance/Marketing/Product: pain_cards_fan -> photo_story_card -> bento_stack_grid -> strikethrough_compare -> bento_metrics -> timeline_steps -> brand_logo_outro -> social_cta_card.
     * History/Education/Travel/Food/Culture: hero_3d_title -> photo_story_card -> map_route_flow or timeline_steps -> bento_stack_grid -> strikethrough_compare or kinetic_quote -> bento_metrics -> photo_story_card -> social_cta_card or brand_logo_outro.
4. POPULATE RICH VISUAL FIELDS ON EVERY BEAT:
   - "kicker": short 1-2 word chapter tag (e.g. "MUAMMO", "TOPILMA", "IMKONIYATLAR", "FARQI", "ISBOT", "AMALDA", "HAVOLA").
   - "headline": 2-4 punchy words (<=30 chars).
   - "headlineAccent": optional 2-3 word punchy colored 2nd line (e.g. "Hali ham to'laysizmi?", "Barchasi bepul.", "Eng muhimi?").
   - "subline": 3-6 short words (<=45 chars).
   - "narration": 1 crisp, punchy complete sentence with a finite verb (8–12 words max, ~3.5–4.5s spoken duration!) in ${langName}, natural agency voice (NO bloated sentences, NO literal translation clichés), so a 7-beat reel lands around 28–36 seconds total.
   - "highlightWord": 1 key word from "narration" to highlight in captions.
   - "polarity": "dark" or "light" (alternate thoughtfully for visual contrast!).
   - "mediaQuery": 2-4 literal English visual keywords (NEVER Uzbek words or URLs).
   - Archetype-specific payloads (REQUIRED when using that archetype):
     * pain_cards_fan -> "bentoCards": 3 items [{ "icon":"zap|chart|shield", "title":"...", "subtitle":"...", "badge":"$20/oy", "bad":true }]. For pain_cards_fan: bentoCards (3 items, all bad: true) MUST show the real PAIN, COST, or FRICTION (e.g. Hosting "$20/oy", Domen "$15/yil", AI API "$30/oy", or "Pullik", "Sekin", "Qimmat"). NEVER write "$0", "FREE", or "BEPUL" on a pain_cards_fan card!
     * bento_stack_grid -> "bentoCards": 4-6 items [{ "icon":"globe|mail|server|db|code|spark|chart|shield|zap|layers", "title":"...", "subtitle":"...", "badge":"TAG" }]
     * strikethrough_compare / comparison_split -> "comparison": { "leftTitle":"...", "leftPoints":[2-3], "rightTitle":"...", "rightPoints":[2-3] }. For strikethrough_compare: comparison.leftTitle and comparison.leftPoints MUST be the OLD / BAD / EXPENSIVE / PROBLEM side (it gets crossed out with a red × strikethrough line!), and comparison.rightTitle and comparison.rightPoints MUST be the NEW / GOOD / FREE / SOLUTION side (it gets glowing ✓ checkmarks!).
     * bento_metrics -> "metrics": 3 items [{ "value":"...", "label":"...", "note":"..." }]
     * terminal_typing -> "terminalLines": 2-4 realistic CLI/log lines
     * matrix_nodes -> "matrixConfig": { "total":24, "active":6, "label":"6 / 24 faol" }
     * timeline_steps / isometric_stack -> "steps": 3 items [{ "step":"01", "title":"...", "detail":"..." }]
     * map_route_flow -> "stops": 3 items [{ "name":"...", "tag":"01 · ...", "fact":"..." }]
     * social_cta_card -> "ctaKeyword":"1 WORD", "ctaUrl":"${defaultUrl}", "footnote":"short subtle source/CTA hint"

Skills: ${skills.appliedSkills.join(', ')}

Return STRICT COMPACT JSON ONLY (no markdown, no comments):
{
  "title": "Short title (<=36 chars)",
  "voiceGender": "female" | "male",
  "hero3dKind": "globe" | "prism" | "crystal" | "torus_knot" | "rings" | "none",
  "cinematicLook": "golden-hour-cinema" | "deep-space-telemetry" | "warm-artisan-atelier" | "editorial-documentary",
  "narrativeSummary": "1 sentence arc",
  "beats": [
    {
      "role": "hook|problem|reveal|proof|payoff|endcard",
      "archetype": "pain_cards_fan",
      "polarity": "dark",
      "durationSec": 4.0,
      "transition": "colour-flood|whip|blur-swap|iris",
      "cameraMove": "push-in|orbit-right|pull-back|settle",
      "kicker": "MUAMMO",
      "headline": "2-4 words",
      "headlineAccent": "2-3 words",
      "subline": "3-6 words",
      "narration": "Complete sentence in ${langName}",
      "highlightWord": "keyword",
      "mediaQuery": "2-4 English keywords",
      "bentoCards": []
    }
  ]
}`;

  const siteBlock = siteContext?.trim()
    ? `[CRAWLED WEBSITE DATA — PRIMARY SOURCE OF TRUTH]\n${siteContext.trim().slice(0, 1100)}\n\n`
    : '';
  const webBlock = webContext?.trim()
    ? `[WEB SEARCH DATA]\n${webContext.trim().slice(0, 1200)}\n\n`
    : '';

  const userMsg = `${siteBlock}${webBlock}Write the ${beatCount}-beat screenplay (~${targetSec}s, ${isVertical ? '9:16 Reels' : '16:9 Landscape'}) in ${langName}:
User Prompt: "${prompt}"
${intent.brandName ? `Explicit Brand: "${intent.brandName}"` : 'Explicit Brand: NONE (do NOT invent any brand name — focus strictly on the real topic/services)'}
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
        max_tokens: 3800,
        stream: false,
        reasoning_effort: 'low',
      });
      const raw = res?.response?.choices?.[0]?.message?.content?.trim() || '';
      const parsed = parseOrRepairScreenplayJson(raw);
      const validBeats =
        parsed && Array.isArray(parsed.beats)
          ? parsed.beats.filter((b: unknown): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
          : [];
      if (!parsed || validBeats.length < 3) {
        console.warn(`[Screenwriter] Attempt ${attempt + 1} invalid/unparsed JSON (validBeats=${validBeats.length}). Snippet: ${raw.slice(0, 260)}`);
        continue;
      }

      const rawBeats = validBeats.slice(0, 9);
      const defaultDur = Number(Math.max(3.2, Math.min(5.6, targetSec / rawBeats.length)).toFixed(2));
      const usedArchetypes = new Set<ScreenplayBeatArchetype>();
      let prevArchetype: ScreenplayBeatArchetype | null = null;

      const beats: ScreenplayBeat[] = rawBeats.map((b: Record<string, unknown>, idx: number): ScreenplayBeat => {
        const fbBeat = fallback.beats[Math.min(idx, fallback.beats.length - 1)];
        const isLastBeat = idx === rawBeats.length - 1;
        const hasTerminalLines = Array.isArray(b?.terminalLines) && b.terminalLines.length > 0;
        let arch: ScreenplayBeatArchetype = VALID_ARCHETYPES.has(b?.archetype as ScreenplayBeatArchetype)
          ? (b.archetype as ScreenplayBeatArchetype)
          : fbBeat.archetype;

        if (!isLastBeat && hasTerminalLines && (arch === 'brand_logo_outro' || arch !== 'terminal_typing')) {
          arch = 'terminal_typing';
        }

        // Enforce strict NO-CONSECUTIVE-REPEAT rule
        if (prevArchetype && arch === prevArchetype) {
          const candidateFromFb = fbBeat.archetype !== prevArchetype ? fbBeat.archetype : null;
          const candidateUnused = ARCHETYPE_DIVERSITY_POOL.find(
            (a) => a !== prevArchetype && !usedArchetypes.has(a)
          );
          const candidateAny = ARCHETYPE_DIVERSITY_POOL.find((a) => a !== prevArchetype);
          arch = candidateFromFb || candidateUnused || candidateAny || 'bento_metrics';
        }
        if (!isLastBeat && hasTerminalLines && prevArchetype !== 'terminal_typing') {
          arch = 'terminal_typing';
        }
        prevArchetype = arch;
        usedArchetypes.add(arch);

        const dur = Math.max(2.6, Math.min(7.5, Number(b?.durationSec) || defaultDur));
        const trans: HyperTransition = VALID_TRANSITIONS.has(b?.transition as HyperTransition)
          ? (b.transition as HyperTransition)
          : idx === 0
          ? 'colour-flood'
          : idx % 2 === 1
          ? 'whip'
          : 'blur-swap';

        const headline = sanitizeCopy(b?.headline, fbBeat.headline, 44, prompt, subjectFallback);
        const kicker = sanitizeCopy(b?.kicker, fbBeat.kicker, 28, prompt);
        const subline = sanitizeCopy(b?.subline, fbBeat.subline, 68, prompt, subjectFallback);
        const narration = sanitizeCopy(b?.narration, fbBeat.narration, 210, prompt, subjectFallback);

        const rawAccent = typeof b?.headlineAccent === 'string' && b.headlineAccent.trim()
          ? sanitizeCopy(b.headlineAccent, '', 40, prompt)
          : fbBeat.headlineAccent;
        const headlineAccent = rawAccent || undefined;

        const polarity: 'dark' | 'light' =
          b?.polarity === 'dark' || b?.polarity === 'light'
            ? b.polarity
            : fbBeat.polarity || (idx % 2 === 0 ? 'dark' : 'light');

        const rawHighlight = typeof b?.highlightWord === 'string' && b.highlightWord.trim()
          ? sanitizeCopy(b.highlightWord, '', 26, prompt)
          : fbBeat.highlightWord;
        const highlightWord = rawHighlight || undefined;

        const rawStops = Array.isArray(b?.stops) ? b.stops : [];
        const stops: RouteStopItem[] | undefined =
          arch === 'map_route_flow'
            ? rawStops.length >= 2
              ? rawStops.slice(0, 4).map((s: Record<string, unknown>, si: number) => ({
                  name: sanitizeCopy(s?.name, `Bekat ${si + 1}`, 24, prompt),
                  tag: sanitizeCopy(s?.tag, `0${si + 1}`, 18, prompt),
                  fact: sanitizeCopy(s?.fact, 'Tarixiy va madaniy manzil', 72, prompt),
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
                  value: sanitizeCopy(m?.value, `#${mi + 1}`, 16, prompt),
                  label: sanitizeCopy(m?.label, 'Asosiy ko‘rsatkich', 28, prompt),
                  note: sanitizeCopy(m?.note, 'Aniq va ishonchli natija', 64, prompt),
                }))
              : fbBeat.metrics || [
                  { value: '4.2x', label: kicker, note: truncateWordsCleanly(headline, 44) },
                  { value: '99%', label: 'Asosiy jihat', note: truncateWordsCleanly(subline, 44) },
                  { value: '100%', label: 'Xulosa', note: truncateWordsCleanly(narration, 44) },
                ]
            : undefined;

        const rawSteps = Array.isArray(b?.steps) ? b.steps : [];
        const steps: StackOrStepItem[] | undefined =
          arch === 'isometric_stack' || arch === 'timeline_steps'
            ? rawSteps.length >= 2
              ? rawSteps.slice(0, 4).map((st: Record<string, unknown>, si: number) => ({
                  step: sanitizeCopy(st?.step, `0${si + 1}`, 10, prompt),
                  title: sanitizeCopy(st?.title, `Bosqich ${si + 1}`, 32, prompt),
                  detail: sanitizeCopy(st?.detail, 'Ketma-ket tizimli qadam', 74, prompt),
                }))
              : fbBeat.steps || [
                  { step: '01', title: truncateWordsCleanly(headline, 28), detail: truncateWordsCleanly(subline, 58) },
                  { step: '02', title: truncateWordsCleanly(kicker, 24), detail: truncateWordsCleanly(narration, 58) },
                  { step: '03', title: 'Asosiy natija', detail: truncateWordsCleanly(intent.keyMessage, 58) },
                ]
            : undefined;

        const rawCd = b?.countdown as Record<string, unknown> | undefined;
        const countdown =
          arch === 'countdown_hook'
            ? {
                number: sanitizeCopy(rawCd?.number, '30', 8, prompt),
                unit: sanitizeCopy(rawCd?.unit, intent.language === 'en' ? 'SEC' : 'SONIYA', 14, prompt),
                label: sanitizeCopy(rawCd?.label, headline, 36, prompt),
              }
            : undefined;

        const rawComp = b?.comparison as Record<string, unknown> | undefined;
        let comparison =
          arch === 'comparison_split' || arch === 'strikethrough_compare'
            ? rawComp && (rawComp.leftTitle || Array.isArray(rawComp.leftPoints))
              ? {
                  leftTitle: sanitizeCopy(rawComp?.leftTitle, 'Avvalgi usul', 28, prompt),
                  leftPoints: Array.isArray(rawComp?.leftPoints) && rawComp.leftPoints.length > 0
                    ? rawComp.leftPoints.slice(0, 3).map((p: unknown) => sanitizeCopy(p, 'Sekin va murakkab', 48, prompt))
                    : ['Sekin jarayon', 'Tarqoq ma’lumot'],
                  rightTitle: sanitizeCopy(rawComp?.rightTitle, 'Yangi yondashuv', 28, prompt, subjectFallback),
                  rightPoints: Array.isArray(rawComp?.rightPoints) && rawComp.rightPoints.length > 0
                    ? rawComp.rightPoints.slice(0, 3).map((p: unknown) => sanitizeCopy(p, 'Tez va aniq natija', 48, prompt))
                    : ['Tezkor va tizimli', 'Aniq vizual hikoya'],
                }
              : fbBeat.comparison || {
                  leftTitle: intent.language === 'en' ? 'Old Way' : 'Eski usul',
                  leftPoints:
                    intent.language === 'en'
                      ? ['Manual busywork', 'Scattered tools', 'Slow turnaround']
                      : ['Soatlab qo‘l mehnati', 'Tarqoq vositalar', 'Sekin natija'],
                  rightTitle: intent.language === 'en' ? 'New Way' : 'Yangi usul',
                  rightPoints:
                    intent.language === 'en'
                      ? ['Automated flow', 'All in one place', 'Instant results']
                      : ['Avtomatik jarayon', 'Barchasi bir joyda', 'Soniyalarda tayyor'],
                }
            : undefined;

        if (arch === 'strikethrough_compare' && comparison) {
          const POSITIVE_TITLE_RE = /\b(bepul|free|yangi|zamonaviy|tezkor|smart|pro|to['ʻ‘’]?g['ʻ‘’]?ri|optimal|real)\b/i;
          const NEGATIVE_TITLE_RE = /\b(pullik|paid|eski|qimmat|sekin|xato|tasodifiy|oddiy|qo['ʻ‘’]?lda|random|old|slow)\b/i;
          if (POSITIVE_TITLE_RE.test(comparison.leftTitle) && NEGATIVE_TITLE_RE.test(comparison.rightTitle)) {
            comparison = {
              leftTitle: comparison.rightTitle,
              leftPoints: comparison.rightPoints,
              rightTitle: comparison.leftTitle,
              rightPoints: comparison.leftPoints,
            };
          }
        }

        const rawBentoCards = Array.isArray(b?.bentoCards) ? b.bentoCards : [];
        let bentoCards: BentoCardItem[] | undefined;
        if (arch === 'pain_cards_fan') {
          const PAIN_FALLBACK_BADGES = ['$20+/oy', 'PULLIK', 'XARAJAT'] as const;
          const FAKE_FREE_PAIN_BADGE_RE = /^\s*(\$?\s*0(\s*\/\s*\w+)?|free|bepul|0\s*so['ʻ‘’]?m)\s*$/i;
          if (rawBentoCards.length >= 2) {
            bentoCards = rawBentoCards.slice(0, 4).map((c: Record<string, unknown>, ci: number) => {
              const fallbackBadge = PAIN_FALLBACK_BADGES[ci % PAIN_FALLBACK_BADGES.length];
              const sanitizedBadge = sanitizeCopy(c?.badge, fallbackBadge, 14, prompt);
              const badge = FAKE_FREE_PAIN_BADGE_RE.test(sanitizedBadge) ? fallbackBadge : sanitizedBadge;
              return {
                icon: normalizeBentoIcon(c?.icon, VALID_BENTO_ICON_KEYS[(ci + 6) % VALID_BENTO_ICON_KEYS.length]),
                title: sanitizeCopy(c?.title, `Muammo ${ci + 1}`, 28, prompt),
                subtitle: sanitizeCopy(c?.subtitle, 'Vaqt va resurs sarfi', 56, prompt),
                badge,
                bad: true,
              };
            });
          } else {
            bentoCards = [
              { icon: 'zap', title: 'Sekin jarayon', subtitle: truncateWordsCleanly(subline, 44) || 'Ko‘p vaqt ketadi', badge: '$20+/oy', bad: true },
              { icon: 'chart', title: 'Ortiqcha xarajat', subtitle: 'Har oy qo‘shimcha to‘lovlar', badge: 'PULLIK', bad: true },
              { icon: 'shield', title: 'Murakkab boshqaruv', subtitle: 'Qo‘lda nazorat qilish qiyin', badge: 'XARAJAT', bad: true },
            ];
          }
        } else if (arch === 'bento_stack_grid') {
          if (rawBentoCards.length >= 3) {
            bentoCards = rawBentoCards.slice(0, 6).map((c: Record<string, unknown>, ci: number) => ({
              icon: normalizeBentoIcon(c?.icon, VALID_BENTO_ICON_KEYS[ci % VALID_BENTO_ICON_KEYS.length]),
              title: sanitizeCopy(c?.title, `Modul ${ci + 1}`, 26, prompt),
              subtitle: sanitizeCopy(c?.subtitle, 'Qulay va tezkor imkoniyat', 52, prompt),
              badge: sanitizeCopy(c?.badge, 'PRO', 12, prompt),
              bad: false,
            }));
          } else {
            bentoCards = [
              { icon: 'globe', title: 'Ochiq tizim', subtitle: 'Istalgan joydan kirish', badge: 'LIVE' },
              { icon: 'zap', title: 'Tezkor ijro', subtitle: 'Kechikishsiz natija', badge: 'FAST' },
              { icon: 'code', title: 'Aniq tuzilma', subtitle: 'Toza va tushunarli oqim', badge: 'API' },
              { icon: 'db', title: 'Xavfsiz baza', subtitle: 'Ma’lumotlar doim tayyor', badge: 'SYNC' },
              { icon: 'chart', title: 'Jonli tahlil', subtitle: 'Aniq raqamlar nazorati', badge: 'DATA' },
              { icon: 'spark', title: 'Avto sifat', subtitle: 'Har kadrda aniqlik', badge: 'PRO' },
            ];
          }
        }

        const rawTerminal = Array.isArray(b?.terminalLines) ? b.terminalLines : [];
        const terminalLines: string[] | undefined =
          arch === 'terminal_typing'
            ? rawTerminal.length >= 2
              ? rawTerminal.slice(0, 4).map((l: unknown) => sanitizeCopy(l, '$ run --ready', 68, prompt, subjectFallback))
              : [
                  `$ npx ${defaultUrl.split('.')[0]}-cli start`,
                  `› Loading ${truncateWordsCleanly(headline, 24)}...`,
                  `✓ Ready → https://${defaultUrl}`,
                ]
            : undefined;

        const rawMatrix = b?.matrixConfig as Record<string, unknown> | undefined;
        const matrixTotal = Math.max(8, Math.min(36, Number(rawMatrix?.total) || 24));
        const matrixActive = Math.max(2, Math.min(matrixTotal, Number(rawMatrix?.active) || 6));
        const matrixConfig: MatrixConfig | undefined =
          arch === 'matrix_nodes'
            ? {
                total: matrixTotal,
                active: matrixActive,
                label: sanitizeCopy(
                  rawMatrix?.label,
                  `${matrixActive} / ${matrixTotal} ${intent.language === 'en' ? 'active' : 'faol'}`,
                  28,
                  prompt
                ),
                nodePrefix: typeof rawMatrix?.nodePrefix === 'string'
                  ? stripUnrequestedHallucinatedBrands(rawMatrix.nodePrefix.slice(0, 8), prompt, 'NODE')
                  : undefined,
              }
            : undefined;

        const ctaKeyword =
          arch === 'social_cta_card' || (typeof b?.ctaKeyword === 'string' && b.ctaKeyword.trim())
            ? sanitizeCopy(b?.ctaKeyword, fbBeat.ctaKeyword || 'START', 18, prompt)
                .split(/\s+/)[0]
                .toUpperCase()
            : undefined;

        const ctaUrl =
          arch === 'social_cta_card' || (typeof b?.ctaUrl === 'string' && b.ctaUrl.trim())
            ? sanitizeUrlOrHandle(b?.ctaUrl, fbBeat.ctaUrl || defaultUrl, prompt)
            : undefined;

        const footnote =
          typeof b?.footnote === 'string' && b.footnote.trim()
            ? sanitizeCopy(b.footnote, '', 60, prompt) || undefined
            : arch === 'social_cta_card'
            ? fbBeat.footnote || `${ctaKeyword || 'START'} → ${ctaUrl || defaultUrl}`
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

        const rawRole = typeof b?.role === 'string' ? (b.role as ScreenplayBeat['role']) : fbBeat.role;
        const role: ScreenplayBeat['role'] =
          !isLastBeat && arch === 'terminal_typing' && rawRole === 'endcard' ? 'payoff' : rawRole;

        return {
          id: `beat-${idx}`,
          role,
          archetype: arch,
          cameraMove: VALID_MOVES.has(String(b?.cameraMove))
            ? (b.cameraMove as ScreenplayBeat['cameraMove'])
            : defaultMove,
          durationSec: dur,
          transition: trans,
          kicker,
          headline,
          ...(headlineAccent ? { headlineAccent } : {}),
          subline,
          narration,
          polarity,
          ...(highlightWord ? { highlightWord } : {}),
          photoPrompt,
          mediaQuery,
          showUserLogo: hasUserImage && (idx === 0 || idx === rawBeats.length - 1 || Boolean(b?.showUserLogo)),
          stops,
          metrics,
          steps,
          countdown,
          comparison,
          quoteHighlight:
            typeof b?.quoteHighlight === 'string' && b.quoteHighlight.trim()
              ? sanitizeCopy(b.quoteHighlight, '', 28, prompt) || undefined
              : undefined,
          ...(terminalLines ? { terminalLines } : {}),
          ...(ctaKeyword ? { ctaKeyword } : {}),
          ...(ctaUrl ? { ctaUrl } : {}),
          ...(footnote ? { footnote } : {}),
          ...(bentoCards ? { bentoCards } : {}),
          ...(matrixConfig ? { matrixConfig } : {}),
        };
      });

      const VALID_LOOKS = new Set<CinematicLook>([
        'golden-hour-cinema',
        'deep-space-telemetry',
        'warm-artisan-atelier',
        'editorial-documentary',
      ]);
      const draft: VideoScreenplay = {
        title: sanitizeCopy(parsed.title, fallback.title, 40, prompt, subjectFallback),
        language: intent.language,
        voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
        hero3dKind: VALID_3D.has(parsed.hero3dKind as Hyper3DKind)
          ? (parsed.hero3dKind as Hyper3DKind)
          : fallback.hero3dKind,
        cinematicLook: VALID_LOOKS.has(parsed.cinematicLook as CinematicLook)
          ? (parsed.cinematicLook as CinematicLook)
          : fallback.cinematicLook,
        palette,
        narrativeSummary: sanitizeCopy(parsed.narrativeSummary, fallback.narrativeSummary, 160, prompt, subjectFallback),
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
        b.bentoCards?.map((c) => `${c.title}: ${c.subtitle}`) ||
        [],
    }));

    const criticSystem = `You are a Chief Editorial Copywriter reviewing a ${draft.beats.length}-chapter video script in ${langName}.
Fix EVERY beat so the video reads like an award-winning viral motion film:
1. LOGICAL SPINE: Hook/Problem -> Discovery -> Capabilities/Mechanism -> Contrast/Proof -> Terminal/Payoff -> Final CTA.
2. SCREEN ↔ VOICE MATCH & TIGHT COPY: Each beat's "headline" MUST be STRICT MAX 2–4 PUNCHY WORDS (<= 34 chars). "subline" MUST be MAX 3–6 SHORT WORDS (<= 48 chars), never repeating headline. Both MUST match "narration" and "visualItems".
3. NATURAL AGENCY VOICE & COMPLETE GRAMMAR: Every "narration" MUST be a crisp, punchy complete sentence ending with a proper verb (8–12 words max, ~3.5–4.5s spoken duration). Fix literal translations ("Boshlang'ichdan dasturxonga", "Xulosa qilib aytganda", "modelga o'rgatiladi" -> "model o'qitiladi", "durak" -> "bekat").
4. ZERO FAKE CLICHES OR HALLUCINATED BRANDS: Remove invented generic names or fake domains ("DevFree", "devfree.uz", "DevAI", "FreeHub", "SmartApp", "TechFlow", "AIPlatform", "Brand Studio", "UzTrain") unless explicitly in user prompt. Keep real services (GitHub free-for-dev, Cloudflare, Vercel, Supabase, Groq, ai.iportal.uz).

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
      max_tokens: 1650,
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
        kicker: sanitizeCopy(fix.kicker, orig.kicker, 28, userPrompt),
        headline: sanitizeCopy(fix.headline, orig.headline, 44, userPrompt, draft.title),
        subline: sanitizeCopy(fix.subline, orig.subline, 68, userPrompt, draft.title),
        narration: sanitizeCopy(fix.narration, orig.narration, 210, userPrompt, draft.title),
      };
    });

    return { ...draft, beats: patched };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[Screenwriter Critic] Skipped polish pass cleanly:', msg);
    return draft;
  }
}
