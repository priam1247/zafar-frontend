import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "./Logo";

/**
 * Hero photo header shared by the auth screens — 1:1 with
 * `study-malawi/app/sign-in` and `sign-up`: flat library photo, a solid
 * blaqua scrim (no gradient), and a plain top bar of white marks over the
 * photo (back arrow + "Study Malawi" wordmark). The page title lives in the
 * panel below as `.h2`.
 */
export function HeroHeader({
  short = false,
  compact = false,
  showBrand = true,
  backHref,
  backLabel = "Back",
}: {
  short?: boolean;
  compact?: boolean;
  showBrand?: boolean;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <header className={short ? "hero hero-short" : compact ? "hero hero-login" : "hero"}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero.webp"
        alt="Students choosing books from library shelves"
        fetchPriority="high"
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
    </header>
  );
}
