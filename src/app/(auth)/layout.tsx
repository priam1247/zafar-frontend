/**
 * Shared layout for `/`, `/login`, `/signup`, `/verify`, `/forgot-password`.
 * Each page renders its own `PhoneShell` (`.page` + `.shell` frame) so this
 * layout is a plain pass-through — the blueprint has no floating card on a
 * separate canvas; the froth page *is* the canvas.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
