"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Heart,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { HeroHeader } from "./HeroHeader";
import { Logo } from "./Logo";
import { SUPPORT_WHATSAPP } from "@/lib/api";
import { usePreviewHref } from "@/lib/navigation";

/**
 * Full-page maintenance experience for everyone except the owner.
 * Calm, hopeful and mobile-first: the same hero/white-sheet language as the
 * auth pages, a rising-sun-over-book illustration, reassurance about the daily
 * allowance, an optional note from the team, and a way back in (sign-in).
 */
export function MaintenanceScreen({
  announcement,
  checking = false,
  onRetry,
}: {
  announcement?: string;
  checking?: boolean;
  onRetry?: () => void | Promise<void>;
}) {
  const [retried, setRetried] = useState(false);
  const withPreview = usePreviewHref();

  function handleRetry() {
    setRetried(true);
    void onRetry?.();
  }

  return (
    <div className="maint-viewport">
      <div className="maint-frame">
        <HeroHeader showBrand priority title="We'll be back soon" />

        <main className="maint-sheet">
          <span className="maint-status">
            <span className="maint-dot" aria-hidden="true" />
            Maintenance in progress
          </span>

          <div className="maint-illustration" aria-hidden="true">
            <span className="maint-ring">
              <Logo size={54} />
            </span>
            <span className="maint-spark maint-spark-one">
              <Sparkles size={16} strokeWidth={1.9} />
            </span>
            <span className="maint-spark maint-spark-two" />
            <span className="maint-spark maint-spark-three" />
          </div>

          <h2 className="maint-title">
            Sorry, the website is under maintenance
          </h2>
          <p className="maint-lead">
            We&apos;re giving the library some care — adding more past papers,
            marking keys, books and notes, and making every shelf load faster.
            We will be back soon, and everything will be right here waiting for
            you.
          </p>

          {announcement && (
            <div className="maint-note" role="status">
              <strong>A note from the team</strong>
              <span>{announcement}</span>
            </div>
          )}

          <ul className="maint-hope">
            <li>
              <ShieldCheck size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Your daily download allowance is safe.</span>
            </li>
            <li>
              <BookOpen size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Every book, paper and note stays on its shelf.</span>
            </li>
            <li>
              <Heart size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Still free for every learner, every day.</span>
            </li>
          </ul>

          <div className="maint-actions">
            <button
              type="button"
              className="btn btn-outline maint-retry"
              onClick={handleRetry}
              disabled={checking}
            >
              <RefreshCw size={18} strokeWidth={1.9} aria-hidden="true" />
              {checking ? "Checking…" : "Check again"}
            </button>
            {retried && (
              <p className="maint-recheck" role="status">
                {checking
                  ? "Checking the library…"
                  : "We're still working on it — thank you for your patience."}
              </p>
            )}
            <p className="maint-signin">
              Sign in is still available.{" "}
              <Link href={withPreview("/login")}>
                Sign in <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
              </Link>
            </p>
            {SUPPORT_WHATSAPP && (
              <a
                className="maint-support"
                href={`https://wa.me/${encodeURIComponent(SUPPORT_WHATSAPP)}`}
              >
                Questions? Message us on WhatsApp
              </a>
            )}
          </div>

          <p className="maint-foot">
            Study Malawi · MSCE, JCE &amp; PSLCE past papers, marking keys,
            textbooks and notes. <strong>Free, every day.</strong>
          </p>
        </main>
      </div>
    </div>
  );
}
