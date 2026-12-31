"use client";

/** Last-resort boundary for errors in the root layout itself. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main
          role="alert"
          style={{
            minHeight: "100dvh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            fontFamily: "system-ui, sans-serif",
            background: "#f4f7f6",
          }}
        >
          <div
            style={{
              maxWidth: 420,
              padding: 28,
              borderRadius: 18,
              border: "1.5px solid #e2e2df",
              background: "#ffffff",
              textAlign: "center",
            }}
          >
            <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", color: "#16607a" }}>
              STUDY MALAWI
            </p>
            <h1 style={{ fontSize: 24, margin: "10px 0", color: "#171717" }}>
              The library didn&apos;t open
            </h1>
            <p style={{ fontSize: 14, lineHeight: 1.6, color: "#4b5563" }}>
              Try once more. If it keeps happening, check your connection and
              come back in a moment.
            </p>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                marginTop: 18,
                width: "100%",
                minHeight: 50,
                borderRadius: 12,
                border: 0,
                background: "#1d7390",
                color: "#ffffff",
                fontSize: 15,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
