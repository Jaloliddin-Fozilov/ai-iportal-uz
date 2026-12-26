import type { VideoAspectRatio } from '@/lib/ai/videoService';
import type { StudioTemplateId } from './templates';

export type { StudioTemplateId };

export type StudioTransition = 'iris' | 'whip' | 'blur-swap' | 'colour-flood';
export type Studio3DKind = 'none' | 'torus_knot' | 'crystal' | 'globe' | 'rings' | 'prism';
export type StudioCameraMove = 'push-in' | 'orbit-right' | 'pull-back' | 'settle';
export type StudioCinematicLook =
  | 'golden-hour-cinema'
  | 'deep-space-telemetry'
  | 'warm-artisan-atelier'
  | 'editorial-documentary';

export type StudioBgMusicPreset =
  | 'none'
  | 'ambient-modern'
  | 'epic-cinema'
  | 'energetic-beat'
  | 'warm-acoustic'
  | 'lofi-chill'
  | 'corporate-tech'
  | 'cyber-pulse';

export type StudioCaptionStyle =
  | 'karaoke-pill'
  | 'bold-reels'
  | 'hormozi-punch'
  | 'neon-glow'
  | 'typewriter-bar'
  | 'editorial-serif'
  | 'minimal-subtitle'
  | 'viral-karaoke'
  | 'figma-highlight';
export type StudioVoiceStyle = 'reels' | 'promo' | 'documentary' | 'warm';
export type StudioImageRole = 'auto' | 'brand_logo' | 'scene_photo' | 'style_reference';
export type StudioVisualMode = 'hybrid' | 'cinema-media' | 'motion-svg';

export type StudioBeatArchetype =
  | 'hero_3d_title'
  | 'photo_story_card'
  | 'video_clip'
  | 'website_showcase'
  | 'map_route_flow'
  | 'isometric_stack'
  | 'timeline_steps'
  | 'bento_metrics'
  | 'countdown_hook'
  | 'comparison_split'
  | 'kinetic_quote'
  | 'brand_logo_outro'
  | 'pain_cards_fan'
  | 'bento_stack_grid'
  | 'strikethrough_compare'
  | 'terminal_typing'
  | 'matrix_nodes'
  | 'social_cta_card';

export interface StudioBentoCardItem {
  icon?: string;
  title: string;
  subtitle: string;
  badge?: string;
  bad?: boolean;
}

export interface StudioRouteStop {
  name: string;
  tag: string;
  fact: string;
}

export interface StudioBentoMetric {
  value: string;
  label: string;
  note: string;
}

export interface StudioStackStep {
  step: string;
  title: string;
  detail: string;
}

export interface StudioPalette {
  ground: string;
  groundAlt: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
}

export interface StudioBeat {
  id: string;
  role: 'hook' | 'problem' | 'reveal' | 'proof' | 'payoff' | 'endcard';
  archetype: StudioBeatArchetype;
  /** Optional per-beat template style override so one video can mix multiple templates */
  templateId?: StudioTemplateId;
  durationSec: number;
  transition: StudioTransition;
  cameraMove: StudioCameraMove;
  kicker: string;
  headline: string;
  subline: string;
  narration: string;
  /** Short 2-4 word English stock query for Pixabay/Unsplash/Wikimedia/Iconify */
  mediaQuery?: string;
  photoPrompt?: string;
  imageDataUrl?: string | null;
  videoUrl?: string | null;
  /** Optional Lottie JSON URL or built-in Lottie preset ID rendered frame-accurately on Canvas */
  lottieUrl?: string | null;
  lottiePreset?: string;
  /** Optional AI-coded bespoke SVG layers (bgLayer, heroLayer, accentLayer) as base64 SVG data URIs */
  svgLayers?: string[];
  /** Optional real designer Iconify SVG data URI */
  iconDataUrl?: string | null;
  /** Source of visual media (wikimedia | pexels-video | pexels-photo | ai-photo | ai-svg | fallback-svg | site-capture) */
  mediaSource?: string;
  /** Live Playwright captured website URL & screenshots for Shotcraft 3D device showcase */
  siteUrl?: string;
  siteScreenshotDataUrl?: string | null;
  siteMobileScreenshotDataUrl?: string | null;
  showUserLogo?: boolean;
  stops?: StudioRouteStop[];
  metrics?: StudioBentoMetric[];
  steps?: StudioStackStep[];
  countdown?: {
    number: string;
    unit: string;
    label: string;
  };
  comparison?: {
    leftTitle: string;
    leftPoints: string[];
    rightTitle: string;
    rightPoints: string[];
  };
  quoteHighlight?: string;
  /** Second colored punchy line of a 2-line viral headline (e.g. "All of it, free.") */
  headlineAccent?: string;
  /** Dark or light architectural backdrop override for polarity-flipping styles */
  polarity?: 'dark' | 'light';
  /** Key word highlighted in captions (Figma orange bounding box or electric accent) */
  highlightWord?: string;
  /** Command & output lines for live typing terminal_typing scenes */
  terminalLines?: string[];
  /** Keyword & URL/DM badge for interactive social_cta_card / identity reveals */
  ctaKeyword?: string;
  ctaUrl?: string;
  /** Subtle bottom editorial citation (e.g. "ai.iportal.uz · Studio → Export") */
  footnote?: string;
  /** Rich structured cards for pain_cards_fan & progressive bento_stack_grid */
  bentoCards?: StudioBentoCardItem[];
  /** Node activation matrix config for matrix_nodes (e.g. 24 total, 6 active) */
  matrixConfig?: {
    total: number;
    active: number;
    label: string;
    nodePrefix?: string;
  };
  audioDataUrl?: string | null;
  audioDurationSec?: number;
  hideCaption?: boolean;
}

export interface StudioAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentName?: string;
  attachmentPreviewUrl?: string;
  createdAt: number;
}

export interface StudioProject {
  id: string;
  ownerId: string;
  title: string;
  prompt: string;
  aspectRatio: VideoAspectRatio;
  width: number;
  height: number;
  language: 'uz' | 'ru' | 'en';
  voiceGender: 'female' | 'male';
  voiceStyle?: StudioVoiceStyle;
  hero3dKind: Studio3DKind;
  cinematicLook: StudioCinematicLook;
  templateId?: StudioTemplateId;
  visualMode?: StudioVisualMode;
  themeId: string;
  palette: StudioPalette;
  userLogoDataUrl?: string | null;
  bgMusicPreset?: StudioBgMusicPreset;
  bgMusicVolume?: number;
  bgMusicUrl?: string | null;
  bgMusicTitle?: string | null;
  captionsEnabled?: boolean;
  captionStyle?: StudioCaptionStyle;
  captionPosition?: 'bottom' | 'center' | 'top';
  captionScale?: number;
  captionColor?: string;
  captionUppercase?: boolean;
  watermarkText?: string;
  appliedSkills: string[];
  narrativeSummary: string;
  beats: StudioBeat[];
  assistantHistory?: StudioAssistantMessage[];
  createdAt: number;
  updatedAt: number;
}

export const STUDIO_THEME_PRESETS: Record<string, { name: string; palette: StudioPalette }> = {
  'ocean-deep': {
    name: 'Okean Moviy',
    palette: {
      ground: '#07111f',
      groundAlt: '#0e2038',
      ink: '#f8fafc',
      muted: '#bae6fd',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.22)',
    },
  },
  'warm-terracotta': {
    name: 'Issiq Terrakota',
    palette: {
      ground: '#160f0c',
      groundAlt: '#261812',
      ink: '#fff7ed',
      muted: '#e7c6a5',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.22)',
    },
  },
  'cyber-emerald': {
    name: 'Kiber Zumrad',
    palette: {
      ground: '#061210',
      groundAlt: '#0c231e',
      ink: '#ecfdf5',
      muted: '#a7f3d0',
      accent: '#10b981',
      accentSoft: 'rgba(16, 185, 129, 0.22)',
    },
  },
  'royal-violet': {
    name: 'Binafsha Kosmos',
    palette: {
      ground: '#0d091a',
      groundAlt: '#1b1136',
      ink: '#f5f3ff',
      muted: '#ddd6fe',
      accent: '#a855f7',
      accentSoft: 'rgba(168, 85, 247, 0.25)',
    },
  },
  'editorial-noir': {
    name: 'Noir Oltin',
    palette: {
      ground: '#09090b',
      groundAlt: '#18181b',
      ink: '#fafafa',
      muted: '#d4d4d8',
      accent: '#eab308',
      accentSoft: 'rgba(234, 179, 8, 0.22)',
    },
  },
  'crimson-impact': {
    name: 'Qizil Energiya',
    palette: {
      ground: '#13090c',
      groundAlt: '#250e15',
      ink: '#ffffff',
      muted: '#fecdd3',
      accent: '#f43f5e',
      accentSoft: 'rgba(244, 63, 94, 0.24)',
    },
  },
  'studio-alabaster': {
    name: 'Yorug‘ Alabaster',
    palette: {
      ground: '#f6f7f9',
      groundAlt: '#e9eef5',
      ink: '#0f172a',
      muted: '#475569',
      accent: '#0d9488',
      accentSoft: 'rgba(13, 148, 136, 0.14)',
    },
  },
};

export function getDimensionsForAspect(aspect: VideoAspectRatio): { width: number; height: number } {
  if (aspect === '9:16') return { width: 720, height: 1280 };
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
}
