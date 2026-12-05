"use client";

import { motion } from "motion/react";

/**
 * Re-mounts on every auth route change, playing a subtle fade-in matching
 * `studymw-auth-next`.
 */
export default function AuthTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <motion.div
      className="flex min-h-0 flex-1 flex-col items-center justify-center w-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
