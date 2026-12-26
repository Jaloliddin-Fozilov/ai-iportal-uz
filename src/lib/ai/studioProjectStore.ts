import fs from 'fs';
import path from 'path';
import { masterRouter } from '../core/router';
import { analyzeVideoIntentWithAI } from './videoIntentArchitect';
import { selectVideoSkillsContext } from './videoSkillsLoader';
import { writeVideoScreenplayWithAI } from './videoScreenwriter';
import { searchWebForData } from './webSearchService';
import { fetchAIPhotoDataUri, resolveUserImageDataUri } from './codedVideoService';
import { fetchIconifySvgDataUri, fetchRealMediaForBeat } from './realMediaFetcher';
import { crawlUrlsInPrompt, type CrawledSiteProfile } from './siteCrawlerService';
import { captureWebsiteShowcase } from './siteCaptureService';
import { generateSpeech } from './audioService';
import type { VideoAspectRatio } from './videoService';
import { canAccessStudioProject } from './studioAuth';
import {
  getDimensionsForAspect,
  STUDIO_THEME_PRESETS,
  type Studio3DKind,
  type StudioAssistantMessage,
  type StudioBeat,
  type StudioBeatArchetype,
  type StudioBgMusicPreset,
  type StudioCameraMove,
  type StudioImageRole,
  type StudioProject,
  type StudioTemplateId,
  type StudioTransition,
  type StudioVisualMode,
  type StudioVoiceStyle,
} from '../studio/types';
import {
  getStudioTemplate,
  isValidStudioTemplateId,
  STUDIO_TEMPLATES,
} from '../studio/templates';
import {
  buildStarterBeatsForTemplate,
  getStarterMetaForTemplate,
} from '../studio/templateStarters';

const globalForStudio = globalThis as unknown as {
  __iportalStudioProjects?: Map<string, StudioProject>;
  __iportalStudioLoaded?: boolean;
};

function getDataFilePath(): string {
  const fn = 'cwd' as const;
  return path.join(/*turbopackIgnore: true*/ process[fn](), 'data', 'studio-projects.json');
}

function getStoreMap(): Map<string, StudioProject> {
  if (!globalForStudio.__iportalStudioProjects) {
    globalForStudio.__iportalStudioProjects = new Map();
  }
  if (!globalForStudio.__iportalStudioLoaded) {
    globalForStudio.__iportalStudioLoaded = true;
    try {
      const fp = getDataFilePath();
      if (fs.existsSync(/*turbopackIgnore: true*/ fp)) {
        const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ fp, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([k, v]) => {
            if (v && typeof v === 'object') {
              globalForStudio.__iportalStudioProjects!.set(k, v as StudioProject);
            }
          });
        }
      }
    } catch {
      // ignore corrupt store startup
    }
  }
  return globalForStudio.__iportalStudioProjects;
}

function persistStore(): void {
  try {
    const map = getStoreMap();
    if (map.size > 140) {
      const sorted = Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      map.clear();
      sorted.slice(0, 140).forEach((p) => map.set(p.id, p));
    }
    const fp = getDataFilePath();
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(fp), { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ fp, JSON.stringify(Object.fromEntries(map)), 'utf-8');
  } catch (err) {
    console.warn('[StudioProjectStore] Persist error:', err);
  }
}

export function getStudioProjectForOwner(id: string, ownerId: string): StudioProject | undefined {
  const proj = getStoreMap().get(id);
  if (!proj) return undefined;
  return canAccessStudioProject(proj, ownerId) ? proj : undefined;
}

export function listStudioProjectsForOwner(ownerId: string): StudioProject[] {
  return Array.from(getStoreMap().values())
    .filter((p) => canAccessStudioProject(p, ownerId))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function updateStudioProjectForOwner(
  id: string,
  ownerId: string,
  patch: Partial<StudioProject>
): StudioProject | undefined {
  const map = getStoreMap();
  const existing = map.get(id);
  if (!existing || !canAccessStudioProject(existing, ownerId)) return undefined;
  const aspect = patch.aspectRatio || existing.aspectRatio;
  const dims = getDimensionsForAspect(aspect);
  const updated: StudioProject = {
    ...existing,
    ...patch,
    id: existing.id,
    ownerId: existing.ownerId,
    aspectRatio: aspect,
    width: patch.width || dims.width,
    height: patch.height || dims.height,
    updatedAt: Date.now(),
  };
  map.set(id, updated);
  persistStore();
  return updated;
}

export function deleteStudioProjectForOwner(id: string, ownerId: string): boolean {
  const map = getStoreMap();
  const existing = map.get(id);
  if (!existing || !canAccessStudioProject(existing, ownerId)) return false;
  map.delete(id);
  persistStore();
  return true;
}

export async function synthesizeStudioBeatSpeech(
  text: string,
  language: 'uz' | 'ru' | 'en',
  voiceGender: 'female' | 'male',
  voiceStyle: StudioVoiceStyle = 'reels'
): Promise<{ audioDataUrl: string; audioDurationSec: number } | null> {
  const clean = text.trim();
  if (!clean) return null;
  const voiceKey =
    language === 'ru'
      ? voiceGender === 'male'
        ? 'ru-male'
        : 'ru-female'
      : language === 'en'
      ? voiceGender === 'male'
        ? 'en-male'
        : 'en-female'
      : voiceGender === 'male'
      ? 'uz-male'
      : 'uz-female';

  try {
    const res = await generateSpeech({ text: clean, voice: voiceKey, style: voiceStyle });
    const approxSec =
      res.durationSec ||
      Number(Math.max(2.2, res.audioBuffer.length / 12000 + 0.35).toFixed(2));
    return {
      audioDataUrl: `data:${res.contentType};base64,${res.audioBuffer.toString('base64')}`,
      audioDurationSec: approxSec,
    };
  } catch (err) {
    console.warn('[StudioTTS] Beat speech failed:', err);
    return null;
  }
}

export type CohesiveVideoFormat = 'cinema-commercial' | 'saas-launch' | 'editorial-reels';

export function resolveCohesiveFormat(
  prompt: string,
  primarySite: CrawledSiteProfile | null
): CohesiveVideoFormat {
  const combined = `${prompt || ''} ${primarySite?.title || ''} ${primarySite?.description || ''}`;
  const isFoodTravelHistoryClothing =
    /\b(non|patir|patirchi|tandir|osh|oshxona|choyxona|taom|restoran|kafe|cafe|bakery|bread|pishiriq|ovqat|shirinlik|tort|samarqand|buxoro|xiva|sayohat|turizm|travel|tarix|yodgorlik|kiyim|moda|fashion|clothing|libos|mehmonxona|hotel)\b/i.test(
      combined
    );
  const isSaasOrTech =
    /\b(saas|app|ilova|dastur|software|code|kod|api|ai\b|sun['ʻ‘’]?iy|texnolog|tech|startup|crm|erp|dashboard|platforma|server|cloud|mobil\s*qurilma|dasturlash|cyber|kiber)\b/i.test(
      combined
    );

  if (isSaasOrTech && !isFoodTravelHistoryClothing) {
    return 'saas-launch';
  }

  const isEditorial =
    /\b(top\s*\d|reyting|fakt|statistika|taqqos|vs\b|nega|qanday|yangilik|xabar|maslahat|qoida|sirlar)\b/i.test(
      combined
    );
  const asksCommercial = /\breklama\b/i.test(combined);
  if (isEditorial && !asksCommercial) {
    return 'editorial-reels';
  }

  return 'cinema-commercial';
}

function hashPromptSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function resolveCohesiveTemplateForFormat(
  format: CohesiveVideoFormat,
  prompt: string,
  primarySite: CrawledSiteProfile | null
) {
  const combinedText = `${prompt || ''} ${primarySite?.url || ''} ${primarySite?.title || ''} ${primarySite?.description || ''}`.trim();

  const isLuxuryOrCinema = /\b(luxury|premium|hashamat|oltin|gold|art[\s-]*deco|cinema|kino)\b/i.test(
    combinedText
  );
  const isHistoryCultureFoodTravel =
    /\b(tarix|history|madaniyat|culture|ta['ʻ‘’]?lim|education|hujjatli|documentary|hikoya|story|sayohat|travel|ovqat|food|taom|non|patir|tandir|osh|restoran|kafe|bakery|bread|samarqand|buxoro|xiva|registon|meros|muzey|kitob|ilm|fan|yodgorlik|arxeolog|arxiv|qadimiy|moda|fashion|libos|mehmonxona)\b/i.test(
      combinedText
    );
  const isBusinessFintech =
    /\b(biznes|business|moliya|finance|fintech|savdo|sales|marketing|startup|growth|o['ʻ‘’]?sish|e-?commerce|do['ʻ‘’]?kon|daromad|investitsiya|bank|bozor|sotuv|foyda|kurs)\b/i.test(
      combinedText
    );
  const isTechOrAi =
    format === 'saas-launch' ||
    /\b(ai\b|sun['ʻ‘’]?iy|tech|texnolog|hardware|arxitektura|architecture|benchmark|llm|model|code|kod|api|saas|dev|app|ilova|dastur|software|server|cloud|gpu|ram|cli|github|terminal|how[\s-]+it[\s-]+works|qanday\s+ishlaydi)\b/i.test(
      combinedText
    );
  const isDeepTechOrHardware =
    /\b(model|llm|gpu|ram|hardware|arxitektura|architecture|benchmark|qanday\s+ishlaydi|how\s+it\s+works|server|klaster|moe|neural|transformer|tahlil)\b/i.test(
      combinedText
    );
  const isDarkUiLaunch =
    /\b(bepul|free|6-in-1|obuna|subscription|open[\s-]*source|github|cli|terminal|npm|npx|sayt|website|vosita|tool)\b/i.test(
      combinedText
    );

  if (isTechOrAi && !isHistoryCultureFoodTravel) {
    if (isBusinessFintech && !isDeepTechOrHardware && !isDarkUiLaunch) {
      return getStudioTemplate('emerald-fintech');
    }
    if (isDeepTechOrHardware && !isDarkUiLaunch) {
      return getStudioTemplate('editorial-polarity');
    }
    if (isDarkUiLaunch && !isDeepTechOrHardware) {
      return getStudioTemplate('viral-tech-dark');
    }
    return hashPromptSeed(combinedText.toLowerCase()) % 2 === 0
      ? getStudioTemplate('viral-tech-dark')
      : getStudioTemplate('editorial-polarity');
  }

  if (isBusinessFintech && !isHistoryCultureFoodTravel) {
    return getStudioTemplate('emerald-fintech');
  }

  if (
    isLuxuryOrCinema &&
    !/\b(tarix|hujjatli|ta['ʻ‘’]?lim|arxiv|kitob|ilm|fan)\b/i.test(combinedText)
  ) {
    return getStudioTemplate('opus-art-deco');
  }

  return getStudioTemplate('warm-minimal-paper');
}

function resolveBgMusicPresetForFormat(
  format: CohesiveVideoFormat,
  combinedText: string
): StudioBgMusicPreset {
  if (format === 'saas-launch') return 'corporate-tech';
  if (format === 'editorial-reels') return 'energetic-beat';
  if (
    /\b(tarix|yodgorlik|samarqand|buxoro|xiva|epic|buyuk|meros|registon|kino|film)\b/i.test(
      combinedText
    )
  ) {
    return 'epic-cinema';
  }
  if (
    /\b(non|patir|patirchi|tandir|osh|taom|restoran|kafe|bakery|bread|sayohat|travel|tabiat|nature|qahva|coffee|oilaviy|dasturxon|issiq|mehr)\b/i.test(
      combinedText
    )
  ) {
    return 'warm-acoustic';
  }
  return 'ambient-modern';
}

export async function createStudioProjectFromPrompt(params: {
  ownerId: string;
  prompt: string;
  aspectRatio?: VideoAspectRatio;
  durationSec?: number;
  withAudio?: boolean;
  templateId?: StudioTemplateId | 'auto';
  visualMode?: StudioVisualMode;
  imageUrl?: string;
  imageDataUrl?: string;
  extraImageDataUrls?: string[];
  imageRole?: StudioImageRole;
  fileTextContext?: string;
  webSearch?: boolean;
  messages?: unknown[];
  existingProjectId?: string;
  existingHistory?: StudioAssistantMessage[];
}): Promise<StudioProject> {
  const {
    ownerId,
    prompt,
    aspectRatio = '16:9',
    durationSec,
    withAudio = true,
    templateId,
    visualMode = 'hybrid',
    imageUrl,
    imageDataUrl,
    extraImageDataUrls = [],
    imageRole = 'auto',
    fileTextContext,
    webSearch = true,
    messages = [],
    existingProjectId,
    existingHistory,
  } = params;
  const resolvedVisualMode: StudioVisualMode = visualMode || 'hybrid';

  const uploadedDataUrl = await resolveUserImageDataUri(imageUrl, imageDataUrl);
  const resolvedExtraImages = (
    await Promise.all(
      extraImageDataUrls
        .slice(0, 5)
        .map((u) => resolveUserImageDataUri(undefined, u).catch(() => null))
    )
  ).filter((u): u is string => Boolean(u));

  const promptWithFile = fileTextContext
    ? `${prompt}\n\n[Attached File Reference]:\n${fileTextContext.slice(0, 2200)}`
    : prompt;

  const siteProfiles = await crawlUrlsInPrompt(prompt).catch(() => []);
  const primarySite = siteProfiles[0] || null;
  const siteContext =
    siteProfiles
      .map((s) => s.contextBlock)
      .join('\n\n')
      .slice(0, 1200) || undefined;

  const promptForIntent = [
    prompt,
    siteContext ? `\n\n${siteContext}` : '',
    fileTextContext ? `\n\n[Attached File Reference]:\n${fileTextContext.slice(0, 1800)}` : '',
  ].join('');

  const targetedSearchQuery = primarySite
    ? `${primarySite.domain} ${primarySite.title.slice(0, 45)}`.trim()
    : prompt;

  const [intent, webBundle] = await Promise.all([
    analyzeVideoIntentWithAI({
      prompt: promptForIntent,
      requestedAspectRatio: aspectRatio,
      requestedDuration: durationSec,
      requestedWithAudio: withAudio,
      requestedMode: 'motion-code',
      hasUserImage: Boolean(uploadedDataUrl),
      messages: Array.isArray(messages) ? messages : [],
    }),
    webSearch !== false ? searchWebForData(targetedSearchQuery).catch(() => null) : Promise.resolve(null),
  ]);

  // Determine whether attached image is genuinely a Brand Logo OR a scene/sample/reference image
  const treatAsBrandLogo = Boolean(
    uploadedDataUrl &&
      (imageRole === 'brand_logo' ||
        (imageRole === 'auto' &&
          (intent.userImageRole === 'brand_logo_hero' || intent.userImageRole === 'logo_cad_construction')))
  );
  const effectiveLogoDataUrl = treatAsBrandLogo
    ? uploadedDataUrl
    : !uploadedDataUrl && primarySite?.logoDataUrl
    ? primarySite.logoDataUrl
    : null;
  const hasBrandLogo = Boolean(effectiveLogoDataUrl);

  // Unless explicitly marked as brand_logo, ALWAYS include user-uploaded images as scene photos too!
  const userSceneImages: string[] = [
    ...(uploadedDataUrl && imageRole !== 'brand_logo' ? [uploadedDataUrl] : []),
    ...resolvedExtraImages,
  ];
  const treatAsScenePhoto = userSceneImages.length > 0;

  const resolvedAspect = intent.aspectRatio || aspectRatio;
  const dims = getDimensionsForAspect(resolvedAspect);
  const explicitDuration = durationSec || intent.directives.duration;
  const targetSec = explicitDuration ? Math.min(Math.max(explicitDuration, 10), 48) : 34;
  const skillsSummary = selectVideoSkillsContext(intent);
  const combinedFormatText = `${prompt} ${primarySite?.title || ''} ${primarySite?.description || ''}`.trim();
  const cohesiveFormat = resolveCohesiveFormat(prompt, primarySite);
  const resolvedTemplate = isValidStudioTemplateId(templateId)
    ? getStudioTemplate(templateId)
    : resolveCohesiveTemplateForFormat(cohesiveFormat, prompt, primarySite);
  const resolvedBgMusicPreset = resolveBgMusicPresetForFormat(cohesiveFormat, combinedFormatText);
  const activePalette = resolvedTemplate.palette || (STUDIO_THEME_PRESETS[intent.themeId] || STUDIO_THEME_PRESETS['ocean-deep']).palette;

  const [screenplay, siteCapture] = await Promise.all([
    writeVideoScreenplayWithAI({
      prompt: promptWithFile,
      intent,
      hasUserImage: hasBrandLogo,
      targetSec,
      width: dims.width,
      height: dims.height,
      palette: activePalette,
      siteContext,
      webContext: webBundle?.contextBlock,
    }),
    primarySite && cohesiveFormat === 'saas-launch'
      ? captureWebsiteShowcase(primarySite.url).catch(() => null)
      : Promise.resolve(null),
  ]);

  // Default Uzbek Reels to punchy male Gapiring voice unless screenplay explicitly asked otherwise
  const resolvedVoiceGender: 'male' | 'female' =
    screenplay.language === 'uz' ? 'male' : screenplay.voiceGender || 'male';
  const resolvedVoiceStyle: StudioVoiceStyle =
    resolvedTemplate.category === 'editorial' ? 'documentary' : resolvedTemplate.category === 'social' ? 'reels' : 'promo';

  // Distribute user-uploaded scene images across beats cleanly (prioritizing photo_story_card, then beat 1..N)
  const userImageSlotMap = new Map<number, string>();
  if (treatAsScenePhoto && screenplay.beats.length > 0) {
    const preferredOrder = [
      ...screenplay.beats.map((b, i) => ({ b, i })).filter((x) => x.b.archetype === 'photo_story_card').map((x) => x.i),
      ...screenplay.beats.map((_, i) => i).filter((i) => i > 0 && i < screenplay.beats.length - 1),
      0,
      screenplay.beats.length - 1,
    ];
    const uniqueSlots = Array.from(new Set(preferredOrder));
    userSceneImages.forEach((imgUri, k) => {
      const slot = uniqueSlots[k % uniqueSlots.length];
      if (!userImageSlotMap.has(slot)) {
        userImageSlotMap.set(slot, imgUri);
      }
    });
  }

  const beatsWithAssets: StudioBeat[] = await Promise.all(
    screenplay.beats.map(async (sb, idx): Promise<StudioBeat> => {
      let beatArchetype: StudioBeatArchetype = sb.archetype;
      const customImage: string | null = userImageSlotMap.get(idx) || null;
      const isLastBeat = idx === screenplay.beats.length - 1;
      const hasTerminalLines = Array.isArray(sb.terminalLines) && sb.terminalLines.length > 0;
      if (!isLastBeat && hasTerminalLines && (beatArchetype === 'brand_logo_outro' || beatArchetype !== 'terminal_typing')) {
        beatArchetype = 'terminal_typing';
      }
      const isOutro = isLastBeat || beatArchetype === 'brand_logo_outro';

      let photoDataUrl: string | null = null;
      let videoUrl: string | null = null;
      let iconDataUrl: string | null = null;
      let mediaSource: string | undefined;
      let siteUrl: string | undefined;
      let siteScreenshotDataUrl: string | null | undefined;
      let siteMobileScreenshotDataUrl: string | null | undefined;

      const englishMediaQuery = (
        sb.mediaQuery ||
        sb.photoPrompt ||
        intent.visualDirection ||
        sb.headline
      ).trim();
      const fallbackPhotoPrompt =
        sb.photoPrompt || `${intent.visualDirection}, ${sb.headline}, cinematic photography`;

      const visualPromise = (async () => {
        if (customImage) {
          beatArchetype = 'photo_story_card';
          photoDataUrl = customImage;
          mediaSource = 'user-upload';
          return;
        }

        if (isOutro) {
          beatArchetype = beatArchetype === 'social_cta_card' ? 'social_cta_card' : 'brand_logo_outro';
          return;
        }

        const hasSiteCapture = Boolean(
          siteCapture && (siteCapture.desktopFullDataUrl || siteCapture.mobileFullDataUrl)
        );

        if (
          hasSiteCapture &&
          siteCapture &&
          (beatArchetype === 'website_showcase' ||
            (cohesiveFormat === 'saas-launch' && idx === 1 && beatArchetype === 'photo_story_card'))
        ) {
          beatArchetype = 'website_showcase';
          siteUrl = siteCapture.url;
          siteScreenshotDataUrl =
            idx <= 1 ? siteCapture.desktopHeroDataUrl : siteCapture.desktopFullDataUrl;
          siteMobileScreenshotDataUrl = siteCapture.mobileFullDataUrl;
          mediaSource = 'site-capture';
          return;
        }

        if (beatArchetype === 'website_showcase') {
          beatArchetype = 'photo_story_card';
        }

        const isMediaBackdropArchetype =
          beatArchetype === 'photo_story_card' ||
          beatArchetype === 'hero_3d_title' ||
          beatArchetype === 'kinetic_quote';

        if (isMediaBackdropArchetype) {
          if (idx <= 1 && primarySite?.heroImageDataUrl && beatArchetype === 'photo_story_card') {
            photoDataUrl = primarySite.heroImageDataUrl;
            mediaSource = 'website-og';
            return;
          }

          const mediaRes = await fetchRealMediaForBeat({
            query: englishMediaQuery,
            fallbackPrompt: fallbackPhotoPrompt,
            width: dims.width,
            height: dims.height,
            seed: 4100 + idx * 91,
            preferRealPhoto: true,
          }).catch(() => null);

          if (mediaRes) {
            if (mediaRes.source !== 'none') mediaSource = mediaRes.source;
            if (mediaRes.videoUrl && beatArchetype === 'photo_story_card') {
              beatArchetype = 'video_clip';
              videoUrl = mediaRes.videoUrl;
              if (mediaRes.imageDataUrl) photoDataUrl = mediaRes.imageDataUrl;
              return;
            }
            if (mediaRes.imageDataUrl) {
              photoDataUrl = mediaRes.imageDataUrl;
              return;
            }
          }
          return;
        }

        // Interactive & Viral Motion UI archetypes keep their exact screenplay layout + optional designer Iconify SVG
        iconDataUrl = await fetchIconifySvgDataUri(
          englishMediaQuery,
          activePalette.accent
        ).catch(() => null);
      })();

      const [, ttsRes] = await Promise.all([
        visualPromise,
        withAudio
          ? synthesizeStudioBeatSpeech(sb.narration, screenplay.language, resolvedVoiceGender, resolvedVoiceStyle)
          : Promise.resolve(null),
      ]);

      return {
        id: sb.id || `beat-${idx}`,
        role: !isLastBeat && beatArchetype === 'terminal_typing' && sb.role === 'endcard' ? 'payoff' : sb.role,
        archetype: beatArchetype,
        cameraMove: sb.cameraMove || 'push-in',
        durationSec: ttsRes ? Math.max(sb.durationSec, ttsRes.audioDurationSec) : sb.durationSec,
        transition: sb.transition,
        kicker: sb.kicker,
        headline: sb.headline,
        subline: sb.subline,
        narration: sb.narration,
        mediaQuery: sb.mediaQuery,
        photoPrompt: sb.photoPrompt,
        imageDataUrl: photoDataUrl,
        videoUrl,
        ...(iconDataUrl ? { iconDataUrl } : {}),
        ...(mediaSource ? { mediaSource } : {}),
        ...(siteUrl ? { siteUrl } : {}),
        ...(siteScreenshotDataUrl !== undefined ? { siteScreenshotDataUrl } : {}),
        ...(siteMobileScreenshotDataUrl !== undefined ? { siteMobileScreenshotDataUrl } : {}),
        showUserLogo: isOutro ? hasBrandLogo : hasBrandLogo ? sb.showUserLogo : false,
        stops: sb.stops,
        metrics: sb.metrics,
        steps: sb.steps,
        countdown: sb.countdown,
        comparison: sb.comparison,
        quoteHighlight: sb.quoteHighlight,
        ...(sb.headlineAccent ? { headlineAccent: sb.headlineAccent } : {}),
        ...(sb.polarity ? { polarity: sb.polarity } : {}),
        ...(sb.highlightWord ? { highlightWord: sb.highlightWord } : {}),
        ...(sb.terminalLines ? { terminalLines: sb.terminalLines } : {}),
        ...(sb.ctaKeyword ? { ctaKeyword: sb.ctaKeyword } : {}),
        ...(sb.ctaUrl ? { ctaUrl: sb.ctaUrl } : {}),
        ...(sb.footnote ? { footnote: sb.footnote } : {}),
        ...(sb.bentoCards ? { bentoCards: sb.bentoCards } : {}),
        ...(sb.matrixConfig ? { matrixConfig: sb.matrixConfig } : {}),
        audioDataUrl: ttsRes?.audioDataUrl || null,
        audioDurationSec: ttsRes?.audioDurationSec,
      };
    })
  );

  const now = Date.now();
  const projectId = existingProjectId || `stu-${now}-${Math.random().toString(16).slice(2, 8)}`;
  const existing = existingProjectId ? getStoreMap().get(existingProjectId) : undefined;
  const baseHistory = existingHistory || existing?.assistantHistory || [];
  const initialAssistantHistory: StudioAssistantMessage[] =
    baseHistory.length === 0 && primarySite
      ? [
          {
            id: `msg-${now}-init`,
            role: 'assistant',
            content: `🌐 ${primarySite.domain} sayti o‘rganildi ("${primarySite.title.slice(0, 60)}").${
              siteCapture ? ' 📸 Jonli desktop va mobil skrinshotlar olindi.' : ''
            }`,
            createdAt: now,
          },
        ]
      : baseHistory;

  const project: StudioProject = {
    id: projectId,
    ownerId,
    title: screenplay.title,
    prompt,
    aspectRatio: resolvedAspect,
    width: dims.width,
    height: dims.height,
    language: screenplay.language,
    voiceGender: resolvedVoiceGender,
    voiceStyle: existing?.voiceStyle || resolvedVoiceStyle,
    templateId: resolvedTemplate.id,
    visualMode: resolvedVisualMode,
    hero3dKind: resolvedTemplate.hero3dKind,
    cinematicLook: resolvedTemplate.cinematicLook,
    themeId: resolvedTemplate.themeId,
    palette: resolvedTemplate.palette,
    userLogoDataUrl: effectiveLogoDataUrl,
    bgMusicPreset: existing?.bgMusicPreset || resolvedBgMusicPreset,
    bgMusicVolume: existing?.bgMusicVolume ?? 0.16,
    captionsEnabled: existing?.captionsEnabled ?? true,
    captionStyle: existing?.captionStyle || resolvedTemplate.captionStyle || 'viral-karaoke',
    watermarkText: existing?.watermarkText ?? 'ai.iportal.uz',
    appliedSkills: skillsSummary.appliedSkills,
    narrativeSummary: screenplay.narrativeSummary,
    beats: beatsWithAssets,
    assistantHistory: initialAssistantHistory,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  getStoreMap().set(projectId, project);
  persistStore();
  return project;
}

function parseAssistantJson(raw: string): Record<string, unknown> | null {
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
 * Right-Side AI Video Assistant Copilot:
 * Interprets natural user instructions (create fresh video, rewrite script/copy, modify specific beats,
 * swap 3D/themes, attach pasted/uploaded photos or text scripts) and updates the live StudioProject.
 */
export async function assistStudioProjectWithAI(params: {
  projectId: string;
  ownerId: string;
  message: string;
  selectedBeatIdx?: number;
  attachmentKind?: 'image' | 'video' | 'text';
  attachmentName?: string;
  attachmentDataUrl?: string;
  attachmentRole?: StudioImageRole;
  attachmentText?: string;
  useWebSearch?: boolean;
}): Promise<{ reply: string; project: StudioProject; action: 'regenerate' | 'edit' }> {
  const {
    projectId,
    ownerId,
    message,
    selectedBeatIdx = 0,
    attachmentKind,
    attachmentName,
    attachmentDataUrl,
    attachmentRole = 'auto',
    attachmentText,
    useWebSearch,
  } = params;

  const project = getStudioProjectForOwner(projectId, ownerId);
  if (!project) {
    throw new Error('Loyiha topilmadi yoki ruxsat yo‘q.');
  }

  const userHistoryItem: StudioAssistantMessage = {
    id: `msg-${Date.now()}-u`,
    role: 'user',
    content: message.trim() || (attachmentName ? `Fayl yuklandi: ${attachmentName}` : 'Videoni yaxshila'),
    attachmentName,
    attachmentPreviewUrl: attachmentKind === 'image' ? attachmentDataUrl : undefined,
    createdAt: Date.now(),
  };

  const compactBeats = project.beats.map((b, i) => ({
    index: i,
    archetype: b.archetype,
    durationSec: b.durationSec,
    kicker: b.kicker,
    headline: b.headline,
    subline: b.subline,
    narration: b.narration,
  }));

  const systemPrompt = `You are the iportal-ai Pro Video Director Copilot inside the Video Studio editor.
The user is chatting with you in the right-hand Assistant panel to either:
1. "action": "regenerate" — Build a BRAND-NEW full video screenplay on a new prompt/topic or uploaded file (e.g., "endi ... haqida video qil", "shu rasmdan yangi reklama videosi yasab ber", "boshidan yoz").
2. "action": "edit" — Improve, rewrite, add, reorder, or customize beats in the CURRENT project (e.g., "matnlarni kuchliroq qil", "2-sahnaga shu rasmni qo'y", "3D prizma qil", "oxiriga xulosa qo'sh", "rangni issiq terrakota qil").

Current project:
- Title: "${project.title}" | Aspect: ${project.aspectRatio} | Template: ${project.templateId || 'cinema-3d'} | Theme: ${project.themeId} | Hero3D: ${project.hero3dKind}
- Available Templates: ${STUDIO_TEMPLATES.map((t) => `${t.id} (${t.name})`).join(', ')}
- Valid Beat Archetypes: hero_3d_title, photo_story_card, video_clip, website_showcase, pain_cards_fan, bento_stack_grid, strikethrough_compare, terminal_typing, matrix_nodes, social_cta_card, bento_metrics, timeline_steps, isometric_stack, map_route_flow, comparison_split, countdown_hook, kinetic_quote, brand_logo_outro
- Beats (${project.beats.length}): ${JSON.stringify(compactBeats)}
- Active selected beat index: ${selectedBeatIdx}
- Has user attachment now: ${attachmentKind ? `${attachmentKind} (${attachmentName || 'file'}, role preference: ${attachmentRole})` : 'none'}

Return STRICT JSON ONLY:
{
  "action": "regenerate" | "edit",
  "reply": "Short helpful confirmation in user's language (1-2 sentences)",
  "regeneratePrompt": "If action=regenerate, clean full video prompt to build from scratch",
  "projectPatch": {
    "title": "optional updated title",
    "templateId": "optional template id from Available Templates above (switches full visual design system!)",
    "themeId": "optional ocean-deep|warm-terracotta|cyber-emerald|royal-violet|editorial-noir|crimson-impact|studio-alabaster",
    "hero3dKind": "optional globe|prism|crystal|rings|torus_knot|none",
    "bgMusicPreset": "optional none|ambient-modern|epic-cinema|energetic-beat|warm-acoustic"
  },
  "beatPatches": [
    {
      "index": 0,
      "archetype": "optional valid archetype from Valid Beat Archetypes above",
      "polarity": "optional dark|light",
      "kicker": "optional",
      "headline": "optional",
      "headlineAccent": "optional colored 2nd headline line",
      "subline": "optional",
      "highlightWord": "optional caption highlight word",
      "ctaKeyword": "optional CTA keyword",
      "ctaUrl": "optional CTA URL",
      "narration": "optional complete spoken sentence (regenerates TTS automatically)",
      "durationSec": 4.0,
      "attachUploadedImageHere": false,
      "generatePhotoPrompt": "optional English AI photo prompt if beat needs a fresh image"
    }
  ],
  "addBeats": [
    {
      "insertAfterIndex": 0,
      "archetype": "photo_story_card",
      "polarity": "dark",
      "kicker": "...",
      "headline": "...",
      "headlineAccent": "optional",
      "subline": "...",
      "narration": "...",
      "durationSec": 4.0,
      "attachUploadedImageHere": false,
      "generatePhotoPrompt": "optional"
    }
  ]
}`;

  const shouldSearchWeb =
    useWebSearch === true ||
    (useWebSearch !== false &&
      /\b(qidir|izla|internet|web|fakt|statistika|ma['ʻ‘’]?lumot|narx|yangilik|real|search|data|raqam)\b/i.test(message));
  const [assistSiteProfiles, assistWebBundle] = await Promise.all([
    crawlUrlsInPrompt(message).catch(() => []),
    shouldSearchWeb ? searchWebForData(message).catch(() => null) : Promise.resolve(null),
  ]);
  const assistSiteContext =
    assistSiteProfiles
      .map((s) => s.contextBlock)
      .join('\n\n')
      .slice(0, 1200) || '';

  const res = await masterRouter.executeChat({
    model: 'iportal-ai',
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `${message}${attachmentText ? `\n\n[Attached File Text]:\n${attachmentText.slice(0, 1500)}` : ''}${
          assistSiteContext
            ? `\n\n[CRAWLED WEBSITE DATA — use these real facts from the URL]:\n${assistSiteContext}`
            : ''
        }${
          assistWebBundle?.contextBlock
            ? `\n\n[REAL-TIME WEB SEARCH DATA — use these real facts and numbers]:\n${assistWebBundle.contextBlock}`
            : ''
        }`,
      },
    ],
    temperature: 0.25,
    max_tokens: 2200,
    stream: false,
    reasoning_effort: 'low',
  });

  const raw = res?.response?.choices?.[0]?.message?.content?.trim() || '';
  const decision = parseAssistantJson(raw) || {
    action: 'edit',
    reply: 'Mavjud ssenariy matnlari yangilandi.',
  };

  if (decision.action === 'regenerate') {
    const newPrompt =
      (typeof decision.regeneratePrompt === 'string' && decision.regeneratePrompt.trim()) ||
      message.trim() ||
      project.prompt;
    const regenerated = await createStudioProjectFromPrompt({
      ownerId,
      prompt: newPrompt,
      aspectRatio: project.aspectRatio,
      visualMode: project.visualMode,
      withAudio: true,
      imageDataUrl: attachmentKind === 'image' ? attachmentDataUrl : undefined,
      imageRole: attachmentRole,
      fileTextContext: attachmentText,
      webSearch: useWebSearch !== false,
      existingProjectId: project.id,
      existingHistory: [...(project.assistantHistory || []), userHistoryItem],
    });

    const assistantMsg: StudioAssistantMessage = {
      id: `msg-${Date.now()}-a`,
      role: 'assistant',
      content:
        (typeof decision.reply === 'string' && decision.reply.trim()) ||
        `"${regenerated.title}" uchun yangi ssenariy, 3D sahna va diktor ovozlari tayyorlandi (${regenerated.beats.length} sahna).`,
      createdAt: Date.now(),
    };

    const finalProj =
      updateStudioProjectForOwner(project.id, ownerId, {
        assistantHistory: [...(regenerated.assistantHistory || []), assistantMsg].slice(-30),
      }) || regenerated;

    return { reply: assistantMsg.content, project: finalProj, action: 'regenerate' };
  }

  // Edit mode: apply patches cleanly to current beats + regenerate TTS for changed narrations
  let nextBeats = [...project.beats];
  const projPatch = (decision.projectPatch || {}) as Record<string, unknown>;
  const nextTitle = typeof projPatch.title === 'string' && projPatch.title.trim() ? projPatch.title.trim() : project.title;
  const switchedTpl =
    typeof projPatch.templateId === 'string' && isValidStudioTemplateId(projPatch.templateId)
      ? getStudioTemplate(projPatch.templateId)
      : null;
  const nextTemplateId = switchedTpl ? switchedTpl.id : project.templateId || 'cinema-3d';
  const nextThemeId =
    typeof projPatch.themeId === 'string' && STUDIO_THEME_PRESETS[projPatch.themeId]
      ? projPatch.themeId
      : switchedTpl
      ? switchedTpl.themeId
      : project.themeId;
  const nextPalette =
    typeof projPatch.themeId === 'string' && STUDIO_THEME_PRESETS[projPatch.themeId]
      ? STUDIO_THEME_PRESETS[projPatch.themeId].palette
      : switchedTpl
      ? switchedTpl.palette
      : project.palette;
  const nextHero3d =
    typeof projPatch.hero3dKind === 'string'
      ? (projPatch.hero3dKind as Studio3DKind)
      : switchedTpl
      ? switchedTpl.hero3dKind
      : project.hero3dKind;
  const nextCaptionStyle = switchedTpl ? switchedTpl.captionStyle : project.captionStyle;
  let nextLogo = project.userLogoDataUrl;

  if (attachmentKind === 'image' && attachmentDataUrl && attachmentRole === 'brand_logo') {
    nextLogo = attachmentDataUrl;
  }

  const patches = Array.isArray(decision.beatPatches) ? (decision.beatPatches as Array<Record<string, unknown>>) : [];
  let attachedImageUsed = false;

  nextBeats = await Promise.all(
    nextBeats.map(async (orig, idx) => {
      const p = patches.find((item) => Number(item?.index) === idx);
      if (!p) return orig;

      const nextNarration =
        typeof p.narration === 'string' && p.narration.trim() ? p.narration.trim() : orig.narration;
      const narrationChanged = nextNarration !== orig.narration;

      let nextImage = orig.imageDataUrl;
      let nextArch = (typeof p.archetype === 'string' ? p.archetype : orig.archetype) as StudioBeatArchetype;
      if (p.attachUploadedImageHere && attachmentKind === 'image' && attachmentDataUrl) {
        attachedImageUsed = true;
        nextImage = attachmentDataUrl;
        nextArch = 'photo_story_card';
      } else if (typeof p.generatePhotoPrompt === 'string' && p.generatePhotoPrompt.trim()) {
        const fetched = await fetchAIPhotoDataUri(p.generatePhotoPrompt.trim(), project.width, project.height, Date.now() + idx).catch(() => null);
        if (fetched) {
          nextImage = fetched;
          nextArch = 'photo_story_card';
        }
      }

      const ttsRes = narrationChanged
        ? await synthesizeStudioBeatSpeech(nextNarration, project.language, project.voiceGender, project.voiceStyle || 'reels')
        : null;

      return {
        ...orig,
        archetype: nextArch,
        kicker: typeof p.kicker === 'string' && p.kicker.trim() ? p.kicker.trim() : orig.kicker,
        headline: typeof p.headline === 'string' && p.headline.trim() ? p.headline.trim() : orig.headline,
        headlineAccent:
          typeof p.headlineAccent === 'string' && p.headlineAccent.trim()
            ? p.headlineAccent.trim()
            : orig.headlineAccent,
        subline: typeof p.subline === 'string' && p.subline.trim() ? p.subline.trim() : orig.subline,
        polarity: p.polarity === 'dark' || p.polarity === 'light' ? p.polarity : orig.polarity,
        highlightWord:
          typeof p.highlightWord === 'string' && p.highlightWord.trim()
            ? p.highlightWord.trim()
            : orig.highlightWord,
        ctaKeyword:
          typeof p.ctaKeyword === 'string' && p.ctaKeyword.trim()
            ? p.ctaKeyword.trim()
            : orig.ctaKeyword,
        ctaUrl:
          typeof p.ctaUrl === 'string' && p.ctaUrl.trim() ? p.ctaUrl.trim() : orig.ctaUrl,
        narration: nextNarration,
        imageDataUrl: nextImage,
        audioDataUrl: ttsRes ? ttsRes.audioDataUrl : orig.audioDataUrl,
        audioDurationSec: ttsRes ? ttsRes.audioDurationSec : orig.audioDurationSec,
        durationSec:
          typeof p.durationSec === 'number'
            ? Math.max(2, Math.min(12, p.durationSec))
            : ttsRes
            ? Math.max(orig.durationSec, ttsRes.audioDurationSec)
            : orig.durationSec,
      };
    })
  );

  // Add new beats requested by Copilot
  const additions = Array.isArray(decision.addBeats) ? (decision.addBeats as Array<Record<string, unknown>>) : [];
  for (const add of additions.slice(0, 3)) {
    const narration = typeof add.narration === 'string' ? add.narration.trim() : '';
    const ttsRes = narration
      ? await synthesizeStudioBeatSpeech(narration, project.language, project.voiceGender, project.voiceStyle || 'reels')
      : null;

    let img: string | null = null;
    if (add.attachUploadedImageHere && attachmentKind === 'image' && attachmentDataUrl) {
      attachedImageUsed = true;
      img = attachmentDataUrl;
    } else if (typeof add.generatePhotoPrompt === 'string' && add.generatePhotoPrompt.trim()) {
      img = await fetchAIPhotoDataUri(add.generatePhotoPrompt.trim(), project.width, project.height, Date.now()).catch(() => null);
    }

    const newBeat: StudioBeat = {
      id: `beat-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 5)}`,
      role: 'reveal',
      archetype: (img ? 'photo_story_card' : (typeof add.archetype === 'string' ? add.archetype : 'kinetic_quote')) as StudioBeatArchetype,
      transition: 'whip' as StudioTransition,
      cameraMove: 'orbit-right' as StudioCameraMove,
      durationSec: Math.max(typeof add.durationSec === 'number' ? add.durationSec : 3.8, ttsRes?.audioDurationSec || 3.5),
      kicker: typeof add.kicker === 'string' && add.kicker.trim() ? add.kicker.trim() : 'YANGI QISM',
      headline: typeof add.headline === 'string' && add.headline.trim() ? add.headline.trim() : 'Muhim tafsilot',
      ...(typeof add.headlineAccent === 'string' && add.headlineAccent.trim()
        ? { headlineAccent: add.headlineAccent.trim() }
        : {}),
      subline: typeof add.subline === 'string' ? add.subline.trim() : '',
      ...(add.polarity === 'dark' || add.polarity === 'light' ? { polarity: add.polarity } : {}),
      narration,
      imageDataUrl: img,
      audioDataUrl: ttsRes?.audioDataUrl || null,
      audioDurationSec: ttsRes?.audioDurationSec,
    };
    const afterIdx = typeof add.insertAfterIndex === 'number' ? add.insertAfterIndex : nextBeats.length - 1;
    nextBeats.splice(Math.min(nextBeats.length, Math.max(0, afterIdx + 1)), 0, newBeat);
  }

  // If user attached a non-logo image directly to assistant without patch mentioning it, attach cleanly to selectedBeatIdx!
  if (attachmentKind === 'image' && attachmentDataUrl && attachmentRole !== 'brand_logo' && !attachedImageUsed) {
    const idx = Math.min(Math.max(0, selectedBeatIdx), nextBeats.length - 1);
    nextBeats[idx] = {
      ...nextBeats[idx],
      archetype: 'photo_story_card',
      imageDataUrl: attachmentDataUrl,
    };
  }

  const assistantReply =
    (typeof decision.reply === 'string' && decision.reply.trim()) ||
    'O‘zgarishlar ssenariy va sahnalarga qo‘llandi.';

  const assistantMsg: StudioAssistantMessage = {
    id: `msg-${Date.now()}-a`,
    role: 'assistant',
    content: assistantReply,
    createdAt: Date.now(),
  };

  const updated = updateStudioProjectForOwner(project.id, ownerId, {
    title: nextTitle,
    templateId: nextTemplateId,
    themeId: nextThemeId,
    palette: nextPalette,
    hero3dKind: nextHero3d,
    captionStyle: nextCaptionStyle,
    userLogoDataUrl: nextLogo,
    beats: nextBeats,
    assistantHistory: [...(project.assistantHistory || []), userHistoryItem, assistantMsg].slice(-30),
  });

  if (!updated) {
    throw new Error('Loyihani yangilab bo‘lmadi.');
  }

  return { reply: assistantReply, project: updated, action: 'edit' };
}

export function createBlankStudioProject(params: {
  ownerId: string;
  aspectRatio?: VideoAspectRatio;
  title?: string;
  templateId?: StudioTemplateId;
}): StudioProject {
  const aspect = params.aspectRatio || '16:9';
  const dims = getDimensionsForAspect(aspect);
  const tpl = getStudioTemplate(params.templateId || 'cinema-3d');
  const now = Date.now();
  const projectId = `stu-${now}-${Math.random().toString(16).slice(2, 8)}`;
  const meta = getStarterMetaForTemplate(tpl);
  const starterBeats = buildStarterBeatsForTemplate(tpl, now);

  const project: StudioProject = {
    id: projectId,
    ownerId: params.ownerId,
    title: params.title?.trim() || meta.title,
    prompt: 'Custom timeline project',
    aspectRatio: aspect,
    width: dims.width,
    height: dims.height,
    language: 'uz',
    voiceGender: 'male',
    voiceStyle: tpl.category === 'editorial' ? 'documentary' : tpl.category === 'social' ? 'reels' : 'promo',
    templateId: tpl.id,
    hero3dKind: tpl.hero3dKind,
    cinematicLook: tpl.cinematicLook,
    themeId: tpl.themeId,
    palette: tpl.palette,
    userLogoDataUrl: null,
    bgMusicPreset: tpl.bgMusicPreset,
    bgMusicVolume: 0.16,
    captionsEnabled: true,
    captionStyle: tpl.captionStyle,
    watermarkText: 'ai.iportal.uz',
    appliedSkills: [tpl.id, 'hyperframes', 'kinetic-typography'],
    narrativeSummary: meta.summary,
    beats: starterBeats,
    assistantHistory: [],
    createdAt: now,
    updatedAt: now,
  };

  getStoreMap().set(projectId, project);
  persistStore();
  return project;
}
