/**
 * Shared, dependency-free validation used by both auth screens (L2) and
 * imported directly by the behaviour tests (V9/M6). No React, no Next, no
 * browser globals: Node can import this file with its native type stripping.
 */

export const BCRYPT_MAX_PASSWORD_BYTES = 72;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DISPLAY_NAME_RE = /^[a-zA-Z0-9_]+$/;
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

export function displayNameError(value: string): string | undefined {
  if (value.length < 3) return "Display name must be at least 3 characters";
  if (!DISPLAY_NAME_RE.test(value)) return "Only letters, numbers, and underscores";
  return undefined;
}
