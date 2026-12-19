import { NextRequest, NextResponse } from 'next/server';
import { captureWebsiteShowcase } from '@/lib/ai/siteCaptureService';
import { isSafePublicUrl } from '@/lib/ai/siteCrawlerService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 45;

/**
 * Captures desktop and mobile Playwright screenshots for a public website URL.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
      return NextResponse.json({ success: false, error: 'URL is required.' }, { status: 400 });
    }

    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(rawUrl) || rawUrl.startsWith('//');
    const candidateUrl = hasScheme ? rawUrl : `https://${rawUrl}`;
    if (!isSafePublicUrl(candidateUrl)) {
      return NextResponse.json({ success: false, error: 'Invalid or unsafe URL.' }, { status: 400 });
    }

    const capture = await captureWebsiteShowcase(rawUrl);
    if (!capture) {
      return NextResponse.json(
        { success: false, error: 'Failed to capture website screenshots.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      capture,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Website capture failed.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
