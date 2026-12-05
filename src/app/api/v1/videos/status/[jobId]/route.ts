import { NextRequest, NextResponse } from 'next/server';
import { getVideoJob } from '@/lib/ai/videoService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Token',
};

export async function OPTIONS() {
  return new NextResponse(null, { headers: corsHeaders });
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await context.params;
    const job = getVideoJob(jobId);

    if (!job) {
      return NextResponse.json(
        { success: false, error: 'Video topilmadi (jobId noto\'g\'ri yoki muddati tugagan).' },
        { status: 404, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        success: job.status !== 'failed',
        jobId: job.id,
        status: job.status,
        progress: job.progress,
        stage: job.stage,
        videoUrl: job.videoUrl,
        prompt: job.enhancedPrompt || job.originalPrompt,
        originalPrompt: job.originalPrompt,
        aspectRatio: job.aspectRatio,
        mode: job.mode,
        duration: job.duration,
        width: job.width,
        height: job.height,
        engine: job.engine,
        hasAudio: job.hasAudio,
        isImageToVideo: job.isImageToVideo,
        error: job.error,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to read job status' },
      { status: 500, headers: corsHeaders }
    );
  }
}
