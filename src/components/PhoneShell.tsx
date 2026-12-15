/**
 * The Study Malawi page frame — 1:1 with `study-malawi/app/layout.tsx`:
 *
 *   .page            froth canvas + fixed grain overlay
 *     .ghost-word    outlined "PHUNZIRA" (≥760px only)
 *     .shell         480px centred column with hairline borders on wide screens
 *       main         flex column: .hero on top, .panel rising -56px over it
 *
 * Used by every auth screen and the 404 page.
 */
export function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <div className="ghost-word" aria-hidden="true">
        PHUNZIRA
      </div>
      <div className="shell">
        <main>{children}</main>
      </div>
    </div>
  );
}
