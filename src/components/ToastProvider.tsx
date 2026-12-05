"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { MotionConfig, motion } from "motion/react";
import { retireLegacyServiceWorker, warmUpBackend } from "@/lib/api";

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
 * Global toast notifications (2.6s auto-dismiss, matching studymw-auth-next).
 * Also wakes the Koyeb backend once per session and cleans up any legacy SW.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState("");
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    warmUpBackend();
    retireLegacyServiceWorker();
  }, []);

  const showToast = useCallback((msg: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(msg);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), 2600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      <MotionConfig reducedMotion="user">
        {children}
        {/* Toast sits above the safe-area / home indicator & bottom tabbar */}
        <motion.div
          role="status"
          aria-live="polite"
          animate={{ opacity: visible ? 1 : 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none fixed bottom-[calc(var(--tabbar-height,4.75rem)+env(safe-area-inset-bottom))] left-1/2 z-50 max-w-[min(90vw,390px)] -translate-x-1/2 rounded-full bg-neutral-900 px-4 py-2 text-center text-xs font-medium text-white shadow-lg"
        >
          {message}
        </motion.div>
      </MotionConfig>
    </ToastContext.Provider>
  );
}
