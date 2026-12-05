/**
 * Cross-route state for the email verification flow.
 *
 * The original single-file preview kept `pendingEmail` / `pendingUsername`
 * in a JS variable because everything lived on one page. With real routes,
 * sessionStorage plays that role: it survives the /signup → /verify
 * navigation and same-tab reloads, and needs no provider.
 */

const EMAIL_KEY = "studymw.pendingEmail";
const USERNAME_KEY = "studymw.pendingUsername";

export function setPendingAuth({
  email,
  username,
}: {
  email: string;
  username: string;
}) {
  try {
    window.sessionStorage.setItem(EMAIL_KEY, email);
    if (username) {
      window.sessionStorage.setItem(USERNAME_KEY, username);
    } else {
      window.sessionStorage.removeItem(USERNAME_KEY);
    }
  } catch {
    // Storage unavailable (private mode etc.) — preview falls back to defaults.
  }
}

export function getPendingEmail(): string {
  try {
    return window.sessionStorage.getItem(EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function getPendingUsername(): string {
  try {
    return window.sessionStorage.getItem(USERNAME_KEY) ?? "";
  } catch {
    return "";
  }
}
