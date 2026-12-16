import type {
  Studio3DKind,
  StudioBgMusicPreset,
  StudioCaptionStyle,
  StudioCinematicLook,
  StudioPalette,
  StudioTransition,
} from './types';

export type StudioTemplateId =
  | 'cinema-3d'
  | 'apple-keynote'
  | 'vox-editorial'
  | 'swiss-brutalist'
  | 'cyber-hud'
  | 'luxury-gold'
  | 'neon-reels'
  | 'corporate-bento'
  | 'retro-vhs'
  | 'nature-organic'
  | 'news-broadcast'
  | 'blueprint-cad'
  | 'pastel-soft'
  | 'sport-impact';

export type StudioTemplateCategory = 'all' | 'business' | 'social' | 'editorial' | 'brand';

export interface StudioTemplateDefinition {
  id: StudioTemplateId;
  name: string;
  tagline: string;
  category: Exclude<StudioTemplateCategory, 'all'>;
  categoryLabel: string;
  /** Visual rendering personality */
  fontDisplay: string;
  fontBody: string;
  fontMono: string;
  headlineItalic?: boolean;
  headlineUppercase?: boolean;
  cardRadius: number;
  cardStyle:
    | 'frosted-glass'
    | 'minimal-flat'
    | 'editorial-ink'
    | 'swiss-sharp'
    | 'hud-bracket'
    | 'luxury-hairline'
    | 'neon-glow'
    | 'bento-clean'
    | 'vhs-crt'
    | 'organic-soft'
    | 'broadcast-bar'
    | 'blueprint-grid'
    | 'pastel-pill'
    | 'sport-slash';
  backdropStyle:
    | 'cinema-bloom'
    | 'keynote-halo'
    | 'paper-dots'
    | 'swiss-grid'
    | 'cyber-matrix'
    | 'gold-bokeh'
    | 'neon-beams'
    | 'bento-dots'
    | 'vhs-scanlines'
    | 'organic-waves'
    | 'broadcast-studio'
    | 'blueprint-cad'
    | 'pastel-mesh'
    | 'sport-stripes';
  /** Recommended defaults applied when user picks this template */
  palette: StudioPalette;
  themeId: string;
  hero3dKind: Studio3DKind;
  cinematicLook: StudioCinematicLook;
  defaultTransition: StudioTransition;
  bgMusicPreset: StudioBgMusicPreset;
  captionStyle: StudioCaptionStyle;
  /** Preview keywords for auto-matching */
  matchHints: string[];
}

export const STUDIO_TEMPLATE_CATEGORIES: { id: StudioTemplateCategory; label: string }[] = [
  { id: 'all', label: 'Barchasi (14)' },
  { id: 'business', label: 'Biznes & Tech' },
  { id: 'social', label: 'Reels & Viral' },
  { id: 'editorial', label: 'Hujjatli & Efir' },
  { id: 'brand', label: 'Brend & Kino' },
];

export const STUDIO_TEMPLATES: StudioTemplateDefinition[] = [
  {
    id: 'cinema-3d',
    name: 'Kino 3D Studio',
    tagline: '3D haykal, anamorfik nur va chuqur kino muhiti',
    category: 'brand',
    categoryLabel: 'Brend & Kino',
    fontDisplay: '"Inter", system-ui, -apple-system, sans-serif',
    fontBody: '"Inter", system-ui, -apple-system, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 22,
    cardStyle: 'frosted-glass',
    backdropStyle: 'cinema-bloom',
    themeId: 'ocean-deep',
    hero3dKind: 'rings',
    cinematicLook: 'golden-hour-cinema',
    defaultTransition: 'colour-flood',
    bgMusicPreset: 'epic-cinema',
    captionStyle: 'karaoke-pill',
    palette: {
      ground: '#07111f',
      groundAlt: '#0e2038',
      ink: '#f8fafc',
      muted: '#bae6fd',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.22)',
    },
    matchHints: ['kino', 'cinema', 'film', '3d', 'kosmos', 'space', 'epic'],
  },
  {
    id: 'apple-keynote',
    name: 'Keynote Minimal',
    tagline: 'Sof oq-kulrang Apple uslubidagi taqdimot dizayni',
    category: 'business',
    categoryLabel: 'Biznes & Tech',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif',
    fontBody: '-apple-system, BlinkMacSystemFont, "Inter", sans-serif',
    fontMono: 'ui-monospace, "SF Mono", monospace',
    cardRadius: 24,
    cardStyle: 'minimal-flat',
    backdropStyle: 'keynote-halo',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#f5f5f7',
      groundAlt: '#ffffff',
      ink: '#111827',
      muted: '#4b5563',
      accent: '#2563eb',
      accentSoft: 'rgba(37, 99, 235, 0.12)',
    },
    matchHints: ['apple', 'minimal', 'keynote', 'taqdimot', 'product', 'mahsulot', 'iphone', 'mac', 'app'],
  },
  {
    id: 'vox-editorial',
    name: 'Vox Hujjatli',
    tagline: 'Issiq qog‘oz teksturasi, serif shrift va marker chiziqlar',
    category: 'editorial',
    categoryLabel: 'Hujjatli & Efir',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 6,
    cardStyle: 'editorial-ink',
    backdropStyle: 'paper-dots',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'whip',
    bgMusicPreset: 'warm-acoustic',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#f4efe6',
      groundAlt: '#fffdf8',
      ink: '#18181b',
      muted: '#52525b',
      accent: '#e11d48',
      accentSoft: 'rgba(250, 204, 21, 0.42)',
    },
    matchHints: ['vox', 'tarix', 'explainer', 'tushuntir', 'nega', 'qanday', 'hujjatli', 'documentary', 'iqtisod'],
  },
  {
    id: 'swiss-brutalist',
    name: 'Shveysariya Poster',
    tagline: 'O‘tkir burchaklar, geometrik to‘r va katta bosma shrift',
    category: 'brand',
    categoryLabel: 'Brend & Kino',
    fontDisplay: '"Helvetica Neue", "Inter", Arial, sans-serif',
    fontBody: '"Helvetica Neue", "Inter", sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 0,
    cardStyle: 'swiss-sharp',
    backdropStyle: 'swiss-grid',
    themeId: 'editorial-noir',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'bold-reels',
    palette: {
      ground: '#0c0c0d',
      groundAlt: '#161618',
      ink: '#fafaf9',
      muted: '#a8a29e',
      accent: '#facc15',
      accentSoft: 'rgba(250, 204, 21, 0.18)',
    },
    matchHints: ['poster', 'dizayn', 'design', 'brend', 'manifest', 'brutal', 'agency', 'moda', 'fashion'],
  },
  {
    id: 'cyber-hud',
    name: 'Kiber HUD Telemetry',
    tagline: 'Texnik nishonlar, skaner chiziqlari va neon kiber interfeys',
    category: 'business',
    categoryLabel: 'Biznes & Tech',
    fontDisplay: '"JetBrains Mono", ui-monospace, "Inter", monospace',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 4,
    cardStyle: 'hud-bracket',
    backdropStyle: 'cyber-matrix',
    themeId: 'cyber-emerald',
    hero3dKind: 'prism',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'iris',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'karaoke-pill',
    palette: {
      ground: '#040b10',
      groundAlt: '#091822',
      ink: '#ecfeff',
      muted: '#67e8f9',
      accent: '#00e5a0',
      accentSoft: 'rgba(0, 229, 160, 0.18)',
    },
    matchHints: ['ai', 'suniy', 'kod', 'code', 'dastur', 'kiber', 'cyber', 'hack', 'tech', 'texnologiya', 'api', 'server', 'gpu'],
  },
  {
    id: 'luxury-gold',
    name: 'Luxury Oltin',
    tagline: 'Shampan-oltin qo‘sh ramka, nozik serif va premium nufuz',
    category: 'brand',
    categoryLabel: 'Brend & Kino',
    fontDisplay: 'Georgia, "Palatino Linotype", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: 'ui-monospace, monospace',
    cardRadius: 4,
    cardStyle: 'luxury-hairline',
    backdropStyle: 'gold-bokeh',
    themeId: 'editorial-noir',
    hero3dKind: 'crystal',
    cinematicLook: 'warm-artisan-atelier',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'epic-cinema',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#0b0908',
      groundAlt: '#171310',
      ink: '#fef9ee',
      muted: '#d6c3a5',
      accent: '#d4af37',
      accentSoft: 'rgba(212, 175, 55, 0.2)',
    },
    matchHints: ['luxury', 'premium', 'oltin', 'gold', 'zargar', 'soat', 'watch', 'parfum', 'restoran', 'mehmonxona', 'hotel', 'uy', 'villa'],
  },
  {
    id: 'neon-reels',
    name: 'Viral Neon Reels',
    tagline: 'TikTok/Reels uchun yorqin neon energiya va tezkor ritm',
    category: 'social',
    categoryLabel: 'Reels & Viral',
    fontDisplay: '"Inter", system-ui, sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 20,
    cardStyle: 'neon-glow',
    backdropStyle: 'neon-beams',
    themeId: 'royal-violet',
    hero3dKind: 'torus_knot',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'bold-reels',
    palette: {
      ground: '#0c0518',
      groundAlt: '#190b30',
      ink: '#ffffff',
      muted: '#e9d5ff',
      accent: '#d946ef',
      accentSoft: 'rgba(217, 70, 239, 0.28)',
    },
    matchHints: ['reels', 'tiktok', 'shorts', 'viral', 'trend', 'instagram', 'blog', 'musiqa', 'konsert', 'party', 'game', 'oyin'],
  },
  {
    id: 'corporate-bento',
    name: 'Startup Bento Deck',
    tagline: 'Investor va SaaS taqdimotlari uchun zamonaviy Bento to‘ri',
    category: 'business',
    categoryLabel: 'Biznes & Tech',
    fontDisplay: '"Inter", system-ui, sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 18,
    cardStyle: 'bento-clean',
    backdropStyle: 'bento-dots',
    themeId: 'ocean-deep',
    hero3dKind: 'none',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'colour-flood',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'karaoke-pill',
    palette: {
      ground: '#090e1a',
      groundAlt: '#11192d',
      ink: '#f8fafc',
      muted: '#94a3b8',
      accent: '#10b981',
      accentSoft: 'rgba(16, 185, 129, 0.18)',
    },
    matchHints: ['startup', 'biznes', 'business', 'saas', 'moliya', 'statistika', 'hisobot', 'investor', 'bozor', 'kompaniya', 'b2b'],
  },
  {
    id: 'retro-vhs',
    name: 'Retro Analog VHS',
    tagline: '90-yillar kino lentasi, skaner chizig‘i va REC vaqt belgisi',
    category: 'social',
    categoryLabel: 'Reels & Viral',
    fontDisplay: '"Courier New", "JetBrains Mono", monospace',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"Courier New", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 4,
    cardStyle: 'vhs-crt',
    backdropStyle: 'vhs-scanlines',
    themeId: 'warm-terracotta',
    hero3dKind: 'none',
    cinematicLook: 'warm-artisan-atelier',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'warm-acoustic',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#130e14',
      groundAlt: '#211722',
      ink: '#fef3c7',
      muted: '#fda4af',
      accent: '#fb923c',
      accentSoft: 'rgba(251, 146, 60, 0.24)',
    },
    matchHints: ['retro', 'vhs', 'nostalgia', '90s', 'vintage', 'eski', 'xotira', 'analog', 'kasseta'],
  },
  {
    id: 'nature-organic',
    name: 'Sayohat & Tabiat',
    tagline: 'Zumrad o‘rmon, iliq qum ranglari va mayin to‘lqinli chiziqlar',
    category: 'editorial',
    categoryLabel: 'Hujjatli & Efir',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: 'ui-monospace, monospace',
    cardRadius: 24,
    cardStyle: 'organic-soft',
    backdropStyle: 'organic-waves',
    themeId: 'cyber-emerald',
    hero3dKind: 'globe',
    cinematicLook: 'golden-hour-cinema',
    defaultTransition: 'iris',
    bgMusicPreset: 'warm-acoustic',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#0a1915',
      groundAlt: '#122922',
      ink: '#f7f3e9',
      muted: '#c5d6cc',
      accent: '#e2b777',
      accentSoft: 'rgba(226, 183, 119, 0.22)',
    },
    matchHints: ['sayohat', 'travel', 'tabiat', 'nature', 'samarqand', 'buxoro', 'xiva', 'tog', 'dengiz', 'turizm', 'eko', 'qishloq'],
  },
  {
    id: 'news-broadcast',
    name: 'TV Efir & Yangiliklar',
    tagline: 'Jonli efir belgisi, qizil-ko‘k tahlil paneli va qat’iy nufuz',
    category: 'editorial',
    categoryLabel: 'Hujjatli & Efir',
    fontDisplay: '"Inter", system-ui, sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 6,
    cardStyle: 'broadcast-bar',
    backdropStyle: 'broadcast-studio',
    themeId: 'ocean-deep',
    hero3dKind: 'globe',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'whip',
    bgMusicPreset: 'epic-cinema',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#071327',
      groundAlt: '#0e2242',
      ink: '#ffffff',
      muted: '#cbd5e1',
      accent: '#ef4444',
      accentSoft: 'rgba(239, 68, 68, 0.24)',
    },
    matchHints: ['yangilik', 'news', 'efir', 'xabar', 'tezkor', 'tahlil', 'siyosat', 'dunyo', 'reportaj', 'tv'],
  },
  {
    id: 'blueprint-cad',
    name: 'Muhandis Blueprint',
    tagline: 'Arxitektura ko‘k chizma qog‘ozi, millimetr to‘ri va o‘lcham belgilari',
    category: 'business',
    categoryLabel: 'Biznes & Tech',
    fontDisplay: '"JetBrains Mono", ui-monospace, monospace',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 2,
    cardStyle: 'blueprint-grid',
    backdropStyle: 'blueprint-cad',
    themeId: 'ocean-deep',
    hero3dKind: 'prism',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'iris',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#0a2342',
      groundAlt: '#10315a',
      ink: '#f0f9ff',
      muted: '#93c5fd',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.2)',
    },
    matchHints: ['arxitektura', 'qurilish', 'cad', 'chizma', 'blueprint', 'muhandis', 'sxema', 'arxitektor', 'bino', 'loyiha'],
  },
  {
    id: 'pastel-soft',
    name: 'Pastel Lifestyle',
    tagline: 'Yumshoq krem-pushti atmosfera, nafis serif va zamonaviy estetika',
    category: 'brand',
    categoryLabel: 'Brend & Kino',
    fontDisplay: 'Georgia, "Palatino Linotype", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: 'ui-monospace, monospace',
    cardRadius: 28,
    cardStyle: 'pastel-pill',
    backdropStyle: 'pastel-mesh',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'warm-artisan-atelier',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'warm-acoustic',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#faf4f0',
      groundAlt: '#ffffff',
      ink: '#292023',
      muted: '#6e5a60',
      accent: '#db2777',
      accentSoft: 'rgba(244, 114, 182, 0.22)',
    },
    matchHints: ['gozallik', 'beauty', 'kosmetika', 'lifestyle', 'kurs', 'talim', 'retsept', 'oshxona', 'kafe', 'gul', 'toylik', 'ayol'],
  },
  {
    id: 'sport-impact',
    name: 'Sport & Energiya',
    tagline: 'Diagonal tezlik chiziqlari, qalin kursiv shrift va kuchli zarba',
    category: 'social',
    categoryLabel: 'Reels & Viral',
    fontDisplay: '"Inter", Impact, "Arial Black", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineItalic: true,
    headlineUppercase: true,
    cardRadius: 6,
    cardStyle: 'sport-slash',
    backdropStyle: 'sport-stripes',
    themeId: 'crimson-impact',
    hero3dKind: 'none',
    cinematicLook: 'golden-hour-cinema',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'bold-reels',
    palette: {
      ground: '#08080b',
      groundAlt: '#14141a',
      ink: '#ffffff',
      muted: '#d4d4d8',
      accent: '#f43f5e',
      accentSoft: 'rgba(244, 63, 94, 0.26)',
    },
    matchHints: ['sport', 'fitnes', 'fitness', 'futbol', 'boks', 'motivatsiya', 'mashq', 'chempion', 'avto', 'mashina', 'tezlik', 'drift'],
  },
];

export const STUDIO_TEMPLATE_MAP: Record<StudioTemplateId, StudioTemplateDefinition> =
  STUDIO_TEMPLATES.reduce((acc, tpl) => {
    acc[tpl.id] = tpl;
    return acc;
  }, {} as Record<StudioTemplateId, StudioTemplateDefinition>);

export function getStudioTemplate(id?: string | null): StudioTemplateDefinition {
  if (id && id in STUDIO_TEMPLATE_MAP) {
    return STUDIO_TEMPLATE_MAP[id as StudioTemplateId];
  }
  return STUDIO_TEMPLATE_MAP['cinema-3d'];
}

export function isValidStudioTemplateId(id?: string | null): id is StudioTemplateId {
  return Boolean(id && id in STUDIO_TEMPLATE_MAP);
}

/**
 * Automatically selects the most fitting visual template from a user's prompt & aspect ratio
 * so different topics naturally get distinct visual identities instead of looking identical.
 */
export function pickTemplateForPrompt(
  prompt: string,
  aspectRatio?: string
): StudioTemplateDefinition {
  const lower = (prompt || '').toLowerCase();
  let best: StudioTemplateDefinition | null = null;
  let bestScore = 0;

  for (const tpl of STUDIO_TEMPLATES) {
    let score = 0;
    for (const hint of tpl.matchHints) {
      if (lower.includes(hint)) score += hint.length >= 5 ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = tpl;
    }
  }

  if (best && bestScore > 0) return best;

  // Deterministic variety fallback based on prompt hash + aspect ratio
  if (aspectRatio === '9:16') {
    const verticalPool: StudioTemplateId[] = ['neon-reels', 'vox-editorial', 'sport-impact', 'pastel-soft', 'apple-keynote'];
    const h = Array.from(lower).reduce((s, c) => s + c.charCodeAt(0), 0);
    return STUDIO_TEMPLATE_MAP[verticalPool[h % verticalPool.length]];
  }

  const generalPool: StudioTemplateId[] = [
    'corporate-bento',
    'apple-keynote',
    'vox-editorial',
    'cinema-3d',
    'nature-organic',
    'swiss-brutalist',
    'cyber-hud',
  ];
  const hash = Array.from(lower).reduce((s, c) => s + c.charCodeAt(0), 0);
  return STUDIO_TEMPLATE_MAP[generalPool[hash % generalPool.length]];
}
