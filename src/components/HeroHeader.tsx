export type HeroTitle =
  | "Login"
  | "Sign Up"
  | "Verify Email"
  | "Reset Password"
  | "New Password";

/** Hero image header shared by all auth screens (matches studymw-auth-next). */
export function HeroHeader({ title }: { title: HeroTitle }) {
  return (
    <header className="relative h-[42dvh] min-h-[260px] w-full shrink-0 overflow-hidden sm:h-[min(350px,45%)] sm:min-h-[200px] landscape-short:h-[200px] landscape-short:min-h-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero.webp"
        alt="Students selecting books from library shelves"
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/75 via-black/15 to-black/25" />

      <div className="relative z-10 flex h-full items-end px-6 pb-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-white/95">
            STUDYMW
          </p>
          <h1 className="mt-1.5 text-[34px] font-bold leading-none tracking-tight text-white">
            {title}
          </h1>
        </div>
      </div>
    </header>
  );
}
