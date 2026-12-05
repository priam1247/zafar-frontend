import Link from "next/link";
import { PhoneShell } from "@/components/PhoneShell";
import { HeroHeader } from "@/components/HeroHeader";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh w-full items-center justify-center sm:p-6">
      <PhoneShell>
        <div className="flex min-h-0 flex-1 flex-col">
          <HeroHeader title="Login" />
          <section className="relative z-20 -mt-6 flex flex-1 flex-col items-center justify-center rounded-t-[28px] bg-white px-6 py-8 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">
              404 · Page not found
            </p>
            <h2 className="mt-2 text-xl font-bold text-neutral-900">
              That page isn&apos;t on this shelf
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
              Head back to STUDYMW to browse MSCE, JCE, and PSLC past papers,
              marking keys, books, and notes.
            </p>
            <div className="mt-6 flex w-full max-w-[260px] flex-col gap-2.5">
              <Link
                href="/books"
                className="w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3 text-sm font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105"
              >
                Open Library
              </Link>
              <Link
                href="/login"
                className="w-full rounded-full border border-line bg-field py-2.5 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-100"
              >
                Back to Login
              </Link>
            </div>
          </section>
        </div>
      </PhoneShell>
    </div>
  );
}
