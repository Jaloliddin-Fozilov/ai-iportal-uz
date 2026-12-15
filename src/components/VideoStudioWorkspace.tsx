'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronLeft,
  Clapperboard,
  Copy,
  Cpu,
  Download,
  FileText,
  Film,
  Grid,
  ImagePlus,
  Layers,
  Loader2,
  Music,
  Palette,
  Paperclip,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Send,
  Server,
  Sparkles,
  Trash2,
  Undo2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type { VideoAspectRatio } from '@/lib/ai/videoService';
import {
  getDimensionsForAspect,
  STUDIO_THEME_PRESETS,
  type Studio3DKind,
  type StudioBeat,
  type StudioBeatArchetype,
  type StudioBgMusicPreset,
  type StudioCameraMove,
  type StudioCaptionStyle,
  type StudioCinematicLook,
  type StudioImageRole,
  type StudioProject,
  type StudioTransition,
} from '@/lib/studio/types';
import { StudioCanvasCompositor } from '@/lib/studio/clientRenderer';
import { exportStudioProjectToMp4, isWebCodecsMp4Supported } from '@/lib/studio/clientMp4Exporter';
import {
  extractFilesFromClipboard,
  getStudioAuthHeaders,
  readBrowserFileForStudio,
  type ParsedStudioFile,
} from '@/lib/studio/clientMediaHelper';

const ARCHETYPE_OPTIONS: { value: StudioBeatArchetype; label: string }[] = [
  { value: 'hero_3d_title', label: '3D Sarlavha' },
  { value: 'map_route_flow', label: 'Xarita marshruti' },
  { value: 'isometric_stack', label: '2.5D Izometrik' },
  { value: 'timeline_steps', label: 'Bosqichlar (1-2-3)' },
  { value: 'bento_metrics', label: 'Ko‘rsatkich kartalari' },
  { value: 'countdown_hook', label: 'Taymer / Hisob' },
  { value: 'comparison_split', label: 'Taqqoslash (A vs B)' },
  { value: 'kinetic_quote', label: 'Kinetik iqtibos' },
  { value: 'photo_story_card', label: 'Rasm sahnasi' },
  { value: 'video_clip', label: 'Video klip' },
  { value: 'brand_logo_outro', label: 'Yakuniy sahna' },
];

const HERO_3D_OPTIONS: { value: Studio3DKind; label: string }[] = [
  { value: 'globe', label: '3D Globus' },
  { value: 'prism', label: '3D Prizma' },
  { value: 'crystal', label: '3D Kristall' },
  { value: 'rings', label: 'Orbital Halqalar' },
  { value: 'torus_knot', label: 'Torus Haykal' },
  { value: 'none', label: '3D siz' },
];

const MUSIC_PRESETS: { value: StudioBgMusicPreset; label: string }[] = [
  { value: 'none', label: 'Musiqasiz' },
  { value: 'ambient-modern', label: 'Zamonaviy Ambient' },
  { value: 'epic-cinema', label: 'Epik Kino' },
  { value: 'energetic-beat', label: 'Energetik Beat' },
  { value: 'warm-acoustic', label: 'Iliq Akustik' },
];

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

export const VideoStudioWorkspace: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [project, setProject] = useState<StudioProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedBeatIdx, setSelectedBeatIdx] = useState(0);

  // Panels & Tabs
  const [leftTab, setLeftTab] = useState<'scene' | 'design'>('scene');
  const [mobilePane, setMobilePane] = useState<'stage' | 'edit' | 'assist'>('stage');
  const [showSafeGuides, setShowSafeGuides] = useState(false);

  // Playback
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioMuted, setAudioMuted] = useState(false);

  // Undo / Redo state flags
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const historyPastRef = useRef<StudioProject[]>([]);
  const historyFutureRef = useRef<StudioProject[]>([]);

  // Saving & Export
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStage, setExportStage] = useState('');
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportStats, setExportStats] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Beat Media / TTS
  const [ttsLoadingBeatId, setTtsLoadingBeatId] = useState<string | null>(null);
  const [aiMediaLoading, setAiMediaLoading] = useState<string | null>(null);
  const [clipPromptModalOpen, setClipPromptModalOpen] = useState(false);
  const [clipPrompt, setClipPrompt] = useState('');

  // Right-Side AI Assistant Chat state
  const [assistInput, setAssistInput] = useState('');
  const [assistAttachment, setAssistAttachment] = useState<ParsedStudioFile | null>(null);
  const [assistAttachmentRole, setAssistAttachmentRole] = useState<StudioImageRole>('auto');
  const [assistSending, setAssistSending] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);
  const assistEndRef = useRef<HTMLDivElement | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorRef = useRef<StudioCanvasCompositor | null>(null);
  const playTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const lastAudioBeatIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const webCodecsSupported = useMemo(() => isWebCodecsMp4Supported(), []);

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
        if (active) setLoadError(err?.message || 'Yuklashda xatolik.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const totalDuration = useMemo(() => {
    if (!project) return 0;
    return Number(project.beats.reduce((sum, b) => sum + Math.max(1.5, Number(b.durationSec) || 3.5), 0).toFixed(2));
  }, [project]);

  const beatSpans = useMemo(() => {
    if (!project) return [];
    let t = 0;
    return project.beats.map((b, i) => {
      const dur = Math.max(1.5, Number(b.durationSec) || 3.5);
      const span = { beat: b, idx: i, start: t, end: t + dur };
      t += dur;
      return span;
    });
  }, [project]);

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
      if (!mounted) return;
      drawSingleFrame(playTimeRef.current);
    });
    return () => {
      mounted = false;
    };
  }, [project, drawSingleFrame]);

  useEffect(() => {
    return () => {
      compositorRef.current?.dispose();
      compositorRef.current = null;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioElRef.current) audioElRef.current.pause();
    };
  }, []);

  useEffect(() => {
    if (!project) return;
    drawSingleFrame(currentTime);
  }, [project, currentTime, drawSingleFrame]);

  const syncAudioForTime = useCallback(
    (tSec: number, playing: boolean) => {
      if (!playing || audioMuted || !beatSpans.length) {
        if (audioElRef.current && !audioElRef.current.paused) audioElRef.current.pause();
        return;
      }
      const active = beatSpans.find((s) => tSec >= s.start && tSec < s.end);
      if (!active) return;

      if (lastAudioBeatIdRef.current !== active.beat.id) {
        lastAudioBeatIdRef.current = active.beat.id;
        if (audioElRef.current) audioElRef.current.pause();
        if (active.beat.audioDataUrl) {
          const el = new Audio(active.beat.audioDataUrl);
          const localOffset = Math.max(0, tSec - active.start - 0.1);
          el.onloadedmetadata = () => {
            if (localOffset > 0 && localOffset < el.duration) el.currentTime = localOffset;
            el.play().catch(() => {});
          };
          el.play().catch(() => {});
          audioElRef.current = el;
        }
      }
    },
    [beatSpans, audioMuted]
  );

  useEffect(() => {
    if (!isPlaying || !project) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioElRef.current) audioElRef.current.pause();
      lastAudioBeatIdRef.current = null;
      return;
    }

    let lastNow = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      let nextT = playTimeRef.current + dt;
      if (nextT >= totalDuration) {
        nextT = 0;
        lastAudioBeatIdRef.current = null;
      }
      playTimeRef.current = nextT;
      setCurrentTime(nextT);
      drawSingleFrame(nextT);
      syncAudioForTime(nextT, true);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, project, totalDuration, drawSingleFrame, syncAudioForTime]);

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
            hero3dKind: nextProj.hero3dKind,
            cinematicLook: nextProj.cinematicLook,
            themeId: nextProj.themeId,
            palette: nextProj.palette,
            userLogoDataUrl: nextProj.userLogoDataUrl,
            bgMusicPreset: nextProj.bgMusicPreset,
            bgMusicVolume: nextProj.bgMusicVolume,
            captionsEnabled: nextProj.captionsEnabled,
            captionStyle: nextProj.captionStyle,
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

  // Keyboard shortcuts (Space, Undo/Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (!inInput && e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Global clipboard paste support (images & video files pasted anywhere in Studio!)
  const handleClipboardFiles = useCallback(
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
        // Dropped/pasted directly onto Studio stage/beat -> apply straight to selected beat!
        if (parsed.kind === 'video' && parsed.objectUrl) {
          updateProject((prev) => {
            const nextBeats = prev.beats.map((b, i) =>
              i === selectedBeatIdx ? { ...b, archetype: 'video_clip' as StudioBeatArchetype, videoUrl: parsed.objectUrl } : b
            );
            return { ...prev, beats: nextBeats };
          });
        } else if (parsed.kind === 'image' && parsed.dataUrl) {
          updateProject((prev) => {
            const nextBeats = prev.beats.map((b, i) =>
              i === selectedBeatIdx
                ? { ...b, archetype: 'photo_story_card' as StudioBeatArchetype, imageDataUrl: parsed.dataUrl }
                : b
            );
            return { ...prev, beats: nextBeats };
          });
        } else if (parsed.kind === 'text' && parsed.textContent) {
          setAssistAttachment(parsed);
          setMobilePane('assist');
        }
      } catch (err: unknown) {
        setExportError(err instanceof Error ? err.message : 'Faylni o‘qishda xatolik.');
      }
    },
    [selectedBeatIdx, updateProject]
  );

  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      const files = extractFilesFromClipboard(e.clipboardData);
      if (!files.length) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const inAssist = Boolean(activeEl?.closest('[data-studio-assistant="true"]'));
      e.preventDefault();
      handleClipboardFiles(files, inAssist ? 'assistant' : 'beat');
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [handleClipboardFiles]);

  const updateSelectedBeat = useCallback(
    (patch: Partial<StudioBeat>) => {
      updateProject((prev) => {
        const nextBeats = prev.beats.map((b, i) => (i === selectedBeatIdx ? { ...b, ...patch } : b));
        return { ...prev, beats: nextBeats };
      });
    },
    [selectedBeatIdx, updateProject]
  );

  const selectedBeat = project?.beats[selectedBeatIdx] || project?.beats[0];

  const handleSelectBeat = (idx: number) => {
    setSelectedBeatIdx(idx);
    const span = beatSpans[idx];
    if (span) {
      const t = span.start + 0.5;
      playTimeRef.current = t;
      setCurrentTime(t);
      lastAudioBeatIdRef.current = null;
    }
  };

  const handleAddScene = (kind: 'text' | 'photo' | 'metrics' | 'steps', afterIdx?: number) => {
    if (!project) return;
    const newId = `beat-${Date.now().toString(36)}`;
    const insertAt = Math.min(project.beats.length, (afterIdx ?? selectedBeatIdx) + 1);
    const base: StudioBeat = {
      id: newId,
      role: 'reveal',
      archetype:
        kind === 'photo'
          ? 'photo_story_card'
          : kind === 'metrics'
          ? 'bento_metrics'
          : kind === 'steps'
          ? 'isometric_stack'
          : 'kinetic_quote',
      durationSec: 3.6,
      transition: 'whip',
      cameraMove: 'orbit-right',
      kicker: 'YANGI SAHNA',
      headline: kind === 'metrics' ? 'Asosiy ko‘rsatkichlar' : 'Yangi mazmunli sarlavha',
      subline: 'Bu sahnani chap paneldan tahrirlashingiz mumkin.',
      narration: 'Yangi qo‘shilgan sahna uchun qisqa diktor matni.',
      ...(kind === 'metrics'
        ? {
            metrics: [
              { value: '100%', label: 'Sifat', note: 'Tekshirilgan natija' },
              { value: '2x', label: 'Tezlik', note: 'Samarali ishlash' },
              { value: '24/7', label: 'Tayyor', note: 'Doimiy natija' },
            ],
          }
        : {}),
      ...(kind === 'steps'
        ? {
            steps: [
              { step: '01', title: 'Birinchi qadam', detail: 'Qisqa izoh yozing' },
              { step: '02', title: 'Ikkinchi qadam', detail: 'Jarayon tafsiloti' },
              { step: '03', title: 'Natija', detail: 'Yakuniy foyda' },
            ],
          }
        : {}),
    };

    updateProject((prev) => {
      const nextBeats = [...prev.beats];
      nextBeats.splice(insertAt, 0, base);
      return { ...prev, beats: nextBeats };
    });
    setSelectedBeatIdx(insertAt);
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

  const handleRegenerateTts = async () => {
    if (!project || !selectedBeat || !selectedBeat.narration.trim()) return;
    setTtsLoadingBeatId(selectedBeat.id);
    try {
      const res = await fetch(`/api/v1/videos/studio/${project.id}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          beatId: selectedBeat.id,
          text: selectedBeat.narration,
          language: project.language,
          voiceGender: project.voiceGender,
        }),
      });
      const data = await res.json();
      if (data.success && data.audioDataUrl) {
        updateSelectedBeat({
          audioDataUrl: data.audioDataUrl,
          audioDurationSec: data.audioDurationSec,
          durationSec: Math.max(selectedBeat.durationSec, data.audioDurationSec || selectedBeat.durationSec),
        });
      }
    } finally {
      setTtsLoadingBeatId(null);
    }
  };

  const handleUploadBeatFile = async (e: React.ChangeEvent<HTMLInputElement>, target: 'beat' | 'brand_logo') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await readBrowserFileForStudio(file);
      if (!parsed) return;
      if (target === 'brand_logo' && parsed.dataUrl) {
        updateProject((prev) => ({ ...prev, userLogoDataUrl: parsed.dataUrl }));
      } else if (parsed.kind === 'video' && parsed.objectUrl) {
        updateSelectedBeat({ videoUrl: parsed.objectUrl, archetype: 'video_clip' });
      } else if (parsed.kind === 'image' && parsed.dataUrl) {
        updateSelectedBeat({ imageDataUrl: parsed.dataUrl, archetype: 'photo_story_card' });
      }
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Fayl yuklashda xatolik.');
    }
  };

  const handleGenerateAiPhotoForBeat = async () => {
    if (!project || !selectedBeat) return;
    const p = selectedBeat.photoPrompt || `${selectedBeat.headline}, ${project.title}, cinematic photography`;
    setAiMediaLoading('photo');
    try {
      const res = await fetch('/api/v1/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          prompt: p,
          size: project.aspectRatio === '9:16' ? '768x1344' : project.aspectRatio === '1:1' ? '1024x1024' : '1344x768',
        }),
      });
      const data = await res.json();
      const url = data?.data?.[0]?.url || data?.url;
      if (url) updateSelectedBeat({ imageDataUrl: url, archetype: 'photo_story_card', photoPrompt: p });
    } finally {
      setAiMediaLoading(null);
    }
  };

  const handleInsertAiCinemaClip = async () => {
    if (!project || !clipPrompt.trim()) return;
    setAiMediaLoading('cinema');
    try {
      const startRes = await fetch('/api/v1/videos/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          prompt: clipPrompt.trim(),
          aspectRatio: project.aspectRatio,
          mode: 'ai-cinema',
          duration: 4,
          withAudio: false,
          async: true,
        }),
      });
      const startData = await startRes.json();
      if (!startRes.ok || !startData.jobId) throw new Error(startData.error || 'AI Cinema klipni boshlab bo‘lmadi.');

      let finishedUrl: string | null = null;
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const st = await fetch(`/api/v1/videos/status/${startData.jobId}`).then((r) => r.json());
        if (st.status === 'completed' && st.videoUrl) {
          finishedUrl = st.videoUrl;
          break;
        }
        if (st.status === 'failed') throw new Error(st.error || 'AI klip yaratishda xatolik.');
      }
      if (!finishedUrl) throw new Error('AI klip vaqti tugadi.');

      const insertAt = Math.min(project.beats.length, selectedBeatIdx + 1);
      const newClipBeat: StudioBeat = {
        id: `clip-${Date.now().toString(36)}`,
        role: 'reveal',
        archetype: 'video_clip',
        durationSec: 4.0,
        transition: 'blur-swap',
        cameraMove: 'push-in',
        kicker: 'AI CINEMA',
        headline: clipPrompt.trim().slice(0, 48),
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
      setClipPromptModalOpen(false);
      setClipPrompt('');
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'AI Cinema xatosi.');
    } finally {
      setAiMediaLoading(null);
    }
  };

  // Right-Side AI Video Assistant Send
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
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.project) {
        throw new Error(data.error || 'Assistent javob bera olmadi.');
      }
      historyPastRef.current = [...historyPastRef.current.slice(-24), project];
      setCanUndo(true);
      setProject(data.project);
      setAssistAttachment(null);
      setSaveState('saved');
      setTimeout(() => assistEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err: unknown) {
      setAssistError(err instanceof Error ? err.message : 'Assistentda xatolik.');
    } finally {
      setAssistSending(false);
    }
  };

  const handleClientMp4Export = async () => {
    if (!project || isExporting) return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportError(null);
    setExportProgress(2);
    setExportStage('Qurilmada GPU eksporti boshlanmoqda...');
    try {
      const res = await exportStudioProjectToMp4({
        project,
        fps: 24,
        onProgress: (pct, stg) => {
          setExportProgress(pct);
          setExportStage(stg);
        },
      });
      if (exportedVideoUrl) URL.revokeObjectURL(exportedVideoUrl);
      const url = URL.createObjectURL(res.blob);
      setExportedVideoUrl(url);
      setExportStats(
        `${res.durationSec}s MP4 (${(res.blob.size / 1024 / 1024).toFixed(2)} MB) • ${(res.renderMs / 1000).toFixed(1)}s ichida qurilmangizda tayyorlandi!`
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'iportal-studio'}.mp4`;
      a.click();
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Client eksportida xatolik.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleServerFallbackExport = async () => {
    if (!project || isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportProgress(10);
    setExportStage('Server render navbatiga yuborilmoqda...');
    try {
      const res = await fetch('/api/v1/videos/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
        body: JSON.stringify({
          prompt: project.prompt,
          aspectRatio: project.aspectRatio,
          mode: 'motion-code',
          duration: Math.round(totalDuration),
          withAudio: true,
          async: true,
        }),
      });
      const start = await res.json();
      if (!res.ok || !start.jobId) throw new Error(start.error || 'Server eksporti boshlanmadi.');
      for (let i = 0; i < 150; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const st = await fetch(`/api/v1/videos/status/${start.jobId}`).then((r) => r.json());
        if (st.progress) setExportProgress(st.progress);
        if (st.stage) setExportStage(st.stage);
        if (st.status === 'completed' && st.videoUrl) {
          setExportedVideoUrl(st.videoUrl);
          setExportStats(`${st.duration || totalDuration}s MP4 server orqali tayyorlandi.`);
          return;
        }
        if (st.status === 'failed') throw new Error(st.error || 'Server xatosi.');
      }
      throw new Error('Server render vaqti tugadi.');
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Server eksport xatosi.');
    } finally {
      setIsExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#070b14] text-white flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
        <p className="text-sm text-slate-300 font-medium">Iportal Video Studio yuklanmoqda...</p>
      </div>
    );
  }

  if (loadError || !project || !selectedBeat) {
    return (
      <div className="min-h-[100dvh] bg-[#070b14] text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-rose-400 font-semibold">{loadError || 'Loyiha topilmadi.'}</p>
        <Link
          href="/studio"
          className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm hover:bg-emerald-400"
        >
          Studio bosh sahifasiga qaytish
        </Link>
      </div>
    );
  }

  const playheadPct = totalDuration > 0 ? Math.min(100, Math.max(0, (currentTime / totalDuration) * 100)) : 0;

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#070b14] text-slate-100 font-sans select-none">
      {/* Top Studio Transport Header */}
      <header className="shrink-0 border-b border-slate-800/80 bg-[#0b1120]/95 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/studio"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-xs font-semibold text-slate-200 shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Loyihalar</span>
          </Link>

          <Clapperboard className="w-4 h-4 text-emerald-400 shrink-0" />
          <input
            value={project.title}
            onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value }))}
            className="bg-transparent border-b border-transparent focus:border-emerald-500 outline-none text-sm font-bold text-white px-1 py-0.5 w-36 sm:w-52 truncate"
            aria-label="Loyiha nomi"
          />

          <div className="hidden sm:flex items-center gap-1 border-l border-slate-800 pl-2">
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              title="Bekor qilish (Cmd+Z)"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-35 text-slate-300 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              title="Qaytarish (Cmd+Shift+Z)"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-35 text-slate-300 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="hidden xl:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-2.5 h-2.5 animate-spin" /> Saqlanmoqda
              </>
            ) : saveState === 'dirty' ? (
              'O‘zgarishlar...'
            ) : (
              <>
                <Check className="w-2.5 h-2.5 text-emerald-400" /> Saqlandi
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5 text-[11px] font-bold">
            {(['16:9', '9:16', '1:1'] as VideoAspectRatio[]).map((ar) => (
              <button
                key={ar}
                type="button"
                onClick={() => {
                  const dims = getDimensionsForAspect(ar);
                  updateProject((p) => ({ ...p, aspectRatio: ar, width: dims.width, height: dims.height }));
                }}
                className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                  project.aspectRatio === ar ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {ar}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowSafeGuides((v) => !v)}
            title="Xavfsiz chegara chiziqlari (Safe Zone)"
            className={`p-1.5 rounded-xl border text-xs cursor-pointer ${
              showSafeGuides
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={webCodecsSupported ? handleClientMp4Export : handleServerFallbackExport}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs shadow-lg shadow-emerald-500/20 cursor-pointer"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
            <span>{webCodecsSupported ? 'Client MP4 Eksport' : 'MP4 Eksport'}</span>
          </button>

          {webCodecsSupported && (
            <button
              type="button"
              disabled={isExporting}
              onClick={handleServerFallbackExport}
              title="Serverda render qilish (zaxira)"
              className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 disabled:opacity-50 text-[11px] font-semibold text-slate-300 cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              <span>Server</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 border-b border-slate-800 bg-[#0b1120] text-xs font-bold">
        {[
          { id: 'stage', label: 'Preview' },
          { id: 'edit', label: 'Tahrir & Dizayn' },
          { id: 'assist', label: '🤖 AI Assistent' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobilePane(tab.id as 'stage' | 'edit' | 'assist')}
            className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
              mobilePane === tab.id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Export Status Banner */}
      {(isExporting || exportedVideoUrl || exportError) && (
        <div className="shrink-0 border-b border-slate-800/80 bg-[#0d1527] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          {isExporting ? (
            <div className="flex items-center gap-3 w-full">
              <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex justify-between text-[11px] font-semibold mb-1">
                  <span className="text-emerald-300 truncate">{exportStage}</span>
                  <span className="text-slate-300">{exportProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-indigo-500 transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            </div>
          ) : exportError ? (
            <div className="flex items-center justify-between w-full text-rose-400 font-medium">
              <span>⚠️ {exportError}</span>
              <button onClick={() => setExportError(null)} className="text-xs underline cursor-pointer">
                Yopish
              </button>
            </div>
          ) : exportedVideoUrl ? (
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <span className="text-emerald-300 font-semibold">✅ {exportStats || 'Video MP4 tayyor!'}</span>
              <div className="flex items-center gap-2">
                <a
                  href={exportedVideoUrl}
                  download={`${project.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'video'}.mp4`}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[11px]"
                >
                  <Download className="w-3.5 h-3.5" /> Yuklab olish
                </a>
                <button
                  type="button"
                  onClick={() => setExportedVideoUrl(null)}
                  className="text-slate-400 hover:text-white text-[11px] cursor-pointer"
                >
                  Yopish
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* 3-Pane Desktop NLE Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* LEFT PANE: Scene Inspector & Design/Audio Settings */}
        <aside
          className={`${
            mobilePane === 'edit' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-3 flex-col border-r border-slate-800/80 bg-[#0b1120] overflow-hidden`}
        >
          <div className="shrink-0 grid grid-cols-2 border-b border-slate-800/80 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLeftTab('scene')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${
                leftTab === 'scene' ? 'border-emerald-400 text-emerald-300 bg-slate-900/40' : 'border-transparent text-slate-400'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Sahna #{selectedBeatIdx + 1}</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('design')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${
                leftTab === 'design' ? 'border-emerald-400 text-emerald-300 bg-slate-900/40' : 'border-transparent text-slate-400'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Dizayn & Audio</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
            {leftTab === 'design' ? (
              <div className="space-y-4">
                <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                  <span className="block text-[10px] font-bold uppercase text-slate-400">3D Sahna va Rang</span>
                  <select
                    value={project.hero3dKind}
                    onChange={(e) => updateProject((p) => ({ ...p, hero3dKind: e.target.value as Studio3DKind }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                  >
                    {HERO_3D_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={project.themeId}
                    onChange={(e) => {
                      const tid = e.target.value;
                      const preset = STUDIO_THEME_PRESETS[tid];
                      if (preset) updateProject((p) => ({ ...p, themeId: tid, palette: preset.palette }));
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                  >
                    {Object.entries(STUDIO_THEME_PRESETS).map(([id, item]) => (
                      <option key={id} value={id}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={project.cinematicLook}
                    onChange={(e) => updateProject((p) => ({ ...p, cinematicLook: e.target.value as StudioCinematicLook }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                  >
                    <option value="golden-hour-cinema">Oltin quyosh (Cinema)</option>
                    <option value="deep-space-telemetry">Kosmik 3D</option>
                    <option value="warm-artisan-atelier">Issiq studiya</option>
                    <option value="editorial-documentary">Hujjatli uslub</option>
                  </select>
                </div>

                <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                    <Music className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Fon Musiqasi (Avto Ducking)</span>
                  </div>
                  <select
                    value={project.bgMusicPreset || 'ambient-modern'}
                    onChange={(e) => updateProject((p) => ({ ...p, bgMusicPreset: e.target.value as StudioBgMusicPreset }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                  >
                    {MUSIC_PRESETS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Musiqa balandligi ({Math.round((project.bgMusicVolume ?? 0.16) * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0.04}
                      max={0.4}
                      step={0.02}
                      value={project.bgMusicVolume ?? 0.16}
                      onChange={(e) => updateProject((p) => ({ ...p, bgMusicVolume: parseFloat(e.target.value) }))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Subtitrlar & Watermark</span>
                    <button
                      type="button"
                      onClick={() => updateProject((p) => ({ ...p, captionsEnabled: p.captionsEnabled === false }))}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                        project.captionsEnabled !== false ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {project.captionsEnabled !== false ? 'Yoqilgan' : 'O‘chirilgan'}
                    </button>
                  </div>
                  <select
                    value={project.captionStyle || 'karaoke-pill'}
                    onChange={(e) => updateProject((p) => ({ ...p, captionStyle: e.target.value as StudioCaptionStyle }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                  >
                    <option value="karaoke-pill">Karaoke yorqin so‘z</option>
                    <option value="bold-reels">Reels qalin shrift</option>
                    <option value="minimal-subtitle">Oddiy kino subtitr</option>
                  </select>
                  <input
                    value={project.watermarkText ?? 'ai.iportal.uz'}
                    onChange={(e) => updateProject((p) => ({ ...p, watermarkText: e.target.value }))}
                    placeholder="Burchak matni (bo‘sh = yashirin)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
                  />

                  <div className="pt-1">
                    <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{project.userLogoDataUrl ? 'Brend faylini almashtirish' : 'Brend belgisi fayli (ixtiyoriy)'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadBeatFile(e, 'brand_logo')} />
                    </label>
                    {project.userLogoDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateProject((p) => ({ ...p, userLogoDataUrl: null }))}
                        className="mt-1 w-full text-[10px] text-rose-400 hover:underline cursor-pointer"
                      >
                        Brend faylini olib tashlash
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Sahna turi</label>
                    <select
                      value={selectedBeat.archetype}
                      onChange={(e) => updateSelectedBeat({ archetype: e.target.value as StudioBeatArchetype })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-xs font-semibold text-white outline-none"
                    >
                      {ARCHETYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Davomiylik ({selectedBeat.durationSec.toFixed(1)}s)
                    </label>
                    <input
                      type="range"
                      min={2}
                      max={12}
                      step={0.2}
                      value={selectedBeat.durationSec}
                      onChange={(e) => updateSelectedBeat({ durationSec: parseFloat(e.target.value) })}
                      className="w-full accent-indigo-400 mt-2 cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Kirish effekti</label>
                    <select
                      value={selectedBeat.transition}
                      onChange={(e) => updateSelectedBeat({ transition: e.target.value as StudioTransition })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-xs text-slate-200 outline-none"
                    >
                      <option value="colour-flood">Rang to‘lqini</option>
                      <option value="whip">Tez surish (Whip)</option>
                      <option value="iris">Doira ochilishi</option>
                      <option value="blur-swap">Fokus almashuvi</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">3D Kamera</label>
                    <select
                      value={selectedBeat.cameraMove}
                      onChange={(e) => updateSelectedBeat({ cameraMove: e.target.value as StudioCameraMove })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-xs text-slate-200 outline-none"
                    >
                      <option value="push-in">Yaqinlashish</option>
                      <option value="orbit-right">Yon aylanish</option>
                      <option value="pull-back">Uzoqlashish</option>
                      <option value="settle">Tinch fokus</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Yuqori yorliq (Kicker)</label>
                    <input
                      value={selectedBeat.kicker}
                      onChange={(e) => updateSelectedBeat({ kicker: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Asosiy sarlavha</label>
                    <input
                      value={selectedBeat.headline}
                      onChange={(e) => updateSelectedBeat({ headline: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Qo‘shimcha matn</label>
                    <input
                      value={selectedBeat.subline}
                      onChange={(e) => updateSelectedBeat({ subline: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold uppercase text-slate-400">Diktor matni</label>
                      <button
                        type="button"
                        disabled={ttsLoadingBeatId === selectedBeat.id}
                        onClick={handleRegenerateTts}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold cursor-pointer"
                      >
                        {ttsLoadingBeatId === selectedBeat.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>Ovozni yangilash</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={selectedBeat.narration}
                      onChange={(e) => updateSelectedBeat({ narration: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-emerald-500 resize-none"
                    />
                  </div>
                </div>

                {selectedBeat.archetype === 'bento_metrics' && (
                  <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Statistika kartalari</span>
                    {(selectedBeat.metrics || []).map((m, mi) => (
                      <div key={mi} className="grid grid-cols-3 gap-1 bg-slate-950 p-1.5 rounded-xl border border-slate-800/80">
                        <input
                          value={m.label}
                          onChange={(e) => {
                            const next = [...(selectedBeat.metrics || [])];
                            next[mi] = { ...m, label: e.target.value };
                            updateSelectedBeat({ metrics: next });
                          }}
                          className="bg-slate-900 px-1.5 py-1 rounded text-[11px] text-white outline-none"
                        />
                        <input
                          value={m.value}
                          onChange={(e) => {
                            const next = [...(selectedBeat.metrics || [])];
                            next[mi] = { ...m, value: e.target.value };
                            updateSelectedBeat({ metrics: next });
                          }}
                          className="bg-slate-900 px-1.5 py-1 rounded text-[11px] font-bold text-emerald-400 outline-none"
                        />
                        <input
                          value={m.note}
                          onChange={(e) => {
                            const next = [...(selectedBeat.metrics || [])];
                            next[mi] = { ...m, note: e.target.value };
                            updateSelectedBeat({ metrics: next });
                          }}
                          className="bg-slate-900 px-1.5 py-1 rounded text-[11px] text-slate-300 outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {(selectedBeat.archetype === 'isometric_stack' || selectedBeat.archetype === 'timeline_steps') && (
                  <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Bosqich / Qatlamlar</span>
                    {(selectedBeat.steps || []).map((st, si) => (
                      <div key={si} className="grid grid-cols-6 gap-1 bg-slate-950 p-1.5 rounded-xl border border-slate-800/80">
                        <input
                          value={st.step}
                          onChange={(e) => {
                            const next = [...(selectedBeat.steps || [])];
                            next[si] = { ...st, step: e.target.value };
                            updateSelectedBeat({ steps: next });
                          }}
                          className="col-span-1 bg-slate-900 px-1.5 py-1 rounded text-[11px] font-bold text-emerald-400 outline-none"
                        />
                        <input
                          value={st.title}
                          onChange={(e) => {
                            const next = [...(selectedBeat.steps || [])];
                            next[si] = { ...st, title: e.target.value };
                            updateSelectedBeat({ steps: next });
                          }}
                          className="col-span-2 bg-slate-900 px-1.5 py-1 rounded text-[11px] text-white outline-none"
                        />
                        <input
                          value={st.detail}
                          onChange={(e) => {
                            const next = [...(selectedBeat.steps || [])];
                            next[si] = { ...st, detail: e.target.value };
                            updateSelectedBeat({ steps: next });
                          }}
                          className="col-span-3 bg-slate-900 px-1.5 py-1 rounded text-[11px] text-slate-300 outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {selectedBeat.archetype === 'map_route_flow' && (
                  <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Xarita bekatlari</span>
                    {(selectedBeat.stops || []).map((st, si) => (
                      <div key={si} className="grid grid-cols-6 gap-1 bg-slate-950 p-1.5 rounded-xl border border-slate-800/80">
                        <input
                          value={st.tag}
                          onChange={(e) => {
                            const next = [...(selectedBeat.stops || [])];
                            next[si] = { ...st, tag: e.target.value };
                            updateSelectedBeat({ stops: next });
                          }}
                          className="col-span-2 bg-slate-900 px-1.5 py-1 rounded text-[11px] text-sky-400 outline-none"
                        />
                        <input
                          value={st.name}
                          onChange={(e) => {
                            const next = [...(selectedBeat.stops || [])];
                            next[si] = { ...st, name: e.target.value };
                            updateSelectedBeat({ stops: next });
                          }}
                          className="col-span-2 bg-slate-900 px-1.5 py-1 rounded text-[11px] font-bold text-white outline-none"
                        />
                        <input
                          value={st.fact}
                          onChange={(e) => {
                            const next = [...(selectedBeat.stops || [])];
                            next[si] = { ...st, fact: e.target.value };
                            updateSelectedBeat({ stops: next });
                          }}
                          className="col-span-2 bg-slate-900 px-1.5 py-1 rounded text-[11px] text-slate-300 outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Media Upload (Ctrl+V supported!), AI Photo & Insert AI Video */}
                <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3 space-y-2">
                  <span className="block text-[10px] font-bold uppercase text-slate-400">Fayl, Rasm & AI Video (Ctrl+V)</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Fayl yuklash</span>
                      <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => handleUploadBeatFile(e, 'beat')} />
                    </label>
                    <button
                      type="button"
                      disabled={aiMediaLoading === 'photo'}
                      onClick={handleGenerateAiPhotoForBeat}
                      className="flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[11px] font-semibold text-slate-200 cursor-pointer"
                    >
                      {aiMediaLoading === 'photo' ? <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" /> : <Wand2 className="w-3.5 h-3.5 text-indigo-400" />}
                      <span>AI Rasm</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setClipPromptModalOpen((v) => !v)}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Orasiga AI Cinema video klip qo‘shish</span>
                  </button>

                  {clipPromptModalOpen && (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2 space-y-2">
                      <textarea
                        rows={2}
                        value={clipPrompt}
                        onChange={(e) => setClipPrompt(e.target.value)}
                        placeholder="AI video sahna tavsifi..."
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-white outline-none resize-none"
                      />
                      <button
                        type="button"
                        disabled={aiMediaLoading === 'cinema' || !clipPrompt.trim()}
                        onClick={handleInsertAiCinemaClip}
                        className="w-full py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {aiMediaLoading === 'cinema' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        <span>{aiMediaLoading === 'cinema' ? 'Yaratilmoqda...' : 'Yaratib qo‘shish'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>

        {/* CENTER PANE: 60 FPS Preview Canvas + Transport */}
        <section
          className={`${
            mobilePane === 'stage' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-6 flex-col items-center justify-between bg-[#050811] p-3 sm:p-4 overflow-hidden`}
        >
          <div className="w-full flex items-center justify-between text-[11px] text-slate-400 mb-2">
            <span className="truncate">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 inline mr-1" />
              {project.appliedSkills.slice(0, 3).join(' · ')}
            </span>
            <span className="font-mono shrink-0 text-slate-300">
              {project.width}×{project.height} • 60 FPS
            </span>
          </div>

          <div className="flex-1 w-full min-h-0 flex items-center justify-center">
            <div
              className="relative rounded-2xl overflow-hidden shadow-2xl shadow-black/80 border border-slate-800/90 bg-black flex items-center justify-center"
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

          <div className="w-full max-w-xl mt-3 bg-[#0b1120] border border-slate-800/90 rounded-2xl px-3 py-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="w-8 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <span className="text-xs font-mono text-slate-300 shrink-0">
              {formatTime(currentTime)} <span className="text-slate-500">/ {formatTime(totalDuration)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, totalDuration)}
              step={0.05}
              value={Math.min(currentTime, totalDuration)}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                playTimeRef.current = v;
                setCurrentTime(v);
                lastAudioBeatIdRef.current = null;
                const activeIdx = beatSpans.findIndex((s) => v >= s.start && v < s.end);
                if (activeIdx >= 0) setSelectedBeatIdx(activeIdx);
              }}
              className="flex-1 accent-emerald-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setAudioMuted((m) => !m)}
              className={`p-1.5 rounded-lg cursor-pointer ${
                audioMuted ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* RIGHT PANE: AI Video Assistant Copilot Chat */}
        <aside
          data-studio-assistant="true"
          className={`${
            mobilePane === 'assist' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-3 flex-col border-l border-slate-800/80 bg-[#0b1120] overflow-hidden`}
        >
          <div className="shrink-0 px-3.5 py-2.5 border-b border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center">
                <Bot className="w-3.5 h-3.5 text-white" />
              </div>
              <div>
                <h2 className="text-xs font-extrabold text-white leading-none">AI Video Assistent</h2>
                <span className="text-[10px] text-emerald-400 font-medium">Yaratish & Tahrir</span>
              </div>
            </div>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-2.5 text-slate-300 leading-relaxed">
              Menga xohlagan prompt yozing yoki <strong className="text-white">Ctrl+V</strong> bilan rasm/fayl tashlang: yangi ssenariy tuzaman, matnlarni kuchaytiraman yoki tanlangan sahnani o‘zgartiraman.
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Matnlarni yanada kuchliroq qil',
                '3D prizma va yangi sahna qo‘sh',
                'Issiq terrakota rangga o‘tkaz',
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={assistSending}
                  onClick={() => handleSendAssist(chip)}
                  className="px-2.5 py-1 rounded-full bg-slate-800/90 hover:bg-slate-700 text-[10px] font-semibold text-emerald-300 border border-slate-700/70 cursor-pointer text-left"
                >
                  ✨ {chip}
                </button>
              ))}
            </div>

            {(project.assistantHistory || []).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-2xl p-2.5 leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-indigo-600/25 border border-indigo-500/30 text-white ml-4'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 mr-3'
                }`}
              >
                {msg.attachmentPreviewUrl && (
                  <img
                    src={msg.attachmentPreviewUrl}
                    alt={msg.attachmentName || 'biriktirma'}
                    className="w-full h-24 object-cover rounded-xl mb-1.5 border border-slate-700"
                  />
                )}
                {msg.attachmentName && !msg.attachmentPreviewUrl && (
                  <div className="flex items-center gap-1 text-[10px] text-emerald-300 mb-1">
                    <FileText className="w-3 h-3" /> {msg.attachmentName}
                  </div>
                )}
                <p>{msg.content}</p>
              </div>
            ))}

            {assistSending && (
              <div className="flex items-center gap-2 text-emerald-400 text-[11px] font-semibold p-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>AI Assistent sahnani yangilamoqda...</span>
              </div>
            )}
            {assistError && <p className="text-[11px] text-rose-400 px-1">⚠️ {assistError}</p>}
            <div ref={assistEndRef} />
          </div>

          {/* Assistant Input + File/Paste */}
          <div className="shrink-0 border-t border-slate-800/80 p-2.5 bg-[#080d18] space-y-2">
            {assistAttachment && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-2 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {assistAttachment.kind === 'image' && assistAttachment.dataUrl ? (
                    <img src={assistAttachment.dataUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                  ) : (
                    <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-white truncate">{assistAttachment.name}</p>
                    {assistAttachment.kind === 'image' && (
                      <select
                        value={assistAttachmentRole}
                        onChange={(e) => setAssistAttachmentRole(e.target.value as StudioImageRole)}
                        className="mt-1 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-emerald-300 outline-none"
                      >
                        <option value="auto">Avto (AI hal qiladi)</option>
                        <option value="scene_photo">Sahna rasmi / Namuna</option>
                        <option value="brand_logo">Brend logotipi</option>
                        <option value="style_reference">Stil namunasi</option>
                      </select>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAssistAttachment(null)}
                  className="text-slate-400 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-1.5 bg-slate-900 border border-slate-700/80 rounded-2xl p-1.5">
              <label
                title="Fayl yuklash (Ctrl+V ham ishlaydi)"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-emerald-400 cursor-pointer shrink-0"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*,.txt,.md,.srt,.json"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) handleClipboardFiles(Array.from(e.target.files), 'assistant');
                    e.target.value = '';
                  }}
                />
              </label>

              <textarea
                rows={2}
                value={assistInput}
                onChange={(e) => setAssistInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendAssist();
                  }
                }}
                placeholder="Prompt yozing yoki rasm tashlang (Enter)..."
                className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 outline-none resize-none py-1.5 px-1"
              />

              <button
                type="button"
                disabled={assistSending || (!assistInput.trim() && !assistAttachment)}
                onClick={() => handleSendAssist()}
                className="p-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Pro Multi-Track Timeline with Time Ruler & Playhead */}
      <footer className="shrink-0 border-t border-slate-800/90 bg-[#090e1a] px-3 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Timeline ({project.beats.length} sahna • {totalDuration}s)
            </span>
            {project.bgMusicPreset && project.bgMusicPreset !== 'none' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300">
                <Music className="w-3 h-3" /> {project.bgMusicPreset}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleAddScene('text')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-emerald-400" /> Matn
            </button>
            <button
              type="button"
              onClick={() => handleAddScene('steps')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-indigo-400" /> 2.5D Bloklar
            </button>
            <button
              type="button"
              onClick={() => handleAddScene('metrics')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-sky-400" /> Statistika
            </button>
            <button
              type="button"
              onClick={() => handleAddScene('photo')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-amber-400" /> Rasm
            </button>
          </div>
        </div>

        {/* Clickable Global Progress / Playhead Ruler */}
        <div
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            const t = frac * totalDuration;
            playTimeRef.current = t;
            setCurrentTime(t);
            lastAudioBeatIdRef.current = null;
          }}
          className="relative h-3 w-full bg-slate-900 rounded-full mb-2 cursor-pointer overflow-hidden border border-slate-800"
        >
          <div
            className="h-full bg-gradient-to-r from-emerald-500/40 to-indigo-500/40"
            style={{ width: `${playheadPct}%` }}
          />
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-emerald-400 shadow-[0_0_8px_#34d399]"
            style={{ left: `${playheadPct}%` }}
          />
        </div>

        <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
          {beatSpans.map(({ beat, idx, start, end }) => {
            const active = idx === selectedBeatIdx;
            const isNowPlaying = currentTime >= start && currentTime < end;
            return (
              <div
                key={beat.id}
                onClick={() => handleSelectBeat(idx)}
                style={{ minWidth: `${Math.max(155, Math.round(beat.durationSec * 38))}px` }}
                className={`rounded-xl border p-2 cursor-pointer transition-all flex flex-col justify-between shrink-0 ${
                  active
                    ? 'bg-slate-800/95 border-emerald-400 shadow-lg shadow-emerald-500/10'
                    : isNowPlaying
                    ? 'bg-slate-900 border-indigo-400/70'
                    : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px] mb-1">
                  <span className="font-bold text-emerald-400 truncate">
                    #{idx + 1} · {beat.kicker || beat.archetype}
                  </span>
                  <span className="font-mono text-slate-400">{beat.durationSec.toFixed(1)}s</span>
                </div>

                <div className="flex items-center gap-1.5 mb-1.5">
                  {beat.imageDataUrl && (
                    <img src={beat.imageDataUrl} alt="" className="w-6 h-6 rounded object-cover shrink-0 border border-slate-700" />
                  )}
                  <p className="text-xs font-bold text-white truncate">{beat.headline || 'Klip'}</p>
                </div>

                <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                      beat.videoUrl
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : beat.audioDataUrl
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {beat.videoUrl ? 'Video' : beat.audioDataUrl ? '🔊 TTS' : 'Ovozsiz'}
                  </span>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveBeat(idx, -1);
                      }}
                      className="p-0.5 hover:text-white text-slate-400 cursor-pointer"
                      title="Chapga surish"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveBeat(idx, 1);
                      }}
                      className="p-0.5 hover:text-white text-slate-400 cursor-pointer"
                      title="O‘ngga surish"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const clone: StudioBeat = { ...beat, id: `beat-${Date.now().toString(36)}` };
                        updateProject((p) => {
                          const next = [...p.beats];
                          next.splice(idx + 1, 0, clone);
                          return { ...p, beats: next };
                        });
                      }}
                      className="p-0.5 hover:text-white text-slate-400 cursor-pointer"
                      title="Nusxalash"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {project.beats.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteBeat(idx);
                        }}
                        className="p-0.5 hover:text-rose-400 text-slate-400 cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </footer>
    </div>
  );
};
