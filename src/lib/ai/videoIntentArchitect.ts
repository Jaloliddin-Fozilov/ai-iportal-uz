import { masterRouter } from '../core/router';
import {
  parseVideoPromptDirectives,
  type ParsedVideoDirectives,
} from './videoPromptSynthesizer';
import type { VideoAspectRatio } from './videoService';
import type {
  CodedParticleStyle,
  CodedSceneType,
  CodedThemeId,
  Object3DKind,
  StudioMarkKind,
} from './codedVideoService';
import {
  formatCatalogShortlistForAI,
  shortlistCatalogForPrompt,
  validateCatalogIds,
} from './videoSkillCatalog';

export type VideoGoalCategory =
  | 'commercial_ad'
  | 'brand_identity_draft'
  | 'explainer_facts'
  | 'product_ui_showcase'
  | 'comparison_vs'
  | 'cinematic_story'
  | 'news_report';

export type UserImageRole =
  | 'none'
  | 'brand_logo_hero'
  | 'logo_cad_construction'
  | 'product_photo_feature'
  | 'cinema_first_frame';

export interface VideoConsumerIntent {
  goalCategory: VideoGoalCategory;
  engineRecommendation: 'motion-code' | 'ai-cinema';
  language: 'uz' | 'ru' | 'en';
  durationSec: number;
  aspectRatio: VideoAspectRatio;
  withAudio: boolean;
  tone: 'energetic' | 'luxury' | 'warm_artisan' | 'tech_sleek' | 'architectural' | 'playful' | 'dramatic';
  themeId: CodedThemeId;
  particleStyle: CodedParticleStyle;
  userImageRole: UserImageRole;
  recommendedLayouts: CodedSceneType[];
  object3dHint?: Object3DKind;
  markKindHint?: StudioMarkKind;
  brandName: string;
  keyMessage: string;
  visualDirection: string;
  useEmojis: boolean;
  minimalStyle: boolean;
  selectedSkillIds?: string[];
  creativeSkillDirection?: string;
  directives: ParsedVideoDirectives;
}

const VALID_GOALS = new Set<VideoGoalCategory>([
  'commercial_ad',
  'brand_identity_draft',
  'explainer_facts',
  'product_ui_showcase',
  'comparison_vs',
  'cinematic_story',
  'news_report',
]);

const VALID_IMAGE_ROLES = new Set<UserImageRole>([
  'none',
  'brand_logo_hero',
  'logo_cad_construction',
  'product_photo_feature',
  'cinema_first_frame',
]);

const VALID_THEMES = new Set<CodedThemeId>([
  'studio-alabaster',
  'clean-minimal-light',
  'mint-studio-light',
  'editorial-noir',
  'warm-terracotta',
  'crimson-impact',
  'cyber-emerald',
  'royal-violet',
  'ocean-deep',
]);

const VALID_PARTICLES = new Set<CodedParticleStyle>([
  'none',
  'stars',
  'grid',
  'waves',
  'bokeh',
  'dots',
  'floor3d',
]);

const VALID_LAYOUTS = new Set<CodedSceneType>([
  'blueprint_draft',
  'vector_construct',
  'arch_reveal',
  'device_showcase',
  'cinema_cover',
  'scene_3d',
  'split_showcase',
  'versus_battle',
  'kinetic_quote',
  'quiz_reveal',
  'bento_grid',
  'data_chart',
  'process_flow',
  'spotlight_card',
  'news_broadcast',
  'code_showcase',
  'story_endcard',
]);

function detectFallbackLang(prompt: string): 'uz' | 'ru' | 'en' {
  if (/[\u0400-\u04FF]/.test(prompt)) return 'ru';
  if (/(?:haqida|uchun|bilan|va\b|qil|yarat|yasab|ber|non|do['ʻ‘’]?kon|reklama|logotip|o['ʻ‘’]?zbek)/i.test(prompt)) {
    return 'uz';
  }
  return /\b(?:the|and|for|with|create|make|video|about|brand|shop|store)\b/i.test(prompt) ? 'en' : 'uz';
}

function buildFallbackIntent(
  prompt: string,
  directives: ParsedVideoDirectives,
  requestedAspect: VideoAspectRatio,
  hasUserImage: boolean,
  requestedMode: 'auto' | 'ai-cinema' | 'motion-code'
): VideoConsumerIntent {
  const lower = prompt.toLowerCase();
  const isSimple = Boolean(directives.wantsSimple);
  const explicitDraft = /(?:chizma|vektor|simmetriya|pen\b|blueprint|konstruksiya|maket|app\s*icon|logo\s*design|logotip\s*yasash)/i.test(lower);
  const asksCommercial = /(?:reklama|rolik|do['ʻ‘’]?kon|non|patir|bakery|restoran|kafe|shop|store|savdo|sotadigan|xizmat|aksiya|mahsulot|promo)/i.test(lower);
  const asksCinemaOnly = !asksCommercial && /(?:rasmni\s*jonlantir|sekin\s*harakat|kinematografik\s*video|dron|ai\s*kino)/i.test(lower);

  let goalCategory: VideoGoalCategory = 'commercial_ad';
  if (explicitDraft) goalCategory = 'brand_identity_draft';
  else if (asksCommercial) goalCategory = 'commercial_ad';
  else if (/\bvs\b|taqqosla|farqi/i.test(lower)) goalCategory = 'comparison_vs';
  else if (directives.factCount || /fakt|ma['ʻ‘’]?lumot|sabab|qadam/i.test(lower)) goalCategory = 'explainer_facts';
  else if (/dastur|sayt|ilova|saas|code|ai\b|texnolog/i.test(lower)) goalCategory = 'product_ui_showcase';
  else if (/yangilik|xabar|live|breaking/i.test(lower)) goalCategory = 'news_report';
  else if (/hikoya|tarix|sayohat|story|journey|samarqand|buxoro/i.test(lower)) goalCategory = 'cinematic_story';

  let userImageRole: UserImageRole = 'none';
  if (hasUserImage) {
    if (explicitDraft) userImageRole = 'logo_cad_construction';
    else if (asksCinemaOnly || requestedMode === 'ai-cinema') userImageRole = 'cinema_first_frame';
    else if (/(?:logo|logotip|brend|brand|do['ʻ‘’]?kon|kompaniya|belgi)/i.test(lower)) userImageRole = 'brand_logo_hero';
    else userImageRole = 'product_photo_feature';
  }

  let themeId: CodedThemeId = 'ocean-deep';
  let particleStyle: CodedParticleStyle = 'bokeh';
  if (isSimple) {
    themeId = 'clean-minimal-light';
    particleStyle = 'none';
  } else if (goalCategory === 'brand_identity_draft') {
    themeId = 'studio-alabaster';
    particleStyle = 'none';
  } else if (/(?:non|patir|bakery|kofe|qahva|ovqat|restoran|taom|iliq|oltin)/i.test(lower)) {
    themeId = 'warm-terracotta';
    particleStyle = 'bokeh';
  } else if (/(?:kod|dastur|ai\b|kiber|tech)/i.test(lower)) {
    themeId = 'cyber-emerald';
    particleStyle = 'grid';
  } else if (/(?:reklama|sport|aksiya|shoshilinch)/i.test(lower)) {
    themeId = 'crimson-impact';
    particleStyle = 'bokeh';
  }

  const recommendedLayouts: CodedSceneType[] =
    goalCategory === 'brand_identity_draft'
      ? ['blueprint_draft', 'vector_construct', 'arch_reveal', 'device_showcase']
      : goalCategory === 'commercial_ad'
      ? ['cinema_cover', 'split_showcase', 'bento_grid', 'spotlight_card', 'story_endcard']
      : goalCategory === 'comparison_vs'
      ? ['cinema_cover', 'versus_battle', 'data_chart', 'bento_grid', 'story_endcard']
      : ['cinema_cover', 'scene_3d', 'bento_grid', 'spotlight_card', 'story_endcard'];

  const engineRecommendation: 'motion-code' | 'ai-cinema' =
    requestedMode === 'ai-cinema' || requestedMode === 'motion-code'
      ? requestedMode
      : asksCinemaOnly && !hasUserImage
      ? 'ai-cinema'
      : hasUserImage && userImageRole === 'cinema_first_frame'
      ? 'ai-cinema'
      : 'motion-code';

  return {
    goalCategory,
    engineRecommendation,
    language: directives.targetLanguage || detectFallbackLang(prompt),
    durationSec: directives.duration || (directives.factCount ? Math.min(60, directives.factCount * 5 + 8) : 18),
    aspectRatio: directives.aspectRatio || requestedAspect,
    withAudio: directives.withAudio !== undefined ? directives.withAudio : true,
    tone: goalCategory === 'brand_identity_draft' ? 'architectural' : asksCommercial ? 'warm_artisan' : 'energetic',
    themeId,
    particleStyle,
    userImageRole,
    recommendedLayouts,
    brandName: '',
    keyMessage: directives.cleanedPrompt.slice(0, 80),
    visualDirection: 'Cinematic studio atmosphere matching user prompt',
    useEmojis: Boolean(directives.wantsEmoji || (asksCommercial && !isSimple)),
    minimalStyle: isSimple,
    selectedSkillIds: shortlistCatalogForPrompt({
      prompt: directives.cleanedPrompt,
      hasUserImage,
      aspectRatio: directives.aspectRatio || requestedAspect,
      durationSec: directives.duration || (directives.factCount ? Math.min(60, directives.factCount * 5 + 8) : 18),
      limit: 6,
    })
      .slice(0, 5)
      .map((s) => s.id),
    directives,
  };
}

const BANNED_FAKE_BRAND_RE =
  /^(?:devfree|devai|techflow|smartapp|freehub|brand\s*studio|studio\s*craft|ai\s*platforma?|unknown|none|n\/a)$/i;

/**
 * Ensures `brandName` is only populated when explicitly grounded in the user's prompt
 * or a crawled website URL, preventing invented placeholder brand names.
 */
function sanitizeIntentBrandName(rawBrand: unknown, prompt: string): string {
  if (typeof rawBrand !== 'string') return '';
  const trimmed = rawBrand.trim().slice(0, 24);
  if (!trimmed) return '';

  const promptLower = prompt.toLowerCase();
  const normalizedPrompt = promptLower.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const compactPrompt = promptLower.replace(/[^\p{L}\p{N}]/gu, '');
  const normalizedBrand = trimmed.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const compactBrand = normalizedBrand.replace(/\s+/g, '');

  if (!normalizedBrand) return '';

  const exactMatch =
    promptLower.includes(trimmed.toLowerCase()) ||
    normalizedPrompt.includes(normalizedBrand) ||
    (compactBrand.length >= 3 && compactPrompt.includes(compactBrand));

  if (exactMatch) {
    return trimmed;
  }

  // Reject known fictional placeholder brands unless explicitly written in the prompt
  if (BANNED_FAKE_BRAND_RE.test(trimmed) || BANNED_FAKE_BRAND_RE.test(compactBrand)) {
    return '';
  }

  const brandWords = normalizedBrand.split(/\s+/).filter((w) => w.length >= 3);
  if (brandWords.some((word) => promptLower.includes(word) || normalizedPrompt.includes(word))) {
    return trimmed;
  }

  // Exception: keep if prompt contains a crawled website URL (when site text isn't already appended)
  const hasUrlInPrompt =
    /(?:https?:\/\/[^\s]+|\bwww\.[^\s]+|\b[a-z0-9-]+\.(?:uz|com|org|net|io|ai|ru|co|app|dev)\b)/i.test(prompt);
  if (hasUrlInPrompt) {
    return trimmed;
  }

  return '';
}

/**
 * Calls our AI to deeply interpret what the consumer actually wants from any raw prompt & image attachment,
 * producing an actionable Creative Brief tailored to Iportal Animation & Cinema templates.
 */
export async function analyzeVideoIntentWithAI(params: {
  prompt: string;
  requestedAspectRatio?: VideoAspectRatio;
  requestedDuration?: number;
  requestedWithAudio?: boolean;
  requestedMode?: 'auto' | 'ai-cinema' | 'motion-code';
  hasUserImage?: boolean;
  messages?: any[];
}): Promise<VideoConsumerIntent> {
  const {
    prompt,
    requestedAspectRatio = '16:9',
    requestedDuration,
    requestedWithAudio,
    requestedMode = 'auto',
    hasUserImage = false,
    messages = [],
  } = params;

  const directives = parseVideoPromptDirectives(prompt, requestedAspectRatio);
  const fallback = buildFallbackIntent(
    prompt,
    directives,
    requestedAspectRatio,
    hasUserImage,
    requestedMode
  );

  const recentContext = Array.isArray(messages)
    ? messages
        .slice(-4)
        .map((m) => `${m?.role || 'user'}: ${String(m?.content || '').slice(0, 120)}`)
        .join('\n')
    : '';

  const skillCandidates = shortlistCatalogForPrompt({
    prompt: directives.cleanedPrompt,
    hasUserImage,
    aspectRatio: directives.aspectRatio || requestedAspectRatio,
    durationSec: requestedDuration || directives.duration || fallback.durationSec,
    limit: 24,
  });
  const skillShortlistBlock = formatCatalogShortlistForAI(skillCandidates);

  const systemPrompt = `You are a Senior Creative Video Producer & Skill Director. Analyze the user's request AND choose the 4-6 best EXACT skill IDs from the provided Skill Catalog for our unified "Iportal Animation" pipeline.

CATEGORIES ("goalCategory"):
- "commercial_ad": Shop/bakery/food/cafe/product commercial reel (warm/appetizing visuals + clear CTA).
- "brand_identity_draft": ONLY explicit CAD vector construction / symmetry wireframe logo sketching ("chizma", "vektor", "simmetriya").
- "explainer_facts": Educational explainer, facts, steps, diagrams, isometric or map story.
- "product_ui_showcase": App/SaaS/AI launch with glassmorphism UI cards, KPI counters & 3D showcase.
- "comparison_vs": Benchmarking X vs Y or before/after slider.
- "cinematic_story": Emotional narrative, 3D cinema, travel, architecture, history.
- "news_report": News report / announcement.

UPLOADED IMAGE ("userImageRole", hasUserImage=${hasUserImage}):
- false -> "none".
- true: brand ad with logo -> "brand_logo_hero" + "commercial_ad"; explicit CAD wireframe request -> "logo_cad_construction" + "brand_identity_draft"; real product photo -> "product_photo_feature"; slow subtle photo motion -> "cinema_first_frame" + engineRecommendation "ai-cinema".

THEMES ("themeId"):
"warm-terracotta" (MANDATORY warm golden-brown for bread/bakery/"non"/"patir"/cafe/coffee/food), "editorial-noir" (luxury), "studio-alabaster" (CAD light blueprint), "crimson-impact" (urgent promo/sport), "cyber-emerald" (AI/code/tech), "royal-violet" (creative/futuristic/music), "ocean-deep" (travel/maps/clarity), "clean-minimal-light", "mint-studio-light".

LAYOUTS ("recommendedLayouts"):
"cinema_cover", "split_showcase", "bento_grid", "data_chart", "spotlight_card", "process_flow", "scene_3d", "versus_battle", "kinetic_quote", "quiz_reveal", "code_showcase", "news_broadcast", "story_endcard", "blueprint_draft", "vector_construct", "arch_reveal", "device_showcase".

Return STRICT JSON ONLY:
{
  "goalCategory": "...",
  "engineRecommendation": "motion-code" | "ai-cinema",
  "language": "uz" | "ru" | "en",
  "durationSec": 18,
  "tone": "warm_artisan" | "energetic" | "luxury" | "tech_sleek" | "architectural" | "playful" | "dramatic",
  "themeId": "...",
  "particleStyle": "bokeh" | "stars" | "grid" | "waves" | "dots" | "floor3d" | "none",
  "userImageRole": "...",
  "recommendedLayouts": ["cinema_cover", "split_showcase", "bento_grid", "spotlight_card", "story_endcard"],
  "selectedSkillIds": ["exact-id-1", "exact-id-2", "exact-id-3", "exact-id-4"],
  "creativeSkillDirection": "1 crisp sentence naming the exact visual treatment (e.g. orbit-ring opening + glass cards + ACES 3D lighting)",
  "object3dHint": "coffee_cup" | "torus_knot" | "rocket_craft" | "coin_stack" | "smartphone_3d" | "laptop_3d" | "trophy_cup" | "brain_neural" | "heart_pulse" | "hourglass_3d" | "compass_star" | "globe_network" | "city_blocks" | "crystal_cluster" | null,
  "markKindHint": "diamond_monogram" | "coffee_mark" | "rocket_mark" | "shield_mark" | "prism_mark" | "spark_mark",
  "brandName": "ONLY an explicit real brand/product/domain name written in the prompt or crawled site title (2-24 chars), or \"\" (EMPTY STRING) if none",
  "keyMessage": "1 crisp proposition in pure target language (pure Uzbek Latin: use bekat/yangi/ajoyib, NEVER Turkish durak/tazelik/harika)",
  "visualDirection": "Vivid English photography & scene description",
  "useEmojis": true | false,
  "minimalStyle": false
}

STRICT BRAND NAME RULE:
- "brandName" MUST ONLY be populated if the user EXPLICITLY wrote a real brand/product/domain name in their prompt (or a crawled site title exists).
- If the user prompt is about a general topic without a specific brand name (e.g. free developer tools, AI models, history, business tips), return "brandName": "" (EMPTY STRING). NEVER invent a fictional brand name like DevFree, DevAI, TechFlow, SmartApp, FreeHub!`;

  const userMsg = `Raw User Prompt: "${prompt}"
Attached User Image/Logo: ${hasUserImage}
Aspect: ${directives.aspectRatio || requestedAspectRatio}, UI Mode: ${requestedMode}
${recentContext ? `Chat Context:\n${recentContext}\n` : ''}SKILL CATALOG SHORTLIST (choose 4-6 exact IDs matching this prompt!):
${skillShortlistBlock}`;

  const modelsToTry = ['iportal-ai', 'iportal-ai-fast'];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await masterRouter.executeChat({
        model: modelsToTry[attempt % modelsToTry.length],
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMsg },
        ],
        temperature: 0.2,
        max_tokens: 1800,
        stream: false,
        reasoning_effort: 'low',
      });

      const raw = res?.response?.choices?.[0]?.message?.content?.trim() || '';
      const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?|```/gi, '').trim();
      const sIdx = cleaned.indexOf('{');
      const eIdx = cleaned.lastIndexOf('}');
      if (sIdx < 0 || eIdx <= sIdx) continue;
      const parsed = JSON.parse(cleaned.slice(sIdx, eIdx + 1));

      const goalCategory: VideoGoalCategory = VALID_GOALS.has(parsed.goalCategory)
        ? parsed.goalCategory
        : fallback.goalCategory;

      const parsedRole: UserImageRole = VALID_IMAGE_ROLES.has(parsed.userImageRole)
        ? parsed.userImageRole
        : fallback.userImageRole;

      const userImageRole: UserImageRole = !hasUserImage
        ? 'none'
        : parsedRole === 'none'
        ? fallback.userImageRole
        : parsedRole;

      const layouts: CodedSceneType[] = Array.isArray(parsed.recommendedLayouts)
        ? parsed.recommendedLayouts.filter((l: any) => VALID_LAYOUTS.has(l)).slice(0, 8)
        : [];

      const minimalStyle = Boolean(directives.wantsSimple || parsed.minimalStyle);
      let themeId: CodedThemeId = VALID_THEMES.has(parsed.themeId) ? parsed.themeId : fallback.themeId;
      if (/(?:non\b|patir|bakery|tandir|qahva|kofe|restoran|taom|pishiriq)/i.test(prompt) && !/(?:ko['ʻ‘’]?k|blue|cyber|qora)/i.test(prompt)) {
        themeId = 'warm-terracotta';
      } else if (minimalStyle && !VALID_THEMES.has(parsed.themeId)) {
        themeId = 'clean-minimal-light';
      }

      // Hard constraints from explicit user flags always override guesses:
      const finalDuration =
        directives.duration ||
        requestedDuration ||
        (typeof parsed.durationSec === 'number'
          ? Math.max(6, Math.min(90, Math.round(parsed.durationSec)))
          : fallback.durationSec);

      const finalWithAudio =
        directives.withAudio !== undefined
          ? directives.withAudio
          : requestedWithAudio !== undefined
          ? requestedWithAudio
          : true;

      let engineRec: 'motion-code' | 'ai-cinema' =
        requestedMode === 'ai-cinema' || requestedMode === 'motion-code'
          ? requestedMode
          : directives.mode
          ? directives.mode
          : userImageRole === 'cinema_first_frame'
          ? 'ai-cinema'
          : parsed.engineRecommendation === 'ai-cinema' && !hasUserImage
          ? 'ai-cinema'
          : 'motion-code';

      if (directives.wants3D || directives.factCount || goalCategory === 'commercial_ad' || goalCategory === 'brand_identity_draft') {
        if (requestedMode === 'auto') engineRec = 'motion-code';
      }

      return {
        goalCategory,
        engineRecommendation: engineRec,
        language: directives.targetLanguage || (parsed.language === 'en' || parsed.language === 'ru' || parsed.language === 'uz' ? parsed.language : fallback.language),
        durationSec: finalDuration,
        aspectRatio: directives.aspectRatio || requestedAspectRatio,
        withAudio: finalWithAudio,
        tone: typeof parsed.tone === 'string' ? parsed.tone : fallback.tone,
        themeId,
        particleStyle: VALID_PARTICLES.has(parsed.particleStyle) ? parsed.particleStyle : fallback.particleStyle,
        userImageRole,
        recommendedLayouts: layouts.length >= 3 ? layouts : fallback.recommendedLayouts,
        object3dHint: typeof parsed.object3dHint === 'string' && parsed.object3dHint ? (parsed.object3dHint as Object3DKind) : undefined,
        markKindHint: typeof parsed.markKindHint === 'string' ? (parsed.markKindHint as StudioMarkKind) : undefined,
        brandName: sanitizeIntentBrandName(parsed.brandName, prompt),
        keyMessage: typeof parsed.keyMessage === 'string' && parsed.keyMessage.trim()
          ? parsed.keyMessage.trim().slice(0, 140)
          : fallback.keyMessage,
        visualDirection: typeof parsed.visualDirection === 'string' && parsed.visualDirection.trim()
          ? parsed.visualDirection.trim().slice(0, 220)
          : fallback.visualDirection,
        useEmojis: Boolean(directives.wantsEmoji || parsed.useEmojis),
        minimalStyle,
        selectedSkillIds: (() => {
          const picked = validateCatalogIds(parsed.selectedSkillIds);
          if (picked.length >= 2) return picked.slice(0, 6);
          return fallback.selectedSkillIds;
        })(),
        creativeSkillDirection:
          typeof parsed.creativeSkillDirection === 'string' && parsed.creativeSkillDirection.trim()
            ? parsed.creativeSkillDirection.trim().slice(0, 180)
            : undefined,
        directives,
      };
    } catch (err: any) {
      console.warn(`[VideoIntentArchitect] Attempt ${attempt + 1} failed:`, err?.message);
    }
  }

  return fallback;
}
