import { NextRequest, NextResponse } from 'next/server';
import { searchWebForData } from '@/lib/ai/webSearchService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!query || query.length < 2) {
      return NextResponse.json(
        { success: false, error: 'Qidiruv so‘rovini kiriting.' },
        { status: 400 }
      );
    }

    const bundle = await searchWebForData(query);
    if (!bundle) {
      return NextResponse.json({
        success: true,
        query,
        answerSummary: '',
        results: [],
      });
    }

    return NextResponse.json({
      success: true,
      query: bundle.query,
      answerSummary: bundle.answerSummary,
      results: bundle.results,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Web qidiruvda xatolik.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
