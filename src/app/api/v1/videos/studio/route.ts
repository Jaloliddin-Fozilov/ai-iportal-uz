import { NextRequest, NextResponse } from 'next/server';
import {
  createBlankStudioProject,
  createStudioProjectFromPrompt,
  listStudioProjectsForOwner,
} from '@/lib/ai/studioProjectStore';
import { resolveStudioOwnerId } from '@/lib/ai/studioAuth';
import type { VideoAspectRatio } from '@/lib/ai/videoService';
import type { StudioImageRole, StudioTemplateId, StudioVisualMode } from '@/lib/studio/types';
import { isValidStudioTemplateId } from '@/lib/studio/templates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const ownerId = resolveStudioOwnerId(req);
  const projects = listStudioProjectsForOwner(ownerId).map((p) => ({
    id: p.id,
    title: p.title,
    aspectRatio: p.aspectRatio,
    templateId: p.templateId || 'cinema-3d',
    beatCount: p.beats.length,
    totalDuration: Number(p.beats.reduce((a, b) => a + b.durationSec, 0).toFixed(1)),
    accent: p.palette?.accent || '#10b981',
    ground: p.palette?.ground || '#07111f',
    updatedAt: p.updatedAt,
  }));
  return NextResponse.json({ success: true, projects });
}

export async function POST(req: NextRequest) {
  try {
    const ownerId = resolveStudioOwnerId(req);
    const body = await req.json().catch(() => ({}));
    const aspect: VideoAspectRatio =
      body?.aspectRatio === '9:16' || body?.aspectRatio === '1:1' ? body.aspectRatio : '16:9';

    const templateId: StudioTemplateId | undefined = isValidStudioTemplateId(body?.templateId)
      ? body.templateId
      : undefined;

    if (body?.mode === 'blank') {
      const project = createBlankStudioProject({
        ownerId,
        aspectRatio: aspect,
        title: typeof body?.title === 'string' ? body.title : undefined,
        templateId,
      });
      return NextResponse.json({
        success: true,
        projectId: project.id,
        studioUrl: `/studio/${project.id}`,
        project,
      });
    }

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return NextResponse.json({ success: false, error: 'Prompt kiritilishi shart.' }, { status: 400 });
    }
    const imageRole: StudioImageRole =
      body?.imageRole === 'brand_logo' || body?.imageRole === 'scene_photo' || body?.imageRole === 'style_reference'
        ? body.imageRole
        : 'auto';

    const visualMode: StudioVisualMode =
      body?.visualMode === 'cinema-media' || body?.visualMode === 'motion-svg'
        ? body.visualMode
        : 'hybrid';

    const clientTts = body?.clientTts === true;
    const project = await createStudioProjectFromPrompt({
      ownerId,
      prompt,
      aspectRatio: aspect,
      durationSec: typeof body?.duration === 'number' ? body.duration : undefined,
      withAudio: clientTts ? false : body?.withAudio !== false,
      templateId: templateId || 'auto',
      visualMode,
      imageUrl: typeof body?.imageUrl === 'string' ? body.imageUrl : undefined,
      imageDataUrl: typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : undefined,
      extraImageDataUrls: Array.isArray(body?.extraImageDataUrls)
        ? body.extraImageDataUrls.filter((u: unknown): u is string => typeof u === 'string').slice(0, 5)
        : undefined,
      imageRole,
      fileTextContext: typeof body?.fileTextContext === 'string' ? body.fileTextContext : undefined,
      webSearch: body?.webSearch !== false,
      messages: Array.isArray(body?.messages) ? body.messages : [],
    });

    return NextResponse.json({
      success: true,
      projectId: project.id,
      studioUrl: `/studio/${project.id}`,
      project,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Studio loyihasini tuzishda xatolik.';
    console.error('[Studio API] Create failed:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
