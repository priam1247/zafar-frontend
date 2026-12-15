"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  FileText,
  GraduationCap,
  KeyRound,
  LibraryBig,
  LoaderCircle,
  NotebookPen,
  Search,
  School,
  X,
} from "lucide-react";
import { AppShell } from "./AppShell";
import {
  authGetMeta,
  fetchCurrentUserProfile,
  fetchSiteConfig,
  firstName,
  type DriveDoc,
  LIST_TIMEOUT_MS,
} from "@/lib/api";

type LibrarySection = "books" | "papers" | "primary" | "notes" | "marking-keys";
type HomeDoc = DriveDoc & { section: LibrarySection };

type SectionInfo = {
  id: LibrarySection;
  label: string;
  shelfLabel: string;
  href: string;
  icon: typeof BookOpen;
};

const SECTIONS: SectionInfo[] = [
  { id: "books", label: "Books", shelfLabel: "Books", href: "/books", icon: BookOpen },
  { id: "papers", label: "Past Papers", shelfLabel: "Past Papers", href: "/dashboard", icon: FileText },
  { id: "primary", label: "Primary Papers", shelfLabel: "Primary", href: "/dashboard?section=primary", icon: GraduationCap },
  { id: "notes", label: "Notes", shelfLabel: "Notes", href: "/notes", icon: NotebookPen },
  { id: "marking-keys", label: "Marking Keys", shelfLabel: "Marking Keys", href: "/marking-keys", icon: KeyRound },
];

const QUICK_LINKS = SECTIONS.filter((section) => section.id !== "primary");
const FEATURE_SECTIONS: LibrarySection[] = ["books", "papers", "primary", "notes", "marking-keys"];
const SEARCH_SECTIONS: LibrarySection[] = ["books", "papers", "primary", "notes", "marking-keys"];
const SEARCH_LIMIT = 4;
const PAGE_SIZE = 200;
let featuredCacheKey = "";
let featuredCache: HomeDoc[] = [];

function sectionInfo(id: LibrarySection): SectionInfo {
  return SECTIONS.find((section) => section.id === id) ?? SECTIONS[0];
}

function shelfSearchHref(doc: HomeDoc): string {
  return `${sectionInfo(doc.section).href}${sectionInfo(doc.section).href.includes("?") ? "&" : "?"}q=${encodeURIComponent(doc.name)}`;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Blantyre",
  });
}

async function searchSection(section: LibrarySection, query: string): Promise<HomeDoc[]> {
  const params = new URLSearchParams({ section, q: query, sort: "name-asc", limit: String(SEARCH_LIMIT), offset: "0" });
  const result = await authGetMeta<DriveDoc[]>(`/drive/papers?${params.toString()}`, {
    timeout: LIST_TIMEOUT_MS,
    attempts: 1,
  });
  return (Array.isArray(result.data) ? result.data : []).map((doc) => ({ ...doc, section }));
}

async function findFeaturedDocs(ids: string[]): Promise<HomeDoc[]> {
  const remaining = new Set(ids.map(String));
  const found = new Map<string, HomeDoc>();

  await Promise.allSettled(
    FEATURE_SECTIONS.map(async (section) => {
      let offset = 0;
      let total: number | null = null;
      while (remaining.size > 0 && (total === null || offset < total)) {
        const params = new URLSearchParams({
          section,
          sort: "name-asc",
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        const result = await authGetMeta<DriveDoc[]>(`/drive/papers?${params.toString()}`, {
          timeout: LIST_TIMEOUT_MS,
          attempts: 1,
        });
        const batch = Array.isArray(result.data) ? result.data : [];
        for (const doc of batch) {
          const id = String(doc.id);
          if (remaining.has(id)) {
            found.set(id, { ...doc, section });
            remaining.delete(id);
          }
        }
        total = result.total;
        if (batch.length === 0) break;
        offset += batch.length;
        if (total === null && batch.length < PAGE_SIZE) break;
      }
    }),
  );

  return ids.map((id) => found.get(String(id))).filter((doc): doc is HomeDoc => Boolean(doc));
}

export function HomeScreen() {
  const [name, setName] = useState("Student");
  const [today, setToday] = useState("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [results, setResults] = useState<HomeDoc[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [featured, setFeatured] = useState<HomeDoc[]>([]);
  const searchSeq = useRef(0);

  useEffect(() => {
    setName(firstName());
    setToday(formatDate(new Date()));
    let live = true;
    void fetchCurrentUserProfile().then((profile) => {
      if (live && profile?.name?.trim()) {
        setName(profile.name.trim().split(/\s+/)[0]);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const seq = ++searchSeq.current;
    if (!debouncedQuery) {
      setResults([]);
      setSearching(false);
      setSearchFailed(false);
      return;
    }
    setSearching(true);
    setSearchFailed(false);
    Promise.allSettled(SEARCH_SECTIONS.map((section) => searchSection(section, debouncedQuery)))
      .then((settled) => {
        if (seq !== searchSeq.current) return;
        const docs = settled.flatMap((result) =>
          result.status === "fulfilled" ? result.value : [],
        );
        setResults(docs);
        setSearchFailed(docs.length === 0 && settled.every((result) => result.status === "rejected"));
      })
      .finally(() => {
        if (seq === searchSeq.current) setSearching(false);
      });
  }, [debouncedQuery]);

  const loadFeatured = useCallback(async () => {
    try {
      const config = await fetchSiteConfig();
      const ids = Array.isArray(config?.featured) ? config.featured.slice(0, 8) : [];
      const cacheKey = ids.map(String).join("|");
      if (!cacheKey) {
        setFeatured([]);
        return;
      }
      if (cacheKey === featuredCacheKey) {
        setFeatured(featuredCache);
        return;
      }
      const docs = await findFeaturedDocs(ids);
      featuredCacheKey = cacheKey;
      featuredCache = docs;
      setFeatured(docs);
    } catch {
      // Featured content is optional; the rest of the landing page remains useful.
    }
  }, []);

  useEffect(() => {
    void loadFeatured();
  }, [loadFeatured]);

  const groupedResults = useMemo(
    () => results.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })),
    [results],
  );

  const handleSearch = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDebouncedQuery(query.trim());
  }, [query]);

  return (
    <AppShell activeTab="home" title="Home" subtitle="Your learning library, all in one place." wide>
      <div className="home-screen">
        <section className="home-greeting" aria-label="Welcome">
          <div>
            <p className="home-eyebrow">Study Malawi library</p>
            <h1>Moni, {name}</h1>
            {today && <p className="home-date">{today}</p>}
          </div>
          <span className="home-greet-icon" aria-hidden="true"><LibraryBig size={24} /></span>
        </section>

        <form className="home-search" role="search" onSubmit={handleSearch}>
          <Search size={19} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search books, papers, notes and keys"
            aria-label="Search the library"
          />
          {query && (
            <button type="button" className="home-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
              <X size={17} aria-hidden="true" />
            </button>
          )}
          <button className="home-search-submit" type="submit">Search</button>
        </form>

        {debouncedQuery ? (
          <section className="home-section" aria-live="polite">
            <div className="home-section-head">
              <div><p className="home-section-kicker">Library search</p><h2>Results for “{debouncedQuery}”</h2></div>
              {searching && <LoaderCircle className="home-spinner" size={20} aria-label="Searching" />}
            </div>
            {searchFailed ? (
              <div className="home-empty"><h3>Search is unavailable right now</h3><p>Try again in a moment, or browse a shelf directly.</p></div>
            ) : groupedResults.length ? (
              <div className="home-results">
                {groupedResults.map((doc) => {
                  const info = sectionInfo(doc.section);
                  const Icon = info.icon;
                  return (
                    <Link className="home-result" href={shelfSearchHref(doc)} key={`${doc.section}-${doc.id}`}>
                      <span className="home-result-icon"><Icon size={19} aria-hidden="true" /></span>
                      <span className="home-result-copy"><strong>{doc.name}</strong><small>{info.shelfLabel}{doc.category ? ` · ${doc.category}` : ""}</small></span>
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            ) : !searching ? (
              <div className="home-empty"><h3>No matching files found</h3><p>Try a shorter search, or browse a shelf.</p></div>
            ) : null}
          </section>
        ) : (
          <>
            <section className="home-section">
              <div className="home-section-head">
                <div><p className="home-section-kicker">Browse by school</p><h2>Where are you studying?</h2></div>
              </div>
              <div className="home-category-grid">
                <Link className="home-category" href="/dashboard">
                  <span className="home-category-icon"><School size={22} aria-hidden="true" /></span>
                  <span className="home-category-copy"><strong>Secondary school</strong><small>MSCE and JCE past papers</small></span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link className="home-category" href="/dashboard?section=primary">
                  <span className="home-category-icon primary"><GraduationCap size={22} aria-hidden="true" /></span>
                  <span className="home-category-copy"><strong>Primary school</strong><small>Primary past papers and practice</small></span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            </section>

            <section className="home-section">
              <div className="home-section-head"><div><p className="home-section-kicker">Jump straight in</p><h2>Quick access</h2></div></div>
              <div className="home-quick-grid">
                {QUICK_LINKS.map(({ id, label, href, icon: Icon }) => (
                  <Link key={id} className="home-quick-card" href={href}>
                    <span className={`home-quick-icon ${id}`}><Icon size={20} aria-hidden="true" /></span>
                    <span>{label}</span><ArrowRight size={16} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>

            {featured.length > 0 && (
              <section className="home-section">
                <div className="home-section-head">
                  <div><p className="home-section-kicker">Curated by Study Malawi</p><h2>Featured resources</h2></div>
                </div>
                <div className="home-featured-grid">
                  {featured.map((doc) => {
                    const info = sectionInfo(doc.section);
                    const Icon = info.icon;
                    return (
                      <Link className="home-featured-card" href={shelfSearchHref(doc)} key={`${doc.section}-${doc.id}`}>
                        <span className="home-featured-icon"><Icon size={21} aria-hidden="true" /></span>
                        <span className="home-featured-name">{doc.name}</span>
                        <span className="home-featured-meta">{info.shelfLabel}{doc.category ? ` · ${doc.category}` : ""}</span>
                        <span className="home-featured-open">Open resource <ArrowRight size={15} aria-hidden="true" /></span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
