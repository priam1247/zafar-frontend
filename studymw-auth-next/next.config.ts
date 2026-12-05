import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Skip auto-generating AGENTS.md boilerplate on `next dev`
  agentRules: false,
  // Hide the Next.js dev-tools indicator (the floating "N" badge) — it
  // overlapped the footer copy inside the phone mock-up in the preview.
  devIndicators: false,
};

export default nextConfig;
