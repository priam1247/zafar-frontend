"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { retireLegacyServiceWorker, warmUpBackend } from "@/lib/api";

type ToastOptions = { busy?: boolean };

type ToastContextValue = {
  showToast: (message: string, options?: ToastOptions) => void;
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
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    warmUpBackend();
    retireLegacyServiceWorker();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const showToast = useCallback((msg: string, options?: ToastOptions) => {
    if (!msg.trim()) return;
    if (timer.current) clearTimeout(timer.current);
    setMessage(msg);
    setBusy(Boolean(options?.busy));
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), 2600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {/* Render the notification only when it has content; no motion runtime is needed. */}
      {visible && message.trim() && (
        <div key={message} role="status" aria-live="polite" className="toast">
          {busy && <span className="toast-spinner" aria-hidden="true" />}
          <span>{message}</span>
        </div>
      )}
    </ToastContext.Provider>
  );
}
