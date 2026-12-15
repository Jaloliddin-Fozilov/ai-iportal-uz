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
  engineRecommendation: 'hyperframes' | 'motion-code' | 'ai-cinema';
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
  requestedMode: 'auto' | 'hyperframes' | 'ai-cinema' | 'motion-code'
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

  const dur = directives.duration || (directives.factCount ? Math.min(60, directives.factCount * 5 + 8) : 18);
  const engineRecommendation: 'hyperframes' | 'motion-code' | 'ai-cinema' =
    requestedMode === 'ai-cinema' || requestedMode === 'motion-code' || requestedMode === 'hyperframes'
      ? requestedMode
      : asksCinemaOnly && !hasUserImage
      ? 'ai-cinema'
      : hasUserImage && userImageRole === 'cinema_first_frame'
      ? 'ai-cinema'
      : (goalCategory === 'commercial_ad' || goalCategory === 'product_ui_showcase' || (goalCategory === 'cinematic_story' && dur <= 35)) && !explicitDraft && dur <= 35
      ? 'hyperframes'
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
    brandName: 'Brand Studio',
    keyMessage: directives.cleanedPrompt.slice(0, 80),
    visualDirection: 'Cinematic studio atmosphere matching user prompt',
    useEmojis: Boolean(directives.wantsEmoji || (asksCommercial && !isSimple)),
    minimalStyle: isSimple,
    directives,
  };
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
  requestedMode?: 'auto' | 'hyperframes' | 'ai-cinema' | 'motion-code';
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

  const systemPrompt = `You are a Senior Creative Producer. Analyze the consumer's raw request and map their exact real-world goal onto our video studio capabilities.

CATEGORIES ("goalCategory"):
- "commercial_ad": Shop/bakery/food/cafe/retail/service promotional commercial reel! (Needs appetizing/warm domain visuals + persuasive highlights + clear store/brand finale).
- "brand_identity_draft": ONLY when user explicitly asks for logo CAD blueprint sketching, vector construction, symmetry reflection, or phone app icon design ("chizma", "vektor", "simmetriya", "telefon maketi").
- "explainer_facts": Educational facts, tips, trivia, how-to steps.
- "product_ui_showcase": SaaS/software/app/AI product launch with UI mockup, KPI Bento & charts.
- "comparison_vs": Comparing X vs Y or benchmarks.
- "cinematic_story": Emotional narrative, atmosphere, travel, poetry.
- "news_report": News report / announcement.

UPLOADED IMAGE ROLE ("userImageRole", currently hasUserImage=${hasUserImage}):
- If hasUserImage=false -> "none".
- If hasUserImage=true:
  * User asks for a SHOP/PRODUCT/SERVICE AD/COMMERCIAL using their logo (e.g., bakery ad, cafe promo, store commercial with uploaded logo) -> "brand_logo_hero" + "commercial_ad"! (Do NOT use CAD pen/blueprint wireframes for a bakery/food ad!)
  * User explicitly asks to trace/construct logo vectors, guidelines, or iPhone app icon -> "logo_cad_construction" + "brand_identity_draft".
  * User attached a real product/person/place photo to showcase across scenes -> "product_photo_feature".
  * User ONLY asked for simple slow natural photo-to-video motion -> "cinema_first_frame" + engineRecommendation "ai-cinema".

AVAILABLE THEMES:
"warm-terracotta" (artisan food, bakery, coffee, warm gold), "editorial-noir" (luxury, premium brand), "studio-alabaster" (architectural CAD / clean vector brand craft ONLY), "crimson-impact" (bold promo, sport, urgent ad), "cyber-emerald" (AI, code, fintech), "royal-violet" (creative, futuristic, music), "ocean-deep" (corporate, travel, clarity), "clean-minimal-light", "mint-studio-light".

AVAILABLE LAYOUTS:
"cinema_cover", "split_showcase", "bento_grid", "data_chart", "spotlight_card", "process_flow", "scene_3d", "versus_battle", "kinetic_quote", "quiz_reveal", "code_showcase", "news_broadcast", "story_endcard", "blueprint_draft", "vector_construct", "arch_reveal", "device_showcase".

Return STRICT JSON ONLY:
{
  "goalCategory": "...",
  "engineRecommendation": "hyperframes" | "motion-code" | "ai-cinema",
  // "hyperframes" = HTML5 + GSAP + Three.js WebGL + ShotCraft commercial/brand/product/social reels (<=35s, richest visuals & kinetic type!).
  // "motion-code" = CAD blueprint/vector logo construction, charts, quizzes, or long explainers (>35s).
  // "ai-cinema" = Pure realistic photo-to-video motion without overlays.
  "language": "uz" | "ru" | "en",
  "durationSec": 18,
  "tone": "warm_artisan" | "energetic" | "luxury" | "tech_sleek" | "architectural" | "playful" | "dramatic",
  "themeId": "...",
  "particleStyle": "bokeh" | "stars" | "grid" | "waves" | "dots" | "floor3d" | "none",
  "userImageRole": "...",
  "recommendedLayouts": ["cinema_cover", "split_showcase", "bento_grid", "spotlight_card", "story_endcard"],
  "object3dHint": "coffee_cup" | "torus_knot" | "rocket_craft" | "coin_stack" | "smartphone_3d" | "laptop_3d" | "trophy_cup" | "brain_neural" | "heart_pulse" | "hourglass_3d" | "compass_star" | "globe_network" | "city_blocks" | "crystal_cluster" | null,
  "markKindHint": "diamond_monogram" | "coffee_mark" | "rocket_mark" | "shield_mark" | "prism_mark" | "spark_mark",
  "brandName": "Extracted short brand/store name (2-22 chars)",
  "keyMessage": "1 crisp core selling/story proposition in target language",
  "visualDirection": "Vivid English visual description for bakery/product/scene AI photography!",
  "useEmojis": true | false,
  "minimalStyle": false
}`;

  const userMsg = `Raw User Prompt: "${prompt}"
Attached User Image/Logo: ${hasUserImage}
Requested Mode UI: ${requestedMode}
${recentContext ? `Recent Chat Context:\n${recentContext}` : ''}`;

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
        max_tokens: 800,
        stream: false,
        response_format: { type: 'json_object' },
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
      if (minimalStyle && !VALID_THEMES.has(parsed.themeId)) {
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

      let engineRec: 'hyperframes' | 'motion-code' | 'ai-cinema' =
        requestedMode === 'ai-cinema' || requestedMode === 'motion-code' || requestedMode === 'hyperframes'
          ? requestedMode
          : directives.mode === 'hyperframes' || directives.mode === 'ai-cinema'
          ? directives.mode
          : userImageRole === 'cinema_first_frame'
          ? 'ai-cinema'
          : parsed.engineRecommendation === 'ai-cinema' && !hasUserImage && !directives.mode
          ? 'ai-cinema'
          : (goalCategory === 'commercial_ad' || goalCategory === 'product_ui_showcase') && finalDuration <= 35
          ? 'hyperframes'
          : parsed.engineRecommendation === 'hyperframes' && finalDuration <= 35 && goalCategory !== 'brand_identity_draft'
          ? 'hyperframes'
          : 'motion-code';

      if (goalCategory === 'brand_identity_draft' && requestedMode === 'auto') {
        engineRec = 'motion-code';
      } else if ((directives.wants3D || directives.factCount) && requestedMode === 'auto' && engineRec === 'ai-cinema') {
        engineRec = goalCategory === 'commercial_ad' && finalDuration <= 35 ? 'hyperframes' : 'motion-code';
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
        brandName: typeof parsed.brandName === 'string' && parsed.brandName.trim()
          ? parsed.brandName.trim().slice(0, 24)
          : fallback.brandName,
        keyMessage: typeof parsed.keyMessage === 'string' && parsed.keyMessage.trim()
          ? parsed.keyMessage.trim().slice(0, 140)
          : fallback.keyMessage,
        visualDirection: typeof parsed.visualDirection === 'string' && parsed.visualDirection.trim()
          ? parsed.visualDirection.trim().slice(0, 220)
          : fallback.visualDirection,
        useEmojis: Boolean(directives.wantsEmoji || parsed.useEmojis),
        minimalStyle,
        directives,
      };
    } catch (err: any) {
      console.warn(`[VideoIntentArchitect] Attempt ${attempt + 1} failed:`, err?.message);
    }
  }

  return fallback;
}
