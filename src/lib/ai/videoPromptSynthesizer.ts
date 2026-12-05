import { masterRouter } from '../core/router';

const UZ_RU_VIDEO_MAP: Record<string, string> = {
  'mashina': 'sleek luxury sports car speeding along a scenic coastal highway at sunset, smooth tracking shot, engine roar sound',
  'avtomobil': 'modern luxury automobile cruising through illuminated city streets at dusk, dynamic camera pan, ambient traffic audio',
  'tabiat': 'breathtaking lush green mountain valley with waterfall and sunlight rays filtering through pine trees, gentle wind and water sound',
  'tog': 'majestic snow-capped mountain peaks with drifting mist at golden hour, cinematic aerial drone shot, calm wind ambience',
  'dengiz': 'crystal-clear turquoise ocean waves crashing onto rocky shoreline at sunset, slow aerial flyover, ocean wave sounds',
  'shahar': 'futuristic modern metropolis skyline at night with glowing skyscrapers and light trails, smooth cinematic drone movement',
  'toshkent': 'Tashkent modern illuminated cityscape at golden dusk, bustling boulevards, cinematic aerial shot',
  'samarqand': 'Registan square in Samarkand bathed in warm sunrise light, intricate turquoise mosaic architecture, gentle breeze ambience',
  'kosmos': 'deep space cosmic nebula with glowing stars and slowly rotating planet, epic cinematic sci-fi camera drift',
  'sher': 'majestic male lion walking across golden savannah grass at sunset, slow motion wildlife cinematography',
  'ot': 'powerful black Arabian horse galloping across a misty green meadow, mane flowing in the wind, cinematic tracking shot',
  'mushuk': 'adorable fluffy cat looking curiously around and blinking gently in warm sunlit room, shallow depth of field',
  'robot': 'futuristic sleek humanoid robot walking inside a high-tech neon laboratory, smooth mechanical motion, ambient sci-fi sound',
  'yomgʻir': 'cinematic rainy night city street with glowing neon reflections on wet asphalt, gentle rainfall audio',
  'yomgir': 'cinematic rainy night city street with glowing neon reflections on wet asphalt, gentle rainfall audio',
};

/**
 * Translates & enriches user video prompts (Uzbek, Russian, English) into
 * cinematic English motion prompts optimized for LTX-2.5 (Audio+Video) and Wan/LTX engines.
 */
export async function synthesizeVideoPrompt(
  rawInput: string,
  conversationHistory: any[] = [],
  isImageToVideo = false
): Promise<string> {
  const cleanedInput = rawInput
    .replace(/^\/video\s*/i, '')
    .replace(/^generate video\s*/i, '')
    .replace(/^create video\s*/i, '')
    .replace(/^video yarat\s*/i, '')
    .replace(/^video qil\s*/i, '')
    .trim();

  const effectiveInput = cleanedInput || (isImageToVideo ? 'bring this image to life with natural smooth cinematic motion' : rawInput.trim());

  try {
    const hasHistory = Array.isArray(conversationHistory) && conversationHistory.length > 0;
    const historyContext = hasHistory
      ? conversationHistory
          .slice(-4)
          .map((m: any) => `${m.role === 'user' ? 'User' : 'Context'}: ${typeof m.content === 'string' ? m.content.replace(/!\[.*?\]\(.*?\)/g, '').slice(0, 150) : ''}`)
          .join('\n')
      : '';

    const systemPrompt = isImageToVideo
      ? `You are a cinematic motion director for AI Image-to-Video generators (LTX-2.5).
Rules:
1. Translate the user's motion request (Uzbek, Russian, or English) into a concise, vivid English motion + sound description.
2. Describe ONLY natural physical movement, camera motion (slow push-in, gentle pan, subtle parallax), lighting dynamics, and matching ambient sound effects.
3. Keep the subject faithful to what the user asked. Never invent unrelated people or objects.
4. Keep output under 50 words. Output ONLY the English prompt, no quotes or commentary.`
      : `You are an elite film director & prompt engineer for AI Audio+Video generators (LTX-2.5).
Rules:
1. Translate the user's request (Uzbek, Russian, or English) into a vivid, photorealistic English video prompt.
2. Include subject action, cinematic camera movement (drone flyover, smooth tracking shot, dolly zoom), lighting (golden hour, neon reflections, volumetric light), and a natural sound cue (e.g. ocean waves, soft wind, city ambience).
3. Strictly preserve the requested subject (if car -> car, if Samarkand -> Registan Samarkand, if nature -> landscape). Never add unrequested humans.
4. Keep output between 20 and 55 words. Output ONLY the English prompt, no quotes or commentary.`;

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
      return mapped;
    }
  }

  return isImageToVideo
    ? `${effectiveInput}, smooth cinematic camera motion, natural physics, lifelike animation, crisp 24fps`
    : `${effectiveInput}, photorealistic cinematic 4k footage, smooth camera tracking shot, volumetric lighting, realistic motion and ambient sound`;
}
