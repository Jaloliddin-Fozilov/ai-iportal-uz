export interface CrawledSiteProfile {
  url: string;
  domain: string;
  title: string;
  description: string;
  headings: string[];
  keyText: string;
  ogImageUrl: string | null;
  logoImageUrl: string | null;
  heroImageDataUrl: string | null;
  logoDataUrl: string | null;
  contextBlock: string;
}

const CRAWLER_USER_AGENT = 'Mozilla/5.0 (compatible; iportal-bot/1.0; +https://ai.iportal.uz)';
const MAX_HERO_IMAGE_BYTES = Math.floor(2.5 * 1024 * 1024);
const MAX_LOGO_IMAGE_BYTES = 1 * 1024 * 1024;
const MAX_HTML_CHARS = 500_000;
const MAX_KEY_TEXT_CHARS = 950;
const MAX_CONTEXT_BLOCK_CHARS = 1150;

const SUPPORTED_TLDS =
  'uz|com|org|net|io|ai|dev|app|co|ru|kz|kg|tj|me|shop|store|pro|info|biz|edu|gov';

const HERO_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const LOGO_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

/**
 * Validates that a URL uses http/https and does not target localhost,
 * loopback, link-local, or private network ranges (SSRF protection).
 */
export function isSafePublicUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  let host = parsed.hostname.toLowerCase();
  if (!host) return false;

  // Strip IPv6 brackets and IPv4-mapped IPv6 prefix if present
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  if (host.startsWith('::ffff:')) {
    host = host.slice(7);
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }

  if (
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^fe80:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return false;
  }

  return true;
}

/**
 * Extracts up to 2 unique, safe public HTTP(S) URLs from a user prompt.
 * Matches both explicit https?:// URLs and bare domain names while ignoring email addresses.
 */
export function extractUrlsFromPrompt(text: string): string[] {
  if (!text || typeof text !== 'string') return [];

  const urlOrDomainRe = new RegExp(
    `(https?:\\/\\/[^\\s<>"'\`]+)|((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${SUPPORTED_TLDS})(?:\\/[^\\s<>"'\`]*)?)`,
    'gi'
  );

  const results: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = urlOrDomainRe.exec(text)) !== null) {
    const rawMatch = match[0];
    const isFullUrl = Boolean(match[1]);
    const matchIndex = match.index;

    // For bare domains, ensure we are not inside an email address or larger identifier
    if (!isFullUrl && matchIndex > 0) {
      const prevChar = text[matchIndex - 1];
      if (/[a-z0-9._%+\-@/]/i.test(prevChar)) {
        continue;
      }
    }

    const stripped = rawMatch.replace(/[.,;:!?)\]"']+$/g, '');
    if (!stripped) continue;

    const normalized = isFullUrl ? stripped : `https://${stripped}`;
    if (!isSafePublicUrl(normalized)) continue;

    let canonical: string;
    try {
      canonical = new URL(normalized).href;
    } catch {
      continue;
    }

    if (seen.has(canonical)) continue;
    seen.add(canonical);
    results.push(normalized);

    if (results.length >= 2) break;
  }

  return results;
}

function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  return str.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in named) return named[lower];
    if (lower.startsWith('#x')) {
      const code = parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (lower.startsWith('#')) {
      const code = parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return full;
  });
}

function cleanText(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts an attribute value from an HTML tag, parsing double-quoted and
 * single-quoted attributes separately so apostrophes inside double quotes
 * (e.g. Uzbek "O'zbekiston") are preserved intact.
 */
function extractAttr(tag: string, attrName: string): string | null {
  const dqMatch = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*"([^"]*)"`, 'i').exec(tag);
  if (dqMatch) return dqMatch[1];

  const sqMatch = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*'([^']*)'`, 'i').exec(tag);
  if (sqMatch) return sqMatch[1];

  return null;
}

function resolveSafeUrl(rel: string | null, baseUrl: string): string | null {
  if (!rel) return null;
  const trimmed = decodeHtmlEntities(rel).trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl).href;
    return isSafePublicUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function normalizeMimeType(rawContentType: string | null): string | null {
  if (!rawContentType) return null;
  const mime = rawContentType.split(';')[0].trim().toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  return mime;
}

function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function getRasterImageDimensions(
  buf: Buffer,
  mime: string
): { width: number; height: number } | null {
  // PNG IHDR: 8-byte signature (0x89504e47...), IHDR chunk width @ 16, height @ 20
  if (
    buf.length >= 24 &&
    (mime === 'image/png' || buf.readUInt32BE(0) === 0x89504e47)
  ) {
    if (buf.readUInt32BE(0) === 0x89504e47) {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }
    return null;
  }

  // JPEG SOF0/SOF1/SOF2 marker scan (0xFF 0xC0 / 0xC1 / 0xC2)
  if (
    buf.length >= 4 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    (mime === 'image/jpeg' || mime === 'image/jpg' || buf[2] === 0xff)
  ) {
    let offset = 2;
    while (offset + 3 < buf.length) {
      while (offset < buf.length && buf[offset] !== 0xff) offset++;
      while (offset < buf.length && buf[offset] === 0xff) offset++;
      if (offset >= buf.length) break;
      const marker = buf[offset];
      offset += 1;
      if (
        marker === 0xd8 ||
        marker === 0xd9 ||
        marker === 0x00 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        continue;
      }
      if (marker === 0xda) break; // SOS
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (offset + 7 <= buf.length) {
          const height = buf.readUInt16BE(offset + 3);
          const width = buf.readUInt16BE(offset + 5);
          if (width > 0 && height > 0) return { width, height };
        }
        break;
      }
      offset += segLen;
    }
    return null;
  }

  // WebP VP8 / VP8L / VP8X header
  if (
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      if (width > 0 && height > 0) return { width, height };
    } else if (
      chunk === 'VP8 ' &&
      buf[23] === 0x9d &&
      buf[24] === 0x01 &&
      buf[25] === 0x2a
    ) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
    } else if (chunk === 'VP8L' && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) return { width, height };
    }
    return null;
  }

  return null;
}

async function fetchImageAsDataUrl(
  imageUrl: string | null,
  maxBytes: number,
  allowedMimeTypes: Set<string>,
  options?: { minNonSvgBytes?: number; minRasterDimension?: number }
): Promise<string | null> {
  if (!imageUrl || !isSafePublicUrl(imageUrl)) return null;
  if (imageUrl.toLowerCase().split('?')[0].split('#')[0].endsWith('.ico')) return null;

  try {
    const res = await fetch(imageUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(3500),
      headers: {
        'User-Agent': CRAWLER_USER_AGENT,
      },
    });

    if (!res.ok) return null;
    if (res.url && !isSafePublicUrl(res.url)) return null;

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        return null;
      }
    }

    const headerMime = normalizeMimeType(res.headers.get('content-type'));
    if (headerMime === 'image/x-icon' || headerMime === 'image/vnd.microsoft.icon') {
      return null;
    }
    if (headerMime && headerMime !== 'application/octet-stream' && !allowedMimeTypes.has(headerMime)) {
      return null;
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > maxBytes) {
      return null;
    }

    const bytes = new Uint8Array(arrayBuf);
    let finalMime = headerMime && allowedMimeTypes.has(headerMime) ? headerMime : null;
    if (!finalMime) {
      const sniffed = detectImageMimeFromBytes(bytes);
      if (sniffed && allowedMimeTypes.has(sniffed)) {
        finalMime = sniffed;
      } else if (allowedMimeTypes.has('image/svg+xml') && imageUrl.toLowerCase().split('?')[0].endsWith('.svg')) {
        const prefix = new TextDecoder().decode(bytes.slice(0, 256)).trimStart();
        if (prefix.startsWith('<svg') || prefix.startsWith('<?xml')) {
          finalMime = 'image/svg+xml';
        }
      }
    }

    if (!finalMime) return null;

    const buf = Buffer.from(arrayBuf);
    if (finalMime !== 'image/svg+xml') {
      if (options?.minNonSvgBytes && buf.length < options.minNonSvgBytes) {
        return null;
      }
      if (options?.minRasterDimension) {
        const dims = getRasterImageDimensions(buf, finalMime);
        if (
          dims &&
          (dims.width < options.minRasterDimension || dims.height < options.minRasterDimension)
        ) {
          return null;
        }
      }
    }

    return `data:${finalMime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function extractHeadings(html: string): string[] {
  const headings: string[] = [];
  const seen = new Set<string>();
  const headingRe = /<h([123])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = headingRe.exec(html)) !== null && headings.length < 10) {
    const text = cleanText(match[2]).slice(0, 140);
    if (text.length < 2) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    headings.push(text);
  }

  return headings;
}

function extractKeyText(html: string): string {
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  const rawBody = bodyMatch ? bodyMatch[1] : html;

  const stripped = rawBody
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  return decodeHtmlEntities(stripped)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_KEY_TEXT_CHARS);
}

function buildContextBlock(params: {
  finalUrl: string;
  domain: string;
  title: string;
  description: string;
  headings: string[];
  keyText: string;
}): string {
  const lines = [
    `[SAYT MA'LUMOTLARI — ${params.finalUrl}]`,
    `Domen: ${params.domain}`,
    `Sarlavha: ${params.title}`,
    `Tavsif: ${params.description}`,
    `Asosiy bo'limlar: ${params.headings.slice(0, 8).join(' | ')}`,
    `Sayt mazmuni: ${params.keyText}`,
  ];
  return lines.join('\n').slice(0, MAX_CONTEXT_BLOCK_CHARS);
}

/**
 * Fetches and parses a public webpage to extract structured brand context,
 * metadata, headings, visible text, and optional hero/logo data URLs.
 */
export async function crawlWebsiteForContext(rawUrl: string): Promise<CrawledSiteProfile | null> {
  if (!isSafePublicUrl(rawUrl)) return null;

  try {
    const res = await fetch(rawUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent': CRAWLER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!res.ok) return null;

    const finalUrl = res.url || rawUrl;
    if (!isSafePublicUrl(finalUrl)) return null;

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      return null;
    }

    const rawHtml = (await res.text()).slice(0, MAX_HTML_CHARS);
    if (!rawHtml.trim()) return null;

    const parsedFinal = new URL(finalUrl);
    const domain = parsedFinal.hostname.replace(/^www\./i, '');

    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(rawHtml);
    const pageTitle = titleMatch ? cleanText(titleMatch[1]) : '';

    let metaDescription = '';
    let ogTitle = '';
    let ogDescription = '';
    let ogImageRaw: string | null = null;
    let twitterImageRaw: string | null = null;

    const metaTagRe = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    let metaMatch: RegExpExecArray | null;
    while ((metaMatch = metaTagRe.exec(rawHtml)) !== null) {
      const tag = metaMatch[0];
      const name = (extractAttr(tag, 'name') || '').toLowerCase();
      const property = (extractAttr(tag, 'property') || '').toLowerCase();
      const content = extractAttr(tag, 'content');
      if (!content) continue;

      if (name === 'description' && !metaDescription) {
        metaDescription = cleanText(content);
      } else if (property === 'og:title' && !ogTitle) {
        ogTitle = cleanText(content);
      } else if (property === 'og:description' && !ogDescription) {
        ogDescription = cleanText(content);
      } else if ((property === 'og:image' || property === 'og:image:url') && !ogImageRaw) {
        ogImageRaw = content;
      } else if ((name === 'twitter:image' || property === 'twitter:image') && !twitterImageRaw) {
        twitterImageRaw = content;
      }
    }

    const isIcoUrl = (href: string): boolean =>
      href.trim().toLowerCase().split('?')[0].split('#')[0].endsWith('.ico');
    const parseMaxIconSize = (sizesAttr: string | null): number | null => {
      if (!sizesAttr) return null;
      let maxDim: number | null = null;
      const dimRe = /(\d+)x(\d+)/gi;
      let m: RegExpExecArray | null;
      while ((m = dimRe.exec(sizesAttr)) !== null) {
        const w = Number(m[1]);
        const h = Number(m[2]);
        const d = Math.min(w, h);
        if (Number.isFinite(d) && d > 0) {
          maxDim = maxDim === null ? d : Math.max(maxDim, d);
        }
      }
      return maxDim;
    };

    let appleTouchIconRaw: string | null = null;
    let appleTouchBestSize = 0;
    let svgLinkIconRaw: string | null = null;
    let preferredIconRaw: string | null = null;
    let preferredIconBestSize = 0;

    const linkTagRe = /<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkTagRe.exec(rawHtml)) !== null) {
      const tag = linkMatch[0];
      const rel = (extractAttr(tag, 'rel') || '').toLowerCase();
      const href = extractAttr(tag, 'href');
      if (!rel || !href || isIcoUrl(href)) continue;

      const lowerHref = href.trim().toLowerCase().split('?')[0].split('#')[0];
      const size = parseMaxIconSize(extractAttr(tag, 'sizes'));

      if (/\bapple-touch-icon(?:-precomposed)?\b/.test(rel)) {
        if (size !== null && size < 120) continue;
        const score = size ?? 120;
        if (!appleTouchIconRaw || score > appleTouchBestSize) {
          appleTouchIconRaw = href;
          appleTouchBestSize = score;
        }
      } else if (/\bicon\b/.test(rel)) {
        if (lowerHref.endsWith('.svg')) {
          if (!svgLinkIconRaw) svgLinkIconRaw = href;
        } else if (lowerHref.endsWith('.png') || lowerHref.endsWith('.webp')) {
          if (size !== null && size < 120) continue;
          const score = size ?? 120;
          if (!preferredIconRaw || score > preferredIconBestSize) {
            preferredIconRaw = href;
            preferredIconBestSize = score;
          }
        }
      }
    }

    let imgLogoSvgRaw: string | null = null;
    let imgLogoRasterRaw: string | null = null;
    const imgTagRe = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgTagRe.exec(rawHtml)) !== null) {
      const tag = imgMatch[0];
      const src = extractAttr(tag, 'src') || extractAttr(tag, 'data-src');
      if (!src || src.startsWith('data:') || isIcoUrl(src)) continue;

      const cls = extractAttr(tag, 'class') || '';
      const idAttr = extractAttr(tag, 'id') || '';
      const alt = extractAttr(tag, 'alt') || '';
      if (!/\b(logo|brand)\b|logo/i.test(`${cls} ${idAttr} ${alt} ${src}`)) continue;

      const lowerSrc = src.trim().toLowerCase().split('?')[0].split('#')[0];
      if (lowerSrc.endsWith('.svg') && !imgLogoSvgRaw) {
        imgLogoSvgRaw = src;
      } else if (
        (lowerSrc.endsWith('.png') || lowerSrc.endsWith('.webp')) &&
        !imgLogoRasterRaw
      ) {
        imgLogoRasterRaw = src;
      }
    }

    const title = (pageTitle || ogTitle || domain).slice(0, 160);
    const description = (metaDescription || ogDescription || '').slice(0, 300);
    const headings = extractHeadings(rawHtml);
    const keyText = extractKeyText(rawHtml);

    const ogImageUrl = resolveSafeUrl(ogImageRaw || twitterImageRaw, finalUrl);
    const logoCandidateUrls = Array.from(
      new Set(
        [
          resolveSafeUrl(appleTouchIconRaw, finalUrl),
          resolveSafeUrl(imgLogoSvgRaw, finalUrl),
          resolveSafeUrl(svgLinkIconRaw, finalUrl),
          resolveSafeUrl(imgLogoRasterRaw, finalUrl),
          resolveSafeUrl(preferredIconRaw, finalUrl),
        ].filter((u): u is string => typeof u === 'string' && u.length > 0 && !isIcoUrl(u))
      )
    );

    const heroPromise = fetchImageAsDataUrl(
      ogImageUrl,
      MAX_HERO_IMAGE_BYTES,
      HERO_IMAGE_MIME_TYPES
    );
    const logoPromise = (async (): Promise<{ url: string | null; dataUrl: string | null }> => {
      for (const candidateUrl of logoCandidateUrls) {
        const dataUrl = await fetchImageAsDataUrl(
          candidateUrl,
          MAX_LOGO_IMAGE_BYTES,
          LOGO_IMAGE_MIME_TYPES,
          { minNonSvgBytes: 4000, minRasterDimension: 120 }
        );
        if (dataUrl) {
          return { url: candidateUrl, dataUrl };
        }
      }
      return { url: null, dataUrl: null };
    })();

    const [heroImageDataUrl, resolvedLogo] = await Promise.all([heroPromise, logoPromise]);
    const logoImageUrl = resolvedLogo.url;
    const logoDataUrl = resolvedLogo.dataUrl;

    const contextBlock = buildContextBlock({
      finalUrl,
      domain,
      title,
      description,
      headings,
      keyText,
    });

    return {
      url: finalUrl,
      domain,
      title,
      description,
      headings,
      keyText,
      ogImageUrl,
      logoImageUrl,
      heroImageDataUrl,
      logoDataUrl,
      contextBlock,
    };
  } catch {
    return null;
  }
}

/**
 * Extracts up to 2 URLs from a prompt and crawls them in parallel.
 */
export async function crawlUrlsInPrompt(prompt: string): Promise<CrawledSiteProfile[]> {
  const urls = extractUrlsFromPrompt(prompt);
  if (!urls.length) return [];

  const profiles = await Promise.all(urls.slice(0, 2).map((u) => crawlWebsiteForContext(u)));
  return profiles.filter((p): p is CrawledSiteProfile => p !== null);
}
