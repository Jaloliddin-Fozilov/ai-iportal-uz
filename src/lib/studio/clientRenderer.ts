'use client';

import * as THREE from 'three';
import type {
  StudioBeat,
  StudioCinematicLook,
  Studio3DKind,
  StudioProject,
} from './types';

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
  zoom = 1.0
) {
  const mw =
    media instanceof HTMLVideoElement ? media.videoWidth || w : media.naturalWidth || w;
  const mh =
    media instanceof HTMLVideoElement ? media.videoHeight || h : media.naturalHeight || h;
  if (!mw || !mh) return;
  const scale = Math.max(w / mw, h / mh) * zoom;
  const dw = mw * scale;
  const dh = mh * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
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

  constructor() {
    this.glCanvas = document.createElement('canvas');
  }

  public dispose(): void {
    this.renderer?.dispose();
    this.renderer = null;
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
      if (b.videoUrl) vidUrls.add(b.videoUrl);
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

    // 1. Ambient backdrop gradient + drifting accent blooms
    ctx.save();
    ctx.fillStyle = project.palette.ground;
    ctx.fillRect(0, 0, W, H);

    const meshShiftX = Math.sin(tSec * 0.25) * W * 0.08;
    const meshShiftY = Math.cos(tSec * 0.2) * H * 0.06;

    const g1 = ctx.createRadialGradient(W * 0.24 + meshShiftX, H * 0.24 + meshShiftY, 0, W * 0.24 + meshShiftX, H * 0.24 + meshShiftY, Math.max(W, H) * 0.55);
    g1.addColorStop(0, project.palette.accentSoft);
    g1.addColorStop(1, 'transparent');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(W * 0.78 - meshShiftX, H * 0.74 - meshShiftY, 0, W * 0.78 - meshShiftX, H * 0.74 - meshShiftY, Math.max(W, H) * 0.6);
    g2.addColorStop(0, project.palette.accentSoft);
    g2.addColorStop(1, 'transparent');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // 2. Real-time Three.js Cinema 3D Layer (skip heavy occlusion check only if needed; always glows softly behind glass!)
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

        ctx.globalAlpha = 0.76;
        ctx.drawImage(this.glCanvas, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }

    // 3. Subtle horizontal anamorphic lens flare streak
    const flareY = H * (isVert ? 0.38 : 0.44);
    const flareGrad = ctx.createLinearGradient(W * 0.08, flareY, W * 0.92, flareY);
    flareGrad.addColorStop(0, 'transparent');
    flareGrad.addColorStop(0.32, project.palette.accentSoft);
    flareGrad.addColorStop(0.5, 'rgba(255, 224, 178, 0.26)');
    flareGrad.addColorStop(0.68, project.palette.accentSoft);
    flareGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = flareGrad;
    ctx.fillRect(W * 0.08, flareY - 3 * vScale, W * 0.84, 6 * vScale);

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
    }

    // 5. Film Vignette + Subtle Progress Hairline + Watermark + Live Karaoke Captions
    const isLightTheme = isLightColor(project.palette.ground);
    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(1, isLightTheme ? 'rgba(15, 23, 42, 0.12)' : 'rgba(0, 0, 0, 0.46)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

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
    const label = (text || '').toUpperCase();
    const fontSize = Math.round(15 * vScale);
    ctx.font = `700 ${fontSize}px "Inter", system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const px = 18 * vScale;
    const h = 34 * vScale;
    const w = Math.min(tw + px * 2, project.width * 0.85);
    const rx = align === 'center' ? cx - w / 2 : cx;

    ctx.save();
    roundRectPath(ctx, rx, y, w, h, h / 2);
    ctx.fillStyle = solid ? project.palette.accent : project.palette.accentSoft;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = project.palette.accent;
    ctx.globalAlpha = solid ? 1 : 0.6;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = solid ? '#0b0f17' : project.palette.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rx + w / 2, y + h / 2 + 1, w - px);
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
    const resolvedBg = bg || (lightMode ? 'rgba(255, 255, 255, 0.82)' : 'rgba(13, 21, 38, 0.76)');
    const resolvedBorder =
      borderColor || (lightMode ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)');
    ctx.save();
    ctx.shadowColor = lightMode ? 'rgba(15, 23, 42, 0.10)' : 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = resolvedBg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = resolvedBorder;
    ctx.stroke();
    ctx.restore();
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
    }
  ) {
    const { W, isVert, vScale, padX, contentW, topSafe, stageH, centerY, localT } = geo;
    const { palette } = project;
    const isLight = isLightColor(palette.ground);
    const cx = W / 2;

    const logoImg = project.userLogoDataUrl ? this.imageCache.get(project.userLogoDataUrl) : undefined;
    const beatImg = beat.imageDataUrl ? this.imageCache.get(beat.imageDataUrl) : undefined;
    const beatVid = beat.videoUrl ? this.videoCache.get(beat.videoUrl) : undefined;

    if (beat.archetype === 'video_clip' && beatVid) {
      if (beatVid.duration && !Number.isNaN(beatVid.duration) && !beatVid.seeking) {
        const desiredT = localT % beatVid.duration;
        if (Math.abs(beatVid.currentTime - desiredT) > 0.14) {
          beatVid.currentTime = desiredT;
        }
      }
      const cardW = contentW;
      const cardH = Math.min(stageH * 0.86, isVert ? 780 * vScale : 490 * vScale);
      const x = (W - cardW) / 2;
      const y = centerY - cardH / 2;
      ctx.save();
      roundRectPath(ctx, x, y, cardW, cardH, 28 * vScale);
      ctx.clip();
      drawImageCover(ctx, beatVid, x, y, cardW, cardH, 1.0 + geo.beatProg * 0.03);
      const scrim = ctx.createLinearGradient(0, y + cardH * 0.4, 0, y + cardH);
      scrim.addColorStop(0, 'transparent');
      scrim.addColorStop(1, 'rgba(6, 10, 18, 0.88)');
      ctx.fillStyle = scrim;
      ctx.fillRect(x, y, cardW, cardH);

      if (beat.headline) {
        this.drawPillBadge(ctx, beat.kicker, x + 32 * vScale, y + cardH - 150 * vScale, project, vScale, 'left', true);
        ctx.font = `800 ${Math.round((isVert ? 34 : 42) * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const lines = wrapTextLines(ctx, beat.headline, cardW - 64 * vScale, 2);
        lines.forEach((ln, li) => ctx.fillText(ln, x + 32 * vScale, y + cardH - 104 * vScale + li * 46 * vScale));
      }
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, y, cardW, cardH, 28 * vScale);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (beat.archetype === 'photo_story_card' && beatImg) {
      const cardW = contentW;
      const cardH = Math.min(stageH * 0.86, isVert ? 760 * vScale : 480 * vScale);
      const x = (W - cardW) / 2;
      const y = centerY - cardH / 2;
      ctx.save();
      roundRectPath(ctx, x, y, cardW, cardH, 28 * vScale);
      ctx.clip();
      drawImageCover(ctx, beatImg, x, y, cardW, cardH, 1.0 + geo.beatProg * 0.06);
      const scrim = ctx.createLinearGradient(0, y + cardH * 0.25, 0, y + cardH);
      scrim.addColorStop(0, 'rgba(6,10,18,0.12)');
      scrim.addColorStop(0.55, 'rgba(6,10,18,0.52)');
      scrim.addColorStop(1, 'rgba(6,10,18,0.92)');
      ctx.fillStyle = scrim;
      ctx.fillRect(x, y, cardW, cardH);

      const pad = 34 * vScale;
      this.drawPillBadge(ctx, beat.kicker, x + pad, y + cardH - 180 * vScale, project, vScale, 'left', false);
      ctx.font = `800 ${Math.round((isVert ? 36 : 46) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const lines = wrapTextLines(ctx, beat.headline, cardW - pad * 2, 2);
      lines.forEach((ln, li) => ctx.fillText(ln, x + pad, y + cardH - 134 * vScale + li * 48 * vScale));

      ctx.font = `500 ${Math.round((isVert ? 22 : 24) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
      const subLines = wrapTextLines(ctx, beat.subline, cardW - pad * 2, 2);
      subLines.forEach((ln, li) => ctx.fillText(ln, x + pad, y + cardH - 48 * vScale + li * 26 * vScale));
      ctx.restore();

      ctx.save();
      roundRectPath(ctx, x, y, cardW, cardH, 28 * vScale);
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
      return;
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
      ctx.font = `800 ${Math.round((isVert ? 36 : 44) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, beat.headline, contentW * 0.9, 2);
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
      ctx.font = `800 ${Math.round((isVert ? 34 : 44) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, beat.headline, contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, topSafe + 54 * vScale + i * 44 * vScale));

      const startY = topSafe + (headLines.length > 1 ? 156 : 118) * vScale;
      const cols = isIso || isVert ? 1 : steps.length;
      const gap = 16 * vScale;
      const stackW = isIso ? Math.min(contentW, isVert ? contentW : 820 * vScale) : contentW;
      const cardW = cols === 1 ? stackW : (contentW - gap * (cols - 1)) / cols;
      const cardH = cols === 1 ? Math.min(130 * vScale, (stageH - 160 * vScale) / steps.length - gap) : 230 * vScale;

      steps.forEach((st, si) => {
        const cardProg = easeOutExpo((localT - 0.1 - si * 0.12) / 0.45);
        if (cardProg <= 0.02) return;
        const x = cols === 1 ? (W - cardW) / 2 : padX + si * (cardW + gap);
        const y = cols === 1 ? startY + si * (cardH + gap) : startY + 24 * vScale;

        ctx.save();
        ctx.globalAlpha *= cardProg;
        if (isIso) {
          ctx.translate(x + cardW / 2, y + cardH / 2);
          ctx.transform(1, -0.025, 0.035, 1, 0, (1 - cardProg) * 28 * vScale);
          ctx.translate(-(x + cardW / 2), -(y + cardH / 2));
        } else {
          ctx.translate(0, (1 - cardProg) * 26 * vScale);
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
      ctx.font = `800 ${Math.round((isVert ? 34 : 44) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, beat.headline, contentW * 0.9, 2);
      headLines.forEach((ln, i) => ctx.fillText(ln, cx, topSafe + 54 * vScale + i * 44 * vScale));

      const startY = topSafe + (headLines.length > 1 ? 162 : 122) * vScale;
      const cols = isVert ? 1 : metrics.length;
      const gap = 18 * vScale;
      const cardW = cols === 1 ? contentW : (contentW - gap * (cols - 1)) / cols;
      const cardH = cols === 1 ? 162 * vScale : 240 * vScale;

      metrics.forEach((m, mi) => {
        const cardProg = easeOutExpo((localT - 0.1 - mi * 0.11) / 0.45);
        if (cardProg <= 0.02) return;
        const x = cols === 1 ? padX : padX + mi * (cardW + gap);
        const y = cols === 1 ? startY + mi * (cardH + gap * 0.8) : startY + 26 * vScale;

        ctx.save();
        ctx.globalAlpha *= cardProg;
        ctx.translate(0, (1 - cardProg) * 28 * vScale);
        this.drawFrostedCard(ctx, x, y, cardW, cardH, 24 * vScale, undefined, undefined, isLight);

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
        ctx.fillText(displayVal, x + 22 * vScale, y + 66 * vScale, cardW - 44 * vScale);

        ctx.font = `500 ${Math.round(18 * vScale)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = palette.muted;
        const nLines = wrapTextLines(ctx, m.note, cardW - 44 * vScale, 2);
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

      ctx.font = `800 ${Math.round((isVert ? 38 : 48) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, beat.headline, contentW * 0.9, 2);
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
      ctx.font = `800 ${Math.round((isVert ? 34 : 44) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const headLines = wrapTextLines(ctx, beat.headline, contentW * 0.9, 2);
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
      ctx.fillStyle = palette.accent;
      ctx.fillRect(x, y + 14 * vScale, 6 * vScale, boxH - 28 * vScale);

      this.drawPillBadge(ctx, beat.kicker, x + 36 * vScale, y + 30 * vScale, project, vScale * 0.9, 'left');
      ctx.font = `800 ${Math.round((isVert ? 36 : 44) * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const lines = wrapTextLines(ctx, beat.headline, boxW - 72 * vScale, 3);
      lines.forEach((ln, i) => ctx.fillText(ln, x + 36 * vScale, y + 86 * vScale + i * 52 * vScale));

      ctx.font = `500 ${Math.round(22 * vScale)}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = palette.muted;
      const subLines = wrapTextLines(ctx, beat.subline, boxW - 72 * vScale, 2);
      subLines.forEach((ln, i) => ctx.fillText(ln, x + 36 * vScale, y + boxH - 72 * vScale + i * 26 * vScale));
      return;
    }

    // hero_3d_title, brand_logo_outro, or fallback photo_story_card without image
    const showLogo = Boolean(
      logoImg &&
        ((beat.archetype === 'brand_logo_outro' && beat.showUserLogo !== false) ||
          (beat.archetype === 'hero_3d_title' && beat.showUserLogo))
    );
    let cursorY = centerY - (showLogo ? 185 : 105) * vScale;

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
    } else {
      const h = this.drawPillBadge(ctx, beat.kicker, cx, cursorY, project, vScale);
      cursorY += h + 22 * vScale;
    }

    const headSize = Math.round((isVert ? 54 : 68) * vScale);
    ctx.font = `800 ${headSize}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, beat.headline, contentW * 0.92, 3);
    headLines.forEach((ln, i) => ctx.fillText(ln, cx, cursorY + i * (headSize * 1.1)));
    cursorY += headLines.length * (headSize * 1.1) + 22 * vScale;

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
    const words = (beat.narration || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;

    const style = project.captionStyle || 'karaoke-pill';
    if (style === 'minimal-subtitle') {
      const text = words.join(' ');
      const fontSize = Math.round((isVert ? 20 : 21) * vScale);
      ctx.font = `600 ${fontSize}px "Inter", system-ui, sans-serif`;
      const maxBoxW = W * 0.84;
      const lines = wrapTextLines(ctx, text, maxBoxW - 36 * vScale, 2);
      const boxH = lines.length * (fontSize * 1.35) + 18 * vScale;
      const boxW = Math.min(maxBoxW, Math.max(220 * vScale, ...lines.map((l) => ctx.measureText(l).width + 44 * vScale)));
      const bx = (W - boxW) / 2;
      const by = H - (isVert ? H * 0.062 : H * 0.04) - boxH;
      this.drawFrostedCard(ctx, bx, by, boxW, boxH, 12 * vScale, 'rgba(255,255,255,0.1)', 'rgba(6,10,18,0.72)');
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((ln, li) => ctx.fillText(ln, W / 2, by + 12 * vScale + (li + 0.5) * (fontSize * 1.35)));
      return;
    }

    const fontSize = Math.round((isVert ? (style === 'bold-reels' ? 24 : 21) : style === 'bold-reels' ? 25 : 22) * vScale);
    ctx.font = `${style === 'bold-reels' ? 900 : 700} ${fontSize}px "Inter", system-ui, sans-serif`;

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
    const pillY = H - (isVert ? H * 0.062 : H * 0.04) - pillH;

    this.drawFrostedCard(ctx, pillX, pillY, pillW, pillH, 16 * vScale, 'rgba(255,255,255,0.16)', 'rgba(7,10,18,0.88)');

    const activeIdx = Math.min(words.length - 1, Math.floor(beatProg * words.length));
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

        if (isActive) {
          ctx.save();
          roundRectPath(ctx, cursorX, cy - fontSize * 0.62, ww, fontSize * 1.24, 6 * vScale);
          ctx.fillStyle = project.palette.accent;
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = '#0b0f17';
        } else {
          ctx.fillStyle = isDone ? '#f8fafc' : 'rgba(226, 232, 240, 0.62)';
        }

        ctx.fillText(w, cursorX + ww / 2, cy);
        cursorX += ww + 4 * vScale;
        globalIdx += 1;
      });
    });
  }
}
