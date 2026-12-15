import catalogJson from '@/data/video-skills-catalog.json';

export type VideoSkillCategoryId =
  | 'threejs_3d_cinema'
  | 'map_travel_geo'
  | 'explainer_diagram_iso'
  | 'product_saas_ui'
  | 'social_reels_countdown'
  | 'logo_brand_reveal'
  | 'kinetic_typography'
  | 'color_look_grade';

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
    pattern: /(?:xarita|map|yo['’`]?l|route|marshrut|poyezd|bekat|sayohat|travel|joylashuv|lokatsiya|shahar|city|davlat|country|flight|vox)/i,
    boostCategories: ['map_travel_geo', 'explainer_diagram_iso'],
    boostKeywords: ['map', 'vector-maps', 'cesium', 'route', 'poyezd', 'bekat'],
  },
  {
    pattern: /(?:tushuntir|explain|qanday|how it works|sxema|diagram|flowchart|bosqich|steps|dars|o['’`]?quv|izometrik|isometric|arxitektura)/i,
    boostCategories: ['explainer_diagram_iso'],
    boostKeywords: ['explainer', 'diagram', 'isometric', 'steps', 'izometrik'],
  },
  {
    pattern: /(?:logo|logotip|brend|brand|stinger|intros?|reveal|wordmark|ishora|belgi)/i,
    boostCategories: ['logo_brand_reveal'],
    boostKeywords: ['logo', 'brand', 'lockup', 'reveal'],
  },
  {
    pattern: /(?:\b3d\b|three\.?js|webgl|kosmos|space|planet|galaktika|olmos|crystal|kinematograf|cinema|trailer|neon|kiber|cyber|render)/i,
    boostCategories: ['threejs_3d_cinema', 'color_look_grade'],
    boostKeywords: ['threejs', 'materials', '3d', 'kosmos'],
  },
  {
    pattern: /(?:statistika|chart|grafik|raqam|kpi|natija|milestone|timeline|taqqosla|vs\b|oldin|keyin|before|after|o['’`]?sish|growth)/i,
    boostCategories: ['product_saas_ui', 'explainer_diagram_iso'],
    boostKeywords: ['glass', 'before-after', 'compare', 'kpi'],
  },
  {
    pattern: /(?:taymer|countdown|sanoq|aksiya|chegirma|tez kunda|reels|shorts|tiktok|fakt|fact|viral|top\s*\d+)/i,
    boostCategories: ['social_reels_countdown', 'kinetic_typography'],
    boostKeywords: ['countdown', 'short-form', 'vertical', 'hook'],
  },
  {
    pattern: /(?:ilova|app|sayt|web|saas|dashboard|panel|dastur|platforma|interfeys|ui|ux|ai\b|bot|code|terminal)/i,
    boostCategories: ['product_saas_ui', 'threejs_3d_cinema'],
    boostKeywords: ['launch', 'glass', 'isometric', '3d'],
  },
  {
    pattern: /(?:non|bakery|patir|osh|restoran|kafe|coffee|taom|ovqat|do['’`]?kon|shop|magazin|mahsulot|product|reklama|sotuv|parfyum|kiyim)/i,
    boostCategories: ['product_saas_ui', 'color_look_grade', 'logo_brand_reveal'],
    boostKeywords: ['launch', 'promo', 'warm', 'logo'],
  },
  {
    pattern: /(?:yozuv|matn|text|shrift|titl|sarlavha|slogan|quote|iqtibos|subtitr|caption)/i,
    boostCategories: ['kinetic_typography'],
    boostKeywords: ['kinetic', 'typography', 'quote'],
  },
];

/**
 * Scores the curated studio skill catalog against the prompt and returns top candidates (~18 entries).
 */
export function shortlistCatalogForPrompt(params: {
  prompt: string;
  hasUserImage: boolean;
  aspectRatio: string;
  durationSec: number;
  limit?: number;
}): VideoSkillCatalogEntry[] {
  const limit = Math.min(Math.max(params.limit ?? 18, 8), 24);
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
  }
  if (params.aspectRatio === '9:16') {
    activeCategories.add('social_reels_countdown');
    activeKeywords.add('9:16');
  }

  return CATALOG.entries
    .map((entry) => {
      let score = entry.priority * 2;
      if (activeCategories.has(entry.category)) score += 16;
      const haystack = `${entry.id} ${entry.title} ${entry.summary} ${entry.tags.join(' ')}`.toLowerCase();
      for (const kw of activeKeywords) {
        if (haystack.includes(kw)) score += 10;
      }
      for (const tok of tokens) {
        if (tok.length >= 3 && haystack.includes(tok)) score += 6;
      }
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.entry);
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
