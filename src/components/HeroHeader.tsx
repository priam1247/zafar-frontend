import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "./Logo";

/**
 * Hero photo header shared by the auth screens — based on
 * `study-malawi/app/sign-in` and `sign-up`: proportional library photo, a
 * dark readability gradient and a plain top bar of white marks over the
 * photo. Auth pages may also place their title over the lower edge of the
 * image (one heading only — no duplicate eyebrow branding).
 */
export function HeroHeader({
  short = false,
  priority = false,
  showBrand = true,
  backHref,
  backLabel = "Back",
  title,
}: {
  short?: boolean;
  priority?: boolean;
  showBrand?: boolean;
  backHref?: string;
  backLabel?: string;
  title?: string;
}) {
  return (
    <header className={short ? "hero hero-short" : "hero"}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero.webp"
        alt="Students choosing books from library shelves"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
      />
      <div className="hero-scrim" />
      <div className="topbar">
        {backHref && (
          <Link href={backHref} className="icon-btn" aria-label={backLabel}>
            <ArrowLeft size={20} strokeWidth={1.9} aria-hidden="true" />
          </Link>
        )}
        {showBrand && (
          <span className="brand">
            <Logo mono />
            Study Malawi
          </span>
        )}
      </div>
      {title && (
        <div className="hero-copy">
          <h1 className="hero-title">{title}</h1>
        </div>
      )}
    </header>
  );
}
