'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Copy,
  Film,
  Grid3X3,
  Layers,
  LayoutGrid,
  MapPin,
  Mic,
  Monitor,
  Music,
  Plus,
  Quote,
  Scissors,
  Share2,
  Sparkles,
  SplitSquareHorizontal,
  Terminal,
  Timer,
  Trash2,
  Type,
  BarChart3,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  Volume2,
} from 'lucide-react';
import type {
  StudioBeat,
  StudioBeatArchetype,
  StudioProject,
  StudioTransition,
} from '@/lib/studio/types';
import { STUDIO_TEMPLATES, getStudioTemplate } from '@/lib/studio/templates';
import { getTemplateLibraryItems, type TemplateScenePreset } from '@/lib/studio/templateStarters';

export interface TimelineBeatSpan {
  beat: StudioBeat;
  idx: number;
  start: number;
  end: number;
}

interface StudioTimelineProps {
  project: StudioProject;
  beatSpans: TimelineBeatSpan[];
  totalDuration: number;
  currentTime: number;
  selectedBeatIdx: number;
  onSeek: (tSec: number) => void;
  onSelectBeat: (idx: number) => void;
  onResizeBeatDuration: (idx: number, nextDuration: number) => void;
  onChangeBeatTransition: (idx: number, transition: StudioTransition) => void;
  onAddScene: (archetype: StudioBeatArchetype) => void;
  onAddTemplateItem?: (preset: TemplateScenePreset) => void;
  onSplitAtPlayhead: () => void;
  onDuplicateBeat: (idx: number) => void;
  onMoveBeat: (idx: number, dir: -1 | 1) => void;
  onDeleteBeat: (idx: number) => void;
  onRegenerateTtsForBeat: (idx: number) => void;
  ttsLoadingBeatId: string | null;
}

const TRANSITION_LABELS: { id: StudioTransition; label: string }[] = [
  { id: 'whip', label: 'Whip (Tez surish)' },
  { id: 'colour-flood', label: 'Rang to‘lqini' },
  { id: 'iris', label: 'Iris (Doira)' },
  { id: 'blur-swap', label: 'Fokus almashuv' },
];

const ADD_SCENE_OPTIONS: {
  archetype: StudioBeatArchetype;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { archetype: 'hero_3d_title', label: '3D Sarlavha', desc: 'Katta kirish / bob sarlavhasi', icon: Type },
  { archetype: 'pain_cards_fan', label: '3D Kartalar', desc: 'Muammo va og‘riq kartalari', icon: AlertTriangle },
  { archetype: 'bento_stack_grid', label: 'Bento Setka', desc: '4–6 ta imkoniyatlar panjarasi', icon: LayoutGrid },
  { archetype: 'strikethrough_compare', label: 'Taqqos ×/✓', desc: 'Chizib tashlanadigan eski vs yangi', icon: SplitSquareHorizontal },
  { archetype: 'terminal_typing', label: 'Terminal', desc: 'Jonli kod va buyruq yozilishi', icon: Terminal },
  { archetype: 'matrix_nodes', label: 'Matritsa', desc: 'Faol ekspert tugunlar panjarasi', icon: Grid3X3 },
  { archetype: 'social_cta_card', label: 'Ijtimoiy CTA', desc: 'Saqlash, izoh kalit so‘zi va havola', icon: Share2 },
  { archetype: 'photo_story_card', label: 'Rasm sahnasi', desc: 'Katta kadr + matn qatlami', icon: ImageIcon },
  { archetype: 'website_showcase', label: 'Sayt vitrinasi', desc: '3D telefon/brauzerda jonli scroll', icon: Monitor },
  { archetype: 'bento_metrics', label: 'Statistika', desc: '2–3 ta asosiy raqam kartasi', icon: BarChart3 },
  { archetype: 'timeline_steps', label: 'Bosqichlar', desc: 'Ketma-ket 1–2–3 qadamlar', icon: Layers },
  { archetype: 'map_route_flow', label: 'Xarita marshruti', desc: 'Yo‘nalish va bekatlar', icon: MapPin },
  { archetype: 'comparison_split', label: 'Taqqoslash', desc: 'A vs B ikki ustunli tahlil', icon: SplitSquareHorizontal },
  { archetype: 'countdown_hook', label: 'Taymer / Fokus', desc: 'Katta raqamli halqa', icon: Timer },
  { archetype: 'kinetic_quote', label: 'Iqtibos', desc: 'Kinetik matn kartasi', icon: Quote },
  { archetype: 'brand_logo_outro', label: 'Yakuniy CTA', desc: 'Brend va chaqiruv sahnasi', icon: Sparkles },
];

function archetypeBadgeLabel(arch: StudioBeatArchetype): string {
  switch (arch) {
    case 'hero_3d_title':
      return '3D Sarlavha';
    case 'photo_story_card':
      return 'Rasm';
    case 'video_clip':
      return 'Video Klip';
    case 'website_showcase':
      return 'Sayt 3D';
    case 'map_route_flow':
      return 'Xarita';
    case 'isometric_stack':
      return 'Izometrik';
    case 'timeline_steps':
      return 'Bosqichlar';
    case 'bento_metrics':
      return 'Statistika';
    case 'countdown_hook':
      return 'Taymer';
    case 'comparison_split':
      return 'Taqqoslash';
    case 'kinetic_quote':
      return 'Iqtibos';
    case 'brand_logo_outro':
      return 'Yakuniy';
    case 'pain_cards_fan':
      return '3D Kartalar';
    case 'bento_stack_grid':
      return 'Bento Setka';
    case 'strikethrough_compare':
      return 'Taqqos ×/✓';
    case 'terminal_typing':
      return 'Terminal';
    case 'matrix_nodes':
      return 'Matritsa';
    case 'social_cta_card':
      return 'Ijtimoiy CTA';
    default:
      return 'Sahna';
  }
}

function waveformBarsForBeat(seedStr: string, count: number): number[] {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) % 9973;
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const v = Math.abs(Math.sin(seed + i * 0.72) * 0.65 + Math.cos(seed * 0.3 + i * 1.4) * 0.35);
    bars.push(Math.max(18, Math.min(92, Math.round(v * 100))));
  }
  return bars;
}

export const StudioTimeline: React.FC<StudioTimelineProps> = ({
  project,
  beatSpans,
  totalDuration,
  currentTime,
  selectedBeatIdx,
  onSeek,
  onSelectBeat,
  onResizeBeatDuration,
  onChangeBeatTransition,
  onAddScene,
  onAddTemplateItem,
  onSplitAtPlayhead,
  onDuplicateBeat,
  onMoveBeat,
  onDeleteBeat,
  onRegenerateTtsForBeat,
  ttsLoadingBeatId,
}) => {
  const [pxPerSec, setPxPerSec] = useState(64);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addMenuTab, setAddMenuTab] = useState<'archetypes' | 'presets'>('presets');
  const [presetTemplateFilter, setPresetTemplateFilter] = useState<string>('all');
  const [openTransitionIdx, setOpenTransitionIdx] = useState<number | null>(null);
  const tracksScrollRef = useRef<HTMLDivElement | null>(null);
  const templateLibrary = useMemo(() => getTemplateLibraryItems(), []);
  const filteredPresets = useMemo(() => {
    if (presetTemplateFilter === 'all') return templateLibrary;
    return templateLibrary.filter((item) => item.templateId === presetTemplateFilter);
  }, [templateLibrary, presetTemplateFilter]);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  const timelineWidth = Math.max(640, Math.ceil((totalDuration + 1) * pxPerSec));
  const playheadX = Math.max(0, Math.min(timelineWidth, currentTime * pxPerSec));

  const ticks = useMemo(() => {
    const step = pxPerSec < 48 ? 2 : 1;
    const arr: number[] = [];
    for (let s = 0; s <= Math.ceil(totalDuration) + 1; s += step) {
      arr.push(s);
    }
    return arr;
  }, [totalDuration, pxPerSec]);

  const scrubFromClientX = (clientX: number) => {
    if (!rulerRef.current) return;
    const rect = rulerRef.current.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    const t = Math.max(0, Math.min(totalDuration, x / pxPerSec));
    onSeek(t);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => scrubFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleEdgeTrimStart = (
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    initialDur: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const nextDur = Math.max(1.6, Math.min(15, Number((initialDur + dx / pxPerSec).toFixed(1))));
      onResizeBeatDuration(idx, nextDur);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const canSplit = useMemo(() => {
    const active = beatSpans.find((s) => currentTime >= s.start && currentTime < s.end);
    if (!active) return false;
    return currentTime - active.start >= 0.8 && active.end - currentTime >= 0.8;
  }, [beatSpans, currentTime]);

  const bgMusicLabel =
    project.bgMusicPreset === 'epic-cinema'
      ? 'Epik Kino'
      : project.bgMusicPreset === 'energetic-beat'
      ? 'Energetik Beat'
      : project.bgMusicPreset === 'warm-acoustic'
      ? 'Iliq Akustik'
      : project.bgMusicPreset === 'ambient-modern'
      ? 'Zamonaviy Ambient'
      : 'Musiqasiz';

  return (
    <footer className="shrink-0 border-t border-[#232733] bg-[#0f1117] flex flex-col select-none">
      {/* Timeline Action Toolbar */}
      <div className="h-9 px-3 border-b border-[#1d212c] bg-[#12151d] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 relative">
          <div className="relative">
            <button
              type="button"
              onClick={() => setAddMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Sahna qo‘shish</span>
            </button>

            {addMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setAddMenuOpen(false)}
                />
                <div className="absolute bottom-full left-0 mb-2 w-80 bg-[#161922] border border-[#2a3040] rounded-xl shadow-2xl p-2 z-40 flex flex-col gap-1.5 max-h-96">
                  {onAddTemplateItem && (
                    <div className="grid grid-cols-2 gap-1 bg-[#0f1117] p-1 rounded-lg border border-[#232836] shrink-0">
                      <button
                        type="button"
                        onClick={() => setAddMenuTab('presets')}
                        className={`py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                          addMenuTab === 'presets'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Shablon itemlari ({templateLibrary.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddMenuTab('archetypes')}
                        className={`py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                          addMenuTab === 'archetypes'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Oddiy maketlar
                      </button>
                    </div>
                  )}

                  {addMenuTab === 'presets' && onAddTemplateItem ? (
                    <>
                      <select
                        value={presetTemplateFilter}
                        onChange={(e) => setPresetTemplateFilter(e.target.value)}
                        className="w-full bg-[#0d1016] border border-[#252a38] rounded-lg px-2 py-1 text-[10px] font-semibold text-slate-200 outline-none shrink-0"
                      >
                        <option value="all">Barcha shablonlar (20 ta)</option>
                        {STUDIO_TEMPLATES.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name}
                          </option>
                        ))}
                      </select>
                      <div className="overflow-y-auto space-y-1 pr-0.5">
                        {filteredPresets.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onAddTemplateItem(item);
                              setAddMenuOpen(false);
                            }}
                            className="w-full flex items-start gap-2 px-2 py-1.5 rounded-lg hover:bg-[#222736] text-left transition-colors cursor-pointer border border-transparent hover:border-[#2e3547]"
                          >
                            <span
                              className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                              style={{ backgroundColor: item.accentColor }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-bold text-emerald-400 truncate">
                                  {item.templateName}
                                </span>
                                <span className="text-[9px] font-mono text-slate-500 shrink-0">
                                  {archetypeBadgeLabel(item.beat.archetype)}
                                </span>
                              </div>
                              <div className="text-[11px] font-semibold text-slate-100 truncate">
                                {item.beat.headline}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {item.beat.subline}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="overflow-y-auto grid grid-cols-1 gap-0.5">
                      {ADD_SCENE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.archetype}
                            type="button"
                            onClick={() => {
                              onAddScene(opt.archetype);
                              setAddMenuOpen(false);
                            }}
                            className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[#222736] text-left transition-colors cursor-pointer"
                          >
                            <div className="w-7 h-7 rounded-lg bg-[#1d2230] border border-[#2c3345] flex items-center justify-center text-emerald-400 shrink-0">
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-100 leading-tight">
                                {opt.label}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">{opt.desc}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="h-4 w-px bg-[#242834] mx-1" />

          <button
            type="button"
            disabled={!canSplit}
            onClick={onSplitAtPlayhead}
            title="Playhead turgan joydan sahnani ikkiga bo‘lish"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#191d28] hover:bg-[#222838] disabled:opacity-35 text-[11px] font-medium text-slate-200 border border-[#262c3b] cursor-pointer"
          >
            <Scissors className="w-3 h-3 text-slate-300" />
            <span className="hidden sm:inline">Bo‘lish</span>
          </button>

          <button
            type="button"
            onClick={() => onDuplicateBeat(selectedBeatIdx)}
            title="Tanlangan sahnani nusxalash"
            className="p-1.5 rounded-lg bg-[#191d28] hover:bg-[#222838] text-slate-300 border border-[#262c3b] cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>

          <button
            type="button"
            disabled={selectedBeatIdx <= 0}
            onClick={() => onMoveBeat(selectedBeatIdx, -1)}
            title="Chapga surish"
            className="p-1.5 rounded-lg bg-[#191d28] hover:bg-[#222838] disabled:opacity-35 text-slate-300 border border-[#262c3b] cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
          </button>

          <button
            type="button"
            disabled={selectedBeatIdx >= project.beats.length - 1}
            onClick={() => onMoveBeat(selectedBeatIdx, 1)}
            title="O‘ngga surish"
            className="p-1.5 rounded-lg bg-[#191d28] hover:bg-[#222838] disabled:opacity-35 text-slate-300 border border-[#262c3b] cursor-pointer"
          >
            <ArrowRight className="w-3 h-3" />
          </button>

          <button
            type="button"
            disabled={project.beats.length <= 1}
            onClick={() => onDeleteBeat(selectedBeatIdx)}
            title="Tanlangan sahnani o‘chirish"
            className="p-1.5 rounded-lg bg-[#191d28] hover:bg-rose-500/20 hover:text-rose-400 disabled:opacity-35 text-slate-300 border border-[#262c3b] cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline text-[11px] font-mono tabular-nums text-slate-400">
            {project.beats.length} sahna · {totalDuration.toFixed(1)}s
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.max(36, z - 12))}
              className="p-1 rounded hover:bg-[#222736] text-slate-400 hover:text-white cursor-pointer"
              title="Kichiklashtirish"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={36}
              max={120}
              step={4}
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              aria-label="Timeline masshtabi"
              className="w-16 sm:w-20 accent-emerald-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.min(120, z + 12))}
              className="p-1 rounded hover:bg-[#222736] text-slate-400 hover:text-white cursor-pointer"
              title="Kattalashtirish"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Track Timeline Grid: Left Track Headers + Scrollable Track Lanes */}
      <div className="flex min-h-[168px] max-h-[210px] overflow-hidden">
        {/* Track Labels Column */}
        <div className="w-20 sm:w-24 shrink-0 border-r border-[#1f2330] bg-[#11131a] flex flex-col text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <div className="h-6 border-b border-[#1d212c] flex items-center px-2.5 text-[9px] font-mono">
            VAQT
          </div>
          <div className="h-[62px] border-b border-[#1d212c] flex items-center gap-1.5 px-2.5 text-slate-300">
            <Film className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>V1</span>
          </div>
          <div className="h-[42px] border-b border-[#1d212c] flex items-center gap-1.5 px-2.5 text-amber-400/90">
            <Mic className="w-3 h-3 shrink-0" />
            <span>A1</span>
          </div>
          <div className="h-[34px] flex items-center gap-1.5 px-2.5 text-violet-400/90">
            <Music className="w-3 h-3 shrink-0" />
            <span>M1</span>
          </div>
        </div>

        {/* Scrollable Tracks Area */}
        <div ref={tracksScrollRef} className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#0c0e13]">
          <div className="relative" style={{ width: `${timelineWidth}px` }}>
            {/* Time Ruler (Click & Drag to Scrub) */}
            <div
              ref={rulerRef}
              onPointerDown={handleRulerPointerDown}
              className="h-6 border-b border-[#1f2330] bg-[#12151d] relative cursor-ew-resize"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  style={{ left: `${sec * pxPerSec}px` }}
                >
                  <span className="text-[9px] font-mono tabular-nums text-slate-500 pl-1 pt-0.5">
                    {sec}s
                  </span>
                  <div className="w-px h-1.5 bg-[#2d3345]" />
                </div>
              ))}
            </div>

            {/* Track V1: Visual Scenes */}
            <div className="h-[62px] border-b border-[#1b1f2a] relative flex items-center py-1.5">
              {beatSpans.map(({ beat, idx, start, end }) => {
                const dur = end - start;
                const widthPx = Math.max(48, dur * pxPerSec - 2);
                const leftPx = start * pxPerSec;
                const isSelected = idx === selectedBeatIdx;
                const isPlayingBeat = currentTime >= start && currentTime < end;

                return (
                  <React.Fragment key={beat.id}>
                    <div
                      onClick={() => onSelectBeat(idx)}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      className={`absolute top-1.5 bottom-1.5 rounded-lg border overflow-hidden cursor-pointer transition-colors group ${
                        isSelected
                          ? 'bg-[#1b242c] border-emerald-400 ring-1 ring-emerald-400/40 z-10'
                          : isPlayingBeat
                          ? 'bg-[#191d29] border-slate-500'
                          : 'bg-[#161923] border-[#262b3a] hover:border-[#3c455c]'
                      }`}
                    >
                      {/* Top Accent Strip */}
                      <div
                        className="h-1 w-full"
                        style={{
                          backgroundColor: isSelected ? '#10b981' : project.palette.accent,
                          opacity: isSelected ? 1 : 0.55,
                        }}
                      />
                      <div className="px-2 py-1 flex items-center gap-1.5 h-[calc(100%-4px)]">
                        {beat.imageDataUrl && (
                          <img
                            src={beat.imageDataUrl}
                            alt=""
                            className="w-7 h-7 rounded object-cover shrink-0 border border-white/10"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 text-[9px] text-slate-400 leading-none mb-0.5">
                            <span className="font-mono font-bold text-emerald-400">#{idx + 1}</span>
                            <span className="truncate">
                              {beat.templateId && beat.templateId !== project.templateId
                                ? `${getStudioTemplate(beat.templateId).name.split(' ')[0]} · ${archetypeBadgeLabel(beat.archetype)}`
                                : archetypeBadgeLabel(beat.archetype)}
                            </span>
                            <span className="font-mono tabular-nums shrink-0">{dur.toFixed(1)}s</span>
                          </div>
                          <p className="text-[11px] font-semibold text-slate-100 truncate leading-tight">
                            {beat.headline || beat.kicker || 'Sahna'}
                          </p>
                        </div>
                      </div>

                      {/* Right Edge Trim Handle */}
                      <div
                        onPointerDown={(e) => handleEdgeTrimStart(e, idx, dur)}
                        title="Davomiylikni cho‘zish yoki qisqartirish"
                        className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize bg-transparent hover:bg-emerald-400/60 transition-colors"
                      />
                    </div>

                    {/* Inline Transition Diamond Between Clips */}
                    {idx > 0 && (
                      <div
                        style={{ left: `${leftPx - 9}px` }}
                        className="absolute top-1/2 -translate-y-1/2 z-20"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenTransitionIdx((cur) => (cur === idx ? null : idx));
                          }}
                          title={`O‘tish effekti: ${beat.transition}`}
                          className={`w-[18px] h-[18px] rotate-45 rounded-[3px] border flex items-center justify-center transition-all cursor-pointer ${
                            openTransitionIdx === idx
                              ? 'bg-emerald-500 border-emerald-300 text-slate-950 scale-110'
                              : 'bg-[#1a1f2b] border-[#384156] hover:border-emerald-400 text-slate-300'
                          }`}
                        >
                          <span className="-rotate-45 text-[8px] font-black leading-none">T</span>
                        </button>

                        {openTransitionIdx === idx && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setOpenTransitionIdx(null)}
                            />
                            <div className="absolute bottom-7 left-1/2 -translate-x-1/2 w-40 bg-[#171b26] border border-[#2d3448] rounded-xl shadow-2xl p-1 z-40">
                              <div className="px-2 py-1 text-[9px] font-bold uppercase text-slate-400">
                                O‘tish effekti
                              </div>
                              {TRANSITION_LABELS.map((tr) => (
                                <button
                                  key={tr.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onChangeBeatTransition(idx, tr.id);
                                    setOpenTransitionIdx(null);
                                  }}
                                  className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                                    beat.transition === tr.id
                                      ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                                      : 'text-slate-300 hover:bg-[#23293a]'
                                  }`}
                                >
                                  {tr.label}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Track A1: Voiceover / TTS Waveform Track */}
            <div className="h-[42px] border-b border-[#1b1f2a] relative">
              {beatSpans.map(({ beat, idx, start, end }) => {
                const dur = end - start;
                const audioDur = beat.audioDataUrl
                  ? Math.min(dur, beat.audioDurationSec || dur * 0.85)
                  : dur;
                const widthPx = Math.max(36, audioDur * pxPerSec - 4);
                const leftPx = start * pxPerSec + 2;
                const hasAudio = Boolean(beat.audioDataUrl);
                const isLoading = ttsLoadingBeatId === beat.id;
                const barCount = Math.max(8, Math.min(48, Math.floor(widthPx / 5)));
                const bars = waveformBarsForBeat(beat.id + beat.narration, barCount);

                return (
                  <div
                    key={`a1-${beat.id}`}
                    onClick={() => {
                      onSelectBeat(idx);
                      if (!hasAudio && beat.narration.trim() && !isLoading) {
                        onRegenerateTtsForBeat(idx);
                      }
                    }}
                    style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    title={
                      hasAudio
                        ? `Diktor ovozi: "${beat.narration}"`
                        : 'Diktor ovozi yo‘q — yaratish uchun bosing'
                    }
                    className={`absolute top-1.5 bottom-1.5 rounded-md border px-1.5 flex items-center gap-1 overflow-hidden cursor-pointer transition-colors ${
                      hasAudio
                        ? 'bg-amber-500/12 border-amber-500/35 hover:border-amber-400/70'
                        : 'bg-[#141720] border-dashed border-[#272d3d] hover:border-slate-500'
                    }`}
                  >
                    {hasAudio ? (
                      <div className="w-full h-full flex items-center gap-[2px] py-1">
                        {bars.map((h, bi) => (
                          <div
                            key={bi}
                            className="flex-1 bg-amber-400/75 rounded-full min-w-[1.5px]"
                            style={{ height: `${h}%` }}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="text-[9px] text-slate-500 truncate">
                        {isLoading ? 'Ovoz yaratilmoqda...' : beat.narration.trim() ? '+ TTS yaratish' : 'Ovozsiz'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Track M1: Background Music Bed */}
            <div className="h-[34px] relative">
              {project.bgMusicPreset && project.bgMusicPreset !== 'none' ? (
                <div
                  style={{ width: `${Math.max(80, totalDuration * pxPerSec)}px` }}
                  className="absolute top-1.5 bottom-1.5 left-0 rounded-md bg-violet-500/15 border border-violet-500/35 px-2.5 flex items-center justify-between text-[10px] text-violet-300 font-medium"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Volume2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{bgMusicLabel} · Avto Ducking</span>
                  </span>
                  <span className="font-mono tabular-nums text-[9px] text-violet-300/80 shrink-0">
                    {Math.round((project.bgMusicVolume ?? 0.16) * 100)}%
                  </span>
                </div>
              ) : (
                <div className="h-full flex items-center px-3 text-[10px] text-slate-600">
                  Fon musiqasi o‘chirilgan — O‘ng panel → Audio bo‘limidan qo‘shing
                </div>
              )}
            </div>

            {/* Continuous Global Playhead Needle */}
            <div
              className="absolute top-0 bottom-0 w-px bg-emerald-400 pointer-events-none z-30 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
              style={{ left: `${playheadX}px` }}
            >
              <div className="w-2.5 h-2.5 -ml-[4.5px] -mt-0.5 bg-emerald-400 rotate-45 rounded-[2px] shadow" />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
