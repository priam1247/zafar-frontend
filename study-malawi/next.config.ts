import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained production server output for deployment (.next/standalone).
  output: 'standalone',
  // Allow the sandbox preview gateway's Host header.
  allowedDevOrigins: ['*'],
  // Keep the preview clean: no floating dev-tools badge over the UI.
  devIndicators: false,
};

export default nextConfig;
