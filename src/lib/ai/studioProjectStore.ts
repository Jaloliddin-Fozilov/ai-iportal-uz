import fs from 'fs';
import path from 'path';
import { analyzeVideoIntentWithAI } from './videoIntentArchitect';
import { selectVideoSkillsContext } from './videoSkillsLoader';
import { writeVideoScreenplayWithAI } from './videoScreenwriter';
import { fetchAIPhotoDataUri, resolveUserImageDataUri } from './codedVideoService';
import { generateSpeech } from './audioService';
import type { VideoAspectRatio } from './videoService';
import {
  getDimensionsForAspect,
  STUDIO_THEME_PRESETS,
  type StudioBeat,
  type StudioProject,
} from '../studio/types';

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
    // Prune oldest beyond 90 projects to keep disk file compact
    if (map.size > 90) {
      const sorted = Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      map.clear();
      sorted.slice(0, 90).forEach((p) => map.set(p.id, p));
    }
    const fp = getDataFilePath();
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(fp), { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ fp, JSON.stringify(Object.fromEntries(map)), 'utf-8');
  } catch (err) {
    console.warn('[StudioProjectStore] Persist error:', err);
  }
}

export function getStudioProject(id: string): StudioProject | undefined {
  return getStoreMap().get(id);
}

export function listStudioProjects(): StudioProject[] {
  return Array.from(getStoreMap().values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function updateStudioProject(id: string, patch: Partial<StudioProject>): StudioProject | undefined {
  const map = getStoreMap();
  const existing = map.get(id);
  if (!existing) return undefined;
  const aspect = patch.aspectRatio || existing.aspectRatio;
  const dims = getDimensionsForAspect(aspect);
  const updated: StudioProject = {
    ...existing,
    ...patch,
    id: existing.id,
    aspectRatio: aspect,
    width: patch.width || dims.width,
    height: patch.height || dims.height,
    updatedAt: Date.now(),
  };
  map.set(id, updated);
  persistStore();
  return updated;
}

export async function synthesizeStudioBeatSpeech(
  text: string,
  language: 'uz' | 'ru' | 'en',
  voiceGender: 'female' | 'male'
): Promise<{ audioDataUrl: string; audioDurationSec: number } | null> {
  const clean = text.trim();
  if (!clean) return null;
  const voiceKey =
    language === 'ru'
      ? 'ru-female'
      : language === 'en'
      ? 'en-female'
      : voiceGender === 'male'
      ? 'uz-male'
      : 'uz-female';

  try {
    const res = await generateSpeech({ text: clean, voice: voiceKey });
    // msedge-tts uses AUDIO_24KHZ_48KBITRATE_MONO_MP3 (~6000 bytes/sec)
    const approxSec = Number(Math.max(2.6, res.audioBuffer.length / 6000 + 0.45).toFixed(2));
    return {
      audioDataUrl: `data:audio/mpeg;base64,${res.audioBuffer.toString('base64')}`,
      audioDurationSec: approxSec,
    };
  } catch (err) {
    console.warn('[StudioTTS] Beat speech failed:', err);
    return null;
  }
}

export async function createStudioProjectFromPrompt(params: {
  prompt: string;
  aspectRatio?: VideoAspectRatio;
  durationSec?: number;
  withAudio?: boolean;
  imageUrl?: string;
  imageDataUrl?: string;
  messages?: unknown[];
}): Promise<StudioProject> {
  const {
    prompt,
    aspectRatio = '16:9',
    durationSec,
    withAudio = true,
    imageUrl,
    imageDataUrl,
    messages = [],
  } = params;

  const userLogoDataUrl = await resolveUserImageDataUri(imageUrl, imageDataUrl);
  const intent = await analyzeVideoIntentWithAI({
    prompt,
    requestedAspectRatio: aspectRatio,
    requestedDuration: durationSec,
    requestedWithAudio: withAudio,
    requestedMode: 'motion-code',
    hasUserImage: Boolean(userLogoDataUrl),
    messages: Array.isArray(messages) ? messages : [],
  });

  const resolvedAspect = intent.aspectRatio || aspectRatio;
  const dims = getDimensionsForAspect(resolvedAspect);
  const targetSec = Math.min(Math.max(durationSec || intent.durationSec || 16, 10), 45);
  const skillsSummary = selectVideoSkillsContext(intent);

  const themePreset = STUDIO_THEME_PRESETS[intent.themeId] || STUDIO_THEME_PRESETS['ocean-deep'];

  const screenplay = await writeVideoScreenplayWithAI({
    prompt,
    intent,
    hasUserImage: Boolean(userLogoDataUrl),
    targetSec,
    width: dims.width,
    height: dims.height,
    palette: themePreset.palette,
  });

  // Fetch initial AI photos + per-beat TTS voiceovers in parallel (~1-2s total!)
  const beatsWithAssets: StudioBeat[] = await Promise.all(
    screenplay.beats.map(async (sb, idx): Promise<StudioBeat> => {
      const [photoDataUrl, ttsRes] = await Promise.all([
        sb.photoPrompt
          ? fetchAIPhotoDataUri(sb.photoPrompt, dims.width, dims.height, 4100 + idx * 91).catch(() => null)
          : Promise.resolve(null),
        withAudio
          ? synthesizeStudioBeatSpeech(sb.narration, screenplay.language, screenplay.voiceGender)
          : Promise.resolve(null),
      ]);

      return {
        id: sb.id || `beat-${idx}`,
        role: sb.role,
        archetype: sb.archetype,
        cameraMove: sb.cameraMove || 'push-in',
        durationSec: ttsRes ? Math.max(sb.durationSec, ttsRes.audioDurationSec) : sb.durationSec,
        transition: sb.transition,
        kicker: sb.kicker,
        headline: sb.headline,
        subline: sb.subline,
        narration: sb.narration,
        photoPrompt: sb.photoPrompt,
        imageDataUrl: photoDataUrl,
        videoUrl: null,
        showUserLogo: sb.showUserLogo,
        stops: sb.stops,
        metrics: sb.metrics,
        steps: sb.steps,
        countdown: sb.countdown,
        comparison: sb.comparison,
        quoteHighlight: sb.quoteHighlight,
        audioDataUrl: ttsRes?.audioDataUrl || null,
        audioDurationSec: ttsRes?.audioDurationSec,
      };
    })
  );

  const now = Date.now();
  const projectId = `stu-${now}-${Math.random().toString(16).slice(2, 8)}`;
  const project: StudioProject = {
    id: projectId,
    title: screenplay.title,
    prompt,
    aspectRatio: resolvedAspect,
    width: dims.width,
    height: dims.height,
    language: screenplay.language,
    voiceGender: screenplay.voiceGender,
    hero3dKind: screenplay.hero3dKind === 'none' ? 'rings' : screenplay.hero3dKind,
    cinematicLook: screenplay.cinematicLook,
    themeId: intent.themeId || 'ocean-deep',
    palette: screenplay.palette,
    userLogoDataUrl: userLogoDataUrl || null,
    appliedSkills: skillsSummary.appliedSkills,
    narrativeSummary: screenplay.narrativeSummary,
    beats: beatsWithAssets,
    createdAt: now,
    updatedAt: now,
  };

  getStoreMap().set(projectId, project);
  persistStore();
  return project;
}
