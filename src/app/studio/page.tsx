'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Clapperboard, Film, Loader2, Sparkles, Upload } from 'lucide-react';
import type { VideoAspectRatio } from '@/lib/ai/videoService';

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
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);

  useEffect(() => {
    fetch('/api/v1/videos/studio')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.projects)) setProjects(d.projects);
      })
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/videos/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          aspectRatio,
          imageDataUrl: logoDataUrl || undefined,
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

  return (
    <div className="min-h-[100dvh] bg-[#070b14] text-slate-100 flex flex-col">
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
            AI avval mantiqiy ssenariy, 3D sahna va diktor ovozini tuzadi — so‘ng siz har bir kadrni jonli tahrirlab, qurilmangizning o‘zida soniyalarda MP4 eksport qilasiz.
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="bg-[#0b1120] border border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4"
        >
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Video mavzusini yozing: masalan, Samarqand Registon maydonining uch buyuk madrasasi haqida kinematografik 3D video..."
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

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>{logoDataUrl ? 'Logo yuklandi ✓' : 'Logo / Rasm'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => setLogoDataUrl(String(r.result || ''));
                    r.readAsDataURL(f);
                  }}
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={creating || !prompt.trim()}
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

        {projects.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Oxirgi Studio loyihalari
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {projects.map((p) => (
                <Link
                  key={p.id}
                  href={`/studio/${p.id}`}
                  className="bg-[#0b1120] border border-slate-800 hover:border-emerald-500/60 rounded-2xl p-4 transition-all flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Film className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {p.aspectRatio}
                    </span>
                  </div>
                  <p className="font-bold text-sm text-white truncate">{p.title}</p>
                  <span className="text-[11px] text-slate-400">
                    {p.beatCount} sahna • {p.totalDuration}s
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
