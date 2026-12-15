'use client';

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type { StudioProject } from './types';
import { StudioCanvasCompositor } from './clientRenderer';

export function isWebCodecsMp4Supported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined'
  );
}

async function pickSupportedVideoConfig(width: number, height: number, fps: number): Promise<VideoEncoderConfig | null> {
  const codecs = ['avc1.4d002a', 'avc1.42001f', 'avc1.640028', 'avc1.4d001f'];
  const bitrate = width * height > 900000 ? 4_200_000 : 3_000_000;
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

async function synthesizeMixedAudioBuffer(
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

  // Synthesize warm procedural ambient score with automatic sidechain voiceover ducking
  const bgGainNode = offline.createGain();
  const baseVol = Math.max(0.02, Math.min(0.45, project.bgMusicVolume ?? 0.16));
  bgGainNode.gain.setValueAtTime(baseVol, 0);
  bgGainNode.connect(offline.destination);

  if (bgPreset !== 'none') {
    const chords =
      bgPreset === 'epic-cinema'
        ? [[110, 164.81, 220], [98, 146.83, 196], [130.81, 196, 261.63]]
        : bgPreset === 'energetic-beat'
        ? [[146.83, 220, 293.66], [164.81, 246.94, 329.63], [130.81, 196, 261.63]]
        : bgPreset === 'warm-acoustic'
        ? [[196, 246.94, 293.66], [220, 261.63, 329.63], [174.61, 220, 261.63]]
        : [[130.81, 196, 246.94], [146.83, 220, 261.63], [110, 164.81, 220]];

    const chordDur = Math.max(3.2, totalSec / chords.length);
    chords.forEach((notes, ci) => {
      const start = ci * chordDur;
      const stop = Math.min(totalSec, start + chordDur + 0.4);
      notes.forEach((freq) => {
        const osc = offline.createOscillator();
        const padGain = offline.createGain();
        osc.type = bgPreset === 'energetic-beat' ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        padGain.gain.setValueAtTime(0.001, start);
        padGain.gain.exponentialRampToValueAtTime(0.22, start + 0.5);
        padGain.gain.exponentialRampToValueAtTime(0.001, stop);
        osc.connect(padGain);
        padGain.connect(bgGainNode);
        osc.start(start);
        osc.stop(stop);
      });
    });
  }

  const decodeCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();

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
          src.start(cursorSec + 0.12);

          // Sidechain duck background music cleanly under speech
          if (bgPreset !== 'none') {
            bgGainNode.gain.setTargetAtTime(baseVol * 0.35, cursorSec + 0.08, 0.12);
            bgGainNode.gain.setTargetAtTime(baseVol, cursorSec + 0.12 + decoded.duration, 0.25);
          }
        } catch {
          // ignore malformed beat audio
        }
      }

      // Subtle pink-noise transition swoosh between scenes
      if (i > 0) {
        const sfxLen = Math.floor(0.28 * sampleRate);
        const noiseBuf = offline.createBuffer(1, sfxLen, sampleRate);
        const ch = noiseBuf.getChannelData(0);
        for (let s = 0; s < sfxLen; s++) {
          const env = Math.sin((s / sfxLen) * Math.PI);
          ch[s] = (Math.random() * 2 - 1) * env * 0.08;
        }
        const sfxSrc = offline.createBufferSource();
        sfxSrc.buffer = noiseBuf;
        const filter = offline.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 650;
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

export async function exportStudioProjectToMp4(params: {
  project: StudioProject;
  fps?: number;
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; durationSec: number; renderMs: number }> {
  const { project, fps = 24, onProgress, signal } = params;
  if (!isWebCodecsMp4Supported()) {
    throw new Error('Brauzeringiz WebCodecs video eksportini qo‘llab-quvvatlamaydi.');
  }

  const width = project.width % 2 === 0 ? project.width : project.width - 1;
  const height = project.height % 2 === 0 ? project.height : project.height - 1;
  const videoCfg = await pickSupportedVideoConfig(width, height, fps);
  if (!videoCfg) {
    throw new Error('Qurilmada H.264 WebCodecs enkoderi mavjud emas.');
  }

  const tStart = performance.now();
  onProgress?.(4, 'Sahna aktivlari va 3D shaderlar yuklanmoqda...');

  const compositor = new StudioCanvasCompositor();
  await compositor.preloadAssets(project);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    compositor.dispose();
    throw new Error('Canvas 2D kontekstini yaratib bo‘lmadi.');
  }

  const spans = compositor.computeSpans(project);
  const totalSec = spans.length ? spans[spans.length - 1].end : 4;
  const totalFrames = Math.max(24, Math.round(totalSec * fps));

  // Prepare mixed audio + check AAC AudioEncoder support
  onProgress?.(10, 'Diktor audio va SFX miks qilinmoqda...');
  const mixedAudio = await synthesizeMixedAudioBuffer(project, totalSec);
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
    const hasVideoClips = project.beats.some((b) => Boolean(b.videoUrl));

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new Error('Eksport bekor qilindi.');
      if (encodeError) throw encodeError;

      const tSec = f / fps;
      if (hasVideoClips) {
        await compositor.seekVideoForTime(project, tSec);
      }
      compositor.renderFrame(ctx, project, tSec);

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
      durationSec: Number(totalSec.toFixed(2)),
      renderMs: Math.round(performance.now() - tStart),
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
