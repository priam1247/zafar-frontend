"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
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
    if (!msg.trim()) return;
    if (timer.current) clearTimeout(timer.current);
    setMessage(msg);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), 2600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      <MotionConfig reducedMotion="user">
        {children}
        {/* Mount only while a message is visible so SSR never paints an empty pill. */}
        <AnimatePresence initial={false}>
          {visible && message.trim() && (
            <motion.div
              key="toast"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              className="toast"
            >
              {message}
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ToastContext.Provider>
  );
}
