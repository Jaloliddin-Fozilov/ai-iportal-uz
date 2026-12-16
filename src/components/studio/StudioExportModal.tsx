'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, Film, Loader2, Volume2, VolumeX, X } from 'lucide-react';
import type { StudioProject } from '@/lib/studio/types';
import {
  exportStudioProjectToMp4,
  isWebCodecsMp4Supported,
  type ClientVideoExportResult,
  type ExportQuality,
} from '@/lib/studio/clientMp4Exporter';
import {
  isClientGapiringSupported,
  synthesizeProjectVoicesOnDevice,
} from '@/lib/studio/clientGapiringTts';
import { getStudioAuthHeaders } from '@/lib/studio/clientMediaHelper';
import { saveClientVideoBlob } from '@/lib/storage/clientVideoBlobStore';
import { addVideoToGallery } from '@/lib/storage/clientGalleryStore';

interface StudioExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: StudioProject;
  totalDuration: number;
  onProjectUpdated?: (updated: StudioProject) => void;
}

export const StudioExportModal: React.FC<StudioExportModalProps> = ({
  isOpen,
  onClose,
  project,
  totalDuration,
  onProjectUpdated,
}) => {
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [quality, setQuality] = useState<ExportQuality>('hd');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [autoSynthesizeMissing, setAutoSynthesizeMissing] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClientVideoExportResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const webCodecsOk = isWebCodecsMp4Supported();

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  const targetDims = (() => {
    const factor = quality === 'fullhd' ? 1.5 : 1;
    let w = Math.round(project.width * factor);
    let h = Math.round(project.height * factor);
    if (project.aspectRatio === '1:1' && quality === 'fullhd') {
      w = 1080;
      h = 1080;
    }
    return { w: w - (w % 2), h: h - (h % 2) };
  })();

  const voicedCount = project.beats.filter((b) => Boolean(b.audioDataUrl)).length;
  const missingVoiceCount = project.beats.filter((b) => b.narration.trim() && !b.audioDataUrl).length;
  const hasBgMusic = Boolean(project.bgMusicPreset && project.bgMusicPreset !== 'none');

  const handleStartExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setError(null);
    setResult(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setProgress(2);
    setStage('Qurilma GPU eksporti tayyorlanmoqda...');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let exportProject = project;
      if (autoSynthesizeMissing && missingVoiceCount > 0) {
        setStage(`Yetishmayotgan ${missingVoiceCount} ta sahna ovozi yaratilmoqda...`);
        if (project.language === 'uz' && isClientGapiringSupported()) {
          try {
            exportProject = await synthesizeProjectVoicesOnDevice({
              project,
              forceAll: false,
              onProgress: (pct, stg) => {
                setProgress(Math.min(20, Math.round(pct * 0.2)));
                setStage(stg);
              },
            });
          } catch (ttsErr) {
            console.warn('[ExportModal] Device TTS fallback to server:', ttsErr);
          }
        }

        const stillMissing = exportProject.beats.some((b) => b.narration.trim() && !b.audioDataUrl);
        if (stillMissing) {
          const filledBeats = await Promise.all(
            exportProject.beats.map(async (b) => {
              if (!b.narration.trim() || b.audioDataUrl) return b;
              try {
                const resp = await fetch(`/api/v1/videos/studio/${project.id}/tts`, {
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
                const td = await resp.json();
                if (td.success && td.audioDataUrl) {
                  return {
                    ...b,
                    audioDataUrl: td.audioDataUrl,
                    audioDurationSec: td.audioDurationSec,
                    durationSec: Math.max(b.durationSec, td.audioDurationSec || b.durationSec),
                  };
                }
              } catch {}
              return b;
            })
          );
          exportProject = { ...exportProject, beats: filledBeats };
        }

        if (exportProject !== project) {
          onProjectUpdated?.(exportProject);
        }
      }

      const res = await exportStudioProjectToMp4({
        project: exportProject,
        fps,
        quality,
        signal: controller.signal,
        onProgress: (pct, stg) => {
          setProgress(pct);
          setStage(stg);
        },
      });

      const url = URL.createObjectURL(res.blob);
      setPreviewUrl(url);
      setResult(res);

      if (saveToLibrary) {
        const saved = await saveClientVideoBlob({
          blob: res.blob,
          projectId: project.id,
          title: project.title,
        });
        addVideoToGallery(
          project.title,
          saved.url,
          res.engine === 'webcodecs-h264' ? 'Client GPU Studio' : 'Client Device Video',
          project.aspectRatio,
          true
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Eksportda xatolik yuz berdi.');
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (isExporting && abortRef.current) {
      abortRef.current.abort();
      return;
    }
    onClose();
  };

  const handleDownload = () => {
    if (!previewUrl || !result) return;
    const safeName =
      project.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 48) || 'iportal-studio';
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `${safeName}.${result.fileExt}`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-[#12151d] border border-[#282e3e] shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#222735] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white leading-tight">Qurilmada Video Eksport</h2>
              <p className="text-[11px] text-slate-400">
                {webCodecsOk ? 'WebCodecs H.264 + AAC · 100% lokal GPU' : 'Brauzer MediaRecorder · Lokal'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1e2330] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Result Preview State */}
          {result && previewUrl ? (
            <div className="space-y-4">
              <div className="rounded-xl overflow-hidden bg-black border border-[#282f40] max-h-64 flex items-center justify-center">
                <video
                  src={previewUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-64 w-full object-contain"
                />
              </div>

              <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Video muvaffaqiyatli tayyorlandi</span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-300">
                  {(result.blob.size / 1024 / 1024).toFixed(2)} MB ·{' '}
                  {result.hasAudio
                    ? `Audio (${result.audioCodec === 'opus' ? 'Opus' : result.audioCodec === 'aac' ? 'AAC' : 'Bor'})`
                    : 'Ovozsiz'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#1c202c] hover:bg-[#252b3b] text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Sozlamalarga qaytish
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Yuklab olish (.{result.fileExt})</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-2 bg-[#0d1016] border border-[#222735] rounded-xl p-3 text-center">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">O‘lcham</div>
                  <div className="text-xs font-mono font-bold text-white mt-0.5">
                    {targetDims.w}×{targetDims.h}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Davomiylik</div>
                  <div className="text-xs font-mono font-bold text-white mt-0.5">
                    {totalDuration.toFixed(1)}s
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Sahnalar</div>
                  <div className="text-xs font-mono font-bold text-white mt-0.5">
                    {project.beats.length} ta
                  </div>
                </div>
              </div>

              {/* Audio Readiness Status */}
              {missingVoiceCount > 0 ? (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-300">
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{missingVoiceCount} ta sahnada diktor ovozi hali yaratilmagan</span>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSynthesizeMissing}
                      disabled={isExporting}
                      onChange={(e) => setAutoSynthesizeMissing(e.target.checked)}
                      className="accent-amber-400 rounded cursor-pointer"
                    />
                    <span>Eksportdan oldin ovozlarni avtomatik yaratish</span>
                  </label>
                </div>
              ) : voicedCount > 0 || hasBgMusic ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-[11px] font-medium text-emerald-300">
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Audio tayyor: {voicedCount} ta sahna ovozi
                    {hasBgMusic ? ' + fon musiqasi' : ''}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl bg-[#161922] border border-[#252a38] px-3 py-2 text-[11px] text-slate-400">
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  <span>Loyihada diktor ovozi va fon musiqasi yo‘q</span>
                </div>
              )}

              {/* Quality Selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-300">Video sifati</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'hd', label: 'HD (720p)', desc: 'Tez eksport, ijtimoiy tarmoqlar uchun' },
                      { id: 'fullhd', label: 'Full HD (1080p)', desc: 'Yuqori aniqlikdagi kristall tasvir' },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setQuality(q.id)}
                      className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        quality === q.id
                          ? 'bg-emerald-500/12 border-emerald-500/70'
                          : 'bg-[#161922] border-[#252a38] hover:border-[#363e54]'
                      }`}
                    >
                      <div className={`text-xs font-bold ${quality === q.id ? 'text-emerald-300' : 'text-white'}`}>
                        {q.label}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{q.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* FPS Selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-300">Kadr tezligi (FPS)</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { v: 24, label: '24 FPS', sub: 'Kino' },
                      { v: 30, label: '30 FPS', sub: 'Standart' },
                      { v: 60, label: '60 FPS', sub: 'Ultra silliq' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.v}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setFps(f.v)}
                      className={`py-2 px-2 rounded-xl border text-center transition-colors cursor-pointer ${
                        fps === f.v
                          ? 'bg-emerald-500/12 border-emerald-500/70 text-emerald-300'
                          : 'bg-[#161922] border-[#252a38] text-slate-300 hover:border-[#363e54]'
                      }`}
                    >
                      <div className="text-xs font-mono font-bold">{f.label}</div>
                      <div className="text-[10px] text-slate-400">{f.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={saveToLibrary}
                  disabled={isExporting}
                  onChange={(e) => setSaveToLibrary(e.target.checked)}
                  className="accent-emerald-500 rounded cursor-pointer"
                />
                <span>Eksportdan keyin Kutubxonaga (Library) saqlash</span>
              </label>

              {isExporting && (
                <div className="space-y-2 bg-[#0d1016] border border-[#252b3b] rounded-xl p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-emerald-300 font-medium truncate">{stage}</span>
                    <span className="font-mono tabular-nums font-bold text-white">{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#1e2330] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-150"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 rounded-xl bg-[#1c202c] hover:bg-[#252b3b] text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  {isExporting ? 'Bekor qilish' : 'Yopish'}
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleStartExport}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs shadow-lg shadow-emerald-500/15 cursor-pointer"
                >
                  {isExporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Film className="w-4 h-4" />
                  )}
                  <span>{isExporting ? 'Eksport qilinmoqda...' : 'Eksportni boshlash'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
