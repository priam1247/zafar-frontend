"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Download,
  FileText,
  Inbox,
  RefreshCw,
  Search,
  SearchX,
  X,
} from "lucide-react";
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
  fetchDownloadBlob,
  fetchSiteConfig,
  getApiBaseUrl,
  getRecentDownloads,
  isDailyLimitError,
  readQuotaBucket,
  recordDownload,
  safeMessage,
} from "@/lib/api";
import { isDemoMode } from "@/lib/demo";
import { usePreviewHref } from "@/lib/navigation";
import {
  cn,
  formatSize,
  groupCount,
  secondsUntilUtcMidnight,
  waitPhrase,
} from "@/lib/utils";

const PAGE_SIZE = 200;

export type ShelfVariant = "books" | "papers" | "notes" | "marking_keys";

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
  // Clarify the sorted `troy website` Marking Keys subfolder codes
  if (raw === "MK MSCE Mock") return "MSCE Mock";
  if (raw === "MK JCE") return "JCE Maneb";
  return raw;
}

export function ShelfScreen({ variant }: { variant: ShelfVariant }) {
  const { showToast } = useToast();
  const withPreview = usePreviewHref();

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
          searchPlaceholder: "Search books by form or subject…",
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
              ? "Search PSLC papers by subject or year…"
              : "Search MSCE/JCE by subject or year…",
          emptyNoun: "past papers",
          filterHeading: paperLevel === "primary" ? "Primary folder" : "Exam series",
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
  }, [variant, paperLevel]);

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

  const [quotaRaw, setQuotaRaw] = useState<QuotaResponse | null>(null);
  const [quotaBadge, setQuotaBadge] = useState<QuotaBadgeState>(null);
  const [featuredIds, setFeaturedIds] = useState<Set<string>>(new Set());
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [activeDownloadId, setActiveDownloadId] = useState<string | null>(null);
  const [downloadStage, setDownloadStage] = useState<string>("");
  const [downloadStartedIds, setDownloadStartedIds] = useState<Set<string>>(new Set());

  const loadSeqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const downloadControllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      downloadControllerRef.current?.abort();
    },
    [],
  );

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
      } else {
        setLoading(true);
        setSlowLoading(false);
        setErrorMsg(null);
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
    params.delete("section");
    params.delete("level");
    params.delete("category");
    params.delete("q");
    if (variant === "papers" && paperLevel === "primary") {
      params.set("section", "primary");
    }
    if (selectedCategory) params.set("category", selectedCategory);
    if (debouncedQuery) params.set("q", debouncedQuery);
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, [urlInitialized, variant, paperLevel, selectedCategory, debouncedQuery]);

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

  // Tickets are free; the proxy claims the allowance when the browser starts the transfer.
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
      const ticket = await authPostJSON<DownloadTicket>(
        `/drive/download/${encodeURIComponent(doc.id)}?section=${encodeURIComponent(activeSection)}`,
        null,
        { timeout: TICKET_TIMEOUT_MS, signal: controller.signal },
      );

      if (ticket?.quota) {
        applyQuota(ticket.quota);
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

      // Demo mode has no Cloudflare proxy, so simulate its claim before saving the sample PDF.
      if (isDemoMode()) {
        const claim = await authPostJSON<{ quota?: QuotaResponse }>(
          `/drive/claim/${encodeURIComponent(String(ticket.download_id))}`,
          null,
          { timeout: TICKET_TIMEOUT_MS, signal: controller.signal },
        );
        if (claim?.quota) applyQuota(claim.quota);
      }

      const filename = safePdfFilename(doc.name);
      setDownloadStage("Downloading…");
      // Fetch the bytes first so a 429/403/502 from the Worker becomes a toast
      // with the real detail instead of a saved error page.
      const blob = await fetchDownloadBlob(resolvedUrl, {
        signal: controller.signal,
        onProgress: (loaded, total) => {
          if (total && total > 0) {
            const pct = Math.min(100, Math.round((loaded / total) * 100));
            setDownloadStage(`Downloading… ${pct}%`);
          }
        },
      });

      setDownloadStage("Saving…");
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);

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
      });
      showToast(`Download complete: ${cleanDisplayTitle(doc.name)}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        void refreshQuota();
        const daily = isDailyLimitError(err);
        // The Worker's CORS policy does not expose Retry-After, so fall back
        // to the known reset time (02:00 Malawi time / UTC midnight).
        const retryAfter = err.retryAfter ?? (daily ? secondsUntilUtcMidnight() : undefined);
        const wait = waitPhrase(retryAfter);
        showToast(
          daily
            ? wait
              ? `Daily allowance reached. Try again in ${wait}.`
              : "Daily allowance reached."
            : wait
              ? `Too many download requests. Try again in ${wait}.`
              : "Too many download requests. Try again shortly.",
        );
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

  function selectPaperLevel(level: "papers" | "primary") {
    if (paperLevel === level) return;
    setPaperLevel(level);
    setSelectedCategory("");
    setSearchInput("");
    setDebouncedQuery("");
  }

  const hasFilters = Boolean(debouncedQuery || selectedCategory);

  return (
    <AppShell
      activeTab={navTab}
      title={meta.title}
      subtitle={meta.subtitle}
      quotaBadge={quotaBadge}
    >
      {/* Honest Exhausted-Bucket Notice */}
      {quotaBadge && quotaBadge.left <= 0 && (
        <div role="status" className="banner warn">
          <strong>
            You&apos;ve used today&apos;s {meta.emptyNoun} allowance
          </strong>
          <p style={{ margin: "4px 0 0" }}>
            {spareSummary ||
              "Your allowance resets automatically at 02:00 Malawi time (00:00 UTC)."}
          </p>
        </div>
      )}

      {/* Search bar */}
      <div className="dash-search">
        <Search size={18} strokeWidth={1.9} aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={meta.searchPlaceholder}
          aria-label={meta.searchPlaceholder}
          enterKeyHint="search"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label="Clear search"
            className="clear-x"
          >
            <X size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Secondary vs Primary underline tabs (Past Papers shelf only) */}
      {variant === "papers" && (
        <div
          role="group"
          aria-label="Choose education level"
          className="dash-tabs scroll shelf-level-tabs"
        >
          <button
            type="button"
            aria-pressed={paperLevel === "papers"}
            className={paperLevel === "papers" ? "on" : ""}
            onClick={() => selectPaperLevel("papers")}
          >
            Secondary (MSCE &amp; JCE)
          </button>
          <button
            type="button"
            aria-pressed={paperLevel === "primary"}
            className={paperLevel === "primary" ? "on" : ""}
            onClick={() => selectPaperLevel("primary")}
          >
            Primary (PSLC)
          </button>
        </div>
      )}

      {/* Category filter chips */}
      {categories.length > 0 && (
        <div
          role="region"
          aria-label={meta.filterHeading}
          className="chip-row flush"
        >
          <button
            type="button"
            aria-pressed={selectedCategory === ""}
            onClick={() => setSelectedCategory("")}
            className={cn("chip", selectedCategory === "" && "on")}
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
                className={cn("chip", active && "on")}
              >
                {formatCategoryLabel(cat)}
              </button>
            );
          })}
        </div>
      )}

      {/* Results count + sort selector */}
      <div className="result-bar">
        <span className="result-count" aria-live="polite">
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
              <strong>{groupCount(totalCount)}</strong>{" "}
              {totalCount === 1
                ? meta.emptyNoun.replace(/s$/, "")
                : meta.emptyNoun}
            </>
          ) : (
            <>
              <strong>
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
          className="inp inp-sm select-clean"
        >
          <option value="name-asc">Name (A → Z)</option>
          <option value="name-desc">Name (Z → A)</option>
          <option value="size-desc">Largest first</option>
          <option value="size-asc">Smallest first</option>
        </select>
      </div>

      {/* Loading skeletons */}
      {loading && (
        <div className="dash-grid" aria-busy="true" aria-label="Loading files">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="skel">
              <i className="tall" />
              <i className="w70" />
              <i className="w45" />
              <i className="btn-block" />
            </div>
          ))}
        </div>
      )}

      {/* Error state */}
      {!loading && errorMsg && (
        <div className="state alert" style={{ marginTop: 16 }}>
          <span className="ic">
            <RefreshCw size={26} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h2>Couldn&apos;t load {meta.emptyNoun}</h2>
          <p>{errorMsg}</p>
          <div className="actions">
            <button
              type="button"
              onClick={() => void fetchPage(0, false)}
              className="btn btn-primary btn-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && !errorMsg && items.length === 0 && (
        <div className="state" style={{ marginTop: 16 }}>
          <span className="ic">
            {hasFilters ? (
              <SearchX size={28} strokeWidth={1.7} aria-hidden="true" />
            ) : (
              <Inbox size={28} strokeWidth={1.7} aria-hidden="true" />
            )}
          </span>
          <h2>No {meta.emptyNoun} matched that filter</h2>
          <p>
            {hasFilters
              ? "Try clearing your search or switching back to All."
              : "Ask for a missing paper or textbook and we'll prioritise uploading it."}
          </p>
          <div className="actions">
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedQuery("");
                  setSelectedCategory("");
                }}
                className="btn btn-outline btn-sm"
              >
                Clear filters
              </button>
            )}
            <Link
              href={withPreview(`/help?section=${encodeURIComponent(activeSection)}${debouncedQuery ? `&title=${encodeURIComponent(debouncedQuery)}` : ""}#request`)}
              className="btn btn-primary btn-sm"
            >
              Request this {variant === "books" ? "book" : "paper"}
            </Link>
          </div>
        </div>
      )}

      {/* Document cards grid */}
      {!loading && !errorMsg && items.length > 0 && (
        <div className="dash-grid">
          {items.map((doc) => {
            const isThisBusy = activeDownloadId === doc.id;
            const wasStarted = downloadStartedIds.has(String(doc.id));
            const isFeatured = featuredIds.has(String(doc.id));
            const rawBytes = doc.size_bytes ?? doc.size;
            const sizeLabel = formatSize(rawBytes);
            const showCat = doc.category || "";

            return (
              <article
                key={doc.id}
                className={cn("dash-card", isFeatured && "is-featured")}
              >
                <div className="card-top">
                  <span className="card-ic">
                    <FileText size={22} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div className="card-badges">
                    {isFeatured && <span className="tag amber">Featured</span>}
                    {wasStarted && <span className="tag">Started</span>}
                  </div>
                </div>

                <h2 className="card-title" title={cleanDisplayTitle(doc.name)}>
                  {cleanDisplayTitle(doc.name)}
                </h2>

                <div className="card-meta">
                  <span>{sizeLabel ? `${sizeLabel} · PDF` : "PDF"}</span>
                  {showCat ? (
                    <span className="card-meta-category">
                      <span aria-hidden="true">·</span>
                      <span>{formatCategoryLabel(showCat)}</span>
                    </span>
                  ) : null}
                </div>

                <div className="card-foot">
                  <button
                    type="button"
                    aria-disabled={isThisBusy}
                    disabled={isThisBusy}
                    onClick={() => void handleDownload(doc)}
                    className={cn(
                      "btn",
                      wasStarted ? "btn-soft" : "btn-primary",
                    )}
                  >
                    {isThisBusy ? (
                      <>
                        <span className="spinner" aria-hidden="true" />
                        <span>{downloadStage || "Downloading…"}</span>
                      </>
                    ) : (
                      <>
                        <Download size={15} strokeWidth={2.1} aria-hidden="true" />
                        <span>{wasStarted ? "Download again" : "Download"}</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Load more pagination */}
      {!loading && !errorMsg && hasMore && (
        <div className="load-more">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void fetchPage(items.length, true)}
            className="btn btn-soft btn-sm"
          >
            {loadingMore ? "Loading more…" : "Load more files"}
          </button>
        </div>
      )}

      {/* Missing something footer prompt */}
      <div className="ask-row">
        <span>Can&apos;t find a specific paper, textbook, or marking key?</span>
        <Link
          href={withPreview(`/help?section=${encodeURIComponent(activeSection)}#request`)}
          className="btn-link"
        >
          Request a missing file →
        </Link>
      </div>
    </AppShell>
  );
}
