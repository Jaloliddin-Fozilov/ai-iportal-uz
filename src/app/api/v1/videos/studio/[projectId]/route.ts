import { NextRequest, NextResponse } from 'next/server';
import { getStudioProject, updateStudioProject } from '@/lib/ai/studioProjectStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const project = getStudioProject(projectId);
  if (!project) {
    return NextResponse.json({ success: false, error: 'Studio loyihasi topilmadi.' }, { status: 404 });
  }
  return NextResponse.json({ success: true, project });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await context.params;
    const body = await req.json().catch(() => ({}));
    const updated = updateStudioProject(projectId, body);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Studio loyihasi topilmadi.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, project: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Saqlashda xatolik.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
