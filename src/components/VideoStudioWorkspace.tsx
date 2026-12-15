'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Clapperboard,
  Copy,
  Cpu,
  Download,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { VideoAspectRatio } from '@/lib/ai/videoService';
import {
  getDimensionsForAspect,
  STUDIO_THEME_PRESETS,
  type Studio3DKind,
  type StudioBeat,
  type StudioBeatArchetype,
  type StudioCameraMove,
  type StudioCinematicLook,
  type StudioProject,
  type StudioTransition,
} from '@/lib/studio/types';
import { StudioCanvasCompositor } from '@/lib/studio/clientRenderer';
import { exportStudioProjectToMp4, isWebCodecsMp4Supported } from '@/lib/studio/clientMp4Exporter';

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
  { value: 'video_clip', label: 'AI Video klip' },
  { value: 'brand_logo_outro', label: 'Brend yakuni' },
];

const HERO_3D_OPTIONS: { value: Studio3DKind; label: string }[] = [
  { value: 'globe', label: '3D Globus' },
  { value: 'prism', label: '3D Prizma' },
  { value: 'crystal', label: '3D Kristall' },
  { value: 'rings', label: 'Orbital Halqalar' },
  { value: 'torus_knot', label: 'Torus Haykal' },
  { value: 'none', label: '3D siz' },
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

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioMuted, setAudioMuted] = useState(false);

  // Saving & Export state
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStage, setExportStage] = useState('');
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportStats, setExportStats] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Per-beat media/TTS loading states
  const [ttsLoadingBeatId, setTtsLoadingBeatId] = useState<string | null>(null);
  const [aiMediaLoading, setAiMediaLoading] = useState<string | null>(null);
  const [clipPromptModalOpen, setClipPromptModalOpen] = useState(false);
  const [clipPrompt, setClipPrompt] = useState('');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorRef = useRef<StudioCanvasCompositor | null>(null);
  const playTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const lastAudioBeatIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const authToken = typeof window !== 'undefined' ? localStorage.getItem('iportal_token') || '' : '';

  const webCodecsSupported = useMemo(() => isWebCodecsMp4Supported(), []);

  // Load Studio project
  useEffect(() => {
    let active = true;
    fetch(`/api/v1/videos/studio/${projectId}`)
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
      compositorRef.current.renderFrame(ctx, project, tSec);
    },
    [project]
  );

  // Preload media assets whenever project images/videos change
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
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
    };
  }, []);

  // Redraw preview immediately on any edit
  useEffect(() => {
    if (!project) return;
    drawSingleFrame(currentTime);
  }, [project, currentTime, drawSingleFrame]);

  // Sync TTS audio playback on beat entry while playing
  const syncAudioForTime = useCallback(
    (tSec: number, playing: boolean) => {
      if (!playing || audioMuted || !beatSpans.length) {
        if (audioElRef.current && !audioElRef.current.paused) {
          audioElRef.current.pause();
        }
        return;
      }
      const active = beatSpans.find((s) => tSec >= s.start && tSec < s.end);
      if (!active) return;

      if (lastAudioBeatIdRef.current !== active.beat.id) {
        lastAudioBeatIdRef.current = active.beat.id;
        if (audioElRef.current) {
          audioElRef.current.pause();
        }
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

  // 60 FPS Preview Loop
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

  // Auto-save debounced to /api/v1/videos/studio/[projectId]
  const scheduleSave = useCallback(
    (nextProj: StudioProject) => {
      setSaveState('dirty');
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        setSaveState('saving');
        try {
          await fetch(`/api/v1/videos/studio/${nextProj.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: nextProj.title,
              aspectRatio: nextProj.aspectRatio,
              hero3dKind: nextProj.hero3dKind,
              cinematicLook: nextProj.cinematicLook,
              themeId: nextProj.themeId,
              palette: nextProj.palette,
              userLogoDataUrl: nextProj.userLogoDataUrl,
              beats: nextProj.beats,
            }),
          });
          setSaveState('saved');
        } catch {
          setSaveState('dirty');
        }
      }, 650);
    },
    []
  );

  const updateProject = useCallback(
    (updater: (prev: StudioProject) => StudioProject) => {
      setProject((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave]
  );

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
      playTimeRef.current = span.start + 0.6;
      setCurrentTime(span.start + 0.6);
      lastAudioBeatIdRef.current = null;
    }
  };

  const handleAddScene = (kind: 'text' | 'photo' | 'metrics' | 'steps') => {
    if (!project) return;
    const newId = `beat-${Date.now().toString(36)}`;
    const insertAt = Math.min(project.beats.length, selectedBeatIdx + 1);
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
      subline: 'Bu sahnani o‘ng paneldan tahrirlashingiz mumkin.',
      narration: 'Yangi qo‘shilgan sahna uchun qisqa diktor matni.',
      ...(kind === 'metrics'
        ? {
            metrics: [
              { value: '100%', label: 'Sifat', note: 'Tekshirilgan natija' },
              { value: '2x', label: 'Tezlik', note: 'Samarali ishlash' },
              { value: '24/7', label: 'Qo‘llab-quvvatlash', note: 'Doimiy aloqa' },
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
    updateProject((prev) => {
      const next = prev.beats.filter((_, i) => i !== idx);
      return { ...prev, beats: next };
    });
    setSelectedBeatIdx((prev) => Math.max(0, prev >= idx ? prev - 1 : prev));
  };

  const handleRegenerateTts = async () => {
    if (!project || !selectedBeat || !selectedBeat.narration.trim()) return;
    setTtsLoadingBeatId(selectedBeat.id);
    try {
      const res = await fetch(`/api/v1/videos/studio/${project.id}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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

  const handleUploadBeatImage = (e: React.ChangeEvent<HTMLInputElement>, target: 'beat' | 'logo') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      if (target === 'logo') {
        updateProject((prev) => ({ ...prev, userLogoDataUrl: dataUrl }));
      } else {
        updateSelectedBeat({
          imageDataUrl: dataUrl,
          archetype: selectedBeat?.archetype === 'video_clip' ? 'photo_story_card' : 'photo_story_card',
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGenerateAiPhotoForBeat = async () => {
    if (!project || !selectedBeat) return;
    const p = selectedBeat.photoPrompt || `${selectedBeat.headline}, ${project.title}, cinematic photography`;
    setAiMediaLoading('photo');
    try {
      const res = await fetch('/api/v1/images/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}`, 'X-User-Token': authToken } : {}),
        },
        body: JSON.stringify({
          prompt: p,
          size: project.aspectRatio === '9:16' ? '768x1344' : project.aspectRatio === '1:1' ? '1024x1024' : '1344x768',
        }),
      });
      const data = await res.json();
      const url = data?.data?.[0]?.url || data?.url;
      if (url) {
        updateSelectedBeat({ imageDataUrl: url, archetype: 'photo_story_card', photoPrompt: p });
      }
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
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}`, 'X-User-Token': authToken } : {}),
        },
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
        if (st.status === 'failed') {
          throw new Error(st.error || 'AI klip yaratishda xatolik.');
        }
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
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}`, 'X-User-Token': authToken } : {}),
        },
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
          className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm hover:bg-emerald-400 transition-colors"
        >
          Studio bosh sahifasiga qaytish
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#070b14] text-slate-100 font-sans select-none">
      {/* Top Studio Header Bar */}
      <header className="shrink-0 border-b border-slate-800/80 bg-[#0b1120]/95 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Chat</span>
          </Link>

          <div className="flex items-center gap-2 min-w-0">
            <Clapperboard className="w-4 h-4 text-emerald-400 shrink-0" />
            <input
              value={project.title}
              onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value }))}
              className="bg-transparent border-b border-transparent focus:border-emerald-500 outline-none text-sm font-bold text-white px-1 py-0.5 w-40 sm:w-56 truncate"
              aria-label="Loyiha nomi"
            />
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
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
        </div>

        {/* Global Format, 3D & Theme Controls */}
        <div className="flex flex-wrap items-center gap-2">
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

          <select
            value={project.hero3dKind}
            onChange={(e) => updateProject((p) => ({ ...p, hero3dKind: e.target.value as Studio3DKind }))}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 outline-none cursor-pointer"
            title="3D Sahna"
          >
            {HERO_3D_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={project.cinematicLook}
            onChange={(e) => updateProject((p) => ({ ...p, cinematicLook: e.target.value as StudioCinematicLook }))}
            className="hidden sm:block bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 outline-none cursor-pointer"
            title="Kinematografik rang"
          >
            <option value="golden-hour-cinema">Oltin quyosh (Cinema)</option>
            <option value="deep-space-telemetry">Kosmik 3D</option>
            <option value="warm-artisan-atelier">Issiq studiya</option>
            <option value="editorial-documentary">Hujjatli uslub</option>
          </select>

          <select
            value={project.themeId}
            onChange={(e) => {
              const tid = e.target.value;
              const preset = STUDIO_THEME_PRESETS[tid];
              if (preset) {
                updateProject((p) => ({ ...p, themeId: tid, palette: preset.palette }));
              }
            }}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 outline-none cursor-pointer"
            title="Rang mavzusi"
          >
            {Object.entries(STUDIO_THEME_PRESETS).map(([id, item]) => (
              <option key={id} value={id}>
                {item.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isExporting}
            onClick={webCodecsSupported ? handleClientMp4Export : handleServerFallbackExport}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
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

      {/* Progress / Export Toast Banner */}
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
                  <Download className="w-3.5 h-3.5" /> Qayta yuklab olish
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

      {/* Main Workspace: Preview Stage + Right Inspector */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Center Canvas Stage */}
        <section className="lg:col-span-7 xl:col-span-8 flex flex-col items-center justify-between bg-[#050811] p-3 sm:p-5 overflow-hidden relative">
          <div className="w-full flex items-center justify-between text-[11px] text-slate-400 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">
                Skilar: <strong className="text-slate-200">{project.appliedSkills.slice(0, 4).join(' · ')}</strong>
              </span>
            </div>
            <span className="font-mono shrink-0 text-slate-300">
              {project.width}×{project.height} • 60 FPS Preview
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

          {/* Transport Controls */}
          <div className="w-full max-w-2xl mt-3 bg-[#0b1120] border border-slate-800/90 rounded-2xl px-3.5 py-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="w-8 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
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
              className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                audioMuted ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Right Scene Inspector */}
        <aside className="lg:col-span-5 xl:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-800/80 bg-[#0b1120] overflow-y-auto p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                Sahna #{selectedBeatIdx + 1} Tahriri
              </h2>
            </div>
            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer">
              <Upload className="w-3 h-3" />
              <span>Logo</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadBeatImage(e, 'logo')} />
            </label>
          </div>

          {/* Archetype, Duration & Motion */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Sahna turi</label>
              <select
                value={selectedBeat.archetype}
                onChange={(e) => updateSelectedBeat({ archetype: e.target.value as StudioBeatArchetype })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs font-semibold text-white outline-none"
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
                Davomiyligi ({selectedBeat.durationSec.toFixed(1)}s)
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
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none"
              >
                <option value="colour-flood">Rang to‘lqini</option>
                <option value="whip">Tez surish (Whip)</option>
                <option value="iris">Doira ochilishi (Iris)</option>
                <option value="blur-swap">Fokus almashuvi</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">3D Kamera harakati</label>
              <select
                value={selectedBeat.cameraMove}
                onChange={(e) => updateSelectedBeat({ cameraMove: e.target.value as StudioCameraMove })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none"
              >
                <option value="push-in">Yaqinlashish (Push-in)</option>
                <option value="orbit-right">Yon aylanish (Orbit)</option>
                <option value="pull-back">Uzoqlashish (Pull-back)</option>
                <option value="settle">Tinch fokus (Settle)</option>
              </select>
            </div>
          </div>

          {/* Core Screen & Voiceover Copy */}
          <div className="space-y-2.5 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Yuqori yorliq (Kicker)</label>
              <input
                value={selectedBeat.kicker}
                onChange={(e) => updateSelectedBeat({ kicker: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Asosiy sarlavha (Ekranda)</label>
              <input
                value={selectedBeat.headline}
                onChange={(e) => updateSelectedBeat({ headline: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-bold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Qo‘shimcha matn (Subline)</label>
              <input
                value={selectedBeat.subline}
                onChange={(e) => updateSelectedBeat({ subline: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold uppercase text-slate-400">Diktor matni & Subtitr</label>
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
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-500 resize-none"
              />
            </div>
          </div>

          {/* Dynamic Structured Items Editor */}
          {selectedBeat.archetype === 'bento_metrics' && (
            <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400">Statistika kartalari</span>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedBeat({
                      metrics: [...(selectedBeat.metrics || []), { value: '100%', label: 'Yangi', note: 'Izoh' }].slice(0, 3),
                    })
                  }
                  className="text-[11px] text-emerald-400 font-bold cursor-pointer"
                >
                  + Karta
                </button>
              </div>
              {(selectedBeat.metrics || []).map((m, mi) => (
                <div key={mi} className="grid grid-cols-3 gap-1.5 bg-slate-950 p-2 rounded-xl border border-slate-800/80">
                  <input
                    value={m.label}
                    placeholder="Nomi"
                    onChange={(e) => {
                      const next = [...(selectedBeat.metrics || [])];
                      next[mi] = { ...m, label: e.target.value };
                      updateSelectedBeat({ metrics: next });
                    }}
                    className="bg-slate-900 px-2 py-1 rounded-lg text-[11px] text-white outline-none"
                  />
                  <input
                    value={m.value}
                    placeholder="Qiymat"
                    onChange={(e) => {
                      const next = [...(selectedBeat.metrics || [])];
                      next[mi] = { ...m, value: e.target.value };
                      updateSelectedBeat({ metrics: next });
                    }}
                    className="bg-slate-900 px-2 py-1 rounded-lg text-[11px] font-bold text-emerald-400 outline-none"
                  />
                  <input
                    value={m.note}
                    placeholder="Izoh"
                    onChange={(e) => {
                      const next = [...(selectedBeat.metrics || [])];
                      next[mi] = { ...m, note: e.target.value };
                      updateSelectedBeat({ metrics: next });
                    }}
                    className="bg-slate-900 px-2 py-1 rounded-lg text-[11px] text-slate-300 outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {(selectedBeat.archetype === 'isometric_stack' || selectedBeat.archetype === 'timeline_steps') && (
            <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400">Bosqich / Qatlamlar</span>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedBeat({
                      steps: [
                        ...(selectedBeat.steps || []),
                        { step: `0${(selectedBeat.steps?.length || 0) + 1}`, title: 'Yangi qadam', detail: 'Tafsilot' },
                      ].slice(0, 4),
                    })
                  }
                  className="text-[11px] text-emerald-400 font-bold cursor-pointer"
                >
                  + Qadam
                </button>
              </div>
              {(selectedBeat.steps || []).map((st, si) => (
                <div key={si} className="grid grid-cols-6 gap-1.5 bg-slate-950 p-2 rounded-xl border border-slate-800/80">
                  <input
                    value={st.step}
                    onChange={(e) => {
                      const next = [...(selectedBeat.steps || [])];
                      next[si] = { ...st, step: e.target.value };
                      updateSelectedBeat({ steps: next });
                    }}
                    className="col-span-1 bg-slate-900 px-2 py-1 rounded-lg text-[11px] font-bold text-emerald-400 outline-none"
                  />
                  <input
                    value={st.title}
                    onChange={(e) => {
                      const next = [...(selectedBeat.steps || [])];
                      next[si] = { ...st, title: e.target.value };
                      updateSelectedBeat({ steps: next });
                    }}
                    className="col-span-2 bg-slate-900 px-2 py-1 rounded-lg text-[11px] font-semibold text-white outline-none"
                  />
                  <input
                    value={st.detail}
                    onChange={(e) => {
                      const next = [...(selectedBeat.steps || [])];
                      next[si] = { ...st, detail: e.target.value };
                      updateSelectedBeat({ steps: next });
                    }}
                    className="col-span-3 bg-slate-900 px-2 py-1 rounded-lg text-[11px] text-slate-300 outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {selectedBeat.archetype === 'map_route_flow' && (
            <div className="space-y-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400">Xarita bekatlari</span>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedBeat({
                      stops: [
                        ...(selectedBeat.stops || []),
                        { name: 'Bekat', tag: `0${(selectedBeat.stops?.length || 0) + 1}`, fact: 'Manzil haqida fakt' },
                      ].slice(0, 4),
                    })
                  }
                  className="text-[11px] text-emerald-400 font-bold cursor-pointer"
                >
                  + Bekat
                </button>
              </div>
              {(selectedBeat.stops || []).map((st, si) => (
                <div key={si} className="grid grid-cols-6 gap-1.5 bg-slate-950 p-2 rounded-xl border border-slate-800/80">
                  <input
                    value={st.tag}
                    onChange={(e) => {
                      const next = [...(selectedBeat.stops || [])];
                      next[si] = { ...st, tag: e.target.value };
                      updateSelectedBeat({ stops: next });
                    }}
                    className="col-span-2 bg-slate-900 px-2 py-1 rounded-lg text-[11px] text-sky-400 outline-none"
                  />
                  <input
                    value={st.name}
                    onChange={(e) => {
                      const next = [...(selectedBeat.stops || [])];
                      next[si] = { ...st, name: e.target.value };
                      updateSelectedBeat({ stops: next });
                    }}
                    className="col-span-2 bg-slate-900 px-2 py-1 rounded-lg text-[11px] font-bold text-white outline-none"
                  />
                  <input
                    value={st.fact}
                    onChange={(e) => {
                      const next = [...(selectedBeat.stops || [])];
                      next[si] = { ...st, fact: e.target.value };
                      updateSelectedBeat({ stops: next });
                    }}
                    className="col-span-2 bg-slate-900 px-2 py-1 rounded-lg text-[11px] text-slate-300 outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Media & Insert AI Video Clip Controls */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3 space-y-2">
            <span className="block text-[10px] font-bold uppercase text-slate-400">Rasm & AI Video qo‘shish</span>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Rasm yuklash</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadBeatImage(e, 'beat')} />
              </label>

              <button
                type="button"
                disabled={aiMediaLoading === 'photo'}
                onClick={handleGenerateAiPhotoForBeat}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                {aiMediaLoading === 'photo' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                )}
                <span>AI Rasm yaratish</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setClipPromptModalOpen((v) => !v)}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-indigo-300 text-xs font-bold cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              <span>Orasiga AI Cinema video klip qo‘shish</span>
            </button>

            {clipPromptModalOpen && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-2">
                <textarea
                  rows={2}
                  value={clipPrompt}
                  onChange={(e) => setClipPrompt(e.target.value)}
                  placeholder="Masalan: Samarqand Registon maydoniga oltin quyosh nuri tushayotgan dron kadr..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none resize-none"
                />
                <button
                  type="button"
                  disabled={aiMediaLoading === 'cinema' || !clipPrompt.trim()}
                  onClick={handleInsertAiCinemaClip}
                  className="w-full py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {aiMediaLoading === 'cinema' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> AI Klip yaratilmoqda...
                    </>
                  ) : (
                    'Yaratib sahnalar orasiga qo‘shish'
                  )}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Multi-Track Timeline */}
      <footer className="shrink-0 border-t border-slate-800/90 bg-[#090e1a] px-3 sm:px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Timeline ({project.beats.length} sahna • {totalDuration}s)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleAddScene('text')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-emerald-400" /> Matn sahna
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
              <Plus className="w-3 h-3 text-amber-400" /> Rasm sahna
            </button>
          </div>
        </div>

        <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
          {beatSpans.map(({ beat, idx, start, end }) => {
            const active = idx === selectedBeatIdx;
            const isNowPlaying = currentTime >= start && currentTime < end;
            return (
              <div
                key={beat.id}
                onClick={() => handleSelectBeat(idx)}
                style={{ minWidth: `${Math.max(150, Math.round(beat.durationSec * 40))}px` }}
                className={`group rounded-xl border p-2 cursor-pointer transition-all flex flex-col justify-between shrink-0 ${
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

                <p className="text-xs font-bold text-white truncate mb-1.5">{beat.headline || 'Klip'}</p>

                {/* Audio track indicator + quick reorder/delete */}
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                      beat.audioDataUrl
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : beat.videoUrl
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {beat.videoUrl ? 'AI Video' : beat.audioDataUrl ? '🔊 TTS Audio' : 'Ovozsiz'}
                  </span>

                  <div className="flex items-center gap-0.5 opacity-85">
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
