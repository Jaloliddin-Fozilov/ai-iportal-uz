import { NextRequest, NextResponse } from 'next/server';
import { fetchIconifySvgDataUri, fetchRealMediaForBeat } from '@/lib/ai/realMediaFetcher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Searches for real photo/video media or Iconify vector icons for a studio beat.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!query) {
      return NextResponse.json({ success: false, error: 'Query is required.' }, { status: 400 });
    }

    const type: 'photo' | 'icon' = body?.type === 'icon' ? 'icon' : 'photo';
    const accent = typeof body?.accent === 'string' && body.accent.trim() ? body.accent.trim() : undefined;

    if (type === 'icon') {
      const dataUrl = await fetchIconifySvgDataUri(query, accent);
      return NextResponse.json({
        success: true,
        dataUrl,
        source: 'iconify',
      });
    }

    const { imageDataUrl, videoUrl, source } = await fetchRealMediaForBeat({
      query,
      fallbackPrompt: query,
      width: 1080,
      height: 1080,
      seed: Date.now() % 9999,
      preferRealPhoto: true,
    });

    return NextResponse.json({
      success: true,
      imageDataUrl,
      videoUrl,
      source,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Media qidiruvda xatolik.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
