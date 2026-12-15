import catalogJson from '@/data/video-skills-catalog.json';

export type VideoSkillCategoryId =
  | 'opening_hook'
  | 'kinetic_typography'
  | 'threejs_3d_cinema'
  | 'logo_brand_reveal'
  | 'product_saas_ui'
  | 'explainer_diagram_iso'
  | 'map_travel_geo'
  | 'social_reels_countdown'
  | 'data_charts_metrics'
  | 'color_look_grade'
  | 'transitions_rhythm'
  | 'audio_sfx_post';

export type VideoSkillKind = 'skill' | 'recipe' | 'shot-card' | 'type-playbook' | 'preset';

export interface VideoSkillCategoryMeta {
  id: VideoSkillCategoryId;
  label: string;
  description: string;
}

export interface VideoSkillCatalogEntry {
  id: string;
  parentSkill: string;
  category: VideoSkillCategoryId;
  kind: VideoSkillKind;
  title: string;
  summary: string;
  tags: string[];
  relPath: string;
  pipeline: 'hyperframes-html' | 'coded-studio' | 'both';
  priority: number;
}

export interface VideoSkillsCatalogData {
  version: number;
  installedSkillFolders: number;
  totalEntries: number;
  categoryCounts: Record<string, number>;
  categories: VideoSkillCategoryMeta[];
  entries: VideoSkillCatalogEntry[];
}

const CATALOG = catalogJson as VideoSkillsCatalogData;
const ENTRY_BY_ID = new Map<string, VideoSkillCatalogEntry>(
  CATALOG.entries.map((entry) => [entry.id, entry])
);

export function getVideoSkillsCatalog(): VideoSkillsCatalogData {
  return CATALOG;
}

export function getCatalogEntryById(id: string): VideoSkillCatalogEntry | undefined {
  return ENTRY_BY_ID.get(id);
}

export function validateCatalogIds(ids: string[] | undefined | null): string[] {
  if (!Array.isArray(ids)) return [];
  const valid: string[] = [];
  for (const raw of ids) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (clean && ENTRY_BY_ID.has(clean) && !valid.includes(clean)) {
      valid.push(clean);
    }
  }
  return valid;
}

interface SignalRule {
  pattern: RegExp;
  boostCategories: VideoSkillCategoryId[];
  boostKeywords: string[];
}

const SIGNAL_RULES: SignalRule[] = [
  {
    pattern: /(?:xarita|map|yo['’`]?l|route|geo|sayohat|travel|joylashuv|lokatsiya|shahar|city|davlat|country|flight|vox)/i,
    boostCategories: ['map_travel_geo', 'explainer_diagram_iso', 'opening_hook'],
    boostKeywords: ['map', 'vector-maps', 'cesium', 'mapbox', 'route', 'flyover'],
  },
  {
    pattern: /(?:tushuntir|explain|qanday|how it works|sxema|diagram|flowchart|bosqich|steps|dars|o['’`]?quv|izometrik|isometric|whiteboard|chizma|arxitektura)/i,
    boostCategories: ['explainer_diagram_iso', 'data_charts_metrics'],
    boostKeywords: ['explainer', 'diagram', 'isometric', 'whiteboard', 'draw-on', 'cascade', 'bezier'],
  },
  {
    pattern: /(?:logo|logotip|brend|brand|stinger|intros?|reveal|wordmark|ishora|belgi)/i,
    boostCategories: ['logo_brand_reveal', 'opening_hook'],
    boostKeywords: ['logo', 'svg', 'stroke', 'lockup', 'brand-ink', 'morph', 'wordmark'],
  },
  {
    pattern: /(?:\b3d\b|three\.?js|webgl|kosmos|space|planet|galaktika|olmos|crystal|kinematograf|cinema|trailer|neon|kiber|cyber|render)/i,
    boostCategories: ['threejs_3d_cinema', 'color_look_grade'],
    boostKeywords: ['threejs', 'post-chain', 'materials', 'sky', 'bloom', 'orbit-ring', '3d'],
  },
  {
    pattern: /(?:statistika|chart|grafik|raqam|kpi|natija|milestone|timeline|taqqosla|vs\b|oldin|keyin|before|after|o['’`]?sish|growth)/i,
    boostCategories: ['data_charts_metrics', 'explainer_diagram_iso'],
    boostKeywords: ['chart', 'gauge', 'timeline', 'before-after', 'data', 'scroll-brake'],
  },
  {
    pattern: /(?:taymer|countdown|sanoq|aksiya|chegirma|tez kunda|reels|shorts|tiktok|fakt|fact|viral|top\s*\d+|yil sarhisobi|wrapped)/i,
    boostCategories: ['social_reels_countdown', 'kinetic_typography'],
    boostKeywords: ['countdown', 'digit-flip', 'short-form', 'vertical', 'wrapped', 'captions', 'hook'],
  },
  {
    pattern: /(?:ilova|app|sayt|web|saas|dashboard|panel|dastur|platforma|interfeys|ui|ux|ai\b|bot|code|terminal|github|repo)/i,
    boostCategories: ['product_saas_ui', 'transitions_rhythm'],
    boostKeywords: ['launch', 'glass', 'cursor', 'terminal', 'marquee', 'carousel', 'pill', 'ui'],
  },
  {
    pattern: /(?:non|bakery|patir|osh|restoran|kafe|coffee|taom|ovqat|do['’`]?kon|shop|magazin|mahsulot|product|reklama|sotuv|parfyum|kiyim)/i,
    boostCategories: ['product_saas_ui', 'color_look_grade', 'logo_brand_reveal'],
    boostKeywords: ['launch', 'product-card', 'spotlight', 'warm', 'palette', 'hero-materials'],
  },
  {
    pattern: /(?:yozuv|matn|text|shrift|titl|sarlavha|slogan|quote|iqtibos|subtitr|caption)/i,
    boostCategories: ['kinetic_typography'],
    boostKeywords: ['kinetic', 'split-text', 'blur-slide', 'word-roll', 'underline', 'gradient-word'],
  },
];

/**
 * Scores all 300+ catalog entries against the user prompt + visual format
 * and produces a compact, diverse 28-entry shortlist safe for Groq 8k TPM.
 */
export function shortlistCatalogForPrompt(params: {
  prompt: string;
  hasUserImage: boolean;
  aspectRatio: string;
  durationSec: number;
  limit?: number;
}): VideoSkillCatalogEntry[] {
  const limit = Math.min(Math.max(params.limit ?? 28, 12), 40);
  const q = params.prompt.toLowerCase();
  const tokens = q.split(/[\s,.;:!?()"'«»/\\-]+/).filter((t) => t.length >= 2);

  const activeCategories = new Set<VideoSkillCategoryId>();
  const activeKeywords = new Set<string>();
  for (const rule of SIGNAL_RULES) {
    if (rule.pattern.test(q)) {
      rule.boostCategories.forEach((c) => activeCategories.add(c));
      rule.boostKeywords.forEach((k) => activeKeywords.add(k));
    }
  }
  if (params.hasUserImage) {
    activeCategories.add('logo_brand_reveal');
    activeKeywords.add('logo');
    activeKeywords.add('lockup');
  }
  if (params.aspectRatio === '9:16') {
    activeCategories.add('social_reels_countdown');
    activeKeywords.add('vertical');
  }

  // Always include core cross-cutting craft categories so selector has openings/transitions/typography
  const scored = CATALOG.entries
    .filter((e) => !e.id.startsWith('remotion-license') && !e.id.startsWith('remotion-upgrade') && !e.id.startsWith('after-effects'))
    .map((entry) => {
      let score = entry.priority * 2;
      if (activeCategories.has(entry.category)) score += 14;
      if (entry.kind === 'type-playbook' || entry.kind === 'skill') score += 4;
      if (entry.kind === 'shot-card' && entry.priority >= 8) score += 5;

      const haystack = `${entry.id} ${entry.title} ${entry.summary} ${entry.tags.join(' ')}`.toLowerCase();
      for (const kw of activeKeywords) {
        if (haystack.includes(kw)) score += 8;
      }
      for (const tok of tokens) {
        if (tok.length >= 3 && haystack.includes(tok)) score += 6;
      }

      if (params.aspectRatio === '9:16' && (entry.id.includes('vertical') || entry.id.includes('short-form') || entry.tags.includes('9:16'))) {
        score += 12;
      }
      if (params.durationSec > 35 && entry.category === 'explainer_diagram_iso') {
        score += 8;
      }

      return { entry, score };
    })
    .sort((a, b) => b.score - a.score);

  // Enforce diversity across categories while keeping top domain matches
  const chosen: VideoSkillCatalogEntry[] = [];
  const perCategoryCount = new Map<string, number>();
  const perParentCount = new Map<string, number>();

  for (const { entry } of scored) {
    if (chosen.length >= limit) break;
    const catCount = perCategoryCount.get(entry.category) ?? 0;
    const parentCount = perParentCount.get(entry.parentSkill) ?? 0;
    const catCap = activeCategories.has(entry.category) ? 6 : 3;
    const parentCap = entry.parentSkill === 'video-shotcraft' ? 10 : entry.parentSkill === 'hyperframes' ? 4 : 3;
    if (catCount >= catCap || parentCount >= parentCap) continue;

    chosen.push(entry);
    perCategoryCount.set(entry.category, catCount + 1);
    perParentCount.set(entry.parentSkill, parentCount + 1);
  }

  return chosen;
}

/**
 * Formats shortlisted catalog candidates cleanly into compact single-line rows
 * (~650 tokens total for 28 entries) for Groq 8000 TPM safety.
 */
export function formatCatalogShortlistForAI(entries: VideoSkillCatalogEntry[]): string {
  return entries
    .map((e) => `- ${e.id} [${e.category}]: ${e.summary}`)
    .join('\n');
}
