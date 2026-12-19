import fs from 'fs';
import { NextRequest, NextResponse } from 'next/server';
import { resolveStudioOwnerId } from '@/lib/ai/studioAuth';
import { getStudioProjectForOwner } from '@/lib/ai/studioProjectStore';
import { renderStudioProjectWithHyperFrames } from '@/lib/ai/studioHyperframesRenderer';
import { getDimensionsForAspect, type StudioProject } from '@/lib/studio/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

function sanitizeDownloadFilename(title: string | undefined, projectId: string): string {
  const clean = String(title || projectId || 'studio-pro')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${clean || 'studio-pro'}-hd.mp4`;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  let renderedFilePath: string | null = null;
  try {
    const { projectId } = await context.params;
    const ownerId = resolveStudioOwnerId(req);
    const body = (await req.json().catch(() => ({}))) as { project?: Partial<StudioProject> };

    const stored = getStudioProjectForOwner(projectId, ownerId);
    const bodyProj = body && typeof body === 'object' && body.project && typeof body.project === 'object'
      ? body.project
      : null;

    let project: StudioProject | null = null;
    if (bodyProj && Array.isArray(bodyProj.beats) && bodyProj.beats.length > 0) {
      const aspect = bodyProj.aspectRatio || stored?.aspectRatio || '9:16';
      const dims = getDimensionsForAspect(aspect);
      project = {
        ...(stored || ({} as StudioProject)),
        ...bodyProj,
        id: projectId,
        ownerId: stored?.ownerId || ownerId,
        aspectRatio: aspect,
        width: Number(bodyProj.width) || stored?.width || dims.width,
        height: Number(bodyProj.height) || stored?.height || dims.height,
        beats: bodyProj.beats,
      } as StudioProject;
    } else if (stored) {
      project = stored;
    }

    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Studio loyihasi topilmadi yoki sizga tegishli emas.' },
        { status: 404 }
      );
    }

    const result = await renderStudioProjectWithHyperFrames(project);
    renderedFilePath = result.filePath;

    const buf = fs.readFileSync(/*turbopackIgnore: true*/ renderedFilePath);
    const filename = sanitizeDownloadFilename(project.title, projectId);

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buf.byteLength),
        'Cache-Control': 'no-store',
        'X-Render-Engine': 'hyperframes-pro',
        'X-Render-Duration': String(result.durationSec),
        'X-Render-Fps': String(result.fps),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'HyperFrames Pro render xatoligi.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  } finally {
    if (renderedFilePath && fs.existsSync(/*turbopackIgnore: true*/ renderedFilePath)) {
      try {
        fs.unlinkSync(/*turbopackIgnore: true*/ renderedFilePath);
      } catch {
        // ignore temp cleanup failure
      }
    }
  }
}
