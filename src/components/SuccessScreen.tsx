"use client";

import { CircleCheck } from "lucide-react";
import { HeroHeader } from "./HeroHeader";

export type SuccessResult = {
  title: string;
  detail: string;
  ctaLabel?: string;
};

/**
 * Completed state (email verified, password reset) — the blueprint's
 * `.success` block inside the hero + panel frame: a quiet aquatic check mark,
 * the `.h2` heading, a short explanation, and one flat aquatic button.
 */
export function SuccessScreen({
  title,
  detail,
  ctaLabel = "Continue to Login",
  onAction,
  backHref = "/",
  backLabel = "Back to sign in",
}: {
  title: string;
  detail: string;
  ctaLabel?: string;
  onAction: () => void;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <>
      <HeroHeader short backHref={backHref} backLabel={backLabel} showBrand={false} />
      <section className="panel anim">
        <div className="success">
          <span className="ic">
            <CircleCheck size={42} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h1 className="h2">{title}</h1>
          <p className="sub">{detail}</p>
          <button type="button" className="btn btn-primary" onClick={onAction}>
            {ctaLabel}
          </button>
        </div>
      </section>
    </>
  );
}
