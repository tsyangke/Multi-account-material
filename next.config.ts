import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "*": [
      "./release/**",
      "./node_modules/electron/**",
      "./node_modules/electron-builder/**",
      "./.next/cache/**",
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "500mb",
    },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "pic.iqiyipic.com" },
    ],
  },
};

export default nextConfig;
