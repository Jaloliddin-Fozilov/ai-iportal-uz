'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  Clapperboard,
  Clock,
  Cpu,
  FileText,
  Film,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { VideoAspectRatio } from '@/lib/ai/videoService';
import type { StudioImageRole, StudioTemplateId } from '@/lib/studio/types';
import { getStudioTemplate } from '@/lib/studio/templates';
import { TemplateGallery } from '@/components/studio/TemplateGallery';
import {
  extractFilesFromClipboard,
  getStudioAuthHeaders,
  readBrowserFileForStudio,
  type ParsedStudioFile,
} from '@/lib/studio/clientMediaHelper';

interface ProjectSummary {
  id: string;
  title: string;
  aspectRatio: VideoAspectRatio;
  beatCount: number;
  totalDuration: number;
  accent?: string;
  ground?: string;
  updatedAt: number;
}

const STARTER_TEMPLATES: {
  title: string;
  tag: string;
  aspect: VideoAspectRatio;
  duration: number;
  prompt: string;
}[] = [
  {
    title: 'Mahsulot taqdimoti',
    tag: '16:9 · Promo',
    aspect: '16:9',
    duration: 18,
    prompt:
      'Yangi avlod AI ish platformasi uchun zamonaviy taqdimot videosi: muammo, 3 ta asosiy ustunlik ko‘rsatkichi va kuchli yakuniy chaqiruv.',
  },
  {
    title: 'Reels / Shorts Explainer',
    tag: '9:16 · Vertikal',
    aspect: '9:16',
    duration: 15,
    prompt:
      'Sun’iy intellekt yordamida kunlik ishni 3 barobar tezlashtirishning 3 ta oddiy qadami haqida dinamik vertikal Reels video.',
  },
  {
    title: 'Sayohat xaritasi',
    tag: '16:9 · Marshrut',
    aspect: '16:9',
    duration: 20,
    prompt:
      'Toshkentdan Samarqand va Buxoroga tezyurar poyezd sayohati: xarita marshruti, tarixiy maskanlar va qiziqarli faktlar.',
  },
  {
    title: 'Taqqoslash (Oldin vs Keyin)',
    tag: '1:1 · Tahlil',
    aspect: '1:1',
    duration: 16,
    prompt:
      'An’anaviy qo‘lda video montaj va qurilmada ishlaydigan AI Video Studio o‘rtasidagi farqni aniq faktlar bilan taqqoslash.',
  },
];

function formatRelativeTime(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Hozirgina';
  if (diffMin < 60) return `${diffMin} daq oldin`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} soat oldin`;
  return `${Math.floor(diffH / 24)} kun oldin`;
}

export default function StudioHomePage() {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [selectedTemplateId, setSelectedTemplateId] = useState<StudioTemplateId | 'auto'>('auto');
  const [durationSec, setDurationSec] = useState<number>(18);
  const [withAudio, setWithAudio] = useState<boolean>(true);
  const [attachedFiles, setAttachedFiles] = useState<ParsedStudioFile[]>([]);
  const [imageRole, setImageRole] = useState<StudioImageRole>('auto');
  const [creating, setCreating] = useState(false);
  const [creatingBlank, setCreatingBlank] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);

  const loadProjects = useCallback(() => {
    fetch('/api/v1/videos/studio', { headers: getStudioAuthHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.projects)) setProjects(d.projects);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleIncomingFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).slice(0, 6);
    if (!arr.length) return;
    try {
      const parsedList: ParsedStudioFile[] = [];
      for (const f of arr) {
        const parsed = await readBrowserFileForStudio(f);
        if (parsed) parsedList.push(parsed);
      }
      if (parsedList.length) {
        setAttachedFiles((prev) => [...prev, ...parsedList].slice(0, 6));
        setError(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Faylni o‘qib bo‘lmadi.');
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const files = extractFilesFromClipboard(e.clipboardData);
    if (files.length > 0) {
      e.preventDefault();
      handleIncomingFiles(files);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!prompt.trim() && attachedFiles.length === 0) || creating || creatingBlank) return;
    setCreating(true);
    setError(null);
    const attachedImages = attachedFiles
      .filter((f) => f.kind === 'image' && f.dataUrl)
      .map((f) => f.dataUrl as string);
    const attachedText = attachedFiles
      .filter((f) => f.kind === 'text' && f.textContent)
      .map((f) => f.textContent as string)
      .join('\n\n');
    try {
      const res = await fetch('/api/v1/videos/studio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStudioAuthHeaders(),
        },
        body: JSON.stringify({
          prompt:
            prompt.trim() ||
            `Yuklangan "${attachedFiles[0]?.name || 'rasm'}" asosida professional video tayyorla`,
          aspectRatio,
          duration: durationSec,
          templateId: selectedTemplateId,
          imageDataUrl: attachedImages[0],
          extraImageDataUrls: attachedImages.slice(1),
          imageRole,
          fileTextContext: attachedText || undefined,
          withAudio,
          clientTts: withAudio,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.projectId) throw new Error(data.error || 'Loyiha tuzib bo‘lmadi.');
      router.push(withAudio ? `/studio/${data.projectId}?autoTts=1` : `/studio/${data.projectId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
      setCreating(false);
    }
  };

  const handleCreateBlank = async (overrideTemplateId?: StudioTemplateId) => {
    if (creating || creatingBlank) return;
    setCreatingBlank(true);
    setError(null);
    try {
      const tplChoice =
        overrideTemplateId || (selectedTemplateId !== 'auto' ? selectedTemplateId : 'cinema-3d');
      const res = await fetch('/api/v1/videos/studio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStudioAuthHeaders(),
        },
        body: JSON.stringify({
          mode: 'blank',
          aspectRatio,
          templateId: tplChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.projectId) throw new Error(data.error || 'Bo‘sh loyiha ochilmadi.');
      router.push(`/studio/${data.projectId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
      setCreatingBlank(false);
    }
  };

  const handleDeleteProject = async (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    await fetch(`/api/v1/videos/studio/${id}`, {
      method: 'DELETE',
      headers: getStudioAuthHeaders(),
    }).catch(() => {});
    setProjects((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div
      className="min-h-[100dvh] bg-[#0a0b0e] text-slate-100 flex flex-col"
      onPaste={handlePaste}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) handleIncomingFiles(e.dataTransfer.files);
      }}
    >
      {/* Top Studio Navigation */}
      <header className="h-12 shrink-0 border-b border-[#222633] px-4 sm:px-6 flex items-center justify-between bg-[#111318]">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#191d28] hover:bg-[#232939] border border-[#272d3d] text-xs font-semibold text-slate-200"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Chat</span>
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Clapperboard className="w-3.5 h-3.5" />
            </div>
            <span className="font-bold text-sm tracking-tight text-white">Iportal Video Studio</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 px-2.5 py-1 rounded-lg bg-[#161922] border border-[#242937]">
            <Cpu className="w-3 h-3 text-emerald-400" />
            <span>Client GPU · WebCodecs</span>
          </span>
          <button
            type="button"
            disabled={creating || creatingBlank}
            onClick={() => handleCreateBlank()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191d28] hover:bg-[#232939] border border-[#2c3345] text-xs font-semibold text-slate-200 cursor-pointer"
          >
            {creatingBlank ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5 text-emerald-400" />}
            <span>Bo‘sh loyiha</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {/* Studio Hero + Prompt Composer */}
        <section className="space-y-5">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Yangi video loyiha yarating
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Mavzu yozing yoki rasm/matn tashlang — AI ssenariy, 3D sahnalar va diktor ovozini yig‘adi. Ko‘p trekli Timeline da har bir kadrni tahrirlab, qurilmangiz GPU sida MP4 eksport qiling.
            </p>
          </div>

          <form
            onSubmit={handleCreate}
            className={`bg-[#111318] border rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4 transition-colors ${
              isDragging ? 'border-emerald-400 bg-emerald-950/15' : 'border-[#232836]'
            }`}
          >
            {attachedFiles.length > 0 && (
              <div className="space-y-2 bg-[#0d1016] border border-[#262c3b] rounded-xl p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {attachedFiles.map((f, fi) => (
                    <div
                      key={`${f.name}-${fi}`}
                      className="flex items-center gap-2 bg-[#141822] border border-[#283042] rounded-lg p-1.5 pr-2"
                    >
                      {f.kind === 'image' && f.dataUrl ? (
                        <img
                          src={f.dataUrl}
                          alt={f.name}
                          className="w-9 h-9 rounded object-cover border border-white/10 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded bg-[#1a1f2c] flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4 text-emerald-400" />
                        </div>
                      )}
                      <span className="text-[11px] font-medium text-white max-w-[120px] truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedFiles((prev) => prev.filter((_, idx) => idx !== fi))
                        }
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                {attachedFiles.some((f) => f.kind === 'image') && (
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'auto', label: 'Avto (Sahna + Logo)' },
                        { id: 'scene_photo', label: 'Sahna rasmi' },
                        { id: 'brand_logo', label: 'Brend logotipi' },
                        { id: 'style_reference', label: 'Uslub namunasi' },
                      ] as { id: StudioImageRole; label: string }[]
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setImageRole(r.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          imageRole === r.id
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-[#1a1f2b] text-slate-400 hover:text-white'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Video g‘oyasini yozing yoki rasm/ssenariy faylni Ctrl+V bilan tashlang..."
              className="w-full bg-[#0b0d12] border border-[#232836] focus:border-emerald-500 rounded-xl px-3.5 py-3 text-sm text-white placeholder:text-slate-500 outline-none resize-none leading-relaxed"
            />

            {/* Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Aspect Ratio */}
                <div className="flex items-center bg-[#0c0e13] border border-[#242937] rounded-lg p-0.5 text-[11px] font-mono font-bold">
                  {(['16:9', '9:16', '1:1'] as VideoAspectRatio[]).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setAspectRatio(ar)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                        aspectRatio === ar
                          ? 'bg-[#222838] text-emerald-400'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {ar}
                    </button>
                  ))}
                </div>

                {/* Duration */}
                <div className="flex items-center bg-[#0c0e13] border border-[#242937] rounded-lg p-0.5 text-[11px] font-mono">
                  {[12, 18, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDurationSec(d)}
                      className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                        durationSec === d
                          ? 'bg-[#222838] text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {d}s
                    </button>
                  ))}
                </div>

                {/* Voice Toggle */}
                <button
                  type="button"
                  onClick={() => setWithAudio((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    withAudio
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#161922] border-[#252a38] text-slate-400'
                  }`}
                >
                  {withAudio ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{withAudio ? 'Diktor ovozi' : 'Ovozsiz'}</span>
                </button>

                {/* Selected Template Indicator Pill */}
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#161922] border border-[#262c3b] text-[11px] font-semibold text-slate-200">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor:
                        selectedTemplateId === 'auto'
                          ? '#10b981'
                          : getStudioTemplate(selectedTemplateId).palette.accent,
                    }}
                  />
                  <span>
                    {selectedTemplateId === 'auto'
                      ? 'Shablon: Avto'
                      : getStudioTemplate(selectedTemplateId).name}
                  </span>
                </span>

                {/* File Attach */}
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#161922] hover:bg-[#1e2330] border border-[#252a38] text-[11px] font-semibold text-slate-300 cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Rasm / Fayl</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.txt,.md,.srt,.json"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) handleIncomingFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={creating || creatingBlank || (!prompt.trim() && attachedFiles.length === 0)}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs shadow-lg shadow-emerald-500/15 cursor-pointer"
              >
                {creating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Ssenariy tayyorlanmoqda...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Studiyada ochish</span>
                  </>
                )}
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}
          </form>

          {/* 14 Professional Visual Templates Gallery */}
          <section className="space-y-3 pt-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">
                  Professional Video Shablonlari (20 ta dizayn · 6 ta Top Viral Pro)
                </h2>
                <p className="text-[11px] text-slate-400">
                  Har bir shablon o‘zining alohida foni, shrifti, karta uslubi va animatsiya xarakteriga ega. Tanlab prompt yozing yoki darhol tahrirni boshlang.
                </p>
              </div>
            </div>

            <TemplateGallery
              allowAuto
              selectedId={selectedTemplateId}
              onSelect={(id) => setSelectedTemplateId(id)}
              onQuickStartTemplate={(tplId) => handleCreateBlank(tplId)}
            />
          </section>

          {/* Quick Prompt Ideas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.title}
                type="button"
                onClick={() => {
                  setPrompt(tpl.prompt);
                  setAspectRatio(tpl.aspect);
                  setDurationSec(tpl.duration);
                }}
                className="text-left p-3 rounded-xl bg-[#111318] hover:bg-[#161a23] border border-[#222633] hover:border-emerald-500/40 transition-colors cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">{tpl.title}</span>
                  <span className="text-[10px] font-mono text-emerald-400 shrink-0">{tpl.tag}</span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">{tpl.prompt}</p>
              </button>
            ))}
          </div>
        </section>

        {/* User Projects List */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-slate-400">
              Mening loyihalarim ({projects.length})
            </h2>
          </div>

          {projects.length === 0 ? (
            <div className="bg-[#111318] border border-dashed border-[#262b38] rounded-2xl p-8 text-center space-y-3">
              <Film className="w-6 h-6 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Hali shaxsiy video loyihangiz yo‘q. Yuqoridagi shablonlardan birini tanlang yoki Bo‘sh loyiha oching.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {projects.map((p) => (
                <Link
                  key={p.id}
                  href={`/studio/${p.id}`}
                  className="group bg-[#111318] border border-[#232836] hover:border-emerald-500/60 rounded-xl overflow-hidden transition-all flex flex-col justify-between"
                >
                  <div
                    className="h-1.5 w-full"
                    style={{
                      background: `linear-gradient(90deg, ${p.accent || '#10b981'}, ${p.ground || '#111318'})`,
                    }}
                  />
                  <div className="p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#1a1f2b] border border-[#2a3142] text-slate-300">
                        {p.aspectRatio}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteProject(e, p.id)}
                        className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title="Loyihani o‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="font-bold text-sm text-white truncate group-hover:text-emerald-300 transition-colors">
                      {p.title}
                    </p>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-[#1e222e]">
                      <span className="font-mono tabular-nums">
                        {p.beatCount} sahna · {p.totalDuration}s
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                        <Clock className="w-3 h-3" />
                        {formatRelativeTime(p.updatedAt)}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
