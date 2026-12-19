import { LoadBalancer } from '@/lib/core/balancer';

export interface WebSearchResultItem {
  title: string;
  snippet: string;
  url: string;
  source: 'tavily' | 'serper' | 'duckduckgo' | 'wikipedia';
}

export interface WebSearchBundle {
  query: string;
  answerSummary: string;
  results: WebSearchResultItem[];
  contextBlock: string;
  fetchedAt: number;
}

function decodeHtmlEntities(str: string): string {
  return (str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanSearchQuery(raw: string): string {
  return (raw || '')
    .replace(/\[Attached (?:File|Document|Image)[^\]]*\][\s\S]*/i, '')
    .replace(
      /\b(?:reels|shorts|16:9|9:16|1:1|video\s*(?:yasab|yasa|qilib|qil|tayyorla|tayyorlab)?\s*ber?|klip|shablon|template|ssenariy|senariy|haqida|to['ʻ‘’]?g['ʻ‘’]?risida|yasab\s*ber|tayyorlab\s*ber|tahlil\s*qilib\s*ber|yozib\s*ber|aytib\s*ber|chiqarib\s*ber|qidirib\s*ber|topib\s*ber|ma['ʻ‘’]?lumot\s*ber)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

/**
 * Detects whether a chat prompt likely benefits from real-time web data
 * (current events, prices, exchange rates, statistics, facts, or explicit search requests).
 */
export function shouldAutoSearchForQuery(text: string): boolean {
  const clean = (text || '').trim();
  if (clean.length < 6 || clean.length > 500) return false;
  return /\b(?:qidir|izla|internet|web|google|tavily|bugun|hozir|kecha|so['ʻ‘’]?nggi|oxirgi|yangilik|xabar|narx|narxi|kurs|kursi|valyuta|dollar|ob-havo|prognoz|statistika|raqam|fakt|qancha|necha|qachon|kim|qayerda|2025|2026|2027|search|latest|news|price|rate|weather|stats|current)\b/i.test(
    clean
  );
}

function getEnvKeyList(pluralEnv: string, singularEnv: string): string[] {
  const combined = [process.env[pluralEnv] || '', process.env[singularEnv] || '']
    .join(',')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  return Array.from(new Set(combined));
}

let tavilyCursor = 0;
let serperCursor = 0;

async function searchTavily(query: string): Promise<WebSearchBundle | null> {
  const keys = getEnvKeyList('TAVILY_API_KEYS', 'TAVILY_API_KEY');
  if (!keys.length) return null;
  const startIdx = tavilyCursor++ % keys.length;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const apiKey = keys[(startIdx + attempt) % keys.length];
    try {
      const { response: res } = await LoadBalancer.executeFetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: 'basic',
          include_answer: true,
          max_results: 5,
        }),
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        answer?: string;
        results?: Array<{ title?: string; content?: string; url?: string }>;
      };
      const results: WebSearchResultItem[] = (data.results || [])
        .filter((r) => r.title && r.content)
        .slice(0, 5)
        .map((r) => ({
          title: String(r.title).trim(),
          snippet: String(r.content).trim().slice(0, 320),
          url: String(r.url || ''),
          source: 'tavily',
        }));
      if (results.length || data.answer) {
        return formatBundle(query, data.answer || '', results);
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function searchSerper(query: string): Promise<WebSearchBundle | null> {
  const keys = getEnvKeyList('SERPER_API_KEYS', 'SERPER_API_KEY');
  if (!keys.length) return null;
  const startIdx = serperCursor++ % keys.length;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const apiKey = keys[(startIdx + attempt) % keys.length];
    try {
      const { response: res } = await LoadBalancer.executeFetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': apiKey,
        },
        body: JSON.stringify({ q: query, num: 5 }),
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        answerBox?: { snippet?: string; answer?: string };
        organic?: Array<{ title?: string; snippet?: string; link?: string }>;
      };
      const results: WebSearchResultItem[] = (data.organic || [])
        .filter((r) => r.title && r.snippet)
        .slice(0, 5)
        .map((r) => ({
          title: String(r.title).trim(),
          snippet: String(r.snippet).trim().slice(0, 320),
          url: String(r.link || ''),
          source: 'serper',
        }));
      const answer = data.answerBox?.answer || data.answerBox?.snippet || '';
      if (results.length || answer) {
        return formatBundle(query, answer, results);
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function searchDuckDuckGoHtml(query: string): Promise<WebSearchResultItem[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(4200),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const items: WebSearchResultItem[] = [];
    const blockRe =
      /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(html)) !== null && items.length < 5) {
      const rawUrl = m[1] || '';
      const title = decodeHtmlEntities(m[2]);
      const snippet = decodeHtmlEntities(m[3]);
      let cleanUrl = rawUrl;
      const uddgMatch = rawUrl.match(/[?&]uddg=([^&]+)/);
      if (uddgMatch) {
        try {
          cleanUrl = decodeURIComponent(uddgMatch[1]);
        } catch {}
      }
      if (title && snippet) {
        items.push({
          title: title.slice(0, 140),
          snippet: snippet.slice(0, 320),
          url: cleanUrl,
          source: 'duckduckgo',
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoInstant(query: string): Promise<WebSearchResultItem[]> {
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
    };
    const items: WebSearchResultItem[] = [];
    if (data.AbstractText) {
      items.push({
        title: data.Heading || query,
        snippet: data.AbstractText.slice(0, 320),
        url: data.AbstractURL || 'https://duckduckgo.com',
        source: 'duckduckgo',
      });
    }
    for (const topic of data.RelatedTopics || []) {
      if (items.length >= 3) break;
      if (topic?.Text) {
        items.push({
          title: topic.Text.split(' - ')[0]?.slice(0, 100) || query,
          snippet: topic.Text.slice(0, 260),
          url: topic.FirstURL || 'https://duckduckgo.com',
          source: 'duckduckgo',
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function searchWikipedia(query: string, lang: 'uz' | 'en' = 'uz'): Promise<WebSearchResultItem[]> {
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=3&utf8=1&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'iportal-studio/1.0' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
    };
    return (data.query?.search || [])
      .filter((s) => s.title && s.snippet)
      .map((s) => ({
        title: String(s.title),
        snippet: decodeHtmlEntities(String(s.snippet)).slice(0, 300),
        url: `https://${lang}.wikipedia.org/?curid=${s.pageid || ''}`,
        source: 'wikipedia' as const,
      }));
  } catch {
    return [];
  }
}

function formatBundle(query: string, answerSummary: string, results: WebSearchResultItem[]): WebSearchBundle {
  const deduped: WebSearchResultItem[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    const key = `${r.title.toLowerCase().slice(0, 40)}|${r.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(r);
  }
  const top = deduped.slice(0, 6);
  const lines: string[] = [];
  if (answerSummary) {
    lines.push(`Qisqa javob: ${answerSummary.slice(0, 450)}`);
  }
  top.forEach((r, idx) => {
    lines.push(`[${idx + 1}] ${r.title}: ${r.snippet} (${r.url})`);
  });
  return {
    query,
    answerSummary: answerSummary || (top[0]?.snippet ?? ''),
    results: top,
    contextBlock: lines.join('\n').slice(0, 2400),
    fetchedAt: Date.now(),
  };
}

/**
 * Searches the web for real-time factual data (numbers, dates, routes, specs, news)
 * using Tavily / Serper if configured, or zero-config DuckDuckGo + Wikipedia in parallel.
 */
export async function searchWebForData(rawQuery: string): Promise<WebSearchBundle | null> {
  const query = cleanSearchQuery(rawQuery);
  if (!query || query.length < 3) return null;

  const tavily = await searchTavily(query);
  if (tavily && tavily.results.length > 0) return tavily;

  const serper = await searchSerper(query);
  if (serper && serper.results.length > 0) return serper;

  const [ddgHtml, ddgInstant, wikiUz, wikiEn] = await Promise.all([
    searchDuckDuckGoHtml(query),
    searchDuckDuckGoInstant(query),
    searchWikipedia(query, 'uz'),
    searchWikipedia(query, 'en'),
  ]);

  const combined = [...ddgHtml, ...ddgInstant, ...wikiUz, ...wikiEn];
  if (!combined.length) return null;

  return formatBundle(query, ddgInstant[0]?.snippet || combined[0]?.snippet || '', combined);
}
