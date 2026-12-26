'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronLeft,
  Clapperboard,
  Download,
  Grid,
  Loader2,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Redo2,
  Repeat,
  SkipBack,
  SkipForward,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { VideoAspectRatio } from '@/lib/ai/videoService';
import {
  getDimensionsForAspect,
  type StudioBeat,
  type StudioBeatArchetype,
  type StudioImageRole,
  type StudioProject,
  type StudioTransition,
} from '@/lib/studio/types';
import { StudioCanvasCompositor } from '@/lib/studio/clientRenderer';
import { StudioAudioPreviewEngine } from '@/lib/studio/clientAudioPreview';
import {
  isClientGapiringSupported,
  synthesizeProjectVoicesOnDevice,
  synthesizeUzbekSpeechOnDevice,
} from '@/lib/studio/clientGapiringTts';
import {
  extractFilesFromClipboard,
  getStudioAuthHeaders,
  readBrowserFileForStudio,
  type ParsedStudioFile,
} from '@/lib/studio/clientMediaHelper';
import { StudioTimeline, type TimelineBeatSpan } from './studio/StudioTimeline';
import { StudioInspector } from './studio/StudioInspector';
import type { TemplateScenePreset } from '@/lib/studio/templateStarters';
import { StudioLeftDock } from './studio/StudioLeftDock';
import { StudioExportModal } from './studio/StudioExportModal';

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

function buildDefaultBeat(archetype: StudioBeatArchetype): StudioBeat {
  const id = `beat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  return {
    id,
    role: archetype === 'brand_logo_outro' ? 'endcard' : archetype === 'hero_3d_title' ? 'hook' : 'reveal',
    archetype,
    durationSec: 3.6,
    transition: 'whip',
    cameraMove: 'orbit-right',
    kicker:
      archetype === 'brand_logo_outro' || archetype === 'social_cta_card'
        ? 'YAKUNIY CHAQIRUV'
        : archetype === 'website_showcase'
        ? 'JONLI SAYT'
        : archetype === 'pain_cards_fan'
        ? 'MUAMMO'
        : archetype === 'bento_stack_grid'
        ? 'IMKONIYATLAR'
        : archetype === 'strikethrough_compare'
        ? 'FARQI'
        : archetype === 'terminal_typing'
        ? 'AMALDA'
        : archetype === 'matrix_nodes'
        ? 'TIZIM'
        : 'YANGI SAHNA',
    headline:
      archetype === 'website_showcase'
        ? 'Saytingiz 3D vitrinada'
        : archetype === 'pain_cards_fan'
        ? 'Hali ham eski usuldasiz?'
        : archetype === 'bento_stack_grid'
        ? 'Kerakli hamma vosita'
        : archetype === 'strikethrough_compare'
        ? 'Eski usul va Yangi standart'
        : archetype === 'terminal_typing'
        ? 'Bir buyruq bilan tayyor'
        : archetype === 'matrix_nodes'
        ? 'Faqat kerakli tugunlar yonadi'
        : archetype === 'social_cta_card'
        ? 'O‘zingiz sinab ko‘ring'
        : archetype === 'bento_metrics'
        ? 'Asosiy ko‘rsatkichlar'
        : archetype === 'map_route_flow'
        ? 'Asosiy yo‘nalish'
        : archetype === 'comparison_split'
        ? 'Oldin va Keyin'
        : archetype === 'countdown_hook'
        ? 'Asosiy natija'
        : archetype === 'brand_logo_outro'
        ? 'Bugunoq boshlang'
        : 'Yangi sahna sarlavhasi',
    ...(archetype === 'bento_stack_grid'
      ? { headlineAccent: 'Hammasi bitta joyda.' }
      : archetype === 'social_cta_card'
      ? { headlineAccent: 'Izohda START yozing.' }
      : {}),
    polarity: archetype === 'matrix_nodes' ? 'light' : 'dark',
    subline:
      archetype === 'brand_logo_outro' || archetype === 'social_cta_card'
        ? 'ai.iportal.uz'
        : archetype === 'website_showcase'
        ? 'Real interfeys va qulay navigatsiya'
        : 'Matnni o‘ng paneldan tahrirlang.',
    narration: 'Yangi sahna uchun diktor matni.',
    ...(archetype === 'pain_cards_fan'
      ? {
          bentoCards: [
            { icon: 'zap', title: 'Sekin jarayon', subtitle: 'Ko‘p qo‘l mehnati talab qiladi', badge: 'SEKIN', bad: true },
            { icon: 'chart', title: 'Ortiqcha xarajat', subtitle: 'Bir nechta pullik obuna', badge: 'QIMMAT', bad: true },
            { icon: 'shield', title: 'Tarqoq tizim', subtitle: 'Nazorat qilish murakkab', badge: 'XATO', bad: true },
          ],
        }
      : {}),
    ...(archetype === 'bento_stack_grid'
      ? {
          bentoCards: [
            { icon: 'globe', title: 'Ochiq kirish', subtitle: 'Har qanday qurilmadan ishlaydi', badge: 'LIVE' },
            { icon: 'zap', title: 'Tezkor ijro', subtitle: 'Soniyalarda tayyor natija', badge: 'FAST' },
            { icon: 'code', title: 'Toza tuzilma', subtitle: 'Zamonaviy oqim', badge: 'API' },
            { icon: 'spark', title: 'Avto sifat', subtitle: 'Qo‘shimcha sozlashsiz', badge: 'PRO' },
          ],
        }
      : {}),
    ...(archetype === 'bento_metrics'
      ? {
          metrics: [
            { value: '100%', label: 'Sifat', note: 'Tekshirilgan natija' },
            { value: '3x', label: 'Tezlik', note: 'Samarali jarayon' },
            { value: '24/7', label: 'Tayyor', note: 'Doimiy ishlash' },
          ],
        }
      : {}),
    ...(archetype === 'isometric_stack' || archetype === 'timeline_steps'
      ? {
          steps: [
            { step: '01', title: 'Birinchi qadam', detail: 'Asosiy g‘oya va reja' },
            { step: '02', title: 'Ikkinchi qadam', detail: 'Amaliy ijro bosqichi' },
            { step: '03', title: 'Natija', detail: 'Kutilgan yakuniy samara' },
          ],
        }
      : {}),
    ...(archetype === 'map_route_flow'
      ? {
          stops: [
            { tag: '01 · Start', name: 'Toshkent', fact: 'Boshlang‘ich nuqta' },
            { tag: '02 · Markaz', name: 'Samarqand', fact: 'Asosiy bekat' },
            { tag: '03 · Manzil', name: 'Buxoro', fact: 'Yakuniy bekat' },
          ],
        }
      : {}),
    ...(archetype === 'comparison_split' || archetype === 'strikethrough_compare'
      ? {
          comparison: {
            leftTitle: 'Avvalgi usul',
            leftPoints: ['Sekin va murakkab', 'Tarqoq ko‘rinish'],
            rightTitle: 'Yangi usul',
            rightPoints: ['Soniyalarda tayyor', 'Professional sifat'],
          },
        }
      : {}),
    ...(archetype === 'terminal_typing'
      ? {
          terminalLines: [
            '$ npx iportal-studio@latest init',
            '› Modullar yuklanmoqda...',
            '✓ Tayyor → ai.iportal.uz',
          ],
        }
      : {}),
    ...(archetype === 'matrix_nodes'
      ? {
          matrixConfig: {
            total: 24,
            active: 6,
            label: '6 / 24 tugun faol',
            nodePrefix: 'MOD',
          },
        }
      : {}),
    ...(archetype === 'social_cta_card'
      ? {
          ctaKeyword: 'START',
          ctaUrl: 'ai.iportal.uz',
          footnote: 'Izohda "START" yozing → havola darhol keladi',
        }
      : {}),
    ...(archetype === 'countdown_hook'
      ? {
          countdown: { number: '30', unit: 'SONIYA', label: 'Asosiy natija' },
        }
      : {}),
  };
}

export const VideoStudioWorkspace: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [project, setProject] = useState<StudioProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedBeatIdx, setSelectedBeatIdx] = useState(0);

  // Panel Visibility & Mobile Pane
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobilePane, setMobilePane] = useState<'stage' | 'director' | 'inspector'>('stage');

  // Monitor & Playback Controls
  const [showSafeGuides, setShowSafeGuides] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 1.5>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioMuted, setAudioMuted] = useState(false);

  // Undo / Redo
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const historyPastRef = useRef<StudioProject[]>([]);
  const historyFutureRef = useRef<StudioProject[]>([]);

  // Save, Toast & Export Modal
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Media & TTS Loading States
  const [ttsLoadingBeatId, setTtsLoadingBeatId] = useState<string | null>(null);
  const [batchTtsLoading, setBatchTtsLoading] = useState(false);
  const [ttsMode, setTtsMode] = useState<'device' | 'server'>('server');
  const [clientTtsStatus, setClientTtsStatus] = useState<{ pct: number; stage: string } | null>(null);
  const [aiMediaLoading, setAiMediaLoading] = useState<string | null>(null);
  const autoTtsTriggeredRef = useRef(false);

  // Left Dock AI Director Chat
  const [assistInput, setAssistInput] = useState('');
  const [assistAttachment, setAssistAttachment] = useState<ParsedStudioFile | null>(null);
  const [assistAttachmentRole, setAssistAttachmentRole] = useState<StudioImageRole>('auto');
  const [assistSending, setAssistSending] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);
  const [assistWebSearch, setAssistWebSearch] = useState(true);

  // Refs
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageFrameRef = useRef<HTMLDivElement | null>(null);
  const compositorRef = useRef<StudioCanvasCompositor | null>(null);
  const audioPreviewRef = useRef<StudioAudioPreviewEngine | null>(null);
  const playTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  // Load project
  useEffect(() => {
    let active = true;
    fetch(`/api/v1/videos/studio/${projectId}`, { headers: getStudioAuthHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (!d.success || !d.project) {
          setLoadError(d.error || 'Loyiha topilmadi.');
          return;
        }
        setProject(d.project);
      })
      .catch((err) => {
        if (active) setLoadError(err?.message || 'Yuklashda xatolik yuz berdi.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const beatSpans: TimelineBeatSpan[] = useMemo(() => {
    if (!project) return [];
    let t = 0;
    return project.beats.map((beat, idx) => {
      const dur = Math.max(1.5, Number(beat.durationSec) || 3.5);
      const span = { beat, idx, start: t, end: t + dur };
      t += dur;
      return span;
    });
  }, [project]);

  const totalDuration = useMemo(() => {
    if (!beatSpans.length) return 0;
    return Number(beatSpans[beatSpans.length - 1].end.toFixed(2));
  }, [beatSpans]);

  const drawSingleFrame = useCallback(
    (tSec: number) => {
      if (!project || !previewCanvasRef.current) return;
      if (!compositorRef.current) {
        compositorRef.current = new StudioCanvasCompositor();
      }
      const canvas = previewCanvasRef.current;
      if (canvas.width !== project.width || canvas.height !== project.height) {
        canvas.width = project.width;
        canvas.height = project.height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      compositorRef.current.renderFrame(ctx, project, tSec, showSafeGuides);
    },
    [project, showSafeGuides]
  );

  useEffect(() => {
    if (!project) return;
    if (!compositorRef.current) {
      compositorRef.current = new StudioCanvasCompositor();
    }
    let mounted = true;
    compositorRef.current.preloadAssets(project).then(() => {
      if (mounted) drawSingleFrame(playTimeRef.current);
    });
    return () => {
      mounted = false;
    };
  }, [project, drawSingleFrame]);

  useEffect(() => {
    if (!audioPreviewRef.current) {
      audioPreviewRef.current = new StudioAudioPreviewEngine();
    }
    return () => {
      compositorRef.current?.dispose();
      compositorRef.current = null;
      audioPreviewRef.current?.dispose();
      audioPreviewRef.current = null;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    if (!project) return;
    drawSingleFrame(currentTime);
  }, [project, currentTime, drawSingleFrame]);

  // Playback loop synced with Web Audio preview engine (Voiceover + Live BG Music + Auto Ducking)
  useEffect(() => {
    if (!isPlaying || !project) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioPreviewRef.current?.pause();
      return;
    }

    let lastNow = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastNow) / 1000) * playbackRate;
      lastNow = now;
      let nextT = playTimeRef.current + dt;

      if (nextT >= totalDuration) {
        if (loopEnabled) {
          nextT = 0;
          audioPreviewRef.current?.resetBeatCursor();
        } else {
          nextT = totalDuration;
          playTimeRef.current = nextT;
          setCurrentTime(nextT);
          drawSingleFrame(nextT);
          setIsPlaying(false);
          audioPreviewRef.current?.pause();
          return;
        }
      }

      playTimeRef.current = nextT;
      setCurrentTime(nextT);
      drawSingleFrame(nextT);
      audioPreviewRef.current?.sync(project, nextT, true, audioMuted, playbackRate);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, project, totalDuration, loopEnabled, playbackRate, audioMuted, drawSingleFrame]);

  const scheduleSave = useCallback((nextProj: StudioProject) => {
    setSaveState('dirty');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      setSaveState('saving');
      try {
        await fetch(`/api/v1/videos/studio/${nextProj.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
          body: JSON.stringify({
            title: nextProj.title,
            aspectRatio: nextProj.aspectRatio,
            language: nextProj.language,
            voiceGender: nextProj.voiceGender,
            voiceStyle: nextProj.voiceStyle,
            templateId: nextProj.templateId,
            hero3dKind: nextProj.hero3dKind,
            cinematicLook: nextProj.cinematicLook,
            themeId: nextProj.themeId,
            palette: nextProj.palette,
            userLogoDataUrl: nextProj.userLogoDataUrl,
            bgMusicPreset: nextProj.bgMusicPreset,
            bgMusicVolume: nextProj.bgMusicVolume,
            bgMusicUrl: nextProj.bgMusicUrl,
            bgMusicTitle: nextProj.bgMusicTitle,
            captionsEnabled: nextProj.captionsEnabled,
            captionStyle: nextProj.captionStyle,
            captionPosition: nextProj.captionPosition,
            captionScale: nextProj.captionScale,
            captionColor: nextProj.captionColor,
            captionUppercase: nextProj.captionUppercase,
            watermarkText: nextProj.watermarkText,
            beats: nextProj.beats,
          }),
        });
        setSaveState('saved');
      } catch {
        setSaveState('dirty');
      }
    }, 600);
  }, []);

  const updateProject = useCallback(
    (updater: (prev: StudioProject) => StudioProject, pushHistory = true) => {
      setProject((prev) => {
        if (!prev) return prev;
        if (pushHistory) {
          historyPastRef.current = [...historyPastRef.current.slice(-24), prev];
          historyFutureRef.current = [];
          setCanUndo(true);
          setCanRedo(false);
        }
        const next = updater(prev);
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave]
  );

  const handleUndo = useCallback(() => {
    const past = historyPastRef.current;
    if (!past.length || !project) return;
    const prevSnapshot = past[past.length - 1];
    historyPastRef.current = past.slice(0, -1);
    historyFutureRef.current = [project, ...historyFutureRef.current.slice(0, 24)];
    setCanUndo(historyPastRef.current.length > 0);
    setCanRedo(true);
    setProject(prevSnapshot);
    scheduleSave(prevSnapshot);
  }, [project, scheduleSave]);

  const handleRedo = useCallback(() => {
    const future = historyFutureRef.current;
    if (!future.length || !project) return;
    const nextSnapshot = future[0];
    historyFutureRef.current = future.slice(1);
    historyPastRef.current = [...historyPastRef.current.slice(-24), project];
    setCanUndo(true);
    setCanRedo(historyFutureRef.current.length > 0);
    setProject(nextSnapshot);
    scheduleSave(nextSnapshot);
  }, [project, scheduleSave]);

  const handleSeek = useCallback(
    (tSec: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, tSec));
      playTimeRef.current = clamped;
      setCurrentTime(clamped);
      audioPreviewRef.current?.resetBeatCursor();
      const activeIdx = beatSpans.findIndex((s) => clamped >= s.start && clamped < s.end);
      if (activeIdx >= 0) setSelectedBeatIdx(activeIdx);
    },
    [totalDuration, beatSpans]
  );

  const handleSelectBeat = useCallback(
    (idx: number) => {
      setSelectedBeatIdx(idx);
      const span = beatSpans[idx];
      if (span) {
        const t = span.start + Math.min(0.45, (span.end - span.start) * 0.25);
        playTimeRef.current = t;
        setCurrentTime(t);
        audioPreviewRef.current?.resetBeatCursor();
      }
    },
    [beatSpans]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(playTimeRef.current - 0.5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSeek(playTimeRef.current + 0.5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleSeek]);

  const handleAttachFiles = useCallback(
    async (files: File[], targetArea: 'assistant' | 'beat') => {
      const file = files[0];
      if (!file) return;
      try {
        const parsed = await readBrowserFileForStudio(file);
        if (!parsed) return;
        if (targetArea === 'assistant') {
          setAssistAttachment(parsed);
          setAssistError(null);
          return;
        }
        if (parsed.kind === 'video' && parsed.objectUrl) {
          updateProject((prev) => ({
            ...prev,
            beats: prev.beats.map((b, i) =>
              i === selectedBeatIdx
                ? { ...b, archetype: 'video_clip' as StudioBeatArchetype, videoUrl: parsed.objectUrl }
                : b
            ),
          }));
          showNotice(`Video klip Sahna #${selectedBeatIdx + 1} ga qo‘shildi.`);
        } else if (parsed.kind === 'image' && parsed.dataUrl) {
          updateProject((prev) => ({
            ...prev,
            beats: prev.beats.map((b, i) =>
              i === selectedBeatIdx
                ? { ...b, archetype: 'photo_story_card' as StudioBeatArchetype, imageDataUrl: parsed.dataUrl }
                : b
            ),
          }));
          showNotice(`Rasm Sahna #${selectedBeatIdx + 1} ga joylashtirildi.`);
        } else if (parsed.kind === 'text' && parsed.textContent) {
          setAssistAttachment(parsed);
          setLeftOpen(true);
          setMobilePane('director');
        }
      } catch (err: unknown) {
        showNotice(err instanceof Error ? err.message : 'Faylni o‘qib bo‘lmadi.');
      }
    },
    [selectedBeatIdx, updateProject, showNotice]
  );

  // Global Ctrl+V clipboard paste
  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      const files = extractFilesFromClipboard(e.clipboardData);
      if (!files.length) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const inAssist = Boolean(activeEl?.closest('[data-studio-assistant="true"]'));
      e.preventDefault();
      handleAttachFiles(files, inAssist ? 'assistant' : 'beat');
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [handleAttachFiles]);

  const updateSelectedBeat = useCallback(
    (patch: Partial<StudioBeat>) => {
      updateProject((prev) => ({
        ...prev,
        beats: prev.beats.map((b, i) => (i === selectedBeatIdx ? { ...b, ...patch } : b)),
      }));
    },
    [selectedBeatIdx, updateProject]
  );

  const selectedBeat = project?.beats[selectedBeatIdx] || project?.beats[0];

  const handleAddScene = (archetype: StudioBeatArchetype) => {
    if (!project) return;
    const insertAt = Math.min(project.beats.length, selectedBeatIdx + 1);
    const nextBeat = buildDefaultBeat(archetype);
    updateProject((prev) => {
      const next = [...prev.beats];
      next.splice(insertAt, 0, nextBeat);
      return { ...prev, beats: next };
    });
    setSelectedBeatIdx(insertAt);
  };

  const handleAddTemplateItem = (preset: TemplateScenePreset) => {
    if (!project) return;
    const insertAt = Math.min(project.beats.length, selectedBeatIdx + 1);
    const nextBeat: StudioBeat = {
      ...preset.beat,
      id: `beat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      transition: preset.beat.transition || 'whip',
      templateId: preset.templateId !== project.templateId ? preset.templateId : undefined,
      audioDataUrl: null,
    };
    updateProject((prev) => {
      const next = [...prev.beats];
      next.splice(insertAt, 0, nextBeat);
      return { ...prev, beats: next };
    });
    setSelectedBeatIdx(insertAt);
  };

  const handleSplitAtPlayhead = () => {
    if (!project) return;
    const active = beatSpans.find((s) => currentTime >= s.start && currentTime < s.end);
    if (!active) return;
    const leftDur = Number((currentTime - active.start).toFixed(1));
    const rightDur = Number((active.end - currentTime).toFixed(1));
    if (leftDur < 0.8 || rightDur < 0.8) return;

    const orig = active.beat;
    const words = orig.narration.trim().split(/\s+/).filter(Boolean);
    const splitWordIdx = Math.ceil((words.length * leftDur) / (leftDur + rightDur));
    const leftBeat: StudioBeat = {
      ...orig,
      durationSec: Math.max(1.5, leftDur),
      narration: words.slice(0, splitWordIdx).join(' '),
    };
    const rightBeat: StudioBeat = {
      ...orig,
      id: `beat-${Date.now().toString(36)}`,
      durationSec: Math.max(1.5, rightDur),
      narration: words.slice(splitWordIdx).join(' '),
      audioDataUrl: null,
      audioDurationSec: undefined,
    };

    updateProject((prev) => {
      const next = [...prev.beats];
      next.splice(active.idx, 1, leftBeat, rightBeat);
      return { ...prev, beats: next };
    });
    setSelectedBeatIdx(active.idx + 1);
    showNotice(`Sahna #${active.idx + 1} ikkiga bo‘lindi.`);
  };

  const handleDuplicateBeat = (idx: number) => {
    if (!project) return;
    const src = project.beats[idx];
    if (!src) return;
    const clone: StudioBeat = { ...src, id: `beat-${Date.now().toString(36)}` };
    updateProject((prev) => {
      const next = [...prev.beats];
      next.splice(idx + 1, 0, clone);
      return { ...prev, beats: next };
    });
    setSelectedBeatIdx(idx + 1);
  };

  const handleMoveBeat = (idx: number, dir: -1 | 1) => {
    if (!project) return;
    const target = idx + dir;
    if (target < 0 || target >= project.beats.length) return;
    updateProject((prev) => {
      const next = [...prev.beats];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, beats: next };
    });
    setSelectedBeatIdx(target);
  };

  const handleDeleteBeat = (idx: number) => {
    if (!project || project.beats.length <= 1) return;
    updateProject((prev) => ({ ...prev, beats: prev.beats.filter((_, i) => i !== idx) }));
    setSelectedBeatIdx((prev) => Math.max(0, prev >= idx ? prev - 1 : prev));
  };

  const handleResizeBeatDuration = useCallback(
    (idx: number, nextDuration: number) => {
      updateProject(
        (prev) => ({
          ...prev,
          beats: prev.beats.map((b, i) => (i === idx ? { ...b, durationSec: nextDuration } : b)),
        }),
        false
      );
    },
    [updateProject]
  );

  const handleChangeBeatTransition = useCallback(
    (idx: number, transition: StudioTransition) => {
      updateProject((prev) => ({
        ...prev,
        beats: prev.beats.map((b, i) => (i === idx ? { ...b, transition } : b)),
      }));
    },
    [updateProject]
  );

  const handleRegenerateTtsForBeat = async (beatIdx: number) => {
    if (!project) return;
    const beat = project.beats[beatIdx];
    if (!beat || !beat.narration.trim()) return;
    setTtsLoadingBeatId(beat.id);
    try {
      // Try 100% local user-device Gapiring WASM TTS first for Uzbek!
      if (ttsMode === 'device' && project.language === 'uz' && isClientGapiringSupported()) {
        try {
          setClientTtsStatus({ pct: 10, stage: `Sahna #${beatIdx + 1} ovozi qurilmada yaratilmoqda...` });
          const localRes = await synthesizeUzbekSpeechOnDevice({
            text: beat.narration,
            gender: project.voiceGender,
            style: project.voiceStyle || 'reels',
            onModelProgress: (pct, stage) => setClientTtsStatus({ pct, stage }),
          });
          updateProject((prev) => ({
            ...prev,
            beats: prev.beats.map((b) =>
              b.id === beat.id
                ? {
                    ...b,
                    audioDataUrl: localRes.audioDataUrl,
                    audioDurationSec: localRes.audioDurationSec,
                    durationSec: Math.max(b.durationSec, localRes.audioDurationSec),
                  }
                : b
            ),
          }));
          showNotice(`Sahna #${beatIdx + 1} ovozi qurilmangizda yaratildi.`);
          return;
        } catch (localErr) {
          console.warn('[StudioClientTTS] Beat fallback to server:', localErr);
        } finally {
          setClientTtsStatus(null);
        }
      }

      const res = await fetch(`/api/v1/videos/studio/${project.id}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          beatId: beat.id,
          text: beat.narration,
          language: project.language,
          voiceGender: project.voiceGender,
          voiceStyle: project.voiceStyle || 'reels',
        }),
      });
      const data = await res.json();
      if (data.success && data.audioDataUrl) {
        updateProject((prev) => ({
          ...prev,
          beats: prev.beats.map((b) =>
            b.id === beat.id
              ? {
                  ...b,
                  audioDataUrl: data.audioDataUrl,
                  audioDurationSec: data.audioDurationSec,
                  durationSec: Math.max(b.durationSec, data.audioDurationSec || b.durationSec),
                }
              : b
          ),
        }));
        showNotice(`Sahna #${beatIdx + 1} diktor ovozi yangilandi.`);
      }
    } finally {
      setTtsLoadingBeatId(null);
      setClientTtsStatus(null);
    }
  };

  const handleRegenerateAllTts = useCallback(
    async (forceAll = true) => {
      if (!project || batchTtsLoading) return;
      setBatchTtsLoading(true);
      try {
        // User-device Gapiring WASM TTS for Uzbek!
        if (ttsMode === 'device' && project.language === 'uz' && isClientGapiringSupported()) {
          try {
            const updatedProj = await synthesizeProjectVoicesOnDevice({
              project,
              forceAll,
              onProgress: (pct, stage) => setClientTtsStatus({ pct, stage }),
            });
            updateProject((prev) => ({ ...prev, beats: updatedProj.beats }));
            showNotice('Barcha sahnalar ovozi qurilmangizda tayyorlandi.');
            return;
          } catch (localErr) {
            console.warn('[StudioClientTTS] Batch fallback to server:', localErr);
          } finally {
            setClientTtsStatus(null);
          }
        }

        const updatedBeats = await Promise.all(
          project.beats.map(async (b) => {
            if (!b.narration.trim() || (!forceAll && b.audioDataUrl)) return b;
            try {
              const res = await fetch(`/api/v1/videos/studio/${project.id}/tts`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
                body: JSON.stringify({
                  beatId: b.id,
                  text: b.narration,
                  language: project.language,
                  voiceGender: project.voiceGender,
                  voiceStyle: project.voiceStyle || 'reels',
                }),
              });
              const data = await res.json();
              if (data.success && data.audioDataUrl) {
                return {
                  ...b,
                  audioDataUrl: data.audioDataUrl,
                  audioDurationSec: data.audioDurationSec,
                  durationSec: Math.max(b.durationSec, data.audioDurationSec || b.durationSec),
                };
              }
            } catch {}
            return b;
          })
        );
        updateProject((prev) => ({ ...prev, beats: updatedBeats }));
        showNotice('Barcha sahnalar diktor ovozi yangilandi.');
      } finally {
        setBatchTtsLoading(false);
        setClientTtsStatus(null);
      }
    },
    [project, batchTtsLoading, ttsMode, updateProject, showNotice]
  );

  // Auto-run client-side TTS when opened from Studio Hub with ?autoTts=1
  useEffect(() => {
    if (!project || autoTtsTriggeredRef.current) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autoTts') !== '1') return;
    const hasMissing = project.beats.some((b) => b.narration.trim() && !b.audioDataUrl);
    if (!hasMissing) return;
    autoTtsTriggeredRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete('autoTts');
    window.history.replaceState({}, '', url.toString());
    handleRegenerateAllTts(false);
  }, [project, handleRegenerateAllTts]);

  const handleUploadFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'beat' | 'brand_logo'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await readBrowserFileForStudio(file);
      if (!parsed) return;
      if (target === 'brand_logo' && parsed.dataUrl) {
        updateProject((p) => ({ ...p, userLogoDataUrl: parsed.dataUrl }));
        showNotice('Brend logotipi yangilandi.');
      } else if (parsed.kind === 'video' && parsed.objectUrl) {
        updateSelectedBeat({ videoUrl: parsed.objectUrl, archetype: 'video_clip' });
      } else if (parsed.kind === 'image' && parsed.dataUrl) {
        updateSelectedBeat({ imageDataUrl: parsed.dataUrl, archetype: 'photo_story_card' });
      }
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Fayl yuklashda xatolik.');
    }
  };

  const handleGenerateAiPhoto = async () => {
    if (!project || !selectedBeat) return;
    const p =
      selectedBeat.photoPrompt ||
      `${selectedBeat.headline}, ${project.title}, editorial cinematic photography`;
    setAiMediaLoading('photo');
    try {
      const reqW = project.aspectRatio === '9:16' ? 768 : project.aspectRatio === '1:1' ? 1024 : 1344;
      const reqH = project.aspectRatio === '9:16' ? 1344 : project.aspectRatio === '1:1' ? 1024 : 768;
      const res = await fetch('/api/v1/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          prompt: p,
          width: reqW,
          height: reqH,
        }),
      });
      const data = await res.json();
      const rawUrl = data?.imageUrl || data?.data?.[0]?.url || data?.url;
      if (!rawUrl) {
        showNotice(data?.error || 'Rasm yaratib bo‘lmadi, qayta urinib ko‘ring.');
        return;
      }

      // Fetch proxied image into data URI so canvas rendering & MP4 export are 100% instant & self-contained
      let finalUrl = rawUrl;
      try {
        const imgResp = await fetch(rawUrl);
        if (imgResp.ok) {
          const blob = await imgResp.blob();
          if (blob.size > 2000) {
            finalUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () =>
                resolve(typeof reader.result === 'string' ? reader.result : rawUrl);
              reader.onerror = () => resolve(rawUrl);
              reader.readAsDataURL(blob);
            });
          }
        }
      } catch {}

      updateSelectedBeat({ imageDataUrl: finalUrl, archetype: 'photo_story_card', photoPrompt: p });
      showNotice('Yangi AI rasm sahnaga joylashtirildi.');
    } catch {
      showNotice('AI rasm yaratishda tarmoq xatoligi yuz berdi.');
    } finally {
      setAiMediaLoading(null);
    }
  };

  const handleInsertAiCinemaClip = async (promptText: string) => {
    if (!project || !promptText.trim()) return;
    setAiMediaLoading('cinema');
    try {
      const startRes = await fetch('/api/v1/videos/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          prompt: promptText.trim(),
          aspectRatio: project.aspectRatio,
          mode: 'ai-cinema',
          duration: 4,
          withAudio: false,
          async: true,
        }),
      });
      const startData = await startRes.json();
      if (!startRes.ok || !startData.jobId) {
        throw new Error(startData.error || 'AI Cinema klipni boshlab bo‘lmadi.');
      }

      let finishedUrl: string | null = null;
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const st = await fetch(`/api/v1/videos/status/${startData.jobId}`).then((r) => r.json());
        if (st.status === 'completed' && st.videoUrl) {
          finishedUrl = st.videoUrl;
          break;
        }
        if (st.status === 'failed') throw new Error(st.error || 'AI klip xatosi.');
      }
      if (!finishedUrl) throw new Error('AI klip yaratish vaqti tugadi.');

      const insertAt = Math.min(project.beats.length, selectedBeatIdx + 1);
      const newClipBeat: StudioBeat = {
        id: `clip-${Date.now().toString(36)}`,
        role: 'reveal',
        archetype: 'video_clip',
        durationSec: 4.0,
        transition: 'blur-swap',
        cameraMove: 'push-in',
        kicker: 'AI CINEMA',
        headline: promptText.trim().slice(0, 48),
        subline: '',
        narration: '',
        videoUrl: finishedUrl,
      };
      updateProject((prev) => {
        const next = [...prev.beats];
        next.splice(insertAt, 0, newClipBeat);
        return { ...prev, beats: next };
      });
      setSelectedBeatIdx(insertAt);
      showNotice('AI Cinema video klip timeline ga qo‘shildi.');
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'AI Cinema xatosi.');
    } finally {
      setAiMediaLoading(null);
    }
  };

  const handleSendAssist = async (overrideMsg?: string) => {
    if (!project || assistSending) return;
    const msg = (overrideMsg ?? assistInput).trim();
    if (!msg && !assistAttachment) return;

    setAssistSending(true);
    setAssistError(null);
    if (!overrideMsg) setAssistInput('');

    try {
      const res = await fetch(`/api/v1/videos/studio/${project.id}/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          message: msg || 'Yuklangan fayl asosida sahnani boyit',
          selectedBeatIdx,
          attachmentKind: assistAttachment?.kind,
          attachmentName: assistAttachment?.name,
          attachmentDataUrl: assistAttachment?.dataUrl,
          attachmentRole: assistAttachmentRole,
          attachmentText: assistAttachment?.textContent,
          useWebSearch: assistWebSearch,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.project) {
        throw new Error(data.error || 'AI Rejissyor javob bera olmadi.');
      }
      historyPastRef.current = [...historyPastRef.current.slice(-24), project];
      setCanUndo(true);
      setProject(data.project);
      setAssistAttachment(null);
      setSaveState('saved');
    } catch (err: unknown) {
      setAssistError(err instanceof Error ? err.message : 'Rejissyor xatosi.');
    } finally {
      setAssistSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0a0b0e] text-slate-200 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
        <p className="text-xs font-medium text-slate-400">Video Studio ishga tushmoqda...</p>
      </div>
    );
  }

  if (loadError || !project || !selectedBeat) {
    return (
      <div className="min-h-[100dvh] bg-[#0a0b0e] text-slate-100 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-rose-400 font-semibold">{loadError || 'Loyiha topilmadi.'}</p>
        <Link
          href="/studio"
          className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400"
        >
          Loyihalarga qaytish
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#0a0b0e] text-slate-100 font-sans">
      {/* Slim Pro NLE Header (48px) */}
      <header className="h-12 shrink-0 border-b border-[#222633] bg-[#111318] px-3 flex items-center justify-between gap-2 z-20">
        {/* Left: Navigation, Title, Undo/Redo, Save Status */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/studio"
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#191d28] hover:bg-[#232939] border border-[#272d3d] text-xs font-semibold text-slate-200 shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Loyihalar</span>
          </Link>

          <div className="hidden md:flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
            <Clapperboard className="w-3.5 h-3.5" />
          </div>

          <input
            value={project.title}
            onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value }))}
            aria-label="Loyiha nomi"
            className="bg-transparent border-b border-transparent focus:border-emerald-500 outline-none text-xs sm:text-sm font-bold text-white px-1 py-0.5 w-32 sm:w-52 truncate"
          />

          <div className="hidden sm:flex items-center gap-1 border-l border-[#232734] pl-2">
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              title="Bekor qilish (⌘Z)"
              className="p-1.5 rounded-lg hover:bg-[#1d2230] disabled:opacity-30 text-slate-300 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              title="Qaytarish (⌘⇧Z)"
              className="p-1.5 rounded-lg hover:bg-[#1d2230] disabled:opacity-30 text-slate-300 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="hidden xl:inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-400 pl-1">
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-emerald-400" /> Saqlanmoqda
              </>
            ) : saveState === 'dirty' ? (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            ) : (
              <>
                <Check className="w-3 h-3 text-emerald-400" /> Saqlandi
              </>
            )}
          </span>
        </div>

        {/* Center: Aspect Ratio Switcher */}
        <div className="hidden md:flex items-center bg-[#0c0e13] border border-[#242937] rounded-lg p-0.5 text-[11px] font-mono font-bold">
          {(['16:9', '9:16', '1:1'] as VideoAspectRatio[]).map((ar) => (
            <button
              key={ar}
              type="button"
              onClick={() => {
                const dims = getDimensionsForAspect(ar);
                updateProject((p) => ({ ...p, aspectRatio: ar, width: dims.width, height: dims.height }));
              }}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                project.aspectRatio === ar
                  ? 'bg-[#222838] text-emerald-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {ar}
            </button>
          ))}
        </div>

        {/* Right: Panel Toggles & Export CTA */}
        <div className="flex items-center gap-1.5">
          <div className="hidden lg:flex items-center gap-1 mr-1">
            <button
              type="button"
              onClick={() => setLeftOpen((v) => !v)}
              title="AI Rejissyor panelini yopish/ochish"
              className={`p-1.5 rounded-lg border cursor-pointer ${
                leftOpen
                  ? 'bg-[#1a1f2c] border-[#2c3347] text-slate-200'
                  : 'bg-transparent border-transparent text-slate-500 hover:text-white'
              }`}
            >
              {leftOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              title="Inspektor panelini yopish/ochish"
              className={`p-1.5 rounded-lg border cursor-pointer ${
                rightOpen
                  ? 'bg-[#1a1f2c] border-[#2c3347] text-slate-200'
                  : 'bg-transparent border-transparent text-slate-500 hover:text-white'
              }`}
            >
              {rightOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setExportModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-md shadow-emerald-500/15 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.4]" />
            <span>Eksport</span>
          </button>
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 border-b border-[#222633] bg-[#111318] text-xs font-semibold">
        {(
          [
            { id: 'stage', label: 'Monitor' },
            { id: 'inspector', label: 'Tahrir' },
            { id: 'director', label: 'AI Rejissyor' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobilePane(t.id)}
            className={`py-2.5 border-b-2 cursor-pointer ${
              mobilePane === t.id
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main 3-Pane NLE Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Toast Notice & Live Device TTS Progress */}
        {clientTtsStatus && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 w-[90%] max-w-md px-3.5 py-2 rounded-xl bg-[#131922]/95 border border-emerald-500/45 shadow-2xl space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-emerald-300 truncate">{clientTtsStatus.stage}</span>
              <span className="font-mono tabular-nums text-white ml-2">{clientTtsStatus.pct}%</span>
            </div>
            <div className="h-1 w-full bg-[#1e2533] rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${clientTtsStatus.pct}%` }}
              />
            </div>
          </div>
        )}
        {!clientTtsStatus && notice && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-xl bg-[#192229] border border-emerald-500/40 text-xs font-medium text-emerald-300 shadow-2xl">
            {notice}
          </div>
        )}

        {/* LEFT DOCK: AI Director & Media */}
        <aside
          className={`${
            mobilePane === 'director' ? 'flex w-full' : 'hidden'
          } ${leftOpen ? 'lg:flex lg:w-[295px] xl:w-[315px]' : 'lg:hidden'} shrink-0 border-r border-[#222633] flex-col overflow-hidden`}
        >
          <StudioLeftDock
            project={project}
            selectedBeatIdx={selectedBeatIdx}
            assistInput={assistInput}
            setAssistInput={setAssistInput}
            assistAttachment={assistAttachment}
            setAssistAttachment={setAssistAttachment}
            assistAttachmentRole={assistAttachmentRole}
            setAssistAttachmentRole={setAssistAttachmentRole}
            assistSending={assistSending}
            assistError={assistError}
            webSearchEnabled={assistWebSearch}
            onToggleWebSearch={() => setAssistWebSearch((v) => !v)}
            onSendAssist={handleSendAssist}
            onAttachFiles={handleAttachFiles}
            onGenerateAiPhotoForBeat={handleGenerateAiPhoto}
            onInsertAiCinemaClip={handleInsertAiCinemaClip}
            aiMediaLoading={aiMediaLoading}
            onApplyExistingImageToBeat={(url) =>
              updateSelectedBeat({ imageDataUrl: url, archetype: 'photo_story_card' })
            }
          />
        </aside>

        {/* CENTER: Program Monitor */}
        <section
          className={`${
            mobilePane === 'stage' ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 flex-col items-center justify-between bg-[#0a0b0e] px-4 py-3 overflow-hidden`}
        >
          {/* Monitor Telemetry Bar */}
          <div className="w-full flex items-center justify-between text-[11px] text-slate-400 pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded bg-[#161922] border border-[#242937] font-mono text-[10px] font-bold text-emerald-400 shrink-0">
                Sahna #{selectedBeatIdx + 1}/{project.beats.length}
              </span>
              <span className="truncate text-slate-300 font-medium">
                {selectedBeat.headline || selectedBeat.kicker}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[10px] text-slate-400">
              <span>
                {project.width}×{project.height}
              </span>
              <span>·</span>
              <span>60 FPS</span>
            </div>
          </div>

          {/* Crisp Cinema Canvas Frame */}
          <div className="flex-1 w-full min-h-0 flex items-center justify-center py-1">
            <div
              ref={stageFrameRef}
              onClick={() => setIsPlaying((p) => !p)}
              className="relative rounded-xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)] border border-[#262b38] bg-black flex items-center justify-center cursor-pointer"
              style={{
                aspectRatio: `${project.width} / ${project.height}`,
                maxHeight: '100%',
                maxWidth: '100%',
                height: project.height > project.width ? '100%' : 'auto',
                width: project.width >= project.height ? '100%' : 'auto',
              }}
            >
              <canvas ref={previewCanvasRef} className="w-full h-full object-contain block" />
            </div>
          </div>

          {/* Pro Transport Bar */}
          <div className="w-full max-w-2xl mt-2.5 bg-[#12151d] border border-[#232836] rounded-xl px-3 py-1.5 flex items-center justify-between gap-2">
            {/* Left: Timecode */}
            <div className="font-mono tabular-nums text-xs text-white font-semibold shrink-0">
              {formatTimecode(currentTime)}
              <span className="text-slate-500"> / {formatTimecode(totalDuration)}</span>
            </div>

            {/* Center: Transport Controls */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSelectBeat(Math.max(0, selectedBeatIdx - 1))}
                title="Oldingi sahna"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1e2330] cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                title="Ijro etish / Pauza (Space)"
                className="w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => handleSelectBeat(Math.min(project.beats.length - 1, selectedBeatIdx + 1))}
                title="Keyingi sahna"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1e2330] cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Right: Speed, Loop, Safe Guides, Mute, Fullscreen */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setPlaybackRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 0.5 : 1))
                }
                title="Ijro tezligi"
                className="px-1.5 py-1 rounded-md bg-[#191d28] hover:bg-[#232939] font-mono text-[10px] font-bold text-slate-300 cursor-pointer"
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={() => setLoopEnabled((v) => !v)}
                title="Takrorlash (Loop)"
                className={`p-1.5 rounded-lg cursor-pointer ${
                  loopEnabled ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-500 hover:text-white'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowSafeGuides((v) => !v)}
                title="Xavfsiz chegara (Safe Zone)"
                className={`p-1.5 rounded-lg cursor-pointer ${
                  showSafeGuides ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-500 hover:text-white'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setAudioMuted((m) => !m)}
                title={audioMuted ? 'Ovozni yoqish' : 'Ovozni o‘chirish'}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  audioMuted ? 'text-rose-400 bg-rose-500/10' : 'text-slate-300 hover:text-white'
                }`}
              >
                {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => stageFrameRef.current?.requestFullscreen?.().catch(() => {})}
                title="To‘liq ekran"
                className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1e2330] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT INSPECTOR: Scene / Style & 3D / Audio */}
        <aside
          className={`${
            mobilePane === 'inspector' ? 'flex w-full' : 'hidden'
          } ${rightOpen ? 'lg:flex lg:w-[310px] xl:w-[335px]' : 'lg:hidden'} shrink-0 border-l border-[#222633] flex-col overflow-hidden`}
        >
          <StudioInspector
            project={project}
            selectedBeat={selectedBeat}
            selectedBeatIdx={selectedBeatIdx}
            onUpdateProject={updateProject}
            onUpdateBeat={updateSelectedBeat}
            onRegenerateTts={handleRegenerateTtsForBeat}
            onRegenerateAllTts={() => handleRegenerateAllTts(true)}
            ttsMode={ttsMode}
            onChangeTtsMode={setTtsMode}
            ttsLoadingBeatId={ttsLoadingBeatId}
            batchTtsLoading={batchTtsLoading}
            onUploadFile={handleUploadFile}
            onGenerateAiPhoto={handleGenerateAiPhoto}
            aiMediaLoading={aiMediaLoading}
          />
        </aside>
      </div>

      {/* Bottom Pro Multi-Track NLE Timeline */}
      <StudioTimeline
        project={project}
        beatSpans={beatSpans}
        totalDuration={totalDuration}
        currentTime={currentTime}
        selectedBeatIdx={selectedBeatIdx}
        onSeek={handleSeek}
        onSelectBeat={handleSelectBeat}
        onResizeBeatDuration={handleResizeBeatDuration}
        onChangeBeatTransition={handleChangeBeatTransition}
        onAddScene={handleAddScene}
        onAddTemplateItem={handleAddTemplateItem}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onDuplicateBeat={handleDuplicateBeat}
        onMoveBeat={handleMoveBeat}
        onDeleteBeat={handleDeleteBeat}
        onRegenerateTtsForBeat={handleRegenerateTtsForBeat}
        ttsLoadingBeatId={ttsLoadingBeatId}
      />

      {/* Pro Device Export Modal */}
      <StudioExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        project={project}
        totalDuration={totalDuration}
        onProjectUpdated={(updated) => updateProject(() => updated)}
      />
    </div>
  );
};
