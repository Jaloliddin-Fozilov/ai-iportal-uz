'use client';

import type { StudioBgMusicPreset, StudioProject } from './types';

/**
 * Live Web Audio preview engine for Video Studio:
 * Plays synchronized voiceover narration AND procedural background music with automatic voiceover ducking,
 * matching the exported MP4 mix cleanly during interactive preview.
 */
export class StudioAudioPreviewEngine {
  private ctx: AudioContext | null = null;
  private bgMasterGain: GainNode | null = null;
  private bgOscs: OscillatorNode[] = [];
  private activeBgPreset: StudioBgMusicPreset | null = null;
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
    return this.ctx;
  }

  private stopBgOscillators() {
    this.bgOscs.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    });
    this.bgOscs = [];
    this.activeBgPreset = null;
  }

  private ensureBgMusic(preset: StudioBgMusicPreset, volume: number) {
    this.baseMusicVol = Math.max(0.02, Math.min(0.45, volume));
    if (!this.isPlaying || this.isMuted || preset === 'none') {
      this.stopBgOscillators();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.activeBgPreset === preset && this.bgOscs.length > 0 && this.bgMasterGain) {
      const ducked = this.voiceEl && !this.voiceEl.paused ? 0.32 : 1;
      this.bgMasterGain.gain.setTargetAtTime(this.baseMusicVol * ducked, ctx.currentTime, 0.12);
      return;
    }

    this.stopBgOscillators();
    this.activeBgPreset = preset;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.setTargetAtTime(this.baseMusicVol, ctx.currentTime, 0.25);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = preset === 'energetic-beat' ? 1200 : 780;
    lowpass.connect(gain);
    gain.connect(ctx.destination);
    this.bgMasterGain = gain;

    const notes =
      preset === 'epic-cinema'
        ? [110, 164.81, 220]
        : preset === 'energetic-beat'
        ? [146.83, 220, 293.66]
        : preset === 'warm-acoustic'
        ? [196, 246.94, 293.66]
        : [130.81, 196, 246.94];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = preset === 'energetic-beat' && idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      oscGain.gain.value = 0.18;
      osc.connect(oscGain);
      oscGain.connect(lowpass);
      osc.start();
      this.bgOscs.push(osc);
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
    this.ensureBgMusic(bgPreset, bgVol);

    let cursor = 0;
    let activeBeat = project.beats[0];
    let beatStart = 0;
    for (const b of project.beats) {
      const dur = Math.max(1.5, Number(b.durationSec) || 3.5);
      if (tSec >= cursor && tSec < cursor + dur) {
        activeBeat = b;
        beatStart = cursor;
        break;
      }
      cursor += dur;
    }

    if (!activeBeat) return;

    if (this.activeBeatId !== activeBeat.id) {
      this.activeBeatId = activeBeat.id;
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
