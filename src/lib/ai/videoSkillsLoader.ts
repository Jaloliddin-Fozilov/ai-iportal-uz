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
  threeJSCinematic: string;
  threeJSPostChain: string;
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

function safeReadSkillFile(parts: string[], maxChars = 2200): string {
  try {
    const fullPath = path.join(/*turbopackIgnore: true*/ getSkillsRoot(), ...parts);
    if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) return '';
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ fullPath, 'utf-8');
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
    motionCraft: safeReadSkillFile(['hyperframes', 'references', 'motion.md'], 2000),
    lookRules: safeReadSkillFile(['hyperframes', 'references', 'look.md'], 1500),
    soundRules: safeReadSkillFile(['hyperframes', 'references', 'sound.md'], 1200),
    launchRules: safeReadSkillFile(['hyperframes', 'references', 'types', 'launch.md'], 1400),
    verticalRules: safeReadSkillFile(['hyperframes', 'references', 'types', 'vertical.md'], 1200),
    threeDRules: safeReadSkillFile(['hyperframes', 'references', 'types', '3d.md'], 1200),
    threeJSCinematic: safeReadSkillFile(['threejs-cinematic-scenes', 'SKILL.md'], 1800),
    threeJSPostChain: safeReadSkillFile(['threejs-cinematic-scenes', 'references', 'post-chain.md'], 1400),
    artDirection: safeReadSkillFile(['motion-art-direction', 'SKILL.md'], 1600),
    animationPrinciples: safeReadSkillFile(['animation-principles', 'SKILL.md'], 1600),
    shotComposition: safeReadSkillFile(['shot-composition', 'SKILL.md'], 1600),
    logoAnimation: safeReadSkillFile(['logo-animation', 'SKILL.md'], 1400),
    kineticTypography: safeReadSkillFile(['kinetic-typography', 'SKILL.md'], 1400),
    colorMotion: safeReadSkillFile(['color-motion', 'SKILL.md'], 1400),
    beatSync: safeReadSkillFile(['beat-sync-editing', 'SKILL.md'], 1200),
    shotcraftOpeningCards: listShotCards('opening', 12),
    shotcraftTypographyCards: listShotCards('typography', 18),
    shotcraftTransitionCards: listShotCards('transition', 14),
  };

  globalForSkills.__iportalVideoSkillCache = cache;
  return cache;
}

export type AnimationSubPipeline = 'hyperframes-html' | 'coded-studio';

export interface SelectedSkillsSummary {
  appliedSkills: string[];
  subPipeline: AnimationSubPipeline;
  useCinematicThreeJS: boolean;
  directorMandate: string;
}

/**
 * Selects exact skills & animation sub-pipeline based on consumer prompt, aspect ratio,
 * 3D/cinematic signals, and attached logo/image role — all unified under Iportal Animation.
 */
export function selectVideoSkillsContext(intent: VideoConsumerIntent): SelectedSkillsSummary {
  const c = loadSkillCache();
  const promptLower = intent.directives.cleanedPrompt.toLowerCase();

  const wantsThreeJSCinematic = Boolean(
    intent.directives.wants3D ||
      intent.object3dHint ||
      intent.goalCategory === 'cinematic_story' ||
      intent.goalCategory === 'product_ui_showcase' ||
      /(?:\b3d\b|three\.?js|kosmos|planet|galaxy|shahar|city|crystal|olmos|architect|kiber|cyber|ai\b|futur|kinematograf|cinematic|kamera|camera)/i.test(
        promptLower
      )
  );

  // CAD vector wireframe sketching / long explainers (>35s) / explicit quiz or chart use Canvas/3D Studio;
  // rich commercial ads, brand/logo promos, product launches, stories & reels (<=35s) use HyperFrames HTML5+GSAP+ThreeJS!
  const isLongOrCadOrChart =
    intent.goalCategory === 'brand_identity_draft' ||
    intent.userImageRole === 'logo_cad_construction' ||
    intent.durationSec > 35 ||
    Boolean(intent.directives.factCount && intent.directives.factCount >= 5) ||
    /(?:diagramma|chart|grafik|quiz|savol[- ]?javob|\bvs\b|taqqosla|chizma|vektor|simmetriya|maket)/i.test(promptLower);

  const subPipeline: AnimationSubPipeline = isLongOrCadOrChart ? 'coded-studio' : 'hyperframes-html';

  const dynamicFirst: string[] = [];
  if (wantsThreeJSCinematic) dynamicFirst.push('threejs-cinematic-scenes');
  if (intent.userImageRole !== 'none') dynamicFirst.push('logo-animation');
  if (c.shotcraftOpeningCards.length || c.shotcraftTypographyCards.length) dynamicFirst.push('video-shotcraft');
  dynamicFirst.push('hyperframes', 'kinetic-typography', 'motion-art-direction', 'shot-composition', 'color-motion', 'animation-principles', 'beat-sync-editing', 'ffmpeg-skill');
  if (intent.aspectRatio === '9:16') dynamicFirst.push('hyperframes/vertical');
  if (intent.userImageRole === 'brand_logo_hero' || intent.userImageRole === 'logo_cad_construction') dynamicFirst.push('hyperframes/launch');

  const lines: string[] = [
    'APPLIED STUDIO SKILLS (Mandatory Craft Rules):',
    '1. MOTION ART DIRECTION & PRINCIPLES:',
    '- Arrive slow, leave clean: expo.out / power4.out for entrances, power3.in for exits (exits 40-50% shorter), power2.inOut for camera moves.',
    '- NEVER repeat the exact same slide-up card across every beat, and NEVER pulse settled titles (ShotCraft R1 >= 1.0s readability hold).',
    '- Three Motion Layers per beat: Hero (focal subject), Secondary (cards/chips staggered 40-80ms via R2), Ambient (3D atmosphere / radial glow).',
    '- Kinetic Text Craft: mix mask-rise (overflow:hidden baseline rise), blur-slide focus-pull, vertical slot-roll, and highlighter marker wipes.',
    '2. COLOR MOTION & THEME COHESION:',
    `- Match palette strictly to theme "${intent.themeId}" (${intent.tone}): 1 dominant ground + 1 vibrant high-contrast accent + tinted neutrals. NEVER switch an artisan/bakery/food theme to cold ocean blue!`,
  ];

  if (intent.aspectRatio === '9:16') {
    lines.push(
      '3. VERTICAL 9:16 SAFE-ZONE & HOOK:',
      '- Frame 0 MUST already display a vivid hook (never blank, never a bare corner box). Keep ALL text, logos, and buttons centered strictly inside 100% of the safe box (`max-width: 100%`, zero horizontal overflow or clipping!).',
      '- Bold display headings >= 46px, concise 2-5 word titles, 2.5-3.8s crisp beats.'
    );
  } else {
    lines.push(
      '3. LANDSCAPE/SQUARE COMPOSITION:',
      '- Balanced asymmetric or rule-of-thirds layout (33%/67%) with clean negative space inside 90%/80% safe zones.'
    );
  }

  if (intent.userImageRole !== 'none') {
    lines.push(
      '4. BRAND LOGO & PRODUCT REVEAL:',
      '- Showcase {{USER_LOGO}} cleanly centered with generous clearspace, spring settle (1.04 -> 1.00), and strong closing brand card (1.5-2.5s).'
    );
  }

  if (wantsThreeJSCinematic) {
    lines.push(
      '5. THREE.JS CINEMATIC SCENES SKILL (Michael Heina Playbook):',
      '- Golden-hour 13deg warm key light (1.0, 0.76, 0.47) behind hero + cool shadow rim + FogExp2 depth + ACESFilmic tone mapping + smooth camera push-in + soft-knee roughness (~0.54).',
      c.threeJSCinematic ? '- Cinematic Lens & Grade playbook loaded cleanly.' : ''
    );
  }

  if (c.shotcraftOpeningCards.length || c.shotcraftTypographyCards.length) {
    lines.push(
      `6. SHOT-CRAFT RECIPES: opening=[${c.shotcraftOpeningCards.slice(0, 6).join(', ')}], type=[${c.shotcraftTypographyCards.slice(0, 6).join(', ')}], transitions=[${c.shotcraftTransitionCards.slice(0, 6).join(', ')}].`
    );
  }

  return {
    appliedSkills: Array.from(new Set(dynamicFirst)),
    subPipeline,
    useCinematicThreeJS: wantsThreeJSCinematic,
    directorMandate: lines.filter(Boolean).join('\n'),
  };
}
