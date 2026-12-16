'use client';

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type { StudioProject } from './types';
import { StudioCanvasCompositor } from './clientRenderer';

export type ExportQuality = 'hd' | 'fullhd';

export interface ClientVideoExportResult {
  blob: Blob;
  mimeType: string;
  fileExt: 'mp4' | 'webm';
  durationSec: number;
  renderMs: number;
  width: number;
  height: number;
  fps: number;
  engine: 'webcodecs-h264' | 'mediarecorder-client';
  hasAudio: boolean;
  audioCodec?: 'aac' | 'opus' | 'mediarecorder' | 'none';
}

export function isWebCodecsMp4Supported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined'
  );
}

export function isClientVideoExportSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return isWebCodecsMp4Supported() || typeof MediaRecorder !== 'undefined';
}

function resolveExportDimensions(
  project: StudioProject,
  quality: ExportQuality
): { width: number; height: number } {
  const factor = quality === 'fullhd' ? 1.5 : 1;
  let w = Math.round(project.width * factor);
  let h = Math.round(project.height * factor);
  if (project.aspectRatio === '1:1' && quality === 'fullhd') {
    w = 1080;
    h = 1080;
  }
  w = w % 2 === 0 ? w : w - 1;
  h = h % 2 === 0 ? h : h - 1;
  return { width: Math.max(360, w), height: Math.max(360, h) };
}

async function pickSupportedVideoConfig(
  width: number,
  height: number,
  fps: number
): Promise<VideoEncoderConfig | null> {
  const codecs = ['avc1.64002a', 'avc1.640028', 'avc1.4d002a', 'avc1.4d001f', 'avc1.42001f'];
  const pixels = width * height;
  const bitrate =
    pixels > 1_600_000 ? 7_500_000 : pixels > 900_000 ? 4_800_000 : 3_200_000;
  for (const codec of codecs) {
    try {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      };
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) return cfg;
    } catch {
      // try next profile
    }
  }
  return null;
}

function tryDecodePcmWav(offline: OfflineAudioContext, arr: ArrayBuffer): AudioBuffer | null {
  if (arr.byteLength < 44) return null;
  const view = new DataView(arr);
  const riff =
    String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave =
    String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (riff !== 'RIFF' || wave !== 'WAVE') return null;

  let offset = 12;
  let audioFormat = 0;
  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= arr.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ' && offset + 8 + 16 <= arr.byteLength) {
      audioFormat = view.getUint16(offset + 8, true);
      numChannels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(size, arr.byteLength - dataOffset);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || dataOffset < 0 || dataSize <= 0) {
    return null;
  }

  const totalFrames = Math.floor(dataSize / (2 * numChannels));
  if (totalFrames <= 0) return null;
  const audioBuf = offline.createBuffer(numChannels, totalFrames, sampleRate);
  let pos = dataOffset;
  for (let i = 0; i < totalFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = view.getInt16(pos, true);
      audioBuf.getChannelData(ch)[i] = s / 32768;
      pos += 2;
    }
  }
  return audioBuf;
}

async function decodeAudioUrl(offline: OfflineAudioContext, url: string): Promise<AudioBuffer> {
  let arr: ArrayBuffer;
  if (url.startsWith('data:')) {
    const commaIdx = url.indexOf(',');
    if (commaIdx === -1) throw new Error('Invalid data URL');
    const meta = url.slice(0, commaIdx);
    const body = url.slice(commaIdx + 1);
    if (meta.includes(';base64')) {
      const bin = atob(body);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      arr = u8.buffer;
    } else {
      const decoded = decodeURIComponent(body);
      const u8 = new TextEncoder().encode(decoded);
      arr = u8.buffer;
    }
  } else {
    const resp = await fetch(url);
    arr = await resp.arrayBuffer();
  }
  const wav = tryDecodePcmWav(offline, arr);
  if (wav) return wav;
  return offline.decodeAudioData(arr);
}

function buildAacSpecificConfig(sampleRate: number, numberOfChannels: number): Uint8Array {
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const freqIdx = Math.max(0, rates.indexOf(sampleRate));
  const val = (2 << 11) | (freqIdx << 7) | (numberOfChannels << 3);
  return new Uint8Array([(val >> 8) & 0xff, val & 0xff]);
}

async function resampleAudioBuffer(src: AudioBuffer, targetRate: number): Promise<AudioBuffer> {
  if (src.sampleRate === targetRate) return src;
  const totalSamples = Math.max(1, Math.ceil(src.duration * targetRate));
  const ctx = new OfflineAudioContext(src.numberOfChannels, totalSamples, targetRate);
  const node = ctx.createBufferSource();
  node.buffer = src;
  node.connect(ctx.destination);
  node.start(0);
  return ctx.startRendering();
}

async function pickSupportedAudioConfig(
  preferredRate: number
): Promise<{ config: AudioEncoderConfig; muxerCodec: 'aac' | 'opus' } | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  const candidates: Array<{ config: AudioEncoderConfig; muxerCodec: 'aac' | 'opus' }> = [
    {
      config: {
        codec: 'mp4a.40.2',
        sampleRate: preferredRate,
        numberOfChannels: 2,
        bitrate: 128_000,
        aac: { format: 'aac' },
      } as AudioEncoderConfig,
      muxerCodec: 'aac',
    },
    {
      config: { codec: 'mp4a.40.2', sampleRate: preferredRate, numberOfChannels: 2, bitrate: 128_000 },
      muxerCodec: 'aac',
    },
    ...(preferredRate !== 44100
      ? [
          {
            config: {
              codec: 'mp4a.40.2',
              sampleRate: 44100,
              numberOfChannels: 2,
              bitrate: 128_000,
              aac: { format: 'aac' },
            } as AudioEncoderConfig,
            muxerCodec: 'aac' as const,
          },
          {
            config: { codec: 'mp4a.40.2', sampleRate: 44100, numberOfChannels: 2, bitrate: 128_000 },
            muxerCodec: 'aac' as const,
          },
        ]
      : []),
    {
      config: { codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 },
      muxerCodec: 'opus',
    },
  ];

  for (const item of candidates) {
    try {
      const sup = await AudioEncoder.isConfigSupported(item.config);
      if (sup.supported) return item;
    } catch {
      // try next audio codec
    }
  }
  return null;
}

export async function synthesizeMixedAudioBuffer(
  project: StudioProject,
  totalSec: number
): Promise<AudioBuffer | null> {
  if (typeof OfflineAudioContext === 'undefined') return null;
  const bgPreset = project.bgMusicPreset || 'none';
  const hasAnyAudio = bgPreset !== 'none' || project.beats.some((b) => Boolean(b.audioDataUrl));
  if (!hasAnyAudio) return null;

  const sampleRate = 48000;
  const totalSamples = Math.max(sampleRate, Math.ceil(totalSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const bgGainNode = offline.createGain();
  const baseVol = Math.max(0.02, Math.min(0.45, project.bgMusicVolume ?? 0.16));
  bgGainNode.gain.setValueAtTime(baseVol, 0);
  bgGainNode.connect(offline.destination);

  if (bgPreset !== 'none') {
    const chords =
      bgPreset === 'epic-cinema'
        ? [
            [110, 164.81, 220],
            [98, 146.83, 196],
            [130.81, 196, 261.63],
            [110, 164.81, 220],
          ]
        : bgPreset === 'energetic-beat'
        ? [
            [146.83, 220, 293.66],
            [164.81, 246.94, 329.63],
            [130.81, 196, 261.63],
            [146.83, 220, 293.66],
          ]
        : bgPreset === 'warm-acoustic'
        ? [
            [196, 246.94, 293.66],
            [220, 261.63, 329.63],
            [174.61, 220, 261.63],
            [196, 246.94, 293.66],
          ]
        : [
            [130.81, 196, 246.94],
            [146.83, 220, 261.63],
            [110, 164.81, 220],
            [130.81, 196, 246.94],
          ];

    const lowpass = offline.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = bgPreset === 'energetic-beat' ? 1400 : 880;
    lowpass.connect(bgGainNode);

    const chordDur = Math.max(3.0, totalSec / chords.length);
    chords.forEach((notes, ci) => {
      const start = ci * chordDur;
      if (start >= totalSec) return;
      const stop = Math.min(totalSec, start + chordDur + 0.5);
      notes.forEach((freq, ni) => {
        const osc = offline.createOscillator();
        const padGain = offline.createGain();
        osc.type = bgPreset === 'energetic-beat' && ni === 0 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        padGain.gain.setValueAtTime(0.001, start);
        padGain.gain.exponentialRampToValueAtTime(0.2, Math.min(stop - 0.05, start + 0.55));
        padGain.gain.exponentialRampToValueAtTime(0.001, stop);
        osc.connect(padGain);
        padGain.connect(lowpass);
        osc.start(start);
        osc.stop(stop);
      });
    });
  }

  let cursorSec = 0;
  for (let i = 0; i < project.beats.length; i++) {
    const beat = project.beats[i];
    const dur = Math.max(1.5, Number(beat.durationSec) || 3.5);

    if (beat.audioDataUrl) {
      try {
        const decoded = await decodeAudioUrl(offline, beat.audioDataUrl);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        const gain = offline.createGain();
        gain.gain.value = 1.0;
        src.connect(gain);
        gain.connect(offline.destination);
        src.start(cursorSec + 0.1);

        if (bgPreset !== 'none') {
          bgGainNode.gain.setTargetAtTime(baseVol * 0.32, cursorSec + 0.06, 0.1);
          bgGainNode.gain.setTargetAtTime(baseVol, cursorSec + 0.1 + decoded.duration, 0.24);
        }
      } catch (err) {
        console.warn(`[ExportAudio] Failed to decode audio for beat #${i + 1}:`, err);
      }
    }

    if (i > 0) {
      const sfxLen = Math.floor(0.26 * sampleRate);
      const noiseBuf = offline.createBuffer(1, sfxLen, sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let s = 0; s < sfxLen; s++) {
        const env = Math.sin((s / sfxLen) * Math.PI);
        ch[s] = (Math.random() * 2 - 1) * env * 0.075;
      }
      const sfxSrc = offline.createBufferSource();
      sfxSrc.buffer = noiseBuf;
      const filter = offline.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 1.8;
      sfxSrc.connect(filter);
      filter.connect(offline.destination);
      sfxSrc.start(Math.max(0, cursorSec - 0.08));
    }

    cursorSec += dur;
  }

  return offline.startRendering();
}

async function exportViaMediaRecorderFallback(params: {
  project: StudioProject;
  width: number;
  height: number;
  fps: number;
  preMixedAudio?: AudioBuffer | null;
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
}): Promise<ClientVideoExportResult> {
  const { project, width, height, fps, preMixedAudio, onProgress, signal } = params;
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Brauzeringiz qurilmada video yozishni qo‘llab-quvvatlamaydi.');
  }

  const tStart = performance.now();
  const scaledProject: StudioProject = { ...project, width, height };
  const compositor = new StudioCanvasCompositor();
  await compositor.preloadAssets(scaledProject);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    compositor.dispose();
    throw new Error('Canvas kontekstini ochib bo‘lmadi.');
  }

  const spans = compositor.computeSpans(scaledProject);
  const totalSec = spans.length ? spans[spans.length - 1].end : 4;
  onProgress?.(12, 'Audio tayyorlanmoqda (Qurilma)...');
  const mixedAudio =
    preMixedAudio !== undefined ? preMixedAudio : await synthesizeMixedAudioBuffer(scaledProject, totalSec);

  const preferredMimes = mixedAudio
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/mp4',
        'video/webm',
      ]
    : [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
  const chosenMime =
    preferredMimes.find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    }) || '';

  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  let liveAudioCtx: AudioContext | null = null;
  let audioSrc: AudioBufferSourceNode | null = null;
  if (mixedAudio) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      liveAudioCtx = new AudioCtx();
      const dest = liveAudioCtx.createMediaStreamDestination();
      audioSrc = liveAudioCtx.createBufferSource();
      audioSrc.buffer = mixedAudio;
      audioSrc.connect(dest);
      tracks.push(...dest.stream.getAudioTracks());
    } catch {
      // continue without audio track
    }
  }

  const combinedStream = new MediaStream(tracks);
  const recorder = new MediaRecorder(
    combinedStream,
    chosenMime ? { mimeType: chosenMime, videoBitsPerSecond: 4_500_000 } : { videoBitsPerSecond: 4_500_000 }
  );

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  try {
    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const mime = recorder.mimeType || chosenMime || 'video/webm';
        resolve(new Blob(chunks, { type: mime }));
      };
      recorder.onerror = () => reject(new Error('MediaRecorder yozishda xatolik berdi.'));
    });

    if (audioSrc && liveAudioCtx) {
      if (liveAudioCtx.state === 'suspended') await liveAudioCtx.resume().catch(() => {});
      recorder.start(250);
      audioSrc.start(0);
    } else {
      recorder.start(250);
    }

    const playStart = performance.now();
    await new Promise<void>((resolve, reject) => {
      const step = () => {
        if (signal?.aborted) {
          reject(new Error('Eksport bekor qilindi.'));
          return;
        }
        const elapsedSec = (performance.now() - playStart) / 1000;
        if (elapsedSec >= totalSec) {
          compositor.renderFrame(ctx, scaledProject, totalSec - 0.001);
          resolve();
          return;
        }
        compositor.renderFrame(ctx, scaledProject, elapsedSec);
        const pct = 18 + Math.round((elapsedSec / totalSec) * 76);
        onProgress?.(pct, `Qurilmada yozilmoqda: ${elapsedSec.toFixed(1)}s / ${totalSec.toFixed(1)}s`);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    onProgress?.(96, 'Video fayl yakunlanmoqda...');
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await donePromise;
    const isMp4 = blob.type.includes('mp4');
    onProgress?.(100, 'Tayyor!');

    const hasAudioTrack = tracks.some((t) => t.kind === 'audio');
    return {
      blob,
      mimeType: blob.type || (isMp4 ? 'video/mp4' : 'video/webm'),
      fileExt: isMp4 ? 'mp4' : 'webm',
      durationSec: Number(totalSec.toFixed(2)),
      renderMs: Math.round(performance.now() - tStart),
      width,
      height,
      fps,
      engine: 'mediarecorder-client',
      hasAudio: hasAudioTrack,
      audioCodec: hasAudioTrack ? 'mediarecorder' : 'none',
    };
  } finally {
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {}
    try {
      audioSrc?.stop();
    } catch {}
    await liveAudioCtx?.close().catch(() => {});
    combinedStream.getTracks().forEach((t) => t.stop());
    compositor.dispose();
  }
}

export async function exportStudioProjectToMp4(params: {
  project: StudioProject;
  fps?: number;
  quality?: ExportQuality;
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
}): Promise<ClientVideoExportResult> {
  const { project, fps = 30, quality = 'hd', onProgress, signal } = params;
  const { width, height } = resolveExportDimensions(project, quality);

  if (!isWebCodecsMp4Supported()) {
    return exportViaMediaRecorderFallback({ project, width, height, fps: Math.min(fps, 30), onProgress, signal });
  }

  const videoCfg = await pickSupportedVideoConfig(width, height, fps);
  if (!videoCfg) {
    return exportViaMediaRecorderFallback({ project, width, height, fps: Math.min(fps, 30), onProgress, signal });
  }

  const scaledProject: StudioProject = { ...project, width, height };
  const tStart = performance.now();
  onProgress?.(4, 'Sahna aktivlari va 3D shaderlar yuklanmoqda...');

  const compositor = new StudioCanvasCompositor();
  await compositor.preloadAssets(scaledProject);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    compositor.dispose();
    throw new Error('Canvas 2D kontekstini yaratib bo‘lmadi.');
  }

  const spans = compositor.computeSpans(scaledProject);
  const totalSec = spans.length ? spans[spans.length - 1].end : 4;
  const totalFrames = Math.max(24, Math.round(totalSec * fps));

  onProgress?.(10, 'Diktor audio va SFX miks qilinmoqda...');
  let mixedAudio = await synthesizeMixedAudioBuffer(scaledProject, totalSec);
  const pickedAudio = mixedAudio ? await pickSupportedAudioConfig(mixedAudio.sampleRate) : null;

  // If project has audio but browser WebCodecs AudioEncoder supports neither AAC nor Opus,
  // use MediaRecorder fallback so the exported video keeps its audio track instead of exporting silent MP4.
  if (mixedAudio && !pickedAudio && typeof MediaRecorder !== 'undefined') {
    compositor.dispose();
    return exportViaMediaRecorderFallback({
      project,
      width,
      height,
      fps: Math.min(fps, 30),
      preMixedAudio: mixedAudio,
      onProgress,
      signal,
    });
  }

  if (mixedAudio && pickedAudio && pickedAudio.config.sampleRate !== mixedAudio.sampleRate) {
    mixedAudio = await resampleAudioBuffer(mixedAudio, pickedAudio.config.sampleRate);
  }

  const audioConfig = pickedAudio?.config || null;
  const muxerAudioCodec = pickedAudio?.muxerCodec || 'aac';

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    ...(audioConfig
      ? {
          audio: {
            codec: muxerAudioCodec,
            sampleRate: audioConfig.sampleRate,
            numberOfChannels: audioConfig.numberOfChannels,
          },
        }
      : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoCfg);

  let audioEncoder: AudioEncoder | null = null;
  let audioEncodeError: Error | null = null;
  let audioChunkCount = 0;
  if (mixedAudio && audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        audioChunkCount++;
        let raw = new Uint8Array(chunk.byteLength);
        chunk.copyTo(raw);

        // Strip ADTS header if WebKit/Safari emits ADTS-wrapped AAC instead of raw elementary stream
        if (
          muxerAudioCodec === 'aac' &&
          raw.byteLength > 7 &&
          raw[0] === 0xff &&
          (raw[1] & 0xf0) === 0xf0
        ) {
          const headerLen = (raw[1] & 0x01) === 0 ? 9 : 7;
          if (raw.byteLength > headerLen) {
            raw = raw.subarray(headerLen);
          }
        }

        let safeMeta = meta;
        if (muxerAudioCodec === 'aac' && meta?.decoderConfig) {
          const desc = meta.decoderConfig.description as ArrayBuffer | Uint8Array | undefined;
          const descLen = desc ? (desc instanceof Uint8Array ? desc.byteLength : desc.byteLength) : 0;
          if (descLen !== 2) {
            safeMeta = {
              ...meta,
              decoderConfig: {
                ...meta.decoderConfig,
                description: buildAacSpecificConfig(audioConfig.sampleRate, audioConfig.numberOfChannels),
              },
            };
          }
        }

        const durUs = chunk.duration ?? Math.round((1024 / audioConfig.sampleRate) * 1_000_000);
        muxer.addAudioChunkRaw(raw, chunk.type, chunk.timestamp, durUs, safeMeta);
      },
      error: (err) => {
        audioEncodeError = err instanceof Error ? err : new Error(String(err));
        console.warn('[AudioEncoder]', err);
      },
    });
    audioEncoder.configure(audioConfig);
  }

  try {
    const frameDurUs = Math.round(1_000_000 / fps);
    const hasVideoClips = scaledProject.beats.some((b) => Boolean(b.videoUrl));

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new Error('Eksport bekor qilindi.');
      if (encodeError) throw encodeError;

      const tSec = f / fps;
      if (hasVideoClips) {
        await compositor.seekVideoForTime(scaledProject, tSec);
      }
      compositor.renderFrame(ctx, scaledProject, tSec);

      const frame = new VideoFrame(canvas, { timestamp: f * frameDurUs, duration: frameDurUs });
      videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();

      if (f % 4 === 0) {
        const pct = 15 + Math.round((f / totalFrames) * 72);
        onProgress?.(pct, `Qurilma GPU’sida kodlanmoqda: ${f}/${totalFrames} kadr...`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress?.(90, 'Audio va MP4 konteyner yopilmoqda...');
    await videoEncoder.flush();

    if (audioEncoder && mixedAudio && typeof AudioData !== 'undefined') {
      const ch0 = mixedAudio.getChannelData(0);
      const ch1 = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : ch0;
      const chunkSamples = 1024;
      const sr = mixedAudio.sampleRate;
      const interleaved = new Float32Array(chunkSamples * 2);

      for (let offset = 0; offset < mixedAudio.length; offset += chunkSamples) {
        const count = Math.min(chunkSamples, mixedAudio.length - offset);
        interleaved.fill(0);
        for (let i = 0; i < count; i++) {
          interleaved[i * 2] = ch0[offset + i];
          interleaved[i * 2 + 1] = ch1[offset + i];
        }

        const audioData = new AudioData({
          format: 'f32',
          sampleRate: sr,
          numberOfFrames: chunkSamples,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sr) * 1_000_000),
          data: interleaved,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
    }

    if (mixedAudio && (audioEncodeError || audioChunkCount === 0) && typeof MediaRecorder !== 'undefined') {
      console.warn('[ExportAudio] WebCodecs audio failed, falling back to MediaRecorder:', audioEncodeError);
      return exportViaMediaRecorderFallback({
        project,
        width,
        height,
        fps: Math.min(fps, 30),
        preMixedAudio: mixedAudio,
        onProgress,
        signal,
      });
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    onProgress?.(100, 'Tayyor!');

    const hasAudio = Boolean(mixedAudio && audioChunkCount > 0);
    return {
      blob,
      mimeType: 'video/mp4',
      fileExt: 'mp4',
      durationSec: Number(totalSec.toFixed(2)),
      renderMs: Math.round(performance.now() - tStart),
      width,
      height,
      fps,
      engine: 'webcodecs-h264',
      hasAudio,
      audioCodec: hasAudio ? muxerAudioCodec : 'none',
    };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {}
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {}
    compositor.dispose();
  }
}
