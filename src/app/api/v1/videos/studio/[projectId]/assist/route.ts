import { NextRequest, NextResponse } from 'next/server';
import { assistStudioProjectWithAI } from '@/lib/ai/studioProjectStore';
import { resolveStudioOwnerId } from '@/lib/ai/studioAuth';
import type { StudioImageRole } from '@/lib/studio/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await context.params;
    const ownerId = resolveStudioOwnerId(req);
    const body = await req.json().catch(() => ({}));
    const message = typeof body?.message === 'string' ? body.message.trim() : '';

    if (!message && !body?.attachmentDataUrl && !body?.attachmentText) {
      return NextResponse.json({ success: false, error: 'Xabar yoki fayl kiriting.' }, { status: 400 });
    }

    const role: StudioImageRole =
      body?.attachmentRole === 'brand_logo' ||
      body?.attachmentRole === 'scene_photo' ||
      body?.attachmentRole === 'style_reference'
        ? body.attachmentRole
        : 'auto';

    const result = await assistStudioProjectWithAI({
      projectId,
      ownerId,
      message: message || 'Yuklangan fayl asosida sahnani boyit',
      selectedBeatIdx: typeof body?.selectedBeatIdx === 'number' ? body.selectedBeatIdx : 0,
      attachmentKind:
        body?.attachmentKind === 'image' || body?.attachmentKind === 'video' || body?.attachmentKind === 'text'
          ? body.attachmentKind
          : undefined,
      attachmentName: typeof body?.attachmentName === 'string' ? body.attachmentName : undefined,
      attachmentDataUrl: typeof body?.attachmentDataUrl === 'string' ? body.attachmentDataUrl : undefined,
      attachmentRole: role,
      attachmentText: typeof body?.attachmentText === 'string' ? body.attachmentText : undefined,
      useWebSearch: typeof body?.useWebSearch === 'boolean' ? body.useWebSearch : undefined,
    });

    return NextResponse.json({
      success: true,
      reply: result.reply,
      action: result.action,
      project: result.project,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Assistentda xatolik yuz berdi.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
