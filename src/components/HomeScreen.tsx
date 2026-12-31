"use client";

import { useEffect, useRef, useState } from "react";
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
  School,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { usePreviewHref } from "@/lib/navigation";
import {
  authGet,
  fetchCurrentUserProfile,
  fetchDriveThumbnailBlob,
  firstName,
  type HomeFeatured,
  type HomeSummary,
  type HomeSummarySection,
  LIST_TIMEOUT_MS,
} from "@/lib/api";

type SectionInfo = {
  id: HomeSummarySection;
  label: string;
  href: string;
  icon: typeof BookOpen;
};

const SECTIONS: SectionInfo[] = [
  { id: "books", label: "Books", href: "/books", icon: BookOpen },
  { id: "papers", label: "Past Papers", href: "/dashboard", icon: FileText },
  { id: "primary", label: "Primary Papers", href: "/primary-papers", icon: GraduationCap },
  { id: "notes", label: "Notes", href: "/notes", icon: NotebookPen },
  { id: "marking-keys", label: "Marking Keys", href: "/marking-keys", icon: KeyRound },
];

const QUICK_LINKS = SECTIONS.filter((section) => section.id !== "primary");

function sectionInfo(id: HomeSummarySection): SectionInfo {
  return SECTIONS.find((section) => section.id === id) ?? SECTIONS[0];
}

function featuredHref(doc: HomeFeatured): string {
  const base = sectionInfo(doc.section).href;
  // The catalogue search is a substring match on the raw file name, so keep
  // underscores exactly as stored — turning them into spaces produces an empty
  // shelf for names like AGRIC_FORM_4.pdf. Display titles may stay pretty.
  const title = doc.name.replace(/\.pdf$/i, "").trim();
  return `${base}${base.includes("?") ? "&" : "?"}q=${encodeURIComponent(title)}`;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Blantyre",
  });
}

function countLabel(count: number | undefined, singular: string, plural = `${singular}s`): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) return null;
  return `${new Intl.NumberFormat("en").format(count)} ${count === 1 ? singular : plural}`;
}

function materialCount(count: number | undefined): string {
  const label = countLabel(count, "material");
  return label ? ` · ${label}` : "";
}

function FeaturedThumbnail({ doc, Icon }: { doc: HomeFeatured; Icon: typeof BookOpen }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    let started = false;
    let observer: IntersectionObserver | null = null;
    const controller = new AbortController();

    const loadPreview = () => {
      if (started) return;
      started = true;
      setLoading(true);
      void fetchDriveThumbnailBlob(doc.id, doc.section, controller.signal)
        .then((blob) => {
          if (!active) return;
          const url = URL.createObjectURL(blob);
          objectUrlRef.current = url;
          setObjectUrl(url);
        })
        .catch(() => {
          if (active && !controller.signal.aborted) setFailed(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    const target = containerRef.current;
    if (target && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            loadPreview();
          }
        },
        { rootMargin: "180px" },
      );
      observer.observe(target);
    } else {
      loadPreview();
    }

    return () => {
      active = false;
      observer?.disconnect();
      controller.abort();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    };
  }, [doc.id, doc.section]);

  const handleImageError = () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    setObjectUrl(null);
    setFailed(true);
  };

  return (
    <div className="home-featured-preview" ref={containerRef} aria-busy={loading}>
      {objectUrl && !failed ? (
        <img
          src={objectUrl}
          alt={`First-page preview of ${doc.name}`}
          loading="lazy"
          decoding="async"
          onError={handleImageError}
        />
      ) : (
        <span
          className="home-featured-placeholder"
          role="img"
          aria-label={failed ? "Preview unavailable" : "Loading resource preview"}
        >
          {loading ? <LoaderCircle className="home-spinner" size={22} /> : <Icon size={24} aria-hidden="true" />}
        </span>
      )}
    </div>
  );
}

export function HomeScreen() {
  const withPreview = usePreviewHref();
  const [name, setName] = useState("Student");
  const [today, setToday] = useState("");
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryFailed, setSummaryFailed] = useState(false);

  useEffect(() => {
    setName(firstName() || "Student");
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
    let live = true;
    void authGet<HomeSummary>("/drive/summary", {
      timeout: LIST_TIMEOUT_MS,
      attempts: 1,
    })
      .then((data) => {
        if (!live) return;
        // A 200 carrying the wrong shape used to crash the whole page.
        const valid =
          data &&
          typeof data === "object" &&
          data.sections &&
          typeof data.sections === "object" &&
          Array.isArray(data.featured);
        if (!valid) {
          setSummary(null);
          setSummaryFailed(true);
          return;
        }
        setSummary(data);
        setSummaryFailed(false);
      })
      .catch(() => {
        if (live) setSummaryFailed(true);
      })
      .finally(() => {
        if (live) setSummaryLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <AppShell activeTab="home" title="Home" subtitle="Your learning library, all in one place." wide>
      <div className="home-screen">
        <section className="home-greeting" aria-label="Welcome">
          <div>
            <p className="home-eyebrow">Study Malawi library</p>
            <h2 className="home-greeting-title">Moni, {name}</h2>
            {today && <p className="home-date">{today}</p>}
          </div>
          <span className="home-greet-icon" aria-hidden="true"><LibraryBig size={24} /></span>
        </section>

        {summaryFailed && (
          <p className="home-summary-note" role="status">
            Live resource totals and featured items are temporarily unavailable. You can still browse the shelves below.
          </p>
        )}

        <section className="home-section">
          <div className="home-section-head">
            <div><p className="home-section-kicker">Browse by school</p><h2>Where are you studying?</h2></div>
            {summaryLoading && <LoaderCircle className="home-spinner" size={20} aria-label="Loading library totals" />}
          </div>
          <div className="home-category-grid">
            <Link className="home-category" href={withPreview("/dashboard")}>
              <span className="home-category-icon"><School size={22} aria-hidden="true" /></span>
              <span className="home-category-copy">
                <strong>Secondary school</strong>
                <small>MSCE and JCE past papers{materialCount(summary?.sections?.papers)}</small>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link className="home-category" href={withPreview("/primary-papers")}>
              <span className="home-category-icon primary"><GraduationCap size={22} aria-hidden="true" /></span>
              <span className="home-category-copy">
                <strong>Primary school</strong>
                <small>Primary past papers{materialCount(summary?.sections?.primary)}</small>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="home-section">
          <div className="home-section-head"><div><p className="home-section-kicker">Jump straight in</p><h2>Quick access</h2></div></div>
          <div className="home-quick-grid">
            {QUICK_LINKS.map(({ id, label, href, icon: Icon }) => {
              const total = summary?.sections[id];
              const unit = id === "books" ? "book" : id === "papers" ? "paper" : id === "notes" ? "note" : "marking key";
              return (
                <Link key={id} className="home-quick-card" href={withPreview(href)}>
                  <span className={`home-quick-icon ${id}`}><Icon size={20} aria-hidden="true" /></span>
                  <span className="home-quick-copy"><strong>{label}</strong><small>{countLabel(total, unit) ?? "Browse resources"}</small></span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </section>

        {summary?.featured && summary.featured.length > 0 && (
          <section className="home-section">
            <div className="home-section-head">
              <div><p className="home-section-kicker">Curated by Study Malawi</p><h2>Featured resources</h2></div>
            </div>
            <div className="home-featured-grid">
              {summary.featured.map((doc) => {
                const info = sectionInfo(doc.section);
                const Icon = info.icon;
                return (
                  <Link className="home-featured-card" href={withPreview(featuredHref(doc))} key={`${doc.section}-${doc.id}`}>
                    <FeaturedThumbnail doc={doc} Icon={Icon} />
                    <span className="home-featured-name">{doc.name}</span>
                    <span className="home-featured-meta">{info.label}{doc.category ? ` · ${doc.category}` : ""}</span>
                    <span className="home-featured-open">Open resource <ArrowRight size={15} aria-hidden="true" /></span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
