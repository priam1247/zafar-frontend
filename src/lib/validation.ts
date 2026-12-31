/**
 * Shared, dependency-free validation used by both auth screens (L2) and
 * imported directly by the behaviour tests (V9/M6). No React, no Next, no
 * browser globals: Node can import this file with its native type stripping.
 */

export const BCRYPT_MAX_PASSWORD_BYTES = 72;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DISPLAY_NAME_MAX = 100;
// Display names are names, not login credentials: spaces and Unicode are fine.
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
export const GMAIL_RE = /@(?:gmail|googlemail)\.com$/i;

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** Same rule on sign-up and password reset: 8+ chars, <=72 UTF-8 bytes. */
export function passwordError(value: string): string | undefined {
  if (value.length < 8) return "Password must be at least 8 characters";
  if (value.length > 128 || utf8ByteLength(value) > BCRYPT_MAX_PASSWORD_BYTES) {
    return "Password must be at most 72 bytes";
  }
  return undefined;
}

/** Registration is Gmail-only, matching the backend's delivery contract. */
export function signupEmailError(value: string): string | undefined {
  if (!EMAIL_RE.test(value)) return "Enter a valid email address";
  if (!GMAIL_RE.test(value)) {
    return "Use a @gmail.com address — that is where we send your verification code";
  }
  return undefined;
}

/** Login is email-first; legacy generated usernames remain a quiet fallback. */
export function loginIdentifierError(value: string): string | undefined {
  if (!value || value.length < 3) return "Enter your email address";
  if (value.includes("@") && !EMAIL_RE.test(value)) {
    return "Enter a valid email address";
  }
  return undefined;
}

/** One normalized rule for sign-up and Settings, matching the API's 1–100. */
export function normalizeDisplayName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function displayNameError(value: string): string | undefined {
  const name = normalizeDisplayName(value);
  if (!name) return "Enter a display name";
  if ([...name].length > DISPLAY_NAME_MAX) {
    return `Display name must be at most ${DISPLAY_NAME_MAX} characters`;
  }
  if (CONTROL_CHARS_RE.test(name)) {
    return "Display name contains unsupported characters";
  }
  return undefined;
}
