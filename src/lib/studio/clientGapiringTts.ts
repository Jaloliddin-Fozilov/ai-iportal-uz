'use client';

import type { StudioBeat, StudioProject, StudioVoiceStyle } from './types';
import { normalizeUzbekTextForTts } from './uzbekTtsNormalizer';

const HF_EDGE_BASE =
  'https://huggingface.co/islomov/gapi-uz-gapiring-v2/resolve/main/edge/';
const ORT_VERSION = '1.21.0';
const ORT_CDN_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const CACHE_NAME = 'iportal-gapiring-edge-v2';

// ---------------------------------------------------------------------------
// Text normalization, tags & Unigram Viterbi tokenizer (exact Gapiring Edge v2)
// ---------------------------------------------------------------------------
const EVENTS: Record<string, string> = {
  '[laugh]': '§',
  '[pause]': '¦',
  '[breath]': '¶',
  '[sigh]': '¤',
};

const ROLES = {
  operator: '\u2460',
  assistant: '\u2462',
  narrator: '\u247a',
} as const;

const MANNERS = {
  warm: '\u2473',
  persuasive: '\u2477',
  article: '\u247d',
  news: '\u247e',
} as const;

const PACES = {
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
const WS =
  '[ \\t\\n\\x0b\\f\\r\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const SENTENCE_RE = new RegExp(`([.!?\\u2026])["\\u201d\\u00bb)]*${WS}+|\\n+`, 'g');
const CLAUSE_RE = new RegExp(`([,;:])${WS}+|${WS}+[\\u2014\\u2013-]${WS}+`, 'g');
const TRIM_RE = new RegExp(`^${WS}+|${WS}+$`, 'g');
const TAIL_RE = /[,;:]+$/;

function cpLen(s: string): number {
  return Array.from(s).length;
}

function cutBy(pattern: RegExp, text: string): string[] {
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

function splitText(text: string, limit = 160, hard = 240): string[] {
  const clean = text.replace(TRIM_RE, '');
  if (!clean) return [];
  if (cpLen(clean) <= limit) return [clean];

  const sentences: string[] = [];
  for (const raw of cutBy(SENTENCE_RE, clean)) {
    const s = raw.replace(TRIM_RE, '');
    if (!s) continue;
    if (cpLen(s) <= hard) {
      sentences.push(s);
      continue;
    }
    const clauses = cutBy(CLAUSE_RE, s)
      .map((c) => c.replace(TRIM_RE, ''))
      .filter(Boolean);
    let part = '';
    clauses.forEach((c, i) => {
      const cl = i < clauses.length - 1 ? c.replace(TAIL_RE, '') : c;
      if (part && cpLen(part) + 2 + cpLen(cl) > limit) {
        sentences.push(part);
        part = cl;
      } else {
        part = part ? `${part}, ${cl}` : cl;
      }
    });
    if (part) sentences.push(part);
  }

  const pieces: string[] = [];
  for (const s of sentences) {
    if (pieces.length && cpLen(pieces[pieces.length - 1]) + 1 + cpLen(s) <= limit) {
      pieces[pieces.length - 1] += ' ' + s;
    } else {
      pieces.push(s);
    }
  }
  return pieces;
}

function pocketText(text: string, tags: string): string {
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

function tagsForVoiceStyle(style: StudioVoiceStyle): string {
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

class ClientUnigramTokenizer {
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
        if (
          p !== -1 &&
          (pos === -1 || p < pos || (p === pos && tok && content.length > tok[0].length))
        ) {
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

function mulberry32(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Lazy ONNX Runtime Web loader + Cache API asset fetcher
// ---------------------------------------------------------------------------
interface OrtTensor {
  data: Float32Array | BigInt64Array | Uint8Array;
}

interface OrtSession {
  run: (feeds: Record<string, OrtTensor>) => Promise<Record<string, OrtTensor>>;
}

interface OrtGlobal {
  env: {
    wasm: {
      numThreads: number;
      wasmPaths: string;
    };
  };
  Tensor: new (
    dtype: 'float32' | 'int64' | 'bool',
    data: Float32Array | BigInt64Array | Uint8Array,
    shape: number[]
  ) => OrtTensor;
  InferenceSession: {
    create: (buffer: Uint8Array, options?: Record<string, unknown>) => Promise<OrtSession>;
  };
}

let ortScriptPromise: Promise<OrtGlobal> | null = null;

function loadOrtRuntime(): Promise<OrtGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required'));
  }
  const existing = (window as unknown as { ort?: OrtGlobal }).ort;
  if (existing) return Promise.resolve(existing);
  if (ortScriptPromise) return ortScriptPromise;

  ortScriptPromise = new Promise<OrtGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${ORT_CDN_BASE}ort.min.js`;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      const ort = (window as unknown as { ort?: OrtGlobal }).ort;
      if (!ort) {
        reject(new Error('ONNX Runtime Web yuklanmadi.'));
        return;
      }
      ort.env.wasm.wasmPaths = ORT_CDN_BASE;
      ort.env.wasm.numThreads = globalThis.crossOriginIsolated
        ? Math.min(4, navigator.hardwareConcurrency || 2)
        : 1;
      resolve(ort);
    };
    script.onerror = () => {
      ortScriptPromise = null;
      reject(new Error('ONNX Runtime CDN ga ulanib bo‘lmadi.'));
    };
    document.head.appendChild(script);
  });
  return ortScriptPromise;
}

async function fetchCachedBytes(
  relPath: string,
  onBytes?: (loaded: number, total: number) => void
): Promise<Uint8Array> {
  const url = `${HF_EDGE_BASE}${relPath}`;
  const cacheAvailable = typeof caches !== 'undefined';

  if (cacheAvailable) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        const buf = new Uint8Array(await cached.arrayBuffer());
        onBytes?.(buf.byteLength, buf.byteLength);
        return buf;
      }
    } catch {
      // Cache API unavailable in private mode -> continue to network
    }
  }

  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`Model faylini yuklab bo‘lmadi: ${relPath} (${res.status})`);

  const total = Number(res.headers.get('content-length')) || 0;
  let bytes: Uint8Array;

  if (res.body) {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        parts.push(value);
        got += value.byteLength;
        onBytes?.(got, total || got);
      }
    }
    bytes = new Uint8Array(got);
    let off = 0;
    for (const p of parts) {
      bytes.set(p, off);
      off += p.byteLength;
    }
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
    onBytes?.(bytes.byteLength, bytes.byteLength);
  }

  if (cacheAvailable) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      await cache.put(
        url,
        new Response(copy.buffer, {
          headers: {
            'Content-Type': relPath.endsWith('.json')
              ? 'application/json'
              : 'application/octet-stream',
          },
        })
      );
    } catch {
      // ignore quota errors
    }
  }

  return bytes;
}

// ---------------------------------------------------------------------------
// Singleton Gapiring Edge v2 Engine in Browser
// ---------------------------------------------------------------------------
interface StateEntry {
  input_name: string;
  output_name: string;
  dtype: 'float32' | 'int64' | 'bool';
  shape: number[];
  fill: string;
}

interface BundleMeta {
  sample_rate: number;
  frame_rate: number;
  latent_dim: number;
  conditioning_dim: number;
  temperature: number;
  eos_threshold: number;
  min_frames_before_eos: number;
  tokens_per_second_estimate: number;
  gen_seconds_padding: number;
  fade_in_samples: number;
  voice_shapes: Record<string, number[]>;
  flow_lm_state_manifest: StateEntry[];
  mimi_state_manifest: StateEntry[];
}

class ClientGapiringEngine {
  private ort!: OrtGlobal;
  private meta!: BundleMeta;
  private tok!: ClientUnigramTokenizer;
  private sessions: Record<string, OrtSession> = {};
  private voices: Record<string, { emb: OrtTensor; state: OrtTensor[] | null }> = {};
  public loaded = false;

  public async load(onProgress?: (pct: number, stage: string) => void): Promise<void> {
    if (this.loaded) return;

    onProgress?.(3, 'Qurilmada WASM AI dvigateli ishga tushmoqda...');
    this.ort = await loadOrtRuntime();

    const metaBytes = await fetchCachedBytes('bundle.json');
    this.meta = JSON.parse(new TextDecoder().decode(metaBytes)) as BundleMeta;

    const tokBytes = await fetchCachedBytes('tokenizer.json');
    this.tok = new ClientUnigramTokenizer(
      JSON.parse(new TextDecoder().decode(tokBytes)) as TokenizerJson
    );

    const models = [
      { name: 'text_conditioner', approxMB: 8 },
      { name: 'flow_lm_flow', approxMB: 10 },
      { name: 'mimi_decoder', approxMB: 22 },
      { name: 'flow_lm_main', approxMB: 73 },
    ];
    const totalApproxBytes = 112 * 1024 * 1024;
    let completedBytes = 0;

    const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };

    for (const m of models) {
      const fileBytes = await fetchCachedBytes(`${m.name}_int8.onnx`, (got) => {
        const pct = Math.min(92, Math.round(((completedBytes + got) / totalApproxBytes) * 86) + 5);
        onProgress?.(pct, `O‘zbekcha ovoz modeli yuklanmoqda (${pct}% · 1 marta saqlanadi)...`);
      });
      completedBytes += fileBytes.byteLength;
      onProgress?.(
        Math.min(95, Math.round((completedBytes / totalApproxBytes) * 86) + 6),
        `Qurilmada neyron modul tayyorlanmoqda (${m.name})...`
      );
      this.sessions[m.name] = await this.ort.InferenceSession.create(fileBytes, opts);
    }

    for (const [v, shape] of Object.entries(this.meta.voice_shapes)) {
      const vBytes = await fetchCachedBytes(`voices/${v}.bin`);
      const aligned = vBytes.buffer.slice(vBytes.byteOffset, vBytes.byteOffset + vBytes.byteLength);
      const data = new Float32Array(aligned);
      this.voices[v] = { emb: new this.ort.Tensor('float32', data, shape), state: null };
    }

    this.loaded = true;
    onProgress?.(100, 'Qurilma ovoz modeli tayyor!');
  }

  private initState(manifest: StateEntry[]): OrtTensor[] {
    return manifest.map((m) => {
      const size = m.shape.reduce((a, b) => a * b, 1);
      if (m.dtype === 'int64') {
        return new this.ort.Tensor('int64', new BigInt64Array(size), m.shape);
      }
      if (m.dtype === 'bool') {
        return new this.ort.Tensor(
          'bool',
          new Uint8Array(size).fill(m.fill === 'ones' ? 1 : 0),
          m.shape
        );
      }
      return new this.ort.Tensor('float32', new Float32Array(size), m.shape);
    });
  }

  private async runMain(
    sequence: OrtTensor,
    textEmb: OrtTensor,
    states: OrtTensor[]
  ): Promise<[OrtTensor, number, OrtTensor[]]> {
    const feed: Record<string, OrtTensor> = { sequence, text_embeddings: textEmb };
    this.meta.flow_lm_state_manifest.forEach((m, i) => {
      feed[m.input_name] = states[i];
    });
    const out = await this.sessions.flow_lm_main.run(feed);
    const eosVal = Number(out.eos_logit.data[0]);
    const nextStates = this.meta.flow_lm_state_manifest.map((m) => out[m.output_name]);
    return [out.conditioning, eosVal, nextStates];
  }

  private async getVoiceState(voiceCode: string): Promise<OrtTensor[]> {
    const voice = this.voices[voiceCode] || this.voices.m1 || Object.values(this.voices)[0];
    if (!voice.state) {
      const empty = new this.ort.Tensor('float32', new Float32Array(0), [1, 0, this.meta.latent_dim]);
      const [, , st] = await this.runMain(
        empty,
        voice.emb,
        this.initState(this.meta.flow_lm_state_manifest)
      );
      voice.state = st;
    }
    return voice.state;
  }

  public async synthesizeFloat32(params: {
    text: string;
    gender: 'male' | 'female';
    style: StudioVoiceStyle;
  }): Promise<{ samples: Float32Array; sampleRate: number; durationSec: number }> {
    const { text, gender, style } = params;
    const normalizedText = normalizeUzbekTextForTts(text, { phoneticizeForeign: true });
    const voiceCode = gender === 'female' ? 'f1' : 'm1';
    const tags = tagsForVoiceStyle(style);
    const pieces = splitText(normalizedText, 160, 240);
    const m = this.meta;
    const chunks: Float32Array[] = [];
    const pauseSamples = new Float32Array(Math.round(0.14 * m.sample_rate));

    for (let pi = 0; pi < pieces.length; pi++) {
      if (pi > 0) chunks.push(pauseSamples);
      const piece = pieces[pi];
      let t = pocketText(piece, tags);
      if (!'.!?…'.includes(t[t.length - 1])) t += '.';
      const ids = this.tok.encode(t);
      if (!ids.length) continue;

      const embOut = await this.sessions.text_conditioner.run({
        token_ids: new this.ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      });
      const emb = embOut.text_embeddings;

      const emptySeq = new this.ort.Tensor('float32', new Float32Array(0), [1, 0, m.latent_dim]);
      const voiceSt = await this.getVoiceState(voiceCode);
      let [, , st] = await this.runMain(emptySeq, emb, voiceSt);

      const maxGen = Math.floor(
        (ids.length / m.tokens_per_second_estimate + m.gen_seconds_padding) * m.frame_rate
      );
      const nWords = piece.split(/\s+/).filter(Boolean).length;
      const after = (nWords <= 4 ? 3 : 1) + 2;

      let dstate = this.initState(m.mimi_state_manifest);
      let seq = new this.ort.Tensor('float32', new Float32Array(m.latent_dim).fill(NaN), [
        1,
        1,
        m.latent_dim,
      ]);
      const emptyTxt = new this.ort.Tensor('float32', new Float32Array(0), [
        1,
        0,
        m.conditioning_dim,
      ]);
      const s0 = new this.ort.Tensor('float32', new Float32Array([0]), [1, 1]);
      const s1 = new this.ort.Tensor('float32', new Float32Array([1]), [1, 1]);

      const rand = mulberry32(42 + pi);
      const std = Math.sqrt(m.temperature);
      let pending: Float32Array[] = [];
      let eosStep: number | null = null;
      let first = true;

      const decode = async (lats: Float32Array[]): Promise<Float32Array> => {
        const data = new Float32Array(lats.length * m.latent_dim);
        lats.forEach((l, idx) => data.set(l, idx * m.latent_dim));
        const feed: Record<string, OrtTensor> = {
          latent: new this.ort.Tensor('float32', data, [1, lats.length, m.latent_dim]),
        };
        m.mimi_state_manifest.forEach((x, idx) => {
          feed[x.input_name] = dstate[idx];
        });
        const out = await this.sessions.mimi_decoder.run(feed);
        dstate = m.mimi_state_manifest.map((x) => out[x.output_name]);
        return new Float32Array(out.audio.data as Float32Array);
      };

      const pushAudio = (audio: Float32Array) => {
        if (first) {
          const n = Math.min(m.fade_in_samples, audio.length);
          for (let i = 0; i < n; i++) audio[i] *= i / m.fade_in_samples;
          first = false;
        }
        chunks.push(audio);
      };

      for (let step = 0; step < maxGen; step++) {
        const [cond, eos, ns] = await this.runMain(seq, emptyTxt, st);
        st = ns;
        if (eos > m.eos_threshold && eosStep === null && step >= m.min_frames_before_eos) {
          eosStep = step;
        }
        if (eosStep !== null && step >= eosStep + after) break;

        const noise = new Float32Array(m.latent_dim);
        for (let i = 0; i < m.latent_dim; i += 2) {
          const u = Math.max(rand(), 1e-12);
          const v = rand();
          const r = Math.sqrt(-2 * Math.log(u)) * std;
          noise[i] = r * Math.cos(2 * Math.PI * v);
          if (i + 1 < m.latent_dim) noise[i + 1] = r * Math.sin(2 * Math.PI * v);
        }

        const flowOut = await this.sessions.flow_lm_flow.run({
          c: cond,
          s: s0,
          t: s1,
          x: new this.ort.Tensor('float32', noise, [1, m.latent_dim]),
        });
        const flow = flowOut.flow_dir.data as Float32Array;
        const latent = new Float32Array(m.latent_dim);
        for (let i = 0; i < m.latent_dim; i++) latent[i] = noise[i] + flow[i];

        seq = new this.ort.Tensor('float32', latent, [1, 1, m.latent_dim]);
        pending.push(latent);
        if (pending.length >= 4) {
          pushAudio(await decode(pending));
          pending = [];
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (pending.length) {
        pushAudio(await decode(pending));
      }
    }

    const totalLen = chunks.reduce((s, c) => s + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    return {
      samples: merged,
      sampleRate: m.sample_rate,
      durationSec: Number(Math.max(1.2, totalLen / m.sample_rate + 0.12).toFixed(2)),
    };
  }
}

let singletonEngine: ClientGapiringEngine | null = null;
let loadPromise: Promise<ClientGapiringEngine> | null = null;

async function getEngine(onProgress?: (pct: number, stage: string) => void): Promise<ClientGapiringEngine> {
  if (singletonEngine?.loaded) return singletonEngine;
  if (!loadPromise) {
    const inst = new ClientGapiringEngine();
    loadPromise = inst
      .load(onProgress)
      .then(() => {
        singletonEngine = inst;
        return inst;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export async function isClientGapiringCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(`${HF_EDGE_BASE}flow_lm_main_int8.onnx`);
    return Boolean(hit);
  } catch {
    return false;
  }
}

export function isClientGapiringSupported(): boolean {
  return typeof window !== 'undefined' && typeof WebAssembly !== 'undefined';
}

/** Broadcast studio EQ + dynamics compressor directly on user's device via OfflineAudioContext */
async function masterVoiceInBrowser(samples: Float32Array, sampleRate: number): Promise<Float32Array> {
  if (typeof OfflineAudioContext === 'undefined' || samples.length < 100) return samples;
  try {
    const offline = new OfflineAudioContext(1, samples.length, sampleRate);
    const buf = offline.createBuffer(1, samples.length, sampleRate);
    const ch = buf.getChannelData(0);
    ch.set(samples);

    const src = offline.createBufferSource();
    src.buffer = buf;

    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 75;

    const warmLow = offline.createBiquadFilter();
    warmLow.type = 'peaking';
    warmLow.frequency.value = 150;
    warmLow.Q.value = 1.2;
    warmLow.gain.value = 2.2;

    const presence = offline.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3400;
    presence.Q.value = 1.4;
    presence.gain.value = 2.4;

    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 2.8;
    comp.attack.value = 0.01;
    comp.release.value = 0.12;

    src.connect(hp);
    hp.connect(warmLow);
    warmLow.connect(presence);
    presence.connect(comp);
    comp.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } catch {
    return samples;
  }
}

function encodeWavBase64DataUrl(samples: Float32Array, sampleRate: number): string {
  const byteLen = samples.length * 2;
  const buf = new ArrayBuffer(44 + byteLen);
  const view = new DataView(buf);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + byteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, byteLen, true);

  let pos = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    pos += 2;
  }

  const u8 = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    binary += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function compressExcessiveSilences(samples: Float32Array, sampleRate: number): Float32Array {
  const win = Math.max(120, Math.round(sampleRate * 0.02));
  const maxSilentWins = 14; // ~0.28s
  const keepSilentWins = 7; // ~0.14s
  const thresh = 0.008;

  const totalWins = Math.floor(samples.length / win);
  if (totalWins <= maxSilentWins) return samples;

  const keepFlags = new Uint8Array(totalWins);
  let silentRun = 0;
  for (let w = 0; w < totalWins; w++) {
    const start = w * win;
    let peak = 0;
    for (let i = start; i < start + win; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    if (peak < thresh) {
      silentRun++;
      keepFlags[w] = silentRun <= keepSilentWins ? 1 : 0;
    } else {
      silentRun = 0;
      keepFlags[w] = 1;
    }
  }

  let keptWins = 0;
  for (let w = 0; w < totalWins; w++) if (keepFlags[w]) keptWins++;
  if (keptWins === totalWins) return samples;

  const rem = samples.length - totalWins * win;
  const out = new Float32Array(keptWins * win + rem);
  let outPos = 0;
  for (let w = 0; w < totalWins; w++) {
    if (!keepFlags[w]) continue;
    out.set(samples.subarray(w * win, (w + 1) * win), outPos);
    outPos += win;
  }
  if (rem > 0) out.set(samples.subarray(totalWins * win), outPos);
  return out;
}

/** Synthesize a single Uzbek narration line 100% locally in user's browser */
export async function synthesizeUzbekSpeechOnDevice(params: {
  text: string;
  gender?: 'male' | 'female';
  style?: StudioVoiceStyle;
  onModelProgress?: (pct: number, stage: string) => void;
}): Promise<{ audioDataUrl: string; audioDurationSec: number }> {
  const engine = await getEngine(params.onModelProgress);
  const res = await engine.synthesizeFloat32({
    text: params.text,
    gender: params.gender === 'female' ? 'female' : 'male',
    style: params.style || 'reels',
  });
  const tightened = compressExcessiveSilences(res.samples, res.sampleRate);
  const mastered = await masterVoiceInBrowser(tightened, res.sampleRate);
  const audioDataUrl = encodeWavBase64DataUrl(mastered, res.sampleRate);
  const actualDur = Number(Math.max(1.2, mastered.length / res.sampleRate + 0.12).toFixed(2));
  return { audioDataUrl, audioDurationSec: actualDur };
}

/** Synthesize all missing Uzbek beat voices of a StudioProject directly on user's device */
export async function synthesizeProjectVoicesOnDevice(params: {
  project: StudioProject;
  forceAll?: boolean;
  onProgress?: (pct: number, stage: string) => void;
}): Promise<StudioProject> {
  const { project, forceAll = false, onProgress } = params;
  if (project.language !== 'uz' || !isClientGapiringSupported()) return project;

  const targetIndices = project.beats
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => Boolean(b.narration.trim()) && (forceAll || !b.audioDataUrl));

  if (!targetIndices.length) return project;

  await getEngine((pct, stg) => {
    onProgress?.(Math.round(pct * 0.45), stg);
  });

  const nextBeats: StudioBeat[] = [...project.beats];
  for (let k = 0; k < targetIndices.length; k++) {
    const { b, i } = targetIndices[k];
    const basePct = 45 + Math.round((k / targetIndices.length) * 52);
    onProgress?.(
      basePct,
      `Qurilmangizda diktor ovozi yaratilmoqda (${k + 1}/${targetIndices.length})...`
    );
    const res = await synthesizeUzbekSpeechOnDevice({
      text: b.narration,
      gender: project.voiceGender,
      style: project.voiceStyle || 'reels',
    });
    nextBeats[i] = {
      ...b,
      audioDataUrl: res.audioDataUrl,
      audioDurationSec: res.audioDurationSec,
      durationSec: Math.max(b.durationSec, res.audioDurationSec),
    };
  }

  onProgress?.(100, 'Qurilmada barcha ovozlar tayyorlandi!');
  return { ...project, beats: nextBeats };
}
