"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell, type NavTabId, type QuotaBadgeState } from "./AppShell";
import { useToast } from "./ToastProvider";
import {
  type DriveDoc,
  type QuotaResponse,
  type QuotaSection,
  type ShelfSection,
  ApiError,
  LIST_TIMEOUT_MS,
  QUOTA_SECTIONS,
  TICKET_TIMEOUT_MS,
  authGet,
  authGetMeta,
  authPostJSON,
  fetchSiteConfig,
  getApiBaseUrl,
  getRecentDownloads,
  isDailyLimitError,
  readQuotaBucket,
  recordDownload,
  safeMessage,
} from "@/lib/api";
import { isDemoMode } from "@/lib/demo-host";
import { usePreviewHref } from "@/lib/navigation";
import {
  cn,
  formatSize,
  groupCount,
  secondsUntilUtcMidnight,
  waitPhrase,
} from "@/lib/utils";

const PAGE_SIZE = 200;

/** Same copy as the 429 handler, with the known 02:00 Malawi reset time. */
function dailyLimitMessage(retryAfter?: number | null): string {
  const wait = waitPhrase(retryAfter ?? secondsUntilUtcMidnight());
  return wait ? `Daily allowance reached. Try again in ${wait}.` : "Daily allowance reached.";
}

export type ShelfVariant = "books" | "papers" | "primary" | "notes" | "marking_keys";

type SortKey = "name-asc" | "name-desc" | "size-desc" | "size-asc";

type DownloadTicket = {
  download_id: string | number;
  url: string;
  quota?: QuotaResponse;
};

function cleanDisplayTitle(name: string): string {
  return name.replace(/\.pdf$/i, "").replace(/_/g, " ").trim();
}

function safePdfFilename(name: string): string {
  const base = name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "Study Malawi Document";
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

function formatCategoryLabel(raw: string): string {
  // Clarify the Marking Keys folder codes returned by the Drime library
  if (raw === "MK MSCE Mock") return "MSCE Mock";
  if (raw === "MK JCE") return "JCE Maneb";
  return raw;
}

export function ShelfScreen({ variant }: { variant: ShelfVariant }) {
  const { showToast } = useToast();
  const withPreview = usePreviewHref();

  const activeSection: ShelfSection =
    variant === "papers"
      ? "papers"
      : variant === "primary"
        ? "primary"
        : variant === "books"
          ? "books"
          : variant === "notes"
            ? "notes"
            : "marking-keys";

  const quotaSection: QuotaSection =
    activeSection === "primary" ? "papers" : activeSection;

  const navTab: NavTabId =
    variant === "marking_keys"
      ? "marking-keys"
      : variant === "primary"
        ? "primary-papers"
        : variant;

  const meta = useMemo(() => {
    switch (variant) {
      case "books":
        return {
          title: "Books",
          subtitle:
            "Form 1–4 secondary textbooks and revision guides — free every day.",
          searchPlaceholder: "Search books by form or subject…",
          emptyNoun: "books",
          filterHeading: "Form level",
        };
      case "papers":
        return {
          title: "Past Papers",
          subtitle: "MSCE & JCE MANEB and mock past examination papers — free every day.",
          searchPlaceholder: "Search MSCE/JCE by subject or year…",
          emptyNoun: "past papers",
          filterHeading: "Exam series",
        };
      case "primary":
        return {
          title: "Primary Papers",
          subtitle: "Primary school PSLCE past papers & textbooks — shared daily papers allowance.",
          searchPlaceholder: "Search PSLCE papers by subject or year…",
          emptyNoun: "primary papers",
          filterHeading: "Primary folder",
        };
      case "notes":
        return {
          title: "Notes",
          subtitle:
            "Subject study notes, pamphlets, and exam syllabuses across 15 subjects.",
          searchPlaceholder: "Search notes by subject or topic…",
          emptyNoun: "notes",
          filterHeading: "Subject folder",
        };
      case "marking_keys":
        return {
          title: "Marking Keys",
          subtitle:
            "Official MANEB & mock marking schemes with step-by-step mark allocations.",
          searchPlaceholder: "Search keys by subject or year…",
          emptyNoun: "marking keys",
          filterHeading: "Exam series",
        };
    }
  }, [variant]);

  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [urlInitialized, setUrlInitialized] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("name-asc");

  const [items, setItems] = useState<DriveDoc[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [slowLoading, setSlowLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [nextOffset, setNextOffset] = useState(0);

  const [quotaRaw, setQuotaRaw] = useState<QuotaResponse | null>(null);
  const [quotaUnavailable, setQuotaUnavailable] = useState(false);
  const [quotaBadge, setQuotaBadge] = useState<QuotaBadgeState>(null);
  const [featuredIds, setFeaturedIds] = useState<Set<string>>(new Set());
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [activeDownloadId, setActiveDownloadId] = useState<string | null>(null);
  const [downloadStage, setDownloadStage] = useState<string>("");
  const [downloadStartedIds, setDownloadStartedIds] = useState<Set<string>>(new Set());

  const loadSeqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const downloadControllerRef = useRef<AbortController | null>(null);
  const quotaTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      downloadControllerRef.current?.abort();
      quotaTimersRef.current.forEach(clearTimeout);
    },
    [],
  );

  // Keep legacy Primary Papers links working while moving the shelf to its own page.
  // Sync shelf filters from `?category=...` and `?q=...` on the standalone routes.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      variant === "papers" &&
      (params.get("section") === "primary" || params.get("level") === "primary")
    ) {
      const destination = new URL(window.location.href);
      destination.pathname = "/primary-papers";
      destination.searchParams.delete("section");
      destination.searchParams.delete("level");
      window.location.replace(destination.toString());
      return;
    }
    const cat = params.get("category");
    if (cat) setSelectedCategory(cat);
    const q = params.get("q");
    if (q) {
      setSearchInput(q);
      setDebouncedQuery(q);
    }
    setUrlInitialized(true);

    const recent = getRecentDownloads();
    setDownloadStartedIds(new Set(recent.map((r) => String(r.id))));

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
      setQuotaUnavailable(false);
      return q;
    } catch {
      setQuotaUnavailable(true);
      return null;
    }
  }, [applyQuota]);

  useEffect(() => {
    void refreshQuota();
    // The download panel claims the allowance when the browser requests bytes,
    // so re-read the counter when the student returns to the tab.
    const onFocus = () => void refreshQuota();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshQuota();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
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
          .filter((name) => name.trim().length > 0);
        setCategories(names);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  // Load server-sorted pages from `GET /drive/papers?section=...&sort=...&category=...&q=...&limit=...&offset=...`
  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const seq = ++loadSeqRef.current;
      if (append) {
        setLoadingMore(true);
        setLoadMoreError(null);
      } else {
        setLoading(true);
        setSlowLoading(false);
        setErrorMsg(null);
        setLoadMoreError(null);
      }

      const qs = new URLSearchParams({
        section: activeSection,
        sort: sortBy,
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

        if (!Array.isArray(res.data)) {
          // A successful but wrong-shaped response is not an empty library.
          const msg = "The library returned an unexpected response. Try again shortly.";
          if (append) setLoadMoreError(msg);
          else setErrorMsg(msg);
          return;
        }
        const batch = res.data.filter(
          (d): d is DriveDoc =>
            !!d &&
            (typeof d.id === "string" || typeof d.id === "number") &&
            typeof d.name === "string",
        );
        if (res.data.length > 0 && batch.length === 0) {
          const msg = "The library returned an unexpected response. Try again shortly.";
          if (append) setLoadMoreError(msg);
          else setErrorMsg(msg);
          return;
        }
        setItems((prev) => {
          if (!append) return batch;
          const seen = new Set(prev.map((d) => d.id));
          return [...prev, ...batch.filter((d) => !seen.has(d.id))];
        });

        const followingOffset = offset + batch.length;
        setNextOffset(followingOffset);
        if (res.total !== null) {
          setTotalCount(res.total);
          setHasMore(followingOffset < res.total && batch.length > 0);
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
        // A failed later page must never discard what is already on screen.
        if (append) setLoadMoreError(msg);
        else setErrorMsg(msg);
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
          setSlowLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [activeSection, selectedCategory, debouncedQuery, sortBy],
  );

  useEffect(() => {
    if (!urlInitialized) return;
    void fetchPage(0, false);
  }, [fetchPage, urlInitialized]);

  // Keep shelf filters deep-linkable while preserving preview/demo flags.
  useEffect(() => {
    if (!urlInitialized) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("category");
    params.delete("q");
    if (selectedCategory) params.set("category", selectedCategory);
    if (debouncedQuery) params.set("q", debouncedQuery);
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, [urlInitialized, selectedCategory, debouncedQuery]);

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

  // Tickets are free; the download panel claims the allowance when the
  // browser actually requests the first bytes through the signed Drime URL.
  // We cannot observe that claim from a static client, so never claim success:
  // stop spending attempts at zero (the reproduced raw-JSON failure), and
  // describe everything after the ticket as "requested".
  async function handleDownload(doc: DriveDoc) {
    if (downloadBusy) {
      showToast("One download at a time — finishing the current file first.");
      return;
    }

    const controller = new AbortController();
    downloadControllerRef.current = controller;
    setDownloadBusy(true);
    setActiveDownloadId(doc.id);
    setDownloadStage("Preparing…");

    try {
      // The panel claims the allowance only when Chrome requests the first
      // bytes. An over-limit signed URL answers with a JSON/document error,
      // which Chrome opens in another tab and the backend logs as a failed
      // download. Re-read the live counter before creating a ticket, and again
      // before handing any URL to the browser, so that never happens.
      const freshQuota = await refreshQuota();
      let latestQuota: QuotaResponse | null = freshQuota;
      const spendAllowed = (q: QuotaResponse | null) => {
        const left = readQuotaBucket(q, activeSection).left;
        return left === null || left > 0;
      };
      if (!spendAllowed(latestQuota ?? quotaRaw)) {
        showToast(dailyLimitMessage());
        return;
      }

      const ticket = await authPostJSON<DownloadTicket>(
        `/drive/download/${encodeURIComponent(doc.id)}?section=${encodeURIComponent(activeSection)}`,
        null,
        { timeout: TICKET_TIMEOUT_MS, signal: controller.signal },
      );

      if (ticket?.quota) {
        applyQuota(ticket.quota);
        latestQuota = ticket.quota;
      }

      if (!ticket?.url) {
        throw new ApiError("Download could not start — try again.", {
          status: 502,
          hasDetail: true,
        });
      }

      const resolvedUrl =
        ticket.url.startsWith("http://") ||
        ticket.url.startsWith("https://") ||
        ticket.url.startsWith("data:")
          ? ticket.url
          : `${getApiBaseUrl()}${ticket.url.startsWith("/") ? "" : "/"}${ticket.url}`;

      // Demo mode has no download panel, so simulate its claim before saving the sample PDF.
      if (isDemoMode()) {
        const claim = await authPostJSON<{ quota?: QuotaResponse }>(
          `/drive/claim/${encodeURIComponent(String(ticket.download_id))}`,
          null,
          { timeout: TICKET_TIMEOUT_MS, signal: controller.signal },
        );
        if (claim?.quota) {
          applyQuota(claim.quota);
          latestQuota = claim.quota;
        }
      }

      // Last gate before any navigation: no new tab, no failed-download event.
      if (!spendAllowed(latestQuota)) {
        void refreshQuota();
        showToast(dailyLimitMessage());
        return;
      }

      const filename = safePdfFilename(doc.name);
      setDownloadStage("Starting download…");
      // Hand the signed URL to the browser so its native download manager
      // streams the file without buffering the entire PDF in page memory.
      const a = document.createElement("a");
      a.href = resolvedUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();

      setDownloadStartedIds((prev) => {
        const next = new Set(prev);
        next.add(String(doc.id));
        return next;
      });
      recordDownload({
        id: String(doc.id),
        name: filename,
        category: doc.category || "",
        section: activeSection,
        url: resolvedUrl,
      });
      // The browser's download manager owns the actual transfer, so a short
      // neutral popup is enough. No success claim, no filename, no instructions:
      // Help & FAQ and Settings carry the resume guidance instead.
      showToast("Downloading…", { busy: true });
      for (const delay of [0, 2500, 8000]) {
        const timer = setTimeout(() => {
          quotaTimersRef.current = quotaTimersRef.current.filter((t) => t !== timer);
          void refreshQuota();
        }, delay);
        quotaTimersRef.current.push(timer);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        void refreshQuota();
        if (isDailyLimitError(err)) {
          // The ticket request may refuse before a link exists. Fall back to
          // the known reset time (02:00 Malawi time / UTC midnight).
          showToast(dailyLimitMessage(err.retryAfter));
        } else {
          const wait = waitPhrase(err.retryAfter);
          showToast(
            wait
              ? `Too many download requests. Try again in ${wait}.`
              : "Too many download requests. Try again shortly.",
          );
        }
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
      if (downloadControllerRef.current === controller) {
        downloadControllerRef.current = null;
      }
      setDownloadBusy(false);
      setActiveDownloadId(null);
      setDownloadStage("");
    }
  }

  return (
    <AppShell
      activeTab={navTab}
      title={meta.title}
      subtitle={meta.subtitle}
      quotaBadge={quotaBadge}
    >
      {quotaUnavailable && (
        <div role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          Today&apos;s allowance could not be refreshed. The number shown may be out of date.
        </div>
      )}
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
                {groupCount(items.length)}
                {hasMore ? "+" : ""}
              </strong>{" "}
              {meta.emptyNoun}
            </>
          )}
        </span>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          aria-label="Sort all results"
          className="select-clean h-9 rounded-xl border border-line bg-field pl-3 text-xs font-semibold text-neutral-700 transition focus:border-brand-700 focus:bg-white focus:outline-none"
        >
          <option value="name-asc">Name (A → Z)</option>
          <option value="name-desc">Name (Z → A)</option>
          <option value="size-desc">Largest first</option>
          <option value="size-asc">Smallest first</option>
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
      {!loading && !errorMsg && items.length === 0 && (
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
              href={withPreview(`/help?section=${encodeURIComponent(activeSection)}${debouncedQuery ? `&title=${encodeURIComponent(debouncedQuery)}` : ""}#request`)}
              className="rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
            >
              Request this {variant === "books" ? "book" : variant === "notes" ? "note" : variant === "marking_keys" ? "marking key" : "paper"}
            </Link>
          </div>
        </div>
      )}

      {/* Document Cards Grid */}
      {!loading && !errorMsg && items.length > 0 && (
        <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((doc) => {
            const isThisBusy = activeDownloadId === doc.id;
            const wasStarted = downloadStartedIds.has(String(doc.id));
            const allowanceLeft = quotaRaw
              ? readQuotaBucket(quotaRaw, activeSection).left
              : null;
            const outOfAllowance = allowanceLeft !== null && allowanceLeft <= 0;
            const isFeatured = featuredIds.has(String(doc.id));
            const rawBytes = doc.size_bytes ?? doc.size;
            const sizeLabel = formatSize(rawBytes);
            const showCat = doc.category || "";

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
                    </div>

                    <h2
                      title={cleanDisplayTitle(doc.name)}
                      className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug text-neutral-800"
                    >
                      {cleanDisplayTitle(doc.name)}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-line/70 pt-2.5">
                  <span className="text-xs font-medium text-neutral-500">
                    {sizeLabel ? `${sizeLabel} · PDF` : "PDF"}
                  </span>

                  <button
                    type="button"
                    aria-disabled={isThisBusy || outOfAllowance}
                    disabled={isThisBusy || outOfAllowance}
                    title={
                      outOfAllowance
                        ? "Today's allowance is used up — everything refills at 02:00 Malawi time"
                        : undefined
                    }
                    onClick={() => void handleDownload(doc)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60",
                      outOfAllowance || wasStarted
                        ? "border border-brand-700/30 bg-white text-brand-900 hover:bg-brand-700/8"
                        : "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm shadow-brand-700/20 hover:brightness-105",
                    )}
                  >
                    {isThisBusy ? (
                      <>
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        <span>{downloadStage || "Downloading…"}</span>
                      </>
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
                        <span>
                          {outOfAllowance
                            ? "No downloads left"
                            : wasStarted
                              ? "Download again"
                              : "Download"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Load More Pagination — a failed later page keeps the loaded list. */}
      {!loading && !errorMsg && (hasMore || loadMoreError) && (
        <div className="mt-6 flex flex-col items-center gap-2">
          {loadMoreError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              Couldn&apos;t load more files: {loadMoreError}
            </p>
          )}
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void fetchPage(nextOffset || items.length, true)}
            className="rounded-full border border-line bg-field px-6 py-2.5 text-xs font-semibold text-neutral-800 transition hover:border-brand-700/40 hover:bg-white disabled:opacity-60"
          >
            {loadingMore
              ? "Loading more…"
              : loadMoreError
                ? "Try again"
                : "Load more files"}
          </button>
        </div>
      )}

      {/* Missing Something Footer Prompt */}
      <div className="mt-8 flex flex-col items-start justify-between gap-2 rounded-2xl border border-line bg-field/70 px-4 py-3.5 sm:flex-row sm:items-center">
        <p className="text-xs text-neutral-600">
          Can&apos;t find a specific paper, textbook, or marking key?
        </p>
        <Link
          href={withPreview(`/help?section=${encodeURIComponent(activeSection)}#request`)}
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          Request a missing file →
        </Link>
      </div>
    </AppShell>
  );
}
