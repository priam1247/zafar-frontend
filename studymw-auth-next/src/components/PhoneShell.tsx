/**
 * Mobile web container: the phone-shaped shell the auth screens live in.
 * On small screens it exactly fills the viewport (height-capped so the hero
 * stays pinned and only the form sheet scrolls). From the `sm` breakpoint up
 * it becomes a floating, rounded device mock-up whose height adapts to the
 * window (`100dvh−108px`, clamped to 640–840px) so the whole phone is always
 * visible without page scrolling — anything that doesn't fit scrolls inside
 * the form sheet, like a real app.
 */
export function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      className="relative flex min-h-[calc(100dvh-60px)] max-h-[calc(100dvh-60px)] w-full max-w-[430px] flex-1 flex-col overflow-hidden bg-white sm:h-[min(840px,calc(100dvh-108px))] sm:min-h-0 sm:max-h-none sm:flex-none sm:rounded-[38px] sm:shadow-[0_24px_60px_rgba(12,48,74,0.28)] sm:ring-1 sm:ring-black/10"
    >
      {children}
    </main>
  );
}
