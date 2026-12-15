import { NextRequest, NextResponse } from 'next/server';
import { getVideoSkillsCatalog, shortlistCatalogForPrompt } from '@/lib/ai/videoSkillCatalog';
import { getInstalledSkillsInventory } from '@/lib/ai/videoSkillsLoader';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/videos/skills
 * Returns the full categorized video skill catalog (all installed skills + sub-sections).
 * Supports optional query params:
 *   - category: filter by category ID
 *   - q: keyword search OR prompt shortlist preview (?q=...&match=shortlist)
 */
export async function GET(req: NextRequest) {
  const catalog = getVideoSkillsCatalog();
  const installed = getInstalledSkillsInventory();
  const { searchParams } = req.nextUrl;
  const category = searchParams.get('category')?.trim() || '';
  const query = searchParams.get('q')?.trim() || '';
  const mode = searchParams.get('match')?.trim() || '';

  if (query && mode === 'shortlist') {
    const shortlisted = shortlistCatalogForPrompt({
      prompt: query,
      hasUserImage: searchParams.get('hasImage') === '1',
      aspectRatio: searchParams.get('aspectRatio') || '9:16',
      durationSec: Number(searchParams.get('duration') || '18') || 18,
      limit: 28,
    });
    return NextResponse.json({
      success: true,
      mode: 'shortlist',
      totalCatalogEntries: catalog.totalEntries,
      installedSkillFolders: installed.length || catalog.installedSkillFolders,
      count: shortlisted.length,
      entries: shortlisted,
    });
  }

  let entries = catalog.entries;
  if (category) {
    entries = entries.filter((e) => e.category === category);
  }
  if (query) {
    const q = query.toLowerCase();
    entries = entries.filter(
      (e) =>
        e.id.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  return NextResponse.json({
    success: true,
    version: catalog.version,
    installedSkillFolders: installed.length || catalog.installedSkillFolders,
    totalEntries: catalog.totalEntries,
    filteredCount: entries.length,
    categoryCounts: catalog.categoryCounts,
    categories: catalog.categories,
    entries,
  });
}
