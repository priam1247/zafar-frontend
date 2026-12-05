"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { AppShell, type NavTabId, type QuotaBadgeState } from "./AppShell";
import { useToast } from "./ToastProvider";
import {
  type DriveDoc,
  type QuotaResponse,
  type QuotaSection,
  type ShelfSection,
  ApiError,
  FILE_TIMEOUT_MS,
  LIST_TIMEOUT_MS,
  QUOTA_SECTIONS,
  TICKET_TIMEOUT_MS,
  authGet,
  authGetMeta,
  authPostJSON,
  confirmDownload,
  fetchSiteConfig,
  fetchWithTimeout,
  getApiBaseUrl,
  getRecentDownloads,
  queueConfirm,
  readQuotaBucket,
  recordDownload,
  safeMessage,
  submitFileReport,
} from "@/lib/api";
import { isDemoMode } from "@/lib/demo";
import { useFocusTrap } from "@/lib/use-focus-trap";
import {
  cn,
  compareShelfTitles,
  formatSize,
  groupCount,
  waitPhrase,
} from "@/lib/utils";

const PAGE_SIZE = 200;

export type ShelfVariant = "books" | "papers" | "notes" | "marking_keys";

type SortKey = "name-asc" | "name-desc" | "size-desc" | "size-asc";

type DownloadTicket = {
  download_id: string | number;
  url: string;
  expires_in?: number;
  quota?: QuotaResponse;
};

function cleanDisplayTitle(name: string): string {
  return name.replace(/\.pdf$/i, "").replace(/_/g, " ").trim();
}

function safePdfFilename(name: string): string {
  const base = name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "StudyMW-Document";
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

function isUsefulCategory(section: ShelfSection, rawName: string): boolean {
  const key = String(rawName || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");
  if (!key) return false;
  const redundant = new Set([
    section,
    "books",
    "book",
    "papers",
    "past papers",
    "primary",
    "notes",
    "note",
    "marking keys",
    "marking key",
    "secondary",
  ]);
  return !redundant.has(key);
}

function formatCategoryLabel(raw: string): string {
  // Clarify the sorted `troy website` Marking Keys subfolder codes
  if (raw === "MK MSCE Mock") return "MSCE Mock";
  if (raw === "MK JCE") return "JCE Maneb";
  return raw;
}

const REPORT_REASONS = [
  "Broken or corrupt PDF",
  "File too large / failed to download",
  "Wrong subject, form, or year",
  "Duplicate or missing pages",
  "Other issue",
] as const;

export function ShelfScreen({ variant }: { variant: ShelfVariant }) {
  const { showToast } = useToast();

  // Past Papers shelf toggles between Secondary (`papers`: MSCE/JCE) and Primary (`primary`: PSLC)
  const [paperLevel, setPaperLevel] = useState<"papers" | "primary">("papers");

  const activeSection: ShelfSection =
    variant === "papers"
      ? paperLevel
      : variant === "books"
        ? "books"
        : variant === "notes"
          ? "notes"
          : "marking-keys";

  const quotaSection: QuotaSection =
    activeSection === "primary" ? "papers" : activeSection;

  const navTab: NavTabId =
    variant === "marking_keys" ? "marking-keys" : variant;

  const meta = useMemo(() => {
    switch (variant) {
      case "books":
        return {
          title: "Books",
          subtitle:
            "Form 1–4 secondary textbooks and revision guides — free every day.",
          searchPlaceholder: "Search textbooks by Form 1–4, subject, or title…",
          emptyNoun: "books",
          filterHeading: "Form level",
        };
      case "papers":
        return {
          title: "Past Papers",
          subtitle:
            paperLevel === "primary"
              ? "Primary school PSLC past papers & textbooks — shared daily papers allowance."
              : "MSCE & JCE MANEB and mock past examination papers — free every day.",
          searchPlaceholder:
            paperLevel === "primary"
              ? "Search PSLC papers or Standard 1–8 resources…"
              : "Search MSCE or JCE papers by subject, Mock/MANEB, or year…",
          emptyNoun: "past papers",
          filterHeading: paperLevel === "primary" ? "Primary folder" : "Exam series",
        };
      case "notes":
        return {
          title: "Notes",
          subtitle:
            "Subject study notes, pamphlets, and exam syllabuses across 15 subjects.",
          searchPlaceholder: "Search study notes by subject, form, or topic…",
          emptyNoun: "notes",
          filterHeading: "Subject folder",
        };
      case "marking_keys":
        return {
          title: "Marking Keys",
          subtitle:
            "Official MANEB & mock marking schemes with step-by-step mark allocations.",
          searchPlaceholder: "Search marking keys by subject, MSCE/JCE, or year…",
          emptyNoun: "marking keys",
          filterHeading: "Exam series",
        };
    }
  }, [variant, paperLevel]);

  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("name-asc");

  const [items, setItems] = useState<DriveDoc[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [slowLoading, setSlowLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [quotaRaw, setQuotaRaw] = useState<QuotaResponse | null>(null);
  const [quotaBadge, setQuotaBadge] = useState<QuotaBadgeState>(null);
  const [featuredIds, setFeaturedIds] = useState<Set<string>>(new Set());
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [activeDownloadId, setActiveDownloadId] = useState<string | null>(null);
  const [downloadStage, setDownloadStage] = useState<string>("");
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());

  const [reportDoc, setReportDoc] = useState<DriveDoc | null>(null);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportNote, setReportNote] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const reportTrapRef = useFocusTrap(Boolean(reportDoc));

  const loadSeqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync URL `?section=primary`, `?category=...`, `?q=...`, plus `/` shortcut
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      variant === "papers" &&
      (params.get("section") === "primary" || params.get("level") === "primary")
    ) {
      setPaperLevel("primary");
    }
    const cat = params.get("category");
    if (cat) setSelectedCategory(cat);
    const q = params.get("q");
    if (q) {
      setSearchInput(q);
      setDebouncedQuery(q);
    }

    const recent = getRecentDownloads();
    setDownloadedIds(new Set(recent.map((r) => String(r.id))));

    fetchSiteConfig()
      .then((cfg) => {
        if (cfg?.featured && Array.isArray(cfg.featured)) {
          setFeaturedIds(new Set(cfg.featured.map(String)));
        }
      })
      .catch(() => {});

    function onSlashKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        e.key === "/" &&
        tag !== "INPUT" &&
        tag !== "TEXTAREA" &&
        tag !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onSlashKey);
    return () => document.removeEventListener("keydown", onSlashKey);
  }, [variant]);

  // Debounce search input (300ms)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Apply server quota object into header pill & spare-allowance banner
  const applyQuota = useCallback(
    (q: QuotaResponse | null | undefined) => {
      if (!q) return;
      setQuotaRaw(q);
      const b = readQuotaBucket(q, activeSection);
      if (b.left !== null && b.limit !== null && b.limit > 0) {
        setQuotaBadge({
          section: quotaSection,
          left: b.left,
          limit: b.limit,
        });
      }
    },
    [activeSection, quotaSection],
  );

  const refreshQuota = useCallback(async () => {
    try {
      const q = await authGet<QuotaResponse>("/auth/quota");
      applyQuota(q);
      return q;
    } catch {
      return null;
    }
  }, [applyQuota]);

  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota]);

  // Load categories from `GET /drive/categories?section=...` (array of strings)
  useEffect(() => {
    let cancelled = false;
    setCategories([]);

    authGet<unknown>(
      `/drive/categories?section=${encodeURIComponent(activeSection)}`,
      { timeout: LIST_TIMEOUT_MS, attempts: 2 },
    )
      .then((res) => {
        if (cancelled || !Array.isArray(res)) return;
        const names = res
          .map((item) =>
            typeof item === "string"
              ? item
              : item && typeof item === "object" && "name" in item
                ? String((item as { name: unknown }).name)
                : "",
          )
          .filter((n) => isUsefulCategory(activeSection, n));
        setCategories(names);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  // Load paginated items from `GET /drive/papers?section=...&category=...&q=...&limit=50&offset=...`
  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const seq = ++loadSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setSlowLoading(false);
        setErrorMsg(null);
      }

      const qs = new URLSearchParams({
        section: activeSection,
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      if (selectedCategory) qs.set("category", selectedCategory);
      if (debouncedQuery) qs.set("q", debouncedQuery);

      try {
        const res = await authGetMeta<DriveDoc[]>(
          `/drive/papers?${qs.toString()}`,
          {
            timeout: LIST_TIMEOUT_MS,
            attempts: 2,
            onRetry: () => {
              if (seq === loadSeqRef.current) setSlowLoading(true);
            },
          },
        );
        if (seq !== loadSeqRef.current) return;

        const batch = Array.isArray(res.data) ? res.data : [];
        setItems((prev) => {
          if (!append) return batch;
          const seen = new Set(prev.map((d) => d.id));
          return [...prev, ...batch.filter((d) => !seen.has(d.id))];
        });

        const nextOffset = offset + batch.length;
        if (res.total !== null) {
          setTotalCount(res.total);
          setHasMore(nextOffset < res.total && batch.length > 0);
        } else {
          setTotalCount(null);
          setHasMore(batch.length === PAGE_SIZE);
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        const msg =
          err instanceof ApiError && err.status === 429
            ? `Too many requests right now. Try again in ${waitPhrase(err.retryAfter) || "a moment"}.`
            : safeMessage(
                err,
                "Couldn't load this shelf right now. Check your connection and try again.",
              );
        setErrorMsg(msg);
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
          setSlowLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [activeSection, selectedCategory, debouncedQuery],
  );

  useEffect(() => {
    void fetchPage(0, false);
  }, [fetchPage]);

  // Sorted items view (letters A–Z always sort ahead of leading digits/symbols)
  const sortedItems = useMemo(() => {
    const copy = items.slice();
    copy.sort((a, b) => {
      const sizeA = a.size_bytes ?? a.size ?? 0;
      const sizeB = b.size_bytes ?? b.size ?? 0;
      switch (sortBy) {
        case "name-desc":
          return compareShelfTitles(a.name, b.name, "desc");
        case "size-desc":
          return sizeB - sizeA || compareShelfTitles(a.name, b.name, "asc");
        case "size-asc":
          return sizeA - sizeB || compareShelfTitles(a.name, b.name, "asc");
        case "name-asc":
        default:
          return compareShelfTitles(a.name, b.name, "asc");
      }
    });
    return copy;
  }, [items, sortBy]);

  // Compute spare allowances in other shelves when this shelf hits 0
  const spareSummary = useMemo(() => {
    if (!quotaRaw || !quotaBadge || quotaBadge.left > 0) return null;
    const parts: string[] = [];
    for (const sec of QUOTA_SECTIONS) {
      if (sec === quotaSection) continue;
      const b = readQuotaBucket(quotaRaw, sec);
      if (b.left && b.left > 0) {
        const label =
          sec === "marking-keys"
            ? b.left === 1
              ? "marking key"
              : "marking keys"
            : b.left === 1
              ? sec.replace(/s$/, "")
              : sec;
        parts.push(`${b.left} ${label}`);
      }
    }
    return parts.length
      ? `You still have ${parts.join(", ")} available today on the other shelves.`
      : "All daily download allowances are used for today — everything refills at 02:00 Malawi time.";
  }, [quotaRaw, quotaBadge, quotaSection]);

  // 2-Phase Signed Download + Persistent Confirm Queue
  async function handleDownload(doc: DriveDoc) {
    if (downloadBusy) {
      showToast("One download at a time — finishing the current file first.");
      return;
    }

    // Re-verify against server if local badge says 0 (in case a reservation expired or UTC day rolled over)
    if (quotaBadge && quotaBadge.left <= 0) {
      const latest = await refreshQuota();
      const b = readQuotaBucket(latest, activeSection);
      if (!b.left || b.left <= 0) {
        showToast("Daily limit reached for this shelf.");
        return;
      }
    }

    setDownloadBusy(true);
    setActiveDownloadId(doc.id);
    setDownloadStage("Preparing…");

    try {
      // Phase 1: Request signed download ticket (`?section=` is mandatory on Koyeb!)
      const ticket = await authPostJSON<DownloadTicket>(
        `/drive/download/${encodeURIComponent(doc.id)}?section=${encodeURIComponent(activeSection)}`,
        null,
        { timeout: TICKET_TIMEOUT_MS },
      );

      if (ticket?.quota) {
        applyQuota(ticket.quota);
      }

      if (!ticket?.url) {
        throw new ApiError("Download could not start — try again.", {
          status: 502,
        });
      }

      const resolvedUrl =
        ticket.url.startsWith("http://") ||
        ticket.url.startsWith("https://") ||
        ticket.url.startsWith("data:")
          ? ticket.url
          : `${getApiBaseUrl()}${ticket.url.startsWith("/") ? "" : "/"}${ticket.url}`;

      const filename = safePdfFilename(doc.name);
      setDownloadStage("Downloading…");

      if (isDemoMode() || resolvedUrl.startsWith("data:")) {
        const a = document.createElement("a");
        a.href = resolvedUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        const resp = await fetchWithTimeout(resolvedUrl, {}, FILE_TIMEOUT_MS);
        if (!resp.ok) {
          let workerText = "";
          try {
            workerText = (await resp.text()).trim();
          } catch {
            // ignore
          }
          if (resp.status === 403) {
            throw new ApiError(
              "That download link expired before finishing. Tap Download again for a fresh link.",
              { status: 403 },
            );
          }
          if (workerText && /too large|report it/i.test(workerText)) {
            throw new ApiError(workerText, { status: resp.status });
          }
          throw new ApiError(
            "Could not finish downloading the PDF. Your allowance was not permanently charged.",
            { status: resp.status },
          );
        }

        const blob = await resp.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        // Keep blob URL alive for 60s so iOS Safari finishes writing to Downloads
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      }

      // File is now saved on device! Mark card & local history immediately
      setDownloadedIds((prev) => {
        const next = new Set(prev);
        next.add(String(doc.id));
        return next;
      });
      recordDownload({
        id: String(doc.id),
        name: filename,
        category: doc.category || "",
        section: activeSection,
      });

      // Phase 2: Queue & confirm download (`POST /drive/confirm/{download_id}`)
      queueConfirm(ticket.download_id);
      try {
        await confirmDownload(ticket.download_id);
      } catch {
        // Stays queued in localStorage for automatic retry on next page load
      }
      void refreshQuota();
      showToast(`Saved ${cleanDisplayTitle(doc.name)}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setQuotaBadge((prev) =>
          prev ? { ...prev, left: 0 } : { section: quotaSection, left: 0, limit: 1 },
        );
        void refreshQuota();
        showToast("Daily allowance reached for this shelf.");
      } else {
        void refreshQuota();
        showToast(
          safeMessage(
            err,
            "Could not download the file. Check your connection and try again.",
          ),
        );
      }
    } finally {
      setDownloadBusy(false);
      setActiveDownloadId(null);
      setDownloadStage("");
    }
  }

  useEffect(() => {
    if (!reportDoc) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !reportSubmitting) {
        setReportDoc(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reportDoc, reportSubmitting]);

  function openReportDialog(doc: DriveDoc) {
    setReportDoc(doc);
    setReportReason(REPORT_REASONS[0]);
    setReportNote("");
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportDoc || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await submitFileReport({
        file_id: String(reportDoc.id),
        reason: reportReason,
        note: reportNote,
      });
      setReportDoc(null);
      showToast("Thanks — your report has been sent to the STUDYMW team.");
    } catch (err) {
      showToast(
        safeMessage(err, "Could not submit that report right now. Try again."),
      );
    } finally {
      setReportSubmitting(false);
    }
  }

  return (
    <AppShell
      activeTab={navTab}
      title={meta.title}
      subtitle={meta.subtitle}
      quotaBadge={quotaBadge}
    >
      {/* Honest Exhausted-Bucket Notice */}
      {quotaBadge && quotaBadge.left <= 0 && (
        <div
          role="status"
          className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-relaxed text-amber-950"
        >
          <p className="font-bold">
            You&apos;ve used today&apos;s {meta.emptyNoun} allowance
          </p>
          <p className="mt-1 text-amber-900/90">
            {spareSummary ||
              "Your allowance resets automatically at 02:00 Malawi time (00:00 UTC)."}
          </p>
        </div>
      )}

      {/* Secondary vs Primary Segmented Switch (Past Papers shelf only) */}
      {variant === "papers" && (
        <div
          role="group"
          aria-label="Choose education level"
          className="mb-4 grid grid-cols-2 gap-1.5 rounded-full border border-line bg-field p-1 sm:max-w-[380px]"
        >
          <button
            type="button"
            aria-pressed={paperLevel === "papers"}
            onClick={() => {
              if (paperLevel !== "papers") {
                setPaperLevel("papers");
                setSelectedCategory("");
              }
            }}
            className={cn(
              "rounded-full py-2 text-xs font-semibold transition",
              paperLevel === "papers"
                ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm"
                : "text-neutral-600 hover:text-neutral-900",
            )}
          >
            Secondary (MSCE &amp; JCE)
          </button>
          <button
            type="button"
            aria-pressed={paperLevel === "primary"}
            onClick={() => {
              if (paperLevel !== "primary") {
                setPaperLevel("primary");
                setSelectedCategory("");
              }
            }}
            className={cn(
              "rounded-full py-2 text-xs font-semibold transition",
              paperLevel === "primary"
                ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm"
                : "text-neutral-600 hover:text-neutral-900",
            )}
          >
            Primary (PSLC)
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
          />
        </svg>
        <input
          ref={searchInputRef}
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={meta.searchPlaceholder}
          aria-label={meta.searchPlaceholder}
          enterKeyHint="search"
          className="h-12 w-full rounded-2xl border border-line bg-field pl-11 pr-10 text-[16px] text-neutral-900 placeholder:text-neutral-400 transition focus:border-brand-700 focus:bg-white focus:outline-none sm:text-sm"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-neutral-200/80 text-xs text-neutral-600 hover:bg-neutral-300"
          >
            ✕
          </button>
        )}
      </div>

      {/* Category Filter Strip */}
      {categories.length > 0 && (
        <div
          role="region"
          aria-label={meta.filterHeading}
          className="no-scrollbar -mx-4 mt-3.5 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
        >
          <button
            type="button"
            aria-pressed={selectedCategory === ""}
            onClick={() => setSelectedCategory("")}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
              selectedCategory === ""
                ? "border-transparent bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm"
                : "border-line bg-field text-neutral-700 hover:border-brand-700/40 hover:bg-white",
            )}
          >
            All
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(active ? "" : cat)}
                className={cn(
                  "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
                  active
                    ? "border-transparent bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm"
                    : "border-line bg-field text-neutral-700 hover:border-brand-700/40 hover:bg-white",
                )}
              >
                {formatCategoryLabel(cat)}
              </button>
            );
          })}
        </div>
      )}

      {/* Results Count + Sort Selector */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs text-neutral-500">
          {loading ? (
            slowLoading ? (
              "Waking up the library catalogue — hang tight…"
            ) : (
              "Loading shelf…"
            )
          ) : errorMsg ? (
            "—"
          ) : totalCount !== null ? (
            <>
              <strong className="font-semibold text-neutral-800">
                {groupCount(totalCount)}
              </strong>{" "}
              {totalCount === 1
                ? meta.emptyNoun.replace(/s$/, "")
                : meta.emptyNoun}
            </>
          ) : (
            <>
              <strong className="font-semibold text-neutral-800">
                {groupCount(sortedItems.length)}
                {hasMore ? "+" : ""}
              </strong>{" "}
              {meta.emptyNoun}
            </>
          )}
        </span>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          aria-label={hasMore ? "Sort loaded results" : "Sort results"}
          className="select-clean h-9 rounded-xl border border-line bg-field pl-3 text-xs font-semibold text-neutral-700 transition focus:border-brand-700 focus:bg-white focus:outline-none"
        >
          <option value="name-asc">
            {hasMore ? "Sort loaded: A → Z" : "Name (A → Z)"}
          </option>
          <option value="name-desc">
            {hasMore ? "Sort loaded: Z → A" : "Name (Z → A)"}
          </option>
          <option value="size-desc">
            {hasMore ? "Sort loaded: Largest" : "Largest first"}
          </option>
          <option value="size-asc">
            {hasMore ? "Sort loaded: Smallest" : "Smallest first"}
          </option>
        </select>
      </div>

      {/* Loading Skeletons */}
      {loading && (
        <div
          aria-busy="true"
          aria-label="Loading files"
          className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex animate-pulse items-center justify-between gap-3 rounded-2xl border border-line bg-field p-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-3/4 rounded bg-neutral-200" />
                <div className="h-3 w-1/2 rounded bg-neutral-200/80" />
              </div>
              <div className="h-9 w-24 shrink-0 rounded-full bg-neutral-200" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && errorMsg && (
        <div className="mt-6 flex flex-col items-center rounded-2xl border border-red-200 bg-red-50/70 px-6 py-8 text-center">
          <p className="text-sm font-bold text-red-900">
            Couldn&apos;t load {meta.emptyNoun}
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-red-700">
            {errorMsg}
          </p>
          <button
            type="button"
            onClick={() => void fetchPage(0, false)}
            className="mt-4 rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
          >
            Try again
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !errorMsg && sortedItems.length === 0 && (
        <div className="mt-6 flex flex-col items-center rounded-2xl border border-line bg-field px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700/10 text-brand-700">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m5.231 13.481L15 17.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v16.5c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9zm3.75 11.625a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
              />
            </svg>
          </div>
          <h2 className="mt-3 text-sm font-bold text-neutral-900">
            No {meta.emptyNoun} matched that filter
          </h2>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-neutral-600">
            {debouncedQuery || selectedCategory
              ? "Try clearing your search or switching back to All."
              : "Ask for a missing paper or textbook and we'll prioritise uploading it."}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {(debouncedQuery || selectedCategory) && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedQuery("");
                  setSelectedCategory("");
                }}
                className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-50"
              >
                Clear filters
              </button>
            )}
            <Link
              href={`/help?section=${encodeURIComponent(activeSection)}${debouncedQuery ? `&title=${encodeURIComponent(debouncedQuery)}` : ""}#request`}
              className="rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
            >
              Request this {variant === "books" ? "book" : "paper"}
            </Link>
          </div>
        </div>
      )}

      {/* Document Cards Grid */}
      {!loading && !errorMsg && sortedItems.length > 0 && (
        <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
          {sortedItems.map((doc) => {
            const isThisBusy = activeDownloadId === doc.id;
            const isDownloaded = downloadedIds.has(String(doc.id));
            const isFeatured = featuredIds.has(String(doc.id));
            const rawBytes = doc.size_bytes ?? doc.size;
            const sizeLabel = formatSize(rawBytes);
            const showCat =
              doc.category && isUsefulCategory(activeSection, doc.category)
                ? doc.category
                : "";
            const exhausted = Boolean(
              quotaBadge && quotaBadge.left <= 0 && !isThisBusy,
            );

            return (
              <article
                key={doc.id}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-2xl border p-4 transition",
                  isFeatured
                    ? "border-brand-700/35 bg-brand-700/6"
                    : "border-line bg-field/80 hover:border-brand-700/30 hover:bg-white",
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-700/10 text-brand-700">
                    <span className="text-[10px] font-extrabold tracking-wider">
                      PDF
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isFeatured && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                          Featured
                        </span>
                      )}
                      {showCat ? (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-line">
                          {formatCategoryLabel(showCat)}
                        </span>
                      ) : (
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-medium text-neutral-500 ring-1 ring-line">
                          General
                        </span>
                      )}
                      {isDownloaded && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                          Downloaded
                        </span>
                      )}
                    </div>

                    <h2
                      title={cleanDisplayTitle(doc.name)}
                      className="mt-1.5 line-clamp-2 text-sm font-bold leading-snug text-neutral-900"
                    >
                      {cleanDisplayTitle(doc.name)}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                    <span>{sizeLabel ? `${sizeLabel} · PDF` : "PDF"}</span>
                    <span aria-hidden="true" className="text-neutral-300">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => openReportDialog(doc)}
                      aria-label={`Report an issue with ${cleanDisplayTitle(doc.name)}`}
                      className="rounded-md px-1 py-0.5 text-[11px] font-medium text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700"
                    >
                      Report
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-disabled={exhausted || isThisBusy}
                    disabled={isThisBusy}
                    onClick={() => void handleDownload(doc)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition active:scale-[0.99]",
                      exhausted
                        ? "border border-line bg-neutral-100 text-neutral-400"
                        : isDownloaded
                          ? "border border-brand-700/30 bg-white text-brand-900 hover:bg-brand-700/8"
                          : "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm shadow-brand-700/20 hover:brightness-105",
                    )}
                  >
                    {isThisBusy ? (
                      <>
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        <span>{downloadStage || "Downloading…"}</span>
                      </>
                    ) : exhausted ? (
                      <span>Limit reached</span>
                    ) : (
                      <>
                        <svg
                          className="h-3.5 w-3.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2.2}
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"
                          />
                        </svg>
                        <span>{isDownloaded ? "Download again" : "Download"}</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Load More Pagination */}
      {!loading && !errorMsg && hasMore && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void fetchPage(items.length, true)}
            className="rounded-full border border-line bg-field px-6 py-2.5 text-xs font-semibold text-neutral-800 transition hover:border-brand-700/40 hover:bg-white disabled:opacity-60"
          >
            {loadingMore ? "Loading more…" : "Load more files"}
          </button>
        </div>
      )}

      {/* Missing Something Footer Prompt */}
      <div className="mt-8 flex flex-col items-start justify-between gap-2 rounded-2xl border border-line bg-field/70 px-4 py-3.5 sm:flex-row sm:items-center">
        <p className="text-xs text-neutral-600">
          Can&apos;t find a specific paper, textbook, or marking key?
        </p>
        <Link
          href={`/help?section=${encodeURIComponent(activeSection)}#request`}
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          Request a missing file →
        </Link>
      </div>

      {/* Report Broken / Oversized File Modal (`POST /reports`) */}
      <AnimatePresence>
        {reportDoc && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reportFileDialogTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => {
                if (!reportSubmitting) setReportDoc(null);
              }}
            />
            <motion.div
              ref={reportTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative z-10 w-full max-w-[420px] rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
            >
              <h2
                id="reportFileDialogTitle"
                className="text-base font-bold text-neutral-900"
              >
                Report an issue with this file
              </h2>
              <p className="mt-1 truncate text-xs font-medium text-neutral-600">
                {cleanDisplayTitle(reportDoc.name)}
              </p>

              <form
                onSubmit={(e) => void handleSubmitReport(e)}
                className="mt-4 space-y-3"
              >
                <div>
                  <label
                    htmlFor="reportReasonSelect"
                    className="mb-1.5 block text-xs font-semibold text-neutral-700"
                  >
                    What&apos;s wrong?
                  </label>
                  <select
                    id="reportReasonSelect"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="select-clean h-10 w-full rounded-xl border border-line bg-field pl-3 text-xs font-medium text-neutral-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                  >
                    {REPORT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="reportNoteInput"
                    className="mb-1.5 block text-xs font-semibold text-neutral-700"
                  >
                    Extra detail (optional)
                  </label>
                  <textarea
                    id="reportNoteInput"
                    rows={2}
                    maxLength={400}
                    value={reportNote}
                    onChange={(e) => setReportNote(e.target.value)}
                    placeholder="e.g. Pages 4–6 are blank, or large PDF failed to download"
                    className="w-full rounded-xl border border-line bg-field px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-brand-700 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={reportSubmitting}
                    onClick={() => setReportDoc(null)}
                    className="flex-1 rounded-full border border-line bg-field py-2.5 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-200/70"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="flex-1 rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
                  >
                    {reportSubmitting ? "Sending…" : "Submit report"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
