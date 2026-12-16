'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { 
  User, 
  Copy, 
  Check, 
  ChevronDown, 
  ChevronRight, 
  BrainCircuit, 
  Sparkles, 
  RefreshCw, 
  Download, 
  Image as ImageIcon,
  Video,
  Film,
  FileText, 
  FileCode, 
  File as FileIcon,
  ShieldAlert,
  Plus,
  Volume2,
  VolumeX,
  Loader2,
  Cpu
} from 'lucide-react';
import { CodeBlock } from './CodeBlock';
import { ChatAttachment } from '@/lib/core/types';
import { isIndexedDbVideoUrl, loadClientVideoBlob } from '@/lib/storage/clientVideoBlobStore';

interface ChatMessageProps {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  attachments?: ChatAttachment[];
  provider?: string;
  node?: string;
  isStreaming?: boolean;
  onRetry?: (withoutAttachments?: boolean) => void;
  onNewChat?: () => void;
  onAnimateToVideo?: (imageUrl: string, prompt?: string) => void;
}

const VideoRenderer: React.FC<{
  src: string;
  title?: string;
  onDownload: (src: string, ext?: string) => void;
}> = ({ src, title, onDownload }) => {
  const isLocalDevice = isIndexedDbVideoUrl(src);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(isLocalDevice ? null : src);
  const [missingLocal, setMissingLocal] = useState(false);

  useEffect(() => {
    if (!isIndexedDbVideoUrl(src)) {
      setResolvedSrc(src);
      setMissingLocal(false);
      return;
    }
    let active = true;
    let objUrl: string | null = null;
    loadClientVideoBlob(src).then((blob) => {
      if (!active) return;
      if (!blob) {
        setMissingLocal(true);
        return;
      }
      objUrl = URL.createObjectURL(blob);
      setResolvedSrc(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [src]);

  return (
    <div className="my-2.5 sm:my-3 rounded-2xl overflow-hidden border border-slate-800 bg-[#0b0d12] shadow-2xl w-full max-w-full sm:max-w-xl relative">
      <div className="relative bg-black flex items-center justify-center min-h-[12rem]">
        {missingLocal ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Ushbu lokal video brauzer keshidan tozalangan. Pastdagi <strong className="text-emerald-400">Video Studiyada tahrirlash</strong> tugmasi orqali qayta eksport qiling.
          </div>
        ) : !resolvedSrc ? (
          <div className="p-8 flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            <span>Video yuklanmoqda...</span>
          </div>
        ) : (
          <video
            src={resolvedSrc}
            controls
            playsInline
            loop
            preload="metadata"
            className="w-full max-h-[60dvh] sm:max-h-[28rem] object-contain bg-black"
          />
        )}
      </div>
      <div className="p-2.5 bg-[#12151d] border-t border-slate-800/80 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs text-white">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold shrink-0">
            {isLocalDevice ? <Cpu className="w-3 h-3" /> : <Video className="w-3 h-3" />}
            <span>{isLocalDevice ? 'Client GPU' : 'HD+Audio'}</span>
          </span>
          <span className="text-[11px] text-slate-300 font-medium truncate">{title || 'iportal Video'}</span>
        </div>
        {!missingLocal && (
          <button
            type="button"
            onClick={() => onDownload(src, 'mp4')}
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500 text-slate-950 font-bold text-[11px] hover:bg-emerald-400 transition-colors cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Yuklab olish</span>
          </button>
        )}
      </div>
    </div>
  );
};

const ImageRenderer: React.FC<{ 
  src: string; 
  alt?: string; 
  onPreview: (src: string) => void; 
  onDownload: (src: string) => void;
  onAnimateToVideo?: (src: string, prompt?: string) => void;
}> = ({
  src,
  alt,
  onPreview,
  onDownload,
  onAnimateToVideo,
}) => {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [loaded, setLoaded] = useState(false);
  const [errorCount, setErrorCount] = useState(0);

  const handleError = () => {
    if (errorCount === 0) {
      // Try direct unproxied pollinations URL
      const match = currentSrc.match(/url=([^&]+)/);
      if (match) {
        const raw = decodeURIComponent(match[1]);
        setCurrentSrc(raw);
        setErrorCount(1);
        return;
      }
    }
    if (errorCount === 1) {
      // Try fast turbo fallback
      const promptMatch = currentSrc.match(/prompt=([^&]+)/) || currentSrc.match(/\/prompt\/([^?]+)/);
      if (promptMatch) {
        setCurrentSrc(`https://image.pollinations.ai/prompt/${promptMatch[1]}?model=turbo&width=1024&height=1024&nologo=true`);
        setErrorCount(2);
        return;
      }
    }
    setErrorCount(3);
  };

  return (
    <div className="my-3 rounded-2xl overflow-hidden border border-slate-800 bg-[#090d16] shadow-xl max-w-lg relative">
      <div className="relative min-h-[18rem] flex items-center justify-center bg-[#0b101e]">
        {!loaded && errorCount < 3 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0b101e] text-slate-400 p-6 text-center z-10">
            <div className="w-9 h-9 rounded-full border-3 border-[#00d68f] border-t-transparent animate-spin" />
            <div className="space-y-1">
              <span className="text-xs text-emerald-400 font-bold block">Rendering High-Resolution Scene...</span>
              <span className="text-[10px] text-slate-500">Processing neural diffusion latent space</span>
            </div>
          </div>
        )}

        {errorCount >= 3 ? (
          <div className="p-8 text-center space-y-3 bg-[#0c1220] text-slate-300 w-full">
            <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-500 mx-auto flex items-center justify-center">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-200">Tasvir yuklanmoqda yoki qayta ishlanmoqda</p>
              <p className="text-[11px] text-slate-500">Iltimos, qayta yuklash tugmasini bosing</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorCount(0);
                setLoaded(false);
                setCurrentSrc(`${src}&retry=${Date.now()}`);
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#00d68f] to-[#059669] text-slate-950 font-bold text-xs hover:from-[#00c483] hover:to-[#04825b] shadow-md transition-all cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 inline mr-1.5" />
              <span>Qayta Yuklash</span>
            </button>
          </div>
        ) : (
          <img
            src={currentSrc}
            alt={alt || 'iportal Image'}
            className={`w-full h-auto object-contain max-h-96 cursor-pointer hover:opacity-95 transition-opacity duration-300 ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
            onLoad={() => setLoaded(true)}
            onError={handleError}
            onClick={() => onPreview(currentSrc)}
          />
        )}
      </div>

      <div className="p-2.5 bg-slate-900 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs text-white">
        <span className="text-[11px] text-slate-400 font-medium truncate max-w-[180px] sm:max-w-xs">{alt || 'iportal Image'}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {onAnimateToVideo && (
            <button
              type="button"
              onClick={() => onAnimateToVideo(currentSrc, alt)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-600 text-white font-bold text-[11px] hover:bg-indigo-500 transition-colors cursor-pointer"
              title="Rasmni videoga aylantirish (Image-to-Video)"
            >
              <Film className="w-3.5 h-3.5" />
              <span>Animate</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownload(currentSrc)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#00d68f] text-slate-950 font-bold text-[11px] hover:bg-[#00bf80] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const ChatMessageItem: React.FC<ChatMessageProps> = ({
  role,
  content,
  attachments = [],
  isStreaming,
  onRetry,
  onNewChat,
  onAnimateToVideo,
}) => {
  const [copied, setCopied] = useState(false);
  const [showThinking, setShowThinking] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isUser = role === 'user';

  // Check if assistant is currently generating a video
  const isVideoGenerating = !isUser && content.startsWith('🎬 Generating');

  // Check if assistant is currently generating an image
  const isImageGenerating = !isUser && !isVideoGenerating && (
    content.startsWith('🎨 Generating') || 
    (isStreaming && (content.includes('iportal Neural Engine') || content.includes('Generating high-resolution') || content.includes('Generating image')))
  );

  // Check if message is a system error
  const isErrorMessage = !isUser && (
    content.startsWith('⚠️') || 
    content.includes('error occurred') || 
    content.includes('yuqori yuklama') ||
    content.includes('rate_limit_exceeded') ||
    content.includes('Barcha bepul AI provayderlar') ||
    content.includes('Request too large') ||
    content.includes('error:')
  );

  const isTooLongError = isErrorMessage && (
    content.includes('too_long') || 
    content.includes('Request too large') || 
    content.includes('413') || 
    content.includes('tokens per minute') ||
    content.includes('xotira') ||
    content.includes('uzun')
  );

  const isRateLimitError = isErrorMessage && (
    content.includes('rate_limit') || 
    content.includes('429')
  );

  const isFileError = isErrorMessage && (
    content.includes('file_error') ||
    content.includes('fayl') || 
    content.includes('pdf') ||
    (isTooLongError && attachments && attachments.length > 0)
  );

  // Parse <think>...</think> tags for reasoning mode
  let thinkingContent = '';
  let mainContent = content;

  const thinkMatch = content.match(/<think>([\s\S]*?)<\/think>/);
  if (thinkMatch) {
    thinkingContent = thinkMatch[1].trim();
    mainContent = content.replace(/<think>[\s\S]*?<\/think>/, '').trim();
  } else if (content.startsWith('<think>')) {
    const partialParts = content.split('<think>');
    if (partialParts.length > 1) {
      thinkingContent = partialParts[1].trim();
      mainContent = '';
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(mainContent || content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  const handleToggleAudio = async () => {
    if (isPlayingAudio && audioRef.current) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
      return;
    }

    const textToRead = (mainContent || content)
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[#*_`]/g, '')
      .trim();
    if (!textToRead) return;

    setIsLoadingAudio(true);
    try {
      const userToken = typeof window !== 'undefined' ? localStorage.getItem('iportal_auth_token') || '' : '';
      const res = await fetch('/api/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userToken ? { 'Authorization': `Bearer ${userToken}`, 'X-User-Token': userToken } : {}),
        },
        body: JSON.stringify({
          input: textToRead.slice(0, 1000),
          voice: 'uz-female',
          model: 'iportal-audio-tts',
        }),
      });

      if (!res.ok) {
        throw new Error('Ovoz yuklanmadi');
      }

      const blob = await res.blob();
      const audioUrl = URL.createObjectURL(blob);
      const audio = new Audio(audioUrl);
      audioRef.current = audio;

      audio.onplay = () => {
        setIsLoadingAudio(false);
        setIsPlayingAudio(true);
      };

      audio.onended = () => {
        setIsPlayingAudio(false);
        URL.revokeObjectURL(audioUrl);
      };

      audio.onerror = () => {
        setIsLoadingAudio(false);
        setIsPlayingAudio(false);
      };

      await audio.play();
    } catch (err) {
      console.error('Audio play error:', err);
      setIsLoadingAudio(false);
      setIsPlayingAudio(false);
    }
  };

  const handleDownloadMedia = async (src: string, ext = 'jpg') => {
    try {
      let blob: Blob | null = null;
      let resolvedExt = ext;
      if (isIndexedDbVideoUrl(src)) {
        blob = await loadClientVideoBlob(src);
        if (blob?.type.includes('webm')) resolvedExt = 'webm';
      } else {
        const response = await fetch(src);
        blob = await response.blob();
      }
      if (!blob) return;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `iportal-ai-${Date.now()}.${resolvedExt}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      if (!isIndexedDbVideoUrl(src)) window.open(src, '_blank');
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      className={`group w-full transition-colors duration-200 py-3.5 sm:py-4.5 ${
        isUser
          ? 'bg-transparent'
          : 'bg-[#fafcfb] border-y border-[#eaf2ee]'
      }`}
    >
      <div className="max-w-4xl mx-auto px-3 sm:px-4 md:px-6 flex gap-2.5 sm:gap-3.5 md:gap-4.5">
        {/* Avatar */}
        <div className="shrink-0 pt-0.5">
          {isUser ? (
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-800 flex items-center justify-center text-white text-xs font-semibold shadow-sm">
              <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-200" />
            </div>
          ) : (
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr from-[#00d68f] to-[#059669] flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 min-w-0 space-y-2">
          {/* Header row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs text-slate-900 tracking-tight">
                {isUser ? 'You' : 'iportal-ai'}
              </span>
              {!isUser && (
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-semibold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00d68f] animate-pulse" />
                  Neural Assistant
                </span>
              )}
            </div>

            {/* Quick Actions (Copy / Audio / Retry) */}
            <div className="flex items-center gap-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
              {!isUser && (
                <button
                  type="button"
                  onClick={handleToggleAudio}
                  disabled={isLoadingAudio}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isPlayingAudio
                      ? 'text-emerald-600 bg-emerald-50'
                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                  }`}
                  title={isPlayingAudio ? "Ovozni to'xtatish" : "Ovozda eshitish (TTS)"}
                >
                  {isLoadingAudio ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  ) : isPlayingAudio ? (
                    <VolumeX className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                onClick={handleCopy}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Copy text"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              {!isUser && onRetry && (
                <button
                  onClick={() => onRetry(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Regenerate response"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Reasoning / Thinking Box */}
          {thinkingContent && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 overflow-hidden mb-2">
              <button
                type="button"
                onClick={() => setShowThinking(!showThinking)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-emerald-800 hover:bg-emerald-100/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <BrainCircuit className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-[11px]">
                    Thought Process & Reasoning Trace
                  </span>
                </div>
                {showThinking ? <ChevronDown className="w-3.5 h-3.5 text-emerald-600" /> : <ChevronRight className="w-3.5 h-3.5 text-emerald-600" />}
              </button>

              {showThinking && (
                <div className="px-3 pb-3 pt-1 border-t border-emerald-200/60 text-xs text-emerald-950 font-mono whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                  {thinkingContent}
                </div>
              )}
            </div>
          )}

          {/* Main Message Text / Markdown */}
          {isUser ? (
            <div className="space-y-2 block sm:inline-block w-full max-w-full sm:max-w-3xl break-words">
              {/* Render Attached Files / Images in User Message */}
              {attachments && attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-1.5">
                  {attachments.map((att) => (
                    <div key={att.id}>
                      {att.type === 'image' && att.dataUrl ? (
                        <div 
                          onClick={() => setPreviewImage(att.dataUrl!)}
                          className="relative rounded-xl overflow-hidden border border-slate-300 max-w-[200px] max-h-[160px] cursor-pointer hover:opacity-90 shadow-xs"
                        >
                          <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs shadow-2xs">
                          {att.type === 'code' ? (
                            <FileCode className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold truncate text-[11px] max-w-[180px]">{att.name}</span>
                            <span className="text-[9px] text-slate-400 font-mono">{formatFileSize(att.size)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {content && (
                <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed font-normal bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
                  {content}
                </div>
              )}
            </div>
          ) : isVideoGenerating ? (
            /* Live Client-Device Video Generation Progress Card */
            (() => {
              const rawStage = content.replace(/^🎬\s*Generating:\s*/i, '');
              const pctMatch = rawStage.match(/^\[(\d+)%\]\s*(.*)$/);
              const pct = pctMatch ? Math.max(2, Math.min(100, Number(pctMatch[1]))) : null;
              const stageLabel = pctMatch ? pctMatch[2] : rawStage;
              return (
                <div className="my-2 max-w-full sm:max-w-lg w-full rounded-2xl bg-[#0e1117] border border-slate-800 shadow-2xl p-5 sm:p-6 relative overflow-hidden space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                        <Cpu className="w-5 h-5 animate-pulse" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-white tracking-tight">
                          Qurilmangizda video yig‘ilmoqda
                        </h4>
                        <p className="text-[11px] text-slate-400 truncate">
                          {stageLabel || 'Client GPU & WebCodecs ishlamoqda...'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-bold text-emerald-400 shrink-0">
                      {pct !== null ? `${pct}%` : '...'}
                    </span>
                  </div>

                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full bg-emerald-400 rounded-full transition-all duration-200 ${pct === null ? 'w-full animate-pulse' : ''}`}
                      style={pct !== null ? { width: `${pct}%` } : undefined}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                    <span>WebCodecs H.264 + AAC Audio</span>
                    <span>Server yuklamasisiz • 100% lokal render</span>
                  </div>
                </div>
              );
            })()
          ) : isImageGenerating ? (
            /* High-Fidelity Animated Image Generation Skeleton */
            <div className="my-2 max-w-full sm:max-w-lg w-full rounded-2xl sm:rounded-3xl bg-[#0b101d] border border-emerald-500/25 shadow-2xl p-5 sm:p-8 relative overflow-hidden flex flex-col items-center justify-center text-center space-y-4">
              {/* Background ambient glow */}
              <div className="absolute -top-12 -left-12 w-32 h-32 bg-[#00d68f]/15 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute -bottom-12 -right-12 w-32 h-32 bg-purple-500/15 rounded-full blur-2xl pointer-events-none" />

              {/* Glowing pulsating central icon */}
              <div className="relative">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#00d68f] via-[#059669] to-[#10b981] flex items-center justify-center text-slate-950 shadow-xl shadow-emerald-500/30 animate-pulse">
                  <Sparkles className="w-7 h-7 stroke-[2.2]" />
                </div>
              </div>

              <div className="space-y-1 z-10">
                <h4 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                  Synthesizing Neural Artwork...
                </h4>
                <p className="text-xs text-emerald-400 font-medium">
                  iportal Neural Diffusion Core is rendering your scene
                </p>
              </div>

              {/* Shimmering Progress Bar */}
              <div className="w-full max-w-xs h-2 bg-slate-800/80 rounded-full overflow-hidden p-0.5 border border-slate-700/50">
                <div className="h-full bg-gradient-to-r from-[#00d68f] via-emerald-400 to-[#00d68f] rounded-full animate-pulse w-full" />
              </div>

              <div className="text-[11px] text-slate-400">
                Rendering 1024×1024 high resolution • Please wait ~3-5 seconds
              </div>
            </div>
          ) : isErrorMessage ? (
            /* Elegant, Accurate, Truthful Error Notice Card with Actionable Recovery */
            <div className="my-2 max-w-xl p-4 sm:p-5 rounded-2xl bg-amber-500/5 border border-amber-500/25 text-slate-800 space-y-3.5 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 shrink-0 mt-0.5">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>
                      {content.includes('Video generation error')
                        ? "🎬 Video Generatsiya Holati"
                        : isTooLongError
                        ? "📝 Matn / Suhbat Tarixi Juda Uzun Bo'lib Ketdi"
                        : isRateLimitError
                        ? "⏱ Minutlik So'rov Limiti (30-60s kuting)"
                        : isFileError
                        ? "📄 Yuklangan Fayl Hajmi Katta"
                        : "⚡️ Neyrotizim Serverlarida Vaqtinchalik Yuklama"}
                    </span>
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {content.includes('Video generation error')
                      ? content.replace(/^⚠️\s*(Video generation error:\s*)?/i, '')
                      : isTooLongError
                      ? "Siz yuborgan xabar, oldingi suhbat tarixi yoki yuklangan fayl neyrotizimning bitta so'rovdagi xotira limitidan (TPM) oshib ketdi. Yangi toza chat ochish yoki faylsiz qayta yuborish orqali buni darhol hal qilishingiz mumkin."
                      : isRateLimitError
                      ? "Ushbu bepul model bir daqiqada cheklangan so'rovlarni qabul qiladi. 30-60 soniyadan so'ng limit avtomatik qayta tiklanadi."
                      : isFileError
                      ? "Yuklangan fayl (PDF/Hujjat) ichidagi matn sun'iy intellekt xotirasidan oshib ketdi. Faylsiz qayta urinib ko'rishingiz yoki kerakli matndan nusxa olib yuborishingiz mumkin."
                      : "Kechirasiz, so'rovingizni qayta ishlashda vaqtinchalik to'siq yuzaga keldi. Iltimos, qayta urinib ko'ring yoki boshqa modelni tanlang."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 pl-10">
                {onNewChat && isTooLongError && (
                  <button
                    type="button"
                    onClick={onNewChat}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Yangi Toza Chat Ochish</span>
                  </button>
                )}

                {onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#00d68f] to-[#059669] text-slate-950 font-bold text-xs hover:from-[#00c483] hover:to-[#04825b] shadow-xs transition-all cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Qayta urinish</span>
                  </button>
                )}

                {onRetry && (isTooLongError || isFileError) && (
                  <button
                    type="button"
                    onClick={() => onRetry(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-all cursor-pointer border border-slate-200"
                    title="Faylni olib tashlab, faqat yozilgan matn bilan qayta yuborish"
                  >
                    <span>🗑 Faylsiz Qayta Urinish</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="markdown-body text-sm leading-relaxed text-slate-800">
              {mainContent ? (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                  components={{
                    code({ inline, className, children, ...props }: any) {
                      const match = /language-(\w+)/.exec(className || '');
                      const codeString = String(children).replace(/\n$/, '');

                      if (!inline && match) {
                        return (
                          <CodeBlock
                            language={match[1]}
                            value={codeString}
                          />
                        );
                      } else if (!inline && codeString.includes('\n')) {
                        return (
                          <CodeBlock
                            language="text"
                            value={codeString}
                          />
                        );
                      }

                      return (
                        <code className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-mono text-[12px] border border-emerald-200/80 font-medium" {...props}>
                          {children}
                        </code>
                      );
                    },
                    img({ src, alt }: any) {
                      if (!src) return null;
                      return (
                        <ImageRenderer
                          src={src}
                          alt={alt}
                          onPreview={(previewUrl) => setPreviewImage(previewUrl)}
                          onDownload={(downloadUrl) => handleDownloadMedia(downloadUrl, 'jpg')}
                          onAnimateToVideo={onAnimateToVideo}
                        />
                      );
                    },
                    a({ href, children }: any) {
                      if (href && href.startsWith('/studio')) {
                        return (
                          <Link
                            href={href}
                            className="inline-flex items-center gap-2 my-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-400 font-bold text-xs shadow-sm transition-colors"
                          >
                            {children}
                          </Link>
                        );
                      }
                      if (
                        href &&
                        (isIndexedDbVideoUrl(href) ||
                          href.includes('/api/v1/videos/file/') ||
                          /\.mp4(\?|$)/i.test(href))
                      ) {
                        const titleText = Array.isArray(children) ? children.join('') : String(children || 'iportal Video');
                        return (
                          <VideoRenderer
                            src={href}
                            title={titleText}
                            onDownload={(downloadUrl, ext) => handleDownloadMedia(downloadUrl, ext || 'mp4')}
                          />
                        );
                      }
                      return (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-600 hover:underline font-medium">
                          {children}
                        </a>
                      );
                    }
                  }}
                >
                  {mainContent}
                </ReactMarkdown>
              ) : isStreaming ? (
                <div className="flex items-center gap-2 py-1 text-xs text-emerald-600 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-[#00d68f] animate-ping" />
                  <span>Thinking & generating response...</span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox Modal */}
      {previewImage && (
        <div 
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm cursor-pointer animate-in fade-in"
        >
          <div className="relative max-w-3xl max-h-[85vh] rounded-3xl overflow-hidden shadow-2xl">
            <img src={previewImage} alt="Preview" className="max-h-[85vh] w-auto object-contain rounded-3xl" />
          </div>
        </div>
      )}
    </div>
  );
};
