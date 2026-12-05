"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SCREENS = [
  { href: "/login", label: "Login" },
  { href: "/signup", label: "Sign Up" },
  { href: "/verify", label: "Verify Email" },
] as const;

/**
 * PREVIEW-ONLY: quick screen switcher, like the original page's pill nav.
 * Remove this component in production.
 */
export function PreviewNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Screen preview switcher"
      className="mt-2 flex items-center gap-1 rounded-full bg-white/90 p-1 shadow-sm backdrop-blur-md sm:mt-0"
    >
      {SCREENS.map(({ href, label }) => {
        // `/` also shows the Login screen (like opening the original file
        // without a hash), so treat it as the active Login pill.
        const active = pathname === href || (href === "/login" && pathname === "/");
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "rounded-full bg-brand-900 px-4 py-2 text-xs font-semibold text-white shadow transition"
                : "rounded-full px-4 py-2 text-xs font-semibold text-brand-900 transition hover:bg-brand-900/10"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
