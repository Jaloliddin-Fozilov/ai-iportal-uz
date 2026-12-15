import fs from 'fs';
import path from 'path';
import type { VideoConsumerIntent } from './videoIntentArchitect';

export interface InstalledSkillInfo {
  name: string;
  dir: string;
  hasSkillMd: boolean;
}

export interface SkillSnippetCache {
  motionCraft: string;
  lookRules: string;
  soundRules: string;
  launchRules: string;
  verticalRules: string;
  threeDRules: string;
  artDirection: string;
  animationPrinciples: string;
  shotComposition: string;
  logoAnimation: string;
  kineticTypography: string;
  colorMotion: string;
  beatSync: string;
  shotcraftOpeningCards: string[];
  shotcraftTypographyCards: string[];
  shotcraftTransitionCards: string[];
}

const globalForSkills = globalThis as unknown as {
  __iportalVideoSkillCache?: SkillSnippetCache;
  __iportalInstalledSkillList?: InstalledSkillInfo[];
};

function getSkillsRoot(): string {
  const fn = 'cwd' as const;
  return path.join(/*turbopackIgnore: true*/ process[fn](), '.agents', 'skills');
}

function safeReadSkillFile(parts: string[], maxChars = 2400): string {
  try {
    const fullPath = path.join(/*turbopackIgnore: true*/ getSkillsRoot(), ...parts);
    if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) return '';
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ fullPath, 'utf-8');
    // Strip YAML frontmatter to save prompt tokens
    const stripped = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    return stripped.slice(0, maxChars);
  } catch {
    return '';
  }
}

function listShotCards(subDir: string, limit = 12): string[] {
  try {
    const fullDir = path.join(/*turbopackIgnore: true*/ getSkillsRoot(), 'video-shotcraft', 'references', 'shots', subDir);
    if (!fs.existsSync(/*turbopackIgnore: true*/ fullDir)) return [];
    return fs
      .readdirSync(/*turbopackIgnore: true*/ fullDir)
      .filter((f) => f.endsWith('.md'))
      .slice(0, limit)
      .map((f) => f.replace(/\.md$/, ''));
  } catch {
    return [];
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

function loadSkillCache(): SkillSnippetCache {
  if (globalForSkills.__iportalVideoSkillCache) {
    return globalForSkills.__iportalVideoSkillCache;
  }

  const cache: SkillSnippetCache = {
    motionCraft: safeReadSkillFile(['hyperframes', 'references', 'motion.md'], 2400),
    lookRules: safeReadSkillFile(['hyperframes', 'references', 'look.md'], 1800),
    soundRules: safeReadSkillFile(['hyperframes', 'references', 'sound.md'], 1400),
    launchRules: safeReadSkillFile(['hyperframes', 'references', 'types', 'launch.md'], 1600),
    verticalRules: safeReadSkillFile(['hyperframes', 'references', 'types', 'vertical.md'], 1400),
    threeDRules: safeReadSkillFile(['hyperframes', 'references', 'types', '3d.md'], 1400),
    artDirection: safeReadSkillFile(['motion-art-direction', 'SKILL.md'], 1800),
    animationPrinciples: safeReadSkillFile(['animation-principles', 'SKILL.md'], 1800),
    shotComposition: safeReadSkillFile(['shot-composition', 'SKILL.md'], 1800),
    logoAnimation: safeReadSkillFile(['logo-animation', 'SKILL.md'], 1500),
    kineticTypography: safeReadSkillFile(['kinetic-typography', 'SKILL.md'], 1600),
    colorMotion: safeReadSkillFile(['color-motion', 'SKILL.md'], 1600),
    beatSync: safeReadSkillFile(['beat-sync-editing', 'SKILL.md'], 1400),
    shotcraftOpeningCards: listShotCards('opening', 12),
    shotcraftTypographyCards: listShotCards('typography', 18),
    shotcraftTransitionCards: listShotCards('transition', 14),
  };

  globalForSkills.__iportalVideoSkillCache = cache;
  return cache;
}

export interface SelectedSkillsSummary {
  appliedSkills: string[];
  directorMandate: string;
}

/**
 * Selects only the highest-signal rules from installed skills (hyperframes, iart-ai motion pack,
 * video-shotcraft, kinetic-typography, ffmpeg-skill) tailored to the consumer's intent & aspect ratio.
 */
export function selectVideoSkillsContext(intent: VideoConsumerIntent): SelectedSkillsSummary {
  const c = loadSkillCache();
  const applied: string[] = ['hyperframes', 'motion-art-direction', 'animation-principles', 'shot-composition', 'color-motion'];

  const lines: string[] = [
    'APPLIED STUDIO SKILLS (Mandatory Craft Rules):',
    '1. MOTION ART DIRECTION & PRINCIPLES:',
    '- Arrive slow, leave clean: use expo.out / power4.out for entrances, power3.in for exits (exits 40-50% shorter than entrances), power2.inOut for camera moves.',
    '- NEVER use identical fade+slide-up across every scene, and NEVER loop-pulse or bounce settled titles: once a headline lands, hold it rock steady (ShotCraft R1 >= 1.0s readability hold).',
    '- Three Motion Layers per beat: Hero/Primary (sharp focal subject), Secondary (UI badges/cards staggered 40-80ms via R2 accelerating burst), Ambient (slow OKLCH mesh/shader drift + grain, 0.1-0.3x parallax).',
    '- Kinetic Text Craft: mix mask-rise (overflow:hidden translateY(110%)->0), word blur-pull (blur 6px->0 with motion finishing 1/3 before blur settles), and marker highlight wipes.',
    '2. COLOR MOTION & RENDER SAFETY:',
    '- Restrained high-contrast OKLCH palette (1 primary + 1 high-lightness accent + unified tinted neutrals). Add subtle 3-4% radial ambient grain and avoid muddy RGB midpoints or banded flat gradients.',
  ];

  if (intent.aspectRatio === '9:16') {
    applied.push('hyperframes/vertical');
    lines.push(
      '3. VERTICAL 9:16 SAFE-ZONE & HOOK:',
      '- Frame 0 MUST already be a vivid hook/thumbnail (never black, never a plain floating logo alone). Keep key typography/CTA within 80% title-safe zone (top >=12%, bottom >=20% margin for TikTok/Reels overlays).',
      '- Use crisp stacked composition (1 hero focal point per frame, large display font >= 48px on 720x1280, cut beats every 2.0-3.2s).'
    );
  } else {
    lines.push(
      '3. LANDSCAPE/SQUARE COMPOSITION:',
      '- Rule-of-thirds power-point staging (33%/67%) with generous negative space (90% action-safe, 80% title-safe).'
    );
  }

  if (intent.userImageRole === 'brand_logo_hero' || intent.userImageRole === 'logo_cad_construction') {
    applied.push('logo-animation', 'hyperframes/launch');
    lines.push(
      '4. LOGO & BRAND REVEAL:',
      '- Center hero logo lockup cleanly with clearspace, overshoot-and-settle (1.04 -> 1.00) or clean reveal, and land the brand sign-off hold (1.5-2.5s) in the closing scene.'
    );
  }

  if (intent.directives.wants3D || intent.object3dHint) {
    applied.push('hyperframes/3d');
    lines.push(
      '5. THREE.JS 3D CRAFT:',
      '- Warm key light + cool rim light + sweeping environment highlight over dark satin stage; one crisp sculpted 3D hero with camera dolly/dive beats endless idle spinning.'
    );
  }

  if (c.shotcraftOpeningCards.length || c.shotcraftTypographyCards.length) {
    applied.push('video-shotcraft');
    lines.push(
      `6. SHOT-CRAFT RECIPES (choose variety across scenes): opening=[${c.shotcraftOpeningCards.slice(0, 6).join(', ')}], type=[${c.shotcraftTypographyCards.slice(0, 6).join(', ')}], transitions=[${c.shotcraftTransitionCards.slice(0, 6).join(', ')}].`
    );
  }

  applied.push('kinetic-typography', 'beat-sync-editing', 'ffmpeg-skill');

  // If raw skill snippets exist on disk, add compact direct guidance lines from hyperframes motion craft
  if (c.motionCraft) {
    const perfLine = c.motionCraft
      .split('\n')
      .find((l) => l.includes('Transitions with a cause') || l.includes('Zoom through'));
    if (perfLine) {
      lines.push('- Use motivated transitions: blur-swap, iris circle reveal, colour-flood ground switch, and whip pan.');
    }
  }

  return {
    appliedSkills: Array.from(new Set(applied)),
    directorMandate: lines.join('\n'),
  };
}
