'use client';

import type { StudioBgMusicPreset } from './types';

const decodedMusicCache = new Map<string, AudioBuffer>();
const pendingMusicLoads = new Map<string, Promise<AudioBuffer | null>>();

export function getStudioMusicFileUrl(preset: StudioBgMusicPreset): string | null {
  return preset === 'none' ? null : `/audio/music/${preset}.mp3`;
}

async function tryFetchStudioMusicBuffer(
  preset: Exclude<StudioBgMusicPreset, 'none'>,
  sampleRate: number
): Promise<AudioBuffer | null> {
  const cacheKey = `${preset}:${sampleRate}`;
  const cached = decodedMusicCache.get(cacheKey);
  if (cached) return cached;

  const existing = pendingMusicLoads.get(cacheKey);
  if (existing) return existing;

  const url = getStudioMusicFileUrl(preset);
  if (!url || typeof fetch === 'undefined' || typeof OfflineAudioContext === 'undefined') {
    return null;
  }

  const loadPromise = (async (): Promise<AudioBuffer | null> => {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      const decodeCtx = new OfflineAudioContext(2, sampleRate, sampleRate);
      const decoded = await decodeCtx.decodeAudioData(arr);
      if (!decoded || decoded.duration <= 0.5) return null;
      decodedMusicCache.set(cacheKey, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      pendingMusicLoads.delete(cacheKey);
    }
  })();

  pendingMusicLoads.set(cacheKey, loadPromise);
  return loadPromise;
}

interface GrooveSpec {
  bpm: number;
  chords: number[][];
  bassRoots: number[];
  drums: 'none' | 'soft' | 'cinema' | 'four' | 'lofi';
  arpPattern: number[];
  leadWave: OscillatorType;
  cutoff: number;
}

const PRESET_SPECS: Record<Exclude<StudioBgMusicPreset, 'none'>, GrooveSpec> = {
  'ambient-modern': {
    bpm: 92,
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
    bassRoots: [65.41, 55.0, 43.65, 49.0],
    drums: 'soft',
    arpPattern: [0, 2, 1, 3, 2, 1, 3, 2],
    leadWave: 'sine',
    cutoff: 1450,
  },
  'epic-cinema': {
    bpm: 86,
    chords: [
      [146.83, 220.0, 293.66, 349.23],
      [116.54, 174.61, 233.08, 293.66],
      [130.81, 196.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 277.18],
    ],
    bassRoots: [36.71, 29.14, 32.7, 27.5],
    drums: 'cinema',
    arpPattern: [0, 1, 2, 3, 2, 1, 0, 2],
    leadWave: 'sawtooth',
    cutoff: 1150,
  },
  'energetic-beat': {
    bpm: 120,
    chords: [
      [293.66, 349.23, 440.0, 523.25],
      [233.08, 293.66, 349.23, 440.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
    ],
    bassRoots: [73.42, 58.27, 65.41, 55.0],
    drums: 'four',
    arpPattern: [0, 1, 2, 3, 2, 3, 1, 2],
    leadWave: 'triangle',
    cutoff: 2200,
  },
  'warm-acoustic': {
    bpm: 96,
    chords: [
      [196.0, 246.94, 293.66, 369.99],
      [164.81, 196.0, 246.94, 293.66],
      [130.81, 164.81, 196.0, 246.94],
      [146.83, 220.0, 293.66, 369.99],
    ],
    bassRoots: [49.0, 41.2, 65.41, 73.42],
    drums: 'soft',
    arpPattern: [0, 1, 2, 3, 1, 2, 3, 1],
    leadWave: 'triangle',
    cutoff: 1750,
  },
  'lofi-chill': {
    bpm: 82,
    chords: [
      [220.0, 261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66, 349.23],
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
    ],
    bassRoots: [55.0, 49.0, 43.65, 41.2],
    drums: 'lofi',
    arpPattern: [0, 2, 3, 1, 2, 0, 3, 1],
    leadWave: 'sine',
    cutoff: 1050,
  },
  'corporate-tech': {
    bpm: 112,
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [196.0, 246.94, 293.66, 392.0],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 349.23],
    ],
    bassRoots: [65.41, 49.0, 55.0, 43.65],
    drums: 'four',
    arpPattern: [0, 1, 2, 1, 3, 2, 1, 2],
    leadWave: 'sine',
    cutoff: 2400,
  },
  'cyber-pulse': {
    bpm: 126,
    chords: [
      [164.81, 246.94, 329.63, 392.0],
      [130.81, 196.0, 261.63, 329.63],
      [146.83, 220.0, 293.66, 349.23],
      [123.47, 185.0, 246.94, 293.66],
    ],
    bassRoots: [41.2, 65.41, 73.42, 61.74],
    drums: 'four',
    arpPattern: [0, 2, 1, 3, 0, 3, 2, 1],
    leadWave: 'sawtooth',
    cutoff: 1900,
  },
};

function scheduleKick(ctx: OfflineAudioContext, dest: AudioNode, time: number, level: number) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(128, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
  g.gain.setValueAtTime(level, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + 0.26);
}

function scheduleHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  level: number,
  dur = 0.045
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6200;
  const g = ctx.createGain();
  g.gain.setValueAtTime(level, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);
  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + dur + 0.01);
}

function scheduleSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  level: number
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800;
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(level, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + 0.15);
}

/**
 * Renders a seamless 4-bar studio-grade multi-track loop (Drums + Bass + Arpeggio + Pad)
 * so both Live Preview and MP4 Export share identical musical quality.
 */
export async function renderStudioMusicLoopBuffer(
  preset: Exclude<StudioBgMusicPreset, 'none'>,
  sampleRate = 48000
): Promise<AudioBuffer> {
  const realBuffer = await tryFetchStudioMusicBuffer(preset, sampleRate);
  if (realBuffer) return realBuffer;

  const spec = PRESET_SPECS[preset] || PRESET_SPECS['ambient-modern'];
  const beatDur = 60 / spec.bpm;
  const barDur = beatDur * 4;
  const totalDur = barDur * spec.chords.length;
  const totalSamples = Math.max(sampleRate, Math.round(totalDur * sampleRate));

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const masterFilter = offline.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.value = spec.cutoff;
  masterFilter.connect(offline.destination);

  // Shared white-noise buffer for crisp hats & snares
  const noiseLen = Math.round(sampleRate * 0.25);
  const noiseBuf = offline.createBuffer(1, noiseLen, sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;

  spec.chords.forEach((notes, barIdx) => {
    const barStart = barIdx * barDur;
    const barEnd = Math.min(totalDur, barStart + barDur);

    // 1. Warm atmospheric pad (2 detuned voices per chord note)
    notes.forEach((freq, ni) => {
      if (ni > 2) return;
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = ni === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = ni % 2 === 0 ? -4 : 4;
      g.gain.setValueAtTime(0.001, barStart);
      g.gain.linearRampToValueAtTime(0.09, Math.min(barEnd, barStart + 0.18));
      g.gain.setValueAtTime(0.08, Math.max(barStart + 0.2, barEnd - 0.18));
      g.gain.linearRampToValueAtTime(0.001, barEnd);
      osc.connect(g);
      g.connect(masterFilter);
      osc.start(barStart);
      osc.stop(barEnd + 0.02);
    });

    // 2. Sub/Warm Bass pulse on beats 1 and 3
    const bassFreq = spec.bassRoots[barIdx];
    [0, 2].forEach((b) => {
      const t = barStart + b * beatDur;
      if (t >= totalDur) return;
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = spec.drums === 'four' ? 'sawtooth' : 'sine';
      osc.frequency.value = bassFreq * 2;
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.01, Math.min(totalDur, t + beatDur * 1.7));
      osc.connect(lp);
      lp.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(Math.min(totalDur, t + beatDur * 1.8));
    });

    // 3. Musical eighth-note pluck arpeggio
    spec.arpPattern.forEach((noteIdx, stepIdx) => {
      const t = barStart + stepIdx * (beatDur * 0.5);
      if (t >= totalDur) return;
      const freq = notes[noteIdx % notes.length];
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = spec.leadWave;
      osc.frequency.value = freq * (stepIdx % 4 === 2 ? 2 : 1);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, Math.min(totalDur, t + beatDur * 0.45));
      osc.connect(g);
      g.connect(masterFilter);
      osc.start(t);
      osc.stop(Math.min(totalDur, t + beatDur * 0.48));
    });

    // 4. Drum groove per style
    for (let step = 0; step < 8; step++) {
      const t = barStart + step * (beatDur * 0.5);
      if (t >= totalDur) break;
      if (spec.drums === 'four') {
        if (step % 2 === 0) scheduleKick(offline, offline.destination, t, 0.34);
        if (step === 2 || step === 6) scheduleSnare(offline, offline.destination, noiseBuf, t, 0.14);
        if (step % 2 === 1) scheduleHat(offline, offline.destination, noiseBuf, t, 0.08);
      } else if (spec.drums === 'lofi') {
        if (step === 0 || step === 5) scheduleKick(offline, offline.destination, t, 0.28);
        if (step === 2 || step === 6) scheduleSnare(offline, offline.destination, noiseBuf, t, 0.11);
        scheduleHat(offline, offline.destination, noiseBuf, t, step % 2 === 0 ? 0.04 : 0.06);
      } else if (spec.drums === 'cinema') {
        if (step === 0 || step === 4) scheduleKick(offline, offline.destination, t, 0.36);
        if (step === 6) scheduleSnare(offline, offline.destination, noiseBuf, t, 0.1);
      } else if (spec.drums === 'soft') {
        if (step === 0 || step === 4) scheduleKick(offline, offline.destination, t, 0.2);
        if (step % 2 === 1) scheduleHat(offline, offline.destination, noiseBuf, t, 0.045, 0.03);
      }
    }
  });

  return offline.startRendering();
}
