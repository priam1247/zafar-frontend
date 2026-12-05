"use client";

import { motion } from "motion/react";

/**
 * Route enter animation — the App Router re-mounts this template on every
 * navigation, which is the idiomatic place for page-level transitions.
 * Mirrors the original `fadeSlideUp` keyframes (opacity + 8px slide, 0.22s).
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      className="flex min-h-dvh w-full flex-col items-center justify-center gap-3 sm:p-6"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
