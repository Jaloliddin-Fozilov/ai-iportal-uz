'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  Clapperboard,
  FileText,
  Film,
  Loader2,
  Paperclip,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { VideoAspectRatio } from '@/lib/ai/videoService';
import type { StudioImageRole } from '@/lib/studio/types';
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
  updatedAt: number;
}

export default function StudioHomePage() {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [attachedFile, setAttachedFile] = useState<ParsedStudioFile | null>(null);
  const [imageRole, setImageRole] = useState<StudioImageRole>('auto');
  const [creating, setCreating] = useState(false);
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
    const first = files[0];
    if (!first) return;
    try {
      const parsed = await readBrowserFileForStudio(first);
      if (parsed) {
        setAttachedFile(parsed);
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
    if ((!prompt.trim() && !attachedFile) || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/videos/studio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStudioAuthHeaders(),
        },
        body: JSON.stringify({
          prompt: prompt.trim() || `Yuklangan "${attachedFile?.name || 'fayl'}" asosida professional video tayyorla`,
          aspectRatio,
          imageDataUrl: attachedFile?.kind === 'image' ? attachedFile.dataUrl : undefined,
          imageRole,
          fileTextContext: attachedFile?.kind === 'text' ? attachedFile.textContent : undefined,
          withAudio: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.projectId) throw new Error(data.error || 'Loyiha tuzib bo‘lmadi.');
      router.push(`/studio/${data.projectId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
      setCreating(false);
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
      className="min-h-[100dvh] bg-[#070b14] text-slate-100 flex flex-col"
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
      <header className="border-b border-slate-800/80 px-5 py-3 flex items-center justify-between bg-[#0b1120]">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Chatga qaytish</span>
          </Link>
          <div className="flex items-center gap-2">
            <Clapperboard className="w-5 h-5 text-emerald-400" />
            <span className="font-extrabold text-sm tracking-tight text-white">Iportal Video Studio</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
              Client GPU MP4
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-5 py-10 space-y-10">
        <div className="text-center space-y-3">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Professional AI Video Studio
          </h1>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            AI ssenariy, 3D sahna va diktor ovozini tuzadi — o‘ng tomondagi AI Assistent va Timeline orqali har bir kadrni tahrirlab, qurilmangizda soniyalarda MP4 eksport qiling.
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className={`bg-[#0b1120] border rounded-3xl p-5 shadow-2xl space-y-4 transition-colors ${
            isDragging ? 'border-emerald-400 bg-emerald-950/20' : 'border-slate-800'
          }`}
        >
          {attachedFile && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/90 border border-slate-800 rounded-2xl p-3">
              <div className="flex items-center gap-3 min-w-0">
                {attachedFile.kind === 'image' && attachedFile.dataUrl ? (
                  <img
                    src={attachedFile.dataUrl}
                    alt={attachedFile.name}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-emerald-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{attachedFile.name}</p>
                  {attachedFile.kind === 'image' && (
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {(
                        [
                          { id: 'auto', label: 'Avto' },
                          { id: 'scene_photo', label: 'Sahna rasmi / Mahsulot' },
                          { id: 'brand_logo', label: 'Brend logotipi' },
                          { id: 'style_reference', label: 'Namuna (Style)' },
                        ] as { id: StudioImageRole; label: string }[]
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setImageRole(r.id)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                            imageRole === r.id
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:text-white'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Video mavzusini yozing yoki rasm / faylni Ctrl+V bilan tashlang (masalan: Toshkentdan Samarqandga sayohat yoki mahsulot reklamasi)..."
            className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-emerald-500 resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['16:9', '9:16', '1:1'] as VideoAspectRatio[]).map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => setAspectRatio(ar)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    aspectRatio === ar ? 'bg-indigo-500 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {ar}
                </button>
              ))}

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer">
                <Paperclip className="w-3.5 h-3.5 text-emerald-400" />
                <span>Fayl (Ctrl+V)</span>
                <input
                  type="file"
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
              disabled={creating || (!prompt.trim() && !attachedFile)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs shadow-lg cursor-pointer"
            >
              {creating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Ssenariy & Studio ochilmoqda...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Studiyada yaratish
                </>
              )}
            </button>
          </div>

          {error && <p className="text-xs text-rose-400 font-medium">⚠️ {error}</p>}
        </form>

        <section className="space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Mening loyihalarim ({projects.length})
          </h2>
          {projects.length === 0 ? (
            <div className="bg-[#0b1120]/60 border border-dashed border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
              Sizda hali shaxsiy loyiha yo‘q — yuqoridagi maydonga mavzu yozing yoki fayl tashlab birinchi videoni yarating.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {projects.map((p) => (
                <Link
                  key={p.id}
                  href={`/studio/${p.id}`}
                  className="group bg-[#0b1120] border border-slate-800 hover:border-emerald-500/60 rounded-2xl p-4 transition-all flex flex-col justify-between gap-2 relative"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Film className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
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
                  </div>
                  <p className="font-bold text-sm text-white truncate">{p.title}</p>
                  <span className="text-[11px] text-slate-400">
                    {p.beatCount} sahna • {p.totalDuration}s
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
