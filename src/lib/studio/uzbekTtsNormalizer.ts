/**
 * Uzbek TTS Text Normalizer
 * Converts numbers, percentages, currencies, ordinals, ranges, times, and symbols
 * into natural spoken Uzbek words so neural TTS (Gapiring Edge/Large) pronounces
 * them cleanly without garbling.
 */

const ONES = ['', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const TENS = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];
const SCALES = ['', 'ming', 'million', 'milliard', 'trillion'];

export function intToUzbekWords(num: number): string {
  if (!Number.isFinite(num)) return '';
  if (num < 0) return `minus ${intToUzbekWords(Math.abs(num))}`;
  const n = Math.floor(num);
  if (n === 0) return 'nol';

  const parts: string[] = [];
  let rem = n;
  let scaleIdx = 0;

  while (rem > 0 && scaleIdx < SCALES.length) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      const h = Math.floor(chunk / 100);
      const t = Math.floor((chunk % 100) / 10);
      const o = chunk % 10;
      const words: string[] = [];
      if (h > 0) {
        words.push(h === 1 ? 'yuz' : `${ONES[h]} yuz`);
      }
      if (t > 0) words.push(TENS[t]);
      if (o > 0) words.push(ONES[o]);
      if (SCALES[scaleIdx]) words.push(SCALES[scaleIdx]);
      parts.unshift(words.join(' '));
    }
    rem = Math.floor(rem / 1000);
    scaleIdx++;
  }

  return parts.join(' ').trim();
}

export function toUzbekOrdinal(num: number): string {
  const base = intToUzbekWords(num);
  if (!base) return '';
  const lastChar = base[base.length - 1];
  const endsWithVowel = 'aeiou'.includes(lastChar);
  // Avoid double 'i' on words ending in 'i' (ikki -> ikkinchi, olti -> oltinchi, yetti -> yettinchi)
  if (endsWithVowel) return `${base}nchi`;
  return `${base}inchi`;
}

function decimalStringToUzbek(raw: string): string {
  const clean = raw.replace(/\s+/g, '');
  // Thousand-separated integer like 1,000,000 or 100,000
  if (/^\d{1,3}(,\d{3})+$/.test(clean)) {
    return intToUzbekWords(Number(clean.replace(/,/g, '')));
  }
  const normalized = clean.replace(',', '.');
  const dotIdx = normalized.indexOf('.');
  if (dotIdx === -1) {
    if (normalized.length > 12) {
      return Array.from(normalized)
        .map((d) => intToUzbekWords(Number(d)))
        .join(' ');
    }
    return intToUzbekWords(Number(normalized));
  }

  const intPart = normalized.slice(0, dotIdx) || '0';
  const fracPart = normalized.slice(dotIdx + 1).replace(/0+$/, '');
  const intWords = intToUzbekWords(Number(intPart));
  if (!fracPart) return intWords;

  // Read leading zeros in fraction explicitly (e.g. 1.05 -> bir butun nol besh)
  const leadingZeros = fracPart.match(/^0+/)?.[0] || '';
  const zeroWords = leadingZeros
    ? Array.from(leadingZeros)
        .map(() => 'nol')
        .join(' ') + ' '
    : '';
  const restFrac = fracPart.slice(leadingZeros.length);
  const fracWords = restFrac ? intToUzbekWords(Number(restFrac)) : '';
  return `${intWords} butun ${zeroWords}${fracWords}`.trim();
}

export interface UzbekTtsNormalizeOptions {
  forEdgeNeural?: boolean;
  phoneticizeForeign?: boolean;
}

const SUFFIXED_FOREIGN_RULES: ReadonlyArray<[RegExp, string]> = [
  [/\bAI['ʻʼ]?(da|dan|ga|ni|ning|lar|siz|li)\b/g, 'ey-ay'],
  [/\bai['ʻʼ](da|dan|ga|ni|ning|lar|siz|li)\b/g, 'ey-ay'],
  [/\bYouTube['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'yutyub'],
  [/\bChatGPT['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'chat ji-pi-ti'],
  [/\bReels['ʻʼ]?(da|dan|ga|ni|ning|lar)\b/gi, 'rils'],
  [/\biPhone['ʻʼ]?(da|dan|ga|ni|ning|lar)\b/gi, 'ayfon'],
  [/\bGoogle['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'gugl'],
  [/\bApple['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'epl'],
  [/\bSaaS['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'saas'],
  [/\bAPI['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'ey-pi-ay'],
  [/\bGPU['ʻʼ]?(da|dan|ga|ni|ning)\b/gi, 'ji-pi-yu'],
];

const FOREIGN_WORD_RULES: ReadonlyArray<[RegExp, string]> = [
  [/\bOpenAI\b/gi, 'open ey ay'],
  [/\bChatGPT\b/gi, 'chat ji pi ti'],
  [/\bYouTube\b/gi, 'yutyub'],
  [/\biPortal\b/gi, 'ay portal'],
  [/\biPhone\b/gi, 'ayfon'],
  [/\bGoogle\b/gi, 'gugl'],
  [/\bApple\b/gi, 'epl'],
  [/\bReels\b/gi, 'rils'],
  [/\bShorts\b/gi, 'shorts'],
  [/\bCloud\b/gi, 'klaud'],
  [/\bDesign\b/gi, 'dizayn'],
  [/\bStudio\b/gi, 'studio'],
  [/\bPremium\b/gi, 'premium'],
  [/\bStartup\b/gi, 'startap'],
  [/\bMarketing\b/gi, 'marketing'],
  [/\bSoftware\b/gi, 'softver'],
  [/\bVideo\b/gi, 'video'],
  [/\bAudio\b/gi, 'audio'],
  [/\bPhoto\b/gi, 'foto'],
  [/\bSaaS\b/gi, 'saas'],
  [/\bAPI\b/gi, 'ey pi ay'],
  [/\bGPU\b/gi, 'ji pi yu'],
  [/\bCPU\b/gi, 'si pi yu'],
  [/\bMP4\b/gi, "em pi to'rt"],
  [/\bSEO\b/gi, 'es i o'],
  [/\bSMM\b/gi, 'es em em'],
  [/\bAI\b/g, 'ey ay'],
  [/\bHD\b/gi, 'eych di'],
  [/\bUI\b/gi, 'yu ay'],
  [/\bUX\b/gi, 'yu eks'],
  [/\bIT\b/g, 'ay ti'],
  [/\bPro\b/gi, 'pro'],
];

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'x',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: "'",
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ў: "o'",
  қ: 'q',
  ғ: "g'",
  ҳ: 'h',
};

function expandUzDomains(text: string): string {
  return text.replace(
    /\b(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)\.uz(['ʻʼ]?(?:da|dan|ga|ni|ning|lar|siz|li))?\b/gi,
    (_, host: string, suffix?: string) => {
      const spokenHost = host.replace(/\./g, ' nuqta ');
      const cleanSuffix = suffix ? suffix.replace(/^['ʻʼ]/, '').toLowerCase() : '';
      return `${spokenHost} nuqta uz${cleanSuffix}`;
    }
  );
}

/** Transliterates Uzbek-suffixed foreign brands/acronyms (e.g. AI'ning, YouTube'da) into natural Uzbek phonetics. */
export function phoneticizeUzbekSuffixedForeign(text: string): string {
  let out = text;
  for (const [pattern, stem] of SUFFIXED_FOREIGN_RULES) {
    out = out.replace(pattern, (_, suffix: string) => `${stem}${suffix.toLowerCase()}`);
  }
  return out;
}

function transliterateCyrillicToUzbekLatin(text: string): string {
  return text.replace(/[\u0400-\u04FF]+/g, (word) => {
    const chars = Array.from(word);
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      const lower = chars[i].toLowerCase();
      if (lower === 'е') {
        const prev = i > 0 ? chars[i - 1].toLowerCase() : '';
        const isAfterConsonant = i > 0 && !'аеёиоуыэюяъьў'.includes(prev);
        out += isAfterConsonant ? 'e' : 'ye';
      } else if (lower in CYRILLIC_MAP) {
        out += CYRILLIC_MAP[lower];
      }
    }
    return out;
  });
}

/** Transliterates standalone English terms/acronyms and Cyrillic words into readable Uzbek-Latin phonetics for monolingual Gapiring TTS. */
export function phoneticizeForeign(text: string): string {
  let out = text;
  for (const [pattern, replacement] of FOREIGN_WORD_RULES) {
    out = out.replace(pattern, replacement);
  }
  return transliterateCyrillicToUzbekLatin(out);
}

export function normalizeUzbekTextForTts(input: string, options?: UzbekTtsNormalizeOptions): string {
  if (!input) return '';

  // Strip invisible zero-width / formatting chars and normalize all Unicode spaces to ASCII space
  let text = input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\t\r\n]+/g, ' ');

  // Preserve Gapiring event tags like [pause], [laugh], [breath], [sigh]
  const tags: string[] = [];
  text = text.replace(/\[(laugh|pause|breath|sigh)\]/g, (m) => {
    const idx = tags.length;
    tags.push(m);
    return ` __GAP_TAG_${idx}__ `;
  });

  // Normalize apostrophes
  text = text.replace(/[ʼʻ‘’‛′`]/g, "'");

  // Join space-separated thousands (e.g. "1 500 000" -> "1500000")
  text = text.replace(/\b(\d{1,3}(?:\s\d{3})+)\b/g, (m) => m.replace(/\s+/g, ''));

  // Expand bare .uz domains before numeric/symbol normalization
  text = expandUzDomains(text);

  // Common unit/tech expressions before generic numbers
  text = text.replace(/\b24\/7\b/g, "yigirma to'rt soat, yetti kun");
  text = text.replace(/\b4[Kk]\b/g, "to'rt ka");
  text = text.replace(/\b8[Kk]\b/g, 'sakkiz ka');
  text = text.replace(/\b1080[pP]\b/g, 'ming sakson pi');
  text = text.replace(/\b720[pP]\b/g, 'yetti yuz yigirma pi');
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*(?:FPS|fps)\b/g, (_, n) => `${decimalStringToUzbek(n)} kadr`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*°\s*[Cc]\b/g, (_, n) => `${decimalStringToUzbek(n)} daraja selsiy`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*°/g, (_, n) => `${decimalStringToUzbek(n)} daraja`);

  // Time like 14:30 or 09:05
  text = text.replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => {
    const hh = intToUzbekWords(Number(h));
    const mm = Number(m) === 0 ? "nol nol" : Number(m) < 10 ? `nol ${intToUzbekWords(Number(m))}` : intToUzbekWords(Number(m));
    return `${hh} ${mm}`;
  });

  // Compact numbers with K/M/B (e.g. $1.5M, 500K, 2B)
  text = text.replace(
    /(\$)?\b(\d+(?:[.,]\d+)?)\s*([KMB])\b/g,
    (_, dollar, num, unit: string) => {
      const scale = unit === 'K' ? 'ming' : unit === 'M' ? 'million' : 'milliard';
      return `${decimalStringToUzbek(num)} ${scale}${dollar ? ' dollar' : ''}`;
    }
  );

  // Currencies: $100, 100$, €50, 50€, ₽500, 500₽
  text = text.replace(/\$\s*(\d+(?:[.,]\d+)?)/g, (_, n) => `${decimalStringToUzbek(n)} dollar`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*\$/g, (_, n) => `${decimalStringToUzbek(n)} dollar`);
  text = text.replace(/€\s*(\d+(?:[.,]\d+)?)/g, (_, n) => `${decimalStringToUzbek(n)} yevro`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*€/g, (_, n) => `${decimalStringToUzbek(n)} yevro`);
  text = text.replace(/₽\s*(\d+(?:[.,]\d+)?)/g, (_, n) => `${decimalStringToUzbek(n)} rubl`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*₽/g, (_, n) => `${decimalStringToUzbek(n)} rubl`);

  // Percentage ranges: 10-15%, 10–20%
  text = text.replace(
    /(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)\s*%/g,
    (_, a, b) => `${decimalStringToUzbek(a)} dan ${decimalStringToUzbek(b)} foizgacha`
  );

  // Plus/minus before numbers & percentages: +25%, 100+, -10%
  text = text.replace(/\+\s*(\d+(?:[.,]\d+)?)\s*%/g, (_, n) => `plyus ${decimalStringToUzbek(n)} foiz`);
  text = text.replace(/-\s*(\d+(?:[.,]\d+)?)\s*%/g, (_, n) => `minus ${decimalStringToUzbek(n)} foiz`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*%/g, (_, n) => `${decimalStringToUzbek(n)} foiz`);
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*\+/g, (_, n) => `${decimalStringToUzbek(n)} dan ortiq`);
  text = text.replace(/\+\s*(\d+(?:[.,]\d+)?)/g, (_, n) => `plyus ${decimalStringToUzbek(n)}`);

  // Multipliers like 3x, 2.5x, 10×
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*[x×]\b/gi, (_, n) => `${decimalStringToUzbek(n)} barobar`);

  // Hyphenated Uzbek suffixes: 10-ta -> o'nta, 2026-yil -> ikki ming yigirma oltinchi yil, 1-o'rin -> birinchi o'rin
  text = text.replace(/\b(\d+)-ta\b/gi, (_, n) => `${intToUzbekWords(Number(n))}ta`);
  text = text.replace(/\b(\d+)-([a-zA-Z'ʻʼ]+)\b/g, (_, n, word) => `${toUzbekOrdinal(Number(n))} ${word}`);

  // Numeric ranges: 10-20 -> o'ndan yigirmagacha
  text = text.replace(
    /\b(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)\b/g,
    (_, a, b) => `${decimalStringToUzbek(a)} dan ${decimalStringToUzbek(b)} gacha`
  );

  // #1 -> birinchi raqamli, #word -> word
  text = text.replace(/#(\d+)\b/g, (_, n) => `${toUzbekOrdinal(Number(n))} raqamli`);

  // Remaining standalone numbers (integers, decimals, thousand-separated)
  text = text.replace(/\b\d+(?:[.,]\d+)*\b/g, (m) => decimalStringToUzbek(m));

  // Phoneticize Uzbek-suffixed foreign acronyms/brands for all TTS engines (Edge Neural & Gapiring)
  text = phoneticizeUzbekSuffixedForeign(text);

  // Full English + Cyrillic phoneticization for monolingual Gapiring TTS
  if (options?.phoneticizeForeign) {
    text = phoneticizeForeign(text);
  }

  // Separate ALL intra-word hyphens/dashes (e.g. rang-barang, o'z-o'zidan, non-breaking hyphen) -> space
  // Run twice so chained hyphens like "bir-ikki-uch" are all separated cleanly
  const dashRe = /([\p{L}'])[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D-]+([\p{L}'])/gu;
  text = text.replace(dashRe, '$1 $2').replace(dashRe, '$1 $2');

  // Symbols -> spoken Uzbek or clean pauses
  text = text
    .replace(/%/g, ' foiz ')
    .replace(/\$/g, ' dollar ')
    .replace(/€/g, ' yevro ')
    .replace(/₽/g, ' rubl ')
    .replace(/£/g, ' funt ')
    .replace(/&/g, ' va ')
    .replace(/±/g, ' plyus minus ')
    .replace(/≈/g, ' taxminan ')
    .replace(/≠/g, ' teng emas ')
    .replace(/≤/g, ' kichik yoki teng ')
    .replace(/≥/g, ' katta yoki teng ')
    .replace(/=/g, ' teng ')
    .replace(/×/g, " ko'paytiruv ")
    .replace(/÷/g, " bo'luv ")
    .replace(/№/g, ' raqam ')
    .replace(/\+/g, ' plyus ')
    .replace(/…/g, '.')
    .replace(/[:;]/g, ', ')
    .replace(/\s*(?:→|=>|->|↔|←)\s*/g, ', ')
    .replace(/\s*[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D-]+\s*/g, ', ')
    .replace(/[/\\|]/g, ', ')
    // Strict whitelist: strip all remaining emojis, brackets, quotes, math/decorative symbols
    .replace(/[^\p{L}\d\s'.,!?_]/gu, ' ');

  // Clean whitespace and punctuation spacing
  text = text
    .replace(/,(\s*,)+/g, ',')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/^[,.\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // For Microsoft Edge uz-UZ Neural voices, convert o'/g' to U+02BB (ʻ) and remaining intra-word apostrophes to glottal stop U+02BC (ʼ)
  if (options?.forEdgeNeural === true) {
    text = text
      .replace(/([OoGg])['ʻʼ‘’‛′`]/g, '$1\u02BB')
      .replace(/([a-zA-Z])['‘’‛′`]([a-zA-Z])/g, '$1\u02BC$2');
  }

  // Restore preserved Gapiring tags
  text = text.replace(/__GAP_TAG_(\d+)__/g, (_, idx) => tags[Number(idx)] || '');
  return text.replace(/\s+/g, ' ').trim();
}
