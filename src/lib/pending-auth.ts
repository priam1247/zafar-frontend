/**
 * Cross-route state for the email verification & password reset flows.
 * Kept in sessionStorage so /signup -> /verify or tab reloads while checking
 * Gmail on a phone never lose the pending email address.
 */

const EMAIL_KEY = "studymw.pendingEmail";
const USERNAME_KEY = "studymw.pendingUsername";

export function setPendingAuth({
  email,
  username = "",
}: {
  email: string;
  username?: string;
}) {
  if (typeof window === "undefined") return;
  try {
    if (email) {
      window.sessionStorage.setItem(EMAIL_KEY, email);
    } else {
      window.sessionStorage.removeItem(EMAIL_KEY);
    }
    if (username) {
      window.sessionStorage.setItem(USERNAME_KEY, username);
    } else {
      window.sessionStorage.removeItem(USERNAME_KEY);
    }
  } catch {
    // Storage unavailable (private mode etc.)
  }
}

export function getPendingEmail(): string {
  if (typeof window === "undefined") return "";
  try {
    return (
      window.sessionStorage.getItem(EMAIL_KEY) ||
      window.sessionStorage.getItem("zafar_pending_email") ||
      ""
    );
  } catch {
    return "";
  }
}

export function getPendingUsername(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(USERNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function clearPendingAuth() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(EMAIL_KEY);
    window.sessionStorage.removeItem(USERNAME_KEY);
    window.sessionStorage.removeItem("zafar_pending_email");
  } catch {
    // ignore
  }
}
