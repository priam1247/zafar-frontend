import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static HTML/CSS/JS export to `out/` so Cloudflare Pages / Workers static
  // assets serve it directly with zero Node runtime, matching Koyeb CORS.
  output: "export",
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
