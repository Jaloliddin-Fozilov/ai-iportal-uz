import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { loadStore, getProviderKeys } from '../storage/dataStore';
import { CircuitBreaker } from '../core/circuitBreaker';
import { LoadBalancer } from '../core/balancer';
import { WorkerNode } from '../core/types';
import {
  synthesizeVideoPrompt,
  parseVideoPromptDirectives,
  type VideoMode,
} from './videoPromptSynthesizer';
import { generateCodedMotionVideo } from './codedVideoService';
import { generateHyperFramesVideo } from './hyperframesVideoEngine';
import { analyzeVideoIntentWithAI } from './videoIntentArchitect';

export type VideoAspectRatio = '16:9' | '9:16' | '1:1';
export type { VideoMode };

export interface VideoGenerationParams {
  prompt: string;
  imageUrl?: string;
  imageDataUrl?: string;
  aspectRatio?: VideoAspectRatio;
  duration?: number;
  withAudio?: boolean;
  width?: number;
  height?: number;
  mode?: VideoMode;
  messages?: any[];
}

export interface VideoJob {
  id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  stage: string;
  originalPrompt: string;
  enhancedPrompt?: string;
  aspectRatio: VideoAspectRatio;
  mode?: Exclude<VideoMode, 'auto'>;
  duration: number;
  width?: number;
  height?: number;
  isImageToVideo: boolean;
  engine?: string;
  hasAudio?: boolean;
  videoUrl?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

const VIDEO_DIR = path.join(process.cwd(), 'data', 'videos');
const JOBS_FILE = path.join(VIDEO_DIR, 'jobs.json');
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const globalForVideo = globalThis as unknown as {
  __iportalVideoJobs?: Map<string, VideoJob>;
  __iportalProxyIdx?: number;
};
const jobsMap: Map<string, VideoJob> = globalForVideo.__iportalVideoJobs || new Map<string, VideoJob>();
globalForVideo.__iportalVideoJobs = jobsMap;

function ensureVideoDir() {
  if (!fs.existsSync(VIDEO_DIR)) {
    fs.mkdirSync(VIDEO_DIR, { recursive: true });
  }
}

function saveJobsToDisk() {
  try {
    ensureVideoDir();
    const list = Array.from(jobsMap.values()).slice(-100);
    fs.writeFileSync(JOBS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[VideoService] Failed to persist jobs:', e);
  }
}

function loadJobsFromDisk() {
  try {
    if (fs.existsSync(JOBS_FILE)) {
      const raw = fs.readFileSync(JOBS_FILE, 'utf-8');
      const parsed: VideoJob[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const j of parsed) {
          if (!jobsMap.has(j.id)) jobsMap.set(j.id, j);
        }
      }
    }
  } catch {
    // ignore corrupt cache
  }
}

function cleanupOldVideos() {
  try {
    ensureVideoDir();
    const now = Date.now();
    for (const file of fs.readdirSync(VIDEO_DIR)) {
      if (file === 'jobs.json') continue;
      const fullPath = path.join(VIDEO_DIR, file);
      const stat = fs.statSync(fullPath);
      if (now - stat.mtimeMs > SEVEN_DAYS_MS) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch {
    // non-fatal
  }
}

function getDimensions(aspectRatio: VideoAspectRatio = '16:9'): { width: number; height: number } {
  switch (aspectRatio) {
    case '9:16':
      return { width: 512, height: 768 };
    case '1:1':
      return { width: 640, height: 640 };
    case '16:9':
    default:
      return { width: 768, height: 512 };
  }
}

const hfTokenCooldownUntil = new Map<string, number>();

function isHfQuotaError(msg?: string): boolean {
  if (!msg) return false;
  return /quota|exceeded|rate\s*limit|too\s*many|\b429\b|zerogpu/i.test(msg);
}

function markHfTokenCooldown(token?: string, minutes = 60): void {
  if (!token) return;
  hfTokenCooldownUntil.set(token, Date.now() + minutes * 60 * 1000);
}

function getHfTokens(): string[] {
  const fromEnv = (process.env.HF_TOKENS || process.env.HF_TOKEN || '')
    .split(',')
    .map((t) => t.trim().replace(/['"]/g, ''))
    .filter(Boolean);
  const fromStore = getProviderKeys('huggingface').map((k) => k.key).filter(Boolean);
  const all = Array.from(new Set([...fromEnv, ...fromStore]));
  const now = Date.now();
  const ready = all.filter((t) => (hfTokenCooldownUntil.get(t) || 0) <= now);
  const cooled = all.filter((t) => (hfTokenCooldownUntil.get(t) || 0) > now);
  return [...ready, ...cooled];
}

/**
 * Fetches via direct connection or online edge nodes when needed.
 */
async function httpRequest(params: {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: any;
  timeoutMs?: number;
  hfToken?: string;
  preferredNode?: WorkerNode | null;
}): Promise<{ ok: boolean; status: number; text: string; nodeUsed?: WorkerNode | null }> {
  const { url, method = 'GET', headers = {}, body, timeoutMs = 100000, hfToken, preferredNode } = params;
  const authHeaders = { ...headers };
  if (hfToken && !authHeaders['Authorization']) {
    authHeaders['Authorization'] = `Bearer ${hfToken}`;
  }

  // Prefer direct fetch when authenticated with an HF token (fastest, no proxy hop)
  if (hfToken) {
    const res = await fetch(url, {
      method,
      headers: authHeaders,
      body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text, nodeUsed: null };
  }

  // Otherwise try healthy edge node then direct fallback
  const store = loadStore();
  const proxySecret = process.env.PROXY_SECRET || 'iportal-proxy-secret-token';
  const onlineNodes = store.workerNodes.filter(
    (n) => CircuitBreaker.isNodeAvailable(n) && n.status !== 'offline' && !n.url.includes('onrender.com')
  );

  const attempts: (WorkerNode | null)[] = [];
  if (preferredNode && onlineNodes.some((n) => n.id === preferredNode.id)) {
    attempts.push(preferredNode);
  }
  if (onlineNodes.length > 0) {
    const idx = (globalForVideo.__iportalProxyIdx || 0) % onlineNodes.length;
    globalForVideo.__iportalProxyIdx = idx + 1;
    for (const n of [...onlineNodes.slice(idx), ...onlineNodes.slice(0, idx)]) {
      if (!attempts.some((a) => a?.id === n.id)) attempts.push(n);
    }
  }
  attempts.push(null);

  let lastErr = '';
  for (const node of attempts) {
    try {
      if (node) {
        const res = await fetch(node.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Proxy-Secret': node.secret || proxySecret,
          },
          body: JSON.stringify({ url, method, headers: authHeaders, body }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        const text = await res.text();
        if (res.ok) {
          CircuitBreaker.recordNodeSuccess(node, 150);
          return { ok: true, status: res.status, text, nodeUsed: node };
        }
        lastErr = `Proxy ${node.name} HTTP ${res.status}: ${text.slice(0, 200)}`;
        if (res.status >= 500) CircuitBreaker.recordNodeFailure(node, lastErr);
      } else {
        const res = await fetch(url, {
          method,
          headers: authHeaders,
          body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
        const text = await res.text();
        return { ok: res.ok, status: res.status, text, nodeUsed: null };
      }
    } catch (e: any) {
      lastErr = e?.message || 'Fetch error';
      if (node) CircuitBreaker.recordNodeFailure(node, lastErr);
    }
  }

  return { ok: false, status: 502, text: lastErr || 'Network request failed', nodeUsed: null };
}

function parseGradioSseResult(sseText: string): { fileUrl?: string; error?: string } {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';

  for (const line of lines) {
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === 'null') continue;

      if (currentEvent === 'error') {
        try {
          const parsedErr = JSON.parse(dataStr);
          return { error: typeof parsedErr === 'string' ? parsedErr : parsedErr?.message || parsedErr?.error || dataStr };
        } catch {
          return { error: dataStr };
        }
      }

      if (currentEvent === 'complete') {
        try {
          const parsed = JSON.parse(dataStr);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const first = parsed[0];
            if (typeof first === 'string' && first.startsWith('http')) return { fileUrl: first };
            if (first?.url) return { fileUrl: first.url };
            if (first?.video?.url) return { fileUrl: first.video.url };
          }
        } catch {
          // continue scanning
        }
      }
    }
  }

  return { error: 'Video serverlari hozir band yoki navbat to‘lgan' };
}

function preparePublicImageReference(imageUrl?: string, imageDataUrl?: string): { publicUrl: string | null; tempFilename: string | null } {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://ai.iportal.uz';

  if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
    ensureVideoDir();
    const match = imageDataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
    if (match) {
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const tempId = `ref-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      const filePath = path.join(VIDEO_DIR, tempId);
      fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
      return {
        publicUrl: `${baseUrl}/api/v1/videos/file/${tempId}`,
        tempFilename: tempId,
      };
    }
  }

  if (imageUrl) {
    if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
      return { publicUrl: imageUrl, tempFilename: null };
    }
    if (imageUrl.startsWith('/')) {
      return { publicUrl: `${baseUrl}${imageUrl}`, tempFilename: null };
    }
  }

  return { publicUrl: null, tempFilename: null };
}

async function callGradioVideoSpace(
  spaceOrigin: string,
  fnName: string,
  dataPayload: any[],
  hfToken?: string,
  timeoutMs = 110000
): Promise<string> {
  const callUrl = `${spaceOrigin}/gradio_api/call/${fnName}`;
  const submitRes = await httpRequest({
    url: callUrl,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { data: dataPayload },
    hfToken,
    timeoutMs: 25000,
  });

  if (!submitRes.ok) {
    throw new Error(`Space submit (${submitRes.status}): ${submitRes.text.slice(0, 160)}`);
  }

  let eventId = '';
  try {
    eventId = JSON.parse(submitRes.text).event_id || '';
  } catch {
    throw new Error(`Invalid Gradio response: ${submitRes.text.slice(0, 160)}`);
  }
  if (!eventId) {
    throw new Error('No event_id returned from Gradio Space');
  }

  const streamRes = await httpRequest({
    url: `${callUrl}/${eventId}`,
    method: 'GET',
    headers: { Accept: 'text/event-stream' },
    hfToken,
    timeoutMs,
    preferredNode: submitRes.nodeUsed,
  });

  if (!streamRes.ok) {
    throw new Error(`Space stream (${streamRes.status}): ${streamRes.text.slice(0, 160)}`);
  }

  const parsed = parseGradioSseResult(streamRes.text);
  if (parsed.fileUrl) return parsed.fileUrl;
  throw new Error(parsed.error || 'Video output empty');
}

/**
 * Provider 1 (Optional): fal.ai Queue API (if FAL_KEY is configured — Wan 2.5 / LTX-Video)
 */
async function generateWithFalAi(prompt: string, aspectRatio: VideoAspectRatio, refImageUrl: string | null): Promise<{ url: string; engine: string; hasAudio: boolean } | null> {
  const falKey = (LoadBalancer.selectKey('fal')?.key || process.env.FAL_KEY || '').trim();
  if (!falKey) return null;

  const modelEndpoint = refImageUrl
    ? 'https://queue.fal.run/fal-ai/wan/v2.2-a14b/image-to-video'
    : 'https://queue.fal.run/fal-ai/wan/v2.2-a14b/text-to-video';

  const body: Record<string, any> = {
    prompt,
    aspect_ratio: aspectRatio,
  };
  if (refImageUrl) body.image_url = refImageUrl;

  const submitRes = await fetch(modelEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });

  if (!submitRes.ok) {
    throw new Error(`fal.ai submit HTTP ${submitRes.status}`);
  }
  const { status_url, response_url } = await submitRes.json();
  if (!status_url || !response_url) {
    throw new Error('fal.ai missing status/response URL');
  }

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const stRes = await fetch(status_url, {
      headers: { Authorization: `Key ${falKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!stRes.ok) continue;
    const stData = await stRes.json();
    if (stData.status === 'COMPLETED') {
      const outRes = await fetch(response_url, {
        headers: { Authorization: `Key ${falKey}` },
        signal: AbortSignal.timeout(15000),
      });
      const outData = await outRes.json();
      const videoUrl = outData?.video?.url || outData?.url;
      if (videoUrl) {
        return { url: videoUrl, engine: 'Wan 2.2 Pro (fal.ai)', hasAudio: false };
      }
      throw new Error('fal.ai completed without video URL');
    }
    if (stData.status === 'FAILED') {
      throw new Error(stData.error || 'fal.ai job failed');
    }
  }
  throw new Error('fal.ai timed out');
}

/**
 * Provider 2 (Optional): SiliconFlow Video API (if SILICONFLOW_API_KEY is configured — Wan 2.2)
 */
async function generateWithSiliconFlow(prompt: string, aspectRatio: VideoAspectRatio, refImageUrl: string | null): Promise<{ url: string; engine: string; hasAudio: boolean } | null> {
  const sfKey = (LoadBalancer.selectKey('siliconflow')?.key || process.env.SILICONFLOW_API_KEY || '').trim();
  if (!sfKey) return null;

  const payload: Record<string, any> = {
    model: 'MiniMaxAI/MiniMax-H3',
    prompt,
  };
  if (refImageUrl) payload.image = refImageUrl;

  const subRes = await fetch('https://api.siliconflow.com/v1/video/submit', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sfKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  if (!subRes.ok) {
    throw new Error(`SiliconFlow submit HTTP ${subRes.status}`);
  }
  const { requestId } = await subRes.json();
  if (!requestId) throw new Error('SiliconFlow missing requestId');

  for (let i = 0; i < 45; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const stRes = await fetch('https://api.siliconflow.com/v1/video/status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sfKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requestId }),
      signal: AbortSignal.timeout(10000),
    });
    if (!stRes.ok) {
      throw new Error(`SiliconFlow status HTTP ${stRes.status}`);
    }
    const stData = await stRes.json();
    if (stData.status === 'Succeed') {
      const videoUrl = stData?.results?.videos?.[0]?.url;
      if (videoUrl) {
        return { url: videoUrl, engine: 'MiniMax-H3 (SiliconFlow)', hasAudio: false };
      }
    }
    if (stData.status === 'Failed') {
      throw new Error(stData.reason || 'SiliconFlow job failed');
    }
  }
  throw new Error('SiliconFlow timed out');
}

/**
 * Provider 3 (Optional): Pollinations Video API (if POLLINATIONS_API_KEY is configured)
 */
async function generateWithPollinations(prompt: string, aspectRatio: VideoAspectRatio): Promise<{ url: string; engine: string; hasAudio: boolean } | null> {
  const polKey = (LoadBalancer.selectKey('pollinations')?.key || process.env.POLLINATIONS_API_KEY || '').trim();
  if (!polKey) return null;

  const url = `https://gen.pollinations.ai/video/${encodeURIComponent(prompt)}?model=seedance&aspectRatio=${encodeURIComponent(aspectRatio)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${polKey}` },
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    throw new Error(`Pollinations Video HTTP ${res.status}`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('video')) {
    throw new Error('Pollinations did not return video binary');
  }
  return { url, engine: 'Seedance (Pollinations)', hasAudio: false };
}

async function cacheGeneratedVideo(remoteUrl: string, jobId: string, headers: Record<string, string> = {}): Promise<{ localUrl: string; localPath: string }> {
  ensureVideoDir();
  const filename = `${jobId}.mp4`;
  const targetPath = path.join(VIDEO_DIR, filename);

  const res = await fetch(remoteUrl, {
    headers: { 'User-Agent': 'iportal-video-engine/1.0', ...headers },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    throw new Error(`Failed to download generated MP4 (HTTP ${res.status})`);
  }

  const arrBuf = await res.arrayBuffer();
  fs.writeFileSync(targetPath, Buffer.from(arrBuf));
  cleanupOldVideos();

  return { localUrl: `/api/v1/videos/file/${filename}`, localPath: targetPath };
}

/**
 * Extracts the last frame of an MP4 video so a seamless continuation clip can be generated.
 */
function extractLastFrame(videoPath: string, outImageName: string): string | null {
  try {
    ensureVideoDir();
    const outPath = path.join(VIDEO_DIR, outImageName);
    execFileSync('ffmpeg', [
      '-y',
      '-sseof', '-0.12',
      '-i', videoPath,
      '-frames:v', '1',
      '-q:v', '2',
      outPath,
    ], { stdio: 'ignore' });
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
      return outPath;
    }
  } catch (e) {
    console.warn('[VideoService] Failed to extract last frame for extend:', e);
  }
  return null;
}

/**
 * Seamlessly stitches two MP4 clips (with or without audio) into a single continuous MP4.
 */
function concatVideos(clip1Path: string, clip2Path: string, outputPath: string): boolean {
  const listFile = `${outputPath}.txt`;
  try {
    fs.writeFileSync(listFile, `file '${clip1Path}'\nfile '${clip2Path}'\n`, 'utf-8');
    execFileSync('ffmpeg', [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', listFile,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      outputPath,
    ], { stdio: 'ignore' });
    return fs.existsSync(outputPath) && fs.statSync(outputPath).size > 5000;
  } catch (e) {
    console.warn('[VideoService] FFmpeg concat failed:', e);
    return false;
  } finally {
    if (fs.existsSync(listFile)) {
      try { fs.unlinkSync(listFile); } catch {}
    }
  }
}

/**
 * Post-processes MP4: enforces target pixel dimensions (e.g. 1280x720 / 1080x1920)
 * and strips audio track cleanly if the prompt requested mute/ovozsiz.
 */
function postProcessVideo(
  inputPath: string,
  targetWidth?: number,
  targetHeight?: number,
  stripAudio = false
): boolean {
  const needsScale = Boolean(targetWidth && targetHeight);
  if (!needsScale && !stripAudio) return true;

  const tempOut = `${inputPath}.proc.mp4`;
  try {
    const args: string[] = ['-y', '-i', inputPath];

    if (needsScale && targetWidth && targetHeight) {
      const evenW = targetWidth % 2 === 0 ? targetWidth : targetWidth - 1;
      const evenH = targetHeight % 2 === 0 ? targetHeight : targetHeight - 1;
      args.push(
        '-vf',
        `scale=${evenW}:${evenH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${evenW}:${evenH}`,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '20'
      );
    } else {
      args.push('-c:v', 'copy');
    }

    if (stripAudio) {
      args.push('-an');
    } else {
      args.push('-c:a', 'copy');
    }

    args.push('-movflags', '+faststart', tempOut);
    execFileSync('ffmpeg', args, { stdio: 'ignore' });

    if (fs.existsSync(tempOut) && fs.statSync(tempOut).size > 3000) {
      fs.renameSync(tempOut, inputPath);
      return true;
    }
  } catch (e) {
    console.warn('[VideoService] Post-processing failed, keeping original clip:', e);
    if (fs.existsSync(tempOut)) {
      try { fs.unlinkSync(tempOut); } catch {}
    }
  }
  return false;
}

async function executeVideoJob(job: VideoJob, params: VideoGenerationParams): Promise<VideoJob> {
  let tempRefFilename: string | null = null;
  try {
    job.status = 'processing';
    job.progress = 15;
    job.stage = 'AI prompt mazmuni, shablon turi va ssenariy yo‘nalishini aniqlamoqda...';
    job.updatedAt = Date.now();
    saveJobsToDisk();

    const isI2VInput = Boolean(params.imageUrl || params.imageDataUrl);
    const intent = await analyzeVideoIntentWithAI({
      prompt: params.prompt,
      requestedAspectRatio: job.aspectRatio,
      requestedDuration: params.duration,
      requestedWithAudio: params.withAudio,
      requestedMode: params.mode || 'auto',
      hasUserImage: isI2VInput,
      messages: params.messages,
    });
    const directives = intent.directives;
    const resolvedAspect = intent.aspectRatio || job.aspectRatio;
    const resolvedMode: Exclude<VideoMode, 'auto'> =
      params.mode === 'hyperframes' || params.mode === 'motion-code' || params.mode === 'ai-cinema'
        ? params.mode
        : intent.engineRecommendation;

    const defaultDurForMode =
      resolvedMode === 'motion-code' || resolvedMode === 'hyperframes'
        ? (directives.factCount ? Math.min(90, Math.round(directives.factCount * 5.5 + 8)) : intent.durationSec || 16.0)
        : 5.0;
    const resolvedDuration = directives.duration ?? params.duration ?? defaultDurForMode;
    const resolvedWithAudio = directives.withAudio !== undefined
      ? directives.withAudio
      : (params.withAudio !== undefined ? params.withAudio : intent.withAudio);
    const targetWidth = directives.targetWidth || params.width;
    const targetHeight = directives.targetHeight || params.height;

    job.mode = resolvedMode;
    job.aspectRatio = resolvedAspect;
    job.duration = resolvedDuration;

    // ──────────────────────────────────────────────────────────────
    // PATH A1: HyperFrames Pro HTML5 + GSAP + Three.js Studio Engine
    // (with instant fail-safe fallback to Coded Motion Graphics Studio)
    // ──────────────────────────────────────────────────────────────
    if (resolvedMode === 'hyperframes') {
      ensureVideoDir();
      const hfDefaultW = resolvedAspect === '9:16' ? 720 : resolvedAspect === '1:1' ? 720 : 1280;
      const hfDefaultH = resolvedAspect === '9:16' ? 1280 : resolvedAspect === '1:1' ? 720 : 720;
      const hfW = targetWidth || hfDefaultW;
      const hfH = targetHeight || hfDefaultH;
      const hfDur = Math.min(Math.max(resolvedDuration || 16, 8), 35);

      job.width = hfW;
      job.height = hfH;
      job.duration = hfDur;
      job.enhancedPrompt = directives.cleanedPrompt;
      job.stage = `HyperFrames Pro (${hfDur}s, ${hfW}×${hfH}) ishga tushmoqda...`;
      job.progress = 18;
      job.updatedAt = Date.now();
      saveJobsToDisk();

      try {
        const hfRes = await generateHyperFramesVideo({
          jobId: job.id,
          prompt: params.prompt.trim(),
          aspectRatio: resolvedAspect,
          duration: hfDur,
          width: hfW,
          height: hfH,
          withAudio: resolvedWithAudio,
          imageUrl: params.imageUrl,
          imageDataUrl: params.imageDataUrl,
          intent,
          videoDir: VIDEO_DIR,
          onProgress: (prog, stg) => {
            job.progress = prog;
            job.stage = stg;
            job.updatedAt = Date.now();
            saveJobsToDisk();
          },
        });

        job.status = 'completed';
        job.progress = 100;
        job.stage = 'Tayyor!';
        job.engine = hfRes.engine;
        job.hasAudio = hfRes.hasAudio;
        job.duration = hfRes.duration;
        job.width = hfRes.width;
        job.height = hfRes.height;
        job.videoUrl = `/api/v1/videos/file/${job.id}.mp4`;
        job.updatedAt = Date.now();
        saveJobsToDisk();
        return job;
      } catch (hfErr: any) {
        console.warn('[VideoService] HyperFrames fallback to Iportal Animation Studio:', hfErr?.message);
        job.mode = 'motion-code';
        job.stage = 'Iportal Animation zaxira studiyasiga o‘tilmoqda...';
        job.progress = 20;
        job.updatedAt = Date.now();
        saveJobsToDisk();
      }
    }

    // ──────────────────────────────────────────────────────────────
    // PATH A2: Unlimited CPU Code-to-Video Motion Graphics Engine
    // ──────────────────────────────────────────────────────────────
    if (resolvedMode === 'motion-code' || job.mode === 'motion-code') {
      ensureVideoDir();
      const codedDefaultW = resolvedAspect === '9:16' ? 720 : resolvedAspect === '1:1' ? 720 : 1280;
      const codedDefaultH = resolvedAspect === '9:16' ? 1280 : resolvedAspect === '1:1' ? 720 : 720;
      const codedW = targetWidth || codedDefaultW;
      const codedH = targetHeight || codedDefaultH;
      const codedDur = Math.min(Math.max(resolvedDuration || 16, 4), 120);

      job.width = codedW;
      job.height = codedH;
      job.duration = codedDur;
      job.enhancedPrompt = directives.cleanedPrompt;
      job.stage = `Iportal Animation (${codedDur}s, ${codedW}×${codedH}) ishga tushmoqda...`;
      job.progress = 18;
      job.updatedAt = Date.now();
      saveJobsToDisk();

      const codedRes = await generateCodedMotionVideo({
        jobId: job.id,
        prompt: params.prompt.trim(),
        aspectRatio: resolvedAspect,
        duration: codedDur,
        width: codedW,
        height: codedH,
        withAudio: resolvedWithAudio,
        targetLanguage: directives.targetLanguage,
        factCount: directives.factCount,
        wantsEmoji: directives.wantsEmoji ?? intent.useEmojis,
        wants3D: directives.wants3D,
        wantsSimple: directives.wantsSimple ?? intent.minimalStyle,
        imageUrl: params.imageUrl,
        imageDataUrl: params.imageDataUrl,
        intent,
        videoDir: VIDEO_DIR,
        onProgress: (prog, stg) => {
          job.progress = prog;
          job.stage = stg;
          job.updatedAt = Date.now();
          saveJobsToDisk();
        },
      });

      job.status = 'completed';
      job.progress = 100;
      job.stage = 'Tayyor!';
      job.engine = codedRes.engine;
      job.hasAudio = codedRes.hasAudio;
      job.duration = codedRes.duration;
      job.width = codedRes.width;
      job.height = codedRes.height;
      job.videoUrl = `/api/v1/videos/file/${job.id}.mp4`;
      job.updatedAt = Date.now();
      saveJobsToDisk();
      return job;
    }

    const { publicUrl: refImageUrl, tempFilename } = preparePublicImageReference(
      params.imageUrl,
      params.imageDataUrl
    );
    tempRefFilename = tempFilename;
    const isI2V = Boolean(refImageUrl);
    job.isImageToVideo = isI2V;

    const enhancedPrompt = await synthesizeVideoPrompt(
      directives.cleanedPrompt,
      params.messages || [],
      isI2V,
      resolvedWithAudio
    );
    job.enhancedPrompt = enhancedPrompt;
    job.progress = 30;
    job.stage = `Iportal Cinema (${Math.min(Math.max(resolvedDuration || 5.0, 2.0), 10.0)}s, ${resolvedAspect}${resolvedWithAudio ? ', Audio+HD' : ', Ovozsiz'}) tayyorlanmoqda...`;
    job.updatedAt = Date.now();
    saveJobsToDisk();

    const { width, height } = getDimensions(resolvedAspect);
    const requestedDuration = Math.min(Math.max(resolvedDuration || 5.0, 2.0), 10.0);
    const singleShotLtx25Duration = Math.min(requestedDuration, 5.0);
    job.width = targetWidth || width;
    job.height = targetHeight || height;
    const imageFileObj = refImageUrl
      ? { path: refImageUrl, url: refImageUrl, meta: { _type: 'gradio.FileData' } }
      : null;

    let remoteVideoUrl: string | null = null;
    let downloadHeaders: Record<string, string> = {};
    let usedEngine = '';
    let hasAudio = false;
    let activeHfToken: string | undefined = undefined;
    const errors: string[] = [];

    // Tier 1: fal.ai (if FAL_KEY configured)
    try {
      const falOut = await generateWithFalAi(enhancedPrompt, job.aspectRatio, refImageUrl);
      if (falOut) {
        remoteVideoUrl = falOut.url;
        usedEngine = falOut.engine;
        hasAudio = falOut.hasAudio;
      }
    } catch (e: any) {
      errors.push(e?.message);
    }

    // Tier 2 (Primary Free Authenticated): HuggingFace Spaces (LTX-2.5 Audio+Video & LTX-Video-Distilled)
    if (!remoteVideoUrl) {
      const hfTokens = getHfTokens();
      const tokenCandidates: (string | undefined)[] = hfTokens.length > 0 ? hfTokens : [undefined];
      const preferLongDistilled = requestedDuration > 5.5 && requestedDuration <= 8.5 && !resolvedWithAudio;

      for (const hfToken of tokenCandidates) {
        if (remoteVideoUrl) break;

        // If user specifically picked 8s mode, try LTX-Distilled 8.0s single-pass first
        if (preferLongDistilled) {
          try {
            job.stage = `Iportal Cinema (${requestedDuration}s) video yaratmoqda...`;
            job.progress = 50;
            job.updatedAt = Date.now();

            const fnName = isI2V ? 'image_to_video' : 'text_to_video';
            const distWidth = job.aspectRatio === '9:16' ? 512 : job.aspectRatio === '1:1' ? 576 : 768;
            const distHeight = job.aspectRatio === '9:16' ? 768 : job.aspectRatio === '1:1' ? 576 : 512;

            remoteVideoUrl = await callGradioVideoSpace(
              'https://lightricks-ltx-video-distilled.hf.space',
              fnName,
              [
                enhancedPrompt,
                'worst quality, inconsistent motion, blurry, jittery, distorted, watermark',
                imageFileObj,
                null,
                distHeight,
                distWidth,
                isI2V ? 'image-to-video' : 'text-to-video',
                Math.min(requestedDuration, 8.0),
                9,
                42,
                true,
                1,
                true,
              ],
              hfToken,
              110000
            );
            usedEngine = 'Iportal Cinema Extended';
            hasAudio = false;
            activeHfToken = hfToken;
            if (hfToken) downloadHeaders['Authorization'] = `Bearer ${hfToken}`;
            break;
          } catch (eLong: any) {
            console.warn('[VideoService] LTX-Distilled 8s attempt failed, falling back to LTX-2.5:', eLong?.message);
            errors.push(`LTX-Extended: ${eLong?.message}`);
            if (hfToken && isHfQuotaError(eLong?.message)) {
              markHfTokenCooldown(hfToken);
              continue;
            }
          }
        }

        // 2a. Lightricks LTX-2.5 (5.0s HD + Synchronized AAC Audio)
        try {
          job.stage = requestedDuration > 8.5
            ? '1-qism (5s Audio+Video) yaratilmoqda...'
            : 'Iportal Cinema Audio+Video yaratmoqda (5s HD)...';
          job.progress = 45;
          job.updatedAt = Date.now();

          remoteVideoUrl = await callGradioVideoSpace(
            'https://lightricks-ltx-2-5.hf.space',
            'run',
            [enhancedPrompt, imageFileObj, height, width, singleShotLtx25Duration, 42, 'conv', false, true, true],
            hfToken,
            105000
          );
          usedEngine = 'Iportal Cinema (Audio + HD)';
          hasAudio = true;
          activeHfToken = hfToken;
          if (hfToken) downloadHeaders['Authorization'] = `Bearer ${hfToken}`;
          break;
        } catch (e: any) {
          console.warn('[VideoService] LTX-2.5 attempt failed:', e?.message);
          errors.push(`LTX-2.5: ${e?.message}`);
          if (hfToken && isHfQuotaError(e?.message)) {
            markHfTokenCooldown(hfToken);
            continue;
          }
        }

        // 2b. Lightricks LTX-Video-Distilled (~9s ultra-fast fallback)
        try {
          job.stage = 'Iportal Cinema zaxira serveriga o‘tilmoqda...';
          job.progress = 70;
          job.updatedAt = Date.now();

          const fnName = isI2V ? 'image_to_video' : 'text_to_video';
          const distWidth = job.aspectRatio === '9:16' ? 512 : job.aspectRatio === '1:1' ? 576 : 768;
          const distHeight = job.aspectRatio === '9:16' ? 768 : job.aspectRatio === '1:1' ? 576 : 512;

          remoteVideoUrl = await callGradioVideoSpace(
            'https://lightricks-ltx-video-distilled.hf.space',
            fnName,
            [
              enhancedPrompt,
              'worst quality, inconsistent motion, blurry, jittery, distorted, watermark',
              imageFileObj,
              null,
              distHeight,
              distWidth,
              isI2V ? 'image-to-video' : 'text-to-video',
              Math.min(requestedDuration, 6.0),
              9,
              42,
              true,
              1,
              true,
            ],
            hfToken,
            90000
          );
          usedEngine = 'Iportal Cinema Turbo';
          hasAudio = false;
          activeHfToken = hfToken;
          if (hfToken) downloadHeaders['Authorization'] = `Bearer ${hfToken}`;
          break;
        } catch (e2: any) {
          console.warn('[VideoService] LTX-Distilled fallback failed:', e2?.message);
          errors.push(`LTX-Turbo: ${e2?.message}`);
          if (hfToken && isHfQuotaError(e2?.message)) {
            markHfTokenCooldown(hfToken);
          }
        }
      }
    }

    // Tier 3: SiliconFlow / Pollinations Video Fallback
    if (!remoteVideoUrl) {
      try {
        const sfOut = await generateWithSiliconFlow(enhancedPrompt, job.aspectRatio, refImageUrl);
        if (sfOut) {
          remoteVideoUrl = sfOut.url;
          usedEngine = sfOut.engine;
          hasAudio = sfOut.hasAudio;
        }
      } catch (e: any) {
        errors.push(e?.message);
      }
    }

    if (!remoteVideoUrl && !isI2V) {
      try {
        const polOut = await generateWithPollinations(enhancedPrompt, job.aspectRatio);
        if (polOut) {
          remoteVideoUrl = polOut.url;
          usedEngine = polOut.engine;
          hasAudio = polOut.hasAudio;
          if (process.env.POLLINATIONS_API_KEY) {
            downloadHeaders['Authorization'] = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
          }
        }
      } catch (e: any) {
        errors.push(e?.message);
      }
    }

    if (!remoteVideoUrl) {
      const joined = errors.join(' | ');
      console.error('[VideoService] Cinema cluster exhausted/failed:', joined);
      const isQuotaWall = /zerogpu|quota|exceeded|limit|band|navbat|429/i.test(joined);
      throw new Error(
        isQuotaWall
          ? 'Iportal Cinema serverlarida hozir yuklama juda yuqori (vaqtinchalik navbat to‘lgan). Iltimos, birozdan keyin qayta urining yoki Iportal Animation rejimidan foydalaning.'
          : 'Iportal Cinema video serverlari vaqtinchalik band. Iltimos, birozdan keyin qayta urining.'
      );
    }

    job.stage = 'Video MP4 fayli yuklanmoqda...';
    job.progress = 80;
    job.updatedAt = Date.now();

    const clip1 = await cacheGeneratedVideo(remoteVideoUrl, job.id, downloadHeaders);
    let finalVideoUrl = clip1.localUrl;

    // Seamless Extend mode (> 5.5s when audio is requested or > 8.5s)
    if (requestedDuration > 5.5 && usedEngine.includes('Audio + HD')) {
      const part2Duration = Math.min(5.0, Math.max(2.0, requestedDuration - 5.0));
      const lastFrameName = `extend-${job.id}.jpg`;
      const lastFramePath = extractLastFrame(clip1.localPath, lastFrameName);
      if (lastFramePath) {
        try {
          job.stage = `2-qism (${requestedDuration}s davomiy sahna) yaratilmoqda...`;
          job.progress = 85;
          job.updatedAt = Date.now();
          saveJobsToDisk();

          const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://ai.iportal.uz';
          const lastFramePublicUrl = `${baseUrl}/api/v1/videos/file/${lastFrameName}`;
          const extendTokens: (string | undefined)[] = Array.from(
            new Set([activeHfToken, ...getHfTokens()].filter(Boolean))
          );
          if (extendTokens.length === 0) extendTokens.push(undefined);

          let clip2RemoteUrl: string | null = null;
          let clip2Headers: Record<string, string> = { ...downloadHeaders };
          for (const extToken of extendTokens) {
            try {
              clip2RemoteUrl = await callGradioVideoSpace(
                'https://lightricks-ltx-2-5.hf.space',
                'run',
                [
                  `${enhancedPrompt}, continuing smoothly with continuous natural motion`,
                  { path: lastFramePublicUrl, url: lastFramePublicUrl, meta: { _type: 'gradio.FileData' } },
                  height,
                  width,
                  part2Duration,
                  42,
                  'conv',
                  false,
                  true,
                  true,
                ],
                extToken,
                105000
              );
              clip2Headers = extToken ? { Authorization: `Bearer ${extToken}` } : {};
              break;
            } catch (tokErr: any) {
              if (extToken && isHfQuotaError(tokErr?.message)) {
                markHfTokenCooldown(extToken);
                continue;
              }
              throw tokErr;
            }
          }

          if (!clip2RemoteUrl) {
            throw new Error('2-qism uchun GPU kvotasi topilmadi.');
          }

          const clip2 = await cacheGeneratedVideo(clip2RemoteUrl, `${job.id}-p2`, clip2Headers);
          const mergedPath = path.join(VIDEO_DIR, `${job.id}-full.mp4`);
          if (concatVideos(clip1.localPath, clip2.localPath, mergedPath)) {
            fs.renameSync(mergedPath, clip1.localPath);
            try { fs.unlinkSync(clip2.localPath); } catch {}
            job.duration = Number((5.0 + part2Duration).toFixed(1));
            usedEngine = `Iportal Cinema (${job.duration}s Audio + HD)`;
          }
        } catch (extErr: any) {
          console.warn('[VideoService] Extend skipped, returning 5s clip:', extErr?.message);
          job.duration = 5.0;
        } finally {
          try { fs.unlinkSync(lastFramePath); } catch {}
        }
      }
    }

    // Apply requested exact pixel size (e.g. 1280x720, 1080x1920) & audio on/off
    postProcessVideo(clip1.localPath, targetWidth, targetHeight, !resolvedWithAudio);
    if (!resolvedWithAudio) {
      hasAudio = false;
    }

    job.status = 'completed';
    job.progress = 100;
    job.stage = 'Tayyor!';
    job.engine = usedEngine;
    job.hasAudio = hasAudio;
    job.videoUrl = finalVideoUrl;
    job.updatedAt = Date.now();
    saveJobsToDisk();

    return job;
  } catch (err: any) {
    const rawMsg = err?.message || 'Video generation failed';
    console.error('[VideoService] executeVideoJob failed:', rawMsg);
    const leaksInternal = /hf_|hf_token|fal_key|\.env|zerogpu|gradio|siliconflow|pollinations|fal\.ai|ffmpeg|ltx/i.test(rawMsg);
    job.status = 'failed';
    job.progress = 0;
    job.stage = 'Xatolik yuz berdi';
    job.error = leaksInternal
      ? 'Iportal Cinema serverlarida hozir yuklama yuqori. Iltimos, birozdan keyin qayta urining.'
      : rawMsg;
    job.updatedAt = Date.now();
    saveJobsToDisk();
    return job;
  } finally {
    if (tempRefFilename) {
      const refPath = path.join(VIDEO_DIR, tempRefFilename);
      if (fs.existsSync(refPath)) {
        try {
          fs.unlinkSync(refPath);
        } catch {
          // ignore
        }
      }
    }
  }
}

export function createVideoJob(params: VideoGenerationParams): { job: VideoJob; promise: Promise<VideoJob> } {
  loadJobsFromDisk();
  const id = `vid-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const directives = parseVideoPromptDirectives(params.prompt, params.aspectRatio);
  const initialMode: Exclude<VideoMode, 'auto'> =
    params.mode === 'hyperframes' || params.mode === 'motion-code' || params.mode === 'ai-cinema'
      ? params.mode
      : directives.mode || 'ai-cinema';
  const defaultDur =
    initialMode === 'motion-code' || initialMode === 'hyperframes'
      ? (directives.factCount ? Math.min(90, Math.round(directives.factCount * 5.5 + 8)) : 16.0)
      : 5.0;
  const job: VideoJob = {
    id,
    status: 'queued',
    progress: 5,
    stage: 'Navbatga qo‘shildi...',
    originalPrompt: params.prompt.trim(),
    aspectRatio: directives.aspectRatio || params.aspectRatio || '16:9',
    mode: initialMode,
    duration: directives.duration ?? params.duration ?? defaultDur,
    width: directives.targetWidth || params.width,
    height: directives.targetHeight || params.height,
    isImageToVideo: Boolean(params.imageUrl || params.imageDataUrl),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  jobsMap.set(id, job);
  saveJobsToDisk();

  const promise = executeVideoJob(job, params);
  return { job, promise };
}

export function getVideoJob(jobId: string): VideoJob | null {
  loadJobsFromDisk();
  return jobsMap.get(jobId) || null;
}

export function getCachedVideoFilePath(filename: string): string | null {
  const safeName = path.basename(filename);
  if (!/^[a-zA-Z0-9._-]+$/.test(safeName)) return null;
  const fullPath = path.join(VIDEO_DIR, safeName);
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}
