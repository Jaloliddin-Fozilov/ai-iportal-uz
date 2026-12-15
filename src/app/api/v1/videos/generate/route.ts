import { NextRequest, NextResponse } from 'next/server';
import { createVideoJob, VideoAspectRatio } from '@/lib/ai/videoService';
import { validateApiKey } from '@/lib/storage/dataStore';
import { findUserByApiKey, deductUserBalance, verifySessionToken, findUserById } from '@/lib/storage/userStore';
import { recordRequestStats } from '@/lib/storage/statsStore';
import { SecurityGuard } from '@/lib/core/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Client, X-User-Token',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Powered-By': 'iportal-ai',
};

export async function OPTIONS() {
  return new NextResponse(null, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  try {
    const clientIp =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
      '127.0.0.1';

    const ipCheck = SecurityGuard.checkIpRateLimit(clientIp, 20);
    if (!ipCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Juda ko'p video so'rov yuborildi. Iltimos ${ipCheck.resetInSec} soniyadan so'ng qayta urinib ko'ring.`,
        },
        { status: 429, headers: { ...corsHeaders, 'Retry-After': String(ipCheck.resetInSec) } }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const userSessionToken = req.headers.get('x-user-token') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const rawToken = token || userSessionToken;

    let authenticatedUserId: string | null = null;
    let usedApiKeyId: string | undefined = undefined;
    let isMasterKey = false;

    if (rawToken) {
      if (rawToken === process.env.IPORTAL_MASTER_KEY || rawToken === 'ip-master-secret-key-change-me') {
        isMasterKey = true;
      } else if (rawToken.startsWith('ip-live-') || rawToken.startsWith('ip-')) {
        const { user, keyItem } = findUserByApiKey(rawToken);
        if (user && keyItem) {
          authenticatedUserId = user.id;
          usedApiKeyId = keyItem.id;
          if (user.balance <= 0) {
            return NextResponse.json(
              { success: false, error: 'Balansingiz tugadi ($0.00). Iltimos hisobingizni to\'ldiring.' },
              { status: 402, headers: corsHeaders }
            );
          }
        } else {
          const { valid } = validateApiKey(rawToken);
          if (!valid) {
            return NextResponse.json(
              { success: false, error: 'Noto\'g\'ri API kalit.' },
              { status: 401, headers: corsHeaders }
            );
          }
        }
      } else {
        const verified = verifySessionToken(rawToken);
        if (verified.valid && verified.payload?.userId) {
          const user = findUserById(verified.payload.userId);
          if (user) authenticatedUserId = user.id;
        }
      }
    }

    const body = await req.json().catch(() => ({}));
    const {
      prompt,
      imageUrl,
      imageDataUrl,
      aspectRatio = '16:9',
      duration,
      withAudio,
      width,
      height,
      mode = 'auto',
      messages = [],
      async: isAsync = false,
    } = body;

    if (!prompt && !imageUrl && !imageDataUrl) {
      return NextResponse.json(
        { success: false, error: 'Video yaratish uchun matn (prompt) yoki rasm talab qilinadi.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const validAspect: VideoAspectRatio =
      aspectRatio === '9:16' || aspectRatio === '1:1' ? aspectRatio : '16:9';
    const validMode =
      mode === 'motion-code' || mode === 'ai-cinema'
        ? mode
        : mode === 'hyperframes'
        ? 'motion-code'
        : 'auto';

    const { job, promise } = createVideoJob({
      prompt: (typeof prompt === 'string' && prompt.trim()) || 'Animate this image with smooth cinematic motion',
      imageUrl,
      imageDataUrl,
      aspectRatio: validAspect,
      duration: typeof duration === 'number' ? duration : undefined,
      withAudio: typeof withAudio === 'boolean' ? withAudio : undefined,
      width: typeof width === 'number' ? width : undefined,
      height: typeof height === 'number' ? height : undefined,
      mode: validMode,
      messages,
    });

    // Attach completion stats & balance deduction
    promise.then((completedJob) => {
      if (completedJob.status === 'completed') {
        if (authenticatedUserId && !isMasterKey) {
          deductUserBalance(authenticatedUserId, 'iportal-video', 100, 500, usedApiKeyId);
        }
        recordRequestStats({
          model: 'iportal-video',
          provider: 'huggingface',
          latencyMs: Date.now() - startTime,
          promptTokens: 100,
          completionTokens: 500,
          status: 'success',
        });
      } else {
        recordRequestStats({
          model: 'iportal-video',
          provider: 'huggingface',
          latencyMs: Date.now() - startTime,
          promptTokens: 0,
          completionTokens: 0,
          status: 'error',
          errorMessage: completedJob.error,
        });
      }
    });

    if (isAsync) {
      return NextResponse.json(
        {
          success: true,
          jobId: job.id,
          status: job.status,
          progress: job.progress,
          stage: job.stage,
          statusUrl: `/api/v1/videos/status/${job.id}`,
          model: 'iportal-video',
        },
        { status: 202, headers: corsHeaders }
      );
    }

    const finished = await promise;
    if (finished.status === 'failed' || !finished.videoUrl) {
      return NextResponse.json(
        {
          success: false,
          jobId: finished.id,
          error: finished.error || 'Video generatsiyasida xatolik yuz berdi.',
        },
        { status: 500, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        success: true,
        jobId: finished.id,
        videoUrl: finished.videoUrl,
        prompt: finished.enhancedPrompt || finished.originalPrompt,
        originalPrompt: finished.originalPrompt,
        aspectRatio: finished.aspectRatio,
        mode: finished.mode,
        duration: finished.duration,
        width: finished.width,
        height: finished.height,
        engine: finished.engine,
        hasAudio: finished.hasAudio,
        isImageToVideo: finished.isImageToVideo,
        model: 'iportal-video',
        created: finished.createdAt,
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Video generation error' },
      { status: 500, headers: corsHeaders }
    );
  }
}
