import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static HTML/CSS/JS export to `web/` so Cloudflare Workers (`zafar-frontend`,
  // whose dashboard asset directory is `web`) serves the new Next.js build
  // directly with zero Node runtime and zero dashboard reconfiguration!
  output: "export",
  // Fixed build ID so a fresh build is byte-comparable with the committed ./web
  // tree. CI diffs the entire directory (chunks + RSC payloads), not just HTML.
  generateBuildId: async () => "studymw-static",
  // Keep `next dev`'s HMR/type artifacts out of the production static export.
  distDir: process.env.NODE_ENV === "development" ? ".next" : "web",
  // Permit the local and Arena proxy origins used for the development preview.
  allowedDevOrigins: ["localhost", "127.0.0.1", "[::1]", "*.e2b.app"],
  images: {
    unoptimized: true,
  },
  // Skip auto-generating AGENTS.md boilerplate on `next dev` / `next build`
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  // Hide the Next.js dev-tools indicator (the floating "N" badge) so it never
  // overlaps the footer or bottom tab bar in mobile previews.
  devIndicators: false,
};

export default nextConfig;
