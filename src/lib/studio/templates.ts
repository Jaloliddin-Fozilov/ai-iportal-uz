import type {
  Studio3DKind,
  StudioBgMusicPreset,
  StudioCaptionStyle,
  StudioCinematicLook,
  StudioPalette,
  StudioTransition,
} from './types';

export type StudioTemplateId =
  | 'viral-tech-dark'
  | 'editorial-polarity'
  | 'emerald-fintech'
  | 'warm-minimal-paper'
  | 'opus-dark-keynote'
  | 'opus-art-deco'
  | 'opus-archive-lighttable'
  | 'opus-radar-scan'
  | 'opus-briefing-board'
  | 'emerald-tech-explainer'
  | 'crimson-editorial-reels'
  | 'top-ranking-board'
  | 'anthropic-saas-motion'
  | 'cad-brand-blueprint'
  | 'tower-stats-3d'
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

export type StudioTemplateCategory = 'all' | 'featured' | 'business' | 'social' | 'editorial' | 'brand';

export interface StudioTemplateDefinition {
  id: StudioTemplateId;
  name: string;
  tagline: string;
  featured?: boolean;
  category: Exclude<StudioTemplateCategory, 'all' | 'featured'>;
  categoryLabel: string;
  /** Visual rendering personality */
  fontDisplay: string;
  fontBody: string;
  fontMono: string;
  headlineItalic?: boolean;
  headlineUppercase?: boolean;
  cardRadius: number;
  cardStyle:
    | 'emerald-glass'
    | 'crimson-cut'
    | 'billboard-frame'
    | 'saas-multi'
    | 'cad-vector'
    | 'tower-pop'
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
    | 'emerald-godrays'
    | 'crimson-wedge'
    | 'stadium-billboard'
    | 'saas-choreography'
    | 'cad-studio'
    | 'tower-skyline'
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
  { id: 'all', label: 'Barchasi (29)' },
  { id: 'featured', label: 'Top Pro (15)' },
  { id: 'business', label: 'Biznes & Tech' },
  { id: 'social', label: 'Reels & Viral' },
  { id: 'editorial', label: 'Hujjatli & Efir' },
  { id: 'brand', label: 'Brend & Kino' },
];

export const STUDIO_TEMPLATES: StudioTemplateDefinition[] = [
  {
    id: 'viral-tech-dark',
    name: 'Viral: Dark UI Motion',
    tagline: 'Chuqur obsidian fon, ko‘k nur, 2×3 bento setka, jonli terminal va so‘zma-so‘z subtitrlar',
    featured: true,
    category: 'social',
    categoryLabel: 'Viral UI',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 16,
    cardStyle: 'bento-clean',
    backdropStyle: 'cinema-bloom',
    themeId: 'ocean-deep',
    hero3dKind: 'none',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'corporate-tech',
    captionStyle: 'viral-karaoke',
    palette: {
      ground: '#050812',
      groundAlt: '#0c1630',
      ink: '#f8fafc',
      muted: '#94a3b8',
      accent: '#3b82f6',
      accentSoft: 'rgba(59,130,246,0.18)',
    },
    matchHints: ['viral', 'reels', 'dev', 'github', 'api', 'saas', 'tool', 'free', 'bepul', 'dastur', 'ai', 'startup', 'platforma', 'ilova', 'kod'],
  },
  {
    id: 'editorial-polarity',
    name: 'Viral: Dark/Light Polarity',
    tagline: 'Qora va oq me’moriy sahnalar almashinuvi, Figma ramkali so‘z urg‘usi va texnik diagrammalar',
    featured: true,
    category: 'business',
    categoryLabel: 'Polarity',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 14,
    cardStyle: 'swiss-sharp',
    backdropStyle: 'swiss-grid',
    themeId: 'editorial-noir',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'figma-highlight',
    palette: {
      ground: '#0a0b0e',
      groundAlt: '#f6f7f9',
      ink: '#f8fafc',
      muted: '#94a3b8',
      accent: '#f97316',
      accentSoft: 'rgba(249,115,22,0.18)',
    },
    matchHints: ['model', 'llm', 'gpu', 'ram', 'hardware', 'architecture', 'benchmark', 'tahlil', 'qanday', 'texnologiya', 'server', 'kompyuter', 'claude', 'qwen'],
  },
  {
    id: 'emerald-fintech',
    name: 'Viral: Emerald Biznes',
    tagline: 'Zumrad va oltin biznes estetika, jonli o‘suvchi hisoblagich va solishtirma kartalar',
    featured: true,
    category: 'business',
    categoryLabel: 'Biznes Pro',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 16,
    cardStyle: 'emerald-glass',
    backdropStyle: 'emerald-godrays',
    themeId: 'cyber-emerald',
    hero3dKind: 'none',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'corporate-tech',
    captionStyle: 'viral-karaoke',
    palette: {
      ground: '#040d0a',
      groundAlt: '#0a221b',
      ink: '#ecfdf5',
      muted: '#94b8ac',
      accent: '#10b981',
      accentSoft: 'rgba(16,185,129,0.18)',
    },
    matchHints: ['biznes', 'moliya', 'savdo', 'daromad', 'marketing', 'foyda', 'investitsiya', 'fintech', 'bank', 'kurs', 'bozor', 'sotuv'],
  },
  {
    id: 'warm-minimal-paper',
    name: 'Viral: Swiss Editorial',
    tagline: 'Iliq qog‘oz foni, aniq tipografiya, tarixiy-ta’limiy faktlar va zamonaviy jurnal uslubi',
    featured: true,
    category: 'editorial',
    categoryLabel: 'Swiss Editorial',
    fontDisplay: 'Georgia, "Newsreader", "Times New Roman", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 10,
    cardStyle: 'editorial-ink',
    backdropStyle: 'paper-dots',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'warm-acoustic',
    captionStyle: 'figma-highlight',
    palette: {
      ground: '#f5f2eb',
      groundAlt: '#e9e4d9',
      ink: '#111318',
      muted: '#5c5a54',
      accent: '#e05a2b',
      accentSoft: 'rgba(224,90,43,0.14)',
    },
    matchHints: ['tarix', 'madaniyat', 'ta’lim', 'kitob', 'ilm', 'fan', 'samarqand', 'buxoro', 'xiva', 'sayohat', 'hikoya', 'arxiv', 'ovqat', 'non', 'patir'],
  },
  {
    id: 'opus-dark-keynote',
    name: 'Opus: Dark Keynote',
    tagline: 'Qora sahna, 1px panjara, yorug‘lik to‘lqini va Apple/Linear aniqligi',
    featured: true,
    category: 'business',
    categoryLabel: 'Opus Keynote',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 16,
    cardStyle: 'minimal-flat',
    backdropStyle: 'swiss-grid',
    themeId: 'ocean-deep',
    hero3dKind: 'none',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'corporate-tech',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#05070c',
      groundAlt: '#0c111d',
      ink: '#f8fafc',
      muted: '#94a3b8',
      accent: '#38bdf8',
      accentSoft: 'rgba(56,189,248,0.18)',
    },
    matchHints: ['keynote', 'linear', 'apple', 'release', 'launch', 'pitch', 'investor', 'platforma', 'saas', 'mahsulot'],
  },
  {
    id: 'opus-art-deco',
    name: 'Opus: Art Deco Gold',
    tagline: 'Qora lok, oltin geometrik arkalar, Cassandre quyosh nurlari va simmetrik ochilish',
    featured: true,
    category: 'brand',
    categoryLabel: 'Opus Art Deco',
    fontDisplay: 'Georgia, "Palatino Linotype", "Times New Roman", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 2,
    cardStyle: 'luxury-hairline',
    backdropStyle: 'gold-bokeh',
    themeId: 'editorial-noir',
    hero3dKind: 'none',
    cinematicLook: 'warm-artisan-atelier',
    defaultTransition: 'iris',
    bgMusicPreset: 'warm-acoustic',
    captionStyle: 'editorial-serif',
    palette: {
      ground: '#0a0806',
      groundAlt: '#17120c',
      ink: '#faf3e0',
      muted: '#c9b38c',
      accent: '#d4af37',
      accentSoft: 'rgba(212,175,55,0.22)',
    },
    matchHints: ['gatsby', 'deco', 'luxury', 'premium', 'oltin', 'zargarlik', 'teatr', 'restoran', 'brend', 'galereya'],
  },
  {
    id: 'opus-archive-lighttable',
    name: 'Opus: Archive Light Table',
    tagline: 'Yorug‘ shisha stol, 35mm slayd kadrlari va jonli lupa (loupe) kattalashtirishi',
    featured: true,
    category: 'editorial',
    categoryLabel: 'Opus Arxiv',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 4,
    cardStyle: 'editorial-ink',
    backdropStyle: 'paper-dots',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'epic-cinema',
    captionStyle: 'typewriter-bar',
    palette: {
      ground: '#eaedf1',
      groundAlt: '#dce2ea',
      ink: '#0f172a',
      muted: '#475569',
      accent: '#dc2626',
      accentSoft: 'rgba(220,38,38,0.14)',
    },
    matchHints: ['arxiv', 'archive', 'muzey', 'tarix', 'foto', 'hujjatli', 'tekshiruv', 'tadqiqot', 'slayd', 'katalog'],
  },
  {
    id: 'opus-radar-scan',
    name: 'Opus: Radar Scan Noir',
    tagline: 'Qorong‘u skaner chizig‘i, LiDAR halqalari va telemetriya ko‘rsatkichlari',
    featured: true,
    category: 'business',
    categoryLabel: 'Opus Radar',
    fontDisplay: '"Inter", system-ui, sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 4,
    cardStyle: 'hud-bracket',
    backdropStyle: 'cyber-matrix',
    themeId: 'ocean-deep',
    hero3dKind: 'none',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'iris',
    bgMusicPreset: 'cyber-pulse',
    captionStyle: 'typewriter-bar',
    palette: {
      ground: '#03060a',
      groundAlt: '#07131c',
      ink: '#e2f1ff',
      muted: '#6489a6',
      accent: '#22d3ee',
      accentSoft: 'rgba(34,211,238,0.18)',
    },
    matchHints: ['radar', 'lidar', 'skaner', 'telemetriya', 'kiber', 'xavfsizlik', 'monitoring', 'aviatsiya', 'dron', 'kosmos'],
  },
  {
    id: 'opus-briefing-board',
    name: 'Opus: Briefing Board',
    tagline: 'Jonli oq doska, qadalgan real rasmlar va 3 rangli marker chizmalari',
    featured: true,
    category: 'editorial',
    categoryLabel: 'Opus Doska',
    fontDisplay: '"Inter", system-ui, sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 6,
    cardStyle: 'bento-clean',
    backdropStyle: 'bento-dots',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'bold-reels',
    palette: {
      ground: '#f3f4f6',
      groundAlt: '#e5e7eb',
      ink: '#111827',
      muted: '#4b5563',
      accent: '#dc2626',
      accentSoft: 'rgba(220,38,38,0.15)',
    },
    matchHints: ['doska', 'whiteboard', 'brifing', 'reja', 'strategiya', 'tahlil', 'sxema', 'tergov', 'jamoa', 'trening'],
  },
  {
    id: 'emerald-tech-explainer',
    name: 'Tech Explainer Pro',
    tagline: 'Oltin-zumrad nurlar, macOS terminal, jonli grafik va progress halqa',
    featured: true,
    category: 'business',
    categoryLabel: 'Tech Pro',
    fontDisplay: '-apple-system, BlinkMacSystemFont, "Inter", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 20,
    cardStyle: 'emerald-glass',
    backdropStyle: 'emerald-godrays',
    themeId: 'cyber-emerald',
    hero3dKind: 'none',
    cinematicLook: 'deep-space-telemetry',
    defaultTransition: 'blur-swap',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#070e0a',
      groundAlt: '#101d15',
      ink: '#f8fafc',
      muted: '#cbd5e1',
      accent: '#f59e0b',
      accentSoft: 'rgba(16, 185, 129, 0.24)',
    },
    matchHints: ['ai', 'qwen', 'claude', 'gpt', 'model', 'dastur', 'noutbuk', 'ram', 'server', 'tech', 'bepul', 'ilova', 'kod', 'texnologiya'],
  },
  {
    id: 'crimson-editorial-reels',
    name: 'Oq-Qizil Kinetic',
    tagline: 'Oq fon, diagonal qizil zarba, serif+sans juftlik va yashil marker',
    featured: true,
    category: 'social',
    categoryLabel: 'Viral Reels',
    fontDisplay: '"Inter", "Helvetica Neue", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 16,
    cardStyle: 'crimson-cut',
    backdropStyle: 'crimson-wedge',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#fafafa',
      groundAlt: '#ffffff',
      ink: '#111111',
      muted: '#52525b',
      accent: '#dc2626',
      accentSoft: 'rgba(220, 38, 38, 0.14)',
    },
    matchHints: ['github', 'coding', 'reverse', 'dasturlash', 'reels', 'shorts', 'sir', 'qadam', 'funksiya', 'tutorial', 'dars'],
  },
  {
    id: 'top-ranking-board',
    name: 'Top Reyting Billboard',
    tagline: 'Katta ramkali tablo, jonli taymer, #1 stikerlar va VS reyting duel',
    featured: true,
    category: 'social',
    categoryLabel: 'Top 10 / Reyting',
    fontDisplay: '"Inter", "Arial Black", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 18,
    cardStyle: 'billboard-frame',
    backdropStyle: 'stadium-billboard',
    themeId: 'ocean-deep',
    hero3dKind: 'none',
    cinematicLook: 'golden-hour-cinema',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'bold-reels',
    palette: {
      ground: '#0c1630',
      groundAlt: '#15254d',
      ink: '#ffffff',
      muted: '#e2e8f0',
      accent: '#facc15',
      accentSoft: 'rgba(250, 204, 21, 0.24)',
    },
    matchHints: ['top', 'reyting', 'orin', 'kuchli', 'chempion', 'shaxmat', 'futbol', 'eng yaxshi', 'list', '10 ta', '5 ta', 'kim'],
  },
  {
    id: 'anthropic-saas-motion',
    name: 'SaaS Motion Deck',
    tagline: 'Sahna-basahna rang almashuvi, Figma ramka, UI forma va kursor',
    featured: true,
    category: 'business',
    categoryLabel: 'Startup Pro',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    cardRadius: 16,
    cardStyle: 'saas-multi',
    backdropStyle: 'saas-choreography',
    themeId: 'warm-terracotta',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'colour-flood',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#0d1526',
      groundAlt: '#f4f1ea',
      ink: '#ffffff',
      muted: '#cbd5e1',
      accent: '#d97757',
      accentSoft: 'rgba(217, 119, 87, 0.24)',
    },
    matchHints: ['startup', 'grant', 'token', 'api', 'obuna', 'kompaniya', 'ariza', 'forma', 'biznes', 'platforma', 'saas', 'invest'],
  },
  {
    id: 'cad-brand-blueprint',
    name: 'CAD Vector Studio',
    tagline: 'Vektor chizma to‘ri, jonli Pen kursor, panel va 50/50 brend ochilish',
    featured: true,
    category: 'brand',
    categoryLabel: 'Brend & Dizayn',
    fontDisplay: '"Inter", "Helvetica Neue", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 10,
    cardStyle: 'cad-vector',
    backdropStyle: 'cad-studio',
    themeId: 'studio-alabaster',
    hero3dKind: 'none',
    cinematicLook: 'editorial-documentary',
    defaultTransition: 'iris',
    bgMusicPreset: 'ambient-modern',
    captionStyle: 'minimal-subtitle',
    palette: {
      ground: '#f0ede4',
      groundAlt: '#ffffff',
      ink: '#17383e',
      muted: '#4d6b70',
      accent: '#1d535c',
      accentSoft: 'rgba(29, 83, 92, 0.14)',
    },
    matchHints: ['logo', 'brend', 'brand', 'dizayn', 'identika', 'vektor', 'cad', 'chizma', 'arxitektura', 'studiya', 'mark'],
  },
  {
    id: 'tower-stats-3d',
    name: '3D Minora & Duel',
    tagline: 'Yorqin 3D blok minoralar, VS taqqoslash va jonli izoh paneli',
    featured: true,
    category: 'social',
    categoryLabel: '3D Viral',
    fontDisplay: '"Inter", "Arial Black", sans-serif',
    fontBody: '"Inter", system-ui, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    headlineUppercase: true,
    cardRadius: 18,
    cardStyle: 'tower-pop',
    backdropStyle: 'tower-skyline',
    themeId: 'ocean-deep',
    hero3dKind: 'none',
    cinematicLook: 'golden-hour-cinema',
    defaultTransition: 'whip',
    bgMusicPreset: 'energetic-beat',
    captionStyle: 'bold-reels',
    palette: {
      ground: '#38bdf8',
      groundAlt: '#fef3c7',
      ink: '#ffffff',
      muted: '#0f172a',
      accent: '#facc15',
      accentSoft: 'rgba(250, 204, 21, 0.28)',
    },
    matchHints: ['bozor', 'janjal', 'vs', 'duel', 'oyin', 'qavat', 'restoran', 'dokon', 'layk', 'coin', 'raqobat', 'musobaqa'],
  },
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
    matchHints: ['kino', 'cinema', 'film', '3d', 'kosmos', 'space', 'epic', 'yodgorlik', 'qadimiy', 'meros'],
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
    matchHints: ['vox', 'tarix', 'tarixiy', 'yodgorlik', 'madaniyat', 'meros', 'explainer', 'tushuntir', 'nega', 'qanday', 'hujjatli', 'documentary', 'iqtisod', 'registon', 'temur'],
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

  // Deterministic variety fallback (never fall back to specialized CAD blueprint on unrelated prompts)
  if (aspectRatio === '9:16') {
    const verticalPool: StudioTemplateId[] = [
      'cinema-3d',
      'vox-editorial',
      'crimson-editorial-reels',
      'emerald-tech-explainer',
      'anthropic-saas-motion',
      'top-ranking-board',
    ];
    const h = Array.from(lower).reduce((s, c) => s + c.charCodeAt(0), 0);
    return STUDIO_TEMPLATE_MAP[verticalPool[h % verticalPool.length]];
  }

  const generalPool: StudioTemplateId[] = [
    'cinema-3d',
    'vox-editorial',
    'emerald-tech-explainer',
    'anthropic-saas-motion',
    'crimson-editorial-reels',
    'top-ranking-board',
    'apple-keynote',
  ];
  const hash = Array.from(lower).reduce((s, c) => s + c.charCodeAt(0), 0);
  return STUDIO_TEMPLATE_MAP[generalPool[hash % generalPool.length]];
}
