/**
 * Mobile web container: the phone-shaped shell the auth screens live in.
 * On phones it fills the full dynamic viewport (`100dvh`) so the hero stays
 * pinned and only the rounded white form sheet scrolls internally.
 * From `sm` up, it floats as a rounded phone card (`430px` max width) over the
 * sky gradient backdrop, matching `studymw-auth-next`.
 */
export function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex h-dvh w-full max-w-[430px] flex-1 flex-col overflow-hidden bg-white sm:h-[min(840px,calc(100dvh-48px))] sm:min-h-[640px] sm:flex-none sm:rounded-[38px] sm:shadow-[0_24px_60px_rgba(12,48,74,0.28)] sm:ring-1 sm:ring-black/10">
      {children}
    </main>
  );
}
