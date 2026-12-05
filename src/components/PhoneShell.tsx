/**
 * Mobile web container: the phone-shaped shell the auth screens live in.
 * On phones it fills the full dynamic viewport (`100dvh`) so the hero stays
 * pinned and only the rounded white form sheet scrolls internally.
 * From `sm` up, it floats as a crisp rounded card (`430px` max width) over the
 * neutral canvas.
 */
export function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex h-dvh w-full max-w-[430px] flex-1 flex-col overflow-hidden bg-white sm:h-[min(840px,calc(100dvh-48px))] sm:min-h-[640px] sm:flex-none sm:rounded-[38px] sm:shadow-[0_18px_48px_rgba(15,23,42,0.08)] sm:ring-1 sm:ring-line">
      {children}
    </main>
  );
}
