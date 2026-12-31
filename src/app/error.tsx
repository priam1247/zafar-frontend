"use client";

import Link from "next/link";

/** Branded route error boundary: a bad response should never blank the app. */
export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="route-error" role="alert">
      <div className="route-error-card">
        <p className="route-error-kicker">Study Malawi</p>
        <h1>That page didn&apos;t load</h1>
        <p className="route-error-text">
          Something went wrong while showing this part of the library. Your
          account and daily allowance are safe — try again, or go back to Home.
        </p>
        <div className="route-error-actions">
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            Try again
          </button>
          <Link className="btn btn-outline" href="/home">
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
