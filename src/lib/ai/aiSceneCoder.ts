import { masterRouter } from '../core/router';

export interface BespokeSvgSceneResult {
  layers: string[]; // 1 to 3 data:image/svg+xml;base64,... URIs (bgLayer, heroLayer, accentLayer)
  source: 'ai-svg' | 'fallback-svg';
}

const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 420;

const SHAPE_TAG_REGEX = /<(?:path|circle|rect|polygon|ellipse|line|polyline|text)\b/i;

/**
 * Sanitizes raw SVG markup by extracting the <svg> block, stripping unsafe tags/attributes/URLs,
 * ensuring valid xmlns and viewBox attributes, and verifying non-empty vector content.
 */
export function sanitizeSvgMarkup(
  rawSvg: string,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT
): string | null {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) {
    return null;
  }

  const svgMatch = rawSvg.match(/<svg\b[\s\S]*?<\/svg\s*>/i);
  if (!svgMatch) {
    return null;
  }

  let svg = svgMatch[0]
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/\s*>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/<foreignObject\b[^>]*\/\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\s+(?:xlink:)?href\s*=\s*(?:"\s*https?:[^"]*"|'\s*https?:[^']*')/gi, '');

  const openTagMatch = svg.match(/^<svg\b([^>]*)>/i);
  if (!openTagMatch) {
    return null;
  }

  let attrs = openTagMatch[1];

  if (!/\bxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(attrs)) {
    attrs = attrs.replace(/\s+xmlns\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    attrs = ` xmlns="http://www.w3.org/2000/svg"${attrs}`;
  }

  const viewBoxMatch = attrs.match(/\bviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const viewBoxVal = (viewBoxMatch?.[1] ?? viewBoxMatch?.[2] ?? '').trim();
  const hasValidViewBox =
    /^-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?[\s,]+\d+(?:\.\d+)?[\s,]+\d+(?:\.\d+)?$/.test(
      viewBoxVal
    );

  if (!hasValidViewBox) {
    attrs = attrs.replace(/\s+viewBox\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    attrs = `${attrs} viewBox="0 0 ${width} ${height}"`;
  }

  svg = svg.replace(/^<svg\b[^>]*>/i, `<svg${attrs}>`);

  const innerMatch = svg.match(/^<svg\b[^>]*>([\s\S]*)<\/svg\s*>$/i);
  if (!innerMatch) {
    return null;
  }

  const inner = innerMatch[1].trim();
  if (inner.length < 20 || !SHAPE_TAG_REGEX.test(inner)) {
    return null;
  }

  return svg;
}

/**
 * Encodes an SVG string into a base64 data URI.
 */
export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function safeColor(color: string | undefined, fallback: string): string {
  if (!color || typeof color !== 'string') return fallback;
  const cleaned = color.replace(/["'<>;&]/g, '').trim();
  return cleaned || fallback;
}

function wrapSvg(inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DEFAULT_WIDTH} ${DEFAULT_HEIGHT}" fill="none">${inner}</svg>`;
}

type TopicCategory = 'architecture' | 'tech' | 'finance' | 'travel' | 'editorial';

function detectTopicCategory(topic: string): TopicCategory {
  const t = topic.toLowerCase();
  if (
    /(?:samarkand|samarqand|bukhara|buxoro|khiva|xiva|registan|registon|architect|history|tarix|monument|obida|madrasa|mosque|masjid|dome|gumbaz|minaret|minora|palace|saroy|fortress|qal['ʻ‘’]?a|silk\s*road|ipak\s*yo)/i.test(
      t
    )
  ) {
    return 'architecture';
  }
  if (
    /(?:tech|artificial|\bai\b|code|kod|\bapp\b|ilova|saas|software|dastur|neural|neyro|cyber|\bapi\b|cloud|platform|startup|robot|server|frontend|backend)/i.test(
      t
    )
  ) {
    return 'tech';
  }
  if (
    /(?:finance|moliya|stats|statistika|business|biznes|growth|o['ʻ‘’]?sish|revenue|daromad|profit|foyda|chart|diagram|market|bozor|sales|savdo|invest|bank|\bkpi\b|\broi\b|economy|iqtisod)/i.test(
      t
    )
  ) {
    return 'finance';
  }
  if (
    /(?:travel|sayohat|map|xarita|route|yo['ʻ‘’]?nalish|city|shahar|tour|turizm|flight|parvoz|journey|compass|kompas|atlas|uzbekistan|o['ʻ‘’]?zbekiston|country|mamlakat)/i.test(
      t
    )
  ) {
    return 'travel';
  }
  return 'editorial';
}

function buildArchitectureLayers(accent: string, accentSoft: string, ink: string): [string, string, string] {
  const bg = wrapSvg(`
    <defs>
      <radialGradient id="archBgGlow" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.22" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
      </radialGradient>
      <pattern id="girihTile" width="80" height="80" patternUnits="userSpaceOnUse">
        <path d="M40 4 L52 28 L76 40 L52 52 L40 76 L28 52 L4 40 L28 28 Z" stroke="${accent}" stroke-width="1" stroke-opacity="0.22" />
        <rect x="22" y="22" width="36" height="36" transform="rotate(45 40 40)" stroke="${ink}" stroke-width="0.8" stroke-opacity="0.14" />
        <circle cx="40" cy="40" r="6" stroke="${accentSoft}" stroke-width="1" stroke-opacity="0.28" />
      </pattern>
    </defs>
    <circle cx="300" cy="210" r="195" fill="url(#archBgGlow)" />
    <rect x="40" y="30" width="520" height="360" rx="28" fill="url(#girihTile)" opacity="0.85" />
    <circle cx="300" cy="215" r="158" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.24" stroke-dasharray="6 8" />
    <circle cx="300" cy="215" r="185" stroke="${ink}" stroke-width="0.9" stroke-opacity="0.14" />
  `);

  const hero = wrapSvg(`
    <defs>
      <linearGradient id="domeGrad" x1="240" y1="88" x2="360" y2="215" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${accentSoft}" stop-opacity="0.95" />
        <stop offset="55%" stop-color="${accent}" stop-opacity="0.92" />
        <stop offset="100%" stop-color="${ink}" stop-opacity="0.85" />
      </linearGradient>
      <linearGradient id="portalGrad" x1="210" y1="185" x2="390" y2="355" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.32" />
        <stop offset="100%" stop-color="${ink}" stop-opacity="0.72" />
      </linearGradient>
    </defs>
    <!-- Base plinth -->
    <path d="M105 352 H495 L510 370 H90 Z" fill="${ink}" fill-opacity="0.24" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.5" />
    <!-- Left Minaret -->
    <rect x="142" y="148" width="32" height="204" rx="4" fill="${ink}" fill-opacity="0.36" stroke="${accent}" stroke-width="1.8" />
    <path d="M142 185 H174 M142 225 H174 M142 265 H174 M142 305 H174" stroke="${accentSoft}" stroke-width="1.4" stroke-opacity="0.75" />
    <path d="M138 148 L158 118 L178 148 Z" fill="${accent}" fill-opacity="0.88" stroke="${ink}" stroke-width="1.2" />
    <line x1="158" y1="118" x2="158" y2="102" stroke="${accentSoft}" stroke-width="2" />
    <!-- Right Minaret -->
    <rect x="426" y="148" width="32" height="204" rx="4" fill="${ink}" fill-opacity="0.36" stroke="${accent}" stroke-width="1.8" />
    <path d="M426 185 H458 M426 225 H458 M426 265 H458 M426 305 H458" stroke="${accentSoft}" stroke-width="1.4" stroke-opacity="0.75" />
    <path d="M422 148 L442 118 L462 148 Z" fill="${accent}" fill-opacity="0.88" stroke="${ink}" stroke-width="1.2" />
    <line x1="442" y1="118" x2="442" y2="102" stroke="${accentSoft}" stroke-width="2" />
    <!-- Ribbed Central Dome -->
    <path d="M236 184 C236 124 268 92 300 76 C332 92 364 124 364 184 Z" fill="url(#domeGrad)" stroke="${accentSoft}" stroke-width="2" />
    <path d="M300 76 V184 M276 88 C264 122 262 154 262 184 M324 88 C336 122 338 154 338 184" stroke="${ink}" stroke-width="1.2" stroke-opacity="0.45" />
    <rect x="242" y="180" width="116" height="18" rx="2" fill="${ink}" fill-opacity="0.5" stroke="${accent}" stroke-width="1.4" />
    <line x1="300" y1="76" x2="300" y2="54" stroke="${accentSoft}" stroke-width="2.4" />
    <!-- Main Pishtaq / Iwan Frame -->
    <rect x="200" y="198" width="200" height="154" rx="6" fill="url(#portalGrad)" stroke="${accent}" stroke-width="2" />
    <path d="M226 352 V264 C226 232 268 212 300 202 C332 212 374 232 374 264 V352 Z" fill="${ink}" fill-opacity="0.55" stroke="${accentSoft}" stroke-width="2" />
    <path d="M252 352 V282 C252 258 278 242 300 234 C322 242 348 258 348 282 V352 Z" fill="${accent}" fill-opacity="0.24" stroke="${accent}" stroke-width="1.5" />
    <circle cx="300" cy="218" r="7" fill="${accentSoft}" />
  `);

  const accentLayer = wrapSvg(`
    <defs>
      <radialGradient id="crescentGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${accentSoft}" stop-opacity="0.6" />
        <stop offset="100%" stop-color="${accentSoft}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle cx="486" cy="96" r="42" fill="url(#crescentGlow)" />
    <path d="M494 74 A22 22 0 1 0 506 112 A17 17 0 1 1 494 74 Z" fill="${accentSoft}" />
    <!-- Girih Floating Stars -->
    <path d="M114 96 L120 110 L134 116 L120 122 L114 136 L108 122 L94 116 L108 110 Z" fill="${accentSoft}" fill-opacity="0.9" />
    <path d="M300 38 L304 47 L313 51 L304 55 L300 64 L296 55 L287 51 L296 47 Z" fill="${accent}" />
    <path d="M518 228 L523 239 L534 244 L523 249 L518 260 L513 249 L502 244 L513 239 Z" fill="${accentSoft}" fill-opacity="0.82" />
    <circle cx="96" cy="242" r="4.5" fill="${accent}" fill-opacity="0.85" />
    <circle cx="526" cy="166" r="3.5" fill="${accentSoft}" fill-opacity="0.85" />
    <circle cx="192" cy="84" r="3" fill="${ink}" fill-opacity="0.6" />
  `);

  return [bg, hero, accentLayer];
}

function buildTechLayers(accent: string, accentSoft: string, ink: string): [string, string, string] {
  const bg = wrapSvg(`
    <defs>
      <radialGradient id="techGlow" cx="50%" cy="48%" r="52%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.24" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle cx="300" cy="210" r="190" fill="url(#techGlow)" />
    <!-- Perspective Circuit Grid -->
    <path d="M70 320 L170 230 H430 L530 320 M105 288 H495 M138 258 H462 M210 230 L150 340 M300 230 V340 M390 230 L450 340" stroke="${accent}" stroke-width="1.1" stroke-opacity="0.24" />
    <path d="M75 112 H185 L212 138 M525 112 H415 L388 138 M75 296 H150 L176 270 M525 296 H450 L424 270" stroke="${ink}" stroke-width="1.2" stroke-opacity="0.22" />
    <circle cx="75" cy="112" r="4" fill="${accent}" fill-opacity="0.5" />
    <circle cx="525" cy="112" r="4" fill="${accent}" fill-opacity="0.5" />
    <circle cx="75" cy="296" r="4" fill="${accentSoft}" fill-opacity="0.5" />
    <circle cx="525" cy="296" r="4" fill="${accentSoft}" fill-opacity="0.5" />
  `);

  const hero = wrapSvg(`
    <defs>
      <linearGradient id="uiPanel" x1="120" y1="88" x2="460" y2="332" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${ink}" stop-opacity="0.26" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.14" />
      </linearGradient>
      <linearGradient id="coreGrad" x1="355" y1="145" x2="465" y2="265" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${accentSoft}" />
        <stop offset="100%" stop-color="${accent}" />
      </linearGradient>
    </defs>
    <!-- Floating Glass UI Window -->
    <rect x="112" y="88" width="336" height="232" rx="18" fill="url(#uiPanel)" stroke="${accent}" stroke-width="1.8" stroke-opacity="0.7" />
    <line x1="112" y1="126" x2="448" y2="126" stroke="${ink}" stroke-width="1.2" stroke-opacity="0.24" />
    <circle cx="138" cy="107" r="5" fill="${accentSoft}" />
    <circle cx="156" cy="107" r="5" fill="${accent}" fill-opacity="0.75" />
    <circle cx="174" cy="107" r="5" fill="${ink}" fill-opacity="0.4" />
    <!-- Code / UI Bars -->
    <rect x="140" y="152" width="128" height="12" rx="6" fill="${accent}" fill-opacity="0.85" />
    <rect x="140" y="178" width="176" height="10" rx="5" fill="${ink}" fill-opacity="0.38" />
    <rect x="140" y="200" width="144" height="10" rx="5" fill="${accentSoft}" fill-opacity="0.55" />
    <rect x="140" y="222" width="162" height="10" rx="5" fill="${ink}" fill-opacity="0.3" />
    <rect x="140" y="256" width="88" height="32" rx="10" fill="${accent}" fill-opacity="0.3" stroke="${accentSoft}" stroke-width="1.5" />
    <rect x="242" y="256" width="88" height="32" rx="10" fill="${ink}" fill-opacity="0.22" stroke="${ink}" stroke-width="1.2" stroke-opacity="0.35" />
    <!-- Neural Core Overlay -->
    <circle cx="418" cy="212" r="66" fill="${ink}" fill-opacity="0.55" stroke="${accentSoft}" stroke-width="2" />
    <circle cx="418" cy="212" r="46" stroke="${accent}" stroke-width="1.5" stroke-dasharray="6 5" />
    <circle cx="418" cy="212" r="22" fill="url(#coreGrad)" />
    <path d="M418 166 V190 M418 234 V258 M372 212 H396 M440 212 H464 M386 180 L402 196 M434 228 L450 244 M450 180 L434 196 M402 228 L386 244" stroke="${accentSoft}" stroke-width="1.8" stroke-linecap="round" />
  `);

  const accentLayer = wrapSvg(`
    <!-- Status Pills & Orbit Dots -->
    <rect x="78" y="138" width="94" height="28" rx="14" fill="${ink}" fill-opacity="0.65" stroke="${accentSoft}" stroke-width="1.4" />
    <circle cx="96" cy="152" r="5" fill="${accentSoft}" />
    <rect x="110" y="148" width="46" height="8" rx="4" fill="${ink}" fill-opacity="0.5" />
    <rect x="424" y="84" width="102" height="28" rx="14" fill="${accent}" fill-opacity="0.24" stroke="${accent}" stroke-width="1.4" />
    <circle cx="442" cy="98" r="5" fill="${accent}" />
    <rect x="456" y="94" width="52" height="8" rx="4" fill="${accentSoft}" fill-opacity="0.7" />
    <circle cx="512" cy="212" r="6" fill="${accentSoft}" />
    <circle cx="334" cy="342" r="5" fill="${accent}" />
    <circle cx="136" cy="346" r="4" fill="${accentSoft}" fill-opacity="0.8" />
  `);

  return [bg, hero, accentLayer];
}

function buildFinanceLayers(accent: string, accentSoft: string, ink: string): [string, string, string] {
  const bg = wrapSvg(`
    <defs>
      <radialGradient id="finGlow" cx="55%" cy="45%" r="55%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.2" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle cx="320" cy="200" r="190" fill="url(#finGlow)" />
    <!-- Coordinate Grid -->
    <path d="M90 110 H510 M90 170 H510 M90 230 H510 M90 290 H510" stroke="${ink}" stroke-width="1" stroke-opacity="0.16" stroke-dasharray="5 6" />
    <path d="M130 85 V345 M215 85 V345 M300 85 V345 M385 85 V345 M470 85 V345" stroke="${ink}" stroke-width="1" stroke-opacity="0.12" />
    <path d="M90 345 H515" stroke="${accent}" stroke-width="1.8" stroke-opacity="0.48" />
  `);

  const hero = wrapSvg(`
    <defs>
      <linearGradient id="barGrad1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${accentSoft}" stop-opacity="0.85" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.28" />
      </linearGradient>
      <linearGradient id="barGrad2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.98" />
        <stop offset="100%" stop-color="${ink}" stop-opacity="0.45" />
      </linearGradient>
    </defs>
    <!-- Rising Isometric-Style Bar Columns -->
    <rect x="132" y="256" width="52" height="89" rx="10" fill="url(#barGrad1)" stroke="${accent}" stroke-width="1.4" />
    <rect x="212" y="214" width="52" height="131" rx="10" fill="url(#barGrad1)" stroke="${accent}" stroke-width="1.4" />
    <rect x="292" y="168" width="52" height="177" rx="10" fill="url(#barGrad2)" stroke="${accentSoft}" stroke-width="1.6" />
    <rect x="372" y="118" width="56" height="227" rx="10" fill="url(#barGrad2)" stroke="${accentSoft}" stroke-width="2" />
    <!-- Top Caps -->
    <path d="M372 128 L400 112 L428 128 L400 144 Z" fill="${accentSoft}" fill-opacity="0.9" />
    <!-- Curved Trend Arrow -->
    <path d="M124 232 C196 220 264 178 320 140 C362 112 406 94 468 78" stroke="${accentSoft}" stroke-width="4.5" stroke-linecap="round" />
    <path d="M446 68 L474 76 L456 100" stroke="${accentSoft}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
  `);

  const accentLayer = wrapSvg(`
    <!-- Glowing Milestone Badges -->
    <circle cx="158" cy="226" r="8" fill="${ink}" stroke="${accentSoft}" stroke-width="3" />
    <circle cx="238" cy="184" r="8" fill="${ink}" stroke="${accentSoft}" stroke-width="3" />
    <circle cx="318" cy="140" r="9" fill="${ink}" stroke="${accentSoft}" stroke-width="3" />
    <circle cx="474" cy="76" r="14" fill="${accent}" fill-opacity="0.32" stroke="${accentSoft}" stroke-width="2.5" />
    <circle cx="474" cy="76" r="5" fill="${accentSoft}" />
    <rect x="444" y="176" width="84" height="32" rx="16" fill="${ink}" fill-opacity="0.6" stroke="${accent}" stroke-width="1.4" />
    <path d="M462 196 L472 186 L480 193 L494 182" stroke="${accentSoft}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M108 112 L113 122 L123 127 L113 132 L108 142 L103 132 L93 127 L103 122 Z" fill="${accentSoft}" />
  `);

  return [bg, hero, accentLayer];
}

function buildTravelLayers(accent: string, accentSoft: string, ink: string): [string, string, string] {
  const bg = wrapSvg(`
    <!-- Topographic Contour Lines -->
    <path d="M40 160 C130 95 210 130 290 95 C380 56 475 82 560 138" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.25" />
    <path d="M35 215 C140 145 225 182 315 140 C405 98 490 135 568 188" stroke="${ink}" stroke-width="1.1" stroke-opacity="0.2" />
    <path d="M40 278 C155 215 245 250 340 205 C425 165 500 200 565 252" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.22" />
    <path d="M60 340 C175 288 265 316 365 276 C445 244 508 268 555 310" stroke="${accentSoft}" stroke-width="1" stroke-opacity="0.24" />
    <circle cx="445" cy="145" r="78" stroke="${accent}" stroke-width="1" stroke-opacity="0.18" stroke-dasharray="4 6" />
  `);

  const hero = wrapSvg(`
    <defs>
      <linearGradient id="pinGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${accentSoft}" />
        <stop offset="100%" stop-color="${accent}" />
      </linearGradient>
    </defs>
    <!-- Stylized Compass Rose -->
    <circle cx="152" cy="252" r="68" fill="${ink}" fill-opacity="0.28" stroke="${accent}" stroke-width="1.8" />
    <circle cx="152" cy="252" r="48" stroke="${accentSoft}" stroke-width="1" stroke-dasharray="4 4" />
    <polygon points="152,190 166,238 214,252 166,266 152,314 138,266 90,252 138,238" fill="${accent}" fill-opacity="0.32" stroke="${accentSoft}" stroke-width="1.5" />
    <polygon points="152,196 161,252 152,252" fill="${accentSoft}" />
    <circle cx="152" cy="252" r="7" fill="${ink}" stroke="${accentSoft}" stroke-width="2.5" />
    <!-- Dashed Route Path -->
    <path d="M188 240 C248 164 298 292 368 228 C412 188 438 158 474 138" stroke="${accentSoft}" stroke-width="3" stroke-dasharray="9 8" stroke-linecap="round" />
    <!-- Location Pins -->
    <path d="M364 176 C348 176 336 188 336 204 C336 226 364 252 364 252 C364 252 392 226 392 204 C392 188 380 176 364 176 Z" fill="url(#pinGrad)" stroke="${ink}" stroke-width="1.5" />
    <circle cx="364" cy="204" r="10" fill="${ink}" fill-opacity="0.72" />
    <path d="M474 84 C456 84 442 98 442 116 C442 142 474 172 474 172 C474 172 506 142 506 116 C506 98 492 84 474 84 Z" fill="url(#pinGrad)" stroke="${ink}" stroke-width="1.8" />
    <circle cx="474" cy="116" r="12" fill="${ink}" fill-opacity="0.78" />
  `);

  const accentLayer = wrapSvg(`
    <!-- Orbiting Plane & Waypoint Sparkles -->
    <g transform="translate(274 178) rotate(-22)">
      <path d="M-22 0 L24 -10 L10 0 L24 10 Z" fill="${accentSoft}" />
      <path d="M-8 -2 L2 -18 L8 -2 Z" fill="${accent}" />
    </g>
    <circle cx="474" cy="116" r="40" stroke="${accentSoft}" stroke-width="1.4" stroke-opacity="0.45" stroke-dasharray="5 6" />
    <circle cx="256" cy="212" r="5" fill="${accentSoft}" />
    <path d="M518 232 L523 243 L534 248 L523 253 L518 264 L513 253 L502 248 L513 243 Z" fill="${accentSoft}" />
    <path d="M110 112 L114 121 L123 125 L114 129 L110 138 L106 129 L97 125 L106 121 Z" fill="${accent}" />
  `);

  return [bg, hero, accentLayer];
}

function buildEditorialLayers(accent: string, accentSoft: string, ink: string): [string, string, string] {
  const bg = wrapSvg(`
    <defs>
      <radialGradient id="edGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.22" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle cx="300" cy="210" r="185" fill="url(#edGlow)" />
    <circle cx="300" cy="210" r="168" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.24" />
    <circle cx="300" cy="210" r="126" stroke="${ink}" stroke-width="1" stroke-opacity="0.18" stroke-dasharray="6 8" />
    <line x1="90" y1="335" x2="510" y2="85" stroke="${accentSoft}" stroke-width="1.1" stroke-opacity="0.22" />
  `);

  const hero = wrapSvg(`
    <defs>
      <linearGradient id="ribbonGrad" x1="150" y1="270" x2="450" y2="140" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${accent}" />
        <stop offset="100%" stop-color="${accentSoft}" />
      </linearGradient>
    </defs>
    <!-- Overlapping Rounded Editorial Frames -->
    <rect x="136" y="96" width="214" height="176" rx="22" fill="${ink}" fill-opacity="0.24" stroke="${accent}" stroke-width="1.8" stroke-opacity="0.7" />
    <rect x="248" y="142" width="218" height="182" rx="22" fill="${accent}" fill-opacity="0.16" stroke="${accentSoft}" stroke-width="1.8" stroke-opacity="0.85" />
    <!-- Diagonal Accent Ribbon -->
    <path d="M168 292 L434 128" stroke="url(#ribbonGrad)" stroke-width="26" stroke-linecap="round" stroke-opacity="0.82" />
    <!-- Focal Geometric Emblem -->
    <polygon points="300,144 352,210 300,276 248,210" fill="${ink}" fill-opacity="0.68" stroke="${accentSoft}" stroke-width="2.4" />
    <circle cx="300" cy="210" r="22" fill="${accent}" />
    <circle cx="300" cy="210" r="9" fill="${accentSoft}" />
  `);

  const accentLayer = wrapSvg(`
    <path d="M484 86 L490 100 L504 106 L490 112 L484 126 L478 112 L464 106 L478 100 Z" fill="${accentSoft}" />
    <path d="M114 296 L119 307 L130 312 L119 317 L114 328 L109 317 L98 312 L109 307 Z" fill="${accent}" />
    <circle cx="496" cy="288" r="14" stroke="${accentSoft}" stroke-width="2" />
    <rect x="92" y="138" width="44" height="10" rx="5" fill="${accentSoft}" fill-opacity="0.7" />
    <circle cx="212" cy="78" r="5" fill="${accent}" />
  `);

  return [bg, hero, accentLayer];
}

/**
 * Generates 3 topic-tailored base64 SVG layer URIs (bgLayer, heroLayer, accentLayer)
 * without external calls, used as a reliable fallback when AI SVG generation fails.
 */
export function buildFallbackTopicSvgLayers(params: {
  topic: string;
  accent: string;
  accentSoft: string;
  ink: string;
}): string[] {
  const accent = safeColor(params.accent, '#38bdf8');
  const accentSoft = safeColor(params.accentSoft, '#bae6fd');
  const ink = safeColor(params.ink, '#f8fafc');
  const category = detectTopicCategory(params.topic || '');

  let rawLayers: [string, string, string];
  switch (category) {
    case 'architecture':
      rawLayers = buildArchitectureLayers(accent, accentSoft, ink);
      break;
    case 'tech':
      rawLayers = buildTechLayers(accent, accentSoft, ink);
      break;
    case 'finance':
      rawLayers = buildFinanceLayers(accent, accentSoft, ink);
      break;
    case 'travel':
      rawLayers = buildTravelLayers(accent, accentSoft, ink);
      break;
    default:
      rawLayers = buildEditorialLayers(accent, accentSoft, ink);
      break;
  }

  return rawLayers.map((svg) => svgToDataUri(svg));
}

function parseAiSvgJson(rawContent: string): Record<string, unknown> | null {
  const cleaned = rawContent
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();

  const startIdx = cleaned.indexOf('{');
  const endIdx = cleaned.lastIndexOf('}');
  if (startIdx < 0 || endIdx <= startIdx) {
    return null;
  }

  const candidate = cleaned.slice(startIdx, endIdx + 1);
  try {
    const parsed: unknown = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Uses the AI router to generate bespoke multi-layered SVG scene illustrations
 * (bgSvg, heroSvg, accentSvg), sanitizes each layer, and falls back to topic-matched
 * procedural SVG layers if fewer than 2 valid AI layers are produced.
 */
export async function generateBespokeSvgSceneWithAI(params: {
  prompt: string;
  beatTitle: string;
  beatSubline: string;
  beatRole: string;
  beatArchetype: string;
  palette: {
    ground: string;
    groundAlt: string;
    ink: string;
    muted: string;
    accent: string;
    accentSoft: string;
  };
  webContext?: string;
}): Promise<BespokeSvgSceneResult> {
  const fallbackTopic = [
    params.prompt,
    params.beatTitle,
    params.beatSubline,
    params.beatRole,
    params.beatArchetype,
  ]
    .filter(Boolean)
    .join(' ');

  const fallback = (): BespokeSvgSceneResult => ({
    layers: buildFallbackTopicSvgLayers({
      topic: fallbackTopic,
      accent: params.palette.accent,
      accentSoft: params.palette.accentSoft,
      ink: params.palette.ink,
    }),
    source: 'fallback-svg',
  });

  const systemPrompt = `You are an Award-Winning Motion Illustrator (Vox / Kurzgesagt / Apple Keynote style).
Return STRICT JSON ONLY with this exact schema:
{ "bgSvg": "<svg ...>...</svg>", "heroSvg": "<svg ...>...</svg>", "accentSvg": "<svg ...>...</svg>" }

Rules:
- Every SVG MUST use xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" with a TRANSPARENT background (NO solid full-canvas <rect> fill covering 600x420!).
- Draw rich, clean, layered vector artwork using <path>, <circle>, <rect>, <polygon>, <defs><linearGradient> and the provided palette colors (accent, accentSoft, ink, muted).
- Create a UNIQUE visual metaphor for the exact beat subject (e.g. Registon arch/ribbed dome for Samarkand, Silk Road caravan or compass for Bukhara, fortress gate for Khiva, sleek glass UI mockup for SaaS/app, glowing rising bar chart for stats/finance).
- bgSvg: subtle atmospheric geometry, grids, or architectural pattern.
- heroSvg: bold centerpiece illustration anchored clearly inside 600x420.
- accentSvg: floating sparkles, badges, orbital highlights, or secondary motion accents.
- NO <script>, NO <foreignObject>, NO event handlers, NO external URLs, NO huge paragraphs of text inside the SVG.
- Output raw valid JSON only, without markdown fences or commentary.`;

  const userPrompt = `Prompt: ${params.prompt}
Beat Title: ${params.beatTitle}
Beat Subline: ${params.beatSubline}
Beat Role: ${params.beatRole}
Beat Archetype: ${params.beatArchetype}
Palette: ground=${params.palette.ground}, groundAlt=${params.palette.groundAlt}, ink=${params.palette.ink}, muted=${params.palette.muted}, accent=${params.palette.accent}, accentSoft=${params.palette.accentSoft}${
    params.webContext ? `\nWeb Context:\n${params.webContext.slice(0, 600)}` : ''
  }`;

  try {
    const res = await masterRouter.executeChat({
      model: 'iportal-ai-fast',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.45,
      max_tokens: 1800,
      stream: false,
      reasoning_effort: 'low',
    });

    const rawContent = res?.response?.choices?.[0]?.message?.content?.trim() || '';
    if (!rawContent) {
      return fallback();
    }

    const parsed = parseAiSvgJson(rawContent);
    if (!parsed) {
      return fallback();
    }

    const candidateKeys = ['bgSvg', 'heroSvg', 'accentSvg'] as const;
    const validLayers: string[] = [];

    for (const key of candidateKeys) {
      const rawLayer = parsed[key];
      if (typeof rawLayer !== 'string') continue;
      const sanitized = sanitizeSvgMarkup(rawLayer, DEFAULT_WIDTH, DEFAULT_HEIGHT);
      if (sanitized) {
        validLayers.push(svgToDataUri(sanitized));
      }
    }

    if (validLayers.length >= 2) {
      return {
        layers: validLayers,
        source: 'ai-svg',
      };
    }

    return fallback();
  } catch (err) {
    console.warn('[aiSceneCoder] AI SVG generation failed, using fallback layers:', err);
    return fallback();
  }
}
