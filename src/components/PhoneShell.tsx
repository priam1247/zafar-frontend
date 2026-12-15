/**
 * Shared page frame for auth screens and the 404 page.
 * Keeps the narrow reading column centered on wide screens without decorative
 * legacy wordmarks or full-viewport noise filters.
 */
export function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <div className="shell">
        <main>{children}</main>
      </div>
    </div>
  );
}
