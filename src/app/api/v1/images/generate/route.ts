import { NextRequest, NextResponse } from 'next/server';
import { synthesizeImagePrompt } from '@/lib/ai/imagePromptSynthesizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { prompt, messages = [], width = 1024, height = 1024, seed } = body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return NextResponse.json(
        { success: false, error: 'Prompt text is required.' },
        { status: 400 }
      );
    }

    const rawInput = prompt.trim();
    let finalWidth = Number(width) || 1024;
    let finalHeight = Number(height) || 1024;

    // Extract image dimensions or aspect ratio from prompt if user wrote default 1024x1024
    if (finalWidth === 1024 && finalHeight === 1024) {
      const dimMatch = rawInput.match(/\b(\d{3,4})\s*[x×*]\s*(\d{3,4})\b/i);
      if (dimMatch) {
        const w = parseInt(dimMatch[1], 10);
        const h = parseInt(dimMatch[2], 10);
        if (w >= 256 && w <= 2048 && h >= 256 && h <= 2048) {
          finalWidth = w;
          finalHeight = h;
        }
      } else if (/\b9\s*[:/]\s*16\b|vertikal|vertical|portrait|reels|stories|wallpaper/i.test(rawInput)) {
        finalWidth = 768;
        finalHeight = 1344;
      } else if (/\b16\s*[:/]\s*9\b|gorizontal|horizontal|landscape|widescreen|banner|youtube/i.test(rawInput)) {
        finalWidth = 1344;
        finalHeight = 768;
      }
    }
    
    // Synthesize accurate English prompt preserving the exact subject
    const finalPrompt = await synthesizeImagePrompt(rawInput, messages);
    const randomSeed = seed || Math.floor(Math.random() * 1000000);
    const encodedPrompt = encodeURIComponent(finalPrompt);
    
    // High resolution image pipeline with multi-model capability
    const rawCdnUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${finalWidth}&height=${finalHeight}&model=flux&seed=${randomSeed}&nologo=true&enhance=true`;
    const fallbackCdnUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${finalWidth}&height=${finalHeight}&model=turbo&seed=${randomSeed}&nologo=true`;
    
    const proxyUrl = `/api/v1/images/proxy?prompt=${encodedPrompt}&width=${finalWidth}&height=${finalHeight}&url=${encodeURIComponent(rawCdnUrl)}&fallback=${encodeURIComponent(fallbackCdnUrl)}`;

    return NextResponse.json({
      success: true,
      imageUrl: proxyUrl,
      rawUrl: rawCdnUrl,
      fallbackUrl: fallbackCdnUrl,
      prompt: finalPrompt,
      originalPrompt: rawInput,
      seed: randomSeed,
      width: finalWidth,
      height: finalHeight,
      model: 'iportal-image',
      created: Date.now(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Image generation error' },
      { status: 500 }
    );
  }
}
