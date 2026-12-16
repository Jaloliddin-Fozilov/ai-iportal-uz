import { NextRequest, NextResponse } from 'next/server';
import {
  getStudioProjectForOwner,
  synthesizeStudioBeatSpeech,
  updateStudioProjectForOwner,
} from '@/lib/ai/studioProjectStore';
import { resolveStudioOwnerId } from '@/lib/ai/studioAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await context.params;
    const ownerId = resolveStudioOwnerId(req);
    const project = getStudioProjectForOwner(projectId, ownerId);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Studio loyihasi topilmadi yoki ruxsat yo‘q.' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const beatId = typeof body?.beatId === 'string' ? body.beatId : '';
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const lang = (body?.language || project.language || 'uz') as 'uz' | 'ru' | 'en';
    const gender = (body?.voiceGender || project.voiceGender || 'male') as 'female' | 'male';
    const style = (body?.voiceStyle || project.voiceStyle || 'reels') as 'reels' | 'promo' | 'documentary' | 'warm';

    if (!text) {
      return NextResponse.json({ success: false, error: 'Ovoz uchun matn bo‘sh bo‘lmasligi kerak.' }, { status: 400 });
    }

    const res = await synthesizeStudioBeatSpeech(text, lang, gender, style);
    if (!res) {
      return NextResponse.json({ success: false, error: 'TTS ovoz yaratib bo‘lmadi.' }, { status: 500 });
    }

    if (beatId) {
      const nextBeats = project.beats.map((b) =>
        b.id === beatId
          ? {
              ...b,
              narration: text,
              audioDataUrl: res.audioDataUrl,
              audioDurationSec: res.audioDurationSec,
              durationSec: Math.max(b.durationSec, res.audioDurationSec),
            }
          : b
      );
      updateStudioProjectForOwner(projectId, ownerId, { beats: nextBeats });
    }

    return NextResponse.json({
      success: true,
      audioDataUrl: res.audioDataUrl,
      audioDurationSec: res.audioDurationSec,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'TTS xatosi.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
