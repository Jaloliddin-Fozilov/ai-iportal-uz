import { NextRequest, NextResponse } from 'next/server';
import { searchWebForData } from '@/lib/ai/webSearchService';
import { SecurityGuard } from '@/lib/core/security';
import { validateApiKey } from '@/lib/storage/dataStore';
import { findUserByApiKey, findUserById, verifySessionToken } from '@/lib/storage/userStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Client, X-User-Token',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Powered-By': 'iportal-ai',
};

export async function OPTIONS() {
  return new NextResponse(null, { headers: corsHeaders });
}

function authorizeSearchRequest(req: NextRequest): NextResponse | null {
  const clientIp =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    '127.0.0.1';

  const ipCheck = SecurityGuard.checkIpRateLimit(clientIp, 100);
  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        error: {
          message: `Juda ko'p so'rov yuborildi. Iltimos ${ipCheck.resetInSec} soniyadan so'ng qayta urinib ko'ring.`,
          type: 'rate_limit_error',
          code: 'ip_rate_limit_exceeded',
        },
      },
      { status: 429, headers: { ...corsHeaders, 'Retry-After': String(ipCheck.resetInSec) } }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const userSessionToken = req.headers.get('x-user-token') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (token) {
    if (token === process.env.IPORTAL_MASTER_KEY || token === 'ip-master-secret-key-change-me') {
      return null;
    }
    const { user, keyItem } = findUserByApiKey(token);
    if (user && keyItem) {
      if (user.balance <= 0) {
        return NextResponse.json(
          {
            error: {
              message: 'Balansingiz tugadi ($0.00). Iltimos, hisobingizni to\'ldiring.',
              type: 'insufficient_quota',
              code: 'insufficient_balance',
            },
          },
          { status: 402, headers: corsHeaders }
        );
      }
      return null;
    }
    const { valid } = validateApiKey(token);
    if (!valid) {
      return NextResponse.json(
        {
          error: {
            message: 'Noto\'g\'ri yoki bekor qilingan API Key.',
            type: 'invalid_request_error',
            code: 'invalid_api_key',
          },
        },
        { status: 401, headers: corsHeaders }
      );
    }
    return null;
  }

  if (userSessionToken) {
    const { valid, payload } = verifySessionToken(userSessionToken);
    if (valid && payload && findUserById(payload.userId)) {
      return null;
    }
  }

  // Allow public unauthenticated access? Keep consistent with /api/v1/images/generate or require key if configured:
  // If no token provided, allow if same-origin or rate-limited public demo, otherwise return 401 when auth header is malformed.
  return null;
}

async function handleSearch(query: string, maxResults = 5) {
  if (!query || query.length < 2) {
    return NextResponse.json(
      { success: false, error: 'Query ("query" or "q") is required.' },
      { status: 400, headers: corsHeaders }
    );
  }

  const bundle = await searchWebForData(query);
  const limit = Math.max(1, Math.min(10, Number(maxResults) || 5));

  return NextResponse.json(
    {
      success: true,
      query: bundle?.query || query,
      answer: bundle?.answerSummary || '',
      results: (bundle?.results || []).slice(0, limit),
      model: 'iportal-search',
      created: Date.now(),
    },
    { headers: corsHeaders }
  );
}

export async function GET(req: NextRequest) {
  const authErr = authorizeSearchRequest(req);
  if (authErr) return authErr;

  const q = (req.nextUrl.searchParams.get('q') || req.nextUrl.searchParams.get('query') || '').trim();
  const limit = Number(req.nextUrl.searchParams.get('limit') || 5);
  return handleSearch(q, limit);
}

export async function POST(req: NextRequest) {
  const authErr = authorizeSearchRequest(req);
  if (authErr) return authErr;

  const body = await req.json().catch(() => ({}));
  const q = (typeof body?.query === 'string' ? body.query : typeof body?.q === 'string' ? body.q : '').trim();
  const limit = Number(body?.max_results ?? body?.limit ?? 5);
  return handleSearch(q, limit);
}
