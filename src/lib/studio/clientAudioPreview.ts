'use client';

import type { StudioBgMusicPreset, StudioProject } from './types';
import { renderStudioMusicLoopBuffer } from './bgMusicEngine';
import { preloadStudioSfx, scheduleBeatTransitionSfx, scheduleHookImpactSfx } from './sfxEngine';

/**
 * Live Web Audio preview engine for Video Studio:
 * Plays synchronized voiceover narration AND pro multi-track or open-license background music
 * with automatic voiceover ducking, matching the exported MP4 mix cleanly.
 */
export class StudioAudioPreviewEngine {
  private ctx: AudioContext | null = null;
  private bgMasterGain: GainNode | null = null;
  private bgLoopSrc: AudioBufferSourceNode | null = null;
  private bgCustomEl: HTMLAudioElement | null = null;
  private activeBgKey: string | null = null;
  private loopCache = new Map<string, AudioBuffer>();
  private loadingKey: string | null = null;
  private voiceEl: HTMLAudioElement | null = null;
  private activeBeatId: string | null = null;
  private isPlaying = false;
  private isMuted = false;
  private baseMusicVol = 0.16;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    void preloadStudioSfx(this.ctx);
    return this.ctx;
  }

  private stopBgOscillators() {
    if (this.bgLoopSrc) {
      try {
        this.bgLoopSrc.stop();
        this.bgLoopSrc.disconnect();
      } catch {}
      this.bgLoopSrc = null;
    }
    if (this.bgCustomEl) {
      try {
        this.bgCustomEl.pause();
      } catch {}
      this.bgCustomEl = null;
    }
    this.activeBgKey = null;
  }

  private ensureBgMusic(preset: StudioBgMusicPreset, volume: number, customUrl?: string | null) {
    this.baseMusicVol = Math.max(0.02, Math.min(0.45, volume));
    const hasCustom = Boolean(customUrl);
    if (!this.isPlaying || this.isMuted || (!hasCustom && preset === 'none')) {
      this.stopBgOscillators();
      return;
    }

    const key = hasCustom ? `url:${customUrl}` : `preset:${preset}`;
    const speaking = Boolean(this.voiceEl && !this.voiceEl.paused && !this.voiceEl.ended);
    const ducked = speaking ? 0.32 : 1;

    if (hasCustom && customUrl) {
      if (this.activeBgKey === key && this.bgCustomEl) {
        this.bgCustomEl.volume = Math.min(1, this.baseMusicVol * ducked);
        if (this.bgCustomEl.paused) this.bgCustomEl.play().catch(() => {});
        return;
      }
      this.stopBgOscillators();
      this.activeBgKey = key;
      const el = new Audio(customUrl);
      el.loop = true;
      el.volume = Math.min(1, this.baseMusicVol * ducked);
      el.play().catch(() => {});
      this.bgCustomEl = el;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.activeBgKey === key && this.bgLoopSrc && this.bgMasterGain) {
      this.bgMasterGain.gain.setTargetAtTime(this.baseMusicVol * ducked, ctx.currentTime, 0.12);
      return;
    }

    const startLoopFromBuffer = (buf: AudioBuffer) => {
      if (!this.isPlaying || this.isMuted) return;
      this.stopBgOscillators();
      this.activeBgKey = key;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.setTargetAtTime(this.baseMusicVol * ducked, ctx.currentTime, 0.2);
      gain.connect(ctx.destination);
      this.bgMasterGain = gain;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gain);
      src.start();
      this.bgLoopSrc = src;
    };

    const cached = this.loopCache.get(key);
    if (cached) {
      startLoopFromBuffer(cached);
      return;
    }

    if (this.loadingKey === key) return;
    this.loadingKey = key;
    renderStudioMusicLoopBuffer(preset as Exclude<StudioBgMusicPreset, 'none'>, ctx.sampleRate)
      .then((buf) => {
        this.loopCache.set(key, buf);
        if (this.loadingKey === key) this.loadingKey = null;
        startLoopFromBuffer(buf);
      })
      .catch(() => {
        if (this.loadingKey === key) this.loadingKey = null;
      });
  }

  public sync(
    project: StudioProject,
    tSec: number,
    playing: boolean,
    muted: boolean,
    playbackRate = 1
  ) {
    this.isPlaying = playing;
    this.isMuted = muted;

    if (!playing || muted) {
      this.pause();
      return;
    }

    const bgPreset = project.bgMusicPreset || 'none';
    const bgVol = project.bgMusicVolume ?? 0.16;
    this.ensureBgMusic(bgPreset, bgVol, project.bgMusicUrl);

    let cursor = 0;
    let activeBeat = project.beats[0];
    let activeIdx = 0;
    let beatStart = 0;
    for (let bi = 0; bi < project.beats.length; bi++) {
      const b = project.beats[bi];
      const dur = Math.max(1.5, Number(b.durationSec) || 3.5);
      if (tSec >= cursor && tSec < cursor + dur) {
        activeBeat = b;
        activeIdx = bi;
        beatStart = cursor;
        break;
      }
      cursor += dur;
    }

    if (!activeBeat) return;

    if (this.activeBeatId !== activeBeat.id) {
      this.activeBeatId = activeBeat.id;
      const localElapsed = Math.max(0, tSec - beatStart);
      if (localElapsed < 0.28) {
        const ctx = this.ensureContext();
        if (ctx) {
          if (activeIdx === 0) {
            scheduleHookImpactSfx(ctx, ctx.destination, ctx.currentTime + 0.01, 0.14);
          } else {
            scheduleBeatTransitionSfx(ctx, ctx.destination, activeBeat.transition, ctx.currentTime + 0.01, 0.16);
          }
        }
      }
      if (this.voiceEl) {
        this.voiceEl.pause();
        this.voiceEl = null;
      }

      if (activeBeat.audioDataUrl) {
        const el = new Audio(activeBeat.audioDataUrl);
        el.playbackRate = playbackRate;
        const localOffset = Math.max(0, tSec - beatStart - 0.1);
        const startPlay = () => {
          if (!this.isPlaying || this.isMuted || this.activeBeatId !== activeBeat.id) return;
          if (localOffset > 0 && el.duration && localOffset < el.duration) {
            el.currentTime = localOffset;
          }
          el.play().catch(() => {});
        };
        if (el.readyState >= 1) {
          startPlay();
        } else {
          el.addEventListener('loadedmetadata', startPlay, { once: true });
        }
        this.voiceEl = el;
      }
    } else if (this.voiceEl && this.voiceEl.playbackRate !== playbackRate) {
      this.voiceEl.playbackRate = playbackRate;
    }

    if (this.bgMasterGain && this.ctx) {
      const speaking = Boolean(this.voiceEl && !this.voiceEl.paused && !this.voiceEl.ended);
      const targetGain = speaking ? this.baseMusicVol * 0.32 : this.baseMusicVol;
      this.bgMasterGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.12);
    }
  }

  public resetBeatCursor() {
    this.activeBeatId = null;
    if (this.voiceEl) {
      this.voiceEl.pause();
      this.voiceEl = null;
    }
  }

  public pause() {
    this.isPlaying = false;
    this.activeBeatId = null;
    if (this.voiceEl) {
      this.voiceEl.pause();
      this.voiceEl = null;
    }
    this.stopBgOscillators();
  }

  public dispose() {
    this.pause();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
