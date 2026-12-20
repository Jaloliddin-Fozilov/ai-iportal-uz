import { fetchAIPhotoDataUri } from './codedVideoService';

const MAX_IMAGE_BYTES = 3_500_000;
const MEDIA_USER_AGENT = 'iportal-video-studio/1.0';

const UZBEK_FILLER_WORDS = new Set([
  'haqida',
  'video',
  'videos',
  'reels',
  'reel',
  'shablon',
  'tarixi',
  'tarix',
  'yarat',
  'yaratish',
  'tushuntir',
  'qisqa',
  'rolik',
  'slayd',
  'prezentatsiya',
  'uchun',
  'bilan',
  'ning',
  'nima',
  'qanday',
  'tayyorla',
  'yasab',
  'ber',
  'shorts',
  'tiktok',
  'instagram',
  'youtube',
  'klip',
  'animatsiya',
  'rasm',
  'rasmi',
  'foto',
]);

const DISALLOWED_IMAGE_EXT_RE = /\.(svg|pdf|ogg|ogv|oga|webm|tif|tiff|djvu)(\?|#|$)/i;
const VALID_IMAGE_EXT_RE = /\.(jpe?g|png|webp)(\?|#|$)/i;
const LOW_PRIORITY_IMAGE_RE =
  /(flag[_-]of|locator[_-]?map|[_-]map[_.]|coat[_-]of[_-]arms|emblem[_-]of|seal[_-]of|commons-logo|wiki[_-]?logo|symbol|icon|diagram|logo)/i;

const ICONIFY_PREFERRED_PREFIXES = ['fluent-emoji-flat:', 'solar:', 'lucide:', 'ph:', 'mdi:'] as const;

/**
 * Normalizes a free-form search prompt by stripping Uzbek/video filler words and capping length.
 */
function cleanMediaQuery(rawQuery: string): string {
  const normalized = rawQuery
    .replace(/['"`“”‘’«»()[\]{},.!?;:/\\|]+/g, ' ')
    .trim();

  if (!normalized) return '';

  const keptTokens = normalized
    .split(/\s+/)
    .filter((token) => token.length > 0 && !UZBEK_FILLER_WORDS.has(token.toLowerCase()));

  const joined = (keptTokens.length > 0 ? keptTokens.join(' ') : normalized).replace(/\s+/g, ' ').trim();
  return joined.slice(0, 90).trim();
}

function isAllowedImageUrl(url: string, mime?: string): boolean {
  if (!url || !url.startsWith('http')) return false;
  if (DISALLOWED_IMAGE_EXT_RE.test(url)) return false;
  if (mime) {
    const lowerMime = mime.toLowerCase();
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(lowerMime)) {
      return false;
    }
    return true;
  }
  return VALID_IMAGE_EXT_RE.test(url);
}

function normalizeImageMime(contentType: string | null, fallbackUrl: string): string | null {
  const raw = contentType?.split(';')[0]?.trim().toLowerCase() || '';
  if (raw === 'image/jpg') return 'image/jpeg';
  if (raw === 'image/jpeg' || raw === 'image/png' || raw === 'image/webp') return raw;
  if (raw.startsWith('image/') && !raw.includes('svg') && !raw.includes('tiff')) {
    return raw;
  }
  if (!raw) {
    if (/\.png(\?|#|$)/i.test(fallbackUrl)) return 'image/png';
    if (/\.webp(\?|#|$)/i.test(fallbackUrl)) return 'image/webp';
    if (/\.jpe?g(\?|#|$)/i.test(fallbackUrl)) return 'image/jpeg';
  }
  return null;
}

async function downloadImageAsDataUri(url: string, headers?: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': MEDIA_USER_AGENT,
        ...headers,
      },
    });
    if (!res.ok) return null;

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
        return null;
      }
    }

    const mime = normalizeImageMime(res.headers.get('content-type'), url);
    if (!mime) return null;

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      return null;
    }

    const buf = Buffer.from(arrayBuffer);
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

interface WikimediaCandidate {
  url: string;
  isLowPriority: boolean;
  order: number;
}

interface WikipediaPageResult {
  index?: number;
  title?: string;
  thumbnail?: {
    source?: string;
  };
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    mime?: string;
  }>;
}

interface WikimediaQueryResponse {
  query?: {
    pages?: Record<string, WikipediaPageResult>;
  };
}

async function fetchWikimediaJson(url: string): Promise<WikimediaQueryResponse | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': MEDIA_USER_AGENT,
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as WikimediaQueryResponse;
  } catch {
    return null;
  }
}

function collectWikipediaCandidates(data: WikimediaQueryResponse | null, baseOrder: number): WikimediaCandidate[] {
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  pages.sort((a, b) => (a.index ?? 999) - (b.index ?? 999));

  const out: WikimediaCandidate[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const thumbUrl = page.thumbnail?.source;
    if (!thumbUrl || !isAllowedImageUrl(thumbUrl)) continue;
    const descriptor = `${page.title || ''} ${thumbUrl}`;
    out.push({
      url: thumbUrl,
      isLowPriority: LOW_PRIORITY_IMAGE_RE.test(descriptor),
      order: baseOrder + i,
    });
  }
  return out;
}

function collectCommonsCandidates(data: WikimediaQueryResponse | null, baseOrder: number): WikimediaCandidate[] {
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  pages.sort((a, b) => (a.index ?? 999) - (b.index ?? 999));

  const out: WikimediaCandidate[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const candidateUrl = info.thumburl || info.url;
    if (!candidateUrl || !isAllowedImageUrl(candidateUrl, info.mime)) continue;
    const descriptor = `${page.title || ''} ${candidateUrl}`;
    out.push({
      url: candidateUrl,
      isLowPriority: LOW_PRIORITY_IMAGE_RE.test(descriptor),
      order: baseOrder + i,
    });
  }
  return out;
}

/**
 * Searches English/Uzbek Wikipedia pageimages and Wikimedia Commons in parallel and returns
 * the first valid photo encoded as a base64 data URI.
 */
export async function fetchWikimediaPhotoDataUri(query: string): Promise<string | null> {
  const cleanQ = cleanMediaQuery(query);
  if (!cleanQ) return null;

  const encoded = encodeURIComponent(cleanQ);
  const enWikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encoded}&gsrlimit=3&prop=pageimages&pithumbsize=1280&format=json&origin=*`;
  const uzWikiUrl = `https://uz.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encoded}&gsrlimit=3&prop=pageimages&pithumbsize=1280&format=json&origin=*`;
  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encoded}&gsrlimit=4&prop=imageinfo&iiprop=url|mime&iiurlwidth=1280&format=json&origin=*`;

  const [enData, uzData, commonsData] = await Promise.all([
    fetchWikimediaJson(enWikiUrl),
    fetchWikimediaJson(uzWikiUrl),
    fetchWikimediaJson(commonsUrl),
  ]);

  const candidates: WikimediaCandidate[] = [
    ...collectWikipediaCandidates(enData, 0),
    ...collectWikipediaCandidates(uzData, 100),
    ...collectCommonsCandidates(commonsData, 200),
  ];

  if (candidates.length === 0) return null;

  // Prefer real photographic subjects over flags, maps, and logos when both exist.
  candidates.sort((a, b) => {
    if (a.isLowPriority !== b.isLowPriority) {
      return a.isLowPriority ? 1 : -1;
    }
    return a.order - b.order;
  });

  const seenUrls = new Set<string>();
  for (const candidate of candidates) {
    if (seenUrls.has(candidate.url)) continue;
    seenUrls.add(candidate.url);
    const dataUri = await downloadImageAsDataUri(candidate.url);
    if (dataUri) return dataUri;
  }

  return null;
}

interface PexelsVideoFile {
  file_type?: string;
  link?: string;
  width?: number;
  height?: number;
  quality?: string;
}

interface PexelsVideoSearchResponse {
  videos?: Array<{
    video_files?: PexelsVideoFile[];
  }>;
}

interface PexelsPhotoSearchResponse {
  photos?: Array<{
    src?: {
      large2x?: string;
      large?: string;
    };
  }>;
}

function pickPexelsMp4Url(videos: PexelsVideoSearchResponse['videos']): string | null {
  if (!Array.isArray(videos) || videos.length === 0) return null;

  let fallbackMp4: string | null = null;
  for (const video of videos) {
    const files = Array.isArray(video.video_files) ? video.video_files : [];
    const mp4Files = files.filter(
      (file): file is PexelsVideoFile & { link: string } =>
        typeof file.link === 'string' &&
        file.link.length > 0 &&
        (file.file_type === 'video/mp4' || /\.mp4(\?|$)/i.test(file.link))
    );

    if (mp4Files.length === 0) continue;
    if (!fallbackMp4) fallbackMp4 = mp4Files[0].link;

    const hdMatch = mp4Files.find(
      (file) => typeof file.width === 'number' && file.width >= 720 && file.width <= 1920
    );
    if (hdMatch) return hdMatch.link;
  }

  return fallbackMp4;
}

/**
 * Searches Pexels stock videos first (returning an HD MP4 URL), then falls back to Pexels
 * stock photos encoded as a data URI. Returns null if PEXELS_API_KEY is unset or nothing matches.
 */
export async function fetchPexelsStockMedia(
  query: string,
  orientation: 'portrait' | 'landscape'
): Promise<{ videoUrl?: string; photoDataUrl?: string } | null> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) return null;

  const cleanQ = cleanMediaQuery(query);
  if (!cleanQ) return null;

  const encoded = encodeURIComponent(cleanQ);
  const authHeaders = { Authorization: apiKey };

  try {
    const videoRes = await fetch(
      `https://api.pexels.com/videos/search?query=${encoded}&orientation=${orientation}&per_page=3`,
      {
        signal: AbortSignal.timeout(4500),
        headers: authHeaders,
      }
    );
    if (videoRes.ok) {
      const videoData = (await videoRes.json()) as PexelsVideoSearchResponse;
      const videoUrl = pickPexelsMp4Url(videoData.videos);
      if (videoUrl) {
        return { videoUrl };
      }
    }
  } catch {
    // Fall through to Pexels photo search.
  }

  try {
    const photoRes = await fetch(
      `https://api.pexels.com/v1/search?query=${encoded}&orientation=${orientation}&per_page=3`,
      {
        signal: AbortSignal.timeout(4500),
        headers: authHeaders,
      }
    );
    if (!photoRes.ok) return null;

    const photoData = (await photoRes.json()) as PexelsPhotoSearchResponse;
    const photos = Array.isArray(photoData.photos) ? photoData.photos : [];
    for (const photo of photos) {
      const photoUrl = photo.src?.large2x || photo.src?.large;
      if (!photoUrl) continue;
      const photoDataUrl = await downloadImageAsDataUri(photoUrl);
      if (photoDataUrl) {
        return { photoDataUrl };
      }
    }
  } catch {
    return null;
  }

  return null;
}

interface IconifySearchResponse {
  icons?: string[];
}

function selectBestIconifyName(icons: string[]): string | null {
  if (icons.length === 0) return null;
  for (const prefix of ICONIFY_PREFERRED_PREFIXES) {
    const match = icons.find((icon) => icon.startsWith(prefix));
    if (match) return match;
  }
  return icons[0];
}

/**
 * Queries Iconify for an icon matching the query, tints currentColor with accentHex,
 * and returns an SVG data URI.
 */
export async function fetchIconifySvgDataUri(query: string, accentHex = '#10b981'): Promise<string | null> {
  const cleanQ = cleanMediaQuery(query);
  if (!cleanQ) return null;

  try {
    const searchRes = await fetch(
      `https://api.iconify.design/search?query=${encodeURIComponent(cleanQ)}&limit=5`,
      {
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!searchRes.ok) return null;

    const searchData = (await searchRes.json()) as IconifySearchResponse;
    const icons = Array.isArray(searchData.icons) ? searchData.icons : [];
    const chosen = selectBestIconifyName(icons);
    if (!chosen) return null;

    const sepIdx = chosen.indexOf(':');
    if (sepIdx <= 0 || sepIdx >= chosen.length - 1) return null;
    const prefix = chosen.slice(0, sepIdx);
    const name = chosen.slice(sepIdx + 1);

    const svgRes = await fetch(
      `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`,
      {
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!svgRes.ok) return null;

    let svg = await svgRes.text();
    if (!svg.includes('<svg')) return null;

    const safeAccent = /^#[0-9a-f]{3,8}$/i.test(accentHex.trim()) ? accentHex.trim() : '#10b981';
    svg = svg.replace(/currentColor/gi, safeAccent);
    if (!/xmlns=["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(svg)) {
      svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
  } catch {
    return null;
  }
}

/**
 * Searches Pixabay for an HD stock video clip (preferred) or high-res photo.
 */
export async function fetchPixabayStockMedia(
  query: string,
  orientation: 'portrait' | 'landscape'
): Promise<{ videoUrl?: string; photoDataUrl?: string } | null> {
  const apiKey = (process.env.PIXABAY_API_KEY || '').trim();
  if (!apiKey) return null;

  const cleanQ = cleanMediaQuery(query);
  if (!cleanQ) return null;

  const encoded = encodeURIComponent(cleanQ.slice(0, 80));

  try {
    const vidRes = await fetch(
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encoded}&per_page=5&safesearch=true`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (vidRes.ok) {
      const vidData = (await vidRes.json()) as {
        hits?: Array<{
          videos?: {
            large?: { url?: string; thumbnail?: string; width?: number; height?: number };
            medium?: { url?: string; thumbnail?: string; width?: number; height?: number };
            small?: { url?: string; thumbnail?: string; width?: number; height?: number };
          };
        }>;
      };
      for (const hit of vidData.hits || []) {
        const chosen = hit.videos?.medium?.url
          ? hit.videos.medium
          : hit.videos?.large?.url
          ? hit.videos.large
          : hit.videos?.small;
        if (chosen?.url) {
          const thumbUrl = chosen.thumbnail || hit.videos?.large?.thumbnail || hit.videos?.small?.thumbnail;
          const posterDataUrl = thumbUrl ? await downloadImageAsDataUri(thumbUrl) : null;
          return { videoUrl: chosen.url, ...(posterDataUrl ? { photoDataUrl: posterDataUrl } : {}) };
        }
      }
    }
  } catch {
    // Fall through to Pixabay photo search
  }

  try {
    const pxOrient = orientation === 'portrait' ? 'vertical' : 'horizontal';
    const imgRes = await fetch(
      `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encoded}&image_type=photo&orientation=${pxOrient}&per_page=5&safesearch=true`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!imgRes.ok) return null;
    const imgData = (await imgRes.json()) as {
      hits?: Array<{ largeImageURL?: string; webformatURL?: string }>;
    };
    for (const hit of imgData.hits || []) {
      const photoUrl = hit.largeImageURL || hit.webformatURL;
      if (!photoUrl) continue;
      const dataUri = await downloadImageAsDataUri(photoUrl);
      if (dataUri) return { photoDataUrl: dataUri };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Searches Unsplash for a high-resolution editorial photo and returns it as a base64 data URI.
 */
export async function fetchUnsplashPhotoDataUri(
  query: string,
  orientation: 'portrait' | 'landscape'
): Promise<string | null> {
  const accessKey = (process.env.UNSPLASH_ACCESS_KEY || '').trim();
  if (!accessKey) return null;

  const cleanQ = cleanMediaQuery(query);
  if (!cleanQ) return null;

  try {
    const res = await fetch(
      `https://api.unsplash.com/search/photos?query=${encodeURIComponent(cleanQ)}&orientation=${orientation}&per_page=4&content_filter=high`,
      {
        headers: {
          Authorization: `Client-ID ${accessKey}`,
          'Accept-Version': 'v1',
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{ urls?: { regular?: string; small?: string } }>;
    };
    for (const item of data.results || []) {
      const imgUrl = item.urls?.regular || item.urls?.small;
      if (!imgUrl) continue;
      const dataUri = await downloadImageAsDataUri(imgUrl);
      if (dataUri) return dataUri;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves real stock video/photo media for a video beat in priority order:
 * Wikimedia (exact real subjects) -> Pixabay HD video -> Pexels -> Unsplash photo -> Pixabay photo -> AI photo fallback.
 */
export async function fetchRealMediaForBeat(params: {
  query: string;
  fallbackPrompt: string;
  width: number;
  height: number;
  seed: number;
  preferRealPhoto?: boolean;
}): Promise<{
  imageDataUrl: string | null;
  videoUrl: string | null;
  source: 'pixabay-video' | 'pixabay-photo' | 'unsplash' | 'pexels-video' | 'pexels-photo' | 'wikimedia' | 'ai-photo' | 'none';
}> {
  const orientation: 'portrait' | 'landscape' = params.height > params.width ? 'portrait' : 'landscape';

  const pixabay = await fetchPixabayStockMedia(params.query, orientation);
  if (pixabay?.videoUrl) {
    return { imageDataUrl: pixabay.photoDataUrl || null, videoUrl: pixabay.videoUrl, source: 'pixabay-video' };
  }

  const pexels = await fetchPexelsStockMedia(params.query, orientation);
  if (pexels?.videoUrl) {
    return { imageDataUrl: null, videoUrl: pexels.videoUrl, source: 'pexels-video' };
  }

  if (params.preferRealPhoto !== false) {
    const wikimediaDataUrl = await fetchWikimediaPhotoDataUri(params.query);
    if (wikimediaDataUrl) {
      return { imageDataUrl: wikimediaDataUrl, videoUrl: null, source: 'wikimedia' };
    }
  }

  const unsplashDataUrl = await fetchUnsplashPhotoDataUri(params.query, orientation);
  if (unsplashDataUrl) {
    return { imageDataUrl: unsplashDataUrl, videoUrl: null, source: 'unsplash' };
  }

  if (pixabay?.photoDataUrl) {
    return { imageDataUrl: pixabay.photoDataUrl, videoUrl: null, source: 'pixabay-photo' };
  }

  if (pexels?.photoDataUrl) {
    return { imageDataUrl: pexels.photoDataUrl, videoUrl: null, source: 'pexels-photo' };
  }

  const aiDataUrl = await fetchAIPhotoDataUri(params.fallbackPrompt, params.width, params.height, params.seed);
  if (aiDataUrl) {
    return { imageDataUrl: aiDataUrl, videoUrl: null, source: 'ai-photo' };
  }

  return { imageDataUrl: null, videoUrl: null, source: 'none' };
}
