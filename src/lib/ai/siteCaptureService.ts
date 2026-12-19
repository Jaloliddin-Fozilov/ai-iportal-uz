import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { isSafePublicUrl } from './siteCrawlerService';

export interface WebsiteCaptureBundle {
  url: string;
  domain: string;
  desktopHeroDataUrl: string;
  desktopFullDataUrl: string;
  mobileFullDataUrl: string;
  capturedAt: number;
}

interface CacheEntry {
  bundle: WebsiteCaptureBundle;
  expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 20;
const BROWSER_IDLE_MS = 45_000;
const NAV_TIMEOUT_MS = 12_000;

const CHROMIUM_LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
];

const globalForSiteCapture = globalThis as unknown as {
  __iportalSiteCaptureBrowser?: Browser;
  __iportalSiteCaptureIdleTimer?: ReturnType<typeof setTimeout>;
  __iportalSiteCaptureQueue?: Promise<void>;
  __iportalSiteCaptureCache?: Map<string, CacheEntry>;
};

function getCache(): Map<string, CacheEntry> {
  if (!globalForSiteCapture.__iportalSiteCaptureCache) {
    globalForSiteCapture.__iportalSiteCaptureCache = new Map<string, CacheEntry>();
  }
  return globalForSiteCapture.__iportalSiteCaptureCache;
}

function normalizeAndValidateUrl(rawUrl: string): { url: string; domain: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//');
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  if (!isSafePublicUrl(candidate)) return null;

  try {
    const parsed = new URL(candidate);
    const domain = parsed.hostname.replace(/^www\./i, '');
    if (!domain) return null;
    return { url: parsed.href, domain };
  } catch {
    return null;
  }
}

function getCachedCapture(normalizedUrl: string): WebsiteCaptureBundle | null {
  const cache = getCache();
  const entry = cache.get(normalizedUrl);
  if (!entry) return null;

  if (Date.now() > entry.expiresAt) {
    cache.delete(normalizedUrl);
    return null;
  }

  // Refresh LRU order on cache hit
  cache.delete(normalizedUrl);
  cache.set(normalizedUrl, entry);
  return entry.bundle;
}

function setCachedCapture(normalizedUrl: string, bundle: WebsiteCaptureBundle): void {
  const cache = getCache();
  const now = Date.now();

  for (const [key, entry] of cache.entries()) {
    if (now > entry.expiresAt) {
      cache.delete(key);
    }
  }

  if (cache.has(normalizedUrl)) {
    cache.delete(normalizedUrl);
  }

  while (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }

  cache.set(normalizedUrl, {
    bundle,
    expiresAt: now + CACHE_TTL_MS,
  });
}

function clearBrowserIdleTimer(): void {
  if (globalForSiteCapture.__iportalSiteCaptureIdleTimer) {
    clearTimeout(globalForSiteCapture.__iportalSiteCaptureIdleTimer);
    globalForSiteCapture.__iportalSiteCaptureIdleTimer = undefined;
  }
}

function scheduleBrowserIdleClose(): void {
  clearBrowserIdleTimer();
  const timer = setTimeout(async () => {
    globalForSiteCapture.__iportalSiteCaptureIdleTimer = undefined;
    const browser = globalForSiteCapture.__iportalSiteCaptureBrowser;
    globalForSiteCapture.__iportalSiteCaptureBrowser = undefined;
    if (browser) {
      try {
        await browser.close();
      } catch {
        // Ignore close errors during idle shutdown
      }
    }
  }, BROWSER_IDLE_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  globalForSiteCapture.__iportalSiteCaptureIdleTimer = timer;
}

async function getSharedChromiumBrowser(): Promise<Browser> {
  clearBrowserIdleTimer();

  const existing = globalForSiteCapture.__iportalSiteCaptureBrowser;
  if (existing && existing.isConnected()) {
    return existing;
  }

  const browser = await chromium.launch({
    headless: true,
    args: CHROMIUM_LAUNCH_ARGS,
  });

  browser.once('disconnected', () => {
    if (globalForSiteCapture.__iportalSiteCaptureBrowser === browser) {
      globalForSiteCapture.__iportalSiteCaptureBrowser = undefined;
    }
  });

  globalForSiteCapture.__iportalSiteCaptureBrowser = browser;
  return browser;
}

/**
 * Serializes Playwright capture jobs through a strict concurrency-1 queue
 * so concurrent requests share a single headless Chromium instance.
 */
function enqueueCapture<T>(task: () => Promise<T>): Promise<T> {
  const previous = globalForSiteCapture.__iportalSiteCaptureQueue ?? Promise.resolve();
  const current = previous.then(
    () => task(),
    () => task()
  );
  globalForSiteCapture.__iportalSiteCaptureQueue = current.then(
    () => undefined,
    () => undefined
  );
  return current;
}

async function attachSsrfRouteGuard(context: BrowserContext): Promise<void> {
  await context.route('**/*', (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith('http://') || reqUrl.startsWith('https://')) {
      if (!isSafePublicUrl(reqUrl)) {
        return route.abort();
      }
    }
    return route.continue();
  });
}

async function hideIntrusiveCookieBanners(page: Page): Promise<void> {
  try {
    await page.evaluate(() => {
      const selectors = [
        '[id*="cookie" i]',
        '[class*="cookie" i]',
        '[id*="consent" i]',
        '[class*="consent" i]',
        '[aria-label*="cookie" i]',
        '[aria-label*="consent" i]',
        '#onetrust-banner-sdk',
        '.cc-window',
        '.fc-consent-root',
      ];
      for (const selector of selectors) {
        const nodes = document.querySelectorAll<HTMLElement>(selector);
        for (const el of nodes) {
          const style = window.getComputedStyle(el);
          if (style.position === 'fixed' || style.position === 'sticky') {
            const rect = el.getBoundingClientRect();
            const coversViewport = rect.width > 120 && rect.height > 40;
            if (coversViewport) {
              el.style.setProperty('display', 'none', 'important');
              el.style.setProperty('visibility', 'hidden', 'important');
            }
          }
        }
      }
    });
  } catch {
    // Non-critical cleanup; ignore evaluation failures
  }
}

async function measureScrollHeight(page: Page, fallbackHeight: number): Promise<number> {
  try {
    const h = await page.evaluate(() => {
      const doc = document.documentElement;
      const body = document.body;
      return Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
    });
    return typeof h === 'number' && Number.isFinite(h) && h > 0 ? Math.round(h) : fallbackHeight;
  } catch {
    return fallbackHeight;
  }
}

/**
 * Captures real desktop hero, desktop full-page, and mobile full-page JPEG data URLs
 * for a validated public website using a shared, idle-closing headless Chromium instance.
 */
export async function captureWebsiteShowcase(rawUrl: string): Promise<WebsiteCaptureBundle | null> {
  const normalized = normalizeAndValidateUrl(rawUrl);
  if (!normalized) return null;

  const cached = getCachedCapture(normalized.url);
  if (cached) return cached;

  try {
    return await enqueueCapture(async () => {
      const recheckedCache = getCachedCapture(normalized.url);
      if (recheckedCache) return recheckedCache;

      clearBrowserIdleTimer();
      let desktopCtx: BrowserContext | null = null;
      let mobileCtx: BrowserContext | null = null;

      try {
        const browser = await getSharedChromiumBrowser();

        // 1) Desktop capture (1280x800 hero + up to 2400px full scroll)
        desktopCtx = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          deviceScaleFactor: 1,
          ignoreHTTPSErrors: true,
        });
        await attachSsrfRouteGuard(desktopCtx);

        const desktopPage = await desktopCtx.newPage();
        await desktopPage.goto(normalized.url, {
          waitUntil: 'domcontentloaded',
          timeout: NAV_TIMEOUT_MS,
        });

        if (!isSafePublicUrl(desktopPage.url())) {
          return null;
        }

        await desktopPage.waitForTimeout(1100);
        await hideIntrusiveCookieBanners(desktopPage);

        const desktopHeroBuf = await desktopPage.screenshot({
          type: 'jpeg',
          quality: 84,
          clip: { x: 0, y: 0, width: 1280, height: 800 },
        });

        const desktopScrollH = await measureScrollHeight(desktopPage, 800);
        const fullH = Math.min(2400, Math.max(800, desktopScrollH));
        const desktopFullBuf = await desktopPage.screenshot({
          type: 'jpeg',
          quality: 78,
          clip: { x: 0, y: 0, width: 1280, height: fullH },
        });

        await desktopCtx.close().catch(() => {});
        desktopCtx = null;

        // 2) Mobile capture (390x844 @ 2x DPR, up to 1800px full scroll)
        mobileCtx = await browser.newContext({
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 2,
          isMobile: true,
          hasTouch: true,
          ignoreHTTPSErrors: true,
        });
        await attachSsrfRouteGuard(mobileCtx);

        const mobilePage = await mobileCtx.newPage();
        await mobilePage.goto(normalized.url, {
          waitUntil: 'domcontentloaded',
          timeout: NAV_TIMEOUT_MS,
        });

        if (!isSafePublicUrl(mobilePage.url())) {
          return null;
        }

        await mobilePage.waitForTimeout(1000);
        await hideIntrusiveCookieBanners(mobilePage);

        const mobileScrollH = await measureScrollHeight(mobilePage, 844);
        const mobH = Math.min(1800, Math.max(844, mobileScrollH));
        const mobileFullBuf = await mobilePage.screenshot({
          type: 'jpeg',
          quality: 80,
          clip: { x: 0, y: 0, width: 390, height: mobH },
        });

        const bundle: WebsiteCaptureBundle = {
          url: normalized.url,
          domain: normalized.domain,
          desktopHeroDataUrl: `data:image/jpeg;base64,${desktopHeroBuf.toString('base64')}`,
          desktopFullDataUrl: `data:image/jpeg;base64,${desktopFullBuf.toString('base64')}`,
          mobileFullDataUrl: `data:image/jpeg;base64,${mobileFullBuf.toString('base64')}`,
          capturedAt: Date.now(),
        };

        setCachedCapture(normalized.url, bundle);
        return bundle;
      } catch (err) {
        console.warn('[SiteCapture] Capture failed:', err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        if (desktopCtx) {
          await desktopCtx.close().catch(() => {});
        }
        if (mobileCtx) {
          await mobileCtx.close().catch(() => {});
        }
        scheduleBrowserIdleClose();
      }
    });
  } catch (err) {
    console.warn('[SiteCapture] Queue error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}
