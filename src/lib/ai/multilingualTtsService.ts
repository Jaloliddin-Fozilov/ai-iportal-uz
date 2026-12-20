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

const VOICE_CANDIDATES: Record<'male' | 'female', Record<SpokenLang, string[]>> = {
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

const CYRILLIC_RE = /[А-Яа-яЁёЎўҚқҒғҲҳ]/;
const APOSTROPHE_NORM_RE = /[ʼʻ‘’‛′`]/g;

const WEB_TLDS = new Set<string>([
  'uz', 'com', 'org', 'net', 'io', 'ai', 'dev', 'app', 'ru', 'co', 'me',
  'info', 'biz', 'edu', 'gov', 'tv', 'gg', 'tech', 'online', 'store',
  'shop', 'site', 'xyz', 'cloud',
]);

// Case-sensitive ambiguous uppercase acronyms (to avoid colliding with Uzbek words like "it", "ol", "or")
const CASE_SENSITIVE_ACRONYMS: Record<string, string> = {
  AI: 'ey ay',
  IT: 'ay ti',
  PR: 'pi ar',
  AR: 'ey ar',
  VR: 'vi ar',
  HR: 'eych ar',
  UI: 'yu ay',
  UX: 'yu eks',
  ML: 'em el',
  OS: 'o es',
  TV: 'ti vi',
};

// Case-insensitive acronyms & alphanumeric tech codes
const CASE_INSENSITIVE_ACRONYMS: Record<string, string> = {
  api: 'ey pi ay',
  kpi: 'key pi ay',
  ceo: 'si i o',
  cto: 'si ti o',
  mvp: 'em vi pi',
  crm: 'si ar em',
  erp: 'i ar pi',
  saas: 'saas',
  gpu: 'ji pi yu',
  cpu: 'si pi yu',
  mp4: "em pi to'rt",
  hd: 'eych di',
  url: 'yu ar el',
  seo: 'se o',
  smm: 'es em em',
  b2b: 'bi tu bi',
  b2c: 'bi tu si',
  vip: 'vi ay pi',
  usd: 'dollar',
  llm: 'el el em',
  tts: 'ti ti es',
  stt: 'es ti ti',
  html: 'eych ti em el',
  css: 'si es es',
  sql: 'es kyu el',
  sdk: 'es di key',
  pdf: 'pi di ef',
  svg: 'es vi ji',
  fps: 'ef pi es',
  '3d': 'uch di',
  '2d': 'ikki di',
};

// Multi-word English phrases (ordered longest-first before single-word rules)
const MULTI_WORD_EN_PHRASES: ReadonlyArray<[RegExp, string]> = [
  [/\bai\s+video\s+studio\b/gi, 'ey ay video studio'],
  [/\bartificial\s+intelligence\b/gi, 'artifishl intellijens'],
  [/\bcall\s+to\s+action\b/gi, 'kol tu ekshn'],
  [/\bmachine\s+learning\b/gi, 'mashin lyorning'],
  [/\bdeep\s+learning\b/gi, 'dip lyorning'],
  [/\bopen\s+source\b/gi, 'open sors'],
  [/\bfull[\s-]+stack\b/gi, 'ful stek'],
  [/\buser\s+experience\b/gi, 'yuzer ikspiriens'],
  [/\buser\s+interface\b/gi, 'yuzer interfeys'],
  [/\breal[\s-]+time\b/gi, 'rial taym'],
  [/\bmotion\s+graphics\b/gi, 'moushn grafiks'],
  [/\blanding\s+page\b/gi, 'lending peyj'],
  [/\bsocial\s+media\b/gi, 'soushl media'],
  [/\bcloud\s+hosting\b/gi, 'klaud xosting'],
  [/\bvideo\s+studio\b/gi, 'video studio'],
  [/\bweb\s+search\b/gi, 'veb syorch'],
  [/\be-?commerce\b/gi, 'i kommers'],
  [/\bcase\s+study\b/gi, 'keys stadi'],
  [/\bbest\s+practice\b/gi, 'best praktis'],
];

// Everyday Uzbek international loanwords — kept natural without English mangling
const UZBEK_NATURAL_LOANWORDS = new Set<string>([
  'audio', 'biznes', 'demo', 'dizayn', 'eksport', 'export', 'film', 'fokus',
  'format', 'global', 'instagram', 'internet', 'kamera', 'logo', 'marketing',
  'media', 'minimal', 'model', 'modern', 'pixel', 'platforma', 'portal',
  'premium', 'pro', 'promo', 'radar', 'real', 'render', 'server', 'sistema',
  'start', 'status', 'stop', 'studio', 'super', 'telegram', 'test', 'token',
  'trend', 'turbo', 'vector', 'video',
]);

// Comprehensive English-to-Uzbek phonetic dictionary (brands, tech, business, video, web)
const PHONETIC_EN_TO_UZ: Record<string, string> = {
  // Tech brands & tools
  apple: 'eppl',
  app: 'ep',
  apps: 'eps',
  google: 'gugl',
  youtube: 'yutyub',
  facebook: 'feysbuk',
  whatsapp: 'vatsap',
  tiktok: 'tiktok',
  openai: 'open ey ay',
  chatgpt: 'chat ji pi ti',
  claude: 'klod',
  gemini: 'jemini',
  anthropic: 'ansropik',
  github: 'gitxab',
  iportal: 'ayportal',
  iphone: 'ayfon',
  ipad: 'ayped',
  ios: 'ay os',
  mac: 'mek',
  macbook: 'mekbuk',
  windows: 'vindous',
  nvidia: 'envidia',
  vercel: 'versel',
  figma: 'figma',
  canva: 'kanva',
  notion: 'noushn',
  stripe: 'strayp',
  cloudflare: 'klaudfler',
  docker: 'doker',
  python: 'payton',
  javascript: 'javaskript',
  typescript: 'taypskript',
  react: 'riakt',
  nextjs: 'nekst jeyes',
  'next.js': 'nekst jeyes',
  nodejs: 'nod jeyes',
  'node.js': 'nod jeyes',
  vuejs: 'vyu jeyes',
  'vue.js': 'vyu jeyes',
  swift: 'svift',
  kubernetes: 'kubernetis',
  pixabay: 'piksabey',
  pexels: 'peksels',
  unsplash: 'ansplesh',
  lottie: 'lotti',
  reels: 'rils',
  shorts: 'shorts',
  remotion: 'rimoushn',
  ffmpeg: 'ef ef em peg',
  whisper: 'visper',
  elevenlabs: 'ilevenlabs',
  groq: 'grok',
  supabase: 'supabeys',
  firebase: 'fayrbeys',
  tailwind: 'teylvind',
  cursor: 'kursor',
  capcut: 'kepkat',
  photoshop: 'fotoshop',
  illustrator: 'illyustrator',
  premiere: 'premyer',
  blender: 'blender',
  midjourney: 'midjorni',
  runway: 'ranvey',
  heygen: 'xeyjen',
  chrome: 'xrom',
  safari: 'safari',
  android: 'android',
  linux: 'linuks',
  macos: 'mek os',
  microsoft: 'maykrosoft',
  amazon: 'amazon',
  netflix: 'netfliks',
  spotify: 'spotifay',
  adobe: 'adobi',
  linkedin: 'linked in',
  discord: 'diskord',
  reddit: 'reddit',
  meta: 'meta',
  gmail: 'ji meyl',

  // General tech, business, marketing & video words
  machine: 'mashin',
  learning: 'lyorning',
  deep: 'dip',
  neural: 'nyural',
  cloud: 'klaud',
  hosting: 'xosting',
  design: 'dizayn',
  business: 'biznes',
  camera: 'kamera',
  code: 'kod',
  coding: 'koding',
  content: 'kontent',
  course: 'kurs',
  cyber: 'sayber',
  cybersecurity: 'saybersekuriti',
  dashboard: 'dashbord',
  data: 'data',
  deploy: 'deploy',
  deployment: 'deployment',
  developer: 'developer',
  digital: 'dijital',
  edge: 'edj',
  edit: 'edit',
  editor: 'editor',
  email: 'imeyl',
  engine: 'enjin',
  english: 'inglish',
  fast: 'fast',
  feature: 'ficher',
  features: 'fichers',
  frame: 'freym',
  frames: 'freyms',
  framework: 'freymvork',
  free: 'fri',
  frontend: 'frontend',
  backend: 'bekend',
  full: 'ful',
  future: 'fyucher',
  game: 'geym',
  games: 'geyms',
  graphic: 'grafik',
  graphics: 'grafiks',
  growth: 'grout',
  hello: 'xello',
  welcome: 'velkam',
  hero: 'xiro',
  high: 'xay',
  hybrid: 'xaybrid',
  icon: 'aykon',
  image: 'imeyj',
  images: 'imeyjs',
  impact: 'impakt',
  insight: 'insayt',
  insights: 'insayts',
  intelligence: 'intellijens',
  interface: 'interfeys',
  keynote: 'kinout',
  landing: 'lending',
  laptop: 'leptop',
  launch: 'lonch',
  layer: 'leyer',
  layers: 'leyers',
  layout: 'leyaut',
  level: 'level',
  life: 'layf',
  light: 'layt',
  like: 'layk',
  likes: 'layks',
  link: 'link',
  live: 'layv',
  luxury: 'laksheri',
  magic: 'mejik',
  mail: 'meyl',
  market: 'market',
  marketplace: 'marketpleys',
  memory: 'memori',
  micro: 'maykro',
  mobile: 'mobayl',
  mode: 'moud',
  motion: 'moushn',
  movie: 'muvi',
  music: 'myuzik',
  network: 'netvork',
  news: 'nyus',
  newsletter: 'nyusletter',
  offline: 'oflayn',
  online: 'onlayn',
  open: 'open',
  output: 'autput',
  page: 'peyj',
  pages: 'peyjs',
  payment: 'peyment',
  performance: 'performans',
  photo: 'foto',
  platform: 'platform',
  play: 'pley',
  player: 'pleyer',
  plugin: 'plagin',
  podcast: 'podkast',
  portfolio: 'portfolio',
  power: 'pauer',
  powered: 'pauerd',
  preview: 'privyu',
  price: 'prays',
  pricing: 'praysing',
  privacy: 'prayvasi',
  product: 'produkt',
  profile: 'profil',
  project: 'proyekt',
  prompt: 'prompt',
  quality: 'kvoliti',
  quick: 'kvik',
  release: 'riliz',
  review: 'rivyu',
  roadmap: 'roudmap',
  rocket: 'roket',
  route: 'raut',
  sale: 'seyl',
  sales: 'seyls',
  scale: 'skeyl',
  scan: 'skan',
  scene: 'sin',
  screen: 'skrin',
  script: 'skript',
  search: 'syorch',
  security: 'sekuriti',
  service: 'servis',
  setup: 'setap',
  share: 'sher',
  shop: 'shop',
  short: 'short',
  show: 'shou',
  showcase: 'shoukeys',
  simple: 'simpl',
  site: 'sayt',
  skill: 'skil',
  skills: 'skils',
  slide: 'slayd',
  slides: 'slayds',
  smart: 'smart',
  smooth: 'smuz',
  social: 'soushl',
  software: 'softver',
  solution: 'solyushn',
  sound: 'saund',
  source: 'sors',
  space: 'speys',
  speed: 'spid',
  split: 'split',
  startup: 'startap',
  stats: 'stats',
  step: 'step',
  stock: 'stok',
  store: 'stor',
  story: 'stori',
  storytelling: 'storitelling',
  strategy: 'strateji',
  stream: 'strim',
  style: 'stayl',
  subscribe: 'sabskrayb',
  subscription: 'sabskripshn',
  subtitle: 'sabtaytl',
  success: 'sakses',
  support: 'sapport',
  sync: 'sink',
  target: 'target',
  task: 'task',
  team: 'tim',
  tech: 'tek',
  technology: 'teknoloji',
  template: 'templeyt',
  templates: 'templeyts',
  theme: 'tim',
  thumbnail: 'sambneyl',
  time: 'taym',
  timeline: 'taymlayn',
  title: 'taytl',
  tool: 'tul',
  tools: 'tuls',
  touch: 'tach',
  track: 'trak',
  traffic: 'trafik',
  tutorial: 'tyutorial',
  ultra: 'ultra',
  update: 'apdeyt',
  upgrade: 'apgreyd',
  upload: 'apload',
  user: 'yuzer',
  users: 'yuzers',
  value: 'velyu',
  vibe: 'vayb',
  view: 'vyu',
  views: 'vyus',
  viral: 'vayral',
  vision: 'vijn',
  visual: 'vijual',
  voice: 'voys',
  voiceover: 'voysouver',
  vox: 'voks',
  watch: 'voch',
  web: 'veb',
  website: 'vebsayt',
  whiteboard: 'vaytbord',
  wifi: 'vay fay',
  window: 'vindou',
  workflow: 'vorkflou',
  workspace: 'vorkspeys',
  world: 'vorld',
  wow: 'vau',
  zero: 'ziro',
  zoom: 'zum',
  agent: 'eyjent',
  agents: 'eyjents',
  analytics: 'analitiks',
  animation: 'animeyshn',
  animations: 'animeyshns',
  audience: 'odiens',
  automation: 'otomeyshn',
  bot: 'bot',
  brand: 'brend',
  broadcast: 'brodkast',
  browser: 'brauzer',
  build: 'bild',
  cache: 'kesh',
  chatbot: 'chatbot',
  cinematic: 'sinematik',
  click: 'klik',
  clicks: 'kliks',
  client: 'klayent',
  conversion: 'konverjn',
  cookie: 'kuki',
  cookies: 'kukis',
  create: 'krieyt',
  creator: 'krieytor',
  creators: 'krieytors',
  download: 'daunload',
  engagement: 'engeyjment',
  founder: 'faunder',
  founders: 'faunders',
  funnel: 'fannel',
  hover: 'xover',
  influencer: 'influyenser',
  login: 'login',
  markdown: 'markdaun',
  monetization: 'monetizeyshn',
  pitch: 'pich',
  queue: 'kyu',
  retention: 'ritenshn',
  revenue: 'revenyu',
  scroll: 'skrol',
  session: 'seshn',
  signup: 'sayn ap',
  streaming: 'striming',
  webhook: 'vebxuk',
  webhooks: 'vebxuks',
  worker: 'vorker',
};

// Domain label phonetic additions (TLD + subdomain labels)
const DOMAIN_LABEL_PHONETIC: Record<string, string> = {
  ...PHONETIC_EN_TO_UZ,
  com: 'kom',
  org: 'org',
  net: 'net',
  io: 'ay o',
  dev: 'dev',
  uz: 'uz',
  ru: 'ru',
  co: 'ko',
  me: 'mi',
  ai: 'ey ay',
  tv: 'ti vi',
  info: 'info',
  biz: 'biz',
  edu: 'edu',
  gov: 'gov',
  gg: 'ji ji',
  xyz: 'eks vay zi',
  vue: 'vyu',
  next: 'nekst',
  node: 'nod',
};

const ENGLISH_CONTRACTIONS_UZ: Record<string, string> = {
  "don't": 'dont',
  "doesn't": 'daznt',
  "didn't": 'didnt',
  "can't": 'kant',
  "won't": 'vont',
  "isn't": 'iznt',
  "aren't": 'arnt',
  "wasn't": 'voznt',
  "weren't": 'vernt',
  "haven't": 'xevnt',
  "hasn't": 'xeznt',
  "hadn't": 'xednt',
  "wouldn't": 'vudnt',
  "couldn't": 'kudnt',
  "shouldn't": 'shudnt',
  "it's": 'its',
  "that's": 'zats',
  "what's": 'vots',
  "there's": 'zers',
  "here's": 'xirs',
  "let's": 'lets',
  "i'm": 'aym',
  "you're": 'yur',
  "we're": 'vir',
  "they're": 'zeyr',
  "i've": 'ayv',
  "you've": 'yuv',
  "we've": 'viv',
  "they've": 'zeyv',
  "i'll": 'ayl',
  "you'll": 'yul',
  "we'll": 'vil',
  "they'll": 'zeyl',
};

const UZBEK_APOSTROPHE_SUFFIX_RE =
  /^(da|dan|ga|ka|qa|ni|ning|lar|lari|larda|lardan|larga|larni|larning|larimiz|laringiz|imiz|ingiz|im|ing|si|i|lik|chi|cha|siz|li|dagi|gacha|niki|mi|ku|dek|day|ta)$/i;

const UZBEK_CONCAT_SUFFIX_RE =
  /^([a-zA-Z]+?)(larda|lardan|larga|larni|larning|larimiz|laringiz|lar|ning|dan|dagi|gacha|niki|imiz|ingiz|lik|siz|chi|cha|da|ga|ka|qa|ni)$/i;

const UZBEK_WORD_SUFFIX_HINT_RE =
  /(lar|lari|larda|lardan|larga|larni|larning|imiz|ingiz|dagi|gacha|niki|ning|moq|moqda|yotgan|yapti|lik|siz|cha|roq)$/i;

const UZBEK_SAFE_WORDS = new Set<string>([
  'inshoot', 'inshooti', 'inshootlar', 'inshootlari', 'shuur', 'shuuri',
  'matbuot', 'taassurot', 'fath', 'qiyos', 'ziyo', 'rioya',
]);

// Common English words for accurate dominant-language detection
const COMMON_ENGLISH_WORDS = new Set<string>([
  'a', 'about', 'above', 'across', 'after', 'again', 'against', 'all', 'almost',
  'alone', 'along', 'already', 'also', 'although', 'always', 'am', 'among', 'an',
  'and', 'another', 'any', 'anyone', 'anything', 'are', 'around', 'as', 'ask',
  'at', 'away', 'back', 'be', 'because', 'become', 'been', 'before', 'begin',
  'behind', 'being', 'below', 'best', 'better', 'between', 'beyond', 'big',
  'both', 'bring', 'build', 'building', 'built', 'but', 'by', 'call', 'can',
  'cannot', 'change', 'cinema', 'cinematic', 'come', 'could', 'create', 'day',
  'days', 'did', 'do', 'does', 'done', 'down', 'during', 'each', 'early',
  'easy', 'easily', 'either', 'else', 'end', 'enough', 'even', 'every',
  'everyone', 'everything', 'example', 'experience', 'explain', 'fast', 'faster',
  'feel', 'few', 'film', 'films', 'find', 'first', 'follow', 'for', 'from',
  'full', 'get', 'give', 'go', 'good', 'great', 'grow', 'had', 'hand', 'has',
  'have', 'he', 'help', 'her', 'here', 'high', 'him', 'his', 'hold', 'home',
  'hour', 'hours', 'how', 'however', 'i', 'if', 'important', 'in', 'include',
  'into', 'is', 'it', 'its', 'just', 'keep', 'know', 'large', 'last', 'later',
  'lead', 'learn', 'leave', 'less', 'let', 'like', 'little', 'long', 'look',
  'made', 'make', 'making', 'many', 'may', 'me', 'mean', 'meet', 'might',
  'minute', 'minutes', 'more', 'most', 'move', 'much', 'must', 'my', 'name',
  'near', 'need', 'never', 'new', 'next', 'no', 'not', 'nothing', 'now',
  'number', 'of', 'off', 'offer', 'often', 'old', 'on', 'once', 'one', 'only',
  'open', 'or', 'other', 'our', 'out', 'over', 'own', 'part', 'people',
  'place', 'plan', 'point', 'possible', 'power', 'present', 'problem',
  'provide', 'put', 'quick', 'quickly', 'quite', 'rather', 'read', 'ready',
  'real', 'really', 'right', 'run', 'same', 'say', 'second', 'seconds', 'see',
  'seem', 'send', 'set', 'several', 'she', 'should', 'show', 'since', 'small',
  'so', 'some', 'someone', 'something', 'soon', 'speak', 'start', 'state',
  'still', 'stop', 'study', 'such', 'take', 'tell', 'than', 'that', 'the',
  'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'things', 'think',
  'this', 'those', 'though', 'through', 'time', 'to', 'today', 'together',
  'too', 'top', 'try', 'turn', 'two', 'under', 'understand', 'until', 'up',
  'upon', 'us', 'use', 'used', 'using', 'very', 'want', 'was', 'watch', 'way',
  'we', 'week', 'weeks', 'welcome', 'well', 'were', 'what', 'when', 'where',
  'which', 'while', 'who', 'why', 'will', 'with', 'within', 'without', 'word',
  'words', 'work', 'working', 'world', 'would', 'write', 'year', 'years',
  'yes', 'yet', 'you', 'your', 'yours',
]);

// Unambiguous Uzbek markers for dominant-language detection
const UZBEK_FUNCTION_WORDS = new Set<string>([
  'va', 'bilan', 'uchun', 'orqali', 'yangi', 'bu', 'biz', 'siz', 'qilish',
  'etish', 'qiling', 'qilamiz', 'qiladi', 'etadi', 'kerak', 'yordamida',
  'tayyorlaymiz', 'platforma', 'platformasida', 'tarixi', 'bugun', 'ertaga',
  'ham', 'yoki', 'lekin', 'ammo', 'chunki', 'agar', 'mana', 'shu', 'ushbu',
  'barcha', 'har', 'eng', 'juda', 'tez', 'tezroq', 'oson', 'qulay', 'sifatli',
  'haqida', 'boshlab', 'olish', 'berish', 'ishlash', 'yaratish', 'ilovalarini',
  'ilova', 'tizim', 'xizmat', 'yaxshi', 'boshqa', 'nima', 'qanday', 'qayerda',
  'nega', 'kim', 'bir', 'ikki', 'uch', 'besh', 'olti', 'yetti', 'sakkiz',
]);

// Common Russian phonetic exceptions before algorithmic Cyrillic -> Uzbek Latin mapping
const RUSSIAN_PHONETIC_EXCEPTIONS: Record<string, string> = {
  что: 'shto',
  чтобы: 'shtobi',
  конечно: 'kaneshno',
  сегодня: 'sevodnya',
  его: 'yevo',
  него: 'nevo',
  кого: 'kavo',
  того: 'tavo',
  этого: 'etovo',
  всего: 'vsevo',
  ничего: 'nichevo',
  пожалуйста: 'pajalusta',
  здравствуйте: 'zdrastvuyte',
  хорошо: 'xarasho',
  спасибо: 'spasiba',
  привет: 'privet',
  добро: 'dabro',
  пожаловать: 'pajalovat',
  презентация: 'prezentatsiya',
  компания: 'kampaniya',
  программа: 'pragramma',
  проект: 'prayekt',
  работа: 'rabota',
  результат: 'rezultat',
  качество: 'kachestva',
  быстро: 'bistra',
  просто: 'prosta',
  только: 'tolko',
  очень: 'ochen',
  можно: 'mojna',
  нужно: 'nujna',
  сейчас: 'seychas',
  потому: 'patamu',
  поэтому: 'paetamu',
  больше: 'bolshe',
  лучше: 'luchshe',
  вместе: 'vmeste',
  новый: 'noviy',
  новая: 'novaya',
  новое: 'novoye',
  новые: 'noviye',
  нового: 'novovo',
  самый: 'samiy',
  самая: 'samaya',
  бесплатно: 'besplatna',
  онлайн: 'onlayn',
  реклама: 'reklama',
  скидка: 'skidka',
};

const CYRILLIC_TO_UZ_CHAR: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'x',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: "'",
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ў: "o'",
  қ: 'q',
  ғ: "g'",
  ҳ: 'h',
};

function hasUzbekApostrophe(word: string): boolean {
  return /(?:o|g)['ʼʻ‘’‛′`]/i.test(word);
}

function isKnownEnglishWord(word: string): boolean {
  const lower = word.toLowerCase();
  if (
    COMMON_ENGLISH_WORDS.has(lower) ||
    PHONETIC_EN_TO_UZ[lower] ||
    UZBEK_NATURAL_LOANWORDS.has(lower) ||
    ENGLISH_CONTRACTIONS_UZ[lower]
  ) {
    return true;
  }
  if (word in CASE_SENSITIVE_ACRONYMS || lower in CASE_INSENSITIVE_ACRONYMS) {
    return true;
  }
  if (lower.endsWith('s') && lower.length > 3) {
    const stem = lower.slice(0, -1);
    if (COMMON_ENGLISH_WORDS.has(stem) || PHONETIC_EN_TO_UZ[stem]) return true;
  }
  if (lower.endsWith('es') && lower.length > 4) {
    const stem = lower.slice(0, -2);
    if (COMMON_ENGLISH_WORDS.has(stem) || PHONETIC_EN_TO_UZ[stem]) return true;
  }
  return false;
}

function hasEnglishOrthographicSignal(word: string): boolean {
  if (!word || hasUzbekApostrophe(word) || UZBEK_SAFE_WORDS.has(word.toLowerCase())) {
    return false;
  }
  const lower = word.toLowerCase();
  if (UZBEK_WORD_SUFFIX_HINT_RE.test(lower) && !isKnownEnglishWord(word)) {
    return false;
  }
  return (
    lower.includes('w') ||
    lower.includes('th') ||
    lower.includes('wh') ||
    lower.includes('ck') ||
    lower.includes('ght') ||
    lower.includes('tion') ||
    lower.includes('sion') ||
    lower.includes('ph') ||
    lower.includes('ee') ||
    lower.includes('oo') ||
    /qu[aeio]?/i.test(lower) ||
    /c(?!h)/i.test(lower)
  );
}

function hasUzbekLatinMarkers(normalizedAposText: string): boolean {
  if (/(?:^|\b|[a-zA-Z])(?:o|g)'/i.test(normalizedAposText)) return true;

  const words = normalizedAposText.match(/[a-zA-Z']+/g) || [];
  for (const w of words) {
    const lower = w.toLowerCase();
    if (UZBEK_FUNCTION_WORDS.has(lower)) return true;
    if (w.includes("'") && !ENGLISH_CONTRACTIONS_UZ[lower]) {
      const idx = w.indexOf("'");
      const suf = w.slice(idx + 1);
      if (UZBEK_APOSTROPHE_SUFFIX_RE.test(suf)) return true;
      // Intra-word Uzbek glottal apostrophe like ma'no, san'at
      if (idx > 0 && idx < w.length - 1 && suf !== 's' && suf !== 't') return true;
    }
    // Check sh/ch in non-English words (e.g. yaxshi, uchun, o'sish, qiling, ishlaymiz)
    if (/(sh|ch)/i.test(lower) && !isKnownEnglishWord(w) && !hasEnglishOrthographicSignal(w)) {
      return true;
    }
    // Check Uzbek agglutinative suffixes on non-English words
    if (UZBEK_WORD_SUFFIX_HINT_RE.test(lower) && !isKnownEnglishWord(w)) {
      return true;
    }
  }
  return false;
}

function isEnglishTokenForDetection(token: string): boolean {
  if (!token || CYRILLIC_RE.test(token)) return false;
  if (isKnownEnglishWord(token)) return true;
  if (hasEnglishOrthographicSignal(token)) return true;
  const lower = token.toLowerCase();
  if (
    lower.length >= 5 &&
    /(?:ing|ed|ly|ment|ness|ity|ous|ive|able|ible|ful|less|ical|ize|ise|ic)$/i.test(lower) &&
    !UZBEK_FUNCTION_WORDS.has(lower)
  ) {
    return true;
  }
  return false;
}

/**
 * Determines ONE single dominant speaker mode for the entire utterance so TTS
 * never switches voices mid-sentence.
 */
function detectDominantLanguage(cleanInput: string, defaultLang: SpokenLang): SpokenLang {
  if (defaultLang === 'ru') return 'ru';
  if (defaultLang === 'en') return 'en';

  const norm = cleanInput.replace(APOSTROPHE_NORM_RE, "'");
  // Expand Next.js / domains only conceptually when counting tokens
  const rawTokens = norm.split(/\s+/).filter(Boolean);

  let totalLetterTokens = 0;
  let cyrillicTokens = 0;
  let englishTokens = 0;

  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[^a-zA-Z0-9А-Яа-яЁёЎўҚқҒғҲҳ']+|[^a-zA-Z0-9А-Яа-яЁёЎўҚқҒғҲҳ']+$/g, '');
    if (!cleaned || !/[\p{L}]/u.test(cleaned)) continue;
    totalLetterTokens++;

    if (CYRILLIC_RE.test(cleaned)) {
      cyrillicTokens++;
    } else if (isEnglishTokenForDetection(cleaned)) {
      englishTokens++;
    }
  }

  if (totalLetterTokens === 0) return defaultLang;

  const hasUzMarkers = hasUzbekLatinMarkers(norm);

  // Rule 1: Predominantly Russian Cyrillic (>=70%) and no Uzbek Latin markers
  if (cyrillicTokens / totalLetterTokens >= 0.7 && !hasUzMarkers) {
    return 'ru';
  }

  // Rule 2: Predominantly English (>=75%), zero Cyrillic, and zero Uzbek markers/suffixes
  if (
    !CYRILLIC_RE.test(norm) &&
    !hasUzMarkers &&
    englishTokens / totalLetterTokens >= 0.75
  ) {
    return 'en';
  }

  // Rule 3: Main mode — Uzbek or Mixed Uzbek + English + Russian -> ONE native Uzbek voice
  return 'uz';
}

function expandDomainsSimple(input: string, mode: 'ru' | 'en'): string {
  const domainRe =
    /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)(\/[^\s,!?)]*)?/g;
  return input.replace(domainRe, (full, host: string) => {
    const labels = host.split('.');
    const tld = labels[labels.length - 1].toLowerCase();
    const hasLetterHost = labels.slice(0, -1).some((l) => /[a-zA-Z]/.test(l));
    if (!WEB_TLDS.has(tld) || !hasLetterHost) {
      return full;
    }
    const dotWord = mode === 'ru' && tld === 'ru' ? 'точка' : 'dot';
    return labels.join(` ${dotWord} `);
  });
}

interface TextChunk {
  text: string;
  done?: boolean;
}

function phoneticDomainLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower in DOMAIN_LABEL_PHONETIC) return DOMAIN_LABEL_PHONETIC[lower];
  if (label in CASE_SENSITIVE_ACRONYMS) return CASE_SENSITIVE_ACRONYMS[label];
  if (lower in CASE_INSENSITIVE_ACRONYMS) return CASE_INSENSITIVE_ACRONYMS[lower];
  return label;
}

function expandDomainsForUzbek(input: string): TextChunk[] {
  const domainRe =
    /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)(?:['ʼʻ‘’‛′`]([a-zA-Z]+))?(\/[^\s,!?)]*)?/g;
  const chunks: TextChunk[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(domainRe)) {
    const idx = match.index ?? 0;
    const fullMatch = match[0];
    const host = match[1];
    const attachedSuffix = match[2] || '';
    const labels = host.split('.');
    const tld = labels[labels.length - 1].toLowerCase();

    const suffixText =
      attachedSuffix && UZBEK_APOSTROPHE_SUFFIX_RE.test(attachedSuffix)
        ? attachedSuffix.toLowerCase()
        : '';

    // Tech frameworks like Next.js / Node.js / Vue.js
    if ((tld === 'js' || tld === 'ts') && labels.length === 2 && /[a-zA-Z]/.test(labels[0])) {
      if (idx > lastIndex) chunks.push({ text: input.slice(lastIndex, idx) });
      const stemKey = host.toLowerCase();
      const base =
        PHONETIC_EN_TO_UZ[stemKey] ||
        `${phoneticDomainLabel(labels[0])} ${tld === 'js' ? 'jeyes' : 'ties'}`;
      chunks.push({ text: `${base}${suffixText}`, done: true });
      lastIndex = idx + fullMatch.length;
      continue;
    }

    const hasLetterHost = labels.slice(0, -1).some((l) => /[a-zA-Z]/.test(l));
    if (!WEB_TLDS.has(tld) || !hasLetterHost) {
      continue;
    }

    if (idx > lastIndex) {
      chunks.push({ text: input.slice(lastIndex, idx) });
    }

    const spokenLabels = labels.map((lbl) => phoneticDomainLabel(lbl));
    chunks.push({
      text: `${spokenLabels.join(' nuqta ')}${suffixText}`,
      done: true,
    });
    lastIndex = idx + fullMatch.length;
  }

  if (lastIndex < input.length) {
    chunks.push({ text: input.slice(lastIndex) });
  }

  return chunks;
}

function replaceMultiWordPhrases(chunks: TextChunk[]): TextChunk[] {
  let current = chunks;
  for (const [pattern, replacement] of MULTI_WORD_EN_PHRASES) {
    const nextChunks: TextChunk[] = [];
    const suffixPattern = new RegExp(
      `(?:${pattern.source})(?:['ʼʻ‘’‛′\`]([a-zA-Z]+))?`,
      'gi'
    );
    for (const chunk of current) {
      if (chunk.done) {
        nextChunks.push(chunk);
        continue;
      }
      let lastIdx = 0;
      for (const m of chunk.text.matchAll(suffixPattern)) {
        const idx = m.index ?? 0;
        const attached = m[1] || '';
        const suf =
          attached && UZBEK_APOSTROPHE_SUFFIX_RE.test(attached)
            ? attached.toLowerCase()
            : '';
        if (idx > lastIdx) {
          nextChunks.push({ text: chunk.text.slice(lastIdx, idx) });
        }
        nextChunks.push({ text: `${replacement}${suf}`, done: true });
        lastIdx = idx + m[0].length;
      }
      if (lastIdx < chunk.text.length) {
        nextChunks.push({ text: chunk.text.slice(lastIdx) });
      }
    }
    current = nextChunks;
  }
  return current;
}

function lookupEnglishPhonetic(stem: string): string | null {
  if (!stem) return null;
  if (stem in CASE_SENSITIVE_ACRONYMS) {
    return CASE_SENSITIVE_ACRONYMS[stem];
  }
  const lower = stem.toLowerCase();
  if (lower in CASE_INSENSITIVE_ACRONYMS) {
    return CASE_INSENSITIVE_ACRONYMS[lower];
  }
  if (lower in PHONETIC_EN_TO_UZ) {
    return PHONETIC_EN_TO_UZ[lower];
  }
  if (lower in ENGLISH_CONTRACTIONS_UZ) {
    return ENGLISH_CONTRACTIONS_UZ[lower];
  }
  return null;
}

function applyEnglishPhoneticFallback(word: string): string {
  const lower = word.toLowerCase();
  let out = lower;

  // Function-word / initial voiced 'th' -> 'z'
  if (/^(?:the|this|that|they|them|their|there|then|than|these|those|thus)/.test(out)) {
    out = out.replace(/^th/, 'z');
  }
  out = out
    .replace(/with/g, 'viz')
    .replace(/tion/g, 'shn')
    .replace(/sion/g, 'jn')
    .replace(/ight/g, 'ayt')
    .replace(/igh/g, 'ay')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/wh/g, 'v')
    .replace(/th/g, 's')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/qu/g, 'kv')
    .replace(/c(?!h)(?=[eiy])/g, 's')
    .replace(/c(?!h)/g, 'k')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks');

  // Trailing silent 'e' after vowel+consonant (when word remains >=3 chars)
  out = out.replace(/([aeiou][bcdfghjklmnpqrstvz])e$/i, '$1');
  // Collapse accidental double consonants except standard Uzbek geminates
  out = out.replace(/([bdfgjkptvz])\1+/g, '$1');

  return out;
}

function transliterateRussianCyrillicWord(word: string): string {
  let lower = word.toLowerCase();
  if (lower in RUSSIAN_PHONETIC_EXCEPTIONS) {
    return RUSSIAN_PHONETIC_EXCEPTIONS[lower];
  }

  // Apply Russian pronunciation rules for endings before character mapping
  lower = lower
    .replace(/ого$/, 'ово')
    .replace(/его$/, 'ево')
    .replace(/ть?ся$/, 'ца');

  const chars = Array.from(lower);
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === 'е') {
      const prev = i > 0 ? chars[i - 1] : '';
      const isAfterConsonant = i > 0 && !'аеёиоуыэюяъьў'.includes(prev);
      out += isAfterConsonant ? 'e' : 'ye';
    } else if (ch in CYRILLIC_TO_UZ_CHAR) {
      out += CYRILLIC_TO_UZ_CHAR[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

function adaptSingleCoreWord(core: string): string {
  if (!core) return core;

  // 1. Russian / Uzbek Cyrillic -> natural Uzbek phonetic Latin
  if (CYRILLIC_RE.test(core)) {
    return core.replace(/[\u0400-\u04FF]+/g, (cyr) => transliterateRussianCyrillicWord(cyr));
  }

  const normApos = core.replace(APOSTROPHE_NORM_RE, "'");

  // 2. Skip pure numbers or numeric expressions (except 2D/3D/MP4 handled below)
  if (/^[$€₽£+]?\d+(?:[.,:/-]\d+)*[%+$€₽£]?$/.test(normApos)) {
    return normApos;
  }

  // 3. Direct dictionary / acronym / contraction lookup
  const direct = lookupEnglishPhonetic(normApos);
  if (direct !== null) return direct;

  // 4. Natural Uzbek loanwords — keep untouched
  const lower = normApos.toLowerCase();
  if (UZBEK_NATURAL_LOANWORDS.has(lower) || UZBEK_SAFE_WORDS.has(lower)) {
    return normApos;
  }

  // 5. Apostrophe-suffixed English stem + Uzbek suffix (e.g. YouTube'da, AI'ning, 3D'da)
  if (normApos.includes("'")) {
    const aposIdx = normApos.indexOf("'");
    const stem = normApos.slice(0, aposIdx);
    const suffix = normApos.slice(aposIdx + 1);
    if (stem && suffix && UZBEK_APOSTROPHE_SUFFIX_RE.test(suffix)) {
      const stemPhonetic = lookupEnglishPhonetic(stem);
      if (stemPhonetic !== null) {
        return `${stemPhonetic}${suffix.toLowerCase()}`;
      }
      if (/^[a-zA-Z]+$/.test(stem) && hasEnglishOrthographicSignal(stem)) {
        return `${applyEnglishPhoneticFallback(stem)}${suffix.toLowerCase()}`;
      }
    }
    // Preserve Uzbek apostrophe words (O'zbekiston, ma'no, san'at, o'sish)
    return normApos;
  }

  // 6. Concatenated English stem + Uzbek suffix (e.g. Instagramda, Reelslar, YouTubeda)
  const concatMatch = UZBEK_CONCAT_SUFFIX_RE.exec(normApos);
  if (concatMatch) {
    const [, stem, suffix] = concatMatch;
    if (stem.length >= 2) {
      if (UZBEK_NATURAL_LOANWORDS.has(stem.toLowerCase())) {
        return `${stem.toLowerCase()}${suffix.toLowerCase()}`;
      }
      const stemPhonetic = lookupEnglishPhonetic(stem);
      if (stemPhonetic !== null) {
        return `${stemPhonetic}${suffix.toLowerCase()}`;
      }
    }
  }

  // 7. Hyphenated English compounds (e.g. AI-powered), skipping numeric or Uzbek apostrophe words
  if (normApos.includes('-') && !/\d/.test(normApos) && !hasUzbekApostrophe(normApos)) {
    const parts = normApos.split('-');
    if (parts.length > 1 && parts.every((p) => lookupEnglishPhonetic(p) !== null || hasEnglishOrthographicSignal(p))) {
      return parts.map((p) => adaptSingleCoreWord(p)).join(' ');
    }
    return normApos;
  }

  // 8. Algorithmic English-to-Uzbek phonetic fallback for unseen pure-Latin English words
  if (/^[a-zA-Z]+$/.test(normApos) && hasEnglishOrthographicSignal(normApos)) {
    return applyEnglishPhoneticFallback(normApos);
  }

  return normApos;
}

function adaptTextForUzbekVoice(cleanInput: string): string {
  // a. Domain & URL expansion first
  const afterDomains = expandDomainsForUzbek(cleanInput);
  // b. Multi-word English phrases
  const afterPhrases = replaceMultiWordPhrases(afterDomains);

  // c, d, e. Word-level English phoneticization, algorithmic fallback, and Cyrillic transliteration
  const rebuilt = afterPhrases
    .map((chunk) => {
      if (chunk.done) return chunk.text;
      return chunk.text
        .split(/(\s+)/)
        .map((part) => {
          if (!part || /^\s+$/.test(part)) return part;
          const m = /^([("«„'‘[]*)(.*?)([)"»”'’\].,!?;:…]*)$/.exec(part);
          if (!m) return part;
          const [, lead, core, trail] = m;
          if (!core) return part;
          return `${lead}${adaptSingleCoreWord(core)}${trail}`;
        })
        .join('');
    })
    .join('');

  // f & g. Final broadcast Uzbek normalization (numbers, %, currencies, ordinals, Unicode oʻ/gʻ & ʼ)
  return normalizeUzbekTextForTts(rebuilt, { forEdgeNeural: true });
}

/**
 * Prepares the full input text for ONE single consistent voice.
 * Always returns at most 1 unified LanguageSegment (never splits mid-sentence across speakers).
 */
export function segmentMultilingualText(
  rawText: string,
  defaultLang: SpokenLang = 'uz'
): LanguageSegment[] {
  const cleanInput = rawText
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\t\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanInput) return [];

  const dominantLang = detectDominantLanguage(cleanInput, defaultLang);

  let finalText: string;
  if (dominantLang === 'ru') {
    finalText = expandDomainsSimple(cleanInput, 'ru')
      .replace(/\s+([,.!?;:])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  } else if (dominantLang === 'en') {
    finalText = expandDomainsSimple(cleanInput, 'en')
      .replace(/\s+([,.!?;:])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  } else {
    finalText = adaptTextForUzbekVoice(cleanInput);
  }

  if (!finalText || !/[\p{L}\d]/u.test(finalText)) {
    return [];
  }

  return [{ lang: dominantLang, text: finalText }];
}

function escapeXmlForSsml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function synthesizeEdgeOnce(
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

async function synthesizeEdgeWithRetry(
  text: string,
  candidateVoices: string[],
  rate: string
): Promise<{ buffer: Buffer; voiceUsed: string }> {
  let lastErr: unknown = null;
  for (let i = 0; i < candidateVoices.length; i++) {
    const voice = candidateVoices[i];
    try {
      const buffer = await synthesizeEdgeOnce(text, voice, rate);
      return { buffer, voiceUsed: voice };
    } catch (err) {
      lastErr = err;
      if (i < candidateVoices.length - 1) {
        await new Promise((r) => setTimeout(r, 220));
      }
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error(String(lastErr || 'Edge TTS synthesis failed'));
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
 * Synthesizes speech in ONE single consistent human voice (never switching speakers mid-sentence),
 * with broadcast-grade Uzbek phonetic adaptation for mixed Uzbek/English/Russian texts
 * and single-track FFmpeg loudness mastering.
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
  const rate = params.rate || '+0%';
  const segments = segmentMultilingualText(params.text, defaultLang);

  if (segments.length === 0) {
    throw new Error("Matn bo'sh bo'lishi mumkin emas.");
  }

  const singleSegment = segments[0];
  const candidateVoices = VOICE_CANDIDATES[params.gender][singleSegment.lang];
  const { buffer: rawBuffer, voiceUsed } = await synthesizeEdgeWithRetry(
    singleSegment.text,
    candidateVoices,
    rate
  );

  const tmpBaseDir = fs.existsSync(/*turbopackIgnore: true*/ '/tmp') ? '/tmp' : os.tmpdir();
  const jobTag = `iportal-mtts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(/*turbopackIgnore: true*/ tmpBaseDir, `${jobTag}-in.mp3`);
  const outPath = path.join(/*turbopackIgnore: true*/ tmpBaseDir, `${jobTag}-out.mp3`);
  const ffmpegBin = resolveFfmpegBin();

  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ inPath, rawBuffer);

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
            voice: voiceUsed,
            segmentsCount: 1,
            languagesUsed: [singleSegment.lang],
          };
        }
      }
    } catch {
      // Return raw Edge MP3 if FFmpeg is unavailable or fails
    }

    return {
      audioBuffer: rawBuffer,
      contentType: 'audio/mpeg',
      voice: voiceUsed,
      segmentsCount: 1,
      languagesUsed: [singleSegment.lang],
    };
  } finally {
    for (const fp of [inPath, outPath]) {
      try {
        if (fs.existsSync(/*turbopackIgnore: true*/ fp)) {
          fs.unlinkSync(/*turbopackIgnore: true*/ fp);
        }
      } catch {}
    }
  }
}
