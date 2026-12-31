/**
 * Pure rules for PATCH /admin/settings (V2/M5). Imported directly by the
 * behaviour tests so the real save logic is exercised, not grepped.
 */

export type LimitKey = "papers" | "books" | "notes" | "marking_keys";
export const LIMIT_KEYS: readonly LimitKey[] = [
  "papers",
  "books",
  "notes",
  "marking_keys",
] as const;

export type SettingsBaseline = {
  announcement: string;
  maintenance: boolean;
  featured: string[];
  limits: Partial<Record<LimitKey, number>>;
};

export type SettingsForm = {
  announcement: string;
  maintenance: boolean;
  featuredText: string;
  limits: Record<LimitKey, string>;
};

export type SettingsPatch = {
  announcement?: string;
  maintenance?: boolean;
  featured?: string[];
  limits?: Partial<Record<LimitKey, number>>;
};

export function featuredList(text: string): string[] {
  return text.split("\n").map((s) => s.trim()).filter(Boolean);
}

/** Empty = unchanged. Anything typed must be a whole number >= 0. */
export function parseLimit(raw: string): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return {};
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) {
    return {
      error: "Enter a whole number of 0 or more, or leave blank to keep the current limit.",
    };
  }
  return { value };
}

/**
 * Return only fields that differ from the last successfully loaded settings.
 * `null` means "no changes" — the caller must not send an empty PATCH.
 */
export function changedSettingsPatch(
  baseline: SettingsBaseline,
  form: SettingsForm,
): { patch: SettingsPatch | null; errors: Partial<Record<LimitKey, string>> } {
  const errors: Partial<Record<LimitKey, string>> = {};
  const parsed: Partial<Record<LimitKey, number>> = {};
  for (const key of LIMIT_KEYS) {
    const result = parseLimit(form.limits[key]);
    if (result.error) errors[key] = result.error;
    if (result.value !== undefined) parsed[key] = result.value;
  }
  if (Object.keys(errors).length > 0) return { patch: null, errors };

  const featured = featuredList(form.featuredText);
  const patch: SettingsPatch = {};
  if (form.announcement !== baseline.announcement) patch.announcement = form.announcement;
  if (form.maintenance !== baseline.maintenance) patch.maintenance = form.maintenance;
  if (featured.join("\n") !== baseline.featured.join("\n")) patch.featured = featured;

  const changedLimits: Partial<Record<LimitKey, number>> = {};
  for (const key of LIMIT_KEYS) {
    if (parsed[key] !== undefined && parsed[key] !== baseline.limits[key]) {
      changedLimits[key] = parsed[key];
    }
  }
  if (Object.keys(changedLimits).length > 0) patch.limits = changedLimits;

  return { patch: Object.keys(patch).length > 0 ? patch : null, errors };
}
