import fs from 'fs';
import path from 'path';
import type { VideoConsumerIntent } from './videoIntentArchitect';
import {
  getCatalogEntryById,
  shortlistCatalogForPrompt,
  validateCatalogIds,
  type VideoSkillCatalogEntry,
} from './videoSkillCatalog';

export interface InstalledSkillInfo {
  name: string;
  dir: string;
  hasSkillMd: boolean;
}

const globalForSkills = globalThis as unknown as {
  __iportalInstalledSkillList?: InstalledSkillInfo[];
  __iportalSkillExcerptCache?: Map<string, string>;
};

function getSkillsRoot(): string {
  const fn = 'cwd' as const;
  return path.join(/*turbopackIgnore: true*/ process[fn](), '.agents', 'skills');
}

function getExcerptCache(): Map<string, string> {
  if (!globalForSkills.__iportalSkillExcerptCache) {
    globalForSkills.__iportalSkillExcerptCache = new Map();
  }
  return globalForSkills.__iportalSkillExcerptCache;
}

function safeReadRelativeSkillFile(relPath: string, maxChars = 750): string {
  const cacheKey = `${relPath}::${maxChars}`;
  const cached = getExcerptCache().get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const parts = relPath.split('/').filter(Boolean);
    const fullPath = path.join(/*turbopackIgnore: true*/ getSkillsRoot(), ...parts);
    if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) {
      getExcerptCache().set(cacheKey, '');
      return '';
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ fullPath, 'utf-8');
    // Remove YAML frontmatter & code comments, extract high-signal ASCII/Latin rules + CSS/timing specs
    const stripped = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    const cleanLines: string[] = [];
    let totalLen = 0;

    for (const line of stripped.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('<!--') || trimmed.startsWith('npx ')) continue;
      // If >40% CJK characters (e.g. raw video-shotcraft Chinese prose), keep only lines with timing/CSS/code hints
      const cjkCount = (trimmed.match(/[\u4e00-\u9fff]/g) ?? []).length;
      if (cjkCount > 0 && cjkCount / Math.max(trimmed.length, 1) > 0.25) {
        if (!/(?:\d+(?:ms|f|s|px|deg|%)|cubic-bezier|ease|power\d|gsap|scale|translate|opacity|blur|rotate|clip-path|filter|box-shadow)/i.test(trimmed)) {
          continue;
        }
      }
      const compact = trimmed.replace(/\s+/g, ' ');
      if (totalLen + compact.length + 1 > maxChars) break;
      cleanLines.push(compact);
      totalLen += compact.length + 1;
    }

    const result = cleanLines.join(' ');
    getExcerptCache().set(cacheKey, result);
    return result;
  } catch {
    return '';
  }
}

export function getInstalledSkillsInventory(): InstalledSkillInfo[] {
  if (globalForSkills.__iportalInstalledSkillList) {
    return globalForSkills.__iportalInstalledSkillList;
  }
  try {
    const root = getSkillsRoot();
    if (!fs.existsSync(/*turbopackIgnore: true*/ root)) return [];
    const list = fs
      .readdirSync(/*turbopackIgnore: true*/ root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => ({
        name: d.name,
        dir: path.join(/*turbopackIgnore: true*/ root, d.name),
        hasSkillMd: fs.existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ root, d.name, 'SKILL.md')),
      }));
    globalForSkills.__iportalInstalledSkillList = list;
    return list;
  } catch {
    return [];
  }
}

export function getSkillDeepRecipe(entryId: string, maxChars = 420): string {
  const entry = getCatalogEntryById(entryId);
  if (!entry) return '';
  const excerpt = safeReadRelativeSkillFile(entry.relPath, maxChars);
  if (excerpt && excerpt.length >= 60) {
    return `[${entry.id} | ${entry.category}] ${entry.summary} Recipe: ${excerpt}`;
  }
  return `[${entry.id} | ${entry.category}] ${entry.summary}`;
}

/**
 * Loads ONLY the selected skills' deep recipe instructions (capped strictly <= 1850 chars
 * so Groq 8000 TPM is respected while preserving rich domain guidance).
 */
export function buildDeepSkillBundle(selectedIds: string[], maxTotalChars = 1850): string {
  const valid = validateCatalogIds(selectedIds).slice(0, 6);
  if (!valid.length) return '';
  const perSkillBudget = Math.max(240, Math.floor(maxTotalChars / valid.length) - 40);
  const parts: string[] = [];
  let running = 0;

  for (const id of valid) {
    const snippet = getSkillDeepRecipe(id, perSkillBudget);
    if (!snippet) continue;
    if (running + snippet.length + 1 > maxTotalChars) break;
    parts.push(snippet);
    running += snippet.length + 1;
  }
  return parts.join('\n');
}

export type AnimationSubPipeline = 'hyperframes-html' | 'coded-studio';

export interface SelectedSkillsSummary {
  appliedSkills: string[];
  selectedEntries: VideoSkillCatalogEntry[];
  subPipeline: AnimationSubPipeline;
  useCinematicThreeJS: boolean;
  directorMandate: string;
}

/**
 * Selects exact skills & animation sub-pipeline based on AI Skill Selector output
 * (or catalog scoring fallback when offline), all unified under Iportal Animation.
 */
export function selectVideoSkillsContext(intent: VideoConsumerIntent): SelectedSkillsSummary {
  const promptLower = intent.directives.cleanedPrompt.toLowerCase();

  // 1. Honor AI-selected skill IDs from the 304-entry catalog if present, else score dynamically
  let chosenIds = validateCatalogIds(intent.selectedSkillIds);
  if (chosenIds.length < 2) {
    const shortlisted = shortlistCatalogForPrompt({
      prompt: intent.directives.cleanedPrompt,
      hasUserImage: intent.userImageRole !== 'none',
      aspectRatio: intent.aspectRatio,
      durationSec: intent.durationSec,
      limit: 12,
    });
    const fallbackIds = shortlisted.slice(0, 5).map((e) => e.id);
    chosenIds = Array.from(new Set([...chosenIds, ...fallbackIds])).slice(0, 6);
  } else {
    chosenIds = chosenIds.slice(0, 6);
  }

  const selectedEntries = chosenIds
    .map((id) => getCatalogEntryById(id))
    .filter((e): e is VideoSkillCatalogEntry => Boolean(e));

  const wantsThreeJSCinematic = Boolean(
    intent.directives.wants3D ||
      intent.object3dHint ||
      selectedEntries.some(
        (e) => e.category === 'threejs_3d_cinema' || e.id.startsWith('threejs-cinematic-scenes') || e.id === 'hyperframes/types/3d'
      ) ||
      intent.goalCategory === 'cinematic_story' ||
      intent.goalCategory === 'product_ui_showcase' ||
      /(?:\b3d\b|three\.?js|kosmos|planet|galaxy|shahar|city|crystal|olmos|architect|kiber|cyber|ai\b|futur|kinematograf|cinematic|kamera|camera)/i.test(
        promptLower
      )
  );

  // CAD vector wireframe sketching / explicit quiz or >35s long narration use Canvas/3D Studio;
  // all rich promos, explainers, maps, isometric, countdowns, brand/logo reveals & reels (<=35s) run HyperFrames HTML5+GSAP+ThreeJS!
  const isLongOrCadOrChart =
    intent.goalCategory === 'brand_identity_draft' ||
    intent.userImageRole === 'logo_cad_construction' ||
    intent.durationSec > 35 ||
    Boolean(intent.directives.factCount && intent.directives.factCount >= 5) ||
    /(?:\bquiz\b|savol[- ]?javob|vektor|simmetriya|maket|cad\b)/i.test(promptLower);

  const subPipeline: AnimationSubPipeline = isLongOrCadOrChart ? 'coded-studio' : 'hyperframes-html';

  const deepRecipes = buildDeepSkillBundle(chosenIds, 1750);

  const lines: string[] = [
    `AI-SELECTED STUDIO SKILLS (${chosenIds.join(', ')}):`,
    ...(deepRecipes ? [deepRecipes] : []),
    'MANDATORY EXECUTION CRAFT:',
    `- Theme "${intent.themeId}" (${intent.tone}): 1 dominant ground + 1 vibrant accent + crisp contrast. Never cool-shift warm artisan/food palettes.`,
    '- Motion pacing: arrive expo.out / power4.out, leave 40% faster, NEVER overlap outgoing text opacity over incoming beat (R1 >= 1s hold).',
    intent.aspectRatio === '9:16'
      ? '- 9:16 Safe Zone: Frame 0 immediate hook; zero horizontal overflow; headings >= 46px with short 2-5 word titles.'
      : '- 16:9/1:1 Framing: Balanced negative space, rule-of-thirds focal anchor, crisp typography hierarchy.',
    ...(intent.userImageRole !== 'none'
      ? ['- User Media: showcase {{USER_LOGO}} cleanly centered with spring settle (1.04 -> 1.00) and strong closing lockup.']
      : []),
    ...(wantsThreeJSCinematic
      ? ['- Three.js Cinema: 13deg warm key + cool shadow rim + ACESFilmic tone mapping + FogExp2 atmospheric depth.']
      : []),
  ];

  // Clean display tags for job.engine reporting (prefer compact top 4 distinct skill/recipe names)
  const displaySkills = Array.from(
    new Set([
      ...chosenIds,
      ...(wantsThreeJSCinematic && !chosenIds.some((s) => s.startsWith('threejs')) ? ['threejs-cinematic-scenes'] : []),
      'hyperframes',
    ])
  ).slice(0, 6);

  return {
    appliedSkills: displaySkills,
    selectedEntries,
    subPipeline,
    useCinematicThreeJS: wantsThreeJSCinematic,
    directorMandate: lines.filter(Boolean).join('\n'),
  };
}
