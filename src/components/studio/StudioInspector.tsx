'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Box,
  Film,
  Globe,
  Grid3X3,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  MapPin,
  Mic,
  Music,
  Palette,
  Paperclip,
  Plus,
  Quote,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Subtitles,
  Terminal,
  Timer,
  Trash2,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import {
  STUDIO_THEME_PRESETS,
  type Studio3DKind,
  type StudioBeat,
  type StudioBeatArchetype,
  type StudioBgMusicPreset,
  type StudioCameraMove,
  type StudioCaptionStyle,
  type StudioCinematicLook,
  type StudioProject,
  type StudioTemplateId,
  type StudioTransition,
  type StudioVoiceStyle,
} from '@/lib/studio/types';
import { STUDIO_TEMPLATES, getStudioTemplate } from '@/lib/studio/templates';
import { LOTTIE_PRESETS } from '@/lib/studio/lottiePresets';
import { TemplateGallery } from './TemplateGallery';

interface StudioInspectorProps {
  project: StudioProject;
  selectedBeat: StudioBeat;
  selectedBeatIdx: number;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onUpdateBeat: (patch: Partial<StudioBeat>) => void;
  onRegenerateTts: (beatIdx: number) => void;
  onRegenerateAllTts: () => void;
  ttsMode?: 'device' | 'server';
  onChangeTtsMode?: (mode: 'device' | 'server') => void;
  ttsLoadingBeatId: string | null;
  batchTtsLoading: boolean;
  onUploadFile: (e: React.ChangeEvent<HTMLInputElement>, target: 'beat' | 'brand_logo') => void;
  onGenerateAiPhoto: () => void;
  aiMediaLoading: string | null;
}

const ARCHETYPE_ITEMS: {
  value: StudioBeatArchetype;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { value: 'hero_3d_title', label: '3D Sarlavha', icon: Type },
  { value: 'pain_cards_fan', label: '3D Kartalar', icon: AlertTriangle },
  { value: 'bento_stack_grid', label: 'Bento Setka', icon: LayoutGrid },
  { value: 'strikethrough_compare', label: 'Taqqos ×/✓', icon: SplitSquareHorizontal },
  { value: 'terminal_typing', label: 'Terminal', icon: Terminal },
  { value: 'matrix_nodes', label: 'Matritsa', icon: Grid3X3 },
  { value: 'social_cta_card', label: 'Ijtimoiy CTA', icon: Share2 },
  { value: 'photo_story_card', label: 'Rasm', icon: ImageIcon },
  { value: 'website_showcase', label: 'Sayt 3D', icon: Globe },
  { value: 'bento_metrics', label: 'Statistika', icon: BarChart3 },
  { value: 'timeline_steps', label: 'Bosqichlar', icon: Layers },
  { value: 'isometric_stack', label: '2.5D Qatlam', icon: Box },
  { value: 'map_route_flow', label: 'Xarita', icon: MapPin },
  { value: 'comparison_split', label: 'Taqqoslash', icon: SplitSquareHorizontal },
  { value: 'countdown_hook', label: 'Taymer', icon: Timer },
  { value: 'kinetic_quote', label: 'Iqtibos', icon: Quote },
  { value: 'video_clip', label: 'Video Klip', icon: Film },
  { value: 'brand_logo_outro', label: 'Yakuniy CTA', icon: Sparkles },
];

const HERO_3D_ITEMS: { value: Studio3DKind; label: string }[] = [
  { value: 'globe', label: 'Globus' },
  { value: 'prism', label: 'Prizma' },
  { value: 'crystal', label: 'Kristall' },
  { value: 'rings', label: 'Halqalar' },
  { value: 'torus_knot', label: 'Torus' },
  { value: 'none', label: '3D siz' },
];

const LOOK_ITEMS: { value: StudioCinematicLook; label: string; desc: string }[] = [
  { value: 'golden-hour-cinema', label: 'Oltin quyosh', desc: 'Iliq kinematografik kontrast' },
  { value: 'deep-space-telemetry', label: 'Kosmik 3D', desc: 'Sovuq texnologik yoritish' },
  { value: 'warm-artisan-atelier', label: 'Issiq studiya', desc: 'Yumshoq studiya ekspozitsiyasi' },
  { value: 'editorial-documentary', label: 'Hujjatli', desc: 'Neytral jurnalistika balansi' },
];

const MUSIC_ITEMS: { value: StudioBgMusicPreset; label: string; vibe: string }[] = [
  { value: 'none', label: 'Musiqasiz', vibe: 'Faqat diktor ovozi' },
  { value: 'ambient-modern', label: 'Zamonaviy Ambient', vibe: 'Rhodes akkordlar + yumshoq ritm' },
  { value: 'epic-cinema', label: 'Epik Kino', vibe: 'Chuqur sub-bas + kinematografik zarba' },
  { value: 'energetic-beat', label: 'Energetik Beat', vibe: '120 BPM dinamik promo groov' },
  { value: 'warm-acoustic', label: 'Iliq Akustik', vibe: 'Samimiy gitar/arpeggio muhiti' },
  { value: 'lofi-chill', label: 'Lo-Fi Chill', vibe: '82 BPM sokin lo-fi & yumshoq beat' },
  { value: 'corporate-tech', label: 'Korporativ Tech', vibe: '112 BPM toza biznes prezentatsiya' },
  { value: 'cyber-pulse', label: 'Kiber Synthwave', vibe: '126 BPM zamonaviy elektron impuls' },
];

interface OpenMusicItem {
  id: string;
  title: string;
  creator: string;
  license: string;
  durationSec?: number;
  streamUrl: string;
}

export const StudioInspector: React.FC<StudioInspectorProps> = ({
  project,
  selectedBeat,
  selectedBeatIdx,
  onUpdateProject,
  onUpdateBeat,
  onRegenerateTts,
  onRegenerateAllTts,
  ttsMode = 'device',
  onChangeTtsMode,
  ttsLoadingBeatId,
  batchTtsLoading,
  onUploadFile,
  onGenerateAiPhoto,
  aiMediaLoading,
}) => {
  const [tab, setTab] = useState<'scene' | 'style' | 'audio'>('scene');
  const [musicQuery, setMusicQuery] = useState('ambient cinematic');
  const [musicSearching, setMusicSearching] = useState(false);
  const [musicResults, setMusicResults] = useState<OpenMusicItem[]>([]);
  const [mediaSearchQuery, setMediaSearchQuery] = useState('');
  const [mediaSearching, setMediaSearching] = useState<'photo' | 'icon' | null>(null);
  const [mediaSearchError, setMediaSearchError] = useState<string | null>(null);
  const [siteUrlInput, setSiteUrlInput] = useState(selectedBeat.siteUrl || '');
  const [siteCapturing, setSiteCapturing] = useState(false);
  const [siteCaptureError, setSiteCaptureError] = useState<string | null>(null);

  useEffect(() => {
    setSiteUrlInput(selectedBeat.siteUrl || '');
    setSiteCaptureError(null);
  }, [selectedBeat.id, selectedBeat.siteUrl]);

  const handleCaptureSite = async () => {
    const url = siteUrlInput.trim();
    if (!url || siteCapturing) return;
    setSiteCapturing(true);
    setSiteCaptureError(null);
    try {
      const res = await fetch('/api/v1/videos/studio/capture-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!data.success || !data.capture) {
        setSiteCaptureError(data.error || 'Sayt skrinshotini olishda xatolik');
        return;
      }
      const capture = data.capture;
      onUpdateBeat({
        archetype: 'website_showcase',
        siteUrl: capture.url,
        siteScreenshotDataUrl: capture.desktopFullDataUrl,
        siteMobileScreenshotDataUrl: capture.mobileFullDataUrl,
        mediaSource: 'site-capture',
      });
    } catch {
      setSiteCaptureError('Server bilan aloqa xatosi');
    } finally {
      setSiteCapturing(false);
    }
  };

  const handleHybridMediaSearch = async (type: 'photo' | 'icon') => {
    const query = (mediaSearchQuery.trim() || selectedBeat.headline || project.title).trim();
    if (!query || mediaSearching) return;
    setMediaSearching(type);
    setMediaSearchError(null);
    try {
      const res = await fetch('/api/v1/videos/studio/media-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          type === 'icon'
            ? { query, type: 'icon', accent: project.palette.accent }
            : { query, type: 'photo' }
        ),
      });
      const data = await res.json();
      if (!data.success) {
        setMediaSearchError(data.error || 'Qidiruvda xatolik');
        return;
      }
      if (type === 'icon') {
        if (data.dataUrl) {
          onUpdateBeat({ iconDataUrl: data.dataUrl });
        } else {
          setMediaSearchError('Ikonka topilmadi');
        }
      } else {
        if (data.imageDataUrl || data.videoUrl) {
          onUpdateBeat({
            imageDataUrl: data.imageDataUrl ?? null,
            videoUrl: data.videoUrl ?? null,
            archetype: data.videoUrl ? 'video_clip' : 'photo_story_card',
            mediaSource: data.source,
          });
        } else {
          setMediaSearchError('Real media topilmadi');
        }
      }
    } catch {
      setMediaSearchError('Server bilan aloqa xatosi');
    } finally {
      setMediaSearching(null);
    }
  };

  const handleSearchOpenMusic = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? musicQuery).trim();
    if (!q || musicSearching) return;
    setMusicSearching(true);
    try {
      const res = await fetch(`/api/v1/audio/music?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.tracks)) {
        setMusicResults(data.tracks);
      }
    } catch {
      // ignore search error
    } finally {
      setMusicSearching(false);
    }
  };

  const handleSwitchArchetype = (nextArch: StudioBeatArchetype) => {
    const patch: Partial<StudioBeat> = { archetype: nextArch };
    if (nextArch === 'bento_metrics' && (!selectedBeat.metrics || selectedBeat.metrics.length === 0)) {
      patch.metrics = [
        { value: '99%', label: 'Aniqlik', note: 'Tekshirilgan natija' },
        { value: '3x', label: 'Tezlik', note: 'Tezkor ishlov berish' },
        { value: '24/7', label: 'Faol', note: 'Uzluksiz tayyorlik' },
      ];
    } else if (
      (nextArch === 'isometric_stack' || nextArch === 'timeline_steps') &&
      (!selectedBeat.steps || selectedBeat.steps.length === 0)
    ) {
      patch.steps = [
        { step: '01', title: 'Boshlang‘ich tahlil', detail: 'Asosiy maqsadni aniqlash' },
        { step: '02', title: 'Amaliy yechim', detail: 'Bosqichma-bosqich ijro' },
        { step: '03', title: 'Yakuniy natija', detail: 'O‘lchanadigan samaradorlik' },
      ];
    } else if (nextArch === 'map_route_flow' && (!selectedBeat.stops || selectedBeat.stops.length === 0)) {
      patch.stops = [
        { tag: '01 · Start', name: 'Toshkent', fact: 'Safar boshlanish nuqtasi' },
        { tag: '02 · Markaz', name: 'Samarqand', fact: 'Asosiy tarixiy bekat' },
        { tag: '03 · Manzil', name: 'Buxoro', fact: 'Yakuniy taassurot' },
      ];
    } else if (
      (nextArch === 'comparison_split' || nextArch === 'strikethrough_compare') &&
      !selectedBeat.comparison
    ) {
      patch.comparison = {
        leftTitle: 'An’anaviy usul',
        leftPoints: ['Ko‘p vaqt talab qiladi', 'Qo‘lda tahrirlash qiyin'],
        rightTitle: 'Yangi yondashuv',
        rightPoints: ['Soniyalarda tayyor natija', 'To‘liq nazorat va sifat'],
      };
    } else if (nextArch === 'pain_cards_fan' && (!selectedBeat.bentoCards || selectedBeat.bentoCards.length === 0)) {
      patch.bentoCards = [
        { icon: 'zap', title: 'Sekin jarayon', subtitle: 'Ko‘p qo‘l mehnati ketadi', badge: 'SEKIN', bad: true },
        { icon: 'chart', title: 'Ortiqcha xarajat', subtitle: 'Har oy qo‘shimcha to‘lov', badge: 'QIMMAT', bad: true },
        { icon: 'shield', title: 'Tarqoq tizim', subtitle: 'Nazorat qilish qiyin', badge: 'XATO', bad: true },
      ];
    } else if (nextArch === 'bento_stack_grid' && (!selectedBeat.bentoCards || selectedBeat.bentoCards.length === 0)) {
      patch.bentoCards = [
        { icon: 'globe', title: 'Ochiq kirish', subtitle: 'Har qanday qurilmadan', badge: 'LIVE' },
        { icon: 'zap', title: 'Tezkor ijro', subtitle: 'Soniyalarda natija', badge: 'FAST' },
        { icon: 'code', title: 'Aniq tuzilma', subtitle: 'Toza va tushunarli', badge: 'API' },
        { icon: 'spark', title: 'Avto sifat', subtitle: 'Qo‘shimcha sozlashsiz', badge: 'PRO' },
      ];
    } else if (nextArch === 'terminal_typing' && (!selectedBeat.terminalLines || selectedBeat.terminalLines.length === 0)) {
      patch.terminalLines = [
        '$ npx iportal-studio@latest init',
        '› Modullar yuklanmoqda...',
        '✓ Tayyor → ai.iportal.uz',
      ];
    } else if (nextArch === 'matrix_nodes' && !selectedBeat.matrixConfig) {
      patch.matrixConfig = {
        total: 24,
        active: 6,
        label: '6 / 24 tugun faol',
        nodePrefix: 'MOD',
      };
    } else if (nextArch === 'social_cta_card') {
      if (!selectedBeat.ctaKeyword) patch.ctaKeyword = 'START';
      if (!selectedBeat.ctaUrl) patch.ctaUrl = 'ai.iportal.uz';
    } else if (nextArch === 'countdown_hook' && !selectedBeat.countdown) {
      patch.countdown = {
        number: '30',
        unit: 'SONIYA',
        label: selectedBeat.headline || 'Asosiy fakt',
      };
    }
    onUpdateBeat(patch);
  };

  return (
    <div className="flex flex-col h-full bg-[#111318] text-slate-100 overflow-hidden">
      {/* Inspector Mode Tabs */}
      <div className="shrink-0 grid grid-cols-3 border-b border-[#222633] bg-[#13161e] p-1 gap-1">
        {(
          [
            { id: 'scene', label: `Sahna #${selectedBeatIdx + 1}`, icon: SlidersHorizontal },
            { id: 'style', label: 'Uslub & 3D', icon: Palette },
            { id: 'audio', label: 'Audio', icon: Music },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1f2431] text-white border border-[#2f364a]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : ''}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Inspector Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {tab === 'scene' && (
          <>
            {/* 1. Archetype Visual Picker */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Sahna maketi
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {selectedBeat.durationSec.toFixed(1)}s
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ARCHETYPE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = selectedBeat.archetype === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleSwitchArchetype(item.value)}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-[10px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300'
                          : 'bg-[#161922] border-[#232836] text-slate-400 hover:text-slate-200 hover:border-[#343b50]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="truncate w-full text-center">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-1">
                <label className="block text-[10px] text-slate-400 mb-1">
                  Sahna uslubi (Shablon aralashtirish)
                </label>
                <select
                  value={selectedBeat.templateId || ''}
                  onChange={(e) =>
                    onUpdateBeat({
                      templateId: (e.target.value || undefined) as StudioTemplateId | undefined,
                    })
                  }
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white outline-none"
                >
                  <option value="">
                    Loyiha asosiy uslubi ({getStudioTemplate(project.templateId).name})
                  </option>
                  {STUDIO_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-1 space-y-1.5">
                <label className="block text-[10px] text-slate-400">
                  Lottie Animatsiya (Vektor harakat)
                </label>
                <select
                  value={selectedBeat.lottiePreset || ''}
                  onChange={(e) =>
                    onUpdateBeat({
                      lottiePreset: e.target.value || undefined,
                    })
                  }
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white outline-none"
                >
                  <option value="">Avto / Lottie yo‘q</option>
                  {LOTTIE_PRESETS.map((lp) => (
                    <option key={lp.id} value={lp.id}>
                      {lp.label} ({lp.category})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <input
                    value={selectedBeat.lottieUrl || ''}
                    onChange={(e) =>
                      onUpdateBeat({
                        lottieUrl: e.target.value.trim() || null,
                      })
                    }
                    placeholder="Lottie .json URL (yoki fayl yuklang)..."
                    className="flex-1 bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 outline-none"
                  />
                  <label className="px-2 py-1 rounded-lg bg-[#1d2230] hover:bg-[#262d3f] border border-[#2e3548] text-[10px] font-semibold text-emerald-300 cursor-pointer shrink-0">
                    .json
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const txt = await file.text();
                          JSON.parse(txt);
                          const dataUrl = `data:application/json;base64,${btoa(unescape(encodeURIComponent(txt)))}`;
                          onUpdateBeat({ lottieUrl: dataUrl });
                        } catch {}
                      }}
                    />
                  </label>
                </div>
              </div>
            </section>

            {/* 1b. Real Media & AI SVG */}
            <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Real Media &amp; AI SVG
                </span>
                {selectedBeat.mediaSource && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-mono font-semibold text-emerald-300 truncate max-w-[140px]">
                    Manba: {selectedBeat.mediaSource}
                  </span>
                )}
              </div>

              {selectedBeat.svgLayers && selectedBeat.svgLayers.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/30 text-[10px] text-violet-200">
                  <span className="truncate font-medium">
                    AI SVG sahna ({selectedBeat.svgLayers.length} qatlam)
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateBeat({ svgLayers: undefined })}
                    className="text-rose-300 hover:text-rose-200 font-semibold shrink-0 cursor-pointer"
                  >
                    Olib tashlash
                  </button>
                </div>
              )}

              {selectedBeat.iconDataUrl && (
                <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#0d1016] border border-[#252a38]">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={selectedBeat.iconDataUrl}
                      alt="Ikonka"
                      className="w-5 h-5 object-contain shrink-0"
                    />
                    <span className="text-[10px] text-slate-300 truncate">Ikonka biriktirilgan</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateBeat({ iconDataUrl: null })}
                    className="text-[10px] text-slate-400 hover:text-rose-400 shrink-0 cursor-pointer"
                  >
                    Olib tashlash
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[10px] text-slate-400">
                  Real rasm/ikonka qidirish
                </label>
                <input
                  value={mediaSearchQuery}
                  onChange={(e) => setMediaSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleHybridMediaSearch('photo');
                    }
                  }}
                  placeholder={selectedBeat.headline || 'Masalan: Registan Samarkand, rocket...'}
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-600 outline-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={mediaSearching !== null}
                    onClick={() => handleHybridMediaSearch('photo')}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] disabled:opacity-50 border border-[#2e3547] text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    {mediaSearching === 'photo' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Real Foto</span>
                  </button>
                  <button
                    type="button"
                    disabled={mediaSearching !== null}
                    onClick={() => handleHybridMediaSearch('icon')}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] disabled:opacity-50 border border-[#2e3547] text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    {mediaSearching === 'icon' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    )}
                    <span>Ikonka (SVG)</span>
                  </button>
                </div>
                {mediaSearchError && (
                  <p className="text-[10px] text-rose-400">{mediaSearchError}</p>
                )}
              </div>

              <div className="pt-2 border-t border-[#222734] space-y-1.5">
                <label className="block text-[10px] text-slate-400">
                  Saytni jonli skrinshot qilish (Shotcraft)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    value={siteUrlInput}
                    onChange={(e) => setSiteUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCaptureSite();
                      }
                    }}
                    placeholder="https://patirchi.uz"
                    className="flex-1 min-w-0 bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-600 outline-none"
                  />
                  <button
                    type="button"
                    disabled={siteCapturing || !siteUrlInput.trim()}
                    onClick={handleCaptureSite}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] disabled:opacity-50 border border-[#2e3547] text-[11px] font-semibold text-emerald-300 shrink-0 cursor-pointer"
                  >
                    {siteCapturing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Skrinshot olish</span>
                  </button>
                </div>
                {siteCaptureError && (
                  <p className="text-[10px] text-rose-400">{siteCaptureError}</p>
                )}
              </div>
            </section>

            {/* 2. Copy & Narration */}
            <section className="space-y-2.5 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Matn va Diktor
              </span>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Yuqori yorliq (Kicker)</label>
                <input
                  value={selectedBeat.kicker}
                  onChange={(e) => onUpdateBeat({ kicker: e.target.value })}
                  placeholder="Masalan: 01 · KIRISH"
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Asosiy sarlavha</label>
                <input
                  value={selectedBeat.headline}
                  onChange={(e) => onUpdateBeat({ headline: e.target.value })}
                  placeholder="Kuchli qisqa sarlavha"
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  2-qator urg‘u sarlavhasi (Headline Accent)
                </label>
                <input
                  value={selectedBeat.headlineAccent || ''}
                  onChange={(e) => onUpdateBeat({ headlineAccent: e.target.value || undefined })}
                  placeholder="Masalan: Hammasi bepul."
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-300 placeholder:text-slate-600 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Qo‘shimcha izoh</label>
                <input
                  value={selectedBeat.subline}
                  onChange={(e) => onUpdateBeat({ subline: e.target.value })}
                  placeholder="Qisqa izoh yoki CTA matni"
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                />
              </div>

              {/* Viral Motion Details: Polarity, Highlight Word, CTA Keyword */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <div>
                  <span className="block text-[10px] text-slate-400 mb-1">Fon (Polarity)</span>
                  <div className="grid grid-cols-2 gap-1 bg-[#0d1016] p-0.5 rounded-lg border border-[#252a38]">
                    {(
                      [
                        { id: 'dark', label: 'Qora' },
                        { id: 'light', label: 'Oq' },
                      ] as const
                    ).map((pol) => (
                      <button
                        key={pol.id}
                        type="button"
                        onClick={() => onUpdateBeat({ polarity: pol.id })}
                        className={`py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                          (selectedBeat.polarity || 'dark') === pol.id
                            ? pol.id === 'light'
                              ? 'bg-slate-100 text-slate-950'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {pol.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Subtitr urg‘u so‘zi</label>
                  <input
                    value={selectedBeat.highlightWord || ''}
                    onChange={(e) => onUpdateBeat({ highlightWord: e.target.value || undefined })}
                    placeholder="Masalan: bepul"
                    className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2 py-1 text-[11px] text-white placeholder:text-slate-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">CTA kalit so‘zi</label>
                  <input
                    value={selectedBeat.ctaKeyword || ''}
                    onChange={(e) => onUpdateBeat({ ctaKeyword: e.target.value || undefined })}
                    placeholder="START / LINK"
                    className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-emerald-300 placeholder:text-slate-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">CTA havola / DM</label>
                  <input
                    value={selectedBeat.ctaUrl || ''}
                    onChange={(e) => onUpdateBeat({ ctaUrl: e.target.value || undefined })}
                    placeholder="ai.iportal.uz"
                    className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 outline-none"
                  />
                </div>
              </div>

              <div className="pt-1 border-t border-[#222734]">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Mic className="w-3 h-3 text-amber-400" />
                    <span>Diktor matni</span>
                  </label>
                  <button
                    type="button"
                    disabled={ttsLoadingBeatId === selectedBeat.id || !selectedBeat.narration.trim()}
                    onClick={() => onRegenerateTts(selectedBeatIdx)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-emerald-300 text-[10px] font-bold cursor-pointer"
                  >
                    {ttsLoadingBeatId === selectedBeat.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>Ovoz yaratish</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={selectedBeat.narration}
                  onChange={(e) => onUpdateBeat({ narration: e.target.value })}
                  placeholder="Diktor o‘qiydigan jumla..."
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none resize-none leading-relaxed"
                />
                {selectedBeat.audioDataUrl && (
                  <div className="mt-1 flex items-center justify-between text-[10px] text-amber-300/90">
                    <span>Ovoz sinxronlangan ({(selectedBeat.audioDurationSec || selectedBeat.durationSec).toFixed(1)}s)</span>
                    <button
                      type="button"
                      onClick={() => onUpdateBeat({ audioDataUrl: null, audioDurationSec: undefined })}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      Olib tashlash
                    </button>
                  </div>
                )}
                <label className="mt-2 flex items-center justify-between text-[10px] text-slate-400 cursor-pointer select-none pt-1 border-t border-[#202634]">
                  <span>Ushbu sahnada subtitrni yashirish</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedBeat.hideCaption)}
                    onChange={(e) => onUpdateBeat({ hideCaption: e.target.checked })}
                    className="accent-emerald-500 rounded cursor-pointer"
                  />
                </label>
              </div>
            </section>

            {/* 3. Archetype-Specific Structured Editors */}
            {selectedBeat.archetype === 'bento_metrics' && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    Ko‘rsatkich kartalari
                  </span>
                  {(selectedBeat.metrics?.length || 0) < 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBeat({
                          metrics: [
                            ...(selectedBeat.metrics || []),
                            { value: '100%', label: 'Yangi', note: 'Qisqa izoh' },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Qo‘shish
                    </button>
                  )}
                </div>
                {(selectedBeat.metrics || []).map((m, mi) => (
                  <div key={mi} className="space-y-1.5 bg-[#0e1118] p-2 rounded-lg border border-[#222735]">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={m.value}
                        onChange={(e) => {
                          const next = [...(selectedBeat.metrics || [])];
                          next[mi] = { ...m, value: e.target.value };
                          onUpdateBeat({ metrics: next });
                        }}
                        placeholder="99%"
                        className="w-20 bg-[#161a24] px-2 py-1 rounded text-xs font-bold text-emerald-400 outline-none"
                      />
                      <input
                        value={m.label}
                        onChange={(e) => {
                          const next = [...(selectedBeat.metrics || [])];
                          next[mi] = { ...m, label: e.target.value };
                          onUpdateBeat({ metrics: next });
                        }}
                        placeholder="Nomi"
                        className="flex-1 bg-[#161a24] px-2 py-1 rounded text-xs text-white outline-none"
                      />
                      {(selectedBeat.metrics?.length || 0) > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBeat({
                              metrics: (selectedBeat.metrics || []).filter((_, i) => i !== mi),
                            })
                          }
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <input
                      value={m.note}
                      onChange={(e) => {
                        const next = [...(selectedBeat.metrics || [])];
                        next[mi] = { ...m, note: e.target.value };
                        onUpdateBeat({ metrics: next });
                      }}
                      placeholder="Qisqa tushuntirish"
                      className="w-full bg-[#161a24] px-2 py-1 rounded text-[11px] text-slate-300 outline-none"
                    />
                  </div>
                ))}
              </section>
            )}

            {(selectedBeat.archetype === 'isometric_stack' ||
              selectedBeat.archetype === 'timeline_steps') && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    Bosqichlar ({selectedBeat.steps?.length || 0})
                  </span>
                  {(selectedBeat.steps?.length || 0) < 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        const idx = (selectedBeat.steps?.length || 0) + 1;
                        onUpdateBeat({
                          steps: [
                            ...(selectedBeat.steps || []),
                            { step: `0${idx}`, title: `Qadam ${idx}`, detail: 'Qisqa tafsilot' },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Qo‘shish
                    </button>
                  )}
                </div>
                {(selectedBeat.steps || []).map((st, si) => (
                  <div key={si} className="space-y-1.5 bg-[#0e1118] p-2 rounded-lg border border-[#222735]">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={st.step}
                        onChange={(e) => {
                          const next = [...(selectedBeat.steps || [])];
                          next[si] = { ...st, step: e.target.value };
                          onUpdateBeat({ steps: next });
                        }}
                        className="w-12 bg-[#161a24] px-2 py-1 rounded text-xs font-mono font-bold text-emerald-400 outline-none"
                      />
                      <input
                        value={st.title}
                        onChange={(e) => {
                          const next = [...(selectedBeat.steps || [])];
                          next[si] = { ...st, title: e.target.value };
                          onUpdateBeat({ steps: next });
                        }}
                        className="flex-1 bg-[#161a24] px-2 py-1 rounded text-xs font-semibold text-white outline-none"
                      />
                      {(selectedBeat.steps?.length || 0) > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBeat({
                              steps: (selectedBeat.steps || []).filter((_, i) => i !== si),
                            })
                          }
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <input
                      value={st.detail}
                      onChange={(e) => {
                        const next = [...(selectedBeat.steps || [])];
                        next[si] = { ...st, detail: e.target.value };
                        onUpdateBeat({ steps: next });
                      }}
                      className="w-full bg-[#161a24] px-2 py-1 rounded text-[11px] text-slate-300 outline-none"
                    />
                  </div>
                ))}
              </section>
            )}

            {selectedBeat.archetype === 'map_route_flow' && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    Xarita bekatlari
                  </span>
                  {(selectedBeat.stops?.length || 0) < 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        const idx = (selectedBeat.stops?.length || 0) + 1;
                        onUpdateBeat({
                          stops: [
                            ...(selectedBeat.stops || []),
                            { tag: `0${idx} · Bekat`, name: 'Manzil', fact: 'Qisqa fakt' },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Qo‘shish
                    </button>
                  )}
                </div>
                {(selectedBeat.stops || []).map((st, si) => (
                  <div key={si} className="space-y-1.5 bg-[#0e1118] p-2 rounded-lg border border-[#222735]">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={st.tag}
                        onChange={(e) => {
                          const next = [...(selectedBeat.stops || [])];
                          next[si] = { ...st, tag: e.target.value };
                          onUpdateBeat({ stops: next });
                        }}
                        className="w-24 bg-[#161a24] px-2 py-1 rounded text-[11px] text-emerald-400 outline-none"
                      />
                      <input
                        value={st.name}
                        onChange={(e) => {
                          const next = [...(selectedBeat.stops || [])];
                          next[si] = { ...st, name: e.target.value };
                          onUpdateBeat({ stops: next });
                        }}
                        className="flex-1 bg-[#161a24] px-2 py-1 rounded text-xs font-semibold text-white outline-none"
                      />
                      {(selectedBeat.stops?.length || 0) > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBeat({
                              stops: (selectedBeat.stops || []).filter((_, i) => i !== si),
                            })
                          }
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <input
                      value={st.fact}
                      onChange={(e) => {
                        const next = [...(selectedBeat.stops || [])];
                        next[si] = { ...st, fact: e.target.value };
                        onUpdateBeat({ stops: next });
                      }}
                      className="w-full bg-[#161a24] px-2 py-1 rounded text-[11px] text-slate-300 outline-none"
                    />
                  </div>
                ))}
              </section>
            )}

            {(selectedBeat.archetype === 'comparison_split' ||
              selectedBeat.archetype === 'strikethrough_compare') &&
              selectedBeat.comparison && (
              <section className="space-y-2.5 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Taqqoslash (Chap vs O‘ng)
                </span>
                <div className="space-y-1.5 bg-[#0e1118] p-2 rounded-lg border border-[#222735]">
                  <input
                    value={selectedBeat.comparison.leftTitle}
                    onChange={(e) =>
                      onUpdateBeat({
                        comparison: { ...selectedBeat.comparison!, leftTitle: e.target.value },
                      })
                    }
                    placeholder="Chap sarlavha"
                    className="w-full bg-[#161a24] px-2 py-1 rounded text-xs font-bold text-slate-200 outline-none"
                  />
                  {selectedBeat.comparison.leftPoints.map((pt, pi) => (
                    <input
                      key={pi}
                      value={pt}
                      onChange={(e) => {
                        const nextPts = [...selectedBeat.comparison!.leftPoints];
                        nextPts[pi] = e.target.value;
                        onUpdateBeat({
                          comparison: { ...selectedBeat.comparison!, leftPoints: nextPts },
                        });
                      }}
                      className="w-full bg-[#161a24] px-2 py-1 rounded text-[11px] text-slate-300 outline-none"
                    />
                  ))}
                </div>
                <div className="space-y-1.5 bg-[#0e1118] p-2 rounded-lg border border-emerald-500/30">
                  <input
                    value={selectedBeat.comparison.rightTitle}
                    onChange={(e) =>
                      onUpdateBeat({
                        comparison: { ...selectedBeat.comparison!, rightTitle: e.target.value },
                      })
                    }
                    placeholder="O‘ng sarlavha"
                    className="w-full bg-[#161a24] px-2 py-1 rounded text-xs font-bold text-emerald-400 outline-none"
                  />
                  {selectedBeat.comparison.rightPoints.map((pt, pi) => (
                    <input
                      key={pi}
                      value={pt}
                      onChange={(e) => {
                        const nextPts = [...selectedBeat.comparison!.rightPoints];
                        nextPts[pi] = e.target.value;
                        onUpdateBeat({
                          comparison: { ...selectedBeat.comparison!, rightPoints: nextPts },
                        });
                      }}
                      className="w-full bg-[#161a24] px-2 py-1 rounded text-[11px] text-slate-200 outline-none"
                    />
                  ))}
                </div>
              </section>
            )}

            {(selectedBeat.archetype === 'pain_cards_fan' ||
              selectedBeat.archetype === 'bento_stack_grid') && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    {selectedBeat.archetype === 'pain_cards_fan'
                      ? 'Muammo kartalari'
                      : `Bento kartalar (${selectedBeat.bentoCards?.length || 0})`}
                  </span>
                  {(selectedBeat.bentoCards?.length || 0) < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBeat({
                          bentoCards: [
                            ...(selectedBeat.bentoCards || []),
                            {
                              icon: 'spark',
                              title: 'Yangi modul',
                              subtitle: 'Qisqa tavsif',
                              badge: selectedBeat.archetype === 'pain_cards_fan' ? 'XATO' : 'PRO',
                              bad: selectedBeat.archetype === 'pain_cards_fan',
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Qo‘shish
                    </button>
                  )}
                </div>
                {(selectedBeat.bentoCards || []).map((card, ci) => (
                  <div key={ci} className="space-y-1.5 bg-[#0e1118] p-2 rounded-lg border border-[#222735]">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={card.title}
                        onChange={(e) => {
                          const next = [...(selectedBeat.bentoCards || [])];
                          next[ci] = { ...card, title: e.target.value };
                          onUpdateBeat({ bentoCards: next });
                        }}
                        placeholder="Sarlavha"
                        className="flex-1 bg-[#161a24] px-2 py-1 rounded text-xs font-semibold text-white outline-none"
                      />
                      <input
                        value={card.badge || ''}
                        onChange={(e) => {
                          const next = [...(selectedBeat.bentoCards || [])];
                          next[ci] = { ...card, badge: e.target.value };
                          onUpdateBeat({ bentoCards: next });
                        }}
                        placeholder="Teg"
                        className="w-16 bg-[#161a24] px-2 py-1 rounded text-[10px] font-mono text-emerald-400 outline-none"
                      />
                      {(selectedBeat.bentoCards?.length || 0) > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBeat({
                              bentoCards: (selectedBeat.bentoCards || []).filter((_, i) => i !== ci),
                            })
                          }
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <input
                      value={card.subtitle}
                      onChange={(e) => {
                        const next = [...(selectedBeat.bentoCards || [])];
                        next[ci] = { ...card, subtitle: e.target.value };
                        onUpdateBeat({ bentoCards: next });
                      }}
                      placeholder="Qisqa tavsif"
                      className="w-full bg-[#161a24] px-2 py-1 rounded text-[11px] text-slate-300 outline-none"
                    />
                  </div>
                ))}
              </section>
            )}

            {selectedBeat.archetype === 'terminal_typing' && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Terminal satrlari
                </span>
                <textarea
                  rows={4}
                  value={(selectedBeat.terminalLines || []).join('\n')}
                  onChange={(e) =>
                    onUpdateBeat({
                      terminalLines: e.target.value.split('\n').slice(0, 5),
                    })
                  }
                  placeholder="$ npx create-app@latest"
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-emerald-300 outline-none resize-none leading-relaxed"
                />
              </section>
            )}

            {selectedBeat.archetype === 'matrix_nodes' && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Matritsa tugunlari
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Jami tugun</label>
                    <input
                      type="number"
                      min={4}
                      max={48}
                      value={selectedBeat.matrixConfig?.total ?? 24}
                      onChange={(e) =>
                        onUpdateBeat({
                          matrixConfig: {
                            total: Math.max(4, Math.min(48, Number(e.target.value) || 24)),
                            active: selectedBeat.matrixConfig?.active ?? 6,
                            label: selectedBeat.matrixConfig?.label || '6 / 24 faol',
                            nodePrefix: selectedBeat.matrixConfig?.nodePrefix,
                          },
                        })
                      }
                      className="w-full bg-[#0d1016] border border-[#252a38] rounded-lg px-2 py-1 text-xs font-mono text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Faol tugun</label>
                    <input
                      type="number"
                      min={1}
                      max={selectedBeat.matrixConfig?.total ?? 24}
                      value={selectedBeat.matrixConfig?.active ?? 6}
                      onChange={(e) =>
                        onUpdateBeat({
                          matrixConfig: {
                            total: selectedBeat.matrixConfig?.total ?? 24,
                            active: Math.max(1, Number(e.target.value) || 6),
                            label: selectedBeat.matrixConfig?.label || '6 / 24 faol',
                            nodePrefix: selectedBeat.matrixConfig?.nodePrefix,
                          },
                        })
                      }
                      className="w-full bg-[#0d1016] border border-[#252a38] rounded-lg px-2 py-1 text-xs font-mono text-emerald-400 outline-none"
                    />
                  </div>
                </div>
                <input
                  value={selectedBeat.matrixConfig?.label || ''}
                  onChange={(e) =>
                    onUpdateBeat({
                      matrixConfig: {
                        total: selectedBeat.matrixConfig?.total ?? 24,
                        active: selectedBeat.matrixConfig?.active ?? 6,
                        label: e.target.value,
                        nodePrefix: selectedBeat.matrixConfig?.nodePrefix,
                      },
                    })
                  }
                  placeholder="6 / 24 ekspert faol"
                  className="w-full bg-[#0d1016] border border-[#252a38] rounded-lg px-2 py-1 text-[11px] text-slate-200 outline-none"
                />
              </section>
            )}

            {selectedBeat.archetype === 'countdown_hook' && (
              <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Markaziy raqam / Taymer
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Raqam</label>
                    <input
                      value={selectedBeat.countdown?.number || '30'}
                      onChange={(e) =>
                        onUpdateBeat({
                          countdown: {
                            number: e.target.value,
                            unit: selectedBeat.countdown?.unit || 'SONIYA',
                            label: selectedBeat.countdown?.label || selectedBeat.headline,
                          },
                        })
                      }
                      className="w-full bg-[#0d1016] border border-[#252a38] rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Birlik</label>
                    <input
                      value={selectedBeat.countdown?.unit || 'SONIYA'}
                      onChange={(e) =>
                        onUpdateBeat({
                          countdown: {
                            number: selectedBeat.countdown?.number || '30',
                            unit: e.target.value,
                            label: selectedBeat.countdown?.label || selectedBeat.headline,
                          },
                        })
                      }
                      className="w-full bg-[#0d1016] border border-[#252a38] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* 4. Scene Media */}
            <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Sahna mediasi
                </span>
                {(selectedBeat.imageDataUrl || selectedBeat.videoUrl) && (
                  <button
                    type="button"
                    onClick={() => onUpdateBeat({ imageDataUrl: null, videoUrl: null })}
                    className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                  >
                    Tozalash
                  </button>
                )}
              </div>

              {selectedBeat.imageDataUrl && (
                <div className="relative rounded-lg overflow-hidden border border-[#2a3040] h-24 bg-black">
                  <img
                    src={selectedBeat.imageDataUrl}
                    alt="Sahna rasmi"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] border border-[#2e3547] text-[11px] font-semibold text-slate-200 cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Yuklash</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => onUploadFile(e, 'beat')}
                  />
                </label>
                <button
                  type="button"
                  disabled={aiMediaLoading === 'photo'}
                  onClick={onGenerateAiPhoto}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] disabled:opacity-50 border border-[#2e3547] text-[11px] font-semibold text-slate-200 cursor-pointer"
                >
                  {aiMediaLoading === 'photo' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>AI Rasm</span>
                </button>
              </div>
            </section>

            {/* 5. Motion, Duration & Camera */}
            <section className="space-y-3 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Vaqt va Harakat
              </span>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Davomiylik</span>
                  <span className="font-mono tabular-nums font-bold text-white">
                    {selectedBeat.durationSec.toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={1.6}
                  max={15}
                  step={0.2}
                  value={selectedBeat.durationSec}
                  onChange={(e) => onUpdateBeat({ durationSec: parseFloat(e.target.value) })}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>

              <div>
                <span className="block text-[10px] text-slate-400 mb-1.5">Kirish o‘tishi</span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'whip', label: 'Whip' },
                      { id: 'colour-flood', label: 'Rang to‘lqini' },
                      { id: 'iris', label: 'Iris' },
                      { id: 'blur-swap', label: 'Fokus' },
                    ] as { id: StudioTransition; label: string }[]
                  ).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => onUpdateBeat({ transition: tr.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        selectedBeat.transition === tr.id
                          ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300 font-semibold'
                          : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                      }`}
                    >
                      {tr.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] text-slate-400 mb-1.5">3D Kamera harakati</span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'push-in', label: 'Yaqinlashish' },
                      { id: 'orbit-right', label: 'Aylanish' },
                      { id: 'pull-back', label: 'Uzoqlashish' },
                      { id: 'settle', label: 'Tinch fokus' },
                    ] as { id: StudioCameraMove; label: string }[]
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onUpdateBeat({ cameraMove: cam.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        selectedBeat.cameraMove === cam.id
                          ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300 font-semibold'
                          : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {tab === 'style' && (
          <>
            {/* Visual 14-Template Instant Switcher */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Video Shabloni (20 ta)
                </span>
                <span className="text-[10px] font-semibold text-emerald-400">
                  {getStudioTemplate(project.templateId).name}
                </span>
              </div>
              <TemplateGallery
                compact
                selectedId={project.templateId || 'cinema-3d'}
                onSelect={(id) => {
                  if (id === 'auto') return;
                  const tpl = getStudioTemplate(id as StudioTemplateId);
                  onUpdateProject((p) => ({
                    ...p,
                    templateId: tpl.id,
                    themeId: tpl.themeId,
                    palette: tpl.palette,
                    hero3dKind: tpl.hero3dKind,
                    cinematicLook: tpl.cinematicLook,
                    captionStyle: tpl.captionStyle,
                    bgMusicPreset: tpl.bgMusicPreset,
                    beats: p.beats.map((b) => ({ ...b, transition: tpl.defaultTransition })),
                  }));
                }}
              />
            </section>

            {/* Palette Swatch Grid */}
            <section className="space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Rang palitrasi
              </span>
              <div className="grid grid-cols-1 gap-1.5">
                {Object.entries(STUDIO_THEME_PRESETS).map(([id, preset]) => {
                  const active = project.themeId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onUpdateProject((p) => ({ ...p, themeId: id, palette: preset.palette }))
                      }
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                        active
                          ? 'bg-emerald-500/10 border-emerald-500/70 text-white'
                          : 'bg-[#161922] border-[#232836] text-slate-300 hover:border-[#363e54]'
                      }`}
                    >
                      <span className="text-xs font-semibold">{preset.name}</span>
                      <div className="flex items-center gap-1">
                        <span
                          className="w-4 h-4 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.palette.ground }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.palette.accent }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.palette.ink }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3D Hero Object Grid */}
            <section className="space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                3D Fon haykali
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {HERO_3D_ITEMS.map((item) => {
                  const active = project.hero3dKind === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onUpdateProject((p) => ({ ...p, hero3dKind: item.value }))}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300'
                          : 'bg-[#161922] border-[#232836] text-slate-400 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Cinematic Look */}
            <section className="space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Yoritish uslubi
              </span>
              <div className="space-y-1.5">
                {LOOK_ITEMS.map((item) => {
                  const active = project.cinematicLook === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onUpdateProject((p) => ({ ...p, cinematicLook: item.value }))}
                      className={`w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/10 border-emerald-500/70'
                          : 'bg-[#161922] border-[#232836] hover:border-[#343c52]'
                      }`}
                    >
                      <div className={`text-xs font-semibold ${active ? 'text-emerald-300' : 'text-slate-200'}`}>
                        {item.label}
                      </div>
                      <div className="text-[10px] text-slate-400">{item.desc}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Brand Logo & Watermark */}
            <section className="space-y-2.5 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Brend va Watermark
              </span>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Burchak yozuvi (Watermark)</label>
                <input
                  value={project.watermarkText ?? 'ai.iportal.uz'}
                  onChange={(e) => onUpdateProject((p) => ({ ...p, watermarkText: e.target.value }))}
                  placeholder="Bo‘sh qoldirsangiz ko‘rinmaydi"
                  className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>

              {project.userLogoDataUrl && (
                <div className="flex items-center justify-between gap-2 bg-[#0d1016] border border-[#252a38] rounded-lg p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={project.userLogoDataUrl}
                      alt="Brand logo"
                      className="w-8 h-8 rounded object-contain bg-white/5 p-0.5"
                    />
                    <span className="text-[11px] text-slate-300 truncate">Brend logotipi yuklangan</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, userLogoDataUrl: null }))}
                    className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] border border-[#2e3547] text-xs font-semibold text-slate-200 cursor-pointer">
                <Paperclip className="w-3.5 h-3.5 text-emerald-400" />
                <span>{project.userLogoDataUrl ? 'Logotipni almashtirish' : 'Brend logotipi yuklash'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onUploadFile(e, 'brand_logo')}
                />
              </label>
            </section>
          </>
        )}

        {tab === 'audio' && (
          <>
            {/* Voiceover Engine */}
            <section className="space-y-2.5 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  <Mic className="w-3.5 h-3.5 text-amber-400" />
                  <span>Diktor ovozi</span>
                </div>
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {ttsMode === 'device' ? 'Qurilma WASM' : 'Server C'}
                </span>
              </div>

              {onChangeTtsMode && project.language === 'uz' && (
                <div className="grid grid-cols-2 gap-1 bg-[#0b0e14] p-0.5 rounded-lg border border-[#232836]">
                  <button
                    type="button"
                    onClick={() => onChangeTtsMode('device')}
                    className={`py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                      ttsMode === 'device'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Qurilmada (Lokal)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTtsMode('server')}
                    className={`py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                      ttsMode === 'server'
                        ? 'bg-[#222838] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Server (Zaxira)
                  </button>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'uz', label: 'O‘zbek' },
                    { id: 'ru', label: 'Rus' },
                    { id: 'en', label: 'Ingliz' },
                  ] as const
                ).map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, language: lang.id }))}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      project.language === lang.id
                        ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300'
                        : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'male', label: 'Erkak (m1)' },
                    { id: 'female', label: 'Ayol (f1)' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onUpdateProject((p) => ({ ...p, voiceGender: g.id }))}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      project.voiceGender === g.id
                        ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300'
                        : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              {project.language === 'uz' && (
                <div>
                  <span className="block text-[10px] text-slate-400 mb-1">Ovoz ohangi</span>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'reels', label: 'Tezkor Reels' },
                        { id: 'promo', label: 'Promo / Reklama' },
                        { id: 'documentary', label: 'Hujjatli' },
                        { id: 'warm', label: 'Sokin Iliq' },
                      ] as { id: StudioVoiceStyle; label: string }[]
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, voiceStyle: st.id }))}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                          (project.voiceStyle || 'reels') === st.id
                            ? 'bg-amber-500/15 border-amber-400/70 text-amber-300'
                            : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={batchTtsLoading}
                onClick={onRegenerateAllTts}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] disabled:opacity-50 border border-[#2e3547] text-[11px] font-semibold text-amber-300 cursor-pointer"
              >
                {batchTtsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{batchTtsLoading ? 'Barcha ovozlar yaratilmoqda...' : 'Barcha sahnalar ovozini yangilash'}</span>
              </button>
            </section>

            {/* Background Music */}
            <section className="space-y-2.5 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                <Music className="w-3.5 h-3.5 text-violet-400" />
                <span>Fon musiqasi (Avto Ducking)</span>
              </div>

              <div className="space-y-1">
                {MUSIC_ITEMS.map((item) => {
                  const active = !project.bgMusicUrl && (project.bgMusicPreset || 'ambient-modern') === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() =>
                        onUpdateProject((p) => ({
                          ...p,
                          bgMusicPreset: item.value,
                          bgMusicUrl: null,
                          bgMusicTitle: null,
                        }))
                      }
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-violet-500/15 border-violet-500/60'
                          : 'bg-[#0e1118] border-[#232836] hover:border-[#343c52]'
                      }`}
                    >
                      <div className={`text-xs font-semibold ${active ? 'text-violet-200' : 'text-slate-200'}`}>
                        {item.label}
                      </div>
                      <div className="text-[10px] text-slate-400">{item.vibe}</div>
                    </button>
                  );
                })}
              </div>

              {/* Open-License Archive.org CC0 Music Search */}
              <div className="pt-2 border-t border-[#232836] space-y-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-slate-400">
                    Bepul Ochiq Litsenziya (CC0)
                  </span>
                  {project.bgMusicUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((p) => ({ ...p, bgMusicUrl: null, bgMusicTitle: null }))
                      }
                      className="text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Olib tashlash
                    </button>
                  )}
                </div>

                {project.bgMusicUrl && (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 text-[11px] text-emerald-300 truncate">
                    Faol trek: {project.bgMusicTitle || 'Ochiq litsenziyali musiqa'}
                  </div>
                )}

                <div className="flex gap-1.5">
                  <input
                    value={musicQuery}
                    onChange={(e) => setMusicQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSearchOpenMusic();
                      }
                    }}
                    placeholder="Masalan: lofi, piano, cinematic..."
                    className="flex-1 min-w-0 bg-[#0d1016] border border-[#252a38] focus:border-violet-500 rounded-lg px-2 py-1 text-[11px] text-white outline-none"
                  />
                  <button
                    type="button"
                    disabled={musicSearching}
                    onClick={() => handleSearchOpenMusic()}
                    className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-[11px] font-semibold text-violet-200 cursor-pointer shrink-0"
                  >
                    {musicSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Izlash'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {['cinematic', 'lofi', 'ambient', 'electronic', 'acoustic'].map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => {
                        setMusicQuery(mood);
                        handleSearchOpenMusic(mood);
                      }}
                      className="px-2 py-0.5 rounded bg-[#0e1118] hover:bg-[#1a1f2c] border border-[#232836] text-[10px] text-slate-300 capitalize cursor-pointer"
                    >
                      {mood}
                    </button>
                  ))}
                </div>

                {musicResults.length > 0 && (
                  <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                    {musicResults.map((trk) => {
                      const active = project.bgMusicUrl === trk.streamUrl;
                      return (
                        <button
                          key={trk.id}
                          type="button"
                          onClick={() =>
                            onUpdateProject((p) => ({
                              ...p,
                              bgMusicUrl: trk.streamUrl,
                              bgMusicTitle: `${trk.title} (${trk.license})`,
                            }))
                          }
                          className={`w-full text-left px-2 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-200'
                              : 'bg-[#0d1016] border-[#222735] text-slate-300 hover:border-violet-500/40'
                          }`}
                        >
                          <div className="font-semibold truncate">{trk.title}</div>
                          <div className="flex items-center justify-between text-[9px] text-slate-400">
                            <span className="truncate">{trk.creator}</span>
                            <span className="font-mono text-emerald-400 shrink-0 ml-2">
                              {trk.license}
                              {trk.durationSec ? ` · ${trk.durationSec}s` : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {(project.bgMusicUrl || (project.bgMusicPreset || 'ambient-modern') !== 'none') && (
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Musiqa balandligi</span>
                    <span className="font-mono tabular-nums font-bold text-violet-300">
                      {Math.round((project.bgMusicVolume ?? 0.16) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.04}
                    max={0.4}
                    step={0.02}
                    value={project.bgMusicVolume ?? 0.16}
                    onChange={(e) =>
                      onUpdateProject((p) => ({ ...p, bgMusicVolume: parseFloat(e.target.value) }))
                    }
                    className="w-full accent-violet-400 cursor-pointer"
                  />
                </div>
              )}
            </section>

            {/* Captions */}
            <section className="space-y-3 bg-[#161922] border border-[#232836] rounded-xl p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  <Subtitles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Subtitrlar</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject((p) => ({ ...p, captionsEnabled: p.captionsEnabled === false }))
                  }
                  className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                    project.captionsEnabled !== false
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {project.captionsEnabled !== false ? 'Yoqilgan' : 'Olib tashlangan'}
                </button>
              </div>

              {project.captionsEnabled !== false && (
                <div className="space-y-2.5">
                  {/* 9 Creative Styles */}
                  <div className="grid grid-cols-1 gap-1">
                    {(
                      [
                        { id: 'viral-karaoke', label: 'Viral So‘zma-so‘z', desc: 'Tepada urg‘uli so‘z-pop subtitr' },
                        { id: 'figma-highlight', label: 'Figma Ramka', desc: 'Asosiy so‘zda to‘q sariq ramka' },
                        { id: 'karaoke-pill', label: 'Karaoke Yorqin', desc: 'Kapsula ichida faol so‘z' },
                        { id: 'bold-reels', label: 'Reels Qalin Pop', desc: 'TikTok/Reels qora konturli' },
                        { id: 'hormozi-punch', label: 'Hormozi 3-So‘z', desc: 'Katta tezkor dinamik so‘zlar' },
                        { id: 'neon-glow', label: 'Neon Kiber', desc: 'Yorqin nurli urg‘u' },
                        { id: 'typewriter-bar', label: 'Terminal / Kod', desc: 'Monospace yoziluvchi satr' },
                        { id: 'editorial-serif', label: 'Jurnal Serif', desc: 'Kinematografik klassik shrift' },
                        { id: 'minimal-subtitle', label: 'Minimal Kino', desc: 'Sokin shaffof taglavha' },
                      ] as { id: StudioCaptionStyle; label: string; desc: string }[]
                    ).map((cs) => (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, captionStyle: cs.id }))}
                        className={`flex items-center justify-between text-left px-2.5 py-1.5 rounded-lg text-[11px] border cursor-pointer ${
                          (project.captionStyle || 'karaoke-pill') === cs.id
                            ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300 font-semibold'
                            : 'bg-[#0e1118] border-[#242937] text-slate-300 hover:text-white'
                        }`}
                      >
                        <span>{cs.label}</span>
                        <span className="text-[9px] text-slate-500">{cs.desc}</span>
                      </button>
                    ))}
                  </div>

                  {/* Position */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400">Joylashuv</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'top', label: 'Yuqori' },
                          { id: 'center', label: 'Markaz' },
                          { id: 'bottom', label: 'Past' },
                        ] as const
                      ).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() => onUpdateProject((p) => ({ ...p, captionPosition: pos.id }))}
                          className={`py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                            (project.captionPosition || 'bottom') === pos.id
                              ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300'
                              : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Size slider */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Shrift hajmi</span>
                      <span className="font-mono text-slate-200">
                        {Math.round((project.captionScale ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.4}
                      step={0.05}
                      value={project.captionScale ?? 1}
                      onChange={(e) =>
                        onUpdateProject((p) => ({ ...p, captionScale: Number(e.target.value) }))
                      }
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>

                  {/* Highlight Color & Uppercase */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      {[
                        { val: '', title: 'Tema', bg: project.palette.accent },
                        { val: '#facc15', title: 'Sariq', bg: '#facc15' },
                        { val: '#10b981', title: 'Yashil', bg: '#10b981' },
                        { val: '#38bdf8', title: 'Moviy', bg: '#38bdf8' },
                        { val: '#f43f5e', title: 'Pushti', bg: '#f43f5e' },
                        { val: '#ffffff', title: 'Oq', bg: '#ffffff' },
                      ].map((sw) => (
                        <button
                          key={sw.title}
                          type="button"
                          title={sw.title}
                          onClick={() =>
                            onUpdateProject((p) => ({
                              ...p,
                              captionColor: sw.val || undefined,
                            }))
                          }
                          className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                            (project.captionColor || '') === sw.val
                              ? 'border-white scale-115 ring-1 ring-emerald-400'
                              : 'border-white/25'
                          }`}
                          style={{ backgroundColor: sw.bg }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((p) => ({
                          ...p,
                          captionUppercase: !p.captionUppercase,
                        }))
                      }
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                        project.captionUppercase
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                          : 'bg-[#0e1118] border-[#242937] text-slate-400 hover:text-white'
                      }`}
                    >
                      AA
                    </button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
