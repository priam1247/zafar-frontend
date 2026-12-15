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

/** Human phrase for Retry-After seconds ("20 seconds", "6 hours", "1 day"). */
export function waitPhrase(seconds?: number | null): string {
  if (!seconds || !(seconds > 0)) return "";
  if (seconds <= 1) return "a second";
  if (seconds < 60) return `${Math.ceil(seconds)} seconds`;

  const totalMinutes = Math.ceil(seconds / 60);
  if (totalMinutes < 60) {
    return totalMinutes === 1 ? "a minute" : `${totalMinutes} minutes`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) {
    const hoursText = `${totalHours} hour${totalHours === 1 ? "" : "s"}`;
    return minutes
      ? `${hoursText} ${minutes} minute${minutes === 1 ? "" : "s"}`
      : hoursText;
  }

  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const daysText = `${days} day${days === 1 ? "" : "s"}`;
  return hours
    ? `${daysText} ${hours} hour${hours === 1 ? "" : "s"}`
    : daysText;
}

/** Seconds until the next UTC midnight (02:00 Malawi time), when allowances reset. */
export function secondsUntilUtcMidnight(now: Date = new Date()): number {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 1000));
}

/** Format numeric count with grouping ("1,187"). */
export function groupCount(n: number): string {
  try {
    return Number(n).toLocaleString("en-GB");
  } catch {
    return String(n);
  }
}

const LEADING_LETTER_RE = /^[A-Za-z]/;

/**
 * Human-friendly shelf filename comparator:
 *  - Titles beginning with a letter (`A`–`Z`) ALWAYS sort BEFORE titles
 *    beginning with digits (`0`–`9`) or symbols (e.g. Drime hash filenames
 *    like `1Bp DN-1Bp DN` or year-prefixed files like `2019 Biology`),
 *    so numeric/hash entries appear at the end instead of hijacking the top
 *    of the shelf.
 *  - Within the same bucket, compares naturally (`numeric: true`,
 *    case-insensitive).
 *  - When `direction === "desc"` (`Z -> A`), letters still come first (`Z -> A`)
 *    and numeric/symbol titles stay at the end (`9 -> 0`).
 */
export function compareShelfTitles(
  rawA: string,
  rawB: string,
  direction: "asc" | "desc" = "asc",
): number {
  const a = String(rawA || "")
    .replace(/\.pdf$/i, "")
    .replace(/_/g, " ")
    .trim();
  const b = String(rawB || "")
    .replace(/\.pdf$/i, "")
    .replace(/_/g, " ")
    .trim();

  const aStartsLetter = LEADING_LETTER_RE.test(a);
  const bStartsLetter = LEADING_LETTER_RE.test(b);

  if (aStartsLetter !== bStartsLetter) {
    return aStartsLetter ? -1 : 1;
  }

  const cmp = a.localeCompare(b, undefined, {
    numeric: true,
    sensitivity: "base",
  });
  return direction === "desc" ? -cmp : cmp;
}
