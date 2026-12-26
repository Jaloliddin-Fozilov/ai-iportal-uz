'use client';

import * as THREE from 'three';
import type {
  StudioBeat,
  StudioCinematicLook,
  Studio3DKind,
  StudioProject,
} from './types';
import { getStudioTemplate, type StudioTemplateDefinition } from './templates';
import { isOpuscarTemplate, renderOpuscarFilmFrame } from './opuscarRenderers';
import { isViralMotionTemplate, renderViralMotionFrame } from './viralMotionRenderers';
import { isReferenceTemplate, renderReferenceTemplateFrame } from './referenceRenderers';
import { LottieCanvasManager } from './lottieCanvasEngine';
import { pickLottiePresetForBeat } from './lottiePresets';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function isLightColor(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1.0,
  panX = 0,
  panY = 0
) {
  const mw =
    media instanceof HTMLVideoElement ? media.videoWidth || w : media.naturalWidth || w;
  const mh =
    media instanceof HTMLVideoElement ? media.videoHeight || h : media.naturalHeight || h;
  if (!mw || !mh) return;
  const scale = Math.max(w / mw, h / mh) * zoom;
  const dw = mw * scale;
  const dh = mh * scale;
  const dx = x + (w - dw) / 2 + panX;
  const dy = y + (h - dh) / 2 + panY;
  ctx.drawImage(media, dx, dy, dw, dh);
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const mw = img.naturalWidth || w;
  const mh = img.naturalHeight || h;
  if (!mw || !mh) return;
  const scale = Math.min(w / mw, h / mh);
  const dw = mw * scale;
  const dh = mh * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

interface BeatTimingSpan {
  beat: StudioBeat;
  idx: number;
  start: number;
  end: number;
}

export class StudioCanvasCompositor {
  private glCanvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private heroGroup: THREE.Group | null = null;
  private outerOrbit: THREE.Group | null = null;
  private motes: THREE.Points | null = null;
  private beacons: THREE.Mesh[] = [];
  private accentLight: THREE.PointLight | null = null;
  private sunKey: THREE.DirectionalLight | null = null;

  private last3DKind: Studio3DKind | null = null;
  private lastAccent = '';
  private lastLook: StudioCinematicLook | null = null;
  private lastWidth = 0;
  private lastHeight = 0;

  private imageCache = new Map<string, HTMLImageElement>();
  private videoCache = new Map<string, HTMLVideoElement>();
  private lottieManager = new LottieCanvasManager();
  private activeTemplate: StudioTemplateDefinition = getStudioTemplate('cinema-3d');
  private activeAccent = '#38bdf8';

  private displayFont(sizePx: number, weight = 800): string {
    const italic = this.activeTemplate.headlineItalic ? 'italic ' : '';
    return `${italic}${weight} ${Math.round(sizePx)}px ${this.activeTemplate.fontDisplay}`;
  }

  private bodyFont(sizePx: number, weight = 500): string {
    return `${weight} ${Math.round(sizePx)}px ${this.activeTemplate.fontBody}`;
  }

  private formatHeadline(text: string): string {
    return this.activeTemplate.headlineUppercase ? (text || '').toUpperCase() : text || '';
  }

  constructor() {
    this.glCanvas = document.createElement('canvas');
  }

  public dispose(): void {
    this.renderer?.dispose();
    this.renderer = null;
    this.lottieManager.dispose();
    this.imageCache.clear();
    this.videoCache.forEach((v) => {
      v.pause();
      v.removeAttribute('src');
    });
    this.videoCache.clear();
  }

  public async preloadAssets(project: StudioProject): Promise<void> {
    const imgUrls = new Set<string>();
    const vidUrls = new Set<string>();
    if (project.userLogoDataUrl) imgUrls.add(project.userLogoDataUrl);
    for (const b of project.beats) {
      if (b.imageDataUrl) imgUrls.add(b.imageDataUrl);
      if (b.siteScreenshotDataUrl) imgUrls.add(b.siteScreenshotDataUrl);
      if (b.siteMobileScreenshotDataUrl) imgUrls.add(b.siteMobileScreenshotDataUrl);
      for (const uri of b.svgLayers || []) {
        if (uri) imgUrls.add(uri);
      }
      if (b.iconDataUrl) imgUrls.add(b.iconDataUrl);
      if (b.videoUrl) vidUrls.add(b.videoUrl);
      if (b.lottieUrl || b.lottiePreset) {
        const lKey = `${b.id}:${b.lottieUrl || b.lottiePreset}`;
        void this.lottieManager.ensureLoaded(lKey, {
          lottieUrl: b.lottieUrl,
          lottiePreset: b.lottiePreset,
          accentHex: project.palette.accent,
          inkHex: project.palette.ink,
        });
      }
    }

    await Promise.all([
      ...Array.from(imgUrls).map((url) => this.loadImage(url)),
      ...Array.from(vidUrls).map((url) => this.loadVideo(url)),
    ]);
  }

  private loadImage(url: string): Promise<HTMLImageElement | null> {
    if (this.imageCache.has(url)) return Promise.resolve(this.imageCache.get(url)!);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.imageCache.set(url, img);
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private loadVideo(url: string): Promise<HTMLVideoElement | null> {
    if (this.videoCache.has(url)) return Promise.resolve(this.videoCache.get(url)!);
    return new Promise((resolve) => {
      const vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      const done = () => {
        this.videoCache.set(url, vid);
        resolve(vid);
      };
      vid.onloadeddata = done;
      vid.onerror = () => resolve(null);
      vid.src = url;
      setTimeout(() => resolve(this.videoCache.get(url) || null), 4000);
    });
  }

  public async seekVideoForTime(project: StudioProject, tSec: number): Promise<void> {
    const spans = this.computeSpans(project);
    const active = spans.find((s) => tSec >= s.start && tSec < s.end) || spans[spans.length - 1];
    if (!active?.beat.videoUrl) return;
    const vid = this.videoCache.get(active.beat.videoUrl);
    if (!vid || !vid.duration || Number.isNaN(vid.duration)) return;
    const localT = Math.max(0, tSec - active.start) % vid.duration;
    if (Math.abs(vid.currentTime - localT) < 0.03) return;
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        vid.removeEventListener('seeked', onSeeked);
        resolve();
      };
      vid.addEventListener('seeked', onSeeked, { once: true });
      vid.currentTime = localT;
      setTimeout(resolve, 180);
    });
  }

  public computeSpans(project: StudioProject): BeatTimingSpan[] {
    let cursor = 0;
    return project.beats.map((beat, idx) => {
      const dur = Math.max(1.5, Number(beat.durationSec) || 3.5);
      const span = { beat, idx, start: cursor, end: cursor + dur };
      cursor += dur;
      return span;
    });
  }

  private ensureThreeScene(project: StudioProject): void {
    const W = project.width;
    const H = project.height;
    const kind = project.hero3dKind;
    const accent = project.palette.accent;
    const look = project.cinematicLook;

    if (kind === 'none') return;

    const needsRebuild =
      !this.renderer ||
      this.last3DKind !== kind ||
      this.lastAccent !== accent ||
      this.lastLook !== look ||
      this.lastWidth !== W ||
      this.lastHeight !== H;

    if (!needsRebuild) return;

    try {
      if (!this.renderer) {
        this.renderer = new THREE.WebGLRenderer({
          canvas: this.glCanvas,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        });
      }
      const w3d = Math.max(360, Math.round(W * 0.65));
      const h3d = Math.max(360, Math.round(H * 0.65));
      this.renderer.setSize(w3d, h3d, false);
      this.renderer.setPixelRatio(1);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = look === 'warm-artisan-atelier' ? 1.24 : 1.16;

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(new THREE.Color(project.palette.ground), 0.05);
      const camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 100);

      const sunColor = look === 'deep-space-telemetry' ? 0xffe0b2 : 0xffc278;
      const sunKey = new THREE.DirectionalLight(sunColor, 2.65);
      sunKey.position.set(3.4, 1.35, -4.4);
      scene.add(sunKey);

      const coolRim = new THREE.DirectionalLight(0x99abbf, 1.75);
      coolRim.position.set(-4.5, 3.0, 4.0);
      scene.add(coolRim);

      const accentLight = new THREE.PointLight(new THREE.Color(accent), 2.5, 18, 1.6);
      accentLight.position.set(0, -1.2, 3.2);
      scene.add(accentLight);
      scene.add(new THREE.AmbientLight(0xdbeafe, 0.35));

      const heroGroup = new THREE.Group();
      scene.add(heroGroup);

      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(accent),
        roughness: 0.54,
        metalness: 0.58,
        clearcoat: 0.35,
        clearcoatRoughness: 0.42,
      });
      const wireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(accent),
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      });
      const beaconMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xfff3d6),
        transparent: true,
        opacity: 0.85,
      });

      const outerOrbit = new THREE.Group();
      heroGroup.add(outerOrbit);

      if (kind === 'torus_knot') {
        heroGroup.add(new THREE.Mesh(new THREE.TorusKnotGeometry(1.1, 0.3, 64, 16), mat));
        outerOrbit.add(new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.025, 10, 64), wireMat));
      } else if (kind === 'crystal') {
        heroGroup.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.38, 0), mat));
        outerOrbit.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.85, 1), wireMat));
      } else if (kind === 'globe') {
        heroGroup.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.58, 2), wireMat));
        heroGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 24), mat));
        const eq = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.02, 8, 64), wireMat);
        eq.rotation.x = Math.PI * 0.42;
        outerOrbit.add(eq);
      } else if (kind === 'prism') {
        heroGroup.add(new THREE.Mesh(new THREE.OctahedronGeometry(1.38, 0), mat));
        const halo = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.025, 10, 64), wireMat);
        halo.rotation.x = Math.PI * 0.36;
        outerOrbit.add(halo);
      } else {
        for (let r = 0; r < 3; r++) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(1.1 + r * 0.42, 0.035, 12, 48),
            r % 2 === 0 ? mat : wireMat
          );
          ring.rotation.x = r * 0.65;
          ring.rotation.y = r * 0.42;
          heroGroup.add(ring);
        }
      }

      const beacons: THREE.Mesh[] = [];
      for (let b = 0; b < 3; b++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), beaconMat);
        dot.userData = { angle: (b * Math.PI * 2) / 3, radius: 1.98 };
        outerOrbit.add(dot);
        beacons.push(dot);
      }

      const moteCount = 75;
      const motePos = new Float32Array(moteCount * 3);
      for (let m = 0; m < moteCount; m++) {
        motePos[m * 3] = Math.sin(m * 17.3) * 5.2;
        motePos[m * 3 + 1] = Math.cos(m * 29.7) * 4.4;
        motePos[m * 3 + 2] = Math.sin(m * 43.1) * 3.8 - 1.2;
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      const motes = new THREE.Points(
        moteGeo,
        new THREE.PointsMaterial({ color: new THREE.Color(accent), size: 0.055, transparent: true, opacity: 0.45 })
      );
      scene.add(motes);

      this.scene = scene;
      this.camera = camera;
      this.heroGroup = heroGroup;
      this.outerOrbit = outerOrbit;
      this.motes = motes;
      this.beacons = beacons;
      this.accentLight = accentLight;
      this.sunKey = sunKey;

      this.last3DKind = kind;
      this.lastAccent = accent;
      this.lastLook = look;
      this.lastWidth = W;
      this.lastHeight = H;
    } catch {
      // Fallback gracefully if WebGL context cannot be created
      this.renderer = null;
    }
  }

  private applyBeatTransition(
    ctx: CanvasRenderingContext2D,
    transition: StudioBeat['transition'],
    beatIdx: number,
    localT: number,
    W: number,
    H: number
  ): void {
    const transDur = 0.42;
    const transProg = beatIdx === 0 ? 1 : clamp(localT / transDur, 0, 1);
    if (beatIdx <= 0 || transProg >= 1) return;
    const transEased = easeOutExpo(transProg);
    if (transition === 'whip') {
      ctx.translate((1 - transEased) * W * 0.24, 0);
    } else if (transition === 'iris') {
      const maxR = Math.hypot(W, H) * 0.65;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.max(24, maxR * easeOutCubic(transProg)), 0, Math.PI * 2);
      ctx.clip();
    } else if (transition === 'blur-swap') {
      const s = 1.05 - 0.05 * transEased;
      ctx.translate(W / 2, H / 2);
      ctx.scale(s, s);
      ctx.translate(-W / 2, -H / 2);
    }
  }

  private drawFastPathChrome(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    beat: StudioBeat,
    tSec: number,
    totalDur: number,
    beatProg: number,
    W: number,
    H: number,
    isVert: boolean,
    vScale: number,
    showSafeGuides: boolean
  ): void {
    // Sleek top progress bar
    const globalProg = clamp(tSec / Math.max(0.1, totalDur), 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, 0, W, Math.max(2, 3 * vScale));
    ctx.fillStyle = project.palette.accent;
    ctx.fillRect(0, 0, W * globalProg, Math.max(2, 3 * vScale));

    if (project.captionsEnabled !== false) {
      this.drawCaptions(ctx, project, beat, beatProg, W, H, isVert, vScale);
    }

    if (showSafeGuides) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      const sx = W * (isVert ? 0.07 : 0.065);
      const sy = H * (isVert ? 0.11 : 0.08);
      ctx.strokeRect(sx, sy, W - sx * 2, H - sy - H * (isVert ? 0.19 : 0.15));
      ctx.restore();
    }
  }

  public renderFrame(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    tSec: number,
    showSafeGuides = false
  ): void {
    const W = project.width;
    const H = project.height;
    const isVert = H > W;
    const vScale = isVert ? Math.min(W / 720, H / 1280) : Math.min(W / 1280, H / 720);
    const spans = this.computeSpans(project);
    const totalDur = spans.length ? spans[spans.length - 1].end : 4;
    const active = spans.find((s) => tSec >= s.start && tSec < s.end) || spans[spans.length - 1];
    if (!active) return;

    const { beat } = active;
    const dur = active.end - active.start;
    const localT = Math.max(0, tSec - active.start);
    const beatProg = clamp(localT / Math.max(0.1, dur), 0, 1);

    // Entrance & exit envelope (R1: fast clean exit, zero stale blur overlay)
    const enterAlpha = active.idx === 0 ? 1 : easeOutCubic(localT / 0.36);
    const exitAlpha =
      active.idx < spans.length - 1 && localT > dur - 0.24
        ? clamp((dur - localT) / 0.24, 0, 1)
        : 1;
    const beatAlpha = clamp(Math.min(enterAlpha, exitAlpha), 0, 1);

    const effectiveTemplateId = beat.templateId || project.templateId;
    const tpl = getStudioTemplate(effectiveTemplateId);
    this.activeTemplate = tpl;
    this.activeAccent = project.palette.accent;

    // Fast path for the 4 Viral Motion Film Worlds (Growup Gen / Magnitude / Emerald / Paper)
    if (isViralMotionTemplate(effectiveTemplateId)) {
      ctx.save();
      ctx.fillStyle = project.palette.ground;
      ctx.fillRect(0, 0, W, H);

      const beatVid = beat.videoUrl ? this.videoCache.get(beat.videoUrl) : undefined;
      if (beatVid && beatVid.duration && !Number.isNaN(beatVid.duration) && !beatVid.seeking) {
        const targetVidT = localT % beatVid.duration;
        if (Math.abs(beatVid.currentTime - targetVidT) > 0.14) {
          beatVid.currentTime = targetVidT;
        }
      }

      const pickCachedImg = (url?: string | null): HTMLImageElement | undefined => {
        if (!url) return undefined;
        const img = this.imageCache.get(url);
        return img && img.naturalWidth > 0 ? img : undefined;
      };
      const beatImg = pickCachedImg(beat.imageDataUrl);
      const logoImg = pickCachedImg(project.userLogoDataUrl);
      const siteImg = isVert
        ? pickCachedImg(beat.siteMobileScreenshotDataUrl) || pickCachedImg(beat.siteScreenshotDataUrl)
        : pickCachedImg(beat.siteScreenshotDataUrl) || pickCachedImg(beat.siteMobileScreenshotDataUrl);

      ctx.save();
      ctx.globalAlpha = beatAlpha;
      this.applyBeatTransition(ctx, beat.transition, active.idx, localT, W, H);

      const rendered = renderViralMotionFrame({
        ctx,
        project,
        beat,
        beatIdx: active.idx,
        totalBeats: spans.length,
        tSec,
        totalDur,
        localT,
        beatProg,
        W,
        H,
        isVert,
        vScale,
        beatImg,
        beatVid,
        siteImg,
        logoImg,
      });
      ctx.restore();

      if (rendered) {
        // Clean thin 3px bottom progress bar (viralMotionRenderers handles its own HUD & boxless captions)
        const globalProg = clamp(tSec / Math.max(0.1, totalDur), 0, 1);
        const barH = Math.max(2, 3 * vScale);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(0, H - barH, W, barH);
        ctx.fillStyle = project.palette.accent || '#3b82f6';
        ctx.fillRect(0, H - barH, W * globalProg, barH);

        if (showSafeGuides) {
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 6]);
          const sx = W * (isVert ? 0.07 : 0.065);
          const sy = H * (isVert ? 0.11 : 0.08);
          ctx.strokeRect(sx, sy, W - sx * 2, H - sy - H * (isVert ? 0.19 : 0.15));
          ctx.restore();
        }
        ctx.restore();
        return;
      }
      ctx.restore();
    }

    // Fast path for the 5 Opuscar Film Styles!
    if (isOpuscarTemplate(effectiveTemplateId)) {
      ctx.save();
      ctx.fillStyle = project.palette.ground;
      ctx.fillRect(0, 0, W, H);

      const beatVid = beat.videoUrl ? this.videoCache.get(beat.videoUrl) : undefined;
      if (beatVid && beatVid.duration && !Number.isNaN(beatVid.duration) && !beatVid.seeking) {
        const targetVidT = localT % beatVid.duration;
        if (Math.abs(beatVid.currentTime - targetVidT) > 0.14) {
          beatVid.currentTime = targetVidT;
        }
      }

      const pickCachedImg = (url?: string | null): HTMLImageElement | undefined => {
        if (!url) return undefined;
        const img = this.imageCache.get(url);
        return img && img.naturalWidth > 0 ? img : undefined;
      };
      const beatImg = pickCachedImg(beat.imageDataUrl);
      const logoImg = pickCachedImg(project.userLogoDataUrl);
      const siteImg = isVert
        ? pickCachedImg(beat.siteMobileScreenshotDataUrl) || pickCachedImg(beat.siteScreenshotDataUrl)
        : pickCachedImg(beat.siteScreenshotDataUrl) || pickCachedImg(beat.siteMobileScreenshotDataUrl);

      ctx.save();
      if (effectiveTemplateId !== 'opus-art-deco') {
        ctx.globalAlpha = beatAlpha;
        this.applyBeatTransition(ctx, beat.transition, active.idx, localT, W, H);
      }

      const rendered = renderOpuscarFilmFrame({
        ctx,
        project,
        beat,
        beatIdx: active.idx,
        totalBeats: spans.length,
        tSec,
        totalDur,
        localT,
        beatProg,
        W,
        H,
        isVert,
        vScale,
        beatImg,
        beatVid,
        siteImg,
        logoImg,
      });
      ctx.restore();

      if (rendered) {
        this.drawFastPathChrome(ctx, project, beat, tSec, totalDur, beatProg, W, H, isVert, vScale, showSafeGuides);
        ctx.restore();
        return;
      }
      ctx.restore();
    }

    // Fast path for the 6 Flagship Reference Motion-Design Templates!
    if (isReferenceTemplate(effectiveTemplateId)) {
      ctx.save();
      ctx.fillStyle = project.palette.ground;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.globalAlpha = beatAlpha;
      this.applyBeatTransition(ctx, beat.transition, active.idx, localT, W, H);

      const rendered = renderReferenceTemplateFrame({
        ctx,
        project,
        beat,
        beatIdx: active.idx,
        totalBeats: spans.length,
        tSec,
        totalDur,
        localT,
        beatProg,
        W,
        H,
        isVert,
        vScale,
        beatImg: beat.imageDataUrl ? this.imageCache.get(beat.imageDataUrl) : undefined,
        logoImg: project.userLogoDataUrl ? this.imageCache.get(project.userLogoDataUrl) : undefined,
        drawLottie: (lx, ly, lSize, fallbackPreset) => {
          const preset = beat.lottiePreset || fallbackPreset;
          const lKey = `${beat.id}:${beat.lottieUrl || preset || 'default'}`;
          return this.lottieManager.drawAtTime(
            ctx,
            lKey,
            localT,
            lx,
            ly,
            lSize,
            preset,
            project.palette.accent,
            project.palette.ink
          );
        },
      });
      ctx.restore();

      if (rendered) {
        this.drawFastPathChrome(ctx, project, beat, tSec, totalDur, beatProg, W, H, isVert, vScale, showSafeGuides);
        ctx.restore();
        return;
      }
      ctx.restore();
    }

    // 1. Template-Specific Procedural Backdrop Engine
    ctx.save();
    this.drawTemplateBackdrop(ctx, project, tpl, tSec, W, H, vScale);

    // 2. Real-time Three.js Cinema 3D Layer
    if (project.hero3dKind !== 'none') {
      this.ensureThreeScene(project);
      if (this.renderer && this.scene && this.camera && this.heroGroup && this.outerOrbit && this.motes) {
        const baseDist = isVert ? 8.8 : 6.4;
        this.heroGroup.rotation.y = tSec * 0.28;
        this.heroGroup.rotation.x = Math.sin(tSec * 0.35) * 0.16;
        this.heroGroup.position.y = Math.sin(tSec * 0.6) * 0.1;
        this.outerOrbit.rotation.z = -tSec * 0.22;
        this.motes.rotation.y = tSec * 0.035;

        this.beacons.forEach((dot, bi) => {
          const a = (dot.userData.angle || 0) + tSec * 0.45;
          const r = dot.userData.radius || 1.98;
          dot.position.set(Math.cos(a) * r, Math.sin(a * 0.7 + bi) * 0.35, Math.sin(a) * r);
          dot.scale.setScalar(0.72 + 0.48 * Math.sin(tSec * 2.1 + bi * 1.7));
        });

        let camX = Math.sin(tSec * 0.35) * 0.14;
        let camY = 0.22;
        let camZ = baseDist - (tSec / Math.max(1, totalDur)) * 0.7;
        if (beat.cameraMove === 'orbit-right') {
          camX += (beatProg - 0.5) * 0.95;
          camY += 0.18;
        } else if (beat.cameraMove === 'pull-back') {
          camZ += beatProg * 0.85;
        } else if (beat.cameraMove === 'push-in') {
          camZ -= beatProg * 0.55;
        }
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(0, 0, 0);
        if (this.accentLight) this.accentLight.position.x = Math.cos(tSec * 0.5) * 3.4;
        this.renderer.render(this.scene, this.camera);

        ctx.globalAlpha = tpl.id === 'luxury-gold' ? 0.55 : 0.72;
        ctx.drawImage(this.glCanvas, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }

    // 3. Cinema Anamorphic Flare (only on Cinema 3D & Neon Reels)
    if (tpl.id === 'cinema-3d' || tpl.id === 'neon-reels') {
      const flareY = H * (isVert ? 0.38 : 0.44);
      const flareGrad = ctx.createLinearGradient(W * 0.08, flareY, W * 0.92, flareY);
      flareGrad.addColorStop(0, 'transparent');
      flareGrad.addColorStop(0.32, project.palette.accentSoft);
      flareGrad.addColorStop(0.5, 'rgba(255, 224, 178, 0.24)');
      flareGrad.addColorStop(0.68, project.palette.accentSoft);
      flareGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = flareGrad;
      ctx.fillRect(W * 0.08, flareY - 3 * vScale, W * 0.84, 6 * vScale);
    }

    // 4. Beat Content Layer with real cinema transitions
    const transDur = 0.44;
    const transProg = active.idx === 0 ? 1 : clamp(localT / transDur, 0, 1);
    const transEased = easeOutExpo(transProg);

    ctx.save();
    ctx.globalAlpha = beatAlpha;

    if (active.idx > 0 && transProg < 1) {
      if (beat.transition === 'whip') {
        const slideX = (1 - transEased) * W * 0.28;
        ctx.translate(slideX, 0);
      } else if (beat.transition === 'iris') {
        const maxR = Math.hypot(W, H) * 0.65;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, Math.max(24, maxR * easeOutCubic(transProg)), 0, Math.PI * 2);
        ctx.clip();
      } else if (beat.transition === 'blur-swap') {
        const s = 1.08 - 0.08 * transEased;
        ctx.translate(W / 2, H / 2);
        ctx.scale(s, s);
        ctx.translate(-W / 2, -H / 2);
      } else {
        // colour-flood subtle lift
        ctx.translate(0, (1 - transEased) * 26 * vScale);
      }
    }

    const padX = W * (isVert ? 0.07 : 0.065);
    const contentW = W - padX * 2;
    const topSafe = H * (isVert ? 0.11 : 0.08);
    const bottomSafe = H * (isVert ? 0.19 : 0.15);
    const stageH = H - topSafe - bottomSafe;
    const centerY = topSafe + stageH * 0.48;

    this.drawBeatArchetype(ctx, project, beat, {
      W,
      H,
      isVert,
      vScale,
      padX,
      contentW,
      topSafe,
      stageH,
      centerY,
      localT,
      beatProg,
      beatIdx: active.idx,
    });
    ctx.restore();

    // Colour-flood accent diagonal sweep overlay during transition
    if (active.idx > 0 && beat.transition === 'colour-flood' && transProg < 0.85) {
      const sweep = transProg / 0.85;
      const bandW = W * 0.42;
      const bandX = -bandW + sweep * (W + bandW * 2);
      ctx.save();
      ctx.globalAlpha = Math.sin(sweep * Math.PI) * 0.42;
      const floodGrad = ctx.createLinearGradient(bandX, 0, bandX + bandW, 0);
      floodGrad.addColorStop(0, 'transparent');
      floodGrad.addColorStop(0.5, project.palette.accent);
      floodGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = floodGrad;
      ctx.fillRect(bandX, 0, bandW, H);
      ctx.restore();
    } else if (active.idx > 0 && beat.transition === 'whip' && transProg < 0.65) {
      const streakAlpha = (1 - transProg / 0.65) * 0.22;
      ctx.save();
      ctx.globalAlpha = streakAlpha;
      ctx.fillStyle = project.palette.accent;
      for (let si = 0; si < 5; si++) {
        const sy = H * (0.16 + si * 0.17);
        const sw = W * (0.28 + (si % 2) * 0.18) * (1 - transProg);
        const sx = W * 0.1 + ((si * 137) % Math.max(1, W * 0.45)) * (1 - transEased);
        ctx.fillRect(sx, sy, sw, Math.max(1.5, 2.5 * vScale));
      }
      ctx.restore();
    }

    // 5. Film Vignette + Cinematic Look Atmosphere + Template Signature Chrome Overlay + Progress Bar + Watermark + Captions
    const isLightTheme = isLightColor(project.palette.ground);
    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(1, isLightTheme ? 'rgba(15, 23, 42, 0.08)' : 'rgba(0, 0, 0, 0.44)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    this.drawCinematicAtmosphere(ctx, project, tSec, W, H, vScale, isLightTheme);

    this.drawTemplateChromeOverlay(ctx, project, tpl, tSec, totalDur, active.idx, spans.length, W, H, vScale);

    // Sleek cinema top progress bar
    const globalProg = clamp(tSec / Math.max(0.1, totalDur), 0, 1);
    ctx.save();
    ctx.fillStyle = isLightTheme ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, 0, W, Math.max(2, 3 * vScale));
    ctx.fillStyle = project.palette.accent;
    ctx.fillRect(0, 0, W * globalProg, Math.max(2, 3 * vScale));
    ctx.restore();

    // Subtle top-right watermark (customizable or hidden when empty)
    const wm = project.watermarkText === undefined ? 'ai.iportal.uz' : project.watermarkText.trim();
    if (wm) {
      ctx.font = `700 ${Math.round(14 * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = project.palette.ink;
      ctx.globalAlpha = 0.52;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(wm, W * 0.95, H * 0.035);
      ctx.globalAlpha = 1;
    }

    // Optional Captions
    if (project.captionsEnabled !== false) {
      this.drawCaptions(ctx, project, beat, beatProg, W, H, isVert, vScale);
    }

    // Optional Studio Preview Safe-Zone Guide Overlay (never burned into export!)
    if (showSafeGuides) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      const sx = W * (isVert ? 0.07 : 0.065);
      const sy = H * (isVert ? 0.11 : 0.08);
      const sw = W - sx * 2;
      const sh = H - sy - H * (isVert ? 0.19 : 0.15);
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawTemplateBackdrop(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    tpl: StudioTemplateDefinition,
    tSec: number,
    W: number,
    H: number,
    vScale: number
  ) {
    const { palette } = project;
    ctx.fillStyle = palette.ground;
    ctx.fillRect(0, 0, W, H);

    const shiftX = Math.sin(tSec * 0.26) * W * 0.07;
    const shiftY = Math.cos(tSec * 0.21) * H * 0.05;

    switch (tpl.backdropStyle) {
      case 'keynote-halo': {
        const halo = ctx.createRadialGradient(W * 0.5, H * 0.18, 0, W * 0.5, H * 0.25, Math.max(W, H) * 0.7);
        halo.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        halo.addColorStop(0.55, palette.accentSoft);
        halo.addColorStop(1, 'transparent');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, W, H);
        break;
      }

      case 'paper-dots': {
        // Warm newspaper/editorial halftone dot matrix + subtle warm glow
        ctx.fillStyle = 'rgba(24, 24, 27, 0.06)';
        const step = Math.max(18, Math.round(24 * vScale));
        for (let y = step / 2; y < H; y += step) {
          for (let x = step / 2; x < W; x += step) {
            ctx.fillRect(x, y, 1.8 * vScale, 1.8 * vScale);
          }
        }
        // Subtle diagonal paper highlight band
        const band = ctx.createLinearGradient(0, 0, W, H);
        band.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        band.addColorStop(0.5, 'transparent');
        band.addColorStop(1, 'rgba(225, 29, 72, 0.05)');
        ctx.fillStyle = band;
        ctx.fillRect(0, 0, W, H);
        break;
      }

      case 'swiss-grid': {
        // Architectural Swiss graphic design grid lines + geometric corner color block
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1;
        const cols = 6;
        const rows = 4;
        for (let c = 1; c < cols; c++) {
          const x = (W / cols) * c;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let r = 1; r < rows; r++) {
          const y = (H / rows) * r;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        // Bold geometric Swiss corner accent bar
        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(W * 0.72 + shiftX * 0.25, 0, W * 0.28, H * 0.22);
        ctx.globalAlpha = 1;
        break;
      }

      case 'cyber-matrix': {
        // Technical ortho grid + animated horizontal radar sweep
        const step = Math.max(36, Math.round(48 * vScale));
        ctx.strokeStyle = 'rgba(0, 229, 160, 0.075)';
        ctx.lineWidth = 1;
        for (let x = 0; x < W; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let y = 0; y < H; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        const scanY = ((tSec * 90 * vScale) % (H + 140)) - 70;
        const scan = ctx.createLinearGradient(0, scanY - 60, 0, scanY + 60);
        scan.addColorStop(0, 'transparent');
        scan.addColorStop(0.5, 'rgba(0, 229, 160, 0.14)');
        scan.addColorStop(1, 'transparent');
        ctx.fillStyle = scan;
        ctx.fillRect(0, scanY - 60, W, 120);
        break;
      }

      case 'gold-bokeh': {
        // Warm luxury espresso bloom + gently drifting golden dust bokeh orbs
        const glow = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.65);
        glow.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        for (let i = 0; i < 24; i++) {
          const px = ((Math.sin(i * 19.7) * 0.5 + 0.5) * W + Math.sin(tSec * 0.4 + i) * 18) % W;
          const py = (H - ((tSec * (14 + (i % 5) * 6) + i * 73) % (H + 40))) + 20;
          const r = (2 + (i % 4) * 2.2) * vScale;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = i % 3 === 0 ? 'rgba(254, 243, 199, 0.34)' : 'rgba(212, 175, 55, 0.24)';
          ctx.fill();
        }
        break;
      }

      case 'neon-beams': {
        // Electric diagonal violet/cyan laser beams
        const g1 = ctx.createRadialGradient(W * 0.2, H * 0.2 + shiftY, 0, W * 0.2, H * 0.2, Math.max(W, H) * 0.55);
        g1.addColorStop(0, 'rgba(217, 70, 239, 0.3)');
        g1.addColorStop(1, 'transparent');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, W, H);

        const g2 = ctx.createRadialGradient(W * 0.85, H * 0.78 - shiftY, 0, W * 0.85, H * 0.78, Math.max(W, H) * 0.55);
        g2.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
        g2.addColorStop(1, 'transparent');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.rotate(-0.32 + Math.sin(tSec * 0.3) * 0.03);
        const beam = ctx.createLinearGradient(-W, 0, W, 0);
        beam.addColorStop(0, 'transparent');
        beam.addColorStop(0.5, 'rgba(217, 70, 239, 0.18)');
        beam.addColorStop(1, 'transparent');
        ctx.fillStyle = beam;
        ctx.fillRect(-W, -55 * vScale, W * 2, 110 * vScale);
        ctx.restore();
        break;
      }

      case 'bento-dots': {
        // Clean SaaS investor pitch dot-grid + subtle top-center aura
        const topAura = ctx.createRadialGradient(W * 0.5, 0, 0, W * 0.5, 0, Math.max(W, H) * 0.62);
        topAura.addColorStop(0, palette.accentSoft);
        topAura.addColorStop(1, 'transparent');
        ctx.fillStyle = topAura;
        ctx.fillRect(0, 0, W, H);

        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        const step = Math.max(22, Math.round(28 * vScale));
        for (let y = step; y < H; y += step) {
          for (let x = step; x < W; x += step) {
            ctx.fillRect(x, y, 1.6 * vScale, 1.6 * vScale);
          }
        }
        break;
      }

      case 'vhs-scanlines': {
        // Warm analog dark gradient + CRT horizontal scanlines
        const glow = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.72);
        glow.addColorStop(0, 'rgba(251, 146, 60, 0.18)');
        glow.addColorStop(1, 'rgba(10, 6, 12, 0.85)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        const lineStep = Math.max(4, Math.round(5 * vScale));
        for (let y = 0; y < H; y += lineStep) {
          ctx.fillRect(0, y, W, Math.max(1.5, 2 * vScale));
        }
        break;
      }

      case 'organic-waves': {
        // Flowing topographic curved silk ribbons
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, palette.ground);
        bgGrad.addColorStop(1, palette.groundAlt);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        for (let w = 0; w < 5; w++) {
          ctx.beginPath();
          const baseY = H * (0.2 + w * 0.16);
          ctx.moveTo(0, baseY);
          for (let x = 0; x <= W; x += 36) {
            const y = baseY + Math.sin(x * 0.0045 + tSec * 0.55 + w * 1.1) * (34 * vScale);
            ctx.lineTo(x, y);
          }
          ctx.strokeStyle = w % 2 === 0 ? 'rgba(226, 183, 119, 0.16)' : 'rgba(197, 214, 204, 0.1)';
          ctx.lineWidth = 1.8 * vScale;
          ctx.stroke();
        }
        ctx.restore();
        break;
      }

      case 'broadcast-studio': {
        // Authoritative TV newsroom navy studio + subtle world latitude arcs + angled side stripes
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#050e1e');
        grad.addColorStop(0.55, '#0b1e3d');
        grad.addColorStop(1, '#061124');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
        ctx.lineWidth = 1.5;
        for (let r = 1; r <= 4; r++) {
          ctx.beginPath();
          ctx.arc(W * 0.85, H * 0.5, r * 140 * vScale, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Left crimson energy slash
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(W * 0.16, 0);
        ctx.lineTo(W * 0.06, H);
        ctx.lineTo(0, H);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      }

      case 'blueprint-cad': {
        // Authentic engineering cobalt millimeter blueprint grid
        const minor = Math.max(18, Math.round(22 * vScale));
        const major = minor * 4;
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.08)';
        ctx.lineWidth = 1;
        for (let x = 0; x < W; x += minor) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let y = 0; y < H; y += minor) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.18)';
        ctx.lineWidth = 1.2;
        for (let x = 0; x < W; x += major) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let y = 0; y < H; y += major) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        break;
      }

      case 'pastel-mesh': {
        // Warm luminous pastel floating gradient spheres
        const o1 = ctx.createRadialGradient(W * 0.2 + shiftX, H * 0.22 + shiftY, 0, W * 0.2 + shiftX, H * 0.22 + shiftY, Math.max(W, H) * 0.55);
        o1.addColorStop(0, 'rgba(244, 114, 182, 0.2)');
        o1.addColorStop(1, 'transparent');
        ctx.fillStyle = o1;
        ctx.fillRect(0, 0, W, H);

        const o2 = ctx.createRadialGradient(W * 0.82 - shiftX, H * 0.72 - shiftY, 0, W * 0.82 - shiftX, H * 0.72 - shiftY, Math.max(W, H) * 0.58);
        o2.addColorStop(0, 'rgba(251, 191, 36, 0.18)');
        o2.addColorStop(1, 'transparent');
        ctx.fillStyle = o2;
        ctx.fillRect(0, 0, W, H);

        const o3 = ctx.createRadialGradient(W * 0.5, H * 0.88, 0, W * 0.5, H * 0.88, Math.max(W, H) * 0.45);
        o3.addColorStop(0, 'rgba(167, 139, 250, 0.15)');
        o3.addColorStop(1, 'transparent');
        ctx.fillStyle = o3;
        ctx.fillRect(0, 0, W, H);
        break;
      }

      case 'sport-stripes': {
        // High-octane aggressive diagonal kinetic speed stripes
        ctx.save();
        const travel = (tSec * 120 * vScale) % (220 * vScale);
        ctx.translate(W / 2, H / 2);
        ctx.rotate(-0.42);
        for (let i = -8; i <= 8; i++) {
          const sx = i * 160 * vScale + travel;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(244, 63, 94, 0.11)' : 'rgba(255, 255, 255, 0.03)';
          ctx.fillRect(sx, -Math.max(W, H), 38 * vScale, Math.max(W, H) * 2);
        }
        ctx.restore();
        break;
      }

      case 'cinema-bloom':
      default: {
        const g1 = ctx.createRadialGradient(
          W * 0.24 + shiftX,
          H * 0.24 + shiftY,
          0,
          W * 0.24 + shiftX,
          H * 0.24 + shiftY,
          Math.max(W, H) * 0.55
        );
        g1.addColorStop(0, palette.accentSoft);
        g1.addColorStop(1, 'transparent');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, W, H);

        const g2 = ctx.createRadialGradient(
          W * 0.78 - shiftX,
          H * 0.74 - shiftY,
          0,
          W * 0.78 - shiftX,
          H * 0.74 - shiftY,
          Math.max(W, H) * 0.6
        );
        g2.addColorStop(0, palette.accentSoft);
        g2.addColorStop(1, 'transparent');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, W, H);
        break;
      }
    }
  }

  private drawTemplateChromeOverlay(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    tpl: StudioTemplateDefinition,
    tSec: number,
    _totalDur: number,
    activeIdx: number,
    totalBeats: number,
    W: number,
    H: number,
    vScale: number
  ) {
    const { palette } = project;
    const m = Math.round(22 * vScale);
    ctx.save();

    if (tpl.id === 'cyber-hud') {
      // Corner L-brackets + live REC telemetry
      const bl = 26 * vScale;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2 * vScale;
      ctx.globalAlpha = 0.75;
      const corners = [
        [m, m, 1, 1],
        [W - m, m, -1, 1],
        [m, H - m, 1, -1],
        [W - m, H - m, -1, -1],
      ];
      corners.forEach(([x, y, dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(x + dx * bl, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * bl);
        ctx.stroke();
      });
      ctx.font = `700 ${Math.round(12 * vScale)}px ${tpl.fontMono}`;
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `SYS // ${String(activeIdx + 1).padStart(2, '0')}-${String(totalBeats).padStart(2, '0')}  •  T+${tSec.toFixed(1)}S`,
        m + 14 * vScale,
        m + 8 * vScale
      );
    } else if (tpl.id === 'luxury-gold') {
      // Double champagne-gold hairline frame
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.2 * vScale;
      ctx.strokeRect(m, m, W - m * 2, H - m * 2);
      ctx.globalAlpha = 0.24;
      ctx.strokeRect(m + 6 * vScale, m + 6 * vScale, W - (m + 6 * vScale) * 2, H - (m + 6 * vScale) * 2);
    } else if (tpl.id === 'swiss-brutalist') {
      // Top architectural index + sharp rule
      ctx.strokeStyle = 'rgba(250, 250, 249, 0.28)';
      ctx.lineWidth = 1.5 * vScale;
      ctx.beginPath();
      ctx.moveTo(m, m + 28 * vScale);
      ctx.lineTo(W - m, m + 28 * vScale);
      ctx.stroke();

      ctx.font = `800 ${Math.round(13 * vScale)}px ${tpl.fontMono}`;
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `NO.${String(activeIdx + 1).padStart(2, '0')} / ${String(totalBeats).padStart(2, '0')}`,
        m,
        m + 6 * vScale
      );
    } else if (tpl.id === 'retro-vhs') {
      // Authentic 90s camcorder OSD
      const blink = Math.floor(tSec * 2) % 2 === 0;
      ctx.font = `700 ${Math.round(15 * vScale)}px ${tpl.fontMono}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#fef3c7';
      ctx.globalAlpha = 0.85;
      ctx.fillText(blink ? 'PLAY ►' : 'PLAY  ', m + 6 * vScale, m + 4 * vScale);
      const mins = String(Math.floor(tSec / 60)).padStart(2, '0');
      const secs = String(Math.floor(tSec % 60)).padStart(2, '0');
      const frames = String(Math.floor((tSec % 1) * 24)).padStart(2, '0');
      ctx.fillStyle = palette.accent;
      ctx.fillText(`SP  00:${mins}:${secs}:${frames}`, m + 6 * vScale, m + 26 * vScale);
    } else if (tpl.id === 'news-broadcast') {
      // Live TV broadcast top-left bug
      const bx = m + 4 * vScale;
      const by = m + 2 * vScale;
      const bh = 28 * vScale;
      const bw = 112 * vScale;
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(13 * vScale)}px ${tpl.fontDisplay}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('● EFIR', bx + bw * 0.5, by + bh / 2 + 1);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(bx + bw, by, 108 * vScale, bh);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `700 ${Math.round(11 * vScale)}px ${tpl.fontMono}`;
      ctx.fillText(`BLOK 0${activeIdx + 1}`, bx + bw + 54 * vScale, by + bh / 2 + 1);
    } else if (tpl.id === 'blueprint-cad') {
      // Technical CAD outer frame + engineering spec stamp
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.45)';
      ctx.lineWidth = 1.5 * vScale;
      ctx.strokeRect(m, m, W - m * 2, H - m * 2);
      ctx.font = `600 ${Math.round(11 * vScale)}px ${tpl.fontMono}`;
      ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `DWG // ${project.width}x${project.height} · SHEET 0${activeIdx + 1}/0${totalBeats}`,
        m + 12 * vScale,
        m + 8 * vScale
      );
    } else if (tpl.id === 'vox-editorial') {
      // Editorial top hairline rule + chapter counter
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.25)';
      ctx.lineWidth = 1.5 * vScale;
      ctx.beginPath();
      ctx.moveTo(m, m + 26 * vScale);
      ctx.lineTo(W - m, m + 26 * vScale);
      ctx.stroke();

      ctx.font = `700 ${Math.round(12 * vScale)}px ${tpl.fontMono}`;
      ctx.fillStyle = '#18181b';
      ctx.globalAlpha = 0.7;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`0${activeIdx + 1} / 0${totalBeats}`, m, m + 4 * vScale);
    } else if (tpl.id === 'sport-impact') {
      // Slanted kinetic chevron slashes top-left
      ctx.fillStyle = palette.accent;
      for (let i = 0; i < 3; i++) {
        const sx = m + i * 16 * vScale;
        ctx.beginPath();
        ctx.moveTo(sx + 8 * vScale, m);
        ctx.lineTo(sx + 16 * vScale, m);
        ctx.lineTo(sx + 8 * vScale, m + 22 * vScale);
        ctx.lineTo(sx, m + 22 * vScale);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawCinematicAtmosphere(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    tSec: number,
    W: number,
    H: number,
    vScale: number,
    isLightTheme: boolean
  ) {
    const look = project.cinematicLook || 'editorial-documentary';
    ctx.save();

    if (look === 'golden-hour-cinema' || look === 'warm-artisan-atelier') {
      // Drifting warm organic light leak
      const lx = W * (0.78 + Math.sin(tSec * 0.42) * 0.12);
      const ly = H * (0.18 + Math.cos(tSec * 0.35) * 0.08);
      const r = Math.max(W, H) * 0.48;
      const leak = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      leak.addColorStop(0, look === 'golden-hour-cinema' ? 'rgba(251, 191, 36, 0.13)' : 'rgba(245, 158, 11, 0.11)');
      leak.addColorStop(0.5, 'rgba(249, 115, 22, 0.04)');
      leak.addColorStop(1, 'transparent');
      ctx.fillStyle = leak;
      ctx.fillRect(0, 0, W, H);
    }

    if (look === 'warm-artisan-atelier') {
      // Soft floating golden dust motes
      ctx.fillStyle = isLightTheme ? 'rgba(180, 83, 9, 0.18)' : 'rgba(253, 224, 71, 0.22)';
      for (let i = 0; i < 14; i++) {
        const px = ((Math.sin(i * 73.1 + tSec * 0.18) * 0.5 + 0.5) * 0.88 + 0.06) * W;
        const py = ((Math.cos(i * 41.7 - tSec * 0.14) * 0.5 + 0.5) * 0.84 + 0.08) * H;
        const rad = (1.2 + (i % 3) * 0.8) * vScale;
        ctx.globalAlpha = 0.25 + 0.25 * Math.sin(tSec * 1.4 + i);
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (look === 'deep-space-telemetry') {
      // Subtle sweeping telemetry scanline
      const scanY = ((tSec * 0.18) % 1) * H;
      const scanGrad = ctx.createLinearGradient(0, scanY - 28 * vScale, 0, scanY + 28 * vScale);
      scanGrad.addColorStop(0, 'transparent');
      scanGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.07)');
      scanGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(0, scanY - 28 * vScale, W, 56 * vScale);
    }

    ctx.restore();
  }

  /** Draw centered uppercase text with explicit character tracking across all browsers. */
  private drawTrackedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    y: number,
    letterSpacing: number
  ): void {
    const chars = Array.from(text || '');
    if (!chars.length) return;
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW =
      widths.reduce((sum, w) => sum + w, 0) + letterSpacing * Math.max(0, chars.length - 1);
    let cursorX = cx - totalW / 2;
    ctx.textAlign = 'left';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cursorX, y);
      cursorX += widths[i] + letterSpacing;
    }
  }

  /** Minimalist luxury full-bleed cinema scrim, vignette, and collision-free typography overlay. */
  private drawFullBleedCinemaOverlay(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    beat: StudioBeat,
    geo: {
      W: number;
      H: number;
      isVert: boolean;
      vScale: number;
      padX: number;
      contentW: number;
      bottomSafe: number;
      localT: number;
    },
    iconImg?: HTMLImageElement
  ): void {
    const { W, H, isVert, vScale, padX, contentW, bottomSafe, localT } = geo;
    const { palette } = project;
    const captionsOn = project.captionsEnabled !== false;

    const scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, 'rgba(6, 10, 18, 0.10)');
    scrim.addColorStop(0.5, 'rgba(6, 10, 18, 0.44)');
    scrim.addColorStop(1, 'rgba(6, 10, 18, 0.92)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);

    const vignette = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.36,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.78
    );
    vignette.addColorStop(0, 'transparent');
    vignette.addColorStop(1, 'rgba(4, 7, 15, 0.42)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    const headSize = Math.round((isVert ? 40 : 50) * vScale);
    ctx.font = this.displayFont(headSize, 800);
    const headLines = beat.headline
      ? wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.92, 2)
      : [];
    const headLineH = headSize * 1.14;

    const subSize = Math.round((isVert ? 22 : 25) * vScale);
    ctx.font = this.bodyFont(subSize, 500);
    const subLines =
      !captionsOn && beat.subline
        ? wrapTextLines(ctx, beat.subline, contentW * 0.92, 2)
        : [];
    const subLineH = subSize * 1.3;

    const subBlockH = subLines.length ? subLines.length * subLineH : 0;
    const headBlockH = headLines.length * headLineH;
    const pillH = 34 * vScale;

    const textBottom = captionsOn
      ? H - bottomSafe - (isVert ? 135 : 95) * vScale
      : H - bottomSafe - 24 * vScale;

    const subStartY = textBottom - subBlockH;
    const headStartY = subStartY - (subLines.length ? 14 * vScale : 0) - headBlockH;
    const hasKicker = Boolean(beat.kicker && beat.kicker.trim());
    const pillY = headStartY - (hasKicker ? pillH + 16 * vScale : 0);

    if (iconImg) {
      const badgeSize = 56 * vScale;
      const badgeX = padX;
      const badgeY = (hasKicker ? pillY : headStartY) - badgeSize - 16 * vScale;
      ctx.save();
      ctx.shadowColor = palette.accent;
      ctx.shadowBlur = 20 * vScale;
      roundRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 16 * vScale);
      ctx.fillStyle = 'rgba(10, 16, 28, 0.72)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawImageContain(
        ctx,
        iconImg,
        badgeX + 10 * vScale,
        badgeY + 10 * vScale,
        badgeSize - 20 * vScale,
        badgeSize - 20 * vScale
      );
      ctx.restore();
    }

    if (hasKicker) {
      this.drawPillBadge(ctx, beat.kicker, padX, pillY, project, vScale, 'left', false);
    }

    if (headLines.length) {
      ctx.font = this.displayFont(headSize, 800);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      headLines.forEach((ln, li) => {
        const lineProg = easeOutExpo(clamp((localT - li * 0.11) / 0.45, 0, 1));
        ctx.save();
        ctx.globalAlpha *= lineProg;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 14 * vScale;
        ctx.fillText(ln, padX, headStartY + li * headLineH + (1 - lineProg) * 18 * vScale);
        ctx.restore();
      });
    }

    if (subLines.length) {
      const subProg = easeOutCubic(clamp((localT - 0.18) / 0.45, 0, 1));
      ctx.save();
      ctx.globalAlpha *= subProg;
      ctx.font = this.bodyFont(subSize, 500);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      subLines.forEach((ln, li) =>
        ctx.fillText(ln, padX, subStartY + li * subLineH + (1 - subProg) * 10 * vScale)
      );
      ctx.restore();
    }
  }

  private drawPillBadge(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    y: number,
    project: StudioProject,
    vScale: number,
    align: 'center' | 'left' = 'center',
    solid = false
  ): number {
    const tpl = this.activeTemplate;
    const label = (text || '').toUpperCase();
    const fontSize = Math.round(14.5 * vScale);
    const useMono = tpl.cardStyle === 'hud-bracket' || tpl.cardStyle === 'blueprint-grid' || tpl.cardStyle === 'vhs-crt';
    const displayLabel = useMono ? `[ ${label} ]` : label;

    ctx.font = `700 ${fontSize}px ${useMono ? tpl.fontMono : tpl.fontBody}`;
    const tw = ctx.measureText(displayLabel).width;
    const px = 18 * vScale;
    const h = 34 * vScale;
    const w = Math.min(tw + px * 2, project.width * 0.85);
    const rx = align === 'center' ? cx - w / 2 : cx;

    ctx.save();

    if (tpl.cardStyle === 'luxury-hairline') {
      // Minimal flanked champagne-gold lines
      ctx.fillStyle = project.palette.accent;
      ctx.textAlign = align === 'center' ? 'center' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, align === 'center' ? cx : rx, y + h / 2);
      if (align === 'center') {
        const lineW = 28 * vScale;
        ctx.strokeStyle = project.palette.accent;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1.2 * vScale;
        ctx.beginPath();
        ctx.moveTo(cx - tw / 2 - 12 * vScale - lineW, y + h / 2);
        ctx.lineTo(cx - tw / 2 - 12 * vScale, y + h / 2);
        ctx.moveTo(cx + tw / 2 + 12 * vScale, y + h / 2);
        ctx.lineTo(cx + tw / 2 + 12 * vScale + lineW, y + h / 2);
        ctx.stroke();
      }
      ctx.restore();
      return h;
    }

    if (tpl.cardStyle === 'editorial-ink') {
      // Vox highlighter yellow marker strip + crisp dark ink text
      ctx.fillStyle = solid ? project.palette.accent : '#fde047';
      ctx.fillRect(rx, y + 3 * vScale, w, h - 6 * vScale);
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, y + 3 * vScale, w, h - 6 * vScale);
      ctx.fillStyle = solid ? '#ffffff' : '#18181b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, rx + w / 2, y + h / 2 + 1, w - px);
      ctx.restore();
      return h;
    }

    const isSharp =
      tpl.cardStyle === 'swiss-sharp' ||
      tpl.cardStyle === 'broadcast-bar' ||
      tpl.cardStyle === 'sport-slash' ||
      tpl.cardStyle === 'hud-bracket' ||
      tpl.cardStyle === 'blueprint-grid' ||
      tpl.cardStyle === 'vhs-crt';
    const radius = isSharp ? Math.min(4 * vScale, tpl.cardRadius * vScale) : h / 2;

    roundRectPath(ctx, rx, y, w, h, radius);
    const forceSolid = solid || tpl.cardStyle === 'swiss-sharp' || tpl.cardStyle === 'broadcast-bar' || tpl.cardStyle === 'sport-slash';
    ctx.fillStyle = forceSolid ? project.palette.accent : project.palette.accentSoft;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = project.palette.accent;
    ctx.globalAlpha = forceSolid ? 1 : 0.65;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = forceSolid
      ? isLightColor(project.palette.accent)
        ? '#0b0f17'
        : '#ffffff'
      : project.palette.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayLabel, rx + w / 2, y + h / 2 + 1, w - px);
    ctx.restore();
    return h;
  }

  private drawFrostedCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    borderColor?: string,
    bg?: string,
    lightMode = false
  ) {
    const tpl = this.activeTemplate;
    const rad = tpl.cardRadius === 0 ? 0 : Math.min(r, tpl.cardRadius * 1.4);

    ctx.save();

    if (tpl.cardStyle === 'editorial-ink') {
      // Vox hard offset black ink shadow + crisp warm paper fill
      ctx.fillStyle = '#18181b';
      roundRectPath(ctx, x + 6, y + 6, w, h, rad);
      ctx.fill();
      roundRectPath(ctx, x, y, w, h, rad);
      ctx.fillStyle = bg || '#fffdf8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = borderColor || '#18181b';
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'swiss-sharp') {
      ctx.fillStyle = bg || '#161618';
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = 2;
      ctx.strokeStyle = borderColor || 'rgba(250, 250, 249, 0.35)';
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = this.activeAccent;
      ctx.fillRect(x, y, w, 4);
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'hud-bracket') {
      roundRectPath(ctx, x, y, w, h, 3);
      ctx.fillStyle = bg || 'rgba(6, 20, 30, 0.84)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = borderColor || 'rgba(0, 229, 160, 0.38)';
      ctx.stroke();
      // Glowing corner brackets
      const bl = Math.min(18, w * 0.12, h * 0.22);
      ctx.strokeStyle = this.activeAccent;
      ctx.lineWidth = 2.2;
      [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ].forEach(([cx, cy, dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(cx + dx * bl, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * bl);
        ctx.stroke();
      });
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'luxury-hairline') {
      roundRectPath(ctx, x, y, w, h, 4);
      ctx.fillStyle = bg || 'rgba(20, 16, 13, 0.86)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = borderColor || 'rgba(212, 175, 55, 0.6)';
      ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.24)';
      ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'neon-glow') {
      ctx.shadowColor = this.activeAccent;
      ctx.shadowBlur = 24;
      roundRectPath(ctx, x, y, w, h, rad);
      ctx.fillStyle = bg || 'rgba(22, 10, 42, 0.82)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = borderColor || this.activeAccent;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'minimal-flat') {
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 14;
      roundRectPath(ctx, x, y, w, h, rad);
      ctx.fillStyle = bg || '#ffffff';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 1;
      ctx.strokeStyle = borderColor || 'rgba(15, 23, 42, 0.1)';
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'blueprint-grid') {
      ctx.fillStyle = bg || 'rgba(12, 40, 74, 0.84)';
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = borderColor || 'rgba(147, 197, 253, 0.65)';
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
      return;
    }

    if (tpl.cardStyle === 'broadcast-bar' || tpl.cardStyle === 'sport-slash') {
      roundRectPath(ctx, x, y, w, h, 4);
      ctx.fillStyle = bg || (tpl.cardStyle === 'broadcast-bar' ? 'rgba(10, 25, 52, 0.9)' : 'rgba(18, 18, 24, 0.92)');
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = borderColor || 'rgba(255,255,255,0.16)';
      ctx.stroke();
      ctx.fillStyle = this.activeAccent;
      ctx.fillRect(x, y, 5, h);
      ctx.restore();
      return;
    }

    // Default frosted glass / bento-clean / organic / pastel / vhs
    const resolvedBg =
      bg ||
      (lightMode
        ? tpl.cardStyle === 'pastel-pill'
          ? 'rgba(255, 255, 255, 0.88)'
          : 'rgba(255, 255, 255, 0.84)'
        : 'rgba(13, 21, 38, 0.78)');
    const resolvedBorder =
      borderColor ||
      (lightMode
        ? tpl.cardStyle === 'pastel-pill'
          ? 'rgba(219, 39, 119, 0.18)'
          : 'rgba(15, 23, 42, 0.14)'
        : 'rgba(255, 255, 255, 0.18)');
    ctx.shadowColor = lightMode ? 'rgba(15, 23, 42, 0.09)' : 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    roundRectPath(ctx, x, y, w, h, rad);
    ctx.fillStyle = resolvedBg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = resolvedBorder;
    ctx.stroke();
    ctx.restore();
  }

  /** Renders up to 3 AI-coded SVG motion layers with staggered choreography. */
  private drawSvgMotionLayers(
    ctx: CanvasRenderingContext2D,
    beat: StudioBeat,
    x: number,
    y: number,
    w: number,
    h: number,
    localT: number,
    beatProg: number,
    vScale: number
  ): boolean {
    const uris = beat.svgLayers || [];
    if (!uris.length) return false;
    const imgs = uris.map((uri) => (uri ? this.imageCache.get(uri) : undefined));
    if (!imgs.some(Boolean)) return false;

    const cx = x + w / 2;
    const cy = y + h / 2;

    const bgImg = imgs[0];
    if (bgImg) {
      const bgAlpha = easeOutCubic(clamp(localT / 0.5, 0, 1));
      const bgScale = 1.0 + beatProg * 0.05;
      const bgPanX = Math.sin(localT * 0.6) * 8 * vScale;
      ctx.save();
      ctx.globalAlpha *= bgAlpha;
      ctx.translate(cx + bgPanX, cy);
      ctx.scale(bgScale, bgScale);
      drawImageContain(ctx, bgImg, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    const heroImg = imgs[1];
    if (heroImg) {
      const p = easeOutExpo(clamp((localT - 0.08) / 0.55, 0, 1));
      const heroScale = 0.86 + 0.14 * p;
      const heroY = (1 - p) * 26 * vScale;
      ctx.save();
      ctx.globalAlpha *= p;
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 24 * vScale;
      ctx.translate(cx, cy + heroY);
      ctx.scale(heroScale, heroScale);
      drawImageContain(ctx, heroImg, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    const accentImg = imgs[2];
    if (accentImg) {
      const p = easeOutExpo(clamp((localT - 0.22) / 0.5, 0, 1));
      const bobY = Math.sin(localT * 2.4) * 7 * vScale;
      ctx.save();
      ctx.globalAlpha *= p;
      ctx.translate(cx, cy + bobY);
      drawImageContain(ctx, accentImg, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    for (let i = 3; i < imgs.length; i++) {
      const extraImg = imgs[i];
      if (!extraImg) continue;
      const p = easeOutCubic(clamp((localT - 0.28) / 0.5, 0, 1));
      ctx.save();
      ctx.globalAlpha *= p;
      drawImageContain(ctx, extraImg, x, y, w, h);
      ctx.restore();
    }

    return true;
  }

  private drawBeatArchetype(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    beat: StudioBeat,
    geo: {
      W: number;
      H: number;
      isVert: boolean;
      vScale: number;
      padX: number;
      contentW: number;
      topSafe: number;
      stageH: number;
      centerY: number;
      localT: number;
      beatProg: number;
      beatIdx: number;
    }
  ) {
    const { W, H, isVert, vScale, padX, contentW, topSafe, stageH, centerY, localT, beatProg, beatIdx } = geo;
    const bottomSafe = H - topSafe - stageH;
    const layoutVariant = (beatIdx + (this.activeTemplate.id.charCodeAt(0) || 0)) % 3;
    const { palette } = project;
    const isLight = isLightColor(palette.ground);
    const cx = W / 2;

    const logoImg = project.userLogoDataUrl ? this.imageCache.get(project.userLogoDataUrl) : undefined;
    const beatImg = beat.imageDataUrl ? this.imageCache.get(beat.imageDataUrl) : undefined;
    const beatVid = beat.videoUrl ? this.videoCache.get(beat.videoUrl) : undefined;
    const iconImg = beat.iconDataUrl ? this.imageCache.get(beat.iconDataUrl) : undefined;
    const hasSvgLayers = Boolean(beat.svgLayers && beat.svgLayers.length > 0);

    if (beat.archetype === 'website_showcase') {
      const pickCached = (url?: string | null) => {
        if (!url) return undefined;
        const img = this.imageCache.get(url);
        return img && img.naturalWidth > 0 ? img : undefined;
      };
      const siteImg = isVert
        ? pickCached(beat.siteMobileScreenshotDataUrl) ||
          pickCached(beat.siteScreenshotDataUrl) ||
          pickCached(beat.imageDataUrl)
        : pickCached(beat.siteScreenshotDataUrl) ||
          pickCached(beat.siteMobileScreenshotDataUrl) ||
          pickCached(beat.imageDataUrl);

      let displayDomain = 'website.app';
      if (beat.siteUrl) {
        try {
          const normalized = beat.siteUrl.startsWith('http') ? beat.siteUrl : `https://${beat.siteUrl}`;
          displayDomain = new URL(normalized).hostname.replace(/^www\./, '') || beat.siteUrl;
        } catch {
          displayDomain = beat.siteUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] || 'website.app';
        }
      } else if (beat.kicker) {
        displayDomain = beat.kicker;
      }

      // 1. Top header block: sits cleanly inside topSafe with strict clearance above 3D device bezel
      const badgeY = topSafe;
      const badgeH = this.drawPillBadge(ctx, beat.kicker || displayDomain, cx, badgeY, project, vScale);

      const headSize = Math.round((isVert ? 34 : 36) * vScale);
      ctx.font = this.displayFont(headSize, 800);
      const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline || displayDomain), contentW * 0.92, 2);
      const headLineH = headSize * 1.12;
      const headY = badgeY + badgeH + 8 * vScale;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      headLines.forEach((ln, li) => {
        const lineProg = easeOutExpo(clamp((localT - li * 0.09) / 0.44, 0, 1));
        ctx.save();
        ctx.globalAlpha *= lineProg;
        ctx.fillStyle = palette.ink;
        if (!isLight) {
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 12 * vScale;
        }
        ctx.fillText(ln, cx, headY + li * headLineH + (1 - lineProg) * 16 * vScale);
        ctx.restore();
      });

      const subSize = Math.round((isVert ? 18 : 19) * vScale);
      ctx.font = this.bodyFont(subSize, 500);
      const subLines = beat.subline ? wrapTextLines(ctx, beat.subline, contentW * 0.88, isVert ? 2 : 1) : [];
      const subLineH = subSize * 1.24;
      const subY = headY + headLines.length * headLineH + 6 * vScale;

      if (subLines.length) {
        const subProg = easeOutCubic(clamp((localT - 0.16) / 0.42, 0, 1));
        ctx.save();
        ctx.globalAlpha *= subProg;
        ctx.fillStyle = palette.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        subLines.forEach((ln, li) => {
          ctx.fillText(ln, cx, subY + li * subLineH + (1 - subProg) * 10 * vScale);
        });
        ctx.restore();
      }

      // 2. Stage geometry for 3D Floating Device Showcase with guaranteed bezel clearance
      const headerBottom = subLines.length
        ? subY + subLines.length * subLineH
        : headY + headLines.length * headLineH;
      const minClearance = (isVert ? 28 : 24) * vScale;
      const availTop = headerBottom + minClearance;
      const availBottom = H - bottomSafe - (isVert ? 12 : 10) * vScale;
      const rawAvailH = Math.max(120 * vScale, availBottom - availTop);

      const enterP = easeOutExpo(clamp(localT / 0.55, 0, 1));
      const floatY = Math.sin(localT * 1.4) * 5 * vScale;
      const scaleIn = 0.9 + 0.1 * enterP;
      const tiltDecay = 1 - easeOutCubic(clamp(beatProg, 0, 1));
      const skewY = (isVert ? -0.012 : -0.015) * tiltDecay;

      // Reserve vertical envelope for floatY peak + 3D skew lift so bezel never touches header
      const approxMaxDevW = isVert ? contentW * 0.84 : contentW * 0.9;
      const skewLift = Math.abs(skewY) * (approxMaxDevW * 0.5);
      const verticalSafety = 12 * vScale + skewLift;
      const devH = Math.max(
        110 * vScale,
        Math.min(rawAvailH - verticalSafety, isVert ? 700 * vScale : rawAvailH * 0.92)
      );
      const devW = isVert
        ? Math.min(contentW * 0.84, devH * 0.5)
        : Math.min(contentW * 0.9, devH * 1.82);

      const devCx = cx;
      const minCenterY = availTop + (devH * scaleIn) / 2 + skewLift + 5 * vScale;
      const devCy = Math.max(minCenterY, availTop + rawAvailH / 2) + floatY;

      // Ambient accent halo glow behind the device
      const haloR = Math.max(devW, devH) * 0.72;
      const haloGrad = ctx.createRadialGradient(devCx, devCy, haloR * 0.08, devCx, devCy, haloR);
      haloGrad.addColorStop(0, palette.accentSoft);
      haloGrad.addColorStop(0.55, palette.accentSoft);
      haloGrad.addColorStop(1, 'transparent');
      ctx.save();
      ctx.globalAlpha *= 0.8 * enterP;
      ctx.fillStyle = haloGrad;
      ctx.fillRect(devCx - haloR, devCy - haloR, haloR * 2, haloR * 2);
      ctx.restore();

      // 3. Transformed 3D Device Container
      ctx.save();
      ctx.globalAlpha *= enterP;
      ctx.translate(devCx, devCy);
      ctx.scale(scaleIn, scaleIn);
      ctx.transform(1, skewY, 0, 1, 0, 0);

      const dx = -devW / 2;
      const dy = -devH / 2;

      let screenX = dx;
      let screenY = dy;
      let screenW = devW;
      let screenH = devH;

      if (isVert) {
        // iPhone 16 Pro Titanium Bezel
        const frameRadius = 40 * vScale;
        const bezelPad = 10 * vScale;

        // Side hardware buttons
        ctx.fillStyle = '#52525b';
        roundRectPath(ctx, dx - 2.5 * vScale, dy + devH * 0.22, 3 * vScale, 28 * vScale, 1.5 * vScale);
        ctx.fill();
        roundRectPath(ctx, dx - 2.5 * vScale, dy + devH * 0.31, 3 * vScale, 42 * vScale, 1.5 * vScale);
        ctx.fill();
        roundRectPath(ctx, dx + devW - 0.5 * vScale, dy + devH * 0.27, 3 * vScale, 54 * vScale, 1.5 * vScale);
        ctx.fill();

        // Outer drop shadow + dark glossy bezel
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 42 * vScale;
        ctx.shadowOffsetY = 20 * vScale;
        roundRectPath(ctx, dx, dy, devW, devH, frameRadius);
        ctx.fillStyle = '#09090b';
        ctx.fill();
        ctx.restore();

        // Titanium outer metallic edge
        const tiGrad = ctx.createLinearGradient(dx, dy, dx + devW, dy + devH);
        tiGrad.addColorStop(0, '#a1a1aa');
        tiGrad.addColorStop(0.35, '#52525b');
        tiGrad.addColorStop(0.7, '#d4d4d8');
        tiGrad.addColorStop(1, '#3f3f46');
        roundRectPath(ctx, dx, dy, devW, devH, frameRadius);
        ctx.lineWidth = 2.6 * vScale;
        ctx.strokeStyle = tiGrad;
        ctx.stroke();

        screenX = dx + bezelPad;
        screenY = dy + bezelPad;
        screenW = devW - bezelPad * 2;
        screenH = devH - bezelPad * 2;
        const screenRadius = Math.max(8 * vScale, frameRadius - bezelPad);

        ctx.save();
        roundRectPath(ctx, screenX, screenY, screenW, screenH, screenRadius);
        ctx.clip();
      } else {
        // macOS Safari/Chrome Browser Window
        const winRadius = 16 * vScale;
        const headerH = 34 * vScale;

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 44 * vScale;
        ctx.shadowOffsetY = 22 * vScale;
        roundRectPath(ctx, dx, dy, devW, devH, winRadius);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.restore();

        // Window chrome header
        ctx.save();
        roundRectPath(ctx, dx, dy, devW, devH, winRadius);
        ctx.clip();

        const barGrad = ctx.createLinearGradient(dx, dy, dx, dy + headerH);
        barGrad.addColorStop(0, '#1e293b');
        barGrad.addColorStop(1, '#0f172a');
        ctx.fillStyle = barGrad;
        ctx.fillRect(dx, dy, devW, headerH);

        ctx.fillStyle = 'rgba(255,255,255,0.09)';
        ctx.fillRect(dx, dy + headerH - 1, devW, 1);

        // Traffic lights
        const lights = ['#ff5f57', '#febc2e', '#28c840'];
        lights.forEach((col, li) => {
          ctx.beginPath();
          ctx.arc(dx + (18 + li * 18) * vScale, dy + headerH / 2, 5.4 * vScale, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
        });

        // Frosted address pill
        const addrW = Math.min(devW * 0.48, 340 * vScale);
        const addrH = 22 * vScale;
        const addrX = -addrW / 2;
        const addrY = dy + (headerH - addrH) / 2;
        roundRectPath(ctx, addrX, addrY, addrW, addrH, 6 * vScale);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.stroke();

        ctx.font = this.bodyFont(11.5 * vScale, 500);
        ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`🔒 ${displayDomain}`, 0, addrY + addrH / 2 + 0.5 * vScale, addrW - 18 * vScale);
        ctx.restore();

        // Outer metallic border around window
        roundRectPath(ctx, dx, dy, devW, devH, winRadius);
        ctx.lineWidth = 1.5 * vScale;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.stroke();

        screenX = dx + 1.5 * vScale;
        screenY = dy + headerH;
        screenW = devW - 3 * vScale;
        screenH = devH - headerH - 1.5 * vScale;

        // Clip screen strictly below header with rounded bottom corners
        const botR = Math.max(4 * vScale, winRadius - 1.5 * vScale);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(screenX, screenY);
        ctx.lineTo(screenX + screenW, screenY);
        ctx.lineTo(screenX + screenW, screenY + screenH - botR);
        ctx.arcTo(screenX + screenW, screenY + screenH, screenX + screenW - botR, screenY + screenH, botR);
        ctx.lineTo(screenX + botR, screenY + screenH);
        ctx.arcTo(screenX, screenY + screenH, screenX, screenY + screenH - botR, botR);
        ctx.closePath();
        ctx.clip();
      }

      // 4. Inside clipped screen: Live Animated Website Scroll or Sleek Frosted Placeholder
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(screenX, screenY, screenW, screenH);

      if (siteImg) {
        const imgScale = screenW / siteImg.naturalWidth;
        const scaledH = siteImg.naturalHeight * imgScale;
        const maxScroll = Math.max(0, scaledH - screenH);
        const scrollProg = easeOutCubic(clamp((beatProg - 0.08) / 0.84, 0, 1));
        const scrollY = maxScroll * scrollProg;
        const zoom = 1.0 + beatProg * 0.04;
        const focusX = screenX + screenW * 0.5;
        const focusY = screenY + screenH * 0.45;

        ctx.save();
        ctx.translate(focusX, focusY);
        ctx.scale(zoom, zoom);
        ctx.translate(-focusX, -focusY);
        ctx.drawImage(siteImg, screenX, screenY - scrollY, screenW, scaledH);
        ctx.restore();
      } else {
        // Sleek frosted placeholder browser mockup with domain & animated skeleton bars
        const phGrad = ctx.createLinearGradient(screenX, screenY, screenX, screenY + screenH);
        phGrad.addColorStop(0, '#0f172a');
        phGrad.addColorStop(1, '#1e293b');
        ctx.fillStyle = phGrad;
        ctx.fillRect(screenX, screenY, screenW, screenH);

        const shimmerPhase = (localT * 0.85) % 1;
        const shimmerAlpha = (offset: number) => 0.1 + 0.08 * Math.sin((shimmerPhase + offset) * Math.PI * 2);
        const pad = Math.min(screenW * 0.08, 28 * vScale);
        const innerW = screenW - pad * 2;
        let sy = screenY + (isVert ? 48 * vScale : 24 * vScale);

        // Top nav skeleton + domain badge
        ctx.fillStyle = `rgba(255,255,255,${shimmerAlpha(0)})`;
        roundRectPath(ctx, screenX + pad, sy, innerW * 0.34, 16 * vScale, 6 * vScale);
        ctx.fill();
        ctx.fillStyle = palette.accentSoft;
        roundRectPath(ctx, screenX + screenW - pad - 74 * vScale, sy, 74 * vScale, 16 * vScale, 8 * vScale);
        ctx.fill();
        sy += 34 * vScale;

        // Hero card skeleton
        const heroCardH = Math.min(screenH * 0.38, 150 * vScale);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        roundRectPath(ctx, screenX + pad, sy, innerW, heroCardH, 12 * vScale);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = this.bodyFont(Math.round(14 * vScale), 700);
        ctx.fillStyle = palette.accent;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(displayDomain, screenX + pad + 16 * vScale, sy + 16 * vScale, innerW - 32 * vScale);

        ctx.fillStyle = `rgba(255,255,255,${shimmerAlpha(0.2)})`;
        roundRectPath(ctx, screenX + pad + 16 * vScale, sy + 42 * vScale, innerW * 0.72, 16 * vScale, 5 * vScale);
        ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${shimmerAlpha(0.35)})`;
        roundRectPath(ctx, screenX + pad + 16 * vScale, sy + 66 * vScale, innerW * 0.52, 12 * vScale, 4 * vScale);
        ctx.fill();
        ctx.fillStyle = palette.accent;
        roundRectPath(ctx, screenX + pad + 16 * vScale, sy + heroCardH - 36 * vScale, 96 * vScale, 22 * vScale, 8 * vScale);
        ctx.fill();
        sy += heroCardH + 18 * vScale;

        // Feature skeleton rows
        const cols = isVert ? 1 : 2;
        const gap = 12 * vScale;
        const cardW = (innerW - gap * (cols - 1)) / cols;
        const cardH = Math.max(46 * vScale, (screenY + screenH - sy - pad) * (isVert ? 0.44 : 0.85));
        const count = isVert ? 2 : 2;
        for (let ci = 0; ci < count; ci++) {
          const cxCard = cols === 1 ? screenX + pad : screenX + pad + ci * (cardW + gap);
          const cyCard = cols === 1 ? sy + ci * (cardH + gap) : sy;
          if (cyCard + cardH > screenY + screenH - 8 * vScale) break;
          ctx.fillStyle = `rgba(255,255,255,${shimmerAlpha(0.5 + ci * 0.15)})`;
          roundRectPath(ctx, cxCard, cyCard, cardW, cardH, 10 * vScale);
          ctx.fill();
        }
      }

      // 5. Animated Glowing Interactive Cursor / Touch Ripple
      if (localT > 0.5) {
        const cursorFade = clamp((localT - 0.5) / 0.25, 0, 1);
        const glideP = easeOutCubic(clamp((localT - 0.5) / 0.9, 0, 1));
        const cursorX = screenX + screenW * (0.35 + 0.3 * glideP);
        const cursorY = screenY + screenH * 0.48;

        ctx.save();
        ctx.globalAlpha *= cursorFade;

        // Expanding accent ripple ring around localT = 1.4s
        if (localT >= 1.28) {
          const rippleP = clamp((localT - 1.28) / 0.72, 0, 1);
          const rippleR = (10 + rippleP * 44) * vScale;
          ctx.save();
          ctx.globalAlpha *= (1 - rippleP) * 0.88;
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = (3 - 1.5 * rippleP) * vScale;
          ctx.beginPath();
          ctx.arc(cursorX, cursorY, rippleR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = palette.accentSoft;
          ctx.beginPath();
          ctx.arc(cursorX, cursorY, rippleR * 0.75, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Cursor glow halo
        const cGlow = ctx.createRadialGradient(cursorX, cursorY, 0, cursorX, cursorY, 22 * vScale);
        cGlow.addColorStop(0, palette.accentSoft);
        cGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = cGlow;
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, 22 * vScale, 0, Math.PI * 2);
        ctx.fill();

        const clickSquish = 1 - 0.14 * clamp(1 - Math.abs(localT - 1.4) / 0.16, 0, 1);
        if (isVert) {
          // Crisp touch ring + glowing core dot
          ctx.beginPath();
          ctx.arc(cursorX, cursorY, 13 * vScale * clickSquish, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.fill();
          ctx.lineWidth = 2 * vScale;
          ctx.strokeStyle = palette.accent;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cursorX, cursorY, 5 * vScale * clickSquish, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        } else {
          // Crisp macOS-style vector pointer arrow
          ctx.save();
          ctx.translate(cursorX, cursorY);
          ctx.scale(clickSquish * vScale, clickSquish * vScale);
          ctx.shadowColor = palette.accent;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, 22);
          ctx.lineTo(6, 17);
          ctx.lineTo(10.5, 26);
          ctx.lineTo(14, 24.5);
          ctx.lineTo(9.5, 15.5);
          ctx.lineTo(16.5, 15.5);
          ctx.closePath();
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = '#0f172a';
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      // 6. Subtle diagonal glass reflection streak across screen + iPhone Dynamic Island
      const glassGrad = ctx.createLinearGradient(screenX, screenY, screenX + screenW * 0.85, screenY + screenH * 0.65);
      glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
      glassGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)');
      glassGrad.addColorStop(0.46, 'rgba(255, 255, 255, 0)');
      glassGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.moveTo(screenX, screenY);
      ctx.lineTo(screenX + screenW * 0.62, screenY);
      ctx.lineTo(screenX + screenW * 0.14, screenY + screenH);
      ctx.lineTo(screenX, screenY + screenH);
      ctx.closePath();
      ctx.fill();

      if (isVert) {
        // Dynamic Island pill at top center of screen
        const islandW = Math.min(screenW * 0.34, 96 * vScale);
        const islandH = 22 * vScale;
        const islandX = -islandW / 2;
        const islandY = screenY + 11 * vScale;
        roundRectPath(ctx, islandX, islandY, islandW, islandH, islandH / 2);
        ctx.fillStyle = '#050507';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.stroke();
        // Subtle front camera lens dot
        ctx.beginPath();
        ctx.arc(islandX + islandW - 12 * vScale, islandY + islandH / 2, 3.2 * vScale, 0, Math.PI * 2);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
      }

      ctx.restore(); // pop screen clip
      ctx.restore(); // pop 3D device transform
      return;
    }

    if (beat.archetype === 'video_clip' && beatVid) {
      if (beatVid.duration && !Number.isNaN(beatVid.duration) && !beatVid.seeking) {
        const desiredT = localT % beatVid.duration;
        if (Math.abs(beatVid.currentTime - desiredT) > 0.14) {
          beatVid.currentTime = desiredT;
        }
      }
      ctx.save();
      drawImageCover(ctx, beatVid, 0, 0, W, H, 1.03 + geo.beatProg * 0.04);
      this.drawFullBleedCinemaOverlay(
        ctx,
        project,
        beat,
        { W, H, isVert, vScale, padX, contentW, bottomSafe, localT },
        iconImg
      );
      ctx.restore();
      return;
    }

    if ((beat.archetype === 'photo_story_card' || (beat.archetype === 'video_clip' && !beatVid && !hasSvgLayers)) && beatImg) {
      const prog = beatProg;
      let camZoom = 1.05 + prog * 0.07;
      let panX = 0;
      let panY = 0;
      if (beat.cameraMove === 'pull-back') {
        camZoom = 1.13 - prog * 0.07;
      } else if (beat.cameraMove === 'orbit-right') {
        camZoom = 1.09;
        panX = (prog - 0.5) * -36 * vScale;
      } else if (beat.cameraMove === 'settle') {
        camZoom = 1.06 - easeOutCubic(prog) * 0.04;
      } else {
        panY = (prog - 0.5) * -18 * vScale;
      }

      ctx.save();
      drawImageCover(ctx, beatImg, 0, 0, W, H, camZoom, panX, panY);
      this.drawFullBleedCinemaOverlay(
        ctx,
        project,
        beat,
        { W, H, isVert, vScale, padX, contentW, bottomSafe, localT },
        iconImg
      );
      ctx.restore();
      return;
    }

    // Soft full-bleed photo backdrop for structured, quote, and hero scenes so the entire video stays cohesive
    if (
      beatImg &&
      beat.archetype !== 'photo_story_card' &&
      beat.archetype !== 'brand_logo_outro' &&
      (beat.archetype === 'bento_metrics' ||
        beat.archetype === 'map_route_flow' ||
        beat.archetype === 'timeline_steps' ||
        beat.archetype === 'comparison_split' ||
        beat.archetype === 'isometric_stack' ||
        beat.archetype === 'countdown_hook' ||
        beat.archetype === 'kinetic_quote' ||
        beat.archetype === 'hero_3d_title')
    ) {
      const bgZoom = 1.03 + beatProg * 0.05;
      ctx.save();
      ctx.globalAlpha *= 0.28;
      drawImageCover(ctx, beatImg, 0, 0, W, H, bgZoom, 0, 0);
      ctx.restore();

      ctx.save();
      const scrim = ctx.createLinearGradient(0, 0, 0, H);
      if (isLight) {
        scrim.addColorStop(0, 'rgba(246,247,249,0.68)');
        scrim.addColorStop(1, 'rgba(246,247,249,0.84)');
      } else {
        scrim.addColorStop(0, 'rgba(6,10,18,0.52)');
        scrim.addColorStop(0.5, 'rgba(6,10,18,0.62)');
        scrim.addColorStop(1, 'rgba(6,10,18,0.82)');
      }
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Bespoke AI-coded SVG animated artwork behind structured data/timeline/comparison beats
    if (
      hasSvgLayers &&
      (beat.archetype === 'bento_metrics' ||
        beat.archetype === 'map_route_flow' ||
        beat.archetype === 'timeline_steps' ||
        beat.archetype === 'comparison_split' ||
        beat.archetype === 'isometric_stack' ||
        beat.archetype === 'countdown_hook')
    ) {
      ctx.save();
      ctx.globalAlpha *= 0.34;
      const artW = Math.min(W * 0.92, isVert ? 680 * vScale : 880 * vScale);
      const artH = isVert ? 480 * vScale : 420 * vScale;
      this.drawSvgMotionLayers(ctx, beat, (W - artW) / 2, centerY - artH / 2, artW, artH, localT, beatProg, vScale);
      ctx.restore();
    }

    // AI-Coded Bespoke Multi-Layer SVG Motion Stage
    if (
      hasSvgLayers &&
      (beat.archetype === 'hero_3d_title' ||
        beat.archetype === 'kinetic_quote' ||
        beat.archetype === 'brand_logo_outro' ||
        (beat.archetype === 'photo_story_card' && !beatImg))
    ) {
      const svgStageW = Math.min(contentW, isVert ? 620 * vScale : 760 * vScale);
      const svgStageH = isVert ? 420 * vScale : 340 * vScale;
      const svgStageX = cx - svgStageW / 2;
      const svgStageY = topSafe + (isVert ? 24 * vScale : 4 * vScale);

      const drewSvg = this.drawSvgMotionLayers(
        ctx,
        beat,
        svgStageX,
        svgStageY,
        svgStageW,
        svgStageH,
        localT,
        beatProg,
        vScale
      );

      if (drewSvg) {
        let cursorY = svgStageY + svgStageH + (isVert ? 22 * vScale : 10 * vScale);
        const badgeH = this.drawPillBadge(ctx, beat.kicker, cx, cursorY, project, vScale);
        cursorY += badgeH + (isVert ? 16 * vScale : 10 * vScale);

        const headSize = Math.round((isVert ? 44 : 40) * vScale);
        ctx.font = this.displayFont(headSize, 800);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.92, 2);
        const headLineH = headSize * 1.12;
        headLines.forEach((ln, i) => {
          const lineProg = easeOutExpo(clamp((localT - i * 0.1) / 0.48, 0, 1));
          const ly = cursorY + i * headLineH + (1 - lineProg) * 16 * vScale;
          ctx.save();
          ctx.globalAlpha *= lineProg;
          ctx.fillStyle = palette.ink;
          ctx.fillText(ln, cx, ly);
          ctx.restore();
        });
        cursorY += headLines.length * headLineH + (isVert ? 14 * vScale : 10 * vScale);

        if (beat.archetype === 'brand_logo_outro') {
          const ctaText = beat.subline || beat.headline;
          ctx.font = `800 ${Math.round((isVert ? 20 : 19) * vScale)}px "Inter", system-ui, sans-serif`;
          const ctaLines = wrapTextLines(ctx, ctaText, contentW * 0.78, 2);
          const pillW = Math.min(
            contentW * 0.88,
            Math.max(240 * vScale, ...ctaLines.map((l) => ctx.measureText(l).width + 60 * vScale))
          );
          const pillH = Math.max(48 * vScale, ctaLines.length * 26 * vScale + 20 * vScale);
          ctx.save();
          roundRectPath(ctx, cx - pillW / 2, cursorY, pillW, pillH, pillH / 2);
          ctx.fillStyle = palette.accent;
          ctx.shadowColor = palette.accentSoft;
          ctx.shadowBlur = 24;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#0b0f17';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctaLines.forEach((ln, i) => {
            const ly = cursorY + pillH / 2 + (i - (ctaLines.length - 1) / 2) * 24 * vScale;
            ctx.fillText(ln, cx, ly);
          });
          ctx.restore();
        } else if (beat.subline) {
          const subProg = easeOutCubic(clamp((localT - 0.2) / 0.45, 0, 1));
          const subSize = Math.round((isVert ? 23 : 21) * vScale);
          ctx.save();
          ctx.globalAlpha *= subProg;
          ctx.font = this.bodyFont(subSize, 500);
          ctx.fillStyle = palette.muted;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          const sLines = wrapTextLines(ctx, beat.subline, contentW * 0.85, 2);
          sLines.forEach((ln, i) =>
            ctx.fillText(ln, cx, cursorY + i * (subSize * 1.28) + (1 - subProg) * 8 * vScale)
          );
          ctx.restore();
        }
        return;
      }
    }

    if (beat.archetype === 'map_route_flow') {
      const stops = (beat.stops && beat.stops.length >= 2
        ? beat.stops
        : [
            { name: 'Boshlanish', tag: '01 · Start', fact: beat.headline },
            { name: 'Manzil', tag: '02 · Yakun', fact: beat.subline },
          ]
      ).slice(0, 4);

      this.drawPillBadge(ctx, beat.kicker, cx, topSafe + 8 * vScale, project, vScale);
      ctx.font = this.displayFont((isVert ? 36 : 44) * vScale, 800);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, topSafe + 54 * vScale + i * 48 * vScale));

      // Animated SVG-like curved route path
      const pathY = topSafe + (headLines.length > 1 ? 168 : 124) * vScale;
      const drawProg = easeOutCubic(clamp(localT / 1.15, 0, 1));
      const xStart = padX + contentW * 0.14;
      const xEnd = padX + contentW * 0.86;
      const midX = cx;

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 3 * vScale;
      ctx.setLineDash([8 * vScale, 8 * vScale]);
      ctx.beginPath();
      ctx.moveTo(xStart, pathY + 18 * vScale);
      ctx.quadraticCurveTo(midX, pathY - 22 * vScale, xEnd, pathY + 14 * vScale);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 4.5 * vScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const segs = 36;
      const maxSeg = Math.max(1, Math.floor(segs * drawProg));
      for (let s = 0; s <= maxSeg; s++) {
        const u = s / segs;
        const px = (1 - u) * (1 - u) * xStart + 2 * (1 - u) * u * midX + u * u * xEnd;
        const py = (1 - u) * (1 - u) * (pathY + 18 * vScale) + 2 * (1 - u) * u * (pathY - 22 * vScale) + u * u * (pathY + 14 * vScale);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Glowing route dots
      stops.forEach((_, si) => {
        const u = stops.length === 1 ? 0.5 : si / (stops.length - 1);
        if (drawProg + 0.08 < u) return;
        const px = (1 - u) * (1 - u) * xStart + 2 * (1 - u) * u * midX + u * u * xEnd;
        const py = (1 - u) * (1 - u) * (pathY + 18 * vScale) + 2 * (1 - u) * u * (pathY - 22 * vScale) + u * u * (pathY + 14 * vScale);
        ctx.beginPath();
        ctx.arc(px, py, 10 * vScale, 0, Math.PI * 2);
        ctx.fillStyle = palette.accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 19 * vScale, 0, Math.PI * 2);
        ctx.strokeStyle = palette.accentSoft;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });
      ctx.restore();

      const gridY = pathY + 56 * vScale;
      const cols = isVert ? 1 : stops.length;
      const gap = 16 * vScale;
      const cardW = isVert ? contentW : (contentW - gap * (cols - 1)) / cols;
      const cardH = isVert ? 140 * vScale : 210 * vScale;

      stops.forEach((st, si) => {
        const cardProg = easeOutExpo((localT - 0.12 - si * 0.14) / 0.45);
        if (cardProg <= 0.02) return;
        const x = isVert ? padX : padX + si * (cardW + gap);
        const y = isVert ? gridY + si * (cardH + gap * 0.8) : gridY;
        ctx.save();
        ctx.globalAlpha *= cardProg;
        ctx.translate(0, (1 - cardProg) * 26 * vScale);
        this.drawFrostedCard(ctx, x, y, cardW, cardH, 22 * vScale, undefined, undefined, isLight);
        this.drawPillBadge(ctx, st.tag, x + 20 * vScale, y + 18 * vScale, project, vScale * 0.85, 'left');
        ctx.font = `800 ${Math.round((isVert ? 24 : 25) * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = palette.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(st.name, x + 20 * vScale, y + 60 * vScale, cardW - 40 * vScale);
        ctx.font = `500 ${Math.round(17 * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = palette.muted;
        const fLines = wrapTextLines(ctx, st.fact, cardW - 40 * vScale, isVert ? 2 : 3);
        fLines.forEach((ln, li) => ctx.fillText(ln, x + 20 * vScale, y + 96 * vScale + li * 22 * vScale));
        ctx.restore();
      });
      return;
    }

    if (beat.archetype === 'isometric_stack' || beat.archetype === 'timeline_steps') {
      const steps = (beat.steps && beat.steps.length >= 2
        ? beat.steps
        : [
            { step: '01', title: beat.headline, detail: beat.subline },
            { step: '02', title: beat.kicker, detail: beat.narration },
          ]
      ).slice(0, 4);
      const isIso = beat.archetype === 'isometric_stack';

      this.drawPillBadge(ctx, beat.kicker, cx, topSafe + 8 * vScale, project, vScale);
      ctx.font = this.displayFont((isVert ? 34 : 44) * vScale, 800);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, topSafe + 54 * vScale + i * 44 * vScale));

      const startY = topSafe + (headLines.length > 1 ? 156 : 118) * vScale;
      const cols = isIso || isVert || layoutVariant !== 0 ? 1 : steps.length;
      const gap = 16 * vScale;
      const stackW = isIso ? Math.min(contentW, isVert ? contentW : 820 * vScale) : contentW;
      const cardW = cols === 1 ? stackW : (contentW - gap * (cols - 1)) / cols;
      const cardH = cols === 1 ? Math.min(130 * vScale, (stageH - 160 * vScale) / steps.length - gap) : 230 * vScale;

      // Variant 0: draw animated vertical connector line between vertical steps
      if (cols === 1 && layoutVariant === 0 && steps.length > 1) {
        const lineX = (W - cardW) / 2 + 44 * vScale;
        const lineTop = startY + cardH * 0.5;
        const lineBot = startY + (steps.length - 1) * (cardH + gap) + cardH * 0.5;
        const lineProg = easeOutCubic(clamp(localT / 0.9, 0, 1));
        ctx.save();
        ctx.strokeStyle = palette.accentSoft;
        ctx.lineWidth = 3 * vScale;
        ctx.beginPath();
        ctx.moveTo(lineX, lineTop);
        ctx.lineTo(lineX, lineTop + (lineBot - lineTop) * lineProg);
        ctx.stroke();
        ctx.restore();
      }

      steps.forEach((st, si) => {
        const cardProg = easeOutExpo((localT - 0.1 - si * 0.12) / 0.45);
        if (cardProg <= 0.02) return;
        const staggerShift = cols === 1 && layoutVariant === 1 ? (si % 2 === 0 ? -16 : 16) * vScale : 0;
        const x = (cols === 1 ? (W - cardW) / 2 : padX + si * (cardW + gap)) + staggerShift;
        const y = cols === 1 ? startY + si * (cardH + gap) : startY + 24 * vScale;

        ctx.save();
        ctx.globalAlpha *= cardProg;
        if (isIso) {
          ctx.translate(x + cardW / 2, y + cardH / 2);
          ctx.transform(1, -0.025, 0.035, 1, 0, (1 - cardProg) * 28 * vScale);
          ctx.translate(-(x + cardW / 2), -(y + cardH / 2));
        } else if (layoutVariant === 1) {
          ctx.translate((si % 2 === 0 ? -1 : 1) * (1 - cardProg) * 32 * vScale, 0);
        } else {
          ctx.translate(0, (1 - cardProg) * 26 * vScale);
        }

        if (layoutVariant === 2 && cols === 1) {
          // Editorial Watermark List (no heavy box — sleek hairline divider + oversized watermark number)
          ctx.fillStyle = palette.accentSoft;
          ctx.font = `900 ${Math.round(56 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(st.step, x + 8 * vScale, y + cardH / 2);

          ctx.font = `800 ${Math.round(24 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.ink;
          ctx.textBaseline = 'top';
          ctx.fillText(st.title, x + 96 * vScale, y + 18 * vScale, cardW - 110 * vScale);

          ctx.font = `500 ${Math.round(17 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.muted;
          const dLines = wrapTextLines(ctx, st.detail, cardW - 110 * vScale, 2);
          dLines.forEach((ln, li) => ctx.fillText(ln, x + 96 * vScale, y + 52 * vScale + li * 22 * vScale));

          if (si < steps.length - 1) {
            ctx.fillStyle = isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)';
            ctx.fillRect(x, y + cardH + gap * 0.45, cardW, 1.2);
          }
          ctx.restore();
          return;
        }

        this.drawFrostedCard(ctx, x, y, cardW, cardH, 20 * vScale, undefined, undefined, isLight);
        // Accent left/top edge bar
        ctx.fillStyle = palette.accent;
        roundRectPath(ctx, x, y + 10 * vScale, 5 * vScale, cardH - 20 * vScale, 3);
        ctx.fill();

        if (cols === 1) {
          ctx.font = `900 ${Math.round(30 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.accent;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(st.step, x + 26 * vScale, y + cardH / 2);

          ctx.font = `800 ${Math.round(23 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.ink;
          ctx.textBaseline = 'top';
          ctx.fillText(st.title, x + 84 * vScale, y + 20 * vScale, cardW - 108 * vScale);

          ctx.font = `500 ${Math.round(17 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.muted;
          const dLines = wrapTextLines(ctx, st.detail, cardW - 108 * vScale, 2);
          dLines.forEach((ln, li) => ctx.fillText(ln, x + 84 * vScale, y + 54 * vScale + li * 22 * vScale));
        } else {
          ctx.font = `900 ${Math.round(32 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.accent;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(st.step, x + 24 * vScale, y + 22 * vScale);

          ctx.font = `800 ${Math.round(22 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.ink;
          ctx.fillText(st.title, x + 24 * vScale, y + 72 * vScale, cardW - 44 * vScale);

          ctx.font = `500 ${Math.round(17 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.muted;
          const dLines = wrapTextLines(ctx, st.detail, cardW - 44 * vScale, 3);
          dLines.forEach((ln, li) => ctx.fillText(ln, x + 24 * vScale, y + 110 * vScale + li * 23 * vScale));
        }
        ctx.restore();
      });
      return;
    }

    if (beat.archetype === 'bento_metrics') {
      const metrics = (beat.metrics && beat.metrics.length >= 2
        ? beat.metrics
        : [
            { value: '100%', label: beat.kicker, note: beat.headline },
            { value: '02', label: 'Natija', note: beat.subline },
          ]
      ).slice(0, 3);

      this.drawPillBadge(ctx, beat.kicker, cx, topSafe + 8 * vScale, project, vScale);
      ctx.font = this.displayFont((isVert ? 34 : 44) * vScale, 800);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, topSafe + 54 * vScale + i * 44 * vScale));

      const startY = topSafe + (headLines.length > 1 ? 162 : 122) * vScale;
      const cols = isVert ? 1 : metrics.length;
      const gap = 18 * vScale;
      const cardW = cols === 1 ? contentW : (contentW - gap * (cols - 1)) / cols;
      const cardH = cols === 1 ? 162 * vScale : 240 * vScale;

      if (layoutVariant === 2) {
        // Variant 2: Horizontal Animated Progress-Bar Strips
        const rowH = Math.min(138 * vScale, (stageH - 165 * vScale) / metrics.length - gap);
        metrics.forEach((m, mi) => {
          const cardProg = easeOutExpo((localT - 0.1 - mi * 0.11) / 0.45);
          if (cardProg <= 0.02) return;
          const x = padX;
          const y = startY + mi * (rowH + gap * 0.85);
          ctx.save();
          ctx.globalAlpha *= cardProg;
          ctx.translate((1 - cardProg) * -28 * vScale, 0);
          this.drawFrostedCard(ctx, x, y, contentW, rowH, 18 * vScale, undefined, undefined, isLight);

          ctx.font = `900 ${Math.round(34 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.accent;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(m.value, x + 24 * vScale, y + 18 * vScale, 150 * vScale);

          ctx.font = `800 ${Math.round(20 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.ink;
          ctx.fillText(m.label, x + 178 * vScale, y + 20 * vScale, contentW - 205 * vScale);

          ctx.font = `500 ${Math.round(15 * vScale)}px "Inter", system-ui, sans-serif`;
          ctx.fillStyle = palette.muted;
          ctx.fillText(m.note, x + 178 * vScale, y + 48 * vScale, contentW - 205 * vScale);

          const barW = contentW - 48 * vScale;
          const fillW = barW * (0.45 + 0.18 * (2 - mi)) * easeOutCubic(clamp((localT - 0.18) / 0.8, 0.08, 1));
          ctx.fillStyle = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';
          roundRectPath(ctx, x + 24 * vScale, y + rowH - 22 * vScale, barW, 8 * vScale, 4 * vScale);
          ctx.fill();
          ctx.fillStyle = palette.accent;
          roundRectPath(ctx, x + 24 * vScale, y + rowH - 22 * vScale, fillW, 8 * vScale, 4 * vScale);
          ctx.fill();
          ctx.restore();
        });
        return;
      }

      metrics.forEach((m, mi) => {
        const cardProg = easeOutExpo((localT - 0.1 - mi * 0.11) / 0.45);
        if (cardProg <= 0.02) return;
        let x = cols === 1 ? padX : padX + mi * (cardW + gap);
        let y = cols === 1 ? startY + mi * (cardH + gap * 0.8) : startY + 26 * vScale;
        let w = cardW;
        let h = cardH;
        // Variant 1 on vertical: 1st metric is a featured full-width hero card, next 2 sit side-by-side!
        if (layoutVariant === 1 && isVert && metrics.length === 3) {
          if (mi === 0) {
            w = contentW;
            h = 190 * vScale;
            x = padX;
            y = startY;
          } else {
            w = (contentW - gap) / 2;
            h = 210 * vScale;
            x = padX + (mi - 1) * (w + gap);
            y = startY + 190 * vScale + gap;
          }
        }

        ctx.save();
        ctx.globalAlpha *= cardProg;
        ctx.translate(0, (1 - cardProg) * 28 * vScale);
        this.drawFrostedCard(ctx, x, y, w, h, 24 * vScale, undefined, undefined, isLight);

        this.drawPillBadge(ctx, m.label, x + 22 * vScale, y + 20 * vScale, project, vScale * 0.82, 'left');

        // Animated count-up for clean numeric tokens
        let displayVal = m.value.trim();
        const match = displayVal.match(/^(\d+(?:\.\d+)?)(\s*(?:%|x|\+|ta|ms|PB|s))?$/i);
        if (match) {
          const targetNum = parseFloat(match[1]);
          const valProg = easeOutCubic(clamp((localT - 0.12 - mi * 0.1) / 0.72, 0.18, 1));
          const curNum = targetNum >= 10 ? Math.round(targetNum * valProg) : Number((targetNum * valProg).toFixed(1));
          displayVal = `${curNum}${match[2] || ''}`;
        }

        ctx.font = `900 ${Math.round((isVert ? 38 : 44) * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = palette.accent;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(displayVal, x + 22 * vScale, y + 66 * vScale, w - 44 * vScale);

        ctx.font = `500 ${Math.round(18 * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = palette.muted;
        const nLines = wrapTextLines(ctx, m.note, w - 44 * vScale, 2);
        nLines.forEach((ln, li) => ctx.fillText(ln, x + 22 * vScale, y + (isVert ? 114 : 132) * vScale + li * 23 * vScale));
        ctx.restore();
      });
      return;
    }

    if (beat.archetype === 'countdown_hook') {
      const cd = beat.countdown || { number: '30', unit: 'SEC', label: beat.headline };
      this.drawPillBadge(ctx, beat.kicker, cx, centerY - 220 * vScale, project, vScale);

      const radius = 84 * vScale;
      const ringY = centerY - 76 * vScale;
      const arcProg = easeOutCubic(clamp(localT / 1.1, 0.05, 0.88));
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, ringY, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 8 * vScale;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, ringY, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * arcProg);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 8 * vScale;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.font = `900 ${Math.round(52 * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cd.number, cx, ringY - 8 * vScale);

      ctx.font = `700 ${Math.round(14 * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.accent;
      ctx.fillText(cd.unit.toUpperCase(), cx, ringY + 32 * vScale);
      ctx.restore();

      ctx.font = this.displayFont((isVert ? 38 : 48) * vScale, 800);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, centerY + 38 * vScale + i * 50 * vScale));

      ctx.font = `500 ${Math.round(24 * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.muted;
      const sLines = wrapTextLines(ctx, beat.subline, contentW * 0.85, 2);
      sLines.forEach((ln, i) => ctx.fillText(ln, cx, centerY + 148 * vScale + i * 30 * vScale));
      return;
    }

    if (beat.archetype === 'comparison_split') {
      const comp = beat.comparison || {
        leftTitle: 'Avvalgi usul',
        leftPoints: ['Sekin jarayon', 'Tarqoq ko‘rinish'],
        rightTitle: beat.kicker,
        rightPoints: [beat.headline, beat.subline],
      };

      this.drawPillBadge(ctx, beat.kicker, cx, topSafe + 8 * vScale, project, vScale);
      ctx.font = this.displayFont((isVert ? 34 : 44) * vScale, 800);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, this.formatHeadline(beat.headline), contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, topSafe + 54 * vScale + i * 44 * vScale));

      const startY = topSafe + (headLines.length > 1 ? 162 : 122) * vScale;
      const cols = isVert ? 1 : 2;
      const gap = 20 * vScale;
      const cardW = cols === 1 ? contentW : (contentW - gap) / 2;
      const cardH = cols === 1 ? 200 * vScale : 260 * vScale;

      [
        { title: comp.leftTitle, pts: comp.leftPoints, accentBorder: false },
        { title: comp.rightTitle, pts: comp.rightPoints, accentBorder: true },
      ].forEach((side, si) => {
        const x = cols === 1 ? padX : padX + si * (cardW + gap);
        const y = cols === 1 ? startY + si * (cardH + gap) : startY + 24 * vScale;
        this.drawFrostedCard(
          ctx,
          x,
          y,
          cardW,
          cardH,
          24 * vScale,
          side.accentBorder ? palette.accent : undefined,
          undefined,
          isLight
        );
        this.drawPillBadge(ctx, side.title, x + 24 * vScale, y + 22 * vScale, project, vScale * 0.85, 'left', side.accentBorder);
        ctx.font = `600 ${Math.round(20 * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = side.accentBorder ? palette.ink : palette.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        side.pts.slice(0, 3).forEach((pt, pi) => {
          const lines = wrapTextLines(ctx, `${side.accentBorder ? '✓' : '•'} ${pt}`, cardW - 48 * vScale, 2);
          lines.forEach((ln, li) => ctx.fillText(ln, x + 24 * vScale, y + 76 * vScale + pi * 54 * vScale + li * 24 * vScale));
        });
      });
      return;
    }

    if (beat.archetype === 'kinetic_quote') {
      const boxW = Math.min(contentW, 920 * vScale);
      const boxH = isVert ? 340 * vScale : 280 * vScale;
      const x = (W - boxW) / 2;
      const y = centerY - boxH / 2;
      this.drawFrostedCard(ctx, x, y, boxW, boxH, 24 * vScale, undefined, undefined, isLight);
      const barH = (boxH - 28 * vScale) * easeOutExpo(clamp(localT / 0.5, 0, 1));
      ctx.fillStyle = palette.accent;
      ctx.fillRect(x, y + 14 * vScale, 6 * vScale, barH);

      this.drawPillBadge(ctx, beat.kicker, x + 36 * vScale, y + 30 * vScale, project, vScale * 0.9, 'left');
      ctx.font = this.displayFont((isVert ? 36 : 44) * vScale, 800);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const lines = wrapTextLines(ctx, this.formatHeadline(beat.headline), boxW - 72 * vScale, 3);
      const hiWord = (beat.quoteHighlight || '').trim().toLowerCase();
      lines.forEach((ln, i) => {
        const lineProg = easeOutExpo(clamp((localT - i * 0.12) / 0.45, 0, 1));
        const ly = y + 86 * vScale + i * 52 * vScale + (1 - lineProg) * 16 * vScale;
        ctx.save();
        ctx.globalAlpha *= lineProg;
        if (hiWord && ln.toLowerCase().includes(hiWord)) {
          const idx = ln.toLowerCase().indexOf(hiWord);
          const before = ln.slice(0, idx);
          const match = ln.slice(idx, idx + hiWord.length);
          const after = ln.slice(idx + hiWord.length);
          const bx = x + 36 * vScale;
          const bw = ctx.measureText(before).width;
          const mw = ctx.measureText(match).width;
          ctx.fillStyle = palette.accentSoft;
          roundRectPath(ctx, bx + bw - 4 * vScale, ly - 2 * vScale, mw + 8 * vScale, 46 * vScale, 8 * vScale);
          ctx.fill();
          ctx.fillStyle = palette.ink;
          ctx.fillText(before, bx, ly);
          ctx.fillStyle = palette.accent;
          ctx.fillText(match, bx + bw, ly);
          ctx.fillStyle = palette.ink;
          ctx.fillText(after, bx + bw + mw, ly);
        } else {
          ctx.fillStyle = palette.ink;
          ctx.fillText(ln, x + 36 * vScale, ly);
        }
        ctx.restore();
      });

      const subProg = easeOutCubic(clamp((localT - 0.22) / 0.45, 0, 1));
      ctx.save();
      ctx.globalAlpha *= subProg;
      ctx.font = this.bodyFont(22 * vScale, 500);
      ctx.fillStyle = palette.muted;
      const subLines = wrapTextLines(ctx, beat.subline, boxW - 72 * vScale, 2);
      subLines.forEach((ln, i) => ctx.fillText(ln, x + 36 * vScale, y + boxH - 72 * vScale + i * 26 * vScale + (1 - subProg) * 8 * vScale));
      ctx.restore();
      return;
    }

    // hero_3d_title, brand_logo_outro, or fallback photo_story_card without image
    const showLogo = Boolean(
      logoImg &&
        ((beat.archetype === 'brand_logo_outro' && beat.showUserLogo !== false) ||
          (beat.archetype === 'hero_3d_title' && beat.showUserLogo))
    );

    // Luxury Apple-Style Typographic Outro when brand_logo_outro has no user logo
    if (beat.archetype === 'brand_logo_outro' && !showLogo) {
      const outroHeadSize = Math.round((isVert ? 62 : 74) * vScale);
      ctx.font = this.displayFont(outroHeadSize, 800);
      const formattedHead = this.formatHeadline(beat.headline || project.title);
      const headLines = wrapTextLines(ctx, formattedHead, contentW * 0.92, 3);
      const headLineH = outroHeadSize * 1.08;

      const kickerLabel = (beat.kicker || '').trim().toUpperCase();
      const ctaText = (beat.subline || beat.kicker || project.title || beat.headline || 'Batafsil').trim();
      ctx.font = `700 ${Math.round((isVert ? 19 : 21) * vScale)}px "Inter", system-ui, sans-serif`;
      const ctaLines = wrapTextLines(ctx, ctaText, contentW * 0.76, 2);
      const ctaPillW = Math.min(
        contentW * 0.88,
        Math.max(240 * vScale, ...ctaLines.map((l) => ctx.measureText(l).width + 68 * vScale))
      );
      const ctaPillH = Math.max(52 * vScale, ctaLines.length * 26 * vScale + 24 * vScale);

      const ruleH = 3 * vScale;
      const kickerH = kickerLabel ? 22 * vScale : 0;
      const totalBlockH =
        ruleH +
        (kickerLabel ? 22 * vScale + kickerH : 0) +
        22 * vScale +
        headLines.length * headLineH +
        30 * vScale +
        ctaPillH;

      let curY = centerY - totalBlockH / 2;

      // 1. Sleek glowing thin accent divider rule (72 * vScale wide, 3 * vScale tall, animated width reveal)
      const ruleProg = easeOutExpo(clamp(localT / 0.46, 0, 1));
      const fullRuleW = 72 * vScale;
      const animRuleW = Math.max(4 * vScale, fullRuleW * ruleProg);
      ctx.save();
      ctx.globalAlpha *= ruleProg;
      ctx.shadowColor = palette.accent;
      ctx.shadowBlur = 16 * vScale;
      const ruleGrad = ctx.createLinearGradient(cx - fullRuleW / 2, curY, cx + fullRuleW / 2, curY);
      ruleGrad.addColorStop(0, palette.accent);
      ruleGrad.addColorStop(1, isLight ? palette.ink : '#ffffff');
      ctx.fillStyle = ruleGrad;
      roundRectPath(ctx, cx - animRuleW / 2, curY, animRuleW, ruleH, ruleH / 2);
      ctx.fill();
      ctx.restore();
      curY += ruleH + 22 * vScale;

      // 2. Crisp tracked uppercase kicker
      if (kickerLabel) {
        const kickerProg = easeOutCubic(clamp((localT - 0.06) / 0.4, 0, 1));
        ctx.save();
        ctx.globalAlpha *= kickerProg * 0.92;
        ctx.font = `700 ${Math.round((isVert ? 14 : 15) * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = palette.accent;
        ctx.textBaseline = 'top';
        this.drawTrackedText(ctx, kickerLabel, cx, curY + (1 - kickerProg) * 8 * vScale, 4.2 * vScale);
        ctx.restore();
        curY += kickerH + 20 * vScale;
      }

      // 3. Bold oversized headline (60–74 * vScale)
      ctx.font = this.displayFont(outroHeadSize, 800);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      headLines.forEach((ln, i) => {
        const lineProg = easeOutExpo(clamp((localT - 0.1 - i * 0.09) / 0.48, 0, 1));
        const ly = curY + i * headLineH + (1 - lineProg) * 18 * vScale;
        ctx.save();
        ctx.globalAlpha *= lineProg;
        if (!isLight) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
          ctx.shadowBlur = 22 * vScale;
        }
        ctx.fillStyle = palette.ink;
        ctx.fillText(ln, cx, ly, contentW * 0.94);
        ctx.restore();
      });
      curY += headLines.length * headLineH + 30 * vScale;

      // 4. Sleek high-contrast pill CTA with subtle glow
      const ctaProg = easeOutExpo(clamp((localT - 0.26) / 0.46, 0, 1));
      const ctaScale = 0.94 + 0.06 * ctaProg;
      const ctaY = curY + (1 - ctaProg) * 14 * vScale;
      ctx.save();
      ctx.globalAlpha *= ctaProg;
      ctx.translate(cx, ctaY + ctaPillH / 2);
      ctx.scale(ctaScale, ctaScale);
      roundRectPath(ctx, -ctaPillW / 2, -ctaPillH / 2, ctaPillW, ctaPillH, ctaPillH / 2);
      ctx.shadowColor = palette.accent;
      ctx.shadowBlur = 26 * vScale;
      ctx.fillStyle = isLight ? '#0f172a' : '#ffffff';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.2 * vScale;
      ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.85)';
      ctx.stroke();

      ctx.font = `700 ${Math.round((isVert ? 19 : 21) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = isLight ? '#ffffff' : '#090d16';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctaLines.forEach((ln, i) => {
        const ly = (i - (ctaLines.length - 1) / 2) * 24 * vScale;
        ctx.fillText(ln, 0, ly, ctaPillW - 28 * vScale);
      });
      ctx.restore();
      return;
    }

    const showIconBadge = Boolean(
      !showLogo &&
        !hasSvgLayers &&
        iconImg &&
        (beat.archetype === 'hero_3d_title' || beat.archetype === 'brand_logo_outro')
    );
    let cursorY = centerY - (showLogo ? 185 : showIconBadge ? 155 : 105) * vScale;

    if (showLogo && logoImg) {
      const boxSize = (beat.archetype === 'brand_logo_outro' ? 180 : 148) * vScale;
      const lx = cx - boxSize / 2;
      this.drawFrostedCard(ctx, lx, cursorY, boxSize, boxSize, 28 * vScale, 'rgba(255,255,255,0.24)');
      ctx.save();
      roundRectPath(ctx, lx + 12 * vScale, cursorY + 12 * vScale, boxSize - 24 * vScale, boxSize - 24 * vScale, 18 * vScale);
      ctx.clip();
      drawImageContain(ctx, logoImg, lx + 14 * vScale, cursorY + 14 * vScale, boxSize - 28 * vScale, boxSize - 28 * vScale);
      ctx.restore();
      cursorY += boxSize + 24 * vScale;
    } else if (showIconBadge && iconImg) {
      const badgeSize = 88 * vScale;
      const bx = cx - badgeSize / 2;
      const by = cursorY;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, by + badgeSize / 2, badgeSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.1)';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = palette.accent;
      ctx.shadowColor = palette.accentSoft;
      ctx.shadowBlur = 18 * vScale;
      ctx.stroke();
      ctx.shadowBlur = 0;
      const inset = 20 * vScale;
      drawImageContain(ctx, iconImg, bx + inset, by + inset, badgeSize - inset * 2, badgeSize - inset * 2);
      ctx.restore();
      cursorY += badgeSize + 20 * vScale;
      const h = this.drawPillBadge(ctx, beat.kicker, cx, cursorY, project, vScale);
      cursorY += h + 22 * vScale;
    } else if (beat.lottieUrl || beat.lottiePreset) {
      const boxSize = 136 * vScale;
      const preset = beat.lottiePreset || pickLottiePresetForBeat(project.prompt, `${beat.kicker} ${beat.headline}`, 0);
      const lKey = `${beat.id}:${beat.lottieUrl || preset}`;
      const drew = this.lottieManager.drawAtTime(
        ctx,
        lKey,
        localT,
        cx,
        cursorY + boxSize / 2 - 12 * vScale,
        boxSize,
        preset,
        palette.accent,
        palette.ink
      );
      if (drew) {
        cursorY += boxSize + 10 * vScale;
      }
      const h = this.drawPillBadge(ctx, beat.kicker, cx, cursorY, project, vScale);
      cursorY += h + 18 * vScale;
    } else {
      const h = this.drawPillBadge(ctx, beat.kicker, cx, cursorY, project, vScale);
      cursorY += h + 22 * vScale;
    }

    const headSize = Math.round((isVert ? 54 : 68) * vScale);
    ctx.font = this.displayFont(headSize, 800);
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const formattedHead = this.formatHeadline(beat.headline);
    const headLines = wrapTextLines(ctx, formattedHead, contentW * 0.92, 3);
    headLines.forEach((ln, i) => {
      const lineProg = easeOutExpo(clamp((localT - i * 0.1) / 0.48, 0, 1));
      const ly = cursorY + i * (headSize * 1.12) + (1 - lineProg) * 18 * vScale;
      ctx.save();
      ctx.globalAlpha *= lineProg;
      if (this.activeTemplate.id === 'vox-editorial') {
        const lw = (ctx.measureText(ln).width + 20 * vScale) * lineProg;
        ctx.save();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.52)';
        ctx.fillRect(cx - lw / 2, ly + headSize * 0.72, lw, headSize * 0.28);
        ctx.restore();
      } else if (this.activeTemplate.id === 'retro-vhs') {
        ctx.save();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.fillText(ln, cx - 2.5 * vScale, ly);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.45)';
        ctx.fillText(ln, cx + 2.5 * vScale, ly);
        ctx.restore();
      }
      ctx.fillStyle = palette.ink;
      ctx.fillText(ln, cx, ly);
      ctx.restore();
    });
    cursorY += headLines.length * (headSize * 1.12) + 22 * vScale;

    if (beat.archetype === 'brand_logo_outro') {
      const ctaText = beat.subline || beat.headline;
      ctx.font = `800 ${Math.round((isVert ? 20 : 22) * vScale)}px "Inter", system-ui, sans-serif`;
      const lines = wrapTextLines(ctx, ctaText, contentW * 0.78, 2);
      const pillW = Math.min(contentW * 0.88, Math.max(260 * vScale, ...lines.map((l) => ctx.measureText(l).width + 64 * vScale)));
      const pillH = Math.max(54 * vScale, lines.length * 28 * vScale + 24 * vScale);
      ctx.save();
      roundRectPath(ctx, cx - pillW / 2, cursorY, pillW, pillH, pillH / 2);
      ctx.fillStyle = palette.accent;
      ctx.shadowColor = palette.accentSoft;
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0b0f17';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((ln, i) => {
        const ly = cursorY + pillH / 2 + (i - (lines.length - 1) / 2) * 26 * vScale;
        ctx.fillText(ln, cx, ly);
      });
      ctx.restore();
    } else if (beat.subline) {
      ctx.font = `500 ${Math.round((isVert ? 24 : 27) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const sLines = wrapTextLines(ctx, beat.subline, contentW * 0.85, 2);
      sLines.forEach((ln, i) => ctx.fillText(ln, cx, cursorY + i * 34 * vScale));
    }
  }

  private drawCaptions(
    ctx: CanvasRenderingContext2D,
    project: StudioProject,
    beat: StudioBeat,
    beatProg: number,
    W: number,
    H: number,
    isVert: boolean,
    vScale: number
  ) {
    if (beat.hideCaption) return;
    const rawWords = (beat.narration || '').trim().split(/\s+/).filter(Boolean);
    if (!rawWords.length) return;

    const words = project.captionUppercase ? rawWords.map((w) => w.toUpperCase()) : rawWords;
    const style = project.captionStyle || 'karaoke-pill';
    const scale = Math.max(0.7, Math.min(1.45, project.captionScale ?? 1));
    const accent = project.captionColor || project.palette.accent || '#facc15';
    const pos = project.captionPosition || 'bottom';
    const activeIdx = Math.min(words.length - 1, Math.floor(beatProg * words.length));

    const resolveBlockY = (blockH: number): number => {
      if (pos === 'top') return isVert ? H * 0.11 : H * 0.08;
      if (pos === 'center') return (H - blockH) / 2;
      return H - (isVert ? H * 0.062 : H * 0.04) - blockH;
    };

    if (style === 'minimal-subtitle') {
      const text = words.join(' ');
      const fontSize = Math.round((isVert ? 20 : 21) * vScale * scale);
      ctx.font = `600 ${fontSize}px "Inter", system-ui, sans-serif`;
      const maxBoxW = W * 0.84;
      const lines = wrapTextLines(ctx, text, maxBoxW - 36 * vScale, 2);
      const boxH = lines.length * (fontSize * 1.35) + 18 * vScale;
      const boxW = Math.min(maxBoxW, Math.max(220 * vScale, ...lines.map((l) => ctx.measureText(l).width + 44 * vScale)));
      const bx = (W - boxW) / 2;
      const by = resolveBlockY(boxH);
      this.drawFrostedCard(ctx, bx, by, boxW, boxH, 12 * vScale, 'rgba(255,255,255,0.1)', 'rgba(6,10,18,0.72)');
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((ln, li) => ctx.fillText(ln, W / 2, by + 11 * vScale + (li + 0.5) * (fontSize * 1.35)));
      return;
    }

    if (style === 'hormozi-punch') {
      const windowSize = 3;
      const groupIdx = Math.floor(activeIdx / windowSize);
      const groupWords = words.slice(groupIdx * windowSize, (groupIdx + 1) * windowSize);
      const localActive = activeIdx - groupIdx * windowSize;
      const fontSize = Math.round((isVert ? 34 : 38) * vScale * scale);
      ctx.font = `900 ${fontSize}px "Inter", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      const gap = 14 * vScale * scale;
      const widths = groupWords.map((w) => ctx.measureText(w).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, groupWords.length - 1);
      const cy = resolveBlockY(fontSize * 1.4) + fontSize * 0.7;
      let cursorX = W / 2 - totalW / 2;

      groupWords.forEach((w, wi) => {
        const ww = widths[wi];
        const isAct = wi === localActive;
        ctx.save();
        const wordScale = isAct ? 1.12 : 0.96;
        const wx = cursorX + ww / 2;
        ctx.translate(wx, cy);
        ctx.scale(wordScale, wordScale);
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(6, fontSize * 0.22);
        ctx.strokeStyle = 'rgba(0,0,0,0.92)';
        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = 12 * vScale;
        ctx.shadowOffsetY = 4 * vScale;
        ctx.strokeText(w, 0, 0);
        ctx.fillStyle = isAct ? accent : '#ffffff';
        ctx.fillText(w, 0, 0);
        ctx.restore();
        cursorX += ww + gap;
      });
      return;
    }

    if (style === 'bold-reels') {
      const fontSize = Math.round((isVert ? 27 : 30) * vScale * scale);
      ctx.font = `900 ${fontSize}px "Inter", system-ui, sans-serif`;
      const maxBoxW = Math.min(W * 0.88, isVert ? 620 * vScale : 920 * vScale);
      const spaceW = ctx.measureText(' ').width + 6 * vScale;
      const rows: string[][] = [];
      let currentRow: string[] = [];
      let rowW = 0;

      for (const w of words) {
        const ww = ctx.measureText(w).width + 4 * vScale;
        if (currentRow.length > 0 && rowW + ww + spaceW > maxBoxW) {
          rows.push(currentRow);
          currentRow = [w];
          rowW = ww;
        } else {
          currentRow.push(w);
          rowW += ww + (currentRow.length > 1 ? spaceW : 0);
        }
      }
      if (currentRow.length) rows.push(currentRow);

      const lineH = fontSize * 1.32;
      const totalH = rows.length * lineH;
      const startY = resolveBlockY(totalH);
      let globalIdx = 0;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      rows.forEach((row, ri) => {
        const rowTotalW = row.reduce((acc, w, idx) => acc + ctx.measureText(w).width + (idx > 0 ? spaceW : 0), 0);
        let cursorX = W / 2 - rowTotalW / 2;
        const cy = startY + (ri + 0.5) * lineH;

        row.forEach((w) => {
          const ww = ctx.measureText(w).width;
          const isAct = globalIdx === activeIdx;
          const isDone = globalIdx < activeIdx;
          ctx.save();
          ctx.translate(cursorX + ww / 2, cy);
          if (isAct) ctx.scale(1.08, 1.08);
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(5, fontSize * 0.2);
          ctx.strokeStyle = 'rgba(0,0,0,0.9)';
          ctx.shadowColor = 'rgba(0,0,0,0.65)';
          ctx.shadowBlur = 10 * vScale;
          ctx.strokeText(w, 0, 0);
          ctx.fillStyle = isAct ? accent : isDone ? '#ffffff' : 'rgba(241,245,249,0.75)';
          ctx.fillText(w, 0, 0);
          ctx.restore();
          cursorX += ww + spaceW;
          globalIdx++;
        });
      });
      return;
    }

    if (style === 'typewriter-bar') {
      const visibleWords = words.slice(0, activeIdx + 1);
      const text = `${visibleWords.join(' ')} ▋`;
      const fontSize = Math.round((isVert ? 19 : 20) * vScale * scale);
      ctx.font = `700 ${fontSize}px "JetBrains Mono", "SF Mono", ui-monospace, monospace`;
      const maxBoxW = W * 0.86;
      const lines = wrapTextLines(ctx, text, maxBoxW - 38 * vScale, 3);
      const lineH = fontSize * 1.4;
      const boxH = lines.length * lineH + 20 * vScale;
      const boxW = Math.min(maxBoxW, Math.max(240 * vScale, ...lines.map((l) => ctx.measureText(l).width + 44 * vScale)));
      const bx = (W - boxW) / 2;
      const by = resolveBlockY(boxH);
      this.drawFrostedCard(ctx, bx, by, boxW, boxH, 10 * vScale, accent, 'rgba(7,11,18,0.9)');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((ln, li) => {
        const isLast = li === lines.length - 1;
        const cy = by + 11 * vScale + (li + 0.5) * lineH;
        if (isLast && ln.endsWith('▋')) {
          const body = ln.slice(0, -1);
          const bodyW = ctx.measureText(body).width;
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(body, W / 2 - 6 * vScale, cy);
          ctx.fillStyle = accent;
          ctx.fillText('▋', W / 2 + bodyW / 2 + 2 * vScale, cy);
        } else {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(ln, W / 2, cy);
        }
      });
      return;
    }

    if (style === 'editorial-serif') {
      const text = words.join(' ');
      const fontSize = Math.round((isVert ? 21 : 22) * vScale * scale);
      ctx.font = `italic 600 ${fontSize}px "Georgia", "Times New Roman", serif`;
      const maxBoxW = W * 0.84;
      const lines = wrapTextLines(ctx, text, maxBoxW - 44 * vScale, 3);
      const lineH = fontSize * 1.38;
      const boxH = lines.length * lineH + 22 * vScale;
      const boxW = Math.min(maxBoxW, Math.max(240 * vScale, ...lines.map((l) => ctx.measureText(l).width + 48 * vScale)));
      const bx = (W - boxW) / 2;
      const by = resolveBlockY(boxH);
      this.drawFrostedCard(ctx, bx, by, boxW, boxH, 8 * vScale, accent, 'rgba(18,16,14,0.86)');
      ctx.fillStyle = '#faf5eb';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((ln, li) => ctx.fillText(ln, W / 2, by + 12 * vScale + (li + 0.5) * lineH));
      return;
    }

    if (style === 'viral-karaoke' || style === 'figma-highlight') {
      const isFigma = style === 'figma-highlight';
      const chunkSize = isVert ? 4 : 5;
      const chunkIdx = Math.floor(activeIdx / chunkSize);
      const chunkWords = words.slice(chunkIdx * chunkSize, (chunkIdx + 1) * chunkSize);
      const localActive = activeIdx - chunkIdx * chunkSize;
      const fontSize = Math.round((isVert ? 24 : 25) * vScale * scale);
      ctx.font = `800 ${fontSize}px "Inter", system-ui, sans-serif`;

      const maxLineW = W * (isVert ? 0.88 : 0.78);
      const spaceW = ctx.measureText(' ').width + 4 * vScale;
      const rows: { word: string; idx: number; w: number }[][] = [];
      let curRow: { word: string; idx: number; w: number }[] = [];
      let curW = 0;

      chunkWords.forEach((w, i) => {
        const ww = ctx.measureText(w).width;
        if (curRow.length > 0 && curW + spaceW + ww > maxLineW) {
          rows.push(curRow);
          curRow = [{ word: w, idx: i, w: ww }];
          curW = ww;
        } else {
          curRow.push({ word: w, idx: i, w: ww });
          curW += (curRow.length > 1 ? spaceW : 0) + ww;
        }
      });
      if (curRow.length) rows.push(curRow);

      const lineH = fontSize * 1.34;
      const totalH = rows.length * lineH;
      const startY = resolveBlockY(totalH) + lineH * 0.5;
      const isLightGround = isLightColor(project.palette.ground);
      const kwLower = (beat.highlightWord || '').trim().toLowerCase();
      const boxAccent = isFigma ? '#f97316' : accent;

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      rows.forEach((row, ri) => {
        const rowW = row.reduce((acc, item, idx) => acc + item.w + (idx > 0 ? spaceW : 0), 0);
        let cursorX = W / 2 - rowW / 2;
        const cy = startY + ri * lineH;

        row.forEach((item) => {
          const isAct = item.idx === localActive;
          const isPast = item.idx < localActive;
          const clean = item.word.replace(/[.,!?;:"'()]+/g, '').toLowerCase();
          const isKeyword = Boolean(kwLower && (clean === kwLower || clean.includes(kwLower)));

          ctx.save();
          if (isAct) {
            ctx.translate(cursorX + item.w / 2, cy);
            ctx.scale(1.06, 1.06);
            ctx.translate(-(cursorX + item.w / 2), -cy);
          }

          if (isFigma && (isAct || isKeyword)) {
            const padX = 9 * vScale;
            const padY = 4 * vScale;
            const bx = cursorX - padX;
            const by = cy - fontSize * 0.52 - padY;
            const bw = item.w + padX * 2;
            const bh = fontSize * 1.04 + padY * 2;
            ctx.fillStyle = 'rgba(249, 115, 22, 0.14)';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = boxAccent;
            ctx.lineWidth = Math.max(1.8, 2 * vScale);
            ctx.strokeRect(bx, by, bw, bh);
            const dotR = 4 * vScale;
            for (const [dx, dy] of [[bx, by], [bx + bw, by + bh]]) {
              ctx.beginPath();
              ctx.arc(dx, dy, dotR, 0, Math.PI * 2);
              ctx.fillStyle = '#ffffff';
              ctx.fill();
              ctx.strokeStyle = boxAccent;
              ctx.lineWidth = Math.max(1.6, 1.8 * vScale);
              ctx.stroke();
            }
          }

          if (!isLightGround) {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
            ctx.shadowBlur = 10 * vScale;
            ctx.shadowOffsetY = 2 * vScale;
          }

          if (isAct) {
            ctx.fillStyle = isKeyword
              ? (project.captionColor || boxAccent)
              : (isLightGround ? '#0f172a' : '#ffffff');
          } else if (isPast) {
            ctx.fillStyle = isLightGround ? 'rgba(15, 23, 42, 0.68)' : 'rgba(248, 250, 252, 0.70)';
          } else {
            ctx.fillStyle = isLightGround ? 'rgba(15, 23, 42, 0.35)' : 'rgba(255, 255, 255, 0.34)';
          }

          ctx.fillText(item.word, cursorX, cy);
          ctx.restore();
          cursorX += item.w + spaceW;
        });
      });
      return;
    }

    // Default 'karaoke-pill' & 'neon-glow'
    const isNeon = style === 'neon-glow';
    const fontSize = Math.round((isVert ? 21 : 22) * vScale * scale);
    ctx.font = `700 ${fontSize}px "Inter", system-ui, sans-serif`;

    const maxBoxW = Math.min(W * 0.86, isVert ? 620 * vScale : 920 * vScale);
    const spaceW = ctx.measureText(' ').width + 4 * vScale;
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let rowW = 0;

    for (const w of words) {
      const ww = ctx.measureText(w).width + 10 * vScale;
      if (currentRow.length > 0 && rowW + ww + spaceW > maxBoxW - 32 * vScale) {
        rows.push(currentRow);
        currentRow = [w];
        rowW = ww;
      } else {
        currentRow.push(w);
        rowW += ww + (currentRow.length > 1 ? spaceW : 0);
      }
    }
    if (currentRow.length) rows.push(currentRow);

    const pillH = rows.length * (fontSize * 1.38) + 20 * vScale;
    const pillW = maxBoxW;
    const pillX = (W - pillW) / 2;
    const pillY = resolveBlockY(pillH);

    this.drawFrostedCard(
      ctx,
      pillX,
      pillY,
      pillW,
      pillH,
      16 * vScale,
      isNeon ? accent : 'rgba(255,255,255,0.16)',
      isNeon ? 'rgba(6,9,19,0.9)' : 'rgba(7,10,18,0.88)'
    );

    let globalIdx = 0;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    rows.forEach((row, ri) => {
      const rowTotalW = row.reduce((acc, w, idx) => acc + ctx.measureText(w).width + 10 * vScale + (idx > 0 ? 4 * vScale : 0), 0);
      let cursorX = W / 2 - rowTotalW / 2;
      const cy = pillY + 12 * vScale + (ri + 0.5) * (fontSize * 1.38);

      row.forEach((w) => {
        const ww = ctx.measureText(w).width + 10 * vScale;
        const isActive = globalIdx === activeIdx;
        const isDone = globalIdx < activeIdx;

        if (isActive && isNeon) {
          ctx.save();
          ctx.shadowColor = accent;
          ctx.shadowBlur = 16 * vScale;
          ctx.fillStyle = accent;
          ctx.fillText(w, cursorX + ww / 2, cy);
          ctx.restore();
        } else if (isActive) {
          ctx.save();
          roundRectPath(ctx, cursorX, cy - fontSize * 0.62, ww, fontSize * 1.24, 6 * vScale);
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = '#0b0f17';
          ctx.fillText(w, cursorX + ww / 2, cy);
        } else {
          ctx.fillStyle = isDone ? '#f8fafc' : 'rgba(226, 232, 240, 0.62)';
          ctx.fillText(w, cursorX + ww / 2, cy);
        }

        cursorX += ww + 4 * vScale;
        globalIdx += 1;
      });
    });
  }
}
