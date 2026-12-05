import { NextRequest, NextResponse } from 'next/server';
import { getProviderKeys, addProviderKey, removeProviderKey, addBulkProviderKeys, detectProviderFromKey } from '@/lib/storage/dataStore';
import { verifySessionToken, findUserById } from '@/lib/storage/userStore';
import { masterRouter } from '@/lib/core/router';
import { ProviderId } from '@/lib/core/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function checkAdminAuth(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (token === process.env.IPORTAL_MASTER_KEY || token === 'ip-master-secret-key-change-me') {
    return true;
  }

  const { valid, payload } = verifySessionToken(token);
  if (!valid || !payload) return false;
  const user = findUserById(payload.userId);
  return user?.role === 'admin';
}

export async function GET(req: NextRequest) {
  if (!checkAdminAuth(req)) {
    return NextResponse.json({ success: false, error: 'Ruxsat berilmagan (Faqat Admin)' }, { status: 403 });
  }

  const keys = getProviderKeys();
  return NextResponse.json({ success: true, keys });
}

export async function POST(req: NextRequest) {
  if (!checkAdminAuth(req)) {
    return NextResponse.json({ success: false, error: 'Ruxsat berilmagan (Faqat Admin)' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { provider, key, keys, bulkText } = body;

    // 1. Handle Bulk Text (pasted list of keys)
    if (bulkText && typeof bulkText === 'string') {
      const rawLines = bulkText.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean);
      const itemsToInsert = rawLines.map(k => ({
        key: k,
        provider: provider ? (provider as ProviderId) : detectProviderFromKey(k),
      }));

      const res = addBulkProviderKeys(itemsToInsert, (provider as ProviderId) || 'groq');
      return NextResponse.json({
        success: true,
        isBulk: true,
        totalAdded: res.totalAdded,
        totalSkipped: res.totalSkipped,
        keys: getProviderKeys(),
      });
    }

    // 2. Handle Keys Array
    if (Array.isArray(keys) && keys.length > 0) {
      const itemsToInsert = keys.map((k: any) => {
        if (typeof k === 'string') {
          return { key: k.trim(), provider: provider ? (provider as ProviderId) : detectProviderFromKey(k) };
        }
        return { key: k.key.trim(), provider: (k.provider || provider || detectProviderFromKey(k.key)) as ProviderId };
      }).filter(item => Boolean(item.key));

      const res = addBulkProviderKeys(itemsToInsert, (provider as ProviderId) || 'groq');
      return NextResponse.json({
        success: true,
        isBulk: true,
        totalAdded: res.totalAdded,
        totalSkipped: res.totalSkipped,
        keys: getProviderKeys(),
      });
    }

    // 3. Single Key
    if (!key) {
      return NextResponse.json(
        { success: false, error: 'API Kalit kiritilishi shart' },
        { status: 400 }
      );
    }

    const targetProvider = (provider as ProviderId) || detectProviderFromKey(key);
    const newKeyItem = addProviderKey(targetProvider, key);
    return NextResponse.json({ success: true, keyItem: newKeyItem, keys: getProviderKeys() });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Provayder kalitini qo\'shishda xatolik' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!checkAdminAuth(req)) {
    return NextResponse.json({ success: false, error: 'Ruxsat berilmagan (Faqat Admin)' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'ID kiritilmadi' }, { status: 400 });
    }

    const ok = removeProviderKey(id);
    return NextResponse.json({ success: ok, keys: getProviderKeys() });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'O\'chirishda xatolik' },
      { status: 400 }
    );
  }
}

// Test a provider directly
export async function PUT(req: NextRequest) {
  if (!checkAdminAuth(req)) {
    return NextResponse.json({ success: false, error: 'Ruxsat berilmagan (Faqat Admin)' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { providerId, model } = body;

    const allKeys = getProviderKeys(providerId as ProviderId);
    if (allKeys.length === 0) {
      return NextResponse.json(
        { success: false, error: `${providerId} uchun hech qanday API kalit topilmadi` },
        { status: 400 }
      );
    }

    const keyItem = allKeys[0];
    const startTime = Date.now();

    const mediaProbeMap: Record<string, { url: string; headers: Record<string, string> }> = {
      huggingface: { url: 'https://huggingface.co/api/whoami-v2', headers: { Authorization: `Bearer ${keyItem.key}` } },
      siliconflow: { url: 'https://api.siliconflow.com/v1/models?sub_type=text-to-image', headers: { Authorization: `Bearer ${keyItem.key}` } },
      pollinations: { url: 'https://gen.pollinations.ai/account/balance', headers: { Authorization: `Bearer ${keyItem.key}` } },
      elevenlabs: { url: 'https://api.elevenlabs.io/v1/user/subscription', headers: { 'xi-api-key': keyItem.key } },
      cloudflare: { url: 'https://api.cloudflare.com/client/v4/user/tokens/verify', headers: { Authorization: `Bearer ${keyItem.key}` } },
      fal: { url: 'https://rest.alpha.fal.ai/tokens/current', headers: { Authorization: `Key ${keyItem.key}` } },
    };

    if (mediaProbeMap[providerId]) {
      const probe = mediaProbeMap[providerId];
      const probeRes = await fetch(probe.url, { headers: probe.headers, signal: AbortSignal.timeout(8000) });
      const latency = Date.now() - startTime;
      if (!probeRes.ok) {
        return NextResponse.json(
          { success: false, error: `${providerId} HTTP ${probeRes.status}` },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        provider: providerId,
        latencyMs: latency,
        response: 'Media API Online',
      });
    }

    const provider = masterRouter.getProvider(providerId as ProviderId);
    if (!provider) {
      return NextResponse.json({ success: false, error: 'Provayder topilmadi' }, { status: 404 });
    }

    const response = await provider.chat(
      {
        model: model || 'iportal-ai',
        messages: [{ role: 'user', content: 'Say "OK" in 1 word' }],
        stream: false,
        max_tokens: 10,
      },
      keyItem
    );

    const latency = Date.now() - startTime;
    return NextResponse.json({
      success: true,
      provider: providerId,
      latencyMs: latency,
      response: response.response,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Sinov so\'rovida xatolik' },
      { status: 500 }
    );
  }
}
