import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface OpenLicenseMusicTrack {
  id: string;
  title: string;
  creator: string;
  license: string;
  durationSec?: number;
  streamUrl: string;
}

function isAllowedArchiveUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && (u.hostname === 'archive.org' || u.hostname.endsWith('.archive.org'));
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const proxyUrl = searchParams.get('proxyUrl');

  // 1. Proxy open-license MP3 audio cleanly (CORS-free for Web Audio & OfflineAudioContext)
  if (proxyUrl) {
    if (!isAllowedArchiveUrl(proxyUrl)) {
      return NextResponse.json({ success: false, error: 'Unsupported audio host' }, { status: 400 });
    }
    try {
      const upstream = await fetch(proxyUrl, {
        headers: { 'User-Agent': 'Iportal-Studio/1.0' },
        signal: AbortSignal.timeout(20000),
      });
      if (!upstream.ok) {
        return NextResponse.json({ success: false, error: 'Audio yuklab bo‘lmadi' }, { status: 502 });
      }
      const buf = await upstream.arrayBuffer();
      return new NextResponse(buf, {
        status: 200,
        headers: {
          'Content-Type': upstream.headers.get('content-type') || 'audio/mpeg',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    } catch {
      return NextResponse.json({ success: false, error: 'Audio proksi xatoligi' }, { status: 504 });
    }
  }

  // 2. Search free open-license instrumental/background music on Internet Archive
  const rawQuery = (searchParams.get('q') || 'instrumental ambient').trim().slice(0, 80);
  const safeTerm = rawQuery.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim() || 'ambient';

  try {
    const q = `mediatype:audio AND (licenseurl:*publicdomain* OR licenseurl:*zero* OR licenseurl:*licenses/by/*) AND format:MP3 AND (${safeTerm})`;
    const searchUrl =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
      `&fl[]=identifier,title,creator,licenseurl&sort[]=downloads+desc&rows=8&page=1&output=json`;

    const res = await fetch(searchUrl, {
      headers: { 'User-Agent': 'Iportal-Studio/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json({ success: true, tracks: [] });
    }
    const data = await res.json();
    const docs: Array<{ identifier?: string; title?: string; creator?: string; licenseurl?: string }> =
      data?.response?.docs || [];

    const tracks = (
      await Promise.all(
        docs.slice(0, 6).map(async (doc): Promise<OpenLicenseMusicTrack | null> => {
          const id = doc.identifier;
          if (!id) return null;
          try {
            const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
              signal: AbortSignal.timeout(5000),
            });
            if (!metaRes.ok) return null;
            const meta = await metaRes.json();
            const files: Array<{ name?: string; format?: string; length?: string; size?: string }> =
              meta?.result || [];
            const mp3 = files.find(
              (f) =>
                f.name &&
                f.name.toLowerCase().endsWith('.mp3') &&
                Number(f.size || 0) > 40_000 &&
                Number(f.size || 0) < 18_000_000
            );
            if (!mp3?.name) return null;

            const directUrl = `https://archive.org/download/${encodeURIComponent(id)}/${mp3.name
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`;
            const licenseRaw = String(doc.licenseurl || '');
            const license = licenseRaw.includes('zero')
              ? 'CC0'
              : licenseRaw.includes('publicdomain')
              ? 'Public Domain'
              : 'CC-BY';

            return {
              id,
              title: String(doc.title || id).slice(0, 64),
              creator: String(doc.creator || 'Archive.org').slice(0, 40),
              license,
              durationSec: mp3.length ? Math.round(Number(mp3.length)) : undefined,
              streamUrl: `/api/v1/audio/music?proxyUrl=${encodeURIComponent(directUrl)}`,
            };
          } catch {
            return null;
          }
        })
      )
    ).filter((t): t is OpenLicenseMusicTrack => Boolean(t));

    return NextResponse.json({ success: true, tracks });
  } catch {
    return NextResponse.json({ success: true, tracks: [] });
  }
}
