/** Join class names, skipping falsy values (tiny clsx replacement). */
export function cn(
  ...parts: Array<string | false | null | undefined>
): string {
  return parts.filter(Boolean).join(" ");
}

/** Format byte size for document cards ("842 KB", "8.4 MB"), or "" if unknown. */
export function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? `${Math.ceil(bytes / 1024)} KB` : `${mb.toFixed(1)} MB`;
}

/** Format large byte sizes for admin operations ("—", "12.4 MB", "1.2 GB"). */
export function formatAdminBytes(bytes?: number | null): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return "\u2014";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let value = bytes;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

/** Format ISO timestamp for admin tables ("05 Dec 2026, 14:20"). */
export function formatWhen(iso?: string | null): string {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

/** Human phrase for Retry-After seconds ("20 seconds", "a minute"). */
export function waitPhrase(seconds?: number | null): string {
  if (!seconds || !(seconds > 0)) return "";
  if (seconds <= 1) return "a second";
  if (seconds < 60) return `${Math.round(seconds)} seconds`;
  const mins = Math.ceil(seconds / 60);
  return mins === 1 ? "a minute" : `${mins} minutes`;
}

/** Format numeric count with grouping ("1,187"). */
export function groupCount(n: number): string {
  try {
    return Number(n).toLocaleString("en-GB");
  } catch {
    return String(n);
  }
}
