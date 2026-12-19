'use client';

import lottie, { type AnimationItem } from 'lottie-web';
import { buildLottieJsonForPreset } from './lottiePresets';

interface CachedLottiePlayer {
  canvas: HTMLCanvasElement;
  anim: AnimationItem;
  totalFrames: number;
  frameRate: number;
}

const REMOTE_JSON_CACHE = new Map<string, Record<string, unknown>>();

export class LottieCanvasManager {
  private players = new Map<string, CachedLottiePlayer>();
  private loading = new Set<string>();

  public async ensureLoaded(
    key: string,
    opts: { lottieUrl?: string | null; lottiePreset?: string; accentHex: string; inkHex: string }
  ): Promise<void> {
    if (typeof document === 'undefined' || this.players.has(key) || this.loading.has(key)) return;
    this.loading.add(key);

    try {
      let animationData: Record<string, unknown> | null = null;
      if (opts.lottieUrl) {
        const cachedJson = REMOTE_JSON_CACHE.get(opts.lottieUrl);
        if (cachedJson) {
          animationData = cachedJson;
        } else {
          const res = await fetch(opts.lottieUrl, { signal: AbortSignal.timeout(5000) });
          if (res.ok) {
            const json = (await res.json()) as Record<string, unknown>;
            if (json && Array.isArray(json.layers)) {
              REMOTE_JSON_CACHE.set(opts.lottieUrl, json);
              animationData = json;
            }
          }
        }
      }

      if (!animationData && opts.lottiePreset) {
        animationData = buildLottieJsonForPreset(opts.lottiePreset, opts.accentHex, opts.inkHex);
      }

      if (!animationData) return;

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const anim = lottie.loadAnimation<'canvas'>({
        container: canvas,
        renderer: 'canvas',
        loop: true,
        autoplay: false,
        animationData,
        rendererSettings: {
          context: ctx,
          clearCanvas: true,
          preserveAspectRatio: 'xMidYMid meet',
        },
      });

      const totalFrames = Math.max(1, anim.totalFrames || 90);
      const frameRate = Math.max(15, anim.frameRate || 30);
      anim.goToAndStop(0, true);
      this.players.set(key, { canvas, anim, totalFrames, frameRate });
    } catch (err) {
      console.warn('[LottieCanvasManager] Failed to load animation:', key, err);
    } finally {
      this.loading.delete(key);
    }
  }

  public ensurePresetSync(key: string, presetId: string, accentHex: string, inkHex: string): CachedLottiePlayer | null {
    const existing = this.players.get(key);
    if (existing) return existing;
    if (typeof document === 'undefined') return null;

    try {
      const animationData = buildLottieJsonForPreset(presetId, accentHex, inkHex);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const anim = lottie.loadAnimation<'canvas'>({
        container: canvas,
        renderer: 'canvas',
        loop: true,
        autoplay: false,
        animationData,
        rendererSettings: {
          context: ctx,
          clearCanvas: true,
          preserveAspectRatio: 'xMidYMid meet',
        },
      });

      const player: CachedLottiePlayer = {
        canvas,
        anim,
        totalFrames: Math.max(1, anim.totalFrames || 90),
        frameRate: Math.max(15, anim.frameRate || 30),
      };
      anim.goToAndStop(0, true);
      this.players.set(key, player);
      return player;
    } catch {
      return null;
    }
  }

  public drawAtTime(
    targetCtx: CanvasRenderingContext2D,
    key: string,
    tSec: number,
    cx: number,
    cy: number,
    size: number,
    fallbackPreset?: string,
    accentHex = '#10b981',
    inkHex = '#f8fafc'
  ): boolean {
    let player = this.players.get(key) || null;
    if (!player && fallbackPreset) {
      player = this.ensurePresetSync(key, fallbackPreset, accentHex, inkHex);
    }
    if (!player) return false;

    const frame = (Math.max(0, tSec) * player.frameRate) % player.totalFrames;
    player.anim.goToAndStop(frame, true);
    targetCtx.drawImage(player.canvas, cx - size / 2, cy - size / 2, size, size);
    return true;
  }

  public dispose(): void {
    for (const p of this.players.values()) {
      try {
        p.anim.destroy();
      } catch {}
    }
    this.players.clear();
  }
}
