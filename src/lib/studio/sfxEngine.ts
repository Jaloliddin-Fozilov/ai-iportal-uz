import type { StudioTransition } from './types';

const noiseBufferCache = new Map<number, AudioBuffer>();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate || 44100;
  const cached = noiseBufferCache.get(rate);
  if (cached) return cached;

  const len = Math.floor(rate * 0.6);
  const buf = ctx.createBuffer(1, len, rate);
  const ch = buf.getChannelData(0);
  // Deterministic PRNG so offline MP4 export and live preview sound identical
  let seed = 0x51a7f3;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    ch[i] = (seed / 0xffffffff) * 2 - 1;
  }
  noiseBufferCache.set(rate, buf);
  return buf;
}

/**
 * Schedules a subtle, studio-grade transition sound effect on either a live AudioContext
 * or an OfflineAudioContext (for MP4 export).
 */
export function scheduleBeatTransitionSfx(
  ctx: BaseAudioContext,
  destination: AudioNode,
  transition: StudioTransition,
  atTime: number,
  volume = 0.18
): void {
  const t0 = Math.max(0, atTime);
  const vol = Math.max(0.02, Math.min(0.45, volume));

  if (transition === 'whip') {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.4, t0);
    filter.frequency.setValueAtTime(340, t0);
    filter.frequency.exponentialRampToValueAtTime(2400, t0 + 0.11);
    filter.frequency.exponentialRampToValueAtTime(480, t0 + 0.28);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol * 0.9, t0 + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.29);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    src.start(t0);
    src.stop(t0 + 0.3);
    return;
  }

  if (transition === 'iris') {
    const freqs = [523.25, 783.99];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0 + idx * 0.03);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0 + idx * 0.03);
      gain.gain.linearRampToValueAtTime(vol * (idx === 0 ? 0.35 : 0.22), t0 + idx * 0.03 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(t0 + idx * 0.03);
      osc.stop(t0 + 0.44);
    });
    return;
  }

  if (transition === 'blur-swap') {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, t0);
    osc.frequency.exponentialRampToValueAtTime(140, t0 + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol * 0.42, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(t0);
    osc.stop(t0 + 0.2);
    return;
  }

  // colour-flood: warm sub-bass impact + soft air shimmer
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(135, t0);
  sub.frequency.exponentialRampToValueAtTime(42, t0 + 0.28);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.0001, t0);
  subGain.gain.linearRampToValueAtTime(vol * 0.72, t0 + 0.018);
  subGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);

  sub.connect(subGain);
  subGain.connect(destination);
  sub.start(t0);
  sub.stop(t0 + 0.36);
}

/**
 * Schedules a subtle opening cinema impact for Beat 0.
 */
export function scheduleHookImpactSfx(
  ctx: BaseAudioContext,
  destination: AudioNode,
  atTime = 0.03,
  volume = 0.16
): void {
  const t0 = Math.max(0, atTime);
  const vol = Math.max(0.02, Math.min(0.4, volume));

  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(110, t0);
  sub.frequency.exponentialRampToValueAtTime(38, t0 + 0.35);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(vol * 0.65, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

  sub.connect(gain);
  gain.connect(destination);
  sub.start(t0);
  sub.stop(t0 + 0.45);
}
