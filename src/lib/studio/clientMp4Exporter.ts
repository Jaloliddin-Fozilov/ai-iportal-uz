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

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();

  try {
    let cursorSec = 0;
    for (let i = 0; i < project.beats.length; i++) {
      const beat = project.beats[i];
      const dur = Math.max(1.5, Number(beat.durationSec) || 3.5);

      if (beat.audioDataUrl) {
        try {
          const resp = await fetch(beat.audioDataUrl);
          const arr = await resp.arrayBuffer();
          const decoded = await decodeCtx.decodeAudioData(arr);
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
        } catch {
          // ignore malformed beat audio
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

    return await offline.startRendering();
  } finally {
    await decodeCtx.close().catch(() => {});
  }
}

async function exportViaMediaRecorderFallback(params: {
  project: StudioProject;
  width: number;
  height: number;
  fps: number;
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
}): Promise<ClientVideoExportResult> {
  const { project, width, height, fps, onProgress, signal } = params;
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
  const mixedAudio = await synthesizeMixedAudioBuffer(scaledProject, totalSec);

  const preferredMimes = [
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

    recorder.start(250);
    if (audioSrc && liveAudioCtx) {
      if (liveAudioCtx.state === 'suspended') await liveAudioCtx.resume().catch(() => {});
      audioSrc.start(0);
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
  const mixedAudio = await synthesizeMixedAudioBuffer(scaledProject, totalSec);
  let audioConfig: AudioEncoderConfig | null = null;
  if (mixedAudio && typeof AudioEncoder !== 'undefined') {
    try {
      const cfg: AudioEncoderConfig = {
        codec: 'mp4a.40.2',
        sampleRate: mixedAudio.sampleRate,
        numberOfChannels: 2,
        bitrate: 128_000,
      };
      const sup = await AudioEncoder.isConfigSupported(cfg);
      if (sup.supported) audioConfig = cfg;
    } catch {
      audioConfig = null;
    }
  }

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
            codec: 'aac',
            sampleRate: audioConfig.sampleRate,
            numberOfChannels: audioConfig.numberOfChannels,
          },
        }
      : {}),
    fastStart: 'in-memory',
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
  if (mixedAudio && audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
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
      const planar = new Float32Array(chunkSamples * 2);

      for (let offset = 0; offset < mixedAudio.length; offset += chunkSamples) {
        const count = Math.min(chunkSamples, mixedAudio.length - offset);
        const buf = count === chunkSamples ? planar : new Float32Array(count * 2);
        buf.set(ch0.subarray(offset, offset + count), 0);
        buf.set(ch1.subarray(offset, offset + count), count);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sr) * 1_000_000),
          data: buf,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    onProgress?.(100, 'Tayyor!');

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
