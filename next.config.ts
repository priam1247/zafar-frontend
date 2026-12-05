import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static HTML/CSS/JS export to `web/` so Cloudflare Workers (`zafar-frontend`,
  // whose dashboard asset directory is `web`) serves the new Next.js build
  // directly with zero Node runtime and zero dashboard reconfiguration!
  output: "export",
  distDir: "web",
  images: {
    unoptimized: true,
  },
  // Skip auto-generating AGENTS.md boilerplate on `next dev`
  agentRules: false,
  // Hide the Next.js dev-tools indicator (the floating "N" badge) so it never
  // overlaps the footer or bottom tab bar in mobile previews.
  devIndicators: false,
};

export default nextConfig;
