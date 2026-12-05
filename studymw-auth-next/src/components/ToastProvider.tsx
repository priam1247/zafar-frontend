"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import { MotionConfig, motion } from "motion/react";

type ToastContextValue = {
  showToast: (message: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

/**
 * Global toast notifications (2.5s auto-dismiss, like the original page).
 * <MotionConfig reducedMotion="user"> wraps the whole tree so every Motion
 * animation automatically respects `prefers-reduced-motion`.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState("");
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(msg);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), 2500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      <MotionConfig reducedMotion="user">
        {children}
        {/* Toast sits above the safe-area / home indicator */}
        <motion.div
          role="status"
          aria-live="polite"
          animate={{ opacity: visible ? 1 : 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2 rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white shadow-lg"
        >
          {message}
        </motion.div>
      </MotionConfig>
    </ToastContext.Provider>
  );
}
