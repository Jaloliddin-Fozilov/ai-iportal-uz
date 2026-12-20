import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { normalizeUzbekTextForTts } from '@/lib/studio/uzbekTtsNormalizer';

const execFileAsync = promisify(execFile);

export type UzbekVoiceStyle = 'reels' | 'promo' | 'documentary' | 'warm';

const EVENTS: Record<string, string> = {
  '[laugh]': '§',
  '[pause]': '¦',
  '[breath]': '¶',
  '[sigh]': '¤',
};

const ROLES = {
  operator: '\u2460',
  assistant: '\u2462',
  assistant_formal: '\u2463',
  emotional: '\u2461',
  narrator: '\u247a',
} as const;

const MANNERS = {
  calm: '\u2464',
  neutral: '\u2472',
  warm: '\u2473',
  cheerful: '\u2474',
  persuasive: '\u2477',
  article: '\u247d',
  news: '\u247e',
  serious: '\u247b',
} as const;

const PACES = {
  slow: '\u2480',
  fast: '\u2481',
} as const;

const PUNCT_MAP: Record<string, string> = {
  '…': '...',
  '«': '',
  '»': '',
  '"': '',
  '“': '',
  '”': '',
  '„': '',
  '(': '',
  ')': '',
  ':': ',',
  ';': ',',
};

const APOSTROPHES = /[\u02bb\u02bc\u2018\u2019\u2032\u02b9`]/g;
const WS = '[ \\t\\n\\x0b\\f\\r\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const SENTENCE_RE = new RegExp(`([.!?\\u2026])["\\u201d\\u00bb)]*${WS}+|\\n+`, 'g');
const CLAUSE_RE = new RegExp(`([,;:])${WS}+|${WS}+[\\u2014\\u2013-]${WS}+`, 'g');
const TRIM_RE = new RegExp(`^${WS}+|${WS}+$`, 'g');
const TAIL_RE = /[,;:]+$/;

function codePointLen(s: string): number {
  return Array.from(s).length;
}

function cutByPattern(pattern: RegExp, text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(pattern)) {
    const idx = m.index ?? 0;
    out.push(text.slice(start, idx + (m[1] ? 1 : 0)));
    start = idx + m[0].length;
  }
  out.push(text.slice(start));
  return out;
}

function splitUzbekText(text: string, limit = 160, hard = 240): string[] {
  const clean = text.replace(TRIM_RE, '');
  if (!clean) return [];
  if (codePointLen(clean) <= limit) return [clean];

  const sentences: string[] = [];
  for (const raw of cutByPattern(SENTENCE_RE, clean)) {
    const s = raw.replace(TRIM_RE, '');
    if (!s) continue;
    if (codePointLen(s) <= hard) {
      sentences.push(s);
      continue;
    }
    const clauses = cutByPattern(CLAUSE_RE, s)
      .map((c) => c.replace(TRIM_RE, ''))
      .filter(Boolean);
    let part = '';
    clauses.forEach((c, i) => {
      const clause = i < clauses.length - 1 ? c.replace(TAIL_RE, '') : c;
      if (part && codePointLen(part) + 2 + codePointLen(clause) > limit) {
        sentences.push(part);
        part = clause;
      } else {
        part = part ? `${part}, ${clause}` : clause;
      }
    });
    if (part) sentences.push(part);
  }

  const pieces: string[] = [];
  for (const s of sentences) {
    if (pieces.length && codePointLen(pieces[pieces.length - 1]) + 1 + codePointLen(s) <= limit) {
      pieces[pieces.length - 1] += ' ' + s;
    } else {
      pieces.push(s);
    }
  }
  return pieces;
}

function formatPocketText(text: string, tags: string): string {
  const spoken = normalizeUzbekTextForTts(text, { phoneticizeForeign: true });
  let t = Array.from(spoken.replace(APOSTROPHES, "'"))
    .map((c) => (c in PUNCT_MAP ? PUNCT_MAP[c] : c))
    .join('');
  t = t.replace(/\s+[—–-]\s+|[—–]/g, ', ');
  t = t.replace(/,(\s*,)+/g, ',').replace(/\s+([,.!?])/g, '$1');
  t = t.split(/\s+/).filter(Boolean).join(' ');
  t = t.replace(/\s*(\[(?:laugh|pause|breath|sigh)\])\s*/g, (_, m: string) => EVENTS[m] || '');
  return tags + t.trim();
}

function tagsForStyle(style: UzbekVoiceStyle): string {
  switch (style) {
    case 'promo':
      return ROLES.narrator + MANNERS.persuasive;
    case 'documentary':
      return ROLES.narrator + MANNERS.article;
    case 'warm':
      return ROLES.assistant + MANNERS.warm;
    case 'reels':
    default:
      return ROLES.narrator + MANNERS.warm;
  }
}

interface TokenizerJson {
  model: {
    unk_id: number;
    vocab: [string, number][];
  };
  added_tokens: { content: string; id: number }[];
}

class GapiringUnigramTokenizer {
  private pieces = new Map<string, [number, number]>();
  private bytes = new Map<number, number>();
  private added: [string, number][];
  private unkId: number;
  private unkScore: number;
  private maxLen = 1;

  constructor(json: TokenizerJson) {
    let min = Infinity;
    json.model.vocab.forEach(([piece, score], i) => {
      this.pieces.set(piece, [i, score]);
      if (score < min) min = score;
      const len = Array.from(piece).length;
      if (len > this.maxLen) this.maxLen = len;
    });
    this.unkScore = min - 10;
    this.unkId = json.model.unk_id;
    this.added = (json.added_tokens || [])
      .map((t): [string, number] => [t.content, t.id])
      .sort((a, b) => b[0].length - a[0].length);

    for (let b = 0; b < 256; b++) {
      const p = `<0x${b.toString(16).toUpperCase().padStart(2, '0')}>`;
      const hit = this.pieces.get(p);
      if (hit) this.bytes.set(b, hit[0]);
    }
  }

  private viterbi(word: string): number[] {
    const chars = Array.from(word);
    const n = chars.length;
    const best = new Array<number>(n + 1).fill(-Infinity);
    const back = new Array<[number, number]>(n + 1);
    best[0] = 0;

    for (let i = 0; i < n; i++) {
      if (best[i] === -Infinity) continue;
      let any = false;
      let piece = '';
      for (let j = i; j < Math.min(n, i + this.maxLen); j++) {
        piece += chars[j];
        const hit = this.pieces.get(piece);
        if (hit) {
          any = any || j === i;
          const s = best[i] + hit[1];
          if (s > best[j + 1]) {
            best[j + 1] = s;
            back[j + 1] = [i, hit[0]];
          }
        }
      }
      if (!any) {
        const s = best[i] + this.unkScore;
        if (s > best[i + 1]) {
          best[i + 1] = s;
          back[i + 1] = [i, -1];
        }
      }
    }

    const out: number[] = [];
    for (let k = n; k > 0; k = back[k][0]) {
      const [i, id] = back[k];
      if (id === -1) {
        const enc = new TextEncoder().encode(chars.slice(i, k).join(''));
        const ids = Array.from(enc, (b) => this.bytes.get(b) ?? this.unkId);
        out.push(...ids.reverse());
      } else {
        out.push(id);
      }
    }
    return out.reverse();
  }

  private encodeSegment(seg: string): number[] {
    if (!seg) return [];
    const s = ('\u2581' + seg).replace(/ /g, '\u2581');
    const words = s.split(/(?=\u2581)/).filter(Boolean);
    return words.flatMap((w) => this.viterbi(w));
  }

  public encode(text: string): number[] {
    const ids: number[] = [];
    let rest = text;
    while (rest.length) {
      let pos = -1;
      let tok: [string, number] | null = null;
      for (const [content, id] of this.added) {
        const p = rest.indexOf(content);
        if (p !== -1 && (pos === -1 || p < pos || (p === pos && tok && content.length > tok[0].length))) {
          pos = p;
          tok = [content, id];
        }
      }
      if (pos === -1 || !tok) {
        ids.push(...this.encodeSegment(rest));
        break;
      }
      ids.push(...this.encodeSegment(rest.slice(0, pos)), tok[1]);
      rest = rest.slice(pos + tok[0].length);
    }
    return ids;
  }
}

const globalGapiring = globalThis as unknown as {
  __gapiringTokenizer?: GapiringUnigramTokenizer;
  __gapiringResolvedDir?: string | null;
  __gapiringActive?: number;
  __gapiringQueue?: Array<() => void>;
};

const MAX_CONCURRENT_SYNTH = 2;

async function acquireSynthSlot(): Promise<void> {
  if ((globalGapiring.__gapiringActive || 0) < MAX_CONCURRENT_SYNTH) {
    globalGapiring.__gapiringActive = (globalGapiring.__gapiringActive || 0) + 1;
    return;
  }
  await new Promise<void>((resolve) => {
    if (!globalGapiring.__gapiringQueue) globalGapiring.__gapiringQueue = [];
    globalGapiring.__gapiringQueue.push(() => {
      globalGapiring.__gapiringActive = (globalGapiring.__gapiringActive || 0) + 1;
      resolve();
    });
  });
}

function releaseSynthSlot(): void {
  globalGapiring.__gapiringActive = Math.max(0, (globalGapiring.__gapiringActive || 1) - 1);
  const next = globalGapiring.__gapiringQueue?.shift();
  if (next) next();
}

function resolveGapiringDir(): string | null {
  if (globalGapiring.__gapiringResolvedDir !== undefined) {
    return globalGapiring.__gapiringResolvedDir;
  }
  const candidates = [
    process.env.GAPIRING_TTS_DIR,
    '/opt/gapiring-tts',
    path.join(process.cwd(), 'data', 'gapiring-tts'),
  ].filter((x): x is string => Boolean(x));

  for (const dir of candidates) {
    const bin = path.join(dir, 'gap_tts');
    const mainW = path.join(dir, 'weights_main.bin');
    const tok = path.join(dir, 'tokenizer.json');
    if (
      fs.existsSync(/*turbopackIgnore: true*/ bin) &&
      fs.existsSync(/*turbopackIgnore: true*/ mainW) &&
      fs.existsSync(/*turbopackIgnore: true*/ tok)
    ) {
      globalGapiring.__gapiringResolvedDir = dir;
      return dir;
    }
  }
  globalGapiring.__gapiringResolvedDir = null;
  return null;
}

export function isGapiringTtsAvailable(): boolean {
  return Boolean(resolveGapiringDir());
}

function getTokenizer(dir: string): GapiringUnigramTokenizer {
  if (!globalGapiring.__gapiringTokenizer) {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ path.join(dir, 'tokenizer.json'), 'utf-8');
    globalGapiring.__gapiringTokenizer = new GapiringUnigramTokenizer(JSON.parse(raw) as TokenizerJson);
  }
  return globalGapiring.__gapiringTokenizer;
}

function buildWavFromPcm16(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function extractPcmFromWav(wav: Buffer): Buffer {
  const dataIdx = wav.indexOf(Buffer.from('data'));
  if (dataIdx >= 0 && dataIdx + 8 <= wav.length) {
    return wav.subarray(dataIdx + 8);
  }
  return wav.length > 44 ? wav.subarray(44) : wav;
}

export async function synthesizeWithGapiringTts(params: {
  text: string;
  gender?: 'male' | 'female';
  style?: UzbekVoiceStyle;
}): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  durationSec: number;
  voice: string;
} | null> {
  const dir = resolveGapiringDir();
  if (!dir) return null;

  const clean = params.text.trim();
  if (!clean) return null;

  const gender = params.gender === 'female' ? 'female' : 'male';
  const style: UzbekVoiceStyle = params.style || 'reels';
  const voiceCode = gender === 'female' ? 'f1' : 'm1';
  const voicePath = path.join(dir, 'voices', `${voiceCode}.raw`);
  const kvCachePath = path.join(dir, 'voices', `${voiceCode}.kv`);
  if (!fs.existsSync(/*turbopackIgnore: true*/ voicePath)) return null;

  const tok = getTokenizer(dir);
  const tags = tagsForStyle(style);
  const chunks = splitUzbekText(clean, 160, 240);
  if (!chunks.length) return null;

  const tmpPrefix = path.join(os.tmpdir(), `gap-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
  const tempFiles: string[] = [];

  await acquireSynthSlot();
  try {
    const pcmParts: Buffer[] = [];
    const threads = String(Math.max(2, Math.min(4, os.cpus().length)));
    const pausePcm = Buffer.alloc(Math.round(24000 * 0.14) * 2); // 140ms natural pause between sentences

    for (let i = 0; i < chunks.length; i++) {
      const piece = chunks[i];
      const formatted = formatPocketText(piece, tags);
      const ids = tok.encode(formatted);
      if (!ids.length) continue;

      const idsPath = `${tmpPrefix}-${i}.ids`;
      const wavPath = `${tmpPrefix}-${i}.wav`;
      tempFiles.push(idsPath, wavPath);

      const idsBuf = Buffer.alloc(ids.length * 8);
      for (let k = 0; k < ids.length; k++) {
        idsBuf.writeBigInt64LE(BigInt(ids[k]), k * 8);
      }
      fs.writeFileSync(/*turbopackIgnore: true*/ idsPath, idsBuf);

      const nwords = Math.max(1, piece.split(/\s+/).filter(Boolean).length);
      const seed = String(42 + i);

      await execFileAsync(
        path.join(dir, 'gap_tts'),
        [
          path.join(dir, 'weights_main.bin'),
          path.join(dir, 'weights_textcond.bin'),
          path.join(dir, 'weights_flow.bin'),
          path.join(dir, 'weights_mimi8.bin'),
          voicePath,
          idsPath,
          String(nwords),
          threads,
          seed,
          wavPath,
        ],
        {
          timeout: 30000,
          env: {
            ...process.env,
            GAP_VOICE_KV: kvCachePath,
          },
        }
      );

      if (fs.existsSync(/*turbopackIgnore: true*/ wavPath)) {
        const rawWav = fs.readFileSync(/*turbopackIgnore: true*/ wavPath);
        const pcm = extractPcmFromWav(rawWav);
        if (pcm.length > 0) {
          if (pcmParts.length > 0) pcmParts.push(pausePcm);
          pcmParts.push(pcm);
        }
      }
    }

    if (!pcmParts.length) return null;

    const fullPcm = Buffer.concat(pcmParts);
    const durationSec = Number(Math.max(1.2, fullPcm.length / (24000 * 2) + 0.15).toFixed(2));
    const combinedWav = buildWavFromPcm16(fullPcm, 24000);

    // Master & encode to crisp 96kbps studio MP3 via ffmpeg when available
    const mergedWavPath = `${tmpPrefix}-merged.wav`;
    const masteredMp3Path = `${tmpPrefix}-master.mp3`;
    tempFiles.push(mergedWavPath, masteredMp3Path);
    fs.writeFileSync(/*turbopackIgnore: true*/ mergedWavPath, combinedWav);

    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-i',
          mergedWavPath,
          '-af',
          'highpass=f=75,equalizer=f=150:t=q:w=1.2:g=2.2,equalizer=f=3400:t=q:w=1.4:g=2.4,acompressor=threshold=-16dB:ratio=2.8:attack=10:release=120',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '96k',
          masteredMp3Path,
        ],
        { timeout: 15000 }
      );
      if (fs.existsSync(/*turbopackIgnore: true*/ masteredMp3Path)) {
        const mp3Buf = fs.readFileSync(/*turbopackIgnore: true*/ masteredMp3Path);
        return {
          audioBuffer: mp3Buf,
          contentType: 'audio/mpeg',
          durationSec,
          voice: `gapiring-${voiceCode}-${style}`,
        };
      }
    } catch {
      // ffmpeg not available locally -> return clean WAV directly
    }

    return {
      audioBuffer: combinedWav,
      contentType: 'audio/wav',
      durationSec,
      voice: `gapiring-${voiceCode}-${style}`,
    };
  } finally {
    releaseSynthSlot();
    for (const fp of tempFiles) {
      try {
        if (fs.existsSync(/*turbopackIgnore: true*/ fp)) fs.unlinkSync(/*turbopackIgnore: true*/ fp);
      } catch {}
    }
  }
}
