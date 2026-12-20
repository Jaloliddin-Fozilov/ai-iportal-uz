import { LoadBalancer } from '../core/balancer';
import { CircuitBreaker } from '../core/circuitBreaker';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { synthesizeWithGapiringTts, type UzbekVoiceStyle } from './gapiringTts';
import {
  synthesizeMultilingualSpeech,
  segmentMultilingualText,
  type SpokenLang,
} from './multilingualTtsService';

export type { UzbekVoiceStyle };

export interface TranscribeResult {
  text: string;
  provider: 'gigaam' | 'elevenlabs' | 'groq';
  language?: string;
  duration?: number;
}

export interface SpeechResult {
  audioBuffer: Buffer;
  contentType: string;
  provider: 'gapiring' | 'msedge';
  voice: string;
  durationSec?: number;
}

function getGroqApiKey(): string {
  const groqKey = LoadBalancer.selectKey('groq');
  return groqKey?.key || process.env.GROQ_API_KEY || process.env.GROQ_API_KEYS?.split(',')[0] || '';
}

function getElevenLabsApiKeys(): string[] {
  const fromEnv = process.env.ELEVENLABS_API_KEYS || process.env.ELEVENLABS_API_KEY || '';
  const list = fromEnv
    .split(',')
    .map((k) => k.trim().replace(/['"]/g, ''))
    .filter(Boolean);
  const fromBalancer = LoadBalancer.selectKey('elevenlabs')?.key;
  if (fromBalancer && !list.includes(fromBalancer)) {
    list.unshift(fromBalancer);
  }
  return list;
}

/**
 * Normalizes speech transcription:
 * - Refines phonetic slips and Whisper misspellings into pristine modern Uzbek Latin.
 * - Converts Arabic/Persian script artifacts from Whisper into clean Uzbek Latin.
 * - Preserves Russian, English, Kazakh, or other languages untouched.
 * - Strictly forbids changing user vocabulary or substituting synonyms.
 */
async function cleanTranscription(rawText: string): Promise<string> {
  const trimmed = rawText.trim();
  if (!trimmed) return trimmed;

  const apiKey = getGroqApiKey();
  if (!apiKey) return trimmed;

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        messages: [
          {
            role: 'system',
            content: "Siz audio transkripsiyasidagi imlo va fonetik xatolarni to'g'rilovchi tahrirchisiz.\n" +
              "Qat'iy qoidalar:\n" +
              "1. FOYDALANUVCHI AYTGAN SO'ZLARNI ASLO BOSHQA SO'ZGA YOKI SINONIMIGA ALMASHTIRMANG!\n" +
              "   - Masalan: 'treni rufke' yoki 'trenirovka' aytilgan bo'lsa, 'trenirovka' deb qolsin, 'mashg'ulot' qilmang!\n" +
              "   - 'minu' yoki 'minut' aytilgan bo'lsa, 'minut' deb qolsin, 'daqiqa' qilmang!\n" +
              "   - So'zlarni tarjima qilmang, yangi so'z qo'shmang va mavjud so'zlarni olib tashlamang.\n" +
              "2. Har bir tilni (o'zbek, rus, ingliz) o'z alifbosida saqlang:\n" +
              "   - Ruscha so'zlarni rus kirill alifbosida ('Привет, как дела', 'Потом я соберусь купить машину').\n" +
              "   - Inglizcha so'zlarni ingliz tilida ('I need to buy a milk and a car').\n" +
              "   - O'zbekcha so'zlarni zamonaviy o'zbek lotin imlosida ('Ertaga soat 8:00 da uyg\\'onib...').\n" +
              "3. Faqat fonetik xatolarni adabiy imloga to'g'rilang (masalan: 'soattan' / 'saatdən' -> 'soatdan', 'chay' -> 'choy', 'mengi' -> 'menga', 'uyqanıb' -> 'uyg\\'onib', 'kuyashli' -> 'quyoshli').\n" +
              "4. Javob sifatida FAQAT to'g'rilangan yakuniy matnni qaytaring, ortiqcha izoh yozmang."
          },
          {
            role: 'user',
            content: trimmed
          }
        ],
        temperature: 0.0,
        max_tokens: 400,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const data = await res.json();
      const cleaned = data.choices?.[0]?.message?.content?.trim();
      if (cleaned) return cleaned;
    }
  } catch (e) {
    console.warn('[AudioService] Fast transcription cleaner skipped:', e);
  }

  return trimmed;
}

/**
 * Helper to query local GigaAM Multilingual Conformer Microservice
 */
async function transcribeWithGigaAM(uint8: Uint8Array, mimeType: string, filename: string): Promise<string | null> {
  const gigaAmUrl = process.env.GIGAAM_STT_URL || 'http://127.0.0.1:8005/transcribe';
  try {
    const gigaFd = new FormData();
    const blob = new Blob([uint8 as any], { type: mimeType });
    gigaFd.append('file', blob, filename);

    const resGiga = await fetch(gigaAmUrl, {
      method: 'POST',
      body: gigaFd,
      signal: AbortSignal.timeout(15000),
    });

    if (resGiga.ok) {
      const dataGiga = await resGiga.json();
      return (dataGiga.text || '').trim() || null;
    }
  } catch (err: any) {
    console.warn('[AudioService] GigaAM microservice request failed:', err?.message);
  }
  return null;
}

/**
 * Speech-to-Text (STT) Universal Multilingual Audio Transcription Engine
 * - Tier 1: ElevenLabs Scribe v1 (Universal SOTA for 99+ languages: Uzbek, Russian, English, Kazakh, etc.)
 * - Tier 2: Groq Whisper Large-v3 with Smart Language Router:
 *     - If detected language is English, Russian, German, French, Spanish, etc. -> Return pristine native text directly.
 *     - If detected language is Uzbek (or Turkic/Central Asian misclassification) -> Route to Local GigaAM Multilingual for flawless Uzbek Latin.
 * - Tier 3: Local GigaAM Multilingual Conformer Engine (Resident local microservice fallback)
 */
export async function transcribeAudio(params: {
  buffer: Buffer;
  filename?: string;
  mimeType?: string;
  language?: string;
  prompt?: string;
}): Promise<TranscribeResult> {
  const { buffer, filename = 'audio.mp3', mimeType = 'audio/mpeg', language, prompt } = params;
  const uint8 = new Uint8Array(buffer);

  // -------------------------------------------------------------
  // TIER 1: ElevenLabs Scribe v1 (Universal Multilingual Precision SOTA)
  // -------------------------------------------------------------
  const elevenKeys = getElevenLabsApiKeys();
  for (const elevenKey of elevenKeys) {
    try {
      const elevenFd = new FormData();
      const blob = new Blob([uint8], { type: mimeType });
      elevenFd.append('file', blob, filename);
      elevenFd.append('model_id', 'scribe_v1');
      if (language && language !== 'auto' && language !== 'multilingual') {
        elevenFd.append('language_code', language);
      }

      const resEleven = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: {
          'xi-api-key': elevenKey,
        },
        body: elevenFd,
        signal: AbortSignal.timeout(15000),
      });

      if (resEleven.ok) {
        const dataEleven = await resEleven.json();
        const scribeText = (dataEleven.text || '').trim();
        if (scribeText) {
          return {
            text: scribeText,
            provider: 'elevenlabs',
            language: dataEleven.language_code || 'auto',
          };
        }
      } else {
        const errBody = await resEleven.text().catch(() => '');
        console.warn(`[AudioService] ElevenLabs key returned status ${resEleven.status}:`, errBody);
      }
    } catch (scribeErr: any) {
      console.warn('[AudioService] ElevenLabs Scribe attempt failed, falling back:', scribeErr?.message);
    }
  }

  // -------------------------------------------------------------
  // TIER 2: Groq Whisper Large-v3 with Smart Language Router
  // -------------------------------------------------------------
  const groqKey = LoadBalancer.selectKey('groq');
  const fallbackKey = groqKey?.key || process.env.GROQ_API_KEY || process.env.GROQ_API_KEYS?.split(',')[0] || '';

  if (fallbackKey) {
    try {
      // Step 1: Automatic Language Detection pass with verbose_json
      const autoFd = new FormData();
      const blob = new Blob([uint8], { type: mimeType });
      autoFd.append('file', blob, filename);
      autoFd.append('model', 'whisper-large-v3');
      autoFd.append('response_format', 'verbose_json');
      if (language && language !== 'auto' && language !== 'multilingual') {
        autoFd.append('language', language);
      }
      if (prompt) {
        autoFd.append('prompt', prompt);
      }

      const resAuto = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${fallbackKey}`,
        },
        body: autoFd,
        signal: AbortSignal.timeout(20000),
      });

      if (resAuto.ok) {
        const dataAuto = await resAuto.json();
        if (groqKey) CircuitBreaker.recordKeySuccess(groqKey);

        const detectedLang = (dataAuto.language || '').toLowerCase();
        let rawText = (dataAuto.text || '').trim();

        const hasArabic = /[\u0600-\u06FF]/.test(rawText);
        const isEnglish = detectedLang === 'english' || detectedLang === 'en';
        const isRussian = detectedLang === 'russian' || detectedLang === 'ru';
        const isMajorInternational = [
          'english', 'russian', 'german', 'french', 'spanish', 'italian',
          'chinese', 'japanese', 'korean', 'portuguese', 'polish', 'dutch', 'ukrainian'
        ].includes(detectedLang);

        // 1. If pure English: return directly! Zero Cyrillic!
        if (isEnglish && rawText) {
          return {
            text: rawText,
            provider: 'groq',
            language: 'en',
          };
        }

        // 2. If pure Russian: return directly!
        if (isRussian && rawText && !hasArabic) {
          return {
            text: rawText,
            provider: 'groq',
            language: 'ru',
          };
        }

        // 3. If any other major international language without Arabic artifacts: return directly!
        if (isMajorInternational && rawText && !hasArabic) {
          return {
            text: rawText,
            provider: 'groq',
            language: detectedLang,
          };
        }

        // 4. If Central Asian / Turkic / Uzbek speech:
        // Whisper frequently misclassifies Uzbek as Azerbaijani, Kazakh, Uyghur, or Kyrgyz with phonetic distortions.
        // For Uzbek accuracy, prioritize local GigaAM Multilingual Conformer!
        const isCentralAsianOrUzbek =
          detectedLang === 'uzbek' ||
          detectedLang === 'azerbaijani' ||
          detectedLang === 'kazakh' ||
          detectedLang === 'kyrgyz' ||
          detectedLang === 'uyghur' ||
          detectedLang === 'tajik' ||
          detectedLang === 'persian' ||
          detectedLang === 'turkish' ||
          hasArabic;

        if (isCentralAsianOrUzbek) {
          const gigaText = await transcribeWithGigaAM(uint8, mimeType, filename);
          if (gigaText) {
            return {
              text: gigaText,
              provider: 'gigaam',
              language: 'uz',
            };
          }

          // If GigaAM unavailable, clean Whisper text with Qwen
          const cleanedText = await cleanTranscription(rawText);
          return {
            text: cleanedText,
            provider: 'groq',
            language: 'uz',
          };
        }

        return {
          text: rawText,
          provider: 'groq',
          language: detectedLang || 'auto',
        };
      }
    } catch (groqErr: any) {
      console.warn('[AudioService] Groq Whisper failed, trying local fallback:', groqErr?.message);
    }
  }

  // -------------------------------------------------------------
  // TIER 3: Local GigaAM Multilingual Fallback
  // -------------------------------------------------------------
  const localGigaText = await transcribeWithGigaAM(uint8, mimeType, filename);
  if (localGigaText) {
    return {
      text: localGigaText,
      provider: 'gigaam',
      language: 'auto',
    };
  }

  throw new Error('Audio transkripsiyasida xatolik: Barcha STT provayderlari band yoki ulanib bo\'lmadi.');
}

/**
 * Text-to-Speech (TTS) Voice Synthesis Engine (100% Free Forever)
 * - Primary Tier: Studio Broadcast Multilingual Neural HD (Uzbek + Russian + English in one sentence!)
 * - Fallback Tier: Local Gapiring Large v2 Pure C Engine (Uzbek) or single-voice Microsoft Edge Neural
 */
export async function generateSpeech(params: {
  text: string;
  voice?: string;
  speed?: number;
  model?: string;
  style?: UzbekVoiceStyle;
}): Promise<SpeechResult> {
  const { text, voice = 'uz-male', style = 'reels' } = params;
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('Matn bo\'sh bo\'lishi mumkin emas.');
  }

  const lowerVoice = voice.toLowerCase();
  const isFemale = lowerVoice.includes('female') || lowerVoice.includes('madina') || lowerVoice.includes('nova') || lowerVoice.includes('shimmer') || lowerVoice.includes('f1');
  const isMale = !isFemale || lowerVoice.includes('male') || lowerVoice.includes('sardor') || lowerVoice.includes('onyx') || lowerVoice.includes('echo') || lowerVoice.includes('m1');
  const isRussian = lowerVoice.includes('ru') || lowerVoice.includes('svetlana') || lowerVoice.includes('dmitry');
  const isEnglish = lowerVoice.includes('en') || lowerVoice.includes('jenny') || lowerVoice.includes('andrew');

  const gender: 'male' | 'female' = isFemale ? 'female' : 'male';
  const defaultLang: SpokenLang = isRussian ? 'ru' : isEnglish ? 'en' : 'uz';

  // PRIMARY TIER: Studio Broadcast Multilingual Neural HD (UZ + RU + EN in one sentence)
  try {
    const plannedSegments = segmentMultilingualText(cleanText, defaultLang);
    if (plannedSegments.length > 0) {
      const clampedSpeed = typeof params.speed === 'number' && Number.isFinite(params.speed)
        ? Math.min(1.5, Math.max(0.6, params.speed))
        : 1.0;
      const pctDelta = Math.round((clampedSpeed - 1.0) * 100) + 2;
      const rate = `${pctDelta >= 0 ? '+' : ''}${pctDelta}%`;
      const mttsRes = await synthesizeMultilingualSpeech({
        text: cleanText,
        gender,
        defaultLang,
        rate,
      });
      if (mttsRes.audioBuffer && mttsRes.audioBuffer.length > 0) {
        return {
          audioBuffer: mttsRes.audioBuffer,
          contentType: 'audio/mpeg',
          provider: 'msedge',
          voice: mttsRes.voice,
        };
      }
    }
  } catch (mttsErr: unknown) {
    console.warn('[AudioService] Multilingual Neural TTS failed, falling back:', mttsErr);
  }

  // FALLBACK TIER 1: Local Gapiring Large v2 Pure C Engine for Uzbek
  if (!isRussian && !isEnglish) {
    try {
      const gapRes = await synthesizeWithGapiringTts({
        text: cleanText,
        gender,
        style,
      });
      if (gapRes && gapRes.audioBuffer.length > 0) {
        return {
          audioBuffer: gapRes.audioBuffer,
          contentType: gapRes.contentType,
          provider: 'gapiring',
          voice: gapRes.voice,
          durationSec: gapRes.durationSec,
        };
      }
    } catch (gapErr: unknown) {
      console.warn('[AudioService] Gapiring C TTS failed, falling back to Edge TTS:', gapErr);
    }
  }

  let edgeVoice = isMale && !isFemale ? 'uz-UZ-SardorNeural' : 'uz-UZ-MadinaNeural';
  if (isRussian) edgeVoice = isMale && !isFemale ? 'en-US-AndrewMultilingualNeural' : 'en-US-AvaMultilingualNeural';
  if (isEnglish) edgeVoice = isMale && !isFemale ? 'en-US-AndrewMultilingualNeural' : 'en-US-AvaMultilingualNeural';

  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = await tts.toStream(cleanText);

    const chunks: Buffer[] = [];
    audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));

    const audioBuffer = await new Promise<Buffer>((resolve, reject) => {
      audioStream.on('end', () => resolve(Buffer.concat(chunks)));
      audioStream.on('error', (err: unknown) => reject(err));
    });

    return {
      audioBuffer,
      contentType: 'audio/mpeg',
      provider: 'msedge',
      voice: edgeVoice,
    };
  } catch (err: any) {
    throw new Error(`Ovoz generatsiyasida xatolik yuz berdi: ${err.message}`);
  }
}
