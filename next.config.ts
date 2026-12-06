import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['@napi-rs/canvas', 'msedge-tts', 'three'],
  outputFileTracingExcludes: {
    '/**/*': ['./gigaam_env/**/*', './data/**/*'],
  },
};

export default nextConfig;
