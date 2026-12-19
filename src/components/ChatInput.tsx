'use client';

import React, { useState, useRef, useEffect } from 'react';
import { 
  Send, 
  Square, 
  Sparkles, 
  Plus, 
  ArrowUp, 
  Wand2, 
  Image as ImageIcon, 
  Paperclip, 
  X, 
  FileText, 
  FileCode, 
  UploadCloud, 
  CheckCircle2, 
  Loader2,
  Mic,
  MicOff,
  Video,
  Palette,
  Check,
  Globe
} from 'lucide-react';
import { ModelSelector } from './ModelSelector';
import { ChatAttachment } from '@/lib/core/types';
import { extractTextFromFile } from '@/lib/utils/fileParser';
import {
  getStudioTemplate,
  STUDIO_TEMPLATES,
  type StudioTemplateId,
} from '@/lib/studio/templates';
import { TemplatePreviewThumbnail } from './studio/TemplateGallery';

interface ChatInputProps {
  onSendMessage: (message: string, attachments?: ChatAttachment[]) => void;
  onStop: () => void;
  isStreaming: boolean;
  systemPrompt: string;
  onUpdateSystemPrompt: (prompt: string) => void;
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  videoAspectRatio?: '16:9' | '9:16' | '1:1';
  onChangeVideoAspectRatio?: (ratio: '16:9' | '9:16' | '1:1') => void;
  videoMode?: 'auto' | 'ai-cinema' | 'motion-code';
  onChangeVideoMode?: (mode: 'auto' | 'ai-cinema' | 'motion-code') => void;
  videoTemplateId?: StudioTemplateId | 'auto';
  onChangeVideoTemplateId?: (id: StudioTemplateId | 'auto') => void;
  webSearchMode?: boolean | 'auto';
  onChangeWebSearchMode?: (mode: boolean | 'auto') => void;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  onStop,
  isStreaming,
  systemPrompt,
  onUpdateSystemPrompt,
  selectedModel,
  onSelectModel,
  videoAspectRatio = '16:9',
  onChangeVideoAspectRatio,
  videoMode = 'auto',
  onChangeVideoMode,
  videoTemplateId = 'auto',
  onChangeVideoTemplateId,
  webSearchMode = 'auto',
  onChangeWebSearchMode,
}) => {
  const [input, setInput] = useState('');
  const [showSystemSettings, setShowSystemSettings] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const toggleRecording = async () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];

      // Detect supported audio mimeType across Safari (Mac/iOS), Chrome, Firefox
      let selectedMimeType = '';
      if (typeof MediaRecorder !== 'undefined') {
        const candidateTypes = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/aac',
          'audio/ogg;codecs=opus',
          'audio/wav',
        ];
        for (const type of candidateTypes) {
          if (MediaRecorder.isTypeSupported(type)) {
            selectedMimeType = type;
            break;
          }
        }
      }

      const options = selectedMimeType ? { mimeType: selectedMimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (audioChunksRef.current.length === 0) return;

        const actualMime = mediaRecorder.mimeType || selectedMimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: actualMime });
        if (audioBlob.size < 400) {
          return;
        }

        let ext = 'webm';
        if (actualMime.includes('mp4') || actualMime.includes('m4a')) ext = 'mp4';
        else if (actualMime.includes('aac')) ext = 'aac';
        else if (actualMime.includes('ogg')) ext = 'ogg';
        else if (actualMime.includes('wav')) ext = 'wav';

        setIsTranscribing(true);

        try {
          const formData = new FormData();
          formData.append('file', audioBlob, `voice.${ext}`);
          formData.append('model', 'iportal-audio-stt');

          const userToken = typeof window !== 'undefined' ? localStorage.getItem('iportal_auth_token') || '' : '';
          const res = await fetch('/api/v1/audio/transcriptions', {
            method: 'POST',
            headers: {
              ...(userToken ? { 'Authorization': `Bearer ${userToken}`, 'X-User-Token': userToken } : {}),
            },
            body: formData,
          });

          if (res.ok) {
            const data = await res.json();
            if (data.text) {
              setInput((prev) => (prev ? `${prev} ${data.text}` : data.text));
            }
          } else {
            const errData = await res.json().catch(() => ({}));
            console.error('Transcription error response:', errData);
          }
        } catch (err) {
          console.error('STT transcription error:', err);
        } finally {
          setIsTranscribing(false);
        }
      };

      // Collect audio chunks every 250ms for smooth stream buffering
      mediaRecorder.start(250);
      setIsRecording(true);
    } catch (err) {
      console.error('Microphone access denied:', err);
      alert('Mikrofon ruxsati berilmadi yoki qurilmada mikrofon topilmadi.');
    }
  };

  const isImageMode = selectedModel === 'iportal-image' || selectedModel === 'image-flux';
  const isVideoMode = selectedModel === 'iportal-video' || selectedModel === 'ltx-video' || selectedModel === 'video';

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [input]);

  const processFiles = async (files: FileList | File[]) => {
    setIsUploading(true);
    const newAttachments: ChatAttachment[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 25 * 1024 * 1024) {
        alert(`File "${file.name}" is too large (max 25MB).`);
        continue;
      }

      const isImage = file.type.startsWith('image/');
      const isCode = /\.(js|ts|tsx|jsx|py|html|css|json|sql|cpp|c|java|go|rs|php|sh|yaml|yml|md)$/i.test(file.name);
      
      const attachment: ChatAttachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: file.name,
        type: isImage ? 'image' : isCode ? 'code' : 'document',
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
      };

      try {
        if (isImage) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          attachment.dataUrl = dataUrl;
        } else {
          // Read text / code / document content safely
          const { text } = await extractTextFromFile(file);
          attachment.content = text;
        }
        newAttachments.push(attachment);
      } catch (err) {
        console.error('Failed to read file:', file.name, err);
      }
    }

    // Brief realistic scanning animation pause
    setTimeout(() => {
      if (newAttachments.length > 0) {
        setAttachments(prev => [...prev, ...newAttachments]);
      }
      setIsUploading(false);
    }, 350);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      processFiles(e.clipboardData.files);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(a => a.id !== id));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!input.trim() && attachments.length === 0) || isStreaming || isUploading) return;

    onSendMessage(input.trim(), attachments.length > 0 ? attachments : undefined);
    setInput('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-2.5 sm:px-6 pb-2.5 sm:pb-4 shrink-0">
      {/* Hidden File Input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        multiple
        accept="image/*,.pdf,.txt,.doc,.docx,.json,.csv,.js,.ts,.tsx,.jsx,.py,.html,.css,.md,.sql,.log,.yaml,.yml"
        className="hidden"
      />

      {/* System prompt toggle modal / drawer */}
      {showSystemSettings && (
        <div className="mb-3 p-4 rounded-2xl bg-white border border-emerald-200 shadow-xl shadow-emerald-500/10 animate-in fade-in space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Sparkles className="w-4 h-4 text-[#00d68f]" />
              <span>Custom Instructions (Optional)</span>
            </div>
            <button
              onClick={() => setShowSystemSettings(false)}
              className="text-xs text-slate-400 hover:text-slate-700 font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Provide special persona or guidelines (e.g., <em>"Act as a Senior Python Architect"</em> or <em>"Respond concisely"</em>).
          </p>
          <textarea
            value={systemPrompt}
            onChange={(e) => onUpdateSystemPrompt(e.target.value)}
            rows={2}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-[#00d68f] focus:ring-1 focus:ring-[#00d68f] font-sans resize-none"
            placeholder="Type your custom system instructions..."
          />
        </div>
      )}

      {/* Main Floating Input Card (Mint Glow Card) */}
      <div 
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-2xl sm:rounded-3xl bg-white border-2 transition-all p-2 sm:p-3 shadow-lg ${
          isDragging 
            ? 'border-emerald-500 bg-emerald-50/40 ring-4 ring-emerald-500/20' 
            : 'border-[#bfeade] mint-input-glow'
        }`}
      >
        {/* Full Dropzone Overlay while Dragging */}
        {isDragging && (
          <div className="absolute inset-0 z-30 rounded-3xl bg-emerald-900/80 backdrop-blur-xs flex flex-col items-center justify-center text-white space-y-2 animate-in fade-in">
            <div className="p-3 rounded-2xl bg-white/10 border border-white/20 animate-bounce">
              <UploadCloud className="w-8 h-8 text-[#00d68f]" />
            </div>
            <p className="text-sm font-bold tracking-tight">Drop files or images here</p>
            <p className="text-xs text-emerald-200">Will be attached and indexed instantly</p>
          </div>
        )}

        {/* Attached Files Preview Bar with Upload Scan Animation */}
        {(attachments.length > 0 || isUploading) && (
          <div className="flex items-center gap-2 pb-2.5 mb-2 border-b border-slate-100 overflow-x-auto flex-wrap animate-in fade-in">
            {attachments.map((att) => (
              <div 
                key={att.id}
                className="relative group flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100/90 border border-emerald-300/80 text-slate-800 text-xs shadow-2xs shrink-0 animate-in zoom-in-95 duration-200"
              >
                {att.type === 'image' && att.dataUrl ? (
                  <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-slate-300 shrink-0 bg-slate-950">
                    <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                    {/* Laser scan line sweep effect */}
                    <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-[#00d68f] to-transparent shadow-[0_0_8px_#00d68f] animate-laser-scan pointer-events-none" />
                  </div>
                ) : att.type === 'code' ? (
                  <FileCode className="w-4 h-4 text-blue-600 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                )}

                <div className="flex flex-col min-w-0 max-w-[140px]">
                  <span className="font-semibold truncate text-[11px]">{att.name}</span>
                  <span className="text-[9px] text-slate-400 font-mono">{formatFileSize(att.size)}</span>
                </div>

                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  title="Remove attachment"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            {/* Live Uploading Shimmer Tag */}
            {isUploading && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold animate-pulse">
                <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin" />
                <span>Uploading & scanning asset...</span>
              </div>
            )}
          </div>
        )}

        {/* Live Audio Recording & STT Banners */}
        {isRecording && (
          <div className="flex items-center justify-between px-3.5 py-2 mb-2 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold animate-pulse">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
              <span>Ovoz yozilmoqda... Gapiring</span>
            </div>
            <button
              type="button"
              onClick={toggleRecording}
              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
            >
              Tugatish
            </button>
          </div>
        )}

        {isTranscribing && (
          <div className="flex items-center gap-2 px-3.5 py-2 mb-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold animate-pulse">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
            <span>Audio matnga aylantirilmoqda (STT)...</span>
          </div>
        )}

        <div className="flex items-start gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`p-2 rounded-full transition-colors shrink-0 mt-0.5 cursor-pointer group flex items-center gap-1 ${
              isVideoMode && !attachments.some(a => a.type === 'image')
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 hover:bg-slate-200/80 text-slate-600 hover:text-slate-900'
            }`}
            title={isVideoMode ? "Rasm, video yoki namuna fayl yuklash (Ctrl+V)" : "Fayl, rasm yoki hujjat biriktirish"}
          >
            <Paperclip className="w-4 h-4 group-hover:rotate-45 transition-transform" />
            {isVideoMode && (
              <span className="hidden sm:inline text-[11px] font-semibold pr-1">Fayl</span>
            )}
          </button>

          {/* Voice Input (Microphone) Button */}
          <button
            type="button"
            onClick={toggleRecording}
            disabled={isTranscribing}
            className={`p-2 rounded-full transition-all cursor-pointer shrink-0 mt-0.5 ${
              isRecording
                ? 'bg-red-500 text-white animate-pulse shadow-md shadow-red-500/30'
                : isTranscribing
                ? 'bg-amber-100 text-amber-700'
                : 'bg-slate-100 hover:bg-slate-200/80 text-slate-600 hover:text-slate-900'
            }`}
            title={isRecording ? "Ovoz yozishni to'xtatish" : isTranscribing ? "Matnga aylantirilmoqda..." : "Ovozli xabar (Speech-to-Text)"}
          >
            {isTranscribing ? (
              <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
            ) : isRecording ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            rows={1}
            placeholder={
              isVideoMode
                ? attachments.some(a => a.type === 'image')
                  ? 'Yuklangan fayl yoki rasm asosida qanday video yasashni yozing (namuna, sahna rasmi yoki brend belgisi)...'
                  : videoMode === 'motion-code'
                    ? 'Iportal Animation (4s–120s): AI promptga qarab HyperFrames, Three.js 3D, ShotCraft yoki CAD skillarini tanlab video yaratadi...'
                    : 'Video sahnasini yozing — davomiylik, ovoz va o‘lcham promptdan aniqlanadi (masalan: "8s Samarqand tongi" yoki "30s IT bozori animatsiyasi")...'
                : isImageMode
                  ? attachments.length > 0 
                    ? 'Describe changes or additions for this image...'
                    : 'Describe the image you want to generate or upload reference image (Enter to send)...'
                  : attachments.length > 0
                    ? 'Ask anything about the attached file(s) or image(s)...'
                    : 'Ask anything, upload files/images, analyze code, or write essays (Enter to send)...'
            }
            className="w-full bg-transparent text-slate-900 placeholder-slate-400 py-1.5 focus:outline-none resize-none text-[15px] sm:text-sm leading-relaxed max-h-40 overflow-y-auto"
          />
        </div>

        {/* Bottom Toolbar inside input */}
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          {/* Left tools: Model Selector pill & prompt button */}
          <div className="flex items-center gap-1.5 min-w-0">
            <ModelSelector
              selectedModelId={selectedModel}
              onSelectModel={onSelectModel}
              compact
            />

            <button
              type="button"
              onClick={() => setShowSystemSettings(!showSystemSettings)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                showSystemSettings || systemPrompt.trim()
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
              title="Custom Instructions"
            >
              <Wand2 className="w-3.5 h-3.5" />
            </button>

            {onChangeWebSearchMode && (
              <button
                type="button"
                onClick={() =>
                  onChangeWebSearchMode(
                    webSearchMode === 'auto' ? true : webSearchMode === true ? false : 'auto'
                  )
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold transition-colors cursor-pointer shrink-0 border ${
                  webSearchMode === true
                    ? 'bg-sky-50 border-sky-300 text-sky-700'
                    : webSearchMode === 'auto'
                    ? 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200/70'
                    : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
                }`}
                title="Internetdan real ma'lumot qidirish (Avto / Doim / O'chiq)"
              >
                <Globe className="w-3 h-3" />
                <span>
                  {webSearchMode === true
                    ? 'Web: Doim'
                    : webSearchMode === 'auto'
                    ? 'Web: Avto'
                    : 'Web: O‘chiq'}
                </span>
              </button>
            )}
          </div>

          {isVideoMode && onChangeVideoAspectRatio && (
            <div className="order-last sm:order-none w-full sm:w-auto flex items-center gap-1.5 flex-wrap pt-0.5 sm:pt-0">
              {onChangeVideoMode && (
                <div className="flex items-center gap-0.5 bg-slate-100/90 border border-slate-200 rounded-full p-0.5 text-[10px] font-bold max-w-full overflow-x-auto">
                  {(
                    [
                      { id: 'auto', label: 'Client GPU', shortLabel: 'GPU', title: 'Qurilmangizda (Client GPU) 3D, animatsiya va diktor ovozli MP4 video yaratadi' },
                      { id: 'motion-code', label: 'Motion Studio', shortLabel: 'Motion', title: 'Qurilmangizda ssenariy + 3D animatsiya yaratadi va Studiyada tahrirlash imkonini beradi' },
                      { id: 'ai-cinema', label: 'AI Cinema', shortLabel: 'Cinema', title: 'Cloud AI diffusion video klip (2–10s)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeVideoMode(m.id)}
                      className={`px-2 py-0.5 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                        videoMode === m.id
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-200/70'
                      }`}
                      title={m.title}
                    >
                      <span className="sm:hidden">{m.shortLabel}</span>
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1 bg-indigo-50/80 border border-indigo-200/80 rounded-full p-0.5 text-[10px] font-bold">
                {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onChangeVideoAspectRatio(ratio)}
                    className={`px-2 py-0.5 rounded-full transition-all cursor-pointer ${
                      videoAspectRatio === ratio
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-indigo-700 hover:bg-indigo-100'
                    }`}
                    title={`Video format ${ratio}`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>

              {onChangeVideoTemplateId && videoMode !== 'ai-cinema' && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowTemplatePicker((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-bold transition-all cursor-pointer ${
                      videoTemplateId !== 'auto'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                    }`}
                    title="Video dizayn shablonini tanlash (14 ta professional shablon)"
                  >
                    <Palette className="w-3 h-3 text-emerald-600" />
                    <span className="max-w-[110px] truncate">
                      {videoTemplateId === 'auto'
                        ? 'Shablon: Avto'
                        : getStudioTemplate(videoTemplateId).name}
                    </span>
                  </button>

                  {showTemplatePicker && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setShowTemplatePicker(false)}
                      />
                      <div className="absolute bottom-full left-0 sm:left-auto sm:right-0 mb-2 w-[310px] sm:w-[440px] max-h-[380px] overflow-y-auto rounded-2xl bg-[#111318] border border-slate-700 shadow-2xl p-3 z-50 text-left">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-bold text-white">
                            Video Shabloni (20 ta · 6 ta Top Pro)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onChangeVideoTemplateId('auto');
                              setShowTemplatePicker(false);
                            }}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                              videoTemplateId === 'auto'
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:text-white'
                            }`}
                          >
                            Avto tanlov
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {STUDIO_TEMPLATES.map((tpl) => {
                            const active = videoTemplateId === tpl.id;
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => {
                                  onChangeVideoTemplateId(tpl.id);
                                  setShowTemplatePicker(false);
                                }}
                                className={`text-left rounded-xl border p-1.5 transition-all cursor-pointer ${
                                  active
                                    ? 'bg-emerald-500/15 border-emerald-400'
                                    : 'bg-[#161922] border-[#262b38] hover:border-slate-500'
                                }`}
                              >
                                <TemplatePreviewThumbnail tpl={tpl} compact />
                                <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
                                  <span className="text-[10px] font-bold text-white truncate">
                                    {tpl.name}
                                  </span>
                                  {active && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Right send / stop button */}
          <div className="ml-auto shrink-0">
            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-500 hover:bg-red-600 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmit()}
                disabled={(!input.trim() && attachments.length === 0) || isUploading}
                className={`flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-full text-xs font-bold transition-all shadow-md cursor-pointer ${
                  (input.trim() || attachments.length > 0) && !isUploading
                    ? isVideoMode
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/25 active:scale-95'
                      : isImageMode 
                        ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-purple-500/25 active:scale-95'
                        : 'bg-[#00d68f] hover:bg-[#00bf80] text-slate-950 shadow-emerald-500/25 active:scale-95'
                    : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                }`}
                title="Send"
              >
                {isVideoMode ? (
                  <>
                    <span>{attachments.some(a => a.type === 'image') ? 'Animate Video' : 'Generate Video'}</span>
                    <Video className="w-3.5 h-3.5 stroke-[2.2]" />
                  </>
                ) : isImageMode ? (
                  <>
                    <span>{attachments.length > 0 ? 'Edit Image' : 'Generate'}</span>
                    <ImageIcon className="w-3.5 h-3.5 stroke-[2.2]" />
                  </>
                ) : (
                  <>
                    <span>Send</span>
                    <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
