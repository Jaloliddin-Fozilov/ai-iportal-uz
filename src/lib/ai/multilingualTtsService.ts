import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { normalizeUzbekTextForTts } from '../studio/uzbekTtsNormalizer';

export type SpokenLang = 'uz' | 'ru' | 'en';

export interface LanguageSegment {
  lang: SpokenLang;
  text: string;
}

const VOICE_MAP: Record<'male' | 'female', Record<SpokenLang, string>> = {
  male: {
    uz: 'uz-UZ-SardorNeural',
    ru: 'en-US-AndrewMultilingualNeural',
    en: 'en-US-AndrewMultilingualNeural',
  },
  female: {
    uz: 'uz-UZ-MadinaNeural',
    ru: 'en-US-AvaMultilingualNeural',
    en: 'en-US-AvaMultilingualNeural',
  },
};

const VOICE_FALLBACKS: Record<'male' | 'female', Record<SpokenLang, string[]>> = {
  male: {
    uz: ['uz-UZ-SardorNeural', 'uz-UZ-SardorNeural'],
    ru: ['en-US-AndrewMultilingualNeural', 'ru-RU-DmitryNeural'],
    en: ['en-US-AndrewMultilingualNeural', 'en-US-AndrewNeural'],
  },
  female: {
    uz: ['uz-UZ-MadinaNeural', 'uz-UZ-MadinaNeural'],
    ru: ['en-US-AvaMultilingualNeural', 'ru-RU-SvetlanaNeural'],
    en: ['en-US-AvaMultilingualNeural', 'en-US-JennyNeural'],
  },
};

// Strictly English words (NOT everyday Uzbek loanwords) — always spoken in native English
const ENGLISH_LEXICON = new Set<string>([
  'ai', 'api', 'app', 'apple', 'backend', 'brand', 'browser', 'business',
  'camera', 'chatgpt', 'claude', 'cloud', 'code', 'coding', 'content', 'course',
  'crm', 'cyber', 'dashboard', 'data', 'deep', 'deploy', 'design',
  'developer', 'digital', 'docker', 'edge', 'edit', 'editor', 'email', 'engine',
  'english', 'facebook', 'fast', 'feature', 'figma', 'frame', 'framework',
  'free', 'frontend', 'full', 'future', 'game', 'gemini', 'github', 'google',
  'gpu', 'graphic', 'graphics', 'growth', 'hello', 'hero', 'high', 'hosting',
  'html', 'hybrid', 'icon', 'image', 'impact', 'intelligence', 'interface',
  'ios', 'ipad', 'iphone', 'iportal', 'javascript', 'keynote', 'landing',
  'laptop', 'launch', 'layer', 'layout', 'learning', 'level', 'life', 'light',
  'like', 'link', 'live', 'lottie', 'luxury', 'mac', 'macbook', 'machine',
  'magic', 'mail', 'market', 'memory', 'meta', 'micro', 'mobile', 'mode',
  'motion', 'movie', 'music', 'network', 'neural', 'news', 'next', 'nextjs',
  'node', 'nodejs', 'nvidia', 'offline', 'online', 'open', 'openai', 'output',
  'page', 'payment', 'pexels', 'photo', 'pixabay', 'platform', 'play', 'player',
  'plugin', 'podcast', 'portfolio', 'power', 'preview', 'price', 'prompt',
  'python', 'quality', 'quick', 'react', 'reels', 'review', 'rocket', 'route',
  'saas', 'sale', 'scale', 'scan', 'scene', 'screen', 'script', 'search',
  'service', 'setup', 'share', 'shop', 'short', 'shorts', 'show', 'showcase',
  'simple', 'site', 'skill', 'slide', 'smart', 'smooth', 'social', 'software',
  'sound', 'source', 'space', 'speed', 'split', 'startup', 'stats', 'step',
  'stock', 'store', 'story', 'storytelling', 'stream', 'style', 'subscribe',
  'support', 'svg', 'swift', 'sync', 'target', 'task', 'team', 'tech',
  'technology', 'template', 'theme', 'tiktok', 'time', 'timeline', 'title',
  'tool', 'touch', 'track', 'traffic', 'tutorial', 'typescript', 'ui', 'ultra',
  'unsplash', 'update', 'upload', 'url', 'user', 'ux', 'vercel', 'vibe',
  'view', 'viral', 'vision', 'visual', 'voice', 'voiceover', 'vox', 'web',
  'website', 'whatsapp', 'whiteboard', 'wifi', 'window', 'windows', 'workflow',
  'workspace', 'world', 'wow', 'youtube', 'zero', 'zoom',
]);

// International loanwords used naturally in Uzbek sentences (stay 'uz' when isolated,
// upgrade to 'en' when adjacent to an unambiguous English word like "AI Video Studio")
const SHARED_LOANWORDS = new Set<string>([
  'audio', 'demo', 'export', 'film', 'focus', 'global', 'instagram', 'internet',
  'logo', 'marketing', 'master', 'media', 'minimal', 'model', 'modern', 'pixel',
  'premium', 'pro', 'process', 'product', 'profile', 'project', 'promo', 'radar',
  'real', 'render', 'server', 'start', 'status', 'stop', 'studio', 'super',
  'system', 'telegram', 'test', 'text', 'token', 'top', 'trend', 'turbo',
  'vector', 'version', 'video',
]);

const UPPERCASE_ACRONYMS = new Set<string>([
  'AI', 'API', 'IT', 'HR', 'PR', 'KPI', 'CEO', 'CTO', 'MVP', 'CRM', 'ERP',
  'SAAS', 'GPU', 'CPU', 'MP4', 'HD', 'UI', 'UX', 'URL', 'SEO', 'SMM',
  'B2B', 'B2C', 'VIP', 'USD', 'VR', 'AR', 'ML', 'LLM', 'TTS', 'STT',
  '3D', '2D',
]);

const ENGLISH_CONTRACTIONS = new Set<string>([
  "don't", "doesn't", "didn't", "can't", "won't", "isn't", "aren't",
  "wasn't", "weren't", "haven't", "hasn't", "hadn't", "wouldn't", "couldn't",
  "shouldn't", "it's", "that's", "what's", "there's", "here's", "let's",
  "i'm", "you're", "we're", "they're", "i've", "you've", "we've", "they've",
  "i'll", "you'll", "we'll", "they'll", "i'd", "you'd", "he's", "she's",
]);

const KNOWN_ENGLISH_DOMAIN_LABELS = new Set<string>([
  'com', 'org', 'net', 'io', 'dev', 'tech', 'ai', 'app', 'cloud',
  'google', 'youtube', 'apple', 'github', 'iportal', 'openai', 'anthropic',
  'vercel', 'figma', 'meta', 'facebook', 'instagram', 'telegram', 'whatsapp',
  'tiktok', 'microsoft', 'amazon', 'netflix', 'spotify', 'adobe', 'canva',
  'notion', 'stripe', 'cloudflare', 'gmail', 'reddit', 'linkedin', 'discord',
  'pexels', 'pixabay', 'unsplash', 'nextjs', 'nodejs', 'react',
]);

const WEB_TLDS = new Set<string>([
  'uz', 'com', 'org', 'net', 'io', 'ai', 'dev', 'app', 'ru', 'co', 'me',
  'info', 'biz', 'edu', 'gov', 'tv', 'gg', 'tech', 'online', 'store',
  'shop', 'site', 'xyz', 'cloud',
]);

// Phonetic Uzbek spellings when English words take Uzbek agglutinative suffixes
const PHONETIC_EN_TO_UZ: Record<string, string> = {
  ai: 'ey ay',
  api: 'ey pi ay',
  app: 'ep',
  apple: 'eppl',
  backend: 'bekend',
  brand: 'brend',
  browser: 'brauzer',
  business: 'biznes',
  camera: 'kamera',
  chatgpt: 'chat ji pi ti',
  claude: 'klod',
  cloud: 'klaud',
  code: 'kod',
  coding: 'koding',
  content: 'kontent',
  course: 'kurs',
  crm: 'si ar em',
  cpu: 'si pi yu',
  ceo: 'si i o',
  cto: 'si ti o',
  dashboard: 'dashbord',
  data: 'data',
  demo: 'demo',
  deploy: 'deploy',
  design: 'dizayn',
  developer: 'developer',
  docker: 'doker',
  edge: 'edj',
  editor: 'editor',
  email: 'imeyl',
  engine: 'enjin',
  erp: 'i ar pi',
  facebook: 'feysbuk',
  figma: 'figma',
  frame: 'freym',
  framework: 'freymvork',
  frontend: 'frontend',
  game: 'geym',
  gemini: 'jemini',
  github: 'gitxab',
  google: 'gugl',
  gpu: 'ji pi yu',
  hd: 'eych di',
  hosting: 'xosting',
  hr: 'eych ar',
  html: 'eych ti em el',
  instagram: 'instagram',
  interface: 'interfeys',
  internet: 'internet',
  ios: 'ay os',
  ipad: 'ayped',
  iphone: 'ayfon',
  iportal: 'ayportal',
  it: 'ay ti',
  javascript: 'javaskript',
  keynote: 'kinout',
  kpi: 'key pi ay',
  laptop: 'leptop',
  layer: 'leyer',
  layout: 'leyaut',
  link: 'link',
  live: 'layv',
  llm: 'el el em',
  logo: 'logo',
  lottie: 'lotti',
  mac: 'mek',
  macbook: 'mekbuk',
  marketing: 'marketing',
  media: 'media',
  meta: 'meta',
  mobile: 'mobayl',
  model: 'model',
  mp4: 'em pi to‘rt',
  mvp: 'em vi pi',
  nextjs: 'nekst jeyes',
  'next.js': 'nekst jeyes',
  nodejs: 'nod jeyes',
  'node.js': 'nod jeyes',
  nvidia: 'envidia',
  offline: 'oflayn',
  online: 'onlayn',
  openai: 'open ey ay',
  page: 'peyj',
  pdf: 'pi di ef',
  pexels: 'peksels',
  pixabay: 'piksabey',
  pixel: 'piksel',
  platform: 'platforma',
  plugin: 'plagin',
  podcast: 'podkast',
  portfolio: 'portfolio',
  pr: 'pi ar',
  preview: 'privyu',
  pro: 'pro',
  product: 'produkt',
  profile: 'profil',
  project: 'proyekt',
  prompt: 'prompt',
  python: 'payton',
  react: 'riakt',
  reels: 'rils',
  render: 'render',
  review: 'rivyu',
  saas: 'saas',
  scene: 'ssena',
  screen: 'skrin',
  script: 'skript',
  seo: 'se o',
  server: 'server',
  service: 'servis',
  shop: 'shop',
  shorts: 'shorts',
  site: 'sayt',
  slide: 'slayd',
  smm: 'es em em',
  software: 'softver',
  startup: 'startap',
  store: 'stor',
  story: 'stori',
  stream: 'strim',
  studio: 'studio',
  stt: 'es ti ti',
  style: 'stayl',
  svg: 'es vi ji',
  swift: 'svift',
  system: 'sistema',
  tech: 'tex',
  telegram: 'telegram',
  template: 'shablon',
  tiktok: 'tiktok',
  timeline: 'taymlayn',
  token: 'token',
  tool: 'tul',
  trend: 'trend',
  tts: 'ti ti es',
  typescript: 'taypskript',
  ui: 'yu ay',
  unsplash: 'ansplesh',
  update: 'apdeyt',
  url: 'yu ar el',
  user: 'yuzer',
  ux: 'yu eks',
  vercel: 'versel',
  video: 'video',
  vip: 'vi ay pi',
  web: 'veb',
  website: 'vebsayt',
  whatsapp: 'vatsap',
  wifi: 'vay fay',
  windows: 'vindous',
  workflow: 'vorkflou',
  workspace: 'vorkspeys',
  youtube: 'yutyub',
  zoom: 'zum',
};

const UZBEK_APOSTROPHE_SUFFIX_RE =
  /^(da|dan|ga|ka|qa|ni|ning|lar|lari|larda|lardan|larga|larni|larning|larimiz|laringiz|imiz|ingiz|im|ing|si|i|lik|chi|cha|siz|li|dagi|gacha|niki|mi|ku|dek|day|ta)$/i;

const UZBEK_CONCAT_SUFFIX_RE =
  /^([a-zA-Z]+?)(larda|lardan|larga|larni|larning|larimiz|laringiz|lar|ning|dan|dagi|gacha|niki|imiz|ingiz|lik|siz|chi|cha|da|ga|ka|qa|ni)$/i;

const UZBEK_WORD_SUFFIX_HINT_RE =
  /(lar|lari|larda|lardan|larga|larni|larning|imiz|ingiz|dagi|gacha|niki|ning|moq|yotgan|yapti|lik|siz|cha|roq)$/i;

const CYRILLIC_RE = /[А-Яа-яЁё]/;
const APOSTROPHE_NORM_RE = /[ʼʻ‘’‛′`]/g;

function hasUzbekApostrophe(word: string): boolean {
  return /(?:o|g)['ʼʻ‘’‛′`]/i.test(word);
}

function hasEnglishOrthographicSignal(word: string): boolean {
  if (!word || hasUzbekApostrophe(word)) return false;
  if (UZBEK_WORD_SUFFIX_HINT_RE.test(word) && !ENGLISH_LEXICON.has(word.toLowerCase())) {
    return false;
  }
  const lower = word.toLowerCase();
  if (
    lower.includes('w') ||
    lower.includes('th') ||
    lower.includes('wh') ||
    lower.includes('ck') ||
    lower.includes('ght') ||
    lower.includes('tion') ||
    lower.includes('sion') ||
    lower.includes('ee') ||
    lower.includes('oo') ||
    lower.includes('ph') ||
    /qu[aeio]/i.test(lower) ||
    /c(?!h)/i.test(lower)
  ) {
    return true;
  }
  return false;
}

function isEnglishDomainLabel(label: string): boolean {
  const lower = label.toLowerCase();
  if (KNOWN_ENGLISH_DOMAIN_LABELS.has(lower) || ENGLISH_LEXICON.has(lower)) return true;
  if (UPPERCASE_ACRONYMS.has(label.toUpperCase()) && label.length >= 2) return true;
  return hasEnglishOrthographicSignal(lower);
}

function isKnownEnglishStem(stem: string): boolean {
  const lower = stem.toLowerCase();
  if (ENGLISH_LEXICON.has(lower) || lower in PHONETIC_EN_TO_UZ) return true;
  if (UPPERCASE_ACRONYMS.has(stem.toUpperCase())) return true;
  return false;
}

function phoneticEnWord(stem: string): string {
  const lower = stem.toLowerCase();
  return PHONETIC_EN_TO_UZ[lower] || stem;
}

interface RawSpan {
  text: string;
  forcedLang?: SpokenLang;
}

function expandDomainsInText(input: string): RawSpan[] {
  const domainRe =
    /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)(?:['ʼʻ‘’‛′`]([a-zA-Z]+))?(\/[^\s,!?)]*)?/g;
  const spans: RawSpan[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(domainRe)) {
    const idx = match.index ?? 0;
    const fullMatch = match[0];
    const host = match[1];
    const attachedSuffix = match[2] || '';
    const labels = host.split('.');
    const tld = labels[labels.length - 1].toLowerCase();

    // Handle tech frameworks like Next.js / Node.js / Vue.js
    if ((tld === 'js' || tld === 'ts') && labels.length === 2 && /[a-zA-Z]/.test(labels[0])) {
      if (idx > lastIndex) spans.push({ text: input.slice(lastIndex, idx) });
      const stemKey = host.toLowerCase();
      if (attachedSuffix && UZBEK_APOSTROPHE_SUFFIX_RE.test(attachedSuffix)) {
        const spokenStem = PHONETIC_EN_TO_UZ[stemKey] || `${labels[0]} ${tld === 'js' ? 'jeyes' : 'ties'}`;
        spans.push({ forcedLang: 'uz', text: `${spokenStem}${attachedSuffix.toLowerCase()}` });
      } else {
        spans.push({ forcedLang: 'en', text: `${labels[0]} ${tld.toUpperCase()}` });
      }
      lastIndex = idx + fullMatch.length;
      continue;
    }

    // Must be a known web TLD and contain at least one letter in a non-TLD label
    const hasLetterHost = labels.slice(0, -1).some((l) => /[a-zA-Z]/.test(l));
    if (!WEB_TLDS.has(tld) || !hasLetterHost) {
      continue;
    }

    if (idx > lastIndex) {
      spans.push({ text: input.slice(lastIndex, idx) });
    }

    const prefixLabels = labels.slice(0, -1);
    const hasEnglishPrefix = prefixLabels.some((lbl) => isEnglishDomainLabel(lbl));
    const suffixText =
      attachedSuffix && UZBEK_APOSTROPHE_SUFFIX_RE.test(attachedSuffix)
        ? attachedSuffix.toLowerCase()
        : '';

    if (tld === 'uz') {
      if (hasEnglishPrefix) {
        // e.g. tech.iportal.uz -> "tech dot iportal" [en] + "nuqta uz" [uz]
        spans.push({ forcedLang: 'en', text: prefixLabels.join(' dot ') });
        spans.push({ forcedLang: 'uz', text: `nuqta uz${suffixText}` });
      } else {
        // e.g. patirchi.uz -> "patirchi nuqta uz" [uz]
        spans.push({ forcedLang: 'uz', text: `${labels.join(' nuqta ')}${suffixText}` });
      }
    } else if (tld === 'ru' && !hasEnglishPrefix) {
      spans.push({ forcedLang: 'ru', text: labels.join(' точка ') });
    } else {
      // e.g. google.com, youtube.com, github.com, apple.com -> "google dot com" [en]
      spans.push({ forcedLang: 'en', text: labels.join(' dot ') });
      if (suffixText) {
        spans.push({ forcedLang: 'uz', text: suffixText });
      }
    }

    lastIndex = idx + fullMatch.length;
  }

  if (lastIndex < input.length) {
    spans.push({ text: input.slice(lastIndex) });
  }

  return spans;
}

type TokenTag = SpokenLang | 'LOAN' | 'NUM' | 'PUNCT';

interface TaggedToken {
  tag: TokenTag;
  text: string;
}

function classifyWordCore(core: string): { tag: TokenTag; normalizedCore: string } {
  if (!core) return { tag: 'PUNCT', normalizedCore: core };

  // 1. Russian: any Cyrillic letters
  if (CYRILLIC_RE.test(core)) {
    return { tag: 'ru', normalizedCore: core };
  }

  // 2. Pure numbers / numeric expressions (e.g., 2026, 50%, 1,500, $100, 10-20)
  if (/^[$€₽£+]?\d+(?:[.,:/-]\d+)*[%+$€₽£]?$/.test(core)) {
    return { tag: 'NUM', normalizedCore: core };
  }

  // 3. Apostrophe handling
  const normApos = core.replace(APOSTROPHE_NORM_RE, "'");
  if (normApos.includes("'")) {
    if (ENGLISH_CONTRACTIONS.has(normApos.toLowerCase())) {
      return { tag: 'en', normalizedCore: normApos };
    }
    const aposIdx = normApos.indexOf("'");
    const stem = normApos.slice(0, aposIdx);
    const suffix = normApos.slice(aposIdx + 1);
    if (
      stem &&
      suffix &&
      UZBEK_APOSTROPHE_SUFFIX_RE.test(suffix) &&
      (isKnownEnglishStem(stem) || hasEnglishOrthographicSignal(stem))
    ) {
      return {
        tag: 'uz',
        normalizedCore: `${phoneticEnWord(stem)}${suffix.toLowerCase()}`,
      };
    }
    // Otherwise standard Uzbek apostrophe word (o'zbek, g'oya, ma'no, etc.)
    return { tag: 'uz', normalizedCore: normApos };
  }

  // 4. Concatenated English stem + Uzbek suffix (e.g. Instagramda, Reelslar, YouTubeda)
  const concatMatch = UZBEK_CONCAT_SUFFIX_RE.exec(core);
  if (concatMatch) {
    const [, stem, suffix] = concatMatch;
    if (stem.length >= 2 && isKnownEnglishStem(stem)) {
      return {
        tag: 'uz',
        normalizedCore: `${phoneticEnWord(stem)}${suffix.toLowerCase()}`,
      };
    }
  }

  // 5. English lexicon, shared international loanwords, uppercase acronyms, or plural of lexicon item
  const lower = core.toLowerCase();
  if (SHARED_LOANWORDS.has(lower)) {
    return { tag: 'LOAN', normalizedCore: core };
  }
  if (ENGLISH_LEXICON.has(lower)) {
    return { tag: 'en', normalizedCore: core };
  }
  if (lower.endsWith('s') && lower.length > 3 && ENGLISH_LEXICON.has(lower.slice(0, -1))) {
    return { tag: 'en', normalizedCore: core };
  }
  if (UPPERCASE_ACRONYMS.has(core.toUpperCase()) && (core === core.toUpperCase() || /^(SaaS|NextJS|MP4|3D|2D)$/i.test(core))) {
    return { tag: 'en', normalizedCore: core };
  }

  // 6. Strong English orthographic signals on Latin words without Uzbek apostrophes
  if (hasEnglishOrthographicSignal(core)) {
    return { tag: 'en', normalizedCore: core };
  }

  // 7. Default Uzbek
  return { tag: 'uz', normalizedCore: core };
}

function tokenizeUnforcedSpan(text: string): TaggedToken[] {
  const tokens: TaggedToken[] = [];
  const rawParts = text.split(/\s+/).filter(Boolean);

  for (const part of rawParts) {
    // Separate leading/trailing punctuation while keeping currency/percent/inner apostrophes intact
    const m = /^([("«„'‘[]*)(.*?)([)"»”'’\].,!?;:…]*)$/.exec(part);
    if (!m) {
      tokens.push({ tag: 'PUNCT', text: part });
      continue;
    }
    const [, lead, core, trail] = m;
    if (!core) {
      tokens.push({ tag: 'PUNCT', text: part });
      continue;
    }

    // Handle hyphenated compound like "AI-powered" or "2026-yil" or "o'z-o'zidan"
    if (core.includes('-') && !/^\d+(?:-\d+)+$/.test(core)) {
      const subParts = core.split('-');
      const allDigitsOrUz = subParts.some((s) => /^\d+$/.test(s)) || hasUzbekApostrophe(core);
      if (!allDigitsOrUz && subParts.every((s) => classifyWordCore(s).tag === 'en')) {
        tokens.push({ tag: 'en', text: `${lead}${core}${trail}` });
        continue;
      }
      if (subParts.every((s) => classifyWordCore(s).tag === 'ru')) {
        tokens.push({ tag: 'ru', text: `${lead}${core}${trail}` });
        continue;
      }
    }

    const { tag, normalizedCore } = classifyWordCore(core);
    tokens.push({ tag, text: `${lead}${normalizedCore}${trail}` });
  }

  return tokens;
}

function resolveTokenLanguages(tokens: TaggedToken[], defaultLang: SpokenLang): Array<{ lang: SpokenLang; text: string }> {
  // Contextual pass: upgrade SHARED_LOANWORDS ('LOAN') to 'en' when adjacent to an English token
  // (e.g. "AI Video Studio" -> all 'en', while standalone "Ushbu video..." stays smooth 'uz').
  const tags: TokenTag[] = tokens.map((t) => t.tag);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < tags.length; i++) {
      if (tags[i] !== 'LOAN') continue;
      const prev = i > 0 ? tags[i - 1] : null;
      const next = i + 1 < tags.length ? tags[i + 1] : null;
      if (prev === 'en' || next === 'en') {
        tags[i] = 'en';
        changed = true;
      }
    }
  }
  for (let i = 0; i < tags.length; i++) {
    if (tags[i] === 'LOAN') {
      tags[i] = defaultLang === 'en' ? 'en' : 'uz';
    }
  }

  const resolved: Array<{ lang: SpokenLang; text: string }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const tag = tags[i];
    if (tag === 'uz' || tag === 'ru' || tag === 'en') {
      resolved.push({ lang: tag, text: tok.text });
      continue;
    }

    // Find nearest explicit language neighbors
    let prevLang: SpokenLang | null = null;
    for (let j = i - 1; j >= 0; j--) {
      const t = tags[j];
      if (t === 'uz' || t === 'ru' || t === 'en') {
        prevLang = t;
        break;
      }
    }

    let nextLang: SpokenLang | null = null;
    for (let j = i + 1; j < tokens.length; j++) {
      const t = tags[j];
      if (t === 'uz' || t === 'ru' || t === 'en') {
        nextLang = t;
        break;
      }
    }

    if (tag === 'NUM') {
      if (prevLang === 'ru' && (nextLang === 'ru' || nextLang === null)) {
        resolved.push({ lang: 'ru', text: tok.text });
      } else if (prevLang === null && nextLang === 'ru') {
        resolved.push({ lang: 'ru', text: tok.text });
      } else if (prevLang === 'ru' && nextLang === 'ru') {
        resolved.push({ lang: 'ru', text: tok.text });
      } else if (prevLang === 'en' && nextLang === 'en') {
        resolved.push({ lang: 'en', text: tok.text });
      } else {
        resolved.push({ lang: defaultLang, text: tok.text });
      }
      continue;
    }

    // PUNCT attaches to previous segment if available, else next, else defaultLang
    resolved.push({
      lang: prevLang || nextLang || defaultLang,
      text: tok.text,
    });
  }

  return resolved;
}

function normalizeSegmentText(lang: SpokenLang, text: string): string {
  const cleaned = text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  if (lang === 'uz') {
    // Use official Unicode oʻ / gʻ (\u02BB) and intra-word glottal stop ʼ (\u02BC) for Edge uz-UZ Neural voices
    return normalizeUzbekTextForTts(cleaned, { forEdgeNeural: true });
  }

  return cleaned;
}

/**
 * Splits mixed Uzbek + Russian + English text into consecutive language-tagged segments
 * for native multi-voice code-switching synthesis.
 */
export function segmentMultilingualText(
  rawText: string,
  defaultLang: SpokenLang = 'uz'
): LanguageSegment[] {
  const cleanInput = rawText
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\t\r\n]+/g, ' ')
    .trim();

  if (!cleanInput) return [];

  const spans = expandDomainsInText(cleanInput);
  const tokens: TaggedToken[] = [];

  for (const span of spans) {
    if (span.forcedLang) {
      tokens.push({ tag: span.forcedLang, text: span.text });
    } else {
      tokens.push(...tokenizeUnforcedSpan(span.text));
    }
  }

  const tagged = resolveTokenLanguages(tokens, defaultLang);

  // Merge consecutive tokens with the same language
  const merged: LanguageSegment[] = [];
  for (const item of tagged) {
    if (!item.text.trim()) continue;
    const last = merged[merged.length - 1];
    if (last && last.lang === item.lang) {
      last.text = `${last.text} ${item.text}`;
    } else {
      merged.push({ lang: item.lang, text: item.text });
    }
  }

  // Normalize each merged segment and drop empty / punctuation-only segments
  const finalSegments: LanguageSegment[] = [];
  for (const seg of merged) {
    const norm = normalizeSegmentText(seg.lang, seg.text);
    if (!norm || !/[\p{L}\d]/u.test(norm)) continue;
    const prev = finalSegments[finalSegments.length - 1];
    if (prev && prev.lang === seg.lang) {
      prev.text = `${prev.text} ${norm}`.replace(/\s+/g, ' ').trim();
    } else {
      finalSegments.push({ lang: seg.lang, text: norm });
    }
  }

  return finalSegments;
}

function escapeXmlForSsml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function synthesizeEdgeSegmentOnce(
  text: string,
  voice: string,
  rate: string
): Promise<Buffer> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 25000,
  });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXmlForSsml(text), { rate });

    const chunks: Buffer[] = [];
    audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));

    const buf = await new Promise<Buffer>((resolve, reject) => {
      audioStream.on('end', () => resolve(Buffer.concat(chunks)));
      audioStream.on('error', (err: unknown) => reject(err));
    });
    if (!buf || buf.length < 128) {
      throw new Error(`Empty audio returned for voice ${voice}`);
    }
    return buf;
  } finally {
    try {
      tts.close();
    } catch {}
  }
}

async function synthesizeEdgeSegmentWithRetry(
  text: string,
  candidateVoices: string[],
  rate: string
): Promise<{ buffer: Buffer; voiceUsed: string }> {
  let lastErr: unknown = null;
  for (let i = 0; i < candidateVoices.length; i++) {
    const voice = candidateVoices[i];
    try {
      const buffer = await synthesizeEdgeSegmentOnce(text, voice, rate);
      return { buffer, voiceUsed: voice };
    } catch (err) {
      lastErr = err;
      if (i < candidateVoices.length - 1) {
        await new Promise((r) => setTimeout(r, 220));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || 'Edge TTS synthesis failed'));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const runWorker = async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  };
  const poolSize = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: poolSize }, () => runWorker()));
  return results;
}

function resolveFfmpegBin(): string {
  const candidates = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
  for (const c of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }
  return 'ffmpeg';
}

function runFfmpeg(ffmpegBin: string, args: string[]): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(/*turbopackIgnore: true*/ ffmpegBin, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {}
      reject(new Error('FFmpeg timeout'));
    }, 25000);

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-300)}`));
    });
  });
}

/**
 * Synthesizes multilingual code-switched speech (Uzbek + Russian + English inside one sentence)
 * using gender-matched Microsoft Edge Neural HD voices and FFmpeg seamless breath-padded stitching.
 */
export async function synthesizeMultilingualSpeech(params: {
  text: string;
  gender: 'male' | 'female';
  defaultLang?: SpokenLang;
  rate?: string;
}): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  voice: string;
  segmentsCount: number;
  languagesUsed: SpokenLang[];
}> {
  const defaultLang: SpokenLang = params.defaultLang || 'uz';
  const rate = params.rate || '+4%';
  const segments = segmentMultilingualText(params.text, defaultLang);

  if (segments.length === 0) {
    throw new Error("Matn bo'sh bo'lishi mumkin emas.");
  }

  const voices = VOICE_MAP[params.gender];
  const fallbackMap = VOICE_FALLBACKS[params.gender];
  const languagesUsed = Array.from(new Set(segments.map((s) => s.lang)));

  // Coalesce adjacent segments sharing the exact same primary voice (e.g. RU + EN on MultilingualNeural)
  // so Russian+English phrases flow in one natural breath with fewer WebSocket calls.
  const synthQueue: Array<{ text: string; candidates: string[] }> = [];
  for (const seg of segments) {
    const primary = voices[seg.lang];
    const prev = synthQueue[synthQueue.length - 1];
    if (prev && prev.candidates[0] === primary) {
      prev.text = `${prev.text} ${seg.text}`.replace(/\s+/g, ' ').trim();
    } else {
      synthQueue.push({ text: seg.text, candidates: fallbackMap[seg.lang] });
    }
  }

  // Synthesize segments with bounded concurrency (max 3 sockets) + per-segment retry/fallback
  const synthResults = await mapWithConcurrency(synthQueue, 3, (job) =>
    synthesizeEdgeSegmentWithRetry(job.text, job.candidates, rate)
  );
  const segmentBuffers = synthResults.map((r) => r.buffer);
  const voicesActuallyUsed = Array.from(new Set(synthResults.map((r) => r.voiceUsed)));
  const primaryVoice =
    voicesActuallyUsed.length > 0
      ? voicesActuallyUsed.join('+')
      : languagesUsed.map((l) => voices[l]).join('+');

  const tmpBaseDir = fs.existsSync(/*turbopackIgnore: true*/ '/tmp') ? '/tmp' : os.tmpdir();
  const jobTag = `iportal-mtts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tempFiles: string[] = [];
  const ffmpegBin = resolveFfmpegBin();

  try {
    if (segmentBuffers.length === 1) {
      const inPath = path.join(/*turbopackIgnore: true*/ tmpBaseDir, `${jobTag}-seg-0.mp3`);
      const outPath = path.join(/*turbopackIgnore: true*/ tmpBaseDir, `${jobTag}-out.mp3`);
      tempFiles.push(inPath, outPath);
      fs.writeFileSync(/*turbopackIgnore: true*/ inPath, segmentBuffers[0]);

      try {
        await runFfmpeg(ffmpegBin, [
          '-y',
          '-v',
          'error',
          '-i',
          inPath,
          '-af',
          'silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB:detection=peak,areverse,aformat=sample_rates=24000:channel_layouts=mono,loudnorm=I=-16:TP=-1.5:LRA=11',
          '-ar',
          '24000',
          '-ac',
          '1',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '128k',
          outPath,
        ]);

        if (fs.existsSync(/*turbopackIgnore: true*/ outPath)) {
          const mastered = fs.readFileSync(/*turbopackIgnore: true*/ outPath);
          if (mastered.length > 128) {
            return {
              audioBuffer: mastered,
              contentType: 'audio/mpeg',
              voice: primaryVoice,
              segmentsCount: 1,
              languagesUsed,
            };
          }
        }
      } catch {
        // Return raw Edge MP3 if FFmpeg is unavailable or fails on tiny clip
      }

      return {
        audioBuffer: segmentBuffers[0],
        contentType: 'audio/mpeg',
        voice: primaryVoice,
        segmentsCount: 1,
        languagesUsed,
      };
    }

    // 2+ segments: write temp MP3s and stitch seamlessly with FFmpeg
    const inputArgs: string[] = ['-y', '-v', 'error'];
    const filterChains: string[] = [];
    const concatInputs: string[] = [];

    for (let i = 0; i < segmentBuffers.length; i++) {
      const segPath = path.join(/*turbopackIgnore: true*/ tmpBaseDir, `${jobTag}-seg-${i}.mp3`);
      tempFiles.push(segPath);
      fs.writeFileSync(/*turbopackIgnore: true*/ segPath, segmentBuffers[i]);
      inputArgs.push('-i', segPath);

      const trimAndNorm =
        'silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB:detection=peak,' +
        'areverse,' +
        'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB:detection=peak,' +
        'areverse,' +
        'aformat=sample_rates=24000:channel_layouts=mono,' +
        'loudnorm=I=-16:TP=-1.5:LRA=11';

      const padSuffix = i < segmentBuffers.length - 1 ? ',apad=pad_dur=0.035' : '';
      filterChains.push(`[${i}:a]${trimAndNorm}${padSuffix}[a${i}]`);
      concatInputs.push(`[a${i}]`);
    }

    const outPath = path.join(/*turbopackIgnore: true*/ tmpBaseDir, `${jobTag}-stitched.mp3`);
    tempFiles.push(outPath);

    const filterComplex = `${filterChains.join(';')};${concatInputs.join('')}concat=n=${segmentBuffers.length}:v=0:a=1[outa]`;

    await runFfmpeg(ffmpegBin, [
      ...inputArgs,
      '-filter_complex',
      filterComplex,
      '-map',
      '[outa]',
      '-ar',
      '24000',
      '-ac',
      '1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      outPath,
    ]);

    const stitchedBuffer = fs.readFileSync(/*turbopackIgnore: true*/ outPath);
    if (!stitchedBuffer || stitchedBuffer.length < 128) {
      throw new Error('FFmpeg stitched audio output was empty');
    }

    return {
      audioBuffer: stitchedBuffer,
      contentType: 'audio/mpeg',
      voice: primaryVoice,
      segmentsCount: segments.length,
      languagesUsed,
    };
  } finally {
    for (const fp of tempFiles) {
      try {
        if (fs.existsSync(/*turbopackIgnore: true*/ fp)) {
          fs.unlinkSync(/*turbopackIgnore: true*/ fp);
        }
      } catch {}
    }
  }
}
