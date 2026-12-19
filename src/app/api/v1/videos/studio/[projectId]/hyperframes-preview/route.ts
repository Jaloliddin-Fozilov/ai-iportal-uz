import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { resolveStudioOwnerId } from '@/lib/ai/studioAuth';
import { getStudioProjectForOwner } from '@/lib/ai/studioProjectStore';
import { buildStudioHyperframesHtml } from '@/lib/ai/studioHyperframesRenderer';
import type { StudioProject } from '@/lib/studio/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function findStudioProjectForPreview(
  req: NextRequest,
  projectId: string
): StudioProject | undefined {
  const ownerId = resolveStudioOwnerId(req);
  const owned = getStudioProjectForOwner(projectId, ownerId);
  if (owned) return owned;

  // Support ?clientId=... for iframe/new-tab preview links without custom headers
  const queryClientId = (req.nextUrl.searchParams.get('clientId') || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (queryClientId.length >= 6) {
    const byQueryClient = getStudioProjectForOwner(projectId, `anon:${queryClientId}`);
    if (byQueryClient) return byQueryClient;
  }

  // Fallback by projectId for direct preview link access
  const globalStore = (
    globalThis as unknown as { __iportalStudioProjects?: Map<string, StudioProject> }
  ).__iportalStudioProjects;
  const fromMem = globalStore?.get(projectId);
  if (fromMem) return fromMem;

  try {
    const cwdKey = 'cwd' as const;
    const dataPath = path.join(/*turbopackIgnore: true*/ process[cwdKey](), 'data', 'studio-projects.json');
    if (fs.existsSync(/*turbopackIgnore: true*/ dataPath)) {
      const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ dataPath, 'utf-8')) as Record<
        string,
        StudioProject
      >;
      if (parsed && typeof parsed === 'object' && parsed[projectId]) {
        return parsed[projectId];
      }
    }
  } catch {
    // ignore store read error
  }

  return undefined;
}

function buildNotFoundHtml(projectId: string): string {
  const safeId = String(projectId || '').replace(/[<>&"']/g, '');
  return `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>404 — Loyiha topilmadi</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #070b14;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      text-align: center;
      padding: 24px;
    }
    .card {
      max-width: 440px;
      padding: 32px;
      border-radius: 20px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    h1 { margin: 0 0 10px; font-size: 22px; }
    p { margin: 0; color: #94a3b8; font-size: 14px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Loyiha topilmadi (404)</h1>
    <p>Studio loyihasi (<code>${safeId}</code>) mavjud emas yoki o‘chirilgan.</p>
  </div>
</body>
</html>`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const project = findStudioProjectForPreview(req, projectId);

  if (!project) {
    return new NextResponse(buildNotFoundHtml(projectId), {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const html = buildStudioHyperframesHtml(project);
  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
