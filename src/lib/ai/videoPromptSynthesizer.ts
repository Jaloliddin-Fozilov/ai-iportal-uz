import { masterRouter } from '../core/router';
import type { VideoAspectRatio } from './videoService';

export type VideoMode = 'auto' | 'hyperframes' | 'ai-cinema' | 'motion-code';

export interface ParsedVideoDirectives {
  cleanedPrompt: string;
  duration?: number;
  aspectRatio?: VideoAspectRatio;
  withAudio?: boolean;
  targetWidth?: number;
  targetHeight?: number;
  mode?: Exclude<VideoMode, 'auto'>;
  targetLanguage?: 'uz' | 'ru' | 'en';
  factCount?: number;
  wantsEmoji?: boolean;
  wants3D?: boolean;
  wantsSimple?: boolean;
}

const UZ_RU_VIDEO_MAP: Record<string, string> = {
  'samarqand': 'Registan square in Samarkand bathed in warm sunrise light, intricate turquoise mosaic architecture, gentle breeze ambience',
  'toshkent': 'Tashkent modern illuminated cityscape at golden dusk, bustling boulevards, cinematic aerial shot',
  'mashina': 'sleek luxury sports car speeding along a scenic coastal highway at sunset, smooth tracking shot, engine roar sound',
  'avtomobil': 'modern luxury automobile cruising through illuminated city streets at dusk, dynamic camera pan, ambient traffic audio',
  'tabiat': 'breathtaking lush green mountain valley with waterfall and sunlight rays filtering through pine trees, gentle wind and water sound',
  'tog': 'majestic snow-capped mountain peaks with drifting mist at golden hour, cinematic aerial drone shot, calm wind ambience',
  'dengiz': 'crystal-clear turquoise ocean waves crashing onto rocky shoreline at sunset, slow aerial flyover, ocean wave sounds',
  'shahar': 'futuristic modern metropolis skyline at night with glowing skyscrapers and light trails, smooth cinematic drone movement',
  'kosmos': 'deep space cosmic nebula with glowing stars and slowly rotating planet, epic cinematic sci-fi camera drift',
  'sher': 'majestic male lion walking across golden savannah grass at sunset, slow motion wildlife cinematography',
  'ot': 'powerful black Arabian horse galloping across a misty green meadow, mane flowing in the wind, cinematic tracking shot',
  'mushuk': 'adorable fluffy cat looking curiously around and blinking gently in warm sunlit room, shallow depth of field',
  'robot': 'futuristic sleek humanoid robot walking inside a high-tech neon laboratory, smooth mechanical motion, ambient sci-fi sound',
  'yomgʻir': 'cinematic rainy night city street with glowing neon reflections on wet asphalt, gentle rainfall audio',
  'yomgir': 'cinematic rainy night city street with glowing neon reflections on wet asphalt, gentle rainfall audio',
};

/**
 * Parses duration, audio preference, aspect ratio, format (Reels/Shorts/YouTube/Square),
 * and pixel dimensions (e.g. 1280x720, 1080p, 720p) directly from Uzbek, Russian, or English prompts.
 */
export function parseVideoPromptDirectives(
  rawInput: string,
  fallbackAspectRatio?: VideoAspectRatio
): ParsedVideoDirectives {
  let text = rawInput
    .replace(/^\/video\s*/i, '')
    .replace(/^generate video\s*/i, '')
    .replace(/^create video\s*/i, '')
    .replace(/^video yarat\s*/i, '')
    .replace(/^video qil\s*/i, '')
    .trim();

  let duration: number | undefined;
  let aspectRatio: VideoAspectRatio | undefined;
  let withAudio: boolean | undefined;
  let targetWidth: number | undefined;
  let targetHeight: number | undefined;
  let mode: Exclude<VideoMode, 'auto'> | undefined;

  // 1a. Detect explicit minutes (e.g., "1 daqiqalik", "1.5 minut", "2 минуты", "1 min")
  const minRegex = /(\d+(?:[.,]\d+)?)\s*(?:daqiqalik|daqiqa|minutlik|minut|минут(?:ы|а|ный)?|мин\b|minutes?|mins?|min\b)/i;
  const minMatch = text.match(minRegex);
  if (minMatch) {
    const val = parseFloat(minMatch[1].replace(',', '.'));
    if (!isNaN(val) && val > 0 && val <= 5) {
      duration = Math.min(Math.max(Math.round(val * 60), 5), 180);
    }
    text = text.replace(minRegex, ' ').trim();
  }

  // 1b. Detect explicit seconds (e.g., "10 soniyalik", "45 sekund", "30s", "60 seconds", "15 сек")
  const durRegex = /(\d+(?:[.,]\d+)?)\s*(?:soniyalik|soniya|sekundlik|sekund|sek\b|секундный|секунда|секунды|секунд|сек\b|seconds?|secs?|sec\b|-second|s\b)/i;
  const durMatch = text.match(durRegex);
  if (durMatch) {
    const val = parseFloat(durMatch[1].replace(',', '.'));
    if (!isNaN(val) && val >= 1 && val <= 180) {
      duration = Math.min(Math.max(val, 2), 180);
    }
    text = text.replace(durRegex, ' ').trim();
  }

  // 2. Detect explicit pixel dimensions (e.g., "1280x720", "1080x1920", "1920x1080", "1080*1080")
  const dimMatch = text.match(/\b(\d{3,4})\s*[x×*]\s*(\d{3,4})\b/i);
  if (dimMatch) {
    const w = parseInt(dimMatch[1], 10);
    const h = parseInt(dimMatch[2], 10);
    if (w >= 256 && w <= 3840 && h >= 256 && h <= 3840) {
      // Ensure even dimensions for H.264 compatibility
      targetWidth = w % 2 === 0 ? w : w - 1;
      targetHeight = h % 2 === 0 ? h : h - 1;
      if (w > h * 1.15) aspectRatio = '16:9';
      else if (h > w * 1.15) aspectRatio = '9:16';
      else aspectRatio = '1:1';
    }
    text = text.replace(dimMatch[0], ' ').trim();
  }

  // 3. Detect explicit aspect ratio tokens (16:9, 9:16, 1:1)
  if (/\b9\s*[:/]\s*16\b/i.test(text)) {
    aspectRatio = '9:16';
    text = text.replace(/\b9\s*[:/]\s*16\b/gi, ' ').trim();
  } else if (/\b16\s*[:/]\s*9\b/i.test(text)) {
    aspectRatio = '16:9';
    text = text.replace(/\b16\s*[:/]\s*9\b/gi, ' ').trim();
  } else if (/\b1\s*[:/]\s*1\b/i.test(text)) {
    aspectRatio = '1:1';
    text = text.replace(/\b1\s*[:/]\s*1\b/gi, ' ').trim();
  }

  // 4. Detect format keywords (Reels/Shorts/Vertical/Horizontal/Square)
  if (!aspectRatio) {
    if (/(?:vertikal|vertical|portrait|reels|shorts|tiktok|tik\s*tok|stories|story|вертикаль|рилс|шортс|телефон\s*учун|telefon\s*uchun)/i.test(text)) {
      aspectRatio = '9:16';
    } else if (/(?:kvadrat|square|квадрат|instagram\s*post)/i.test(text)) {
      aspectRatio = '1:1';
    } else if (/(?:gorizontal|horizontal|landscape|widescreen|youtube|горизонталь|альбом)/i.test(text)) {
      aspectRatio = '16:9';
    }
  }

  // 5. Detect resolution quality tags (1080p / Full HD / 720p / HD / 4K)
  if (!targetWidth || !targetHeight) {
    const effectiveAspect = aspectRatio || fallbackAspectRatio;
    if (/(?:\b1080p\b|\bfull\s*hd\b|\bfhd\b)/i.test(text)) {
      if (effectiveAspect === '9:16') {
        targetWidth = 1080;
        targetHeight = 1920;
      } else if (effectiveAspect === '1:1') {
        targetWidth = 1080;
        targetHeight = 1080;
      } else {
        targetWidth = 1920;
        targetHeight = 1080;
      }
    } else if (/(?:\b720p\b|\bhd\b)/i.test(text)) {
      if (effectiveAspect === '9:16') {
        targetWidth = 720;
        targetHeight = 1280;
      } else if (effectiveAspect === '1:1') {
        targetWidth = 720;
        targetHeight = 720;
      } else {
        targetWidth = 1280;
        targetHeight = 720;
      }
    }
  }

  // 6. Detect Audio preference (Mute/Silent vs With Audio)
  const muteRegex = /(?:ovozsiz|tovushsiz|musiqasiz|ovoz\s*kerak\s*emas|ovozsiz\s*bo['ʻ]?lsin|без\s*звука|без\s*аудио|без\s*музыки|тихое\s*видео|\bno\s*audio\b|\bno\s*sound\b|\bwithout\s*audio\b|\bwithout\s*sound\b|\bmuted?\b|\bsilent\s*video\b|\bsilent\b)/i;
  const audioOnRegex = /(?:ovozli|ovoz\s*bilan|tovush\s*bilan|musiqa\s*bilan|со\s*звуком|с\s*аудио|с\s*музыкой|\bwith\s*audio\b|\bwith\s*sound\b|\bsound\s*effects\b|\bwith\s*music\b)/i;

  if (muteRegex.test(text)) {
    withAudio = false;
    text = text.replace(muteRegex, ' ').trim();
  } else if (audioOnRegex.test(text)) {
    withAudio = true;
  }

  // 7. Detect explicit target output language ("ingliz tilida", "in english", "rus tilida", "o'zbek tilida")
  let targetLanguage: 'uz' | 'ru' | 'en' | undefined;
  if (/(?:ingliz\s*tilida|inglizcha|ingiliz\s*tilida|ingilizcha|english\s*(?:language|tilida)|in\s+english|на\s+английском|по-английски)/i.test(rawInput)) {
    targetLanguage = 'en';
  } else if (/(?:rus\s*tilida|ruscha|russian\s*(?:language|tilida)|in\s+russian|на\s+русском|по-русски)/i.test(rawInput)) {
    targetLanguage = 'ru';
  } else if (/(?:o['ʻ‘’]?zbek\s*tilida|o['ʻ‘’]?zbekcha|uzbek\s*(?:language|tilida)|in\s+uzbek|на\s+узбекском)/i.test(rawInput)) {
    targetLanguage = 'uz';
  }

  // 8. Detect requested item/fact count ("5 ta fakt", "7 tips", "3 reasons") & emoji hint
  let factCount: number | undefined;
  const countMatch = rawInput.match(/\b(\d{1,2})\s*(?:ta\s*(?:fakt\w*|sabab\w*|qadam\w*|maslahat\w*|bosqich\w*|nuqta\w*|usul\w*|punkt\w*|slayd\w*)|facts?|tips?|steps?|reasons?|points?|things?|факт(?:ов|а)?|шаг(?:ов|а)?|совет(?:ов|а)?|причин\w*|пункт\w*)/i);
  if (countMatch) {
    const n = parseInt(countMatch[1], 10);
    if (!isNaN(n) && n >= 2 && n <= 15) {
      factCount = n;
    }
  }
  const wantsEmoji = /(?:emoji|emodzi|emojilar|stiker|sticker|смайл|эмодзи)/i.test(rawInput);
  const wants3D = /(?:\b3d\b|three\.?js|3d\s*animat\w*|3d\s*obyekt\w*|3d\s*object\w*|3d\s*grafik\w*)/i.test(rawInput);
  const wantsSimple = /(?:oddiy\s*bo['ʻ‘’]?lsin|juda\s*oddiy|sodda\s*bo['ʻ‘’]?lsin|ortiqcha\s*bezaksiz|\bsimple\b|\bminimalist\b|попроще|простой\s*стиль)/i.test(rawInput);

  // 9. Detect explicit mode hints (HyperFrames Pro vs Coded Motion Studio vs AI Cinema)
  const hyperHintRegex = /(?:\bhyperframes?\b|html\s*video|gsap|web\s*motion|pro\s*studio|shotcraft)/i;
  const motionHintRegex = /(?:\b3d\b|three\.?js|kod\s*(?:li|da|orqali)?\s*animat\w*|code\s*animation|coded\s*video|motion\s*(?:graphics|code|video)|remotion|infografika|infographic|grafik|chart|diagramma|statistika|prezentatsiya|slayd|slide|explainer|taqdimot|fakt\w*|fact\w*|emoji\w*|animat[oi]+n\w*|reklama|promo|taqqosla\w*|\bvs\b|versus|quiz|savol[- ]?javob|motivatsi\w*|iqtibos|quote|yangilik\w*|breaking\s*news|news\s*video|brend\w*|brand\w*|logo\w*|logotip\w*|chizma|vektor|vector|maket|device\s*mockup|анимация\s*кодом|инфографика|презентация|слайд|реклама|сравнение|логотип|бренд)/i;
  const cinemaHintRegex = /(?:ai\s*kino|kino\s*kadr|dron|drone|photorealistic|real\s*life|kinematografik)/i;
  if (hyperHintRegex.test(rawInput)) {
    mode = 'hyperframes';
  } else if (motionHintRegex.test(rawInput) || factCount || wants3D) {
    mode = 'motion-code';
  } else if (cinemaHintRegex.test(rawInput)) {
    mode = 'ai-cinema';
  } else if (duration && duration > 12) {
    mode = 'motion-code';
  }

  // Strip leftover filler words from formatting directives
  const cleanedPrompt = text
    .replace(/\s+(?:vertikal|gorizontal|kvadrat|reels|shorts|tiktok|full\s*hd|1080p|720p)\s+/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    cleanedPrompt: cleanedPrompt || rawInput.trim(),
    duration,
    aspectRatio,
    withAudio,
    targetWidth,
    targetHeight,
    mode,
    targetLanguage,
    factCount,
    wantsEmoji,
    wants3D,
    wantsSimple,
  };
}

/**
 * Translates & enriches user video prompts (Uzbek, Russian, English) into
 * cinematic English motion prompts optimized for LTX-2.5 and Wan/LTX engines.
 */
export async function synthesizeVideoPrompt(
  rawInput: string,
  conversationHistory: any[] = [],
  isImageToVideo = false,
  withAudio = true
): Promise<string> {
  const effectiveInput = rawInput.trim() || (isImageToVideo ? 'bring this image to life with natural smooth cinematic motion' : 'cinematic scenic landscape');

  try {
    const hasHistory = Array.isArray(conversationHistory) && conversationHistory.length > 0;
    const historyContext = hasHistory
      ? conversationHistory
          .slice(-4)
          .map((m: any) => `${m.role === 'user' ? 'User' : 'Context'}: ${typeof m.content === 'string' ? m.content.replace(/!\[.*?\]\(.*?\)/g, '').slice(0, 150) : ''}`)
          .join('\n')
      : '';

    const audioInstruction = withAudio
      ? 'Include a natural matching ambient sound cue (e.g., ocean waves, soft wind, engine sound, footsteps).'
      : 'Do NOT mention sound, music, or audio cues—describe visual motion only.';

    const systemPrompt = isImageToVideo
      ? `You are a cinematic motion director for AI Image-to-Video generators (LTX-2.5).
Rules:
1. Translate the user's motion request (Uzbek, Russian, or English) into a concise, vivid English motion description.
2. Describe natural physical movement, camera motion (slow push-in, gentle pan, subtle parallax), and lighting dynamics.
3. ${audioInstruction}
4. Keep the subject faithful to what the user asked. Never invent unrelated people or objects.
5. Keep output under 50 words. Output ONLY the English prompt, no quotes or commentary.`
      : `You are an elite film director & prompt engineer for AI Video generators (LTX-2.5).
Rules:
1. Translate the user's request (Uzbek, Russian, or English) into a vivid, photorealistic English video prompt.
2. Include subject action, cinematic camera movement (drone flyover, smooth tracking shot, dolly zoom), and lighting (golden hour, neon reflections, volumetric light).
3. ${audioInstruction}
4. Strictly preserve the requested subject (if car -> car, if Samarkand -> Registan Samarkand, if nature -> landscape). Never add unrequested humans.
5. Keep output between 20 and 55 words. Output ONLY the English prompt, no quotes or commentary.`;

    const userPrompt = hasHistory
      ? `Recent context:\n${historyContext}\n\nUser request: "${effectiveInput}"\n\nOutput cinematic English video prompt:`
      : `User request: "${effectiveInput}". Output cinematic English video prompt:`;

    const result = await masterRouter.executeChat({
      model: 'iportal-ai-fast',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.25,
      max_tokens: 140,
      stream: false,
    });

    const synthesized = result?.response?.choices?.[0]?.message?.content?.trim();
    if (synthesized && synthesized.length > 10) {
      return synthesized.replace(/^["']|["']$/g, '').trim();
    }
  } catch (err) {
    console.warn('[VideoPromptSynthesizer] LLM synthesis skipped, using fallback:', err);
  }

  const lower = effectiveInput.toLowerCase();
  for (const [key, mapped] of Object.entries(UZ_RU_VIDEO_MAP)) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-zA-Z0-9а-яА-ЯёЁўқғҳʻ'])${escaped}([^a-zA-Z0-9а-яА-ЯёЁўқғҳʻ']|$)`, 'i');
    if (regex.test(lower)) {
      return withAudio ? mapped : mapped.replace(/,\s*[^,]*(?:sound|ambience|audio).*$/i, '');
    }
  }

  return isImageToVideo
    ? `${effectiveInput}, smooth cinematic camera motion, natural physics, lifelike animation, crisp 24fps`
    : `${effectiveInput}, photorealistic cinematic 4k footage, smooth camera tracking shot, volumetric lighting, realistic motion${withAudio ? ' and natural ambient sound' : ''}`;
}
