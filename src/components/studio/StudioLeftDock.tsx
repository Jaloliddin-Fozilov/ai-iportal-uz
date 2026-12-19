'use client';

import React, { useRef, useState } from 'react';
import {
  Bot,
  FileText,
  Film,
  FolderOpen,
  Globe,
  ImagePlus,
  Loader2,
  Paperclip,
  Search,
  Send,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { StudioImageRole, StudioProject } from '@/lib/studio/types';
import type { ParsedStudioFile } from '@/lib/studio/clientMediaHelper';

interface StudioLeftDockProps {
  project: StudioProject;
  selectedBeatIdx: number;
  assistInput: string;
  setAssistInput: (v: string) => void;
  assistAttachment: ParsedStudioFile | null;
  setAssistAttachment: (f: ParsedStudioFile | null) => void;
  assistAttachmentRole: StudioImageRole;
  setAssistAttachmentRole: (r: StudioImageRole) => void;
  assistSending: boolean;
  assistError: string | null;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
  onSendAssist: (overrideMsg?: string) => void;
  onAttachFiles: (files: File[], targetArea: 'assistant' | 'beat') => void;
  onGenerateAiPhotoForBeat: () => void;
  onInsertAiCinemaClip: (prompt: string) => Promise<void>;
  aiMediaLoading: string | null;
  onApplyExistingImageToBeat: (url: string) => void;
}

const QUICK_DIRECTIVES = [
  'Matnlarni yanada ta’sirli va qisqa qil',
  'Tanlangan sahnaga statistika qo‘sh',
  'Yakuniy chaqiruv sahnasini kuchaytir',
  'Yangi 3D prizma va dinamik o‘tishlar qil',
];

export const StudioLeftDock: React.FC<StudioLeftDockProps> = ({
  project,
  selectedBeatIdx,
  assistInput,
  setAssistInput,
  assistAttachment,
  setAssistAttachment,
  assistAttachmentRole,
  setAssistAttachmentRole,
  assistSending,
  assistError,
  webSearchEnabled = true,
  onToggleWebSearch,
  onSendAssist,
  onAttachFiles,
  onGenerateAiPhotoForBeat,
  onInsertAiCinemaClip,
  aiMediaLoading,
  onApplyExistingImageToBeat,
}) => {
  const [tab, setTab] = useState<'director' | 'media'>('director');
  const [cinemaPrompt, setCinemaPrompt] = useState('');
  const [webQuery, setWebQuery] = useState('');
  const [webSearching, setWebSearching] = useState(false);
  const [webResults, setWebResults] = useState<Array<{ title: string; snippet: string; url: string }>>([]);
  const [webPanelOpen, setWebPanelOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const handleRunWebSearch = async () => {
    const q = webQuery.trim();
    if (!q || webSearching) return;
    setWebSearching(true);
    try {
      const res = await fetch('/api/v1/videos/studio/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.results)) {
        setWebResults(data.results);
      }
    } catch {
    } finally {
      setWebSearching(false);
    }
  };

  const projectImages = Array.from(
    new Set(
      [
        project.userLogoDataUrl,
        ...project.beats.map((b) => b.imageDataUrl),
      ].filter((u): u is string => Boolean(u))
    )
  );

  return (
    <div
      data-studio-assistant="true"
      className="flex flex-col h-full bg-[#111318] text-slate-100 overflow-hidden"
    >
      {/* Left Dock Tabs */}
      <div className="shrink-0 grid grid-cols-2 border-b border-[#222633] bg-[#13161e] p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab('director')}
          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
            tab === 'director'
              ? 'bg-[#1f2431] text-white border border-[#2f364a]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Bot className={`w-3.5 h-3.5 ${tab === 'director' ? 'text-emerald-400' : ''}`} />
          <span>AI Rejissyor</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('media')}
          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
            tab === 'media'
              ? 'bg-[#1f2431] text-white border border-[#2f364a]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FolderOpen className={`w-3.5 h-3.5 ${tab === 'media' ? 'text-emerald-400' : ''}`} />
          <span>Media & Klip</span>
        </button>
      </div>

      {tab === 'director' ? (
        <>
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            <div className="bg-[#161922] border border-[#232836] rounded-xl p-3 text-[11px] text-slate-300 leading-relaxed">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-white">AI Video Rejissyor</span>
                <span className="font-mono text-[10px] text-emerald-400">
                  Sahna #{selectedBeatIdx + 1}
                </span>
              </div>
              Ssenariyni qayta yozing, sahna qo‘shing yoki <span className="text-white font-semibold">Ctrl+V</span> bilan rasm va matn tashlang.
            </div>

            {(!project.assistantHistory || project.assistantHistory.length === 0) && (
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500 px-0.5">
                  Tezkor buyruqlar
                </span>
                <div className="flex flex-col gap-1">
                  {QUICK_DIRECTIVES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={assistSending}
                      onClick={() => onSendAssist(q)}
                      className="text-left px-2.5 py-2 rounded-lg bg-[#161922] hover:bg-[#1e2330] border border-[#232836] hover:border-emerald-500/40 text-[11px] text-slate-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>{q}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(project.assistantHistory || []).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-2.5 text-[11px] leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#1c2623] border border-emerald-500/30 text-slate-100 ml-5'
                    : 'bg-[#161922] border border-[#232836] text-slate-300 mr-3'
                }`}
              >
                {msg.attachmentPreviewUrl && (
                  <img
                    src={msg.attachmentPreviewUrl}
                    alt={msg.attachmentName || 'biriktirma'}
                    className="w-full h-24 object-cover rounded-lg mb-1.5 border border-white/10"
                  />
                )}
                {msg.attachmentName && !msg.attachmentPreviewUrl && (
                  <div className="flex items-center gap-1 text-[10px] text-emerald-400 mb-1">
                    <FileText className="w-3 h-3" /> {msg.attachmentName}
                  </div>
                )}
                <p>{msg.content}</p>
              </div>
            ))}

            {assistSending && (
              <div className="flex items-center gap-2 text-emerald-400 text-[11px] font-semibold px-1 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Rejissyor sahnani yangilamoqda...</span>
              </div>
            )}
            {assistError && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2 text-[11px] text-rose-300">
                {assistError}
              </div>
            )}
            <div ref={endRef} />
          </div>

            {/* Prompt Input Bar */}
          <div className="shrink-0 border-t border-[#222633] p-2.5 bg-[#0e1016] space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              {onToggleWebSearch && (
                <button
                  type="button"
                  onClick={onToggleWebSearch}
                  title="AI Rejissyor javob berishdan oldin internetdan real fakt va raqamlarni qidiradi"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                    webSearchEnabled
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                      : 'bg-[#161922] border-[#252a38] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  <span>Web Qidiruv: {webSearchEnabled ? 'Yoqilgan' : 'O‘chiq'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setWebPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#161922] border border-[#252a38] text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300 transition-colors cursor-pointer"
              >
                <Search className="w-3 h-3" />
                <span>Ma’lumot qidirish</span>
              </button>
            </div>

            {webPanelOpen && (
              <div className="bg-[#161922] border border-[#272d3d] rounded-xl p-2 space-y-1.5">
                <div className="flex items-center gap-1">
                  <input
                    value={webQuery}
                    onChange={(e) => setWebQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleRunWebSearch();
                      }
                    }}
                    placeholder="Mavzu, statistika yoki fakt yozing..."
                    className="flex-1 bg-[#0d1016] border border-[#252a38] focus:border-sky-500 rounded-lg px-2 py-1 text-[11px] text-white outline-none"
                  />
                  <button
                    type="button"
                    disabled={webSearching || !webQuery.trim()}
                    onClick={handleRunWebSearch}
                    className="px-2 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-bold text-[10px] cursor-pointer shrink-0"
                  >
                    {webSearching ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Qidirish'}
                  </button>
                </div>
                {webResults.length > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    {webResults.map((r, ri) => (
                      <div
                        key={`${r.url}-${ri}`}
                        className="bg-[#0d1016] border border-[#232836] rounded-lg p-1.5 text-[10px]"
                      >
                        <div className="font-semibold text-sky-300 truncate">{r.title}</div>
                        <p className="text-slate-400 line-clamp-2 mt-0.5">{r.snippet}</p>
                        <button
                          type="button"
                          onClick={() => {
                            onSendAssist(
                              `Ushbu real ma'lumot asosida sahna #${selectedBeatIdx + 1} ni boyit: "${r.title} — ${r.snippet}"`
                            );
                            setWebPanelOpen(false);
                          }}
                          className="mt-1 text-[9px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                        >
                          + Sahnaga qo‘shish
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {assistAttachment && (
              <div className="bg-[#161922] border border-[#272d3d] rounded-xl p-2 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {assistAttachment.kind === 'image' && assistAttachment.dataUrl ? (
                    <img
                      src={assistAttachment.dataUrl}
                      alt=""
                      className="w-9 h-9 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-white truncate">
                      {assistAttachment.name}
                    </p>
                    {assistAttachment.kind === 'image' && (
                      <select
                        value={assistAttachmentRole}
                        onChange={(e) => setAssistAttachmentRole(e.target.value as StudioImageRole)}
                        className="mt-1 bg-[#0d1016] border border-[#2a3142] rounded px-1.5 py-0.5 text-[10px] text-emerald-300 outline-none"
                      >
                        <option value="auto">Avto rol</option>
                        <option value="scene_photo">Sahna rasmi</option>
                        <option value="brand_logo">Brend logotipi</option>
                        <option value="style_reference">Uslub namunasi</option>
                      </select>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAssistAttachment(null)}
                  className="text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-1.5 bg-[#161922] border border-[#282e3d] focus-within:border-emerald-500/70 rounded-xl p-1.5">
              <label
                title="Rasm yoki matn fayl biriktirish"
                className="p-2 rounded-lg bg-[#1e2330] hover:bg-[#272d3d] text-slate-300 hover:text-emerald-400 cursor-pointer shrink-0"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*,.txt,.md,.srt,.json"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      onAttachFiles(Array.from(e.target.files), 'assistant');
                    }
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
                    onSendAssist();
                  }
                }}
                placeholder="Buyruq yozing (Enter)..."
                className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 outline-none resize-none py-1 px-1"
              />

              <button
                type="button"
                disabled={assistSending || (!assistInput.trim() && !assistAttachment)}
                onClick={() => onSendAssist()}
                className="p-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 text-slate-950 shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Upload Dropzone */}
          <section className="space-y-2">
            <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              Qurilmadan yuklash
            </span>
            <label className="flex flex-col items-center justify-center gap-2 py-5 px-3 rounded-xl border border-dashed border-[#2e3547] hover:border-emerald-500/60 bg-[#151821] text-center cursor-pointer transition-colors">
              <div className="w-9 h-9 rounded-xl bg-[#1d2230] flex items-center justify-center text-emerald-400">
                <ImagePlus className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-200">Rasm yoki Video tanlang</p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Sahna #{selectedBeatIdx + 1} ga qo‘llanadi · Ctrl+V ishlaydi
                </p>
              </div>
              <input
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) onAttachFiles(Array.from(e.target.files), 'beat');
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              disabled={aiMediaLoading === 'photo'}
              onClick={onGenerateAiPhotoForBeat}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1a1f2b] hover:bg-[#23293a] disabled:opacity-50 border border-[#2c3345] text-xs font-semibold text-slate-200 cursor-pointer"
            >
              {aiMediaLoading === 'photo' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>Sahna #{selectedBeatIdx + 1} uchun AI Rasm yaratish</span>
            </button>
          </section>

          {/* AI Cinema Insert */}
          <section className="space-y-2 bg-[#161922] border border-[#232836] rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              <Film className="w-3.5 h-3.5 text-emerald-400" />
              <span>AI Cinema Klip (4s)</span>
            </div>
            <textarea
              rows={2}
              value={cinemaPrompt}
              onChange={(e) => setCinemaPrompt(e.target.value)}
              placeholder="Masalan: Samarqand Registon ustidan tonggi dron parvozi..."
              className="w-full bg-[#0d1016] border border-[#252a38] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none resize-none"
            />
            <button
              type="button"
              disabled={aiMediaLoading === 'cinema' || !cinemaPrompt.trim()}
              onClick={async () => {
                const p = cinemaPrompt.trim();
                if (!p) return;
                await onInsertAiCinemaClip(p);
                setCinemaPrompt('');
              }}
              className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {aiMediaLoading === 'cinema' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Film className="w-3.5 h-3.5" />
              )}
              <span>{aiMediaLoading === 'cinema' ? 'Yaratilmoqda...' : 'Timeline ga qo‘shish'}</span>
            </button>
          </section>

          {/* Project Media Assets */}
          {projectImages.length > 0 && (
            <section className="space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Loyihadagi rasmlar ({projectImages.length})
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {projectImages.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onApplyExistingImageToBeat(imgUrl)}
                    title={`Sahna #${selectedBeatIdx + 1} ga qo‘llash`}
                    className="group relative aspect-video rounded-lg overflow-hidden border border-[#252a38] hover:border-emerald-400 bg-black cursor-pointer"
                  >
                    <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[10px] font-bold text-white">
                      Qo‘llash
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
