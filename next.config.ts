import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['@napi-rs/canvas', 'msedge-tts', 'three', 'playwright-core', 'gsap'],
  outputFileTracingExcludes: {
    '/**/*': ['./gigaam_env/**/*', './data/**/*', './.agents/**/*'],
  },
};

export default nextConfig;
