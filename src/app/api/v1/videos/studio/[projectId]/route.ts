import { NextRequest, NextResponse } from 'next/server';
import {
  deleteStudioProjectForOwner,
  getStudioProjectForOwner,
  updateStudioProjectForOwner,
} from '@/lib/ai/studioProjectStore';
import { resolveStudioOwnerId } from '@/lib/ai/studioAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const ownerId = resolveStudioOwnerId(req);
  const project = getStudioProjectForOwner(projectId, ownerId);
  if (!project) {
    return NextResponse.json({ success: false, error: 'Studio loyihasi topilmadi yoki sizga tegishli emas.' }, { status: 404 });
  }
  return NextResponse.json({ success: true, project });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await context.params;
    const ownerId = resolveStudioOwnerId(req);
    const body = await req.json().catch(() => ({}));
    const updated = updateStudioProjectForOwner(projectId, ownerId, body);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Studio loyihasi topilmadi yoki ruxsat yo‘q.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, project: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Saqlashda xatolik.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const ownerId = resolveStudioOwnerId(req);
  const ok = deleteStudioProjectForOwner(projectId, ownerId);
  if (!ok) {
    return NextResponse.json({ success: false, error: 'O‘chirib bo‘lmadi.' }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
